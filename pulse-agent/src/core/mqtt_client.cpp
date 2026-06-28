#include "mqtt_client.h"
#include <iostream>
#include <mqtt/async_client.h>
#include <thread>
#include <fstream>
#include <windows.h>

namespace pulse {

static std::string WriteEmbeddedCaCert() {
    std::string dir = "C:\\ProgramData\\MediteraSec\\Pulse";
    CreateDirectoryA("C:\\ProgramData", nullptr);
    CreateDirectoryA("C:\\ProgramData\\MediteraSec", nullptr);
    CreateDirectoryA(dir.c_str(), nullptr);
    std::string path = dir + "\\ca.pem";
    std::ofstream f(path, std::ios::out | std::ios::binary);
    if (f.is_open()) {
        const char* pem = "-----BEGIN CERTIFICATE-----\n"
            "MIIFazCCA1OgAwIBAgIRAIIQz7DSQONZRGPgu2OCiwAwDQYJKoZIhvcNAQELBQAw\n"
            "TzELMAkGA1UEBhMCVVMxKTAnBgNVBAoTIEludGVybmV0IFNlY3VyaXR5IFJlc2Vh\n"
            "cmNoIEdyb3VwMRUwEwYDVQQDEwxJU1JHIFJvb3QgWDEwHhcNMTUwNjA0MTEwNDM4\n"
            "WhcNMzUwNjA0MTEwNDM4WjBPMQswCQYDVQQGEwJVUzEpMCcGA1UEChMgSW50ZXJu\n"
            "ZXQgU2VjdXJpdHkgUmVzZWFyY2ggR3JvdXAxFTATBgNVBAMTDElTUkcgUm9vdCBY\n"
            "MTCCAiIwDQYJKoZIhvcNAQEBBQADggIPADCCAgoCggIBAK3oJHP0FDfzm54rVygc\n"
            "h77ct984kIxuPOZXoHj3dcKi/vVqbvYATyjb3miGbESTtrFj/RQSa78f0uoxmyF+\n"
            "0TM8ukj13Xnfs7j/EvEhmkvBioZxaUpmZmyPfjxwv60pIgbz5MDmgK7iS4+3mX6U\n"
            "A5/TR5d8mUgjU+g4rk8Kb4Mu0UlXjIB0ttov0DiNewNwIRt18jA8+o+u3dpjq+sW\n"
            "T8KOEUt+zwvo/7V3LvSye0rgTBIlDHCNAymg4VMk7BPZ7hm/ELNKjD+Jo2FR3qyH\n"
            "B5T0Y3HsLuJvW5iB4YlcNHlsdu87kGJ55tukmi8mxdAQ4Q7e2RCOFvu396j3x+UC\n"
            "B5iPNgiV5+I3lg02dZ77DnKxHZu8A/lJBdiB3QW0KtZB6awBdpUKD9jf1b0SHzUv\n"
            "KBds0pjBqAlkd25HN7rOrFleaJ1/ctaJxQZBKT5ZPt0m9STJEadao0xAH0ahmbWn\n"
            "OlFuhjuefXKnEgV4We0+UXgVCwOPjdAvBbI+e0ocS3MFEvzG6uBQE3xDk3SzynTn\n"
            "jh8BCNAw1FtxNrQHusEwMFxIt4I7mKZ9YIqioymCzLq9gwQbooMDQaHWBfEbwrbw\n"
            "qHyGO0aoSCqI3Haadr8faqU9GY/rOPNk3sgrDQoo//fb4hVC1CLQJ13hef4Y53CI\n"
            "rU7m2Ys6xt0nUW7/vGT1M0NPAgMBAAGjQjBAMA4GA1UdDwEB/wQEAwIBBjAPBgNV\n"
            "HRMBAf8EBTADAQH/MB0GA1UdDgQWBBR5tFnme7bl5AFzgAiIyBpY9umbbjANBgkq\n"
            "hkiG9w0BAQsFAAOCAgEAVR9YqbyyqFDQDLHYGmkgJykIrGF1XIpu+ILlaS/V9lZL\n"
            "ubhzEFnTIZd+50xx+7LSYK05qAvqFyFWhfFQDlnrzuBZ6brJFe+GnY+EgPbk6ZGQ\n"
            "3BebYhtF8GaV0nxvwuo77x/Py9auJ/GpsMiu/X1+mvoiBOv/2X/qkSsisRcOj/KK\n"
            "NFtY2PwByVS5uCbMiogziUwthDyC3+6WVwW6LLv3xLfHTjuCvjHIInNzktHCgKQ5\n"
            "ORAzI4JMPJ+GslWYHb4phowim57iaztXOoJwTdwJx4nLCgdNbOhdjsnvzqvHu7Ur\n"
            "TkXWStAmzOVyyghqpZXjFaH3pO3JLF+l+/+sKAIuvtd7u+Nxe5AW0wdeRlN8NwdC\n"
            "jNPElpzVmbUq4JUagEiuTDkHzsxHpFKVK7q4+63SM1N95R1NbdWhscdCb+ZAJzVc\n"
            "oyi3B43njTOQ5yOf+1CceWxG1bQVs5ZufpsMljq4Ui0/1lvh+wjChP4kqKOJ2qxq\n"
            "4RgqsahDYVvTH9w7jXbyLeiNdd8XM2w9U/t7y0Ff/9yi0GE44Za4rF2LN9d11TPA\n"
            "mRGunUHBcnWEvgJBQl9nJEiU0Zsnvgc/ubhPgXRR4Xq37Z0j4r7g1SgEEzwxA57d\n"
            "emyPxgcYxn/eR44/KJ4EBs+lVDR3veyJm+kXQ99b21/+jh5Xos1AnX5iItreGCc=\n"
            "-----END CERTIFICATE-----\n";
        f.write(pem, strlen(pem));
    }
    return path;
}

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
#ifdef PULSE_DEBUG_BUILD
                if (config_.broker_host == "localhost" || config_.broker_host == "127.0.0.1") {
                    ssl.set_verify(false);
                    ssl.set_enable_server_cert_auth(false);
                } else {
                    ssl.set_verify(true);
                    ssl.set_enable_server_cert_auth(true);
                    std::string ca_path = WriteEmbeddedCaCert();
                    ssl.set_trust_store(ca_path);
                }
#else
                ssl.set_verify(true);
                ssl.set_enable_server_cert_auth(true);
                std::string ca_path = WriteEmbeddedCaCert();
                ssl.set_trust_store(ca_path);
#endif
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

                // Write mqtt_connected.flag to ProgramData
                try {
                    std::ofstream f("C:\\ProgramData\\MediteraSec\\Pulse\\mqtt_connected.flag");
                    if (f.is_open()) {
                        f << "connected";
                    }
                } catch (...) {}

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
            
            // Write mqtt_connected.flag to ProgramData
            try {
                std::ofstream f("C:\\ProgramData\\MediteraSec\\Pulse\\mqtt_connected.flag");
                if (f.is_open()) {
                    f << "connected";
                }
            } catch (...) {}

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
            if (!client_->publish(msg)->wait_for(std::chrono::seconds(2))) {
                std::cerr << "[MQTT] Publish timed out on topic: " << topic << "\n";
                return false;
            }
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
