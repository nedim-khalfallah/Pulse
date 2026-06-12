#pragma once

#include <string>
#include <mutex>
#include <nlohmann/json.hpp>

namespace pulse {

class AuditLog {
public:
    static AuditLog& GetInstance();

    // Initialize the audit log path. Typically "C:\\ProgramData\\MediteraSec\\Pulse\\audit.log"
    void Init(const std::string& log_path);

    // Write audit event. Appends to local JSON Lines file and publishes to MQTT if broker is available.
    void Write(const std::string& event_type, const nlohmann::json& payload = nlohmann::json::object());

private:
    AuditLog() = default;
    ~AuditLog() = default;
    AuditLog(const AuditLog&) = delete;
    AuditLog& operator=(const AuditLog&) = delete;

    void RotateLog();
    std::string GetCurrentTimestampIso8601();

    std::string m_log_path;
    std::mutex  m_mutex;
};

} // namespace pulse
