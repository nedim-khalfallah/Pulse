#include "offline_queue.h"
#include "mqtt_client.h"
#include "service.h"
#include <sqlite3.h>
#include <openssl/evp.h>
#include <openssl/sha.h>
#include <openssl/rand.h>
#include <iostream>

namespace pulse {

OfflineQueue::OfflineQueue() = default;

OfflineQueue::~OfflineQueue() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (db_) {
        sqlite3_close(db_);
        db_ = nullptr;
    }
}

bool OfflineQueue::Init(const std::string& db_path, const std::string& api_key) {
    std::lock_guard<std::mutex> lock(mutex_);
    db_path_ = db_path;

    // Derive 256-bit encryption key using SHA256 of the API key
    encryption_key_.resize(SHA256_DIGEST_LENGTH);
    SHA256(reinterpret_cast<const unsigned char*>(api_key.data()), api_key.size(), encryption_key_.data());

    int rc = sqlite3_open_v2(db_path_.c_str(), &db_, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX, nullptr);
    if (rc != SQLITE_OK) {
        WindowsService::LogError("[OfflineQueue] Failed to open SQLite DB: " + std::string(sqlite3_errmsg(db_)));
        if (db_) {
            sqlite3_close(db_);
            db_ = nullptr;
        }
        return false;
    }

    if (!CreateSchema()) {
        return false;
    }

    WindowsService::LogInfo("[OfflineQueue] Initialized database at: " + db_path_);
    return true;
}

bool OfflineQueue::CreateSchema() {
    const char* sql = "CREATE TABLE IF NOT EXISTS queue ("
                      "id INTEGER PRIMARY KEY AUTOINCREMENT, "
                      "topic TEXT, "
                      "payload BLOB, "
                      "iv BLOB, "
                      "tag BLOB, "
                      "queued_at DATETIME DEFAULT CURRENT_TIMESTAMP, "
                      "attempts INTEGER DEFAULT 0);";

    char* errMsg = nullptr;
    int rc = sqlite3_exec(db_, sql, nullptr, nullptr, &errMsg);
    if (rc != SQLITE_OK) {
        WindowsService::LogError("[OfflineQueue] Failed to create schema: " + std::string(errMsg));
        sqlite3_free(errMsg);
        return false;
    }
    return true;
}

bool OfflineQueue::Enqueue(const std::string& topic, const std::vector<uint8_t>& payload) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!db_) return false;

    std::vector<uint8_t> ciphertext, iv, tag;
    if (!Encrypt(payload, ciphertext, iv, tag)) {
        WindowsService::LogError("[OfflineQueue] Failed to encrypt payload for enqueue");
        return false;
    }

    const char* sql = "INSERT INTO queue (topic, payload, iv, tag) VALUES (?, ?, ?, ?);";
    sqlite3_stmt* stmt = nullptr;
    int rc = sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr);
    if (rc != SQLITE_OK) {
        WindowsService::LogError("[OfflineQueue] Failed to prepare insert stmt: " + std::string(sqlite3_errmsg(db_)));
        return false;
    }

    sqlite3_bind_text(stmt, 1, topic.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_blob(stmt, 2, ciphertext.data(), static_cast<int>(ciphertext.size()), SQLITE_TRANSIENT);
    sqlite3_bind_blob(stmt, 3, iv.data(), static_cast<int>(iv.size()), SQLITE_TRANSIENT);
    sqlite3_bind_blob(stmt, 4, tag.data(), static_cast<int>(tag.size()), SQLITE_TRANSIENT);

    rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);

    if (rc != SQLITE_DONE) {
        WindowsService::LogError("[OfflineQueue] Failed to execute insert stmt: " + std::string(sqlite3_errmsg(db_)));
        return false;
    }

    EvictOldOrExcess();
    return true;
}

