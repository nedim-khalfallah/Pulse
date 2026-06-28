#pragma once

#include <string>
#include <vector>
#include <mutex>

struct sqlite3;

namespace pulse {

class PulseMqttClient;

class OfflineQueue {
public:
    OfflineQueue();
    ~OfflineQueue();

    bool Init(const std::string& db_path, const std::string& queue_key, const std::string& api_key, const std::string& hmac_key);
    bool Enqueue(const std::string& topic, const std::vector<uint8_t>& payload);
    bool Drain(PulseMqttClient* mqtt_client);
    int GetQueuedCount();

private:
    bool CreateSchema();
    void EvictOldOrExcess();
    void UpdateSignature();
    
    bool Encrypt(const std::vector<uint8_t>& plaintext, std::vector<uint8_t>& ciphertext, std::vector<uint8_t>& iv, std::vector<uint8_t>& tag);
    bool Decrypt(const std::vector<uint8_t>& ciphertext, const std::vector<uint8_t>& iv, const std::vector<uint8_t>& tag, std::vector<uint8_t>& plaintext);

    std::string db_path_;
    std::string hmac_key_;
    std::vector<uint8_t> encryption_key_;
    sqlite3* db_ = nullptr;
    std::mutex mutex_;
};

} // namespace pulse
