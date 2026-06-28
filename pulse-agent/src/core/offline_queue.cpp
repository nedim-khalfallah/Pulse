#include "offline_queue.h"
#include "mqtt_client.h"
#include "service.h"
#include <sqlite3.h>
#include <openssl/evp.h>
#include <openssl/sha.h>
#include <openssl/rand.h>
#include <iostream>
#include <fstream>
#include <windows.h>
#include <bcrypt.h>

static std::string ComputeFileHMAC(const std::string& filepath, const std::string& key) {
    std::ifstream f(filepath, std::ios::binary);
    if (!f.is_open()) return "";

    BCRYPT_ALG_HANDLE hAlg = NULL;
    BCRYPT_HASH_HANDLE hHash = NULL;
    DWORD cbCmd = 0, cbHash = 0, cbHashObject = 0;
    PBYTE pbHashObject = NULL;
    PBYTE pbHash = NULL;
    std::string hexResult = "";

    NTSTATUS status = BCryptOpenAlgorithmProvider(&hAlg, BCRYPT_SHA256_ALGORITHM, NULL, BCRYPT_ALG_HANDLE_HMAC_FLAG);
    if (status < 0) return "";

    if (BCryptGetProperty(hAlg, BCRYPT_OBJECT_LENGTH, (PBYTE)&cbHashObject, sizeof(DWORD), &cbCmd, 0) < 0 ||
        BCryptGetProperty(hAlg, BCRYPT_HASH_LENGTH, (PBYTE)&cbHash, sizeof(DWORD), &cbCmd, 0) < 0) {
        BCryptCloseAlgorithmProvider(hAlg, 0);
        return "";
    }

    pbHashObject = (PBYTE)HeapAlloc(GetProcessHeap(), 0, cbHashObject);
    pbHash = (PBYTE)HeapAlloc(GetProcessHeap(), 0, cbHash);

    if (pbHashObject && pbHash) {
        status = BCryptCreateHash(hAlg, &hHash, pbHashObject, cbHashObject, (PUCHAR)key.data(), (ULONG)key.size(), 0);
        if (status >= 0) {
            char buffer[4096];
            while (f.good()) {
                f.read(buffer, sizeof(buffer));
                std::streamsize bytes_read = f.gcount();
                if (bytes_read > 0) {
                    BCryptHashData(hHash, (PUCHAR)buffer, (ULONG)bytes_read, 0);
                }
            }
            status = BCryptFinishHash(hHash, pbHash, cbHash, 0);
            if (status >= 0) {
                char hex[3]{};
                for (DWORD i = 0; i < cbHash; ++i) {
                    sprintf_s(hex, "%02x", pbHash[i]);
                    hexResult += hex;
                }
            }
            BCryptDestroyHash(hHash);
        }
    }

    if (pbHashObject) HeapFree(GetProcessHeap(), 0, pbHashObject);
    if (pbHash) HeapFree(GetProcessHeap(), 0, pbHash);
    BCryptCloseAlgorithmProvider(hAlg, 0);

    return hexResult;
}

namespace pulse {

OfflineQueue::OfflineQueue() = default;

OfflineQueue::~OfflineQueue() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (db_) {
        sqlite3_close(db_);
        db_ = nullptr;
    }
}

bool OfflineQueue::Init(const std::string& db_path, const std::string& queue_key, const std::string& api_key, const std::string& hmac_key) {
    std::lock_guard<std::mutex> lock(mutex_);
    db_path_ = db_path;
    hmac_key_ = hmac_key;

    if (!hmac_key_.empty()) {
        std::ifstream db_check(db_path_, std::ios::binary);
        if (db_check.is_open()) {
            db_check.close();

            std::string sig_path = db_path_ + ".sig";
            std::string expected_sig = "";
            std::ifstream sig_file(sig_path);
            if (sig_file.is_open()) {
                sig_file >> expected_sig;
                sig_file.close();
            }

            std::string computed_sig = ComputeFileHMAC(db_path_, hmac_key_);
            if (expected_sig.empty() || computed_sig.empty() || expected_sig != computed_sig) {
                WindowsService::LogWarning("[OfflineQueue] Database integrity check failed! Re-creating database to prevent tampering.");
                DeleteFileA(db_path_.c_str());
                DeleteFileA(sig_path.c_str());
            } else {
                WindowsService::LogInfo("[OfflineQueue] Database integrity check passed.");
            }
        }
    }

    if (!queue_key.empty()) {
        encryption_key_.assign(queue_key.begin(), queue_key.end());
    } else {
        // Derive 256-bit encryption key using SHA256 of the API key
        encryption_key_.resize(SHA256_DIGEST_LENGTH);
        SHA256(reinterpret_cast<const unsigned char*>(api_key.data()), api_key.size(), encryption_key_.data());
    }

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

    UpdateSignature();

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
    UpdateSignature();
    return true;
}

