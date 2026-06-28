#pragma once

#include "telemetry.h"
#include <atomic>
#include <mutex>
#include <string>
#include <thread>
#include <vector>
#include <Windows.h>

namespace pulse {

/**
 * FileCollector — uses ReadDirectoryChangesW to watch configured directories
 * for file creation, modification, and deletion events.
 */
class FileCollector {
public:
    FileCollector();
    ~FileCollector();

    void Start(const std::vector<std::string>& monitored_dirs,
               const std::vector<std::string>& exclude_patterns,
               int max_pending_events = 10000);
    void Stop();
    bool IsRunning() const { return running_; }

    std::vector<FileEvent> GetEvents();

private:
    std::atomic<bool> running_{ false };
    std::vector<std::string> monitored_dirs_;
    std::vector<std::string> exclude_patterns_;

    std::vector<std::unique_ptr<std::thread>> watch_threads_;

    mutable std::mutex      events_mutex_;
    std::vector<FileEvent>  pending_events_;
    int                     max_pending_events_ = 10000;

    void WatchDirectory(const std::string& dir_path);
    bool IsExcluded(const std::string& path) const;
    void OnFileChange(const std::string& path, DWORD action, DWORD process_id = 0);
};

} // namespace pulse
