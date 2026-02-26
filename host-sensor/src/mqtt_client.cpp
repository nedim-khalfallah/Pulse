#include "mqtt_client.h"
#include <iostream>
#include <mqtt/async_client.h>
#include <thread>

namespace vetraguard {

// PIMPL implementation class
class MqttClient::Impl {
public:
  Impl(const MqttConfig &config)
      : config_(config), client_(nullptr), connected_(false) {

    // Construct server URI
    server_uri_ = "tcp://" + config_.broker_host + ":" +
                  std::to_string(config_.broker_port);
  }

  ~Impl() { Disconnect(); }

  bool Connect() {
    try {
      // Create MQTT client
      client_ =
          std::make_unique<mqtt::async_client>(server_uri_, config_.client_id);

      // Set callbacks - only log when there's a real issue
      client_->set_connection_lost_handler([this](const std::string &cause) {
        // Only log if this is a genuine disconnect with a cause
        if (!cause.empty()) {
          std::cerr << "MQTT connection lost: " << cause << std::endl;
        }
        connected_ = false;

        if (connection_lost_callback_) {
          connection_lost_callback_(cause);
        }
      });

      // Handle auto-reconnect success
      client_->set_connected_handler([this](const std::string &cause) {
        if (!connected_) {
          std::cout << "MQTT reconnected successfully" << std::endl;
        }
        connected_ = true;

        if (connection_success_callback_) {
          connection_success_callback_();
        }
      });

      // Connection options - use longer intervals to reduce reconnect churn
      mqtt::connect_options conn_opts;
      conn_opts.set_keep_alive_interval(config_.keep_alive_seconds);
      conn_opts.set_clean_session(true);
      conn_opts.set_automatic_reconnect(5, 30); // Retry every 5-30 seconds (was 2-10)

      if (!config_.username.empty()) {
        conn_opts.set_user_name(config_.username);
        conn_opts.set_password(config_.password);
      }

      // Connect
      auto tok = client_->connect(conn_opts);
      tok->wait();

      connected_ = true;

      if (connection_success_callback_) {
        connection_success_callback_();
      }

      return true;

    } catch (const mqtt::exception &exc) {
      std::cerr << "MQTT connection error: " << exc.what() << std::endl;
      connected_ = false;
      return false;
    }
  }

  void Disconnect() {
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

  bool Publish(const std::string &topic, const std::vector<uint8_t> &payload,
               int qos) {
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

  bool IsConnected() const {
    return connected_ && client_ && client_->is_connected();
  }

  void
  SetConnectionLostCallback(std::function<void(const std::string &)> callback) {
    connection_lost_callback_ = callback;
  }

  void SetConnectionSuccessCallback(std::function<void()> callback) {
    connection_success_callback_ = callback;
  }

private:
  MqttConfig config_;
  std::string server_uri_;
  std::unique_ptr<mqtt::async_client> client_;
  std::atomic<bool> connected_;

  std::function<void(const std::string &)> connection_lost_callback_;
  std::function<void()> connection_success_callback_;
};

// MqttClient public implementation

MqttClient::MqttClient(const MqttConfig &config)
    : impl_(std::make_unique<Impl>(config)), config_(config), connected_(false),
      auto_reconnect_(true) {}

MqttClient::~MqttClient() = default;

bool MqttClient::Connect() {
  bool result = impl_->Connect();
  connected_ = result;
  return result;
}

void MqttClient::Disconnect() {
  impl_->Disconnect();
  connected_ = false;
}

bool MqttClient::Publish(const std::string &topic,
                         const std::vector<uint8_t> &payload, int qos) {
  return impl_->Publish(topic, payload, qos);
}

bool MqttClient::IsConnected() const { return impl_->IsConnected(); }

void MqttClient::SetConnectionLostCallback(
    std::function<void(const std::string &)> callback) {
  impl_->SetConnectionLostCallback(callback);
}

void MqttClient::SetConnectionSuccessCallback(std::function<void()> callback) {
  impl_->SetConnectionSuccessCallback(callback);
}

void MqttClient::SetAutoReconnect(bool enabled) { auto_reconnect_ = enabled; }

} // namespace vetraguard
