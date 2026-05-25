#pragma once

#include <string>
#include <atomic>
#include <thread>
#include <mutex>
#include <nlohmann/json.hpp>

namespace pulse {

struct PostureState {
    bool firewall_enabled = false;
    bool defender_enabled = false;
    bool bitlocker_enabled = false;
    std::string os_build = "Windows Unknown";
};

class PostureAuditor {
public:
    PostureAuditor();
    ~PostureAuditor();

    void Start();
    void Stop();

    nlohmann::json GetPostureJson();

private:
    void RunLoop();
    void AuditSystem();

    std::atomic<bool> running_{ false };
    std::unique_ptr<std::thread> audit_thread_;
    mutable std::mutex mutex_;
    PostureState current_state_;
};

} // namespace pulse
