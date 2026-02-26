#include "mqtt_client.h"
#include <iostream>
#include <thread>

namespace vetraguard {

MqttClient::MqttClient(const MqttConfig &config)
    : config_(config), connected_(false) {}

MqttClient::~MqttClient() { Disconnect(); }

bool MqttClient::Connect() {
  try {
    std::string server_uri = "tcp://" + config_.broker_host + ":" +
                             std::to_string(config_.broker_port);

    client_ =
        std::make_unique<mqtt::async_client>(server_uri, config_.client_id);

    client_->set_connection_lost_handler([this](const std::string &cause) {
      // Only log if this is a genuine disconnect with a cause
      if (!cause.empty()) {
        std::cerr << "MQTT connection lost: " << cause << std::endl;
      }
      connected_ = false;
    });

    // Handle auto-reconnect success
    client_->set_connected_handler([this](const std::string &cause) {
      if (!connected_) {
        std::cout << "MQTT reconnected successfully" << std::endl;
      }
      connected_ = true;
    });

    mqtt::connect_options conn_opts;
    conn_opts.set_keep_alive_interval(config_.keep_alive_seconds);
    conn_opts.set_clean_session(true);
    // Use longer reconnect intervals to reduce churn
    conn_opts.set_automatic_reconnect(5, 30);

    if (!config_.username.empty()) {
      conn_opts.set_user_name(config_.username);
      conn_opts.set_password(config_.password);
    }

    auto tok = client_->connect(conn_opts);
    tok->wait();

    connected_ = true;
    return true;

  } catch (const mqtt::exception &exc) {
    std::cerr << "MQTT connection error: " << exc.what() << std::endl;
    connected_ = false;
    return false;
  }
}

void MqttClient::Disconnect() {
  if (client_ && connected_) {
    try {
      auto tok = client_->disconnect();
      tok->wait_for(std::chrono::seconds(5));
      connected_ = false;
    } catch (const mqtt::exception &exc) {
      std::cerr << "MQTT disconnect error: " << exc.what() << std::endl;
    }
  }
}

bool MqttClient::IsConnected() const {
  return connected_ && client_ && client_->is_connected();
}

bool MqttClient::Publish(const std::string &topic,
                         const std::vector<uint8_t> &payload, int qos) {
  if (!client_ || !connected_) {
    std::cerr << "MQTT client not connected" << std::endl;
    return false;
  }

  try {
    mqtt::message_ptr pubmsg =
        mqtt::make_message(topic, payload.data(), payload.size());
    pubmsg->set_qos(qos);

    auto tok = client_->publish(pubmsg);
    tok->wait_for(std::chrono::seconds(10));

    return true;

  } catch (const mqtt::exception &exc) {
    std::cerr << "MQTT publish error: " << exc.what() << std::endl;
    return false;
  }
}

} // namespace vetraguard
