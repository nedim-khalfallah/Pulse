#include "mqtt_client.h"
#include <iostream>
#include <mqtt/async_client.h>
#include <thread>

namespace pulse {

// ── PIMPL ────────────────────────────────────────────────────────────────────

class PulseMqttClient::Impl {
public:
    Impl(const MqttConfig& cfg, const std::string& agent_id, const std::string& tenant_id)
        : config_(cfg), agent_id_(agent_id), tenant_id_(tenant_id) {

        // port 443 TLS — use ssl:// scheme
        server_uri_ = (cfg.tls ? "ssl://" : "tcp://")
                    + cfg.broker_host + ":"
                    + std::to_string(cfg.broker_port);
    }

    ~Impl() { Disconnect(); }

    bool Connect() {
        try {
            client_ = std::make_unique<mqtt::async_client>(server_uri_, config_.client_id);

            // LWT — published automatically by broker on ungraceful disconnect
            std::string lwt_topic = "pulse/tenant/" + tenant_id_ + "/agents/" + agent_id_ + "/status";
            std::string lwt_payload = R"({"online":false})";
            mqtt::will_options lwt(lwt_topic, lwt_payload, 1, false);

            mqtt::connect_options opts;
            opts.set_keep_alive_interval(config_.keep_alive_seconds);
            opts.set_clean_session(true);
            opts.set_automatic_reconnect(config_.reconnect_interval_seconds,
                                         config_.reconnect_interval_seconds * 6);
            opts.set_will(lwt);

            if (!config_.username.empty()) {
                opts.set_user_name(config_.username);
                opts.set_password(config_.password);
            }

            if (config_.tls) {
                mqtt::ssl_options ssl;
                ssl.set_verify(false);
                ssl.set_enable_server_cert_auth(false);
                opts.set_ssl(ssl);
            }

            client_->set_connection_lost_handler([this](const std::string& cause) {
                if (!cause.empty())
                    std::cerr << "[MQTT] Connection lost: " << cause << "\n";
                connected_ = false;
                if (conn_lost_cb_) conn_lost_cb_(cause);
            });

            client_->set_connected_handler([this](const std::string&) {
                connected_ = true;
                if (is_initial_connect_) {
                    is_initial_connect_ = false;
                } else {
                    reconnect_count_++;
                }
                // Re-subscribe to commands topic after reconnect
                SubscribeCommands();
                if (conn_ok_cb_) conn_ok_cb_();
            });

            client_->set_message_callback([this](mqtt::const_message_ptr msg) {
                std::string topic   = msg->get_topic();
                std::string payload = msg->to_string();
                auto it = subscriptions_.find(topic);
                if (it != subscriptions_.end())
                    it->second(payload);
            });

            client_->connect(opts)->wait();
            connected_ = true;
            SubscribeCommands();
            if (conn_ok_cb_) conn_ok_cb_();
            return true;

        } catch (const mqtt::exception& e) {
            std::cerr << "[MQTT] Connect error: " << e.what() << "\n";
            connected_ = false;
            return false;
        }
    }

    void Disconnect() {
        if (client_ && connected_) {
            try { client_->disconnect()->wait_for(std::chrono::seconds(5)); }
            catch (...) {}
            connected_ = false;
        }
    }

    bool Publish(const std::string& topic,
                 const std::vector<uint8_t>& payload, int qos) {
        if (!client_ || !connected_) {
            std::cerr << "[MQTT] Not connected — skipping publish on " << topic << "\n";
            return false;
        }
        try {
            auto msg = mqtt::make_message(topic, payload.data(), payload.size());
            msg->set_qos(qos);
            client_->publish(msg)->wait_for(std::chrono::seconds(10));
            return true;
        } catch (const mqtt::exception& e) {
            std::cerr << "[MQTT] Publish error: " << e.what() << "\n";
            return false;
        }
    }

    bool Subscribe(const std::string& topic,
                   std::function<void(const std::string&)> cb) {
        subscriptions_[topic] = cb;
        if (client_ && connected_) {
            try { client_->subscribe(topic, 1)->wait(); return true; }
            catch (const mqtt::exception& e) {
                std::cerr << "[MQTT] Subscribe error: " << e.what() << "\n";
                return false;
            }
        }
        return true; // will subscribe after (re)connect via set_connected_handler
    }

    bool IsConnected() const {
        return connected_ && client_ && client_->is_connected();
    }

    void SetConnectionLostCallback(std::function<void(const std::string&)> cb) {
        conn_lost_cb_ = cb;
    }
    void SetConnectionSuccessCallback(std::function<void()> cb) {
        conn_ok_cb_ = cb;
    }
    int GetReconnectCount() const { return reconnect_count_.load(); }
    void UpdateCredentials(const std::string& username, const std::string& password) {
        config_.username = username;
        config_.password = password;
    }

private:
    MqttConfig  config_;
    std::string agent_id_;
    std::string tenant_id_;
    std::string server_uri_;

    std::unique_ptr<mqtt::async_client> client_;
    std::atomic<bool> connected_{ false };
    std::atomic<int>  reconnect_count_{ 0 };
    std::atomic<bool> is_initial_connect_{ true };

    std::function<void(const std::string&)> conn_lost_cb_;
    std::function<void()>                   conn_ok_cb_;

    // topic → callback for incoming messages
    std::unordered_map<std::string, std::function<void(const std::string&)>> subscriptions_;

    void SubscribeCommands() {
        // Subscribe to all registered topics after (re)connect
        for (auto& [topic, _] : subscriptions_) {
            try { client_->subscribe(topic, 1); }
            catch (...) {}
        }
    }
};

// ── PulseMqttClient public surface ───────────────────────────────────────────

PulseMqttClient::PulseMqttClient(const MqttConfig& cfg, const std::string& agent_id, const std::string& tenant_id)
    : impl_(std::make_unique<Impl>(cfg, agent_id, tenant_id)),
      config_(cfg), agent_id_(agent_id), tenant_id_(tenant_id) {}

PulseMqttClient::~PulseMqttClient() = default;

bool PulseMqttClient::Connect()    { bool r = impl_->Connect(); connected_ = r; return r; }
void PulseMqttClient::Disconnect() { impl_->Disconnect(); connected_ = false; }
bool PulseMqttClient::IsConnected() const { return impl_->IsConnected(); }

bool PulseMqttClient::Publish(const std::string& topic,
                              const std::vector<uint8_t>& payload, int qos) {
    return impl_->Publish(topic, payload, qos);
}

bool PulseMqttClient::Subscribe(const std::string& topic,
                                std::function<void(const std::string&)> cb) {
    return impl_->Subscribe(topic, cb);
}

void PulseMqttClient::SetConnectionLostCallback(
    std::function<void(const std::string&)> cb) {
    impl_->SetConnectionLostCallback(cb);
}
void PulseMqttClient::SetConnectionSuccessCallback(std::function<void()> cb) {
    impl_->SetConnectionSuccessCallback(cb);
}
void PulseMqttClient::SetAutoReconnect(bool enabled) {
    auto_reconnect_ = enabled;
}
int PulseMqttClient::GetReconnectCount() const {
    return impl_->GetReconnectCount();
}
void PulseMqttClient::UpdateCredentials(const std::string& username, const std::string& password) {
    config_.username = username;
    config_.password = password;
    impl_->UpdateCredentials(username, password);
}

} // namespace pulse