bool OfflineQueue::Drain(PulseMqttClient* mqtt_client) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!db_) return false;

    WindowsService::LogInfo("[OfflineQueue] Draining offline queue...");

    const char* sql = "SELECT id, topic, payload, iv, tag FROM queue ORDER BY queued_at ASC;";
    sqlite3_stmt* stmt = nullptr;
    int rc = sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr);
    if (rc != SQLITE_OK) {
        WindowsService::LogError("[OfflineQueue] Failed to prepare select stmt: " + std::string(sqlite3_errmsg(db_)));
        return false;
    }

    bool success = true;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        long long id = sqlite3_column_int64(stmt, 0);
        std::string topic = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 1));
        
        const void* payload_data = sqlite3_column_blob(stmt, 2);
        int payload_bytes = sqlite3_column_bytes(stmt, 2);
        std::vector<uint8_t> ciphertext(reinterpret_cast<const uint8_t*>(payload_data), reinterpret_cast<const uint8_t*>(payload_data) + payload_bytes);

        const void* iv_data = sqlite3_column_blob(stmt, 3);
        int iv_bytes = sqlite3_column_bytes(stmt, 3);
        std::vector<uint8_t> iv(reinterpret_cast<const uint8_t*>(iv_data), reinterpret_cast<const uint8_t*>(iv_data) + iv_bytes);

        const void* tag_data = sqlite3_column_blob(stmt, 4);
        int tag_bytes = sqlite3_column_bytes(stmt, 4);
        std::vector<uint8_t> tag(reinterpret_cast<const uint8_t*>(tag_data), reinterpret_cast<const uint8_t*>(tag_data) + tag_bytes);

        std::vector<uint8_t> plaintext;
        if (!Decrypt(ciphertext, iv, tag, plaintext)) {
            WindowsService::LogError("[OfflineQueue] Decryption failed for queued message id=" + std::to_string(id) + ". Evicting corrupted record.");
            // Delete corrupted entry
            sqlite3_stmt* del_stmt = nullptr;
            if (sqlite3_prepare_v2(db_, "DELETE FROM queue WHERE id = ?;", -1, &del_stmt, nullptr) == SQLITE_OK) {
                sqlite3_bind_int64(del_stmt, 1, id);
                sqlite3_step(del_stmt);
                sqlite3_finalize(del_stmt);
            }
            continue;
        }

        // Attempt to publish
        if (mqtt_client->Publish(topic, plaintext, 1)) {
            // Delete from queue on success
            sqlite3_stmt* del_stmt = nullptr;
            if (sqlite3_prepare_v2(db_, "DELETE FROM queue WHERE id = ?;", -1, &del_stmt, nullptr) == SQLITE_OK) {
                sqlite3_bind_int64(del_stmt, 1, id);
                sqlite3_step(del_stmt);
                sqlite3_finalize(del_stmt);
            }
        } else {
            WindowsService::LogWarning("[OfflineQueue] Failed to publish message id=" + std::to_string(id) + " during drain. Stopping drain operation.");
            success = false;
            break;
        }
    }

    sqlite3_finalize(stmt);
    return success;
}

int OfflineQueue::GetQueuedCount() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!db_) return 0;

    const char* sql = "SELECT COUNT(*) FROM queue;";
    sqlite3_stmt* stmt = nullptr;
    int count = 0;
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) == SQLITE_OK) {
        if (sqlite3_step(stmt) == SQLITE_ROW) {
            count = sqlite3_column_int(stmt, 0);
        }
        sqlite3_finalize(stmt);
    }
    return count;
}

void OfflineQueue::EvictOldOrExcess() {
    // 1. Evict files older than 24 hours
    sqlite3_exec(db_, "DELETE FROM queue WHERE queued_at < datetime('now', '-24 hours');", nullptr, nullptr, nullptr);

    // 2. Check DB size (PRAGMA page_count * page_size)
    long long db_size = 0;
    sqlite3_stmt* stmt = nullptr;
    if (sqlite3_prepare_v2(db_, "PRAGMA page_count;", -1, &stmt, nullptr) == SQLITE_OK) {
        if (sqlite3_step(stmt) == SQLITE_ROW) {
            long long pages = sqlite3_column_int64(stmt, 0);
            sqlite3_finalize(stmt);
            if (sqlite3_prepare_v2(db_, "PRAGMA page_size;", -1, &stmt, nullptr) == SQLITE_OK) {
                if (sqlite3_step(stmt) == SQLITE_ROW) {
                    long long page_size = sqlite3_column_int64(stmt, 0);
                    db_size = pages * page_size;
                }
            }
        }
    }
    if (stmt) sqlite3_finalize(stmt);

    // If size > 50MB, delete oldest 100 entries and vacuum
    if (db_size > 50 * 1024 * 1024) {
        WindowsService::LogWarning("[OfflineQueue] Database size (" + std::to_string(db_size) + " bytes) exceeds 50MB limit. Evicting oldest records.");
        sqlite3_exec(db_, "DELETE FROM queue WHERE id IN (SELECT id FROM queue ORDER BY queued_at ASC LIMIT 100);", nullptr, nullptr, nullptr);
        sqlite3_exec(db_, "VACUUM;", nullptr, nullptr, nullptr);
    }
}

