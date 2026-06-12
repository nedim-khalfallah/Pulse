#pragma once

#include "config.h"
#include <atomic>
#include <functional>
#include <memory>
#include <string>
#include <vector>

namespace pulse {

/**
 * PulseMqttClient — wraps paho-mqttpp3 with:
 *   - TLS on port 443 (required by SKILL.md — SME firewalls block 8883)
 *   - Per-agent MQTT credentials (set during provisioning)
 *   - Subscribe support for vetraguard/agents/{id}/commands (update command)
 *   - LWT publication to vetraguard/agents/{id}/status on disconnect
 */
class PulseMqttClient {
public:
    explicit PulseMqttClient(const MqttConfig& config,
                             const std::string& agent_id,
                             const std::string& tenant_id);
    ~PulseMqttClient();

    bool Connect();
    void Disconnect();
    bool IsConnected() const;

    // Publish telemetry (binary payload, already compressed)
    bool Publish(const std::string& topic,
                 const std::vector<uint8_t>& payload,
                 int qos = 1);

    // Subscribe to the agent command topic
    // Callback receives the raw JSON string of the command message
    bool Subscribe(const std::string& topic,
                   std::function<void(const std::string& payload)> callback);

    void SetConnectionLostCallback(std::function<void(const std::string&)> cb);
    void SetConnectionSuccessCallback(std::function<void()> cb);
    void SetAutoReconnect(bool enabled);
    int GetReconnectCount() const;
    void UpdateCredentials(const std::string& username, const std::string& password);

private:
    class Impl;
    std::unique_ptr<Impl> impl_;

    MqttConfig  config_;
    std::string agent_id_;
    std::string tenant_id_;
    std::atomic<bool> connected_{ false };
    bool auto_reconnect_{ true };
};

} // namespace pulse
