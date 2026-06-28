#include "config.h"
#include <fstream>
#include <iostream>
#include <algorithm>
#include <cctype>
#include <nlohmann/json.hpp>
#include <windows.h>
#include <bcrypt.h>

#pragma comment(lib, "bcrypt.lib")
#include <wincrypt.h>
#pragma comment(lib, "crypt32.lib")

using json = nlohmann::json;

namespace pulse {

static std::vector<uint8_t> Base64Decode(const std::string& input) {
    DWORD decoded_len = 0;
    if (!CryptStringToBinaryA(input.c_str(), (DWORD)input.length(), CRYPT_STRING_BASE64, nullptr, &decoded_len, nullptr, nullptr)) {
        return {};
    }
    std::vector<uint8_t> out(decoded_len);
    if (!CryptStringToBinaryA(input.c_str(), (DWORD)input.length(), CRYPT_STRING_BASE64, out.data(), &decoded_len, nullptr, nullptr)) {
        return {};
    }
    return out;
}

static std::string DpapiDecrypt(const std::string& base64_input) {
    std::vector<uint8_t> encrypted_bytes = Base64Decode(base64_input);
    if (encrypted_bytes.empty()) return "";

    DATA_BLOB data_in;
    data_in.pbData = encrypted_bytes.data();
    data_in.cbData = (DWORD)encrypted_bytes.size();

    DATA_BLOB data_out;
    if (CryptUnprotectData(&data_in, nullptr, nullptr, nullptr, nullptr, 0, &data_out)) {
        std::string decrypted((char*)data_out.pbData, data_out.cbData);
        LocalFree(data_out.pbData);
        return decrypted;
    }
    return "";
}

static std::string Base64Encode(const std::vector<uint8_t>& input) {
    DWORD encoded_len = 0;
    if (!CryptBinaryToStringA(input.data(), (DWORD)input.size(), CRYPT_STRING_BASE64 | CRYPT_STRING_NOCRLF, nullptr, &encoded_len)) {
        return "";
    }
    std::string out(encoded_len, '\0');
    if (!CryptBinaryToStringA(input.data(), (DWORD)input.size(), CRYPT_STRING_BASE64 | CRYPT_STRING_NOCRLF, &out[0], &encoded_len)) {
        return "";
    }
    if (!out.empty() && out.back() == '\0') {
        out.pop_back();
    }
    out.erase(out.find_last_not_of(" \t\r\n") + 1);
    return out;
}

static std::string DpapiEncrypt(const std::string& input) {
    if (input.empty()) return "";

    DATA_BLOB data_in;
    data_in.pbData = (BYTE*)input.data();
    data_in.cbData = (DWORD)input.size();

    DATA_BLOB data_out;
    if (CryptProtectData(&data_in, L"PulseData", nullptr, nullptr, nullptr, CRYPTPROTECT_LOCAL_MACHINE, &data_out)) {
        std::vector<uint8_t> encrypted_bytes(data_out.pbData, data_out.pbData + data_out.cbData);
        LocalFree(data_out.pbData);
        return Base64Encode(encrypted_bytes);
    }
    return "";
}

std::string ConfigManager::DpapiDecrypt(const std::string& base64_input) {
    return pulse::DpapiDecrypt(base64_input);
}

std::string ConfigManager::DpapiEncrypt(const std::string& input) {
    return pulse::DpapiEncrypt(input);
}

static bool g_config_tampered = false;

bool ConfigManager::IsConfigTampered() {
    return g_config_tampered;
}

static std::string ComputeHMACSHA256(const std::string& data, const std::string& key) {
    BCRYPT_ALG_HANDLE hAlg = NULL;
    BCRYPT_HASH_HANDLE hHash = NULL;
    DWORD cbCmd = 0, cbHash = 0, cbHashObject = 0;
    PBYTE pbHashObject = NULL;
    PBYTE pbHash = NULL;
    std::string hexResult = "";

    NTSTATUS status = BCryptOpenAlgorithmProvider(&hAlg, BCRYPT_SHA256_ALGORITHM, NULL, BCRYPT_ALG_HANDLE_HMAC_FLAG);
    if (status < 0) return "";

    status = BCryptGetProperty(hAlg, BCRYPT_OBJECT_LENGTH, (PBYTE)&cbHashObject, sizeof(DWORD), &cbCmd, 0);
    if (status < 0) {
        BCryptCloseAlgorithmProvider(hAlg, 0);
        return "";
    }

    status = BCryptGetProperty(hAlg, BCRYPT_HASH_LENGTH, (PBYTE)&cbHash, sizeof(DWORD), &cbCmd, 0);
    if (status < 0) {
        BCryptCloseAlgorithmProvider(hAlg, 0);
        return "";
    }

    pbHashObject = (PBYTE)HeapAlloc(GetProcessHeap(), 0, cbHashObject);
    pbHash = (PBYTE)HeapAlloc(GetProcessHeap(), 0, cbHash);

    if (pbHashObject && pbHash) {
        status = BCryptCreateHash(hAlg, &hHash, pbHashObject, cbHashObject, (PUCHAR)key.data(), (ULONG)key.size(), 0);
        if (status >= 0) {
            status = BCryptHashData(hHash, (PUCHAR)data.data(), (ULONG)data.size(), 0);
            if (status >= 0) {
                status = BCryptFinishHash(hHash, pbHash, cbHash, 0);
                if (status >= 0) {
                    char hex[3]{};
                    for (DWORD i = 0; i < cbHash; ++i) {
                        sprintf_s(hex, "%02x", pbHash[i]);
                        hexResult += hex;
                    }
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

static bool ReadFileContent(const std::string& path, std::string& out_content) {
    std::ifstream f(path, std::ios::binary);
    if (!f.is_open()) return false;
    out_content.assign((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());
    return true;
}

static bool WriteFileContent(const std::string& path, const std::string& content) {
    std::ofstream f(path, std::ios::binary);
    if (!f.is_open()) return false;
    f.write(content.data(), content.size());
    return true;
}

bool ConfigManager::ReSignConfig(const std::string& config_path, const std::string& config_data) {
    std::string key = "";
    try {
        json j = json::parse(config_data);
        if (j.contains("config_hmac_secret_dpapi")) {
            std::string dpapi_secret = j["config_hmac_secret_dpapi"].get<std::string>();
            if (!dpapi_secret.empty()) {
                key = DpapiDecrypt(dpapi_secret);
            }
        }
    } catch (...) {
        return false;
    }
    if (key.empty()) return false;

    std::string computed_sig = ComputeHMACSHA256(config_data, key);

    std::string sig_path = config_path;
    size_t pos = sig_path.find(".json");
    if (pos != std::string::npos) {
        sig_path.replace(pos, 5, ".sig");
    } else {
        sig_path += ".sig";
    }

    std::string backup_path = config_path;
    if (pos != std::string::npos) {
        backup_path.replace(pos, 5, ".backup");
    } else {
        backup_path += ".backup";
    }
    std::string backup_sig_path = backup_path + ".sig";

    WriteFileContent(config_path, config_data);
    WriteFileContent(sig_path, computed_sig);
    WriteFileContent(backup_path, config_data);
    WriteFileContent(backup_sig_path, computed_sig);
    return true;
}

bool ConfigManager::LoadConfig(const std::string& path, AgentConfig& out) {
    SetDefaults(out);

    std::string config_path = path;
    std::string sig_path = path;
    size_t pos = sig_path.find(".json");
    if (pos != std::string::npos) {
        sig_path.replace(pos, 5, ".sig");
    } else {
        sig_path += ".sig";
    }

    std::string backup_path = path;
    if (pos != std::string::npos) {
        backup_path.replace(pos, 5, ".backup");
    } else {
        backup_path += ".backup";
    }

    std::string backup_sig_path = backup_path + ".sig";
    // Read the file data
    std::string config_data;
    if (!ReadFileContent(config_path, config_data)) {
        std::cerr << "[Config] Cannot read: " << config_path << "\n";
        return false;
    }

    std::string key = "";
    try {
        json j = json::parse(config_data);
        if (j.contains("config_hmac_secret_dpapi")) {
            std::string dpapi_secret = j["config_hmac_secret_dpapi"].get<std::string>();
            if (!dpapi_secret.empty()) {
                std::string decrypted = DpapiDecrypt(dpapi_secret);
                if (!decrypted.empty()) {
                    key = decrypted;
                } else {
                    std::cerr << "[Config] Failed to decrypt config_hmac_secret_dpapi via DPAPI.\n";
                }
            }
        }
    } catch (...) {
        // If JSON parsing fails, signature check will naturally fail
    }

    if (key.empty()) {
        std::cerr << "[Config] No valid HMAC key available. Config loading aborted.\n";
        return false;
    }

    std::string computed_sig = ComputeHMACSHA256(config_data, key);

    // Check if signature file exists
    std::string expected_sig;
    if (!ReadFileContent(sig_path, expected_sig)) {
        // Signature file does not exist, initial config setup
        std::cout << "[Config] Signature file not found. Writing new signature and creating backup...\n";
        WriteFileContent(sig_path, computed_sig);
        WriteFileContent(backup_path, config_data);
        WriteFileContent(backup_sig_path, computed_sig);
    } else {
        // Trim whitespace from expected signature
        expected_sig.erase(expected_sig.begin(), std::find_if(expected_sig.begin(), expected_sig.end(), [](unsigned char ch) {
            return !std::isspace(ch);
        }));
        expected_sig.erase(std::find_if(expected_sig.rbegin(), expected_sig.rend(), [](unsigned char ch) {
            return !std::isspace(ch);
        }).base(), expected_sig.end());

        if (computed_sig != expected_sig) {
            extern bool g_config_signature_valid;
            g_config_signature_valid = false;
            g_config_tampered = true;

            // Attempt rollback to backup
            std::string backup_data, backup_sig;
            if (ReadFileContent(backup_path, backup_data) && ReadFileContent(backup_sig_path, backup_sig)) {
                WriteFileContent(config_path, backup_data);
                WriteFileContent(sig_path, backup_sig);
                config_data = backup_data;
                std::cerr << "[Config] Backup successfully restored.\n";
            } else {
                std::cerr << "[Config] CRITICAL: Backup config or signature is missing. Cannot restore.\n";
                return false;
            }
        }
    }

    try {
        json j = json::parse(config_data);

        // Identity
        out.agent_id      = j.value("agent_id",  "");
        out.tenant_id     = j.value("tenant_id", "");
        if (j.contains("api_key_dpapi")) {
            out.api_key   = DpapiDecrypt(j.value("api_key_dpapi", ""));
        } else {
            out.api_key   = j.value("api_key", "");
        }
        out.api_url       = j.value("api_url", "");
        out.dashboard_url = j.value("dashboard_url", "");
        out.config_hmac_secret_dpapi = j.value("config_hmac_secret_dpapi", "");
        if (j.contains("queue_encryption_key_dpapi")) {
            out.queue_encryption_key = DpapiDecrypt(j.value("queue_encryption_key_dpapi", ""));
        }


        // MQTT (written by WPF wizard from provisioning response)
        if (j.contains("mqtt")) {
            auto& m = j["mqtt"];
            out.mqtt.broker_host               = m.value("mqtt_host", "mqtt.mediterasec.com");
            out.mqtt.broker_port               = m.value("mqtt_port", 443);
            out.mqtt.username                  = m.value("mqtt_username", "");
            if (m.contains("mqtt_password_dpapi")) {
                out.mqtt.password              = DpapiDecrypt(m.value("mqtt_password_dpapi", ""));
            } else {
                out.mqtt.password              = m.value("mqtt_password", "");
            }
            out.mqtt.tls                       = m.value("mqtt_tls", true);
            out.mqtt.client_id                 = "pulse-agent-" + out.agent_id;
            out.mqtt.qos                       = m.value("qos", 1);
            out.mqtt.keep_alive_seconds        = m.value("keep_alive_seconds", 60);
            out.mqtt.reconnect_interval_seconds = m.value("reconnect_interval_seconds", 5);
        }

        // Batching
        if (j.contains("batching")) {
            auto& b = j["batching"];
            out.batching.interval_seconds     = b.value("interval_seconds", 30);
            out.batching.max_events_per_batch = b.value("max_events_per_batch", 1000);
        }

        // Compression
        if (j.contains("compression")) {
            auto& c = j["compression"];
            out.compression.enabled = c.value("enabled", true);
            out.compression.level   = c.value("level", 6);
        }

        // Host collectors
        if (j.contains("host_collectors")) {
            auto& hc = j["host_collectors"];
            if (hc.contains("process_monitoring"))
                out.host_collectors.process_monitoring.enabled =
                    hc["process_monitoring"].value("enabled", true);
            if (hc.contains("file_monitoring")) {
                auto& fm = hc["file_monitoring"];
                out.host_collectors.file_monitoring.enabled = fm.value("enabled", true);
                if (fm.contains("monitored_directories"))
                    out.host_collectors.file_monitoring.monitored_directories =
                        fm["monitored_directories"].get<std::vector<std::string>>();
                if (fm.contains("exclude_patterns"))
                    out.host_collectors.file_monitoring.exclude_patterns =
                        fm["exclude_patterns"].get<std::vector<std::string>>();
                out.host_collectors.file_monitoring.max_pending_events =
                    fm.value("max_pending_events", 10000);
            }
            if (hc.contains("network_monitoring")) {
                auto& nm = hc["network_monitoring"];
                out.host_collectors.network_monitoring.enabled =
                    nm.value("enabled", true);
                out.host_collectors.network_monitoring.polling_interval_seconds =
                    nm.value("polling_interval_seconds", 5);
                out.host_collectors.network_monitoring.max_pending_events =
                    nm.value("max_pending_events", 10000);
            }
        }

        // Network analyzers
        if (j.contains("network_analyzers")) {
            auto& na = j["network_analyzers"];
            if (na.contains("dns_collector"))
                out.network_analyzers.dns_collector.enabled =
                    na["dns_collector"].value("enabled", true);
            if (na.contains("tcp_analyzer")) {
                auto& ta = na["tcp_analyzer"];
                out.network_analyzers.tcp_analyzer.enabled = ta.value("enabled", true);
                out.network_analyzers.tcp_analyzer.polling_interval_seconds =
                    ta.value("polling_interval_seconds", 5);
            }
            if (na.contains("udp_analyzer")) {
                auto& ua = na["udp_analyzer"];
                out.network_analyzers.udp_analyzer.enabled = ua.value("enabled", true);
                out.network_analyzers.udp_analyzer.polling_interval_seconds =
                    ua.value("polling_interval_seconds", 5);
                out.network_analyzers.udp_analyzer.max_pending_events =
                    ua.value("max_pending_events", 10000);
            }
        }

        // Logging
        if (j.contains("logging")) {
            auto& l = j["logging"];
            out.logging.level         = l.value("level", "WARNING");
            out.logging.log_to_file   = l.value("log_to_file", true);
            out.logging.log_file_path = l.value("log_file_path",
                "C:\\ProgramData\\MediteraSec\\Pulse\\logs\\agent.log");
            out.logging.max_file_size_mb = l.value("max_file_size_mb", 10);
            out.logging.max_files        = l.value("max_files", 5);
        }

        // Alert Policy
        if (j.contains("alert_policy")) {
            auto& ap = j["alert_policy"];
            out.alert_policy.suppress_low                     = ap.value("suppress_low", false);
            out.alert_policy.throttle_medium_batch_multiplier = ap.value("throttle_medium_batch_multiplier", 1);
            out.alert_policy.escalate_critical_immediately    = ap.value("escalate_critical_immediately", true);
        }

        // Feature Flags
        if (j.contains("feature_flags")) {
            auto& ff = j["feature_flags"];
            out.feature_flags.deception_manager      = ff.value("deception_manager", true);
            out.feature_flags.dns_proxy              = ff.value("dns_proxy", true);
            out.feature_flags.file_monitoring        = ff.value("file_monitoring", true);
            out.feature_flags.threat_intel_sync      = ff.value("threat_intel_sync", true);
            out.feature_flags.deception_auto_respond = ff.value("deception_auto_respond", false);
        }

        // Runtime
        if (j.contains("runtime")) {
            auto& rt = j["runtime"];
            out.runtime.heartbeat_interval_seconds = rt.value("heartbeat_interval_seconds", 15);
        }

        return ValidateConfig(out);

    } catch (const std::exception& e) {
        std::cerr << "[Config] Parse error: " << e.what() << "\n";
        return false;
    }
}

bool ConfigManager::ValidateConfig(const AgentConfig& config) {
    if (config.agent_id.empty()) {
        std::cerr << "[Config] agent_id is empty — wizard may not have completed\n";
        return false;
    }
    if (config.mqtt.broker_host.empty()) {
        std::cerr << "[Config] MQTT broker_host is empty\n";
        return false;
    }
    if (config.mqtt.broker_port <= 0 || config.mqtt.broker_port > 65535) {
        std::cerr << "[Config] MQTT broker_port out of range\n";
        return false;
    }
    if (config.batching.interval_seconds <= 0) {
        std::cerr << "[Config] batching.interval_seconds must be positive\n";
        return false;
    }
    if (config.runtime.heartbeat_interval_seconds <= 0) {
        std::cerr << "[Config] runtime.heartbeat_interval_seconds must be positive\n";
        return false;
    }
    if (config.compression.level < 0 || config.compression.level > 9) {
        std::cerr << "[Config] compression.level must be 0-9\n";
        return false;
    }
    return true;
}

AgentConfig ConfigManager::GetDefaultConfig() {
    AgentConfig c;
    SetDefaults(c);
    return c;
}

void ConfigManager::SetDefaults(AgentConfig& c) {
    c.agent_id      = "";
    c.tenant_id     = "";
    c.api_key       = "";
    c.api_url       = "";
    c.dashboard_url = "";

    c.mqtt.broker_host               = "mqtt.mediterasec.com";
    c.mqtt.broker_port               = 443;
    c.mqtt.tls                       = true;
    c.mqtt.qos                       = 1;
    c.mqtt.keep_alive_seconds        = 60;
    c.mqtt.reconnect_interval_seconds = 5;

    c.batching.interval_seconds     = 30;
    c.batching.max_events_per_batch = 1000;

    c.compression.enabled = true;
    c.compression.level   = 6;

    c.host_collectors.process_monitoring.enabled = true;
    c.host_collectors.file_monitoring.enabled    = true;
    c.host_collectors.file_monitoring.monitored_directories = {
        "C:\\Windows\\System32\\drivers",
        "C:\\Windows\\System32\\config",
        "C:\\ProgramData",
        "C:\\Users\\Public"
    };
    c.host_collectors.file_monitoring.exclude_patterns = {
        "*.tmp",
        "*.log",
        "*~",
        "*.evtx",
        "*.etl",
        "*.dat",
        "*.chk",
        "*.vhdx",
        "*.pb",
        "rtbackup",
        "winevt",
        "wbem",
        "sru",
        "antigravity",
        "AppData\\Local\\Temp",
        "AppData\\Local\\Google",
        "System32\\LogFiles",
        "System32\\spool",
        "System32\\catroot",
        "System32\\config\\systemprofile",
        "index-dir"
    };
    c.host_collectors.network_monitoring.enabled = true;
    c.host_collectors.network_monitoring.polling_interval_seconds = 5;

    c.network_analyzers.dns_collector.enabled = true;
    c.network_analyzers.tcp_analyzer.enabled  = true;
    c.network_analyzers.tcp_analyzer.polling_interval_seconds = 5;
    c.network_analyzers.udp_analyzer.enabled  = true;
    c.network_analyzers.udp_analyzer.polling_interval_seconds = 5;

    c.logging.level         = "WARNING";
    c.logging.log_to_file   = true;
    c.logging.log_file_path = "C:\\ProgramData\\MediteraSec\\Pulse\\logs\\agent.log";
    c.logging.max_file_size_mb = 10;
    c.logging.max_files        = 5;

    c.alert_policy.suppress_low                     = false;
    c.alert_policy.throttle_medium_batch_multiplier = 1;
    c.alert_policy.escalate_critical_immediately    = true;

    c.feature_flags.deception_manager      = true;
    c.feature_flags.dns_proxy              = true;
    c.feature_flags.file_monitoring        = true;
    c.feature_flags.threat_intel_sync      = true;
    c.feature_flags.deception_auto_respond = false;

    c.runtime.heartbeat_interval_seconds = 15;
}

bool ConfigManager::MergeAndSaveConfig(const std::string& config_path, const std::string& new_config_overrides_json) {
    std::string config_data;
    if (!ReadFileContent(config_path, config_data)) {
        return false;
    }
    try {
        json j = json::parse(config_data);
        json overrides = json::parse(new_config_overrides_json);
        
        // Deep merge helper in nlohmann::json
        auto deep_merge = [](auto& self, json& target, const json& source) -> void {
            for (auto it = source.begin(); it != source.end(); ++it) {
                if (it.value().is_object() && target.contains(it.key()) && target[it.key()].is_object()) {
                    self(self, target[it.key()], it.value());
                } else {
                    target[it.key()] = it.value();
                }
            }
        };
        
        deep_merge(deep_merge, j, overrides);
        
        return ReSignConfig(config_path, j.dump(4));
    } catch (...) {
        return false;
    }
}

} // namespace pulse
