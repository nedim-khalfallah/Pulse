#pragma once

#include "config.h"
#include <atomic>
#include <functional>
#include <memory>
#include <string>
#include <vector>


namespace vetraguard {

// MQTT Client for publishing telemetry
class MqttClient {
public:
  MqttClient(const MqttConfig &config);
  ~MqttClient();

  // Connect to MQTT broker
  bool Connect();

  // Disconnect from broker
  void Disconnect();

  // Publish message
  bool Publish(const std::string &topic, const std::vector<uint8_t> &payload,
               int qos = 1);

  // Check connection status
  bool IsConnected() const;

  // Set callbacks
  void
  SetConnectionLostCallback(std::function<void(const std::string &)> callback);
  void SetConnectionSuccessCallback(std::function<void()> callback);

  // Enable/disable auto-reconnect
  void SetAutoReconnect(bool enabled);

private:
  class Impl;
  std::unique_ptr<Impl> impl_;

  MqttConfig config_;
  std::atomic<bool> connected_;
  std::atomic<bool> auto_reconnect_;
};

} // namespace vetraguard
