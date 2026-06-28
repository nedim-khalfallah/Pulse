#include "host_collectors/file_collector.h"
#include "service.h"
#include <algorithm>
#include <iostream>

namespace pulse {

FileCollector::FileCollector() = default;
FileCollector::~FileCollector() { Stop(); }

void FileCollector::Start(const std::vector<std::string>& dirs,
                          const std::vector<std::string>& excludes,
                          int max_pending_events) {
    if (running_) return;
    monitored_dirs_  = dirs;
    exclude_patterns_ = excludes;
    max_pending_events_ = max_pending_events;

    std::string ex_str = "[FileCollector] Excludes loaded: ";
    for (const auto& e : exclude_patterns_) ex_str += e + ", ";
    WindowsService::LogInfo(ex_str);


    // Default: monitor common sensitive paths if none specified
    if (monitored_dirs_.empty()) {
        monitored_dirs_ = {
            "C:\\Windows\\System32\\drivers",
            "C:\\Windows\\System32\\config",
            "C:\\ProgramData",
            "C:\\Users\\Public"
        };
    }

    running_ = true;
    for (const auto& dir : monitored_dirs_) {
        watch_threads_.push_back(
            std::make_unique<std::thread>(&FileCollector::WatchDirectory, this, dir));
    }
}

void FileCollector::Stop() {
    if (!running_) return;
    running_ = false;
    for (auto& t : watch_threads_)
        if (t && t->joinable()) t->join();
    watch_threads_.clear();
}

std::vector<FileEvent> FileCollector::GetEvents() {
    std::lock_guard<std::mutex> lk(events_mutex_);
    return std::exchange(pending_events_, {});
}

void FileCollector::WatchDirectory(const std::string& dir_path) {
    HANDLE h = CreateFileA(
        dir_path.c_str(),
        FILE_LIST_DIRECTORY,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
        nullptr,
        OPEN_EXISTING,
        FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OVERLAPPED,
        nullptr);

    if (h == INVALID_HANDLE_VALUE) {
        WindowsService::LogWarning("[FileCollector] Cannot watch: " + dir_path
            + " (error " + std::to_string(GetLastError()) + ")");
        return;
    }

    BYTE buf[65536];
    OVERLAPPED ov{};
    ov.hEvent = CreateEventA(nullptr, FALSE, FALSE, nullptr);

    while (running_) {
        DWORD bytes = 0;
        if (!ReadDirectoryChangesW(
                h,
                buf, sizeof(buf),
                TRUE,  // watch subtree
                FILE_NOTIFY_CHANGE_FILE_NAME |
                FILE_NOTIFY_CHANGE_LAST_WRITE |
                FILE_NOTIFY_CHANGE_CREATION,
                &bytes, &ov, nullptr)) {
            break;
        }

        DWORD wait = WaitForSingleObject(ov.hEvent, 2000);
        if (wait == WAIT_TIMEOUT) continue;
        if (wait != WAIT_OBJECT_0) break;

        if (!GetOverlappedResult(h, &ov, &bytes, FALSE) || bytes == 0) continue;

        // Walk FILE_NOTIFY_INFORMATION records
        auto* info = reinterpret_cast<FILE_NOTIFY_INFORMATION*>(buf);
        while (true) {
            // Convert wide filename to narrow
            int len = WideCharToMultiByte(CP_UTF8, 0,
                                          info->FileName,
                                          info->FileNameLength / sizeof(WCHAR),
                                          nullptr, 0, nullptr, nullptr);
            std::string filename(len, '\0');
            WideCharToMultiByte(CP_UTF8, 0,
                                info->FileName,
                                info->FileNameLength / sizeof(WCHAR),
                                filename.data(), len, nullptr, nullptr);

            std::string full_path = dir_path + "\\" + filename;

            if (!IsExcluded(full_path)) {
                HostEventType type;
                switch (info->Action) {
                case FILE_ACTION_ADDED:           type = HostEventType::HOST_FILE_CREATE; break;
                case FILE_ACTION_MODIFIED:        type = HostEventType::HOST_FILE_MODIFY; break;
                case FILE_ACTION_REMOVED:         type = HostEventType::HOST_FILE_DELETE; break;
                case FILE_ACTION_RENAMED_OLD_NAME: type = HostEventType::HOST_FILE_DELETE; break;
                case FILE_ACTION_RENAMED_NEW_NAME: type = HostEventType::HOST_FILE_CREATE; break;
                default:                          type = HostEventType::HOST_FILE_MODIFY; break;
                }
                OnFileChange(full_path, info->Action);
            }

            if (info->NextEntryOffset == 0) break;
            info = reinterpret_cast<FILE_NOTIFY_INFORMATION*>(
                reinterpret_cast<BYTE*>(info) + info->NextEntryOffset);
        }
    }

    CloseHandle(ov.hEvent);
    CloseHandle(h);
}

static bool WildcardMatch(const char* pattern, const char* str) {
    while (*pattern) {
        if (*pattern == '*') {
            if (!*(pattern + 1)) return true;
            while (*str) {
                if (WildcardMatch(pattern + 1, str)) return true;
                str++;
            }
            return false;
        } else if (*pattern == '?') {
            if (!*str) return false;
            str++;
            pattern++;
        } else {
            if (tolower(*pattern) != tolower(*str)) return false;
            str++;
            pattern++;
        }
    }
    return !*str;
}

bool FileCollector::IsExcluded(const std::string& path) const {
    std::string lower_path = path;
    std::transform(lower_path.begin(), lower_path.end(), lower_path.begin(), ::tolower);
    
    for (const auto& pat : exclude_patterns_) {
        std::string lower_pat = pat;
        std::transform(lower_pat.begin(), lower_pat.end(), lower_pat.begin(), ::tolower);
        
        // If it's a glob pattern (contains * or ?), do a case-insensitive wildcard match
        if (lower_pat.find('*') != std::string::npos || lower_pat.find('?') != std::string::npos) {
            std::string full_pat = lower_pat;
            if (full_pat.front() != '*') full_pat = "*" + full_pat;
            if (full_pat.back() != '*') full_pat = full_pat + "*";
            
            if (WildcardMatch(full_pat.c_str(), lower_path.c_str())) {
                return true;
            }
        } else {
            // Otherwise, perform a simple substring match
            if (lower_path.find(lower_pat) != std::string::npos) {
                return true;
            }
        }
    }
    return false;
}

void FileCollector::OnFileChange(const std::string& path, DWORD action, DWORD pid) {
    FileEvent ev{};
    switch (action) {
    case FILE_ACTION_ADDED:
    case FILE_ACTION_RENAMED_NEW_NAME: ev.type = HostEventType::HOST_FILE_CREATE;  break;
    case FILE_ACTION_REMOVED:
    case FILE_ACTION_RENAMED_OLD_NAME: ev.type = HostEventType::HOST_FILE_DELETE;  break;
    default:                           ev.type = HostEventType::HOST_FILE_MODIFY;  break;
    }
    ev.timestamp  = std::chrono::system_clock::now();
    ev.file_path  = path;
    ev.process_id = pid;

    std::lock_guard<std::mutex> lk(events_mutex_);
    if (pending_events_.size() >= static_cast<size_t>(max_pending_events_)) {
        pending_events_.erase(pending_events_.begin());
        static uint64_t last_log_time = 0;
        uint64_t now = std::chrono::duration_cast<std::chrono::seconds>(
            std::chrono::steady_clock::now().time_since_epoch()).count();
        if (now - last_log_time >= 60) {
            WindowsService::LogWarning("[FileCollector] Event queue full. Dropped oldest event.");
            last_log_time = now;
        }
    }
    pending_events_.push_back(ev);
}

} // namespace pulse
