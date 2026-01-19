#pragma once

#include "config.h"
#include <memory>
#include <mqtt/async_client.h>
#include <string>
#include <vector>


namespace vetraguard {

class MqttClient {
public:
  explicit MqttClient(const MqttConfig &config);
  ~MqttClient();

  bool Connect();
  void Disconnect();
  bool IsConnected() const;

  bool Publish(const std::string &topic, const std::vector<uint8_t> &payload,
               int qos);

private:
  MqttConfig config_;
  std::unique_ptr<mqtt::async_client> client_;
  bool connected_;
};

} // namespace vetraguard