bool OfflineQueue::Drain(PulseMqttClient* mqtt_client) {
    if (!mqtt_client) return false;

    WindowsService::LogInfo("[OfflineQueue] Draining offline queue...");

    struct OfflineItem {
        long long id;
        std::string topic;
        std::vector<uint8_t> plaintext;
    };

    const int chunk_size = 50;
    bool success = true;

    while (true) {
        std::vector<OfflineItem> chunk;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (!db_) return false;

            const char* sql = "SELECT id, topic, payload, iv, tag FROM queue ORDER BY queued_at ASC LIMIT ?;";
            sqlite3_stmt* stmt = nullptr;
            int rc = sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr);
            if (rc != SQLITE_OK) {
                WindowsService::LogError("[OfflineQueue] Failed to prepare select stmt: " + std::string(sqlite3_errmsg(db_)));
                return false;
            }

            sqlite3_bind_int(stmt, 1, chunk_size);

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
                    
                    // Delete corrupted entry immediately
                    sqlite3_stmt* del_stmt = nullptr;
                    if (sqlite3_prepare_v2(db_, "DELETE FROM queue WHERE id = ?;", -1, &del_stmt, nullptr) == SQLITE_OK) {
                        sqlite3_bind_int64(del_stmt, 1, id);
                        sqlite3_step(del_stmt);
                        sqlite3_finalize(del_stmt);
                    }
                    UpdateSignature();
                    continue;
                }

                chunk.push_back({id, topic, std::move(plaintext)});
            }

            sqlite3_finalize(stmt);
        }

        if (chunk.empty()) {
            break; // No more items to drain
        }

        // Publish outside the lock
        std::vector<long long> successful_ids;
        for (auto& item : chunk) {
            if (mqtt_client->Publish(item.topic, item.plaintext, 1)) {
                successful_ids.push_back(item.id);
            } else {
                WindowsService::LogWarning("[OfflineQueue] Failed to publish message id=" + std::to_string(item.id) + " during drain. Stopping drain operation.");
                success = false;
                break;
            }
        }

        // Delete successful publishes under lock
        if (!successful_ids.empty()) {
            std::lock_guard<std::mutex> lock(mutex_);
            if (db_) {
                for (long long id : successful_ids) {
                    sqlite3_stmt* del_stmt = nullptr;
                    if (sqlite3_prepare_v2(db_, "DELETE FROM queue WHERE id = ?;", -1, &del_stmt, nullptr) == SQLITE_OK) {
                        sqlite3_bind_int64(del_stmt, 1, id);
                        sqlite3_step(del_stmt);
                        sqlite3_finalize(del_stmt);
                    }
                }
                UpdateSignature();
            }
        }

        if (!success) {
            break;
        }
    }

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

    // 2. Check event count
    int event_count = 0;
    sqlite3_stmt* stmt = nullptr;
    if (sqlite3_prepare_v2(db_, "SELECT COUNT(*) FROM queue;", -1, &stmt, nullptr) == SQLITE_OK) {
        if (sqlite3_step(stmt) == SQLITE_ROW) {
            event_count = sqlite3_column_int(stmt, 0);
        }
        sqlite3_finalize(stmt);
        stmt = nullptr;
    }

    if (event_count > 50000) {
        int excess = event_count - 50000;
        WindowsService::LogWarning("[OfflineQueue] Queue event count (" + std::to_string(event_count) + ") exceeds 50,000 limit. Evicting oldest " + std::to_string(excess) + " records.");
        std::string delete_sql = "DELETE FROM queue WHERE id IN (SELECT id FROM queue ORDER BY queued_at ASC LIMIT " + std::to_string(excess) + ");";
        sqlite3_exec(db_, delete_sql.c_str(), nullptr, nullptr, nullptr);
    }

    // 3. Check DB size (PRAGMA page_count * page_size)
    long long db_size = 0;
    if (sqlite3_prepare_v2(db_, "PRAGMA page_count;", -1, &stmt, nullptr) == SQLITE_OK) {
        if (sqlite3_step(stmt) == SQLITE_ROW) {
            long long pages = sqlite3_column_int64(stmt, 0);
            sqlite3_finalize(stmt);
            stmt = nullptr;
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

void OfflineQueue::UpdateSignature() {
    if (hmac_key_.empty() || db_path_.empty()) return;

    std::string computed_sig = ComputeFileHMAC(db_path_, hmac_key_);
    if (!computed_sig.empty()) {
        std::ofstream sig_file(db_path_ + ".sig");
        if (sig_file.is_open()) {
            sig_file << computed_sig;
            sig_file.close();
        }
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
