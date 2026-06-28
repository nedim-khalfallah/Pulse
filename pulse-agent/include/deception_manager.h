#pragma once

#include <string>
#include <vector>
#include <thread>
#include <atomic>
#include <mutex>
#include <memory>
#include <Windows.h>

namespace pulse {

class DeceptionManager {
public:
    DeceptionManager(const std::string& base_url, const std::string& agent_id, const std::string& api_key);
    ~DeceptionManager();

    // Deploy decoy files and directories
    bool Deploy();

    // Start background file access auditing
    void Start();

    // Stop auditing
    void Stop();

    bool IsRunning() const { return running_; }
    size_t GetDeployedCount() const { return canary_paths_.size() + honey_token_paths_.size(); }
    void ReportAlert(bool is_honey_token, DWORD pid, const std::string& filepath);
    void SetAutoRespond(bool enabled) { auto_respond_ = enabled; }

private:
    void WatchDirectory(const std::string& dir_path, const std::vector<std::string>& files_to_monitor, bool is_honey_token);
    DWORD GetProcessIdUsingFile(const std::string& filepath);
    void TerminateProcessId(DWORD pid, const std::string& filepath);

    std::string base_url_;
    std::string agent_id_;
    std::string api_key_;
    std::atomic<bool> running_{ false };
    std::atomic<bool> auto_respond_{ false };
    std::vector<std::unique_ptr<std::thread>> watch_threads_;
    std::vector<HANDLE> dir_handles_;
    std::mutex handles_mutex_;

    std::vector<std::string> canary_paths_;
    std::vector<std::string> honey_token_paths_;
};

} // namespace pulse
