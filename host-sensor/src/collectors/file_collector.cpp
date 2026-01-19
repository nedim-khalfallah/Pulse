#include "collectors/file_collector.h"

#define WIN32_LEAN_AND_MEAN
#include <Windows.h>

#include <algorithm>
#include <iostream>
#include <mutex>
#include <thread>

namespace vetraguard {

// PIMPL implementation for FileCollector
class FileCollector::Impl {
public:
  Impl() : running_(false) {}

  ~Impl() { Stop(); }

  bool Start(const std::vector<std::string> &directories,
             const std::vector<std::string> &exclude_patterns) {
    if (running_) {
      return true;
    }

    monitored_directories_ = directories;
    exclude_patterns_ = exclude_patterns;
    running_ = true;

    // Start monitoring threads for each directory
    for (const auto &dir : directories) {
      monitor_threads_.push_back(
          std::make_unique<std::thread>(&Impl::MonitorDirectory, this, dir));
    }

    return true;
  }

  void Stop() {
    if (!running_) {
      return;
    }

    running_ = false;

    // Wait for all monitoring threads
    for (auto &thread : monitor_threads_) {
      if (thread && thread->joinable()) {
        thread->join();
      }
    }
    monitor_threads_.clear();
  }

  std::vector<FileEvent> GetEvents() {
    std::lock_guard<std::mutex> lock(events_mutex_);
    std::vector<FileEvent> events = std::move(events_);
    events_.clear();
    return events;
  }

  bool IsRunning() const { return running_; }

private:
  void MonitorDirectory(const std::string &directory) {
    HANDLE dir_handle =
        CreateFileA(directory.c_str(), FILE_LIST_DIRECTORY,
                    FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                    nullptr, OPEN_EXISTING,
                    FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OVERLAPPED, nullptr);

    if (dir_handle == INVALID_HANDLE_VALUE) {
      std::cerr << "Failed to open directory: " << directory << std::endl;
      return;
    }

    const DWORD buffer_size = 64 * 1024; // 64KB buffer
    std::vector<uint8_t> buffer(buffer_size);

    OVERLAPPED overlapped = {0};
    overlapped.hEvent = CreateEvent(nullptr, TRUE, FALSE, nullptr);

    while (running_) {
      DWORD bytes_returned;
      BOOL success = ReadDirectoryChangesW(
          dir_handle, buffer.data(), buffer_size,
          TRUE, // Watch subtree
          FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_LAST_WRITE |
              FILE_NOTIFY_CHANGE_CREATION,
          &bytes_returned, &overlapped, nullptr);

      if (!success) {
        std::cerr << "ReadDirectoryChangesW failed" << std::endl;
        break;
      }

      // Wait with timeout
      DWORD wait_result = WaitForSingleObject(overlapped.hEvent, 1000);

      if (wait_result == WAIT_OBJECT_0) {
        GetOverlappedResult(dir_handle, &overlapped, &bytes_returned, FALSE);
        ProcessFileChanges(buffer.data(), bytes_returned, directory);
        ResetEvent(overlapped.hEvent);
      }
    }

    CloseHandle(overlapped.hEvent);
    CloseHandle(dir_handle);
  }

  void ProcessFileChanges(void *buffer, DWORD size,
                          const std::string &base_path) {
    FILE_NOTIFY_INFORMATION *fni =
        reinterpret_cast<FILE_NOTIFY_INFORMATION *>(buffer);

    while (true) {
      // Convert filename
      std::wstring wfilename(fni->FileName,
                             fni->FileNameLength / sizeof(WCHAR));
      std::string filename(wfilename.begin(), wfilename.end());

      // Check exclude patterns
      if (ShouldExclude(filename)) {
        if (fni->NextEntryOffset == 0)
          break;
        fni = reinterpret_cast<FILE_NOTIFY_INFORMATION *>(
            reinterpret_cast<uint8_t *>(fni) + fni->NextEntryOffset);
        continue;
      }

      // Create event
      FileEvent event;
      event.timestamp = std::chrono::system_clock::now();
      event.file_path = base_path + "\\" + filename;
      event.process_id = 0; // TODO: Get actual process ID
      event.process_name = "unknown";

      switch (fni->Action) {
      case FILE_ACTION_ADDED:
        event.type = EventType::FILE_CREATE;
        break;
      case FILE_ACTION_MODIFIED:
        event.type = EventType::FILE_MODIFY;
        break;
      case FILE_ACTION_REMOVED:
        event.type = EventType::FILE_DELETE;
        break;
      default:
        // Skip other actions
        if (fni->NextEntryOffset == 0)
          return;
        fni = reinterpret_cast<FILE_NOTIFY_INFORMATION *>(
            reinterpret_cast<uint8_t *>(fni) + fni->NextEntryOffset);
        continue;
      }

      AddEvent(event);

      if (fni->NextEntryOffset == 0)
        break;
      fni = reinterpret_cast<FILE_NOTIFY_INFORMATION *>(
          reinterpret_cast<uint8_t *>(fni) + fni->NextEntryOffset);
    }
  }

  bool ShouldExclude(const std::string &filename) {
    for (const auto &pattern : exclude_patterns_) {
      // Simple wildcard matching (*.tmp, *.log, etc.)
      if (pattern.front() == '*') {
        std::string extension = pattern.substr(1);
        if (filename.size() >= extension.size() &&
            filename.compare(filename.size() - extension.size(),
                             extension.size(), extension) == 0) {
          return true;
        }
      }
    }
    return false;
  }

  void AddEvent(const FileEvent &event) {
    std::lock_guard<std::mutex> lock(events_mutex_);
    events_.push_back(event);
  }

  std::atomic<bool> running_;
  std::vector<std::string> monitored_directories_;
  std::vector<std::string> exclude_patterns_;

  std::vector<std::unique_ptr<std::thread>> monitor_threads_;

  std::vector<FileEvent> events_;
  std::mutex events_mutex_;
};

// FileCollector public implementation

FileCollector::FileCollector()
    : impl_(std::make_unique<Impl>()), running_(false) {}

FileCollector::~FileCollector() = default;

bool FileCollector::Start(const std::vector<std::string> &directories,
                          const std::vector<std::string> &exclude_patterns) {
  bool result = impl_->Start(directories, exclude_patterns);
  running_ = result;
  return result;
}

void FileCollector::Stop() {
  impl_->Stop();
  running_ = false;
}

std::vector<FileEvent> FileCollector::GetEvents() { return impl_->GetEvents(); }

bool FileCollector::IsRunning() const { return running_; }

} // namespace vetraguard
