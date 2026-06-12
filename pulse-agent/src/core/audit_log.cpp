#include "audit_log.h"
#include "config.h"
#include "mqtt_client.h"
#include <fstream>
#include <iostream>
#include <sstream>
#include <windows.h>

extern pulse::PulseMqttClient* GetMqttClient();
extern pulse::AgentConfig& GetAgentConfig();

namespace pulse {

AuditLog& AuditLog::GetInstance() {
    static AuditLog instance;
    return instance;
}

void AuditLog::Init(const std::string& log_path) {
    std::lock_guard<std::mutex> lock(m_mutex);
    m_log_path = log_path;
    
    // Ensure the parent directory exists
    size_t last_slash = m_log_path.find_last_of("\\/");
    if (last_slash != std::string::npos) {
        std::string dir = m_log_path.substr(0, last_slash);
        CreateDirectoryA(dir.c_str(), nullptr);
    }
}

std::string AuditLog::GetCurrentTimestampIso8601() {
    SYSTEMTIME st;
    GetSystemTime(&st);
    char buf[64];
    sprintf_s(buf, sizeof(buf), "%04d-%02d-%02dT%02d:%02d:%02d.%03dZ",
              st.wYear, st.wMonth, st.wDay,
              st.wHour, st.wMinute, st.wSecond, st.wMilliseconds);
    return std::string(buf);
}

void AuditLog::RotateLog() {
    if (m_log_path.empty()) return;
    
    std::ifstream file(m_log_path, std::ios::binary | std::ios::ate);
    if (file.is_open()) {
        std::streamsize size = file.tellg();
        file.close();
        if (size >= 10 * 1024 * 1024) { // 10MB
            std::string backup_path = m_log_path + ".1";
            std::remove(backup_path.c_str());
            std::rename(m_log_path.c_str(), backup_path.c_str());
        }
    }
}

void AuditLog::Write(const std::string& event_type, const nlohmann::json& payload) {
    if (m_log_path.empty()) return;

    std::lock_guard<std::mutex> lock(m_mutex);
    
    RotateLog();

    std::string timestamp = GetCurrentTimestampIso8601();
    nlohmann::json j;
    j["ts"] = timestamp;
    j["event"] = event_type;
    for (auto it = payload.begin(); it != payload.end(); ++it) {
        j[it.key()] = it.value();
    }

    std::string line = j.dump();

    // 1. Write to local file
    std::ofstream f(m_log_path, std::ios::app | std::ios::binary);
    if (f.is_open()) {
        f << line << "\n";
        f.close();
    }

    // 2. Publish to MQTT if connected
    pulse::PulseMqttClient* mqtt = GetMqttClient();
    if (mqtt && mqtt->IsConnected()) {
        pulse::AgentConfig& config = GetAgentConfig();
        std::string topic = "pulse/tenant/" + config.tenant_id + "/agents/" + config.agent_id + "/audit";
        std::vector<uint8_t> payload_vec(line.begin(), line.end());
        mqtt->Publish(topic, payload_vec, 1);
    }
}

} // namespace pulse
