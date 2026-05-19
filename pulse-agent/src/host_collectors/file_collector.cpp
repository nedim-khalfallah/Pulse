#include "host_collectors/file_collector.h"
#include "service.h"
#include <algorithm>
#include <iostream>

namespace pulse {

FileCollector::FileCollector() = default;
FileCollector::~FileCollector() { Stop(); }

void FileCollector::Start(const std::vector<std::string>& dirs,
                          const std::vector<std::string>& excludes) {
    if (running_) return;
    monitored_dirs_  = dirs;
    exclude_patterns_ = excludes;

    std::string ex_str = "[FileCollector] Excludes loaded: ";
    for (const auto& e : exclude_patterns_) ex_str += e + ", ";
    WindowsService::LogInfo(ex_str);


    // Default: monitor common sensitive paths if none specified
    if (monitored_dirs_.empty()) {
        monitored_dirs_ = {
            "C:\\Windows\\System32",
            "C:\\Windows\\SysWOW64",
            "C:\\Program Files",
            "C:\\Program Files (x86)",
            "C:\\Users"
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
                case FILE_ACTION_ADDED:           type = HostEventType::FILE_CREATE; break;
                case FILE_ACTION_MODIFIED:        type = HostEventType::FILE_MODIFY; break;
                case FILE_ACTION_REMOVED:         type = HostEventType::FILE_DELETE; break;
                case FILE_ACTION_RENAMED_OLD_NAME: type = HostEventType::FILE_DELETE; break;
                case FILE_ACTION_RENAMED_NEW_NAME: type = HostEventType::FILE_CREATE; break;
                default:                          type = HostEventType::FILE_MODIFY; break;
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

bool FileCollector::IsExcluded(const std::string& path) const {
    std::string lower = path;
    std::transform(lower.begin(), lower.end(), lower.begin(), ::tolower);
    for (const auto& pat : exclude_patterns_) {
        std::string lp = pat;
        std::transform(lp.begin(), lp.end(), lp.begin(), ::tolower);
        
        // Basic glob support for "*.ext"
        if (lp.size() > 2 && lp[0] == '*' && lp[1] == '.') {
            std::string ext = lp.substr(1); // gets ".ext"
            if (lower.size() >= ext.size() && 
                lower.compare(lower.size() - ext.size(), ext.size(), ext) == 0) {
                return true;
            }
        } 
        // Substring match for normal words without wildcards
        else if (lp.find('*') == std::string::npos) {
            if (lower.find(lp) != std::string::npos) return true;
        }
    }
    return false;
}

void FileCollector::OnFileChange(const std::string& path, DWORD action, DWORD pid) {
    FileEvent ev{};
    switch (action) {
    case FILE_ACTION_ADDED:
    case FILE_ACTION_RENAMED_NEW_NAME: ev.type = HostEventType::FILE_CREATE;  break;
    case FILE_ACTION_REMOVED:
    case FILE_ACTION_RENAMED_OLD_NAME: ev.type = HostEventType::FILE_DELETE;  break;
    default:                           ev.type = HostEventType::FILE_MODIFY;  break;
    }
    ev.timestamp  = std::chrono::system_clock::now();
    ev.file_path  = path;
    ev.process_id = pid;

    std::lock_guard<std::mutex> lk(events_mutex_);
    pending_events_.push_back(ev);
}

} // namespace pulse