bool OfflineQueue::Encrypt(const std::vector<uint8_t>& plaintext, std::vector<uint8_t>& ciphertext, std::vector<uint8_t>& iv, std::vector<uint8_t>& tag) {
    EVP_CIPHER_CTX* ctx = EVP_CIPHER_CTX_new();
    if (!ctx) return false;

    if (EVP_EncryptInit_ex(ctx, EVP_aes_256_gcm(), nullptr, nullptr, nullptr) != 1) {
        EVP_CIPHER_CTX_free(ctx);
        return false;
    }

    iv.resize(12);
    if (RAND_bytes(iv.data(), 12) != 1) {
        EVP_CIPHER_CTX_free(ctx);
        return false;
    }

    if (EVP_EncryptInit_ex(ctx, nullptr, nullptr, encryption_key_.data(), iv.data()) != 1) {
        EVP_CIPHER_CTX_free(ctx);
        return false;
    }

    ciphertext.resize(plaintext.size());
    int len = 0;
    if (EVP_EncryptUpdate(ctx, ciphertext.data(), &len, plaintext.data(), static_cast<int>(plaintext.size())) != 1) {
        EVP_CIPHER_CTX_free(ctx);
        return false;
    }
    int ciphertext_len = len;

    if (EVP_EncryptFinal_ex(ctx, ciphertext.data() + len, &len) != 1) {
        EVP_CIPHER_CTX_free(ctx);
        return false;
    }
    ciphertext_len += len;
    ciphertext.resize(ciphertext_len);

    tag.resize(16);
    if (EVP_CIPHER_CTX_ctrl(ctx, EVP_CTRL_GCM_GET_TAG, 16, tag.data()) != 1) {
        EVP_CIPHER_CTX_free(ctx);
        return false;
    }

    EVP_CIPHER_CTX_free(ctx);
    return true;
}

bool OfflineQueue::Decrypt(const std::vector<uint8_t>& ciphertext, const std::vector<uint8_t>& iv, const std::vector<uint8_t>& tag, std::vector<uint8_t>& plaintext) {
    EVP_CIPHER_CTX* ctx = EVP_CIPHER_CTX_new();
    if (!ctx) return false;

    if (EVP_DecryptInit_ex(ctx, EVP_aes_256_gcm(), nullptr, nullptr, nullptr) != 1) {
        EVP_CIPHER_CTX_free(ctx);
        return false;
    }

    if (EVP_DecryptInit_ex(ctx, nullptr, nullptr, encryption_key_.data(), iv.data()) != 1) {
        EVP_CIPHER_CTX_free(ctx);
        return false;
    }

    plaintext.resize(ciphertext.size());
    int len = 0;
    if (EVP_DecryptUpdate(ctx, plaintext.data(), &len, ciphertext.data(), static_cast<int>(ciphertext.size())) != 1) {
        EVP_CIPHER_CTX_free(ctx);
        return false;
    }
    int plaintext_len = len;

    if (EVP_CIPHER_CTX_ctrl(ctx, EVP_CTRL_GCM_SET_TAG, 16, const_cast<uint8_t*>(tag.data())) != 1) {
        EVP_CIPHER_CTX_free(ctx);
        return false;
    }

    int ret = EVP_DecryptFinal_ex(ctx, plaintext.data() + len, &len);
    EVP_CIPHER_CTX_free(ctx);

    if (ret > 0) {
        plaintext_len += len;
        plaintext.resize(plaintext_len);
        return true;
    } else {
        return false;
    }
}

} // namespace pulse
