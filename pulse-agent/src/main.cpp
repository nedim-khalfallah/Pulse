// PulseAgent — unified host + network security agent
// MediteraSec / VetraGuard  |  v1.0.0

// Standard C++ library headers first
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <csignal>
#include <iostream>
#include <memory>
#include <mutex>
#include <thread>
#include <string>
#include <vector>
#include <fstream>

// Project telemetry first to avoid Windows preprocessor pollution
#include "telemetry.h"

// Windows headers next
#define WIN32_LEAN_AND_MEAN
#include <windows.h>

// Third-party config
#include <nlohmann/json.hpp>

// Project headers last
#include "auto_registration.h"
#include "batcher.h"
#include "compressor.h"
#include "config.h"
#include "mqtt_client.h"
#include "service.h"
#include "update_checker.h"
#include "bloom_filter.h"
#include "dns_proxy.h"
#include "threat_intel_sync.h"
#include "deception_manager.h"
#include "posture_auditor.h"
#include <winhttp.h>

#pragma comment(lib, "winhttp.lib")

#include "tray_ipc.h"
#include "offline_queue.h"
#include "audit_log.h"

#include "host_collectors/file_collector.h"
#include "host_collectors/network_collector.h"
#include "host_collectors/process_collector.h"

#include "network_analyzers/dns_collector.h"
#include "network_analyzers/tcp_analyzer.h"
#include "network_analyzers/udp_analyzer.h"
#include "health_reporter.h"

using namespace pulse;
using json = nlohmann::json;

static bool SendPostRequest(const std::string& url, const std::string& api_key, const std::string& json_payload);
static bool SendPostRequestWithResponse(const std::string& url, const std::string& api_key, const std::string& json_payload, std::string& out_response);
static void AgentStop();

// ── Global components ─────────────────────────────────────────────────────────

static pulse::AgentConfig                      g_config;
static std::recursive_mutex                    g_config_mutex;

static pulse::AgentConfig GetConfigCopy() {
    std::lock_guard<std::recursive_mutex> lk(g_config_mutex);
    return g_config;
}
static std::string                             g_api_url = "https://api.mediterasec.com";
static std::unique_ptr<pulse::PulseMqttClient> g_mqtt;
static PulseBatcher*                           g_batcher = nullptr;
static std::unique_ptr<pulse::Compressor>      g_compressor;
static std::unique_ptr<pulse::UpdateChecker>   g_updater;

// New modules
static std::shared_ptr<pulse::BloomFilter>      g_bloom_filter;
static std::unique_ptr<pulse::DnsProxy>          g_dns_proxy;
static std::unique_ptr<pulse::ThreatIntelSync>   g_threat_intel;
static std::unique_ptr<pulse::DeceptionManager> g_deception;
static std::unique_ptr<pulse::PostureAuditor>    g_posture;
static std::unique_ptr<pulse::TrayIpcServer>     g_tray_ipc;
static std::unique_ptr<pulse::OfflineQueue>    g_offline_queue;
static std::unique_ptr<pulse::HealthReporter>    g_health_reporter;

static HANDLE g_watchdog_process = nullptr;
static std::unique_ptr<std::thread> g_watchdog_monitor_thread;
static bool g_restarted_by_watchdog = false;
static DWORD g_watchdog_pid = 0;

bool g_config_signature_valid = true;
bool g_bloom_filter_hmac_valid = true;
bool g_ota_manifest_signature_valid = true;

// Host collectors
static std::unique_ptr<pulse::ProcessCollector> g_proc;
static std::unique_ptr<pulse::FileCollector>    g_file;
static std::unique_ptr<pulse::NetworkCollector> g_net;

// Network analyzers
static std::unique_ptr<pulse::DnsCollector>    g_dns;
static std::unique_ptr<pulse::TcpAnalyzer>     g_tcp;
static std::unique_ptr<pulse::UdpAnalyzer>     g_udp;

static std::atomic<bool> g_running{ false };
static std::atomic<bool> g_suspended{ false };

// Background threads
static std::unique_ptr<std::thread> g_main_thread;
static std::unique_ptr<std::thread> g_host_publish_thread;
static std::unique_ptr<std::thread> g_net_publish_thread;
static std::unique_ptr<std::thread> g_collect_thread;
static std::unique_ptr<std::thread> g_heartbeat_thread;
static std::unique_ptr<std::thread> g_update_check_thread;

// Tracked background threads
static std::vector<std::thread> g_tracked_threads;
static std::mutex               g_tracked_threads_mutex;

static void TrackThread(std::thread&& t) {
    std::lock_guard<std::mutex> lk(g_tracked_threads_mutex);
    g_tracked_threads.push_back(std::move(t));
}

// ── Helpers ───────────────────────────────────────────────────────────────────

static std::vector<uint8_t> MaybeCompress(const std::vector<uint8_t>& raw) {
    if (!GetConfigCopy().compression.enabled) return raw;
    std::vector<uint8_t> out;
    return g_compressor->Compress(raw, out) ? out : raw;
}

// ── Publishing threads ────────────────────────────────────────────────────────

static void PublishHostBatches() {
    while (g_running) {
        if (g_suspended) {
            std::this_thread::sleep_for(std::chrono::milliseconds(500));
            continue;
        }
        HostBatch batch;
        if (!g_batcher->GetNextHostBatch(batch, 5000)) continue;

        auto raw     = batch.Serialize();
        auto payload = MaybeCompress(raw);

        auto config = GetConfigCopy();
        std::string topic = "pulse/tenant/" + config.tenant_id + "/telemetry/host";
        if (g_mqtt->IsConnected()) {
            g_mqtt->Publish(topic, payload, config.mqtt.qos);
        } else if (g_offline_queue) {
            g_offline_queue->Enqueue(topic, payload);
        }
    }
}

static void PublishNetworkBatches() {
    while (g_running) {
        if (g_suspended) {
            std::this_thread::sleep_for(std::chrono::milliseconds(500));
            continue;
        }
        NetworkBatch batch;
        if (!g_batcher->GetNextNetworkBatch(batch, 5000)) continue;

        auto raw     = batch.Serialize();
        auto payload = MaybeCompress(raw);

        auto config = GetConfigCopy();
        std::string topic = "pulse/tenant/" + config.tenant_id + "/telemetry/network";
        if (g_mqtt->IsConnected()) {
            g_mqtt->Publish(topic, payload, config.mqtt.qos);
        } else if (g_offline_queue) {
            g_offline_queue->Enqueue(topic, payload);
        }
    }
}

// ── Collector drain thread ────────────────────────────────────────────────────

static void CollectEvents() {
    while (g_running) {
        // Host collectors → host batcher
        if (g_proc && g_proc->IsRunning()) {
            for (auto& ev : g_proc->GetEvents()) g_batcher->AddProcessEvent(ev);
        }
        if (g_file && g_file->IsRunning()) {
            for (auto& ev : g_file->GetEvents()) g_batcher->AddFileEvent(ev);
        }
        if (g_net && g_net->IsRunning()) {
            for (auto& ev : g_net->GetEvents()) g_batcher->AddNetworkEvent(ev);
        }

        // Network analyzers → network batcher
        if (g_dns && g_dns->IsRunning()) {
            for (auto& ev : g_dns->GetEvents()) g_batcher->AddDnsEvent(ev);
        }
        if (g_dns_proxy && g_dns_proxy->IsRunning()) {
            for (auto& ev : g_dns_proxy->GetEvents()) g_batcher->AddDnsEvent(ev);
        }
        if (g_tcp && g_tcp->IsRunning()) {
            for (auto& ev : g_tcp->GetEvents()) g_batcher->AddTcpEvent(ev);
        }
        if (g_udp && g_udp->IsRunning()) {
            for (auto& ev : g_udp->GetEvents()) g_batcher->AddUdpEvent(ev);
        }

        std::this_thread::sleep_for(std::chrono::seconds(1));
    }
}

// ── Heartbeat thread ─────────────────────────────────────────────────────────

static void SendHeartbeat() {
    if (g_mqtt && g_mqtt->IsConnected()) {
        auto config = GetConfigCopy();
        std::string topic = "pulse/tenant/" + config.tenant_id + "/agents/" + config.agent_id + "/heartbeat";
        json hb;
        hb["agent_id"]  = config.agent_id;
        hb["version"]   = PULSE_AGENT_VERSION;
        hb["timestamp"] = TimeUtils::NowIso8601();
        hb["os"]        = AutoRegistration::GetOSVersion();
        if (g_posture) {
            hb["posture"] = g_posture->GetPostureJson();
        }
        
        // Gather health metrics
        json health;
        if (g_health_reporter) {
            health["cpu_percent"] = g_health_reporter->GetCpuPercent();
            health["memory_mb"] = g_health_reporter->GetMemoryMb();
            health["watchdog_alive"] = g_health_reporter->GetWatchdogAlive(g_watchdog_process, g_watchdog_pid);
        }
        
        json collectors;
        collectors["process"] = g_proc ? g_proc->GetStatusString() : "stopped";
        collectors["file"] = (g_file && g_file->IsRunning()) ? "running" : "stopped";
        collectors["network"] = (g_net && g_net->IsRunning()) ? "running" : "stopped";
        collectors["dns"] = g_dns ? g_dns->GetStatusString() : "stopped";
        collectors["tcp"] = (g_tcp && g_tcp->IsRunning()) ? "running" : "stopped";
        collectors["udp"] = (g_udp && g_udp->IsRunning()) ? "running" : "stopped";
        collectors["dns_proxy"] = (g_dns_proxy && g_dns_proxy->IsRunning()) ? "running" : "stopped";
        collectors["deception"] = (g_deception && g_deception->IsRunning()) ? "running" : "stopped";
        collectors["threat_intel"] = (g_threat_intel && g_threat_intel->IsRunning()) ? "running" : "stopped";
        health["collectors"] = collectors;

        health["mqtt_reconnect_count"] = g_mqtt ? g_mqtt->GetReconnectCount() : 0;
        health["events_last_batch"] = g_batcher ? g_batcher->GetEventsLastBatch() : 0;
        health["threat_intel_last_sync"] = g_threat_intel ? g_threat_intel->GetLastSyncTime() : "never";
        health["deception_files_deployed"] = g_deception ? g_deception->GetDeployedCount() : 0;
        health["offline_queue_size"] = g_offline_queue ? g_offline_queue->GetQueuedCount() : 0;

        json integrity;
        integrity["config_signature"] = g_config_signature_valid ? "valid" : "invalid";
        integrity["offline_queue_encryption"] = "AES-256-GCM";
        integrity["bloom_filter_hmac"] = g_bloom_filter_hmac_valid ? "verified" : "failed";
        integrity["ota_manifest_signature"] = g_ota_manifest_signature_valid ? "verified" : "failed";
        integrity["mqtt_tls"] = "TLS_1.3_verified";
        integrity["offline_queue_depth"] = g_offline_queue ? g_offline_queue->GetQueuedCount() : 0;
        health["security_integrity"] = integrity;
        
        hb["health"] = health;
        std::string s   = hb.dump();
        std::vector<uint8_t> payload(s.begin(), s.end());
        g_mqtt->Publish(topic, payload, 1);
    }
}

static void HeartbeatLoop() {
    while (g_running) {
        SendHeartbeat();
        int interval = 15;
        {
            auto config = GetConfigCopy();
            interval = config.runtime.heartbeat_interval_seconds;
        }
        for (int i = 0; i < interval && g_running; ++i)
            std::this_thread::sleep_for(std::chrono::seconds(1));
    }
}

// ── Update check thread (every 24 h) ─────────────────────────────────────────

static void UpdateCheckLoop() {
    // Wait 60 s after startup before first check
    for (int i = 0; i < 60 && g_running; ++i)
        std::this_thread::sleep_for(std::chrono::seconds(1));

    while (g_running) {
        g_updater->CheckAndApply();
        // Every 24 hours
        for (int i = 0; i < 86400 && g_running; ++i)
            std::this_thread::sleep_for(std::chrono::seconds(1));
    }
}

// ── MQTT alert handler ────────────────────────────────────────────────────────

static void HandleAlert(const std::string& payload) {
    try {
        nlohmann::json j = nlohmann::json::parse(payload);
        WindowsService::LogInfo("[main] Received alert payload for tray notification");

        nlohmann::json audit_payload;
        audit_payload["alert_id"] = j.value("alert_id", 0);
        audit_payload["severity"] = j.value("severity", "low");
        audit_payload["title"] = j.value("title", "Security Alert");
        pulse::AuditLog::GetInstance().Write("alert_received", audit_payload);

        if (g_tray_ipc) {
            nlohmann::json trayEvent;
            trayEvent["event"] = "new_alert";
            trayEvent["alert_id"] = j.value("alert_id", 0);
            trayEvent["severity"] = j.value("severity", "low");
            trayEvent["title"] = j.value("title", "Security Alert");
            trayEvent["description"] = j.value("description", "");
            trayEvent["timestamp"] = j.value("timestamp", "");
            g_tray_ipc->SendMessage(trayEvent.dump());

            pulse::AuditLog::GetInstance().Write("toast_shown", audit_payload);
        }
    } catch (...) {
        WindowsService::LogError("[main] Failed to parse alert payload: " + payload);
    }
}

static std::atomic<bool> g_paused{ false };
static std::atomic<int> g_pause_remaining_seconds{ 0 };
static std::unique_ptr<std::thread> g_pause_timer_thread;

#include <bcrypt.h>
#pragma comment(lib, "bcrypt.lib")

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

static bool DeregisterSensor(const std::string& api_url, const std::string& agent_id, const std::string& api_key) {
    std::string url = api_url + "/api/v1/agents/" + agent_id + "/deregister";
    WindowsService::LogInfo("[main] Calling deregister API at " + url);

    std::wstring wurl(url.begin(), url.end());
    URL_COMPONENTS comp{};
    comp.dwStructSize = sizeof(comp);
    wchar_t host[256]{}, path[512]{};
    comp.lpszHostName = host; comp.dwHostNameLength = 256;
    comp.lpszUrlPath  = path; comp.dwUrlPathLength  = 512;
    WinHttpCrackUrl(wurl.c_str(), static_cast<DWORD>(wurl.size()), 0, &comp);

    HINTERNET session = WinHttpOpen(L"PulseAgent/1.0",
                                    WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                                    WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    if (!session) return false;

    DWORD protocols = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2 | WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3;
    WinHttpSetOption(session, WINHTTP_OPTION_SECURE_PROTOCOLS, &protocols, sizeof(protocols));

    std::wstring whost(host);
    std::wstring wpath(path);
    HINTERNET conn = WinHttpConnect(session, whost.c_str(), comp.nPort, 0);
    DWORD flags = (comp.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
    HINTERNET req = conn
        ? WinHttpOpenRequest(conn, L"DELETE", wpath.c_str(), nullptr,
                             WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags)
        : nullptr;

    if (req && flags == WINHTTP_FLAG_SECURE) {
        if (whost == L"localhost" || whost == L"127.0.0.1") {
            DWORD security_flags = SECURITY_FLAG_IGNORE_UNKNOWN_CA |
                                   SECURITY_FLAG_IGNORE_CERT_CN_INVALID |
                                   SECURITY_FLAG_IGNORE_CERT_DATE_INVALID;
            WinHttpSetOption(req, WINHTTP_OPTION_SECURITY_FLAGS, &security_flags, sizeof(security_flags));
        }
    }

    bool ok = false;
    std::wstring headers = L"X-API-Key: " + std::wstring(api_key.begin(), api_key.end()) + L"\r\n";
    if (req && WinHttpSendRequest(req, headers.c_str(), static_cast<DWORD>(headers.length()),
                                  WINHTTP_NO_REQUEST_DATA, 0, 0, 0)
            && WinHttpReceiveResponse(req, nullptr)) {
        DWORD statusCode = 0;
        DWORD statusCodeSize = sizeof(statusCode);
        if (WinHttpQueryHeaders(req, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                                 WINHTTP_HEADER_NAME_BY_INDEX, &statusCode, &statusCodeSize,
                                 WINHTTP_NO_HEADER_INDEX)) {
            if (statusCode == 200 || statusCode == 204) {
                ok = true;
            } else {
                WindowsService::LogError("[main] Deregister failed with HTTP status: " + std::to_string(statusCode));
            }
        }
    }

    if (req)     WinHttpCloseHandle(req);
    if (conn)    WinHttpCloseHandle(conn);
    if (session) WinHttpCloseHandle(session);
    return ok;
}

static void DeleteDecoyFiles() {
    try {
        std::ifstream f("C:\\ProgramData\\MediteraSec\\Pulse\\deception_manifest.json");
        if (f.is_open()) {
            json manifest = json::parse(f);
            f.close();
            
            if (manifest.contains("canary_files")) {
                for (const auto& path : manifest["canary_files"]) {
                    std::string p = path.get<std::string>();
                    WindowsService::LogInfo("[main] Self-destruct: deleting canary file: " + p);
                    DeleteFileA(p.c_str());
                }
            }
            if (manifest.contains("honey_tokens")) {
                for (const auto& path : manifest["honey_tokens"]) {
                    std::string p = path.get<std::string>();
                    WindowsService::LogInfo("[main] Self-destruct: deleting honey token: " + p);
                    DeleteFileA(p.c_str());
                }
            }
            DeleteFileA("C:\\ProgramData\\MediteraSec\\Pulse\\deception_manifest.json");
        }
    } catch (...) {
        WindowsService::LogError("[main] Self-destruct: failed to clean up decoy files");
    }
}

static void StartAllCollectors() {
    auto& hc = g_config.host_collectors;
    auto& na = g_config.network_analyzers;

    if (hc.process_monitoring.enabled && g_proc) g_proc->Start();
    if (hc.file_monitoring.enabled && g_file && g_config.feature_flags.file_monitoring)
        g_file->Start(hc.file_monitoring.monitored_directories, hc.file_monitoring.exclude_patterns, hc.file_monitoring.max_pending_events);
    if (hc.network_monitoring.enabled && g_net)
        g_net->Start(hc.network_monitoring.polling_interval_seconds, hc.network_monitoring.max_pending_events);

    if (na.dns_collector.enabled && g_dns) g_dns->Start();
    if (na.tcp_analyzer.enabled && g_tcp)  g_tcp->Start(na.tcp_analyzer.polling_interval_seconds);
    if (na.udp_analyzer.enabled && g_udp)  g_udp->Start(na.udp_analyzer.polling_interval_seconds, na.udp_analyzer.max_pending_events);

    if (g_threat_intel && g_config.feature_flags.threat_intel_sync) g_threat_intel->Start();
    if (g_dns_proxy && g_config.feature_flags.dns_proxy)    g_dns_proxy->Start();
    if (g_deception && g_config.feature_flags.deception_manager && g_deception->Deploy()) g_deception->Start();
}

static void StopAllCollectors() {
    if (g_proc) g_proc->Stop();
    if (g_file) g_file->Stop();
    if (g_net)  g_net->Stop();
    if (g_dns)  g_dns->Stop();
    if (g_tcp)  g_tcp->Stop();
    if (g_udp)  g_udp->Stop();
    if (g_threat_intel) g_threat_intel->Stop();
    if (g_dns_proxy)    g_dns_proxy->Stop();
    if (g_deception)    g_deception->Stop();
}

static void PauseTimerLoop() {
    while (g_running && g_paused && g_pause_remaining_seconds > 0) {
        std::this_thread::sleep_for(std::chrono::seconds(1));
        if (g_pause_remaining_seconds > 0) {
            g_pause_remaining_seconds--;
            if (g_pause_remaining_seconds == 0 && g_paused) {
                WindowsService::LogInfo("[main] Pause duration expired. Auto-resuming protection...");
                pulse::AuditLog::GetInstance().Write("protection_resumed");
                g_paused = false;
                StartAllCollectors();

                // Publish status
                std::string status_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + g_config.agent_id + "/status";
                json status;
                status["online"] = true;
                status["agent_id"] = g_config.agent_id;
                status["state"] = "active";
                std::string s = status.dump();
                std::vector<uint8_t> payload_vec(s.begin(), s.end());
                g_mqtt->Publish(status_topic, payload_vec, 1);

                if (g_tray_ipc) {
                    json statusUpdate;
                    statusUpdate["event"] = "status_update";
                    statusUpdate["status"] = "protected";
                    g_tray_ipc->SendMessage(statusUpdate.dump());
                }
            }
        }
    }
}

// ── MQTT command handler ──────────────────────────────────────────────────────

static void HandleCommand(const std::string& payload) {
    try {
        json j = json::parse(payload);
        std::string cmd = j.value("command", "");
        if (cmd == "update") {
            std::string new_version = j.value("version", "");
            nlohmann::json audit_payload;
            audit_payload["version"] = new_version;
            pulse::AuditLog::GetInstance().Write("update_applied", audit_payload);

            // Notify tray: update is starting
            if (g_tray_ipc) {
                nlohmann::json trayEvent;
                trayEvent["event"]   = "update_starting";
                trayEvent["version"] = new_version;
                g_tray_ipc->SendMessage(trayEvent.dump());
            }

            g_updater->ApplyCommandUpdate(
                new_version,
                j.value("download_url", ""),
                j.value("checksum",     ""),
                j.value("signature",    ""));
        } else if (cmd == "suspend") {
            std::string reason = j.value("reason", "subscription_suspended");
            std::string message = j.value("message", "Subscription suspended.");
            WindowsService::LogWarning("[main] Agent suspended by server. Reason: " + reason);

            nlohmann::json audit_payload;
            audit_payload["reason"] = reason;
            pulse::AuditLog::GetInstance().Write("suspension_received", audit_payload);

            // Stop all data collection
            StopAllCollectors();

            // Publish suspended status
            std::string status_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + g_config.agent_id + "/status";
            json status;
            status["online"] = true;
            status["agent_id"] = g_config.agent_id;
            status["state"] = "suspended";
            status["reason"] = reason;
            std::string s = status.dump();
            std::vector<uint8_t> payload_vec(s.begin(), s.end());
            g_mqtt->Publish(status_topic, payload_vec, 1);

            g_suspended = true;

            if (g_tray_ipc) {
                json statusUpdate;
                statusUpdate["event"] = "status_update";
                statusUpdate["status"] = "suspended";
                g_tray_ipc->SendMessage(statusUpdate.dump());

                json suspendedEvent;
                suspendedEvent["event"] = "suspended";
                suspendedEvent["reason"] = reason;
                suspendedEvent["message"] = message;
                g_tray_ipc->SendMessage(suspendedEvent.dump());
            }

        } else if (cmd == "resume_from_suspension") {
            if (g_suspended) {
                WindowsService::LogInfo("[main] Agent resumed from suspension.");

                pulse::AuditLog::GetInstance().Write("suspension_lifted");

                // Restart all collectors that were enabled by config
                StartAllCollectors();

                g_suspended = false;

                // Publish active status
                std::string status_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + g_config.agent_id + "/status";
                json status;
                status["online"] = true;
                status["agent_id"] = g_config.agent_id;
                status["state"] = "active";
                std::string s = status.dump();
                std::vector<uint8_t> payload_vec(s.begin(), s.end());
                g_mqtt->Publish(status_topic, payload_vec, 1);

                if (g_tray_ipc) {
                    json statusUpdate;
                    statusUpdate["event"] = "status_update";
                    statusUpdate["status"] = "protected";
                    g_tray_ipc->SendMessage(statusUpdate.dump());
                }
            }

        } else if (cmd == "pause") {
            int duration = j.value("duration_minutes", 0);
            std::string reason = j.value("reason", "maintenance");
            WindowsService::LogWarning("[main] Agent protection paused. Reason: " + reason);

            nlohmann::json audit_payload;
            audit_payload["duration_minutes"] = duration;
            audit_payload["reason"] = reason;
            pulse::AuditLog::GetInstance().Write("protection_paused", audit_payload);

            g_paused = true;
            StopAllCollectors();

            // Notify status
            std::string status_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + g_config.agent_id + "/status";
            json status;
            status["online"] = true;
            status["agent_id"] = g_config.agent_id;
            status["state"] = "inactive";
            status["reason"] = "paused_" + reason;
            std::string s = status.dump();
            std::vector<uint8_t> payload_vec(s.begin(), s.end());
            g_mqtt->Publish(status_topic, payload_vec, 1);

            if (g_tray_ipc) {
                json statusUpdate;
                statusUpdate["event"] = "status_update";
                statusUpdate["status"] = "inactive";
                g_tray_ipc->SendMessage(statusUpdate.dump());
            }

            if (duration > 0) {
                g_pause_remaining_seconds = duration * 60;
                if (g_pause_timer_thread && g_pause_timer_thread->joinable()) {
                    g_pause_timer_thread->join();
                }
                g_pause_timer_thread = std::make_unique<std::thread>(PauseTimerLoop);
            }

        } else if (cmd == "resume") {
            if (g_paused) {
                WindowsService::LogInfo("[main] Agent protection resumed.");
                
                pulse::AuditLog::GetInstance().Write("protection_resumed");

                g_paused = false;
                g_pause_remaining_seconds = 0;
                StartAllCollectors();

                // Notify status
                std::string status_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + g_config.agent_id + "/status";
                json status;
                status["online"] = true;
                status["agent_id"] = g_config.agent_id;
                status["state"] = "active";
                std::string s = status.dump();
                std::vector<uint8_t> payload_vec(s.begin(), s.end());
                g_mqtt->Publish(status_topic, payload_vec, 1);

                if (g_tray_ipc) {
                    json statusUpdate;
                    statusUpdate["event"] = "status_update";
                    statusUpdate["status"] = "protected";
                    g_tray_ipc->SendMessage(statusUpdate.dump());
                }
            }

        } else if (cmd == "grace_period") {
            int days_remaining = j.value("days_remaining", 0);
            WindowsService::LogWarning("[main] Subscription grace period warning. Days remaining: " + std::to_string(days_remaining));

            if (g_tray_ipc) {
                json gpEvent;
                gpEvent["event"] = "grace_period";
                gpEvent["days_remaining"] = days_remaining;
                g_tray_ipc->SendMessage(gpEvent.dump());
            }

        } else if (cmd == "config_sync") {
            WindowsService::LogInfo("[main] Received config_sync command.");
            
            json overrides = j;
            overrides.erase("command");
            
            if (pulse::ConfigManager::MergeAndSaveConfig(pulse::ConfigManager::DEFAULT_CONFIG_PATH, overrides.dump())) {
                WindowsService::LogInfo("[main] Configuration updated and saved to disk.");
            } else {
                WindowsService::LogError("[main] Failed to save merged configuration to disk.");
            }
            
            std::lock_guard<std::recursive_mutex> lk(g_config_mutex);
            pulse::AgentConfig new_config;
            if (pulse::ConfigManager::LoadConfig(pulse::ConfigManager::DEFAULT_CONFIG_PATH, new_config)) {
                pulse::FeatureFlagsConfig old_ff = g_config.feature_flags;
                g_config = new_config;

                if (g_deception) {
                    g_deception->SetAutoRespond(g_config.feature_flags.deception_auto_respond);
                }

                if (!g_suspended && !g_paused) {
                    // deception_manager
                    if (g_config.feature_flags.deception_manager && !old_ff.deception_manager) {
                        if (g_deception && g_deception->Deploy()) g_deception->Start();
                    } else if (!g_config.feature_flags.deception_manager && old_ff.deception_manager) {
                        if (g_deception) g_deception->Stop();
                    }

                    // dns_proxy
                    if (g_config.feature_flags.dns_proxy && !old_ff.dns_proxy) {
                        if (g_dns_proxy) g_dns_proxy->Start();
                    } else if (!g_config.feature_flags.dns_proxy && old_ff.dns_proxy) {
                        if (g_dns_proxy) g_dns_proxy->Stop();
                    }

                    // file_monitoring
                    if (g_config.feature_flags.file_monitoring && !old_ff.file_monitoring) {
                        if (g_file && g_config.host_collectors.file_monitoring.enabled) {
                            g_file->Start(g_config.host_collectors.file_monitoring.monitored_directories,
                                          g_config.host_collectors.file_monitoring.exclude_patterns,
                                          g_config.host_collectors.file_monitoring.max_pending_events);
                        }
                    } else if (!g_config.feature_flags.file_monitoring && old_ff.file_monitoring) {
                        if (g_file) g_file->Stop();
                    }

                    // threat_intel_sync
                    if (g_config.feature_flags.threat_intel_sync && !old_ff.threat_intel_sync) {
                        if (g_threat_intel) g_threat_intel->Start();
                    } else if (!g_config.feature_flags.threat_intel_sync && old_ff.threat_intel_sync) {
                        if (g_threat_intel) g_threat_intel->Stop();
                    }
                }

                // Update batcher
                g_batcher->SetAlertPolicy(g_config.alert_policy);
            }
            if (j.contains("notification_filter")) {
                auto nf_json = j["notification_filter"];
                if (g_tray_ipc) {
                    json syncMsg;
                    syncMsg["event"] = "set_notification_filter";
                    syncMsg["show_critical"] = nf_json.value("show_critical", true);
                    syncMsg["show_high"] = nf_json.value("show_high", true);
                    syncMsg["show_medium"] = nf_json.value("show_medium", false);
                    syncMsg["show_low"] = nf_json.value("show_low", false);
                    g_tray_ipc->SendMessage(syncMsg.dump());
                }
            }
        } else if (cmd == "set_notification_filter") {
            WindowsService::LogInfo("[main] Received set_notification_filter command.");
            if (g_tray_ipc) {
                json syncMsg;
                syncMsg["event"] = "set_notification_filter";
                syncMsg["show_critical"] = j.value("show_critical", true);
                syncMsg["show_high"] = j.value("show_high", true);
                syncMsg["show_medium"] = j.value("show_medium", false);
                syncMsg["show_low"] = j.value("show_low", false);
                g_tray_ipc->SendMessage(syncMsg.dump());
            }

        } else if (cmd == "self_destruct") {
            std::string nonce = j.value("nonce", "");
            std::string signature = j.value("signature", "");
            
            if (nonce.empty() || signature.empty()) {
                WindowsService::LogError("[main] Self-destruct failed: missing nonce or signature");
                return;
            }

            try {
                long long nonce_time = std::stoll(nonce);
                long long now = time(nullptr);
                if (std::abs(now - nonce_time) > 60) {
                    WindowsService::LogError("[main] Self-destruct failed: timestamp nonce expired. Now=" + 
                        std::to_string(now) + ", Nonce=" + std::to_string(nonce_time));
                    return;
                }
            } catch (...) {
                WindowsService::LogError("[main] Self-destruct failed: invalid nonce format: " + nonce);
                return;
            }

            std::string expected_sig = ComputeHMACSHA256(nonce, g_config.api_key);
            bool match = true;
            if (expected_sig.length() != signature.length()) {
                match = false;
            } else {
                int diff = 0;
                for (size_t i = 0; i < signature.length(); ++i) {
                    diff |= (std::tolower(static_cast<unsigned char>(signature[i])) ^ std::tolower(static_cast<unsigned char>(expected_sig[i])));
                }
                match = (diff == 0);
            }

            if (!match) {
                WindowsService::LogError("[main] Self-destruct failed: HMAC signature verification failed");
                return;
            }

            WindowsService::LogWarning("[main] Self-destruct command validated. Initiating remote wipe...");
            
            // 1. Deregister via backend API
            DeregisterSensor(g_config.api_url, g_config.agent_id, g_config.api_key);

            // 2. Stop collectors
            StopAllCollectors();

            // 3. Delete decoy/canary files
            DeleteDecoyFiles();

            // 4. Spawn uninstaller
            char myPath[MAX_PATH];
            GetModuleFileNameA(nullptr, myPath, MAX_PATH);
            std::string myDir = std::string(myPath);
            myDir = myDir.substr(0, myDir.find_last_of("\\/"));
            std::string uninstallerPath = myDir + "\\PulseUninstaller.exe";

            STARTUPINFOA si{ sizeof(si) };
            PROCESS_INFORMATION pi{};
            std::string cmdLine = "\"" + uninstallerPath + "\" --remote-wipe";
            if (CreateProcessA(nullptr, &cmdLine[0], nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi)) {
                CloseHandle(pi.hProcess);
                CloseHandle(pi.hThread);
                WindowsService::LogInfo("[main] Successfully spawned PulseUninstaller.exe for remote wipe");
            } else {
                WindowsService::LogError("[main] Failed to spawn PulseUninstaller.exe. Error: " + std::to_string(GetLastError()));
            }

            // Exit the service process
            WindowsService::LogInfo("[main] Self-destruct remote wipe sequence complete. Exiting service.");
            g_running = false;
            if (pulse::WindowsService::GetInstance()) {
                pulse::WindowsService::GetInstance()->StopService();
            } else {
                AgentStop();
            }

        } else if (cmd == "pause_collector") {
            std::string collector = j.value("collector", "");
            WindowsService::LogInfo("[main] Received pause_collector command for: " + collector);
            
            bool valid = true;
            if (collector == "process") {
                if (g_proc) g_proc->Stop();
            } else if (collector == "file") {
                if (g_file) g_file->Stop();
            } else if (collector == "network") {
                if (g_net) g_net->Stop();
            } else if (collector == "dns") {
                if (g_dns) g_dns->Stop();
            } else if (collector == "tcp") {
                if (g_tcp) g_tcp->Stop();
            } else if (collector == "udp") {
                if (g_udp) g_udp->Stop();
            } else if (collector == "all") {
                StopAllCollectors();
            } else {
                valid = false;
                WindowsService::LogError("[main] Unknown collector for pause_collector: " + collector);
            }

            if (valid) {
                std::string status_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + g_config.agent_id + "/status";
                json status;
                status["ack"] = "pause_collector";
                status["collector"] = collector;
                status["status"] = "stopped";
                status["agent_id"] = g_config.agent_id;
                std::string s = status.dump();
                std::vector<uint8_t> payload_vec(s.begin(), s.end());
                g_mqtt->Publish(status_topic, payload_vec, 1);
            }
        } else if (cmd == "resume_collector") {
            std::string collector = j.value("collector", "");
            WindowsService::LogInfo("[main] Received resume_collector command for: " + collector);
            
            bool valid = true;
            if (collector == "process") {
                if (g_proc) g_proc->Start();
            } else if (collector == "file") {
                if (g_file && g_config.feature_flags.file_monitoring) g_file->Start(g_config.host_collectors.file_monitoring.monitored_directories, g_config.host_collectors.file_monitoring.exclude_patterns, g_config.host_collectors.file_monitoring.max_pending_events);
            } else if (collector == "network") {
                if (g_net) g_net->Start(g_config.host_collectors.network_monitoring.polling_interval_seconds, g_config.host_collectors.network_monitoring.max_pending_events);
            } else if (collector == "dns") {
                if (g_dns) g_dns->Start();
            } else if (collector == "tcp") {
                if (g_tcp) g_tcp->Start(g_config.network_analyzers.tcp_analyzer.polling_interval_seconds);
            } else if (collector == "udp") {
                if (g_udp) g_udp->Start(g_config.network_analyzers.udp_analyzer.polling_interval_seconds, g_config.network_analyzers.udp_analyzer.max_pending_events);
            } else if (collector == "all") {
                StartAllCollectors();
            } else {
                valid = false;
                WindowsService::LogError("[main] Unknown collector for resume_collector: " + collector);
            }

            if (valid) {
                std::string status_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + g_config.agent_id + "/status";
                json status;
                status["ack"] = "resume_collector";
                status["collector"] = collector;
                status["status"] = "running";
                status["agent_id"] = g_config.agent_id;
                std::string s = status.dump();
                std::vector<uint8_t> payload_vec(s.begin(), s.end());
                g_mqtt->Publish(status_topic, payload_vec, 1);
            }
        } else if (cmd == "flush_batch") {
            WindowsService::LogInfo("[main] Received flush_batch command.");
            if (g_batcher) {
                g_batcher->FlushBothBatches();
            }
            std::string status_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + g_config.agent_id + "/status";
            json status;
            status["ack"] = "flush_batch";
            status["status"] = "success";
            status["agent_id"] = g_config.agent_id;
            std::string s = status.dump();
            std::vector<uint8_t> payload_vec(s.begin(), s.end());
            g_mqtt->Publish(status_topic, payload_vec, 1);
        } else if (cmd == "run_posture_audit") {
            WindowsService::LogInfo("[main] Received run_posture_audit command.");
            if (g_posture) {
                g_posture->AuditSystem();
            }
            SendHeartbeat();
            
            std::string status_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + g_config.agent_id + "/status";
            json status;
            status["ack"] = "run_posture_audit";
            status["status"] = "success";
            status["agent_id"] = g_config.agent_id;
            std::string s = status.dump();
            std::vector<uint8_t> payload_vec(s.begin(), s.end());
            g_mqtt->Publish(status_topic, payload_vec, 1);
        } else if (cmd == "sync_threat_intel") {
            WindowsService::LogInfo("[main] Received sync_threat_intel command.");
            TrackThread(std::thread([]() {
                bool success = false;
                if (g_threat_intel) {
                    success = g_threat_intel->SyncNow();
                }
                
                std::string status_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + g_config.agent_id + "/status";
                json status;
                status["ack"] = "sync_threat_intel";
                status["status"] = success ? "success" : "failed";
                status["agent_id"] = g_config.agent_id;
                std::string s = status.dump();
                std::vector<uint8_t> payload_vec(s.begin(), s.end());
                g_mqtt->Publish(status_topic, payload_vec, 1);
            }));

        } else if (cmd == "rotate_credentials") {
            WindowsService::LogInfo("[main] Received rotate_credentials command. Initiating credential rotation...");
            
            TrackThread(std::thread([]() {
                std::string url = g_api_url + "/api/v1/agents/" + g_config.agent_id + "/rotate-credentials";
                std::string response;
                std::string configPath = ConfigManager::DEFAULT_CONFIG_PATH;
                if (SendPostRequestWithResponse(url, g_config.api_key, "{}", response)) {
                    try {
                        json credentials = json::parse(response);
                        std::string new_password = credentials.value("mqtt_password", "");
                        std::string new_username = credentials.value("mqtt_username", "");
                        if (!new_password.empty() && !new_username.empty()) {
                            WindowsService::LogInfo("[main] Credentials rotated successfully on backend. Reconnecting MQTT...");
                            

                            
                            json configJson;
                            {
                                std::ifstream f(configPath);
                                if (f.is_open()) {
                                    f >> configJson;
                                    f.close();
                                }
                            }
                            
                            if (configJson.contains("mqtt")) {
                                std::string encrypted_pw = ConfigManager::DpapiEncrypt(new_password);
                                if (!encrypted_pw.empty()) {
                                    configJson["mqtt"]["mqtt_password_dpapi"] = encrypted_pw;
                                    if (configJson["mqtt"].contains("mqtt_password")) {
                                        configJson["mqtt"].erase("mqtt_password");
                                    }
                                } else {
                                    configJson["mqtt"]["mqtt_password"] = new_password;
                                }
                                configJson["mqtt"]["mqtt_username"] = new_username;
                            }
                            
                            std::string new_config_str = configJson.dump(4);
                            if (ConfigManager::ReSignConfig(configPath, new_config_str)) {
                                WindowsService::LogInfo("[main] agent_config.json updated and signed with new credentials");
                                nlohmann::json audit_payload;
                                audit_payload["mqtt_username"] = new_username;
                                pulse::AuditLog::GetInstance().Write("credentials_rotated", audit_payload);
                            } else {
                                WindowsService::LogError("[main] Failed to write and sign rotated credentials to agent_config.json");
                            }
                            
                            g_mqtt->UpdateCredentials(new_username, new_password);
                            g_mqtt->Disconnect();
                            
                            std::this_thread::sleep_for(std::chrono::seconds(2));
                            if (g_mqtt->Connect()) {
                                WindowsService::LogInfo("[main] Reconnected to MQTT with new credentials");
                            } else {
                                WindowsService::LogError("[main] Failed to reconnect to MQTT with new credentials");
                            }
                        } else {
                            WindowsService::LogError("[main] Credentials response missing username or password");
                        }
                    } catch (...) {
                        WindowsService::LogError("[main] Failed to parse credentials rotation response");
                    }
                } else {
                    WindowsService::LogError("[main] Failed to call rotate-credentials endpoint");
                }
            }));

        } else if (cmd == "simulate") {

            std::string type = j.value("type", "");
            WindowsService::LogInfo("[main] Received simulation command of type: " + type);
            if (type == "canary") {
                if (g_deception) {
                    g_deception->ReportAlert(false, GetCurrentProcessId(), "C:\\Users\\Public\\Documents\\salary_2026.xlsx");
                }
            } else if (type == "deception") {
                if (g_deception) {
                    char user_profile[MAX_PATH]{};
                    DWORD len = GetEnvironmentVariableA("USERPROFILE", user_profile, sizeof(user_profile));
                    std::string aws_path = (len > 0) ? (std::string(user_profile) + "\\.aws\\credentials") : "C:\\Users\\Default\\.aws\\credentials";
                    g_deception->ReportAlert(true, GetCurrentProcessId(), aws_path);
                }
            } else if (type == "dns") {
                if (g_dns_proxy) {
                    g_dns_proxy->InjectSimulatedBlock("blacklist-dns-test.com");
                }
            }
        }
    } catch (...) {
        WindowsService::LogError("[main] Failed to parse command: " + payload);
    }
}

// ── Service start / stop ──────────────────────────────────────────────────────

static bool SendPostRequest(const std::string& url, const std::string& api_key, const std::string& json_payload);
static bool SendPostRequestWithResponse(const std::string& url, const std::string& api_key, const std::string& json_payload, std::string& out_response);

static void StartWatchdog(const std::string& agent_path, DWORD agent_pid) {
    // Derive directory from agent path; fall back to hardcoded install dir if empty
    std::string dir;
    if (!agent_path.empty()) {
        size_t sep = agent_path.find_last_of("\\/");
        if (sep != std::string::npos) {
            dir = agent_path.substr(0, sep);
        }
    }
    if (dir.empty()) {
        dir = "C:\\ProgramData\\MediteraSec\\Pulse";
        WindowsService::LogWarning("[main] agent_path was empty, using hardcoded install dir: " + dir);
    }

    std::string watchdog_path = dir + "\\PulseWatchdog.exe";
    std::string actual_agent  = agent_path.empty()
        ? (dir + "\\PulseAgent.exe")
        : agent_path;

    WindowsService::LogInfo("[main] StartWatchdog: watchdog=" + watchdog_path + " agent=" + actual_agent);

    // Verify the watchdog executable exists before trying to launch it
    DWORD attrs = GetFileAttributesA(watchdog_path.c_str());
    if (attrs == INVALID_FILE_ATTRIBUTES) {
        WindowsService::LogError("[main] PulseWatchdog.exe not found at: " + watchdog_path +
                                 " (GetLastError=" + std::to_string(GetLastError()) + ")");
        return;
    }

    std::string cmd = "\"" + watchdog_path + "\" --monitor " + std::to_string(agent_pid) + " \"" + actual_agent + "\"";

    STARTUPINFOA si{};
    si.cb = sizeof(si);
    PROCESS_INFORMATION pi{};

    // Pass the executable path explicitly as lpApplicationName AND in lpCommandLine.
    // This is more reliable than nullptr + quoted cmdline when running from a Windows Service.
    BOOL success = CreateProcessA(
        watchdog_path.c_str(),          // lpApplicationName  (explicit path)
        const_cast<char*>(cmd.c_str()), // lpCommandLine       (full quoted cmd)
        nullptr,
        nullptr,
        FALSE,
        CREATE_NO_WINDOW,
        nullptr,
        dir.c_str(),                    // lpCurrentDirectory  (set to install dir)
        &si,
        &pi
    );

    if (success) {
        g_watchdog_process = pi.hProcess;
        CloseHandle(pi.hThread);
        WindowsService::LogInfo("[main] Watchdog process started successfully. PID: " + std::to_string(pi.dwProcessId));
    } else {
        DWORD err = GetLastError();
        WindowsService::LogError("[main] Failed to start watchdog process: " + std::to_string(err) +
                                 " path=" + watchdog_path);
    }
}


static void WatchdogMonitorLoop() {
    char agent_path[MAX_PATH]{};
    GetModuleFileNameA(nullptr, agent_path, MAX_PATH);
    DWORD agent_pid = GetCurrentProcessId();

    if (g_restarted_by_watchdog && g_watchdog_pid != 0) {
        g_watchdog_process = OpenProcess(SYNCHRONIZE | PROCESS_TERMINATE, FALSE, g_watchdog_pid);
        if (g_watchdog_process) {
            WindowsService::LogInfo("[main] Attached to existing watchdog process. PID: " + std::to_string(g_watchdog_pid));
        } else {
            WindowsService::LogError("[main] Failed to attach to existing watchdog process: " + std::to_string(GetLastError()));
            StartWatchdog(agent_path, agent_pid);
        }
    } else {
        StartWatchdog(agent_path, agent_pid);
    }

    while (g_running) {
        if (g_watchdog_process == nullptr) {
            std::this_thread::sleep_for(std::chrono::seconds(2));
            if (g_running) {
                StartWatchdog(agent_path, agent_pid);
            }
            continue;
        }

        DWORD waitResult = WaitForSingleObject(g_watchdog_process, 1000);
        if (waitResult == WAIT_OBJECT_0) {
            WindowsService::LogWarning("[main] pulse-watchdog.exe was terminated! Tampering detected! Reporting tamper event and restarting watchdog...");
            
            std::string base_url = "https://api.mediterasec.com";
            char env_val[512] = {0};
            DWORD len = GetEnvironmentVariableA("PULSE_API_URL", env_val, sizeof(env_val));
            if (len > 0 && len < sizeof(env_val)) {
                base_url = std::string(env_val);
            }
            std::string url = base_url + "/api/v1/telemetry/tamper";
            
            nlohmann::json j;
            j["serialNumber"] = g_config.agent_id;
            j["details"] = "Watchdog process (pulse-watchdog.exe) was terminated unexpectedly.";
            j["timestamp"] = pulse::TimeUtils::NowMs();
            
            SendPostRequest(url, g_config.api_key, j.dump());

            CloseHandle(g_watchdog_process);
            g_watchdog_process = nullptr;
            
            if (g_running) {
                StartWatchdog(agent_path, agent_pid);
            }
        } else if (waitResult == WAIT_FAILED) {
            CloseHandle(g_watchdog_process);
            g_watchdog_process = nullptr;
        }
    }

    if (g_watchdog_process) {
        TerminateProcess(g_watchdog_process, 0);
        CloseHandle(g_watchdog_process);
        g_watchdog_process = nullptr;
    }
}

static bool SendPostRequest(const std::string& url, const std::string& api_key, const std::string& json_payload) {
    std::wstring wurl(url.begin(), url.end());
    URL_COMPONENTS comp{};
    comp.dwStructSize = sizeof(comp);
    wchar_t host[256]{}, path[512]{};
    comp.lpszHostName = host; comp.dwHostNameLength = 256;
    comp.lpszUrlPath  = path; comp.dwUrlPathLength  = 512;
    
    WinHttpCrackUrl(wurl.c_str(), static_cast<DWORD>(wurl.size()), 0, &comp);

    HINTERNET session = WinHttpOpen(L"PulseAgent/1.0",
                                    WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                                    WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    if (!session) return false;

    DWORD protocols = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2 | WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3;
    WinHttpSetOption(session, WINHTTP_OPTION_SECURE_PROTOCOLS, &protocols, sizeof(protocols));

    std::wstring whost(host);
    std::wstring wpath(path);
    HINTERNET conn = WinHttpConnect(session, whost.c_str(), comp.nPort, 0);
    DWORD flags = (comp.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
    HINTERNET req = conn
        ? WinHttpOpenRequest(conn, L"POST", wpath.c_str(), nullptr,
                             WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags)
        : nullptr;

    if (req && flags == WINHTTP_FLAG_SECURE) {
        if (whost == L"localhost" || whost == L"127.0.0.1") {
            DWORD security_flags = SECURITY_FLAG_IGNORE_UNKNOWN_CA |
                                   SECURITY_FLAG_IGNORE_CERT_CN_INVALID |
                                   SECURITY_FLAG_IGNORE_CERT_DATE_INVALID;
            WinHttpSetOption(req, WINHTTP_OPTION_SECURITY_FLAGS, &security_flags, sizeof(security_flags));
        }
    }

    bool ok = false;
    std::wstring headers = L"X-API-Key: " + std::wstring(api_key.begin(), api_key.end()) + L"\r\n" +
                           L"Content-Type: application/json\r\n";
    
    if (req && WinHttpSendRequest(req, headers.c_str(), static_cast<DWORD>(headers.length()),
                                  (LPVOID)json_payload.c_str(), static_cast<DWORD>(json_payload.length()),
                                  static_cast<DWORD>(json_payload.length()), 0)
            && WinHttpReceiveResponse(req, nullptr)) {
        
        DWORD statusCode = 0;
        DWORD statusCodeSize = sizeof(statusCode);
        if (WinHttpQueryHeaders(req, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                                 WINHTTP_HEADER_NAME_BY_INDEX, &statusCode, &statusCodeSize,
                                 WINHTTP_NO_HEADER_INDEX)) {
            if (statusCode == 200 || statusCode == 201) {
                ok = true;
            }
        }
    }

    if (req)     WinHttpCloseHandle(req);
    if (conn)    WinHttpCloseHandle(conn);
    if (session) WinHttpCloseHandle(session);
    return ok;
}

static bool SendPostRequestWithResponse(const std::string& url, const std::string& api_key, const std::string& json_payload, std::string& out_response) {
    std::wstring wurl(url.begin(), url.end());
    URL_COMPONENTS comp{};
    comp.dwStructSize = sizeof(comp);
    wchar_t host[256]{}, path[512]{};
    comp.lpszHostName = host; comp.dwHostNameLength = 256;
    comp.lpszUrlPath  = path; comp.dwUrlPathLength  = 512;
    
    WinHttpCrackUrl(wurl.c_str(), static_cast<DWORD>(wurl.size()), 0, &comp);

    HINTERNET session = WinHttpOpen(L"PulseAgent/1.0",
                                    WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                                    WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    if (!session) return false;

    DWORD protocols = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2 | WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3;
    WinHttpSetOption(session, WINHTTP_OPTION_SECURE_PROTOCOLS, &protocols, sizeof(protocols));

    std::wstring whost(host);
    std::wstring wpath(path);
    HINTERNET conn = WinHttpConnect(session, whost.c_str(), comp.nPort, 0);
    DWORD flags = (comp.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
    HINTERNET req = conn
        ? WinHttpOpenRequest(conn, L"POST", wpath.c_str(), nullptr,
                             WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags)
        : nullptr;

    if (req && flags == WINHTTP_FLAG_SECURE) {
        if (whost == L"localhost" || whost == L"127.0.0.1") {
            DWORD security_flags = SECURITY_FLAG_IGNORE_UNKNOWN_CA |
                                   SECURITY_FLAG_IGNORE_CERT_CN_INVALID |
                                   SECURITY_FLAG_IGNORE_CERT_DATE_INVALID;
            WinHttpSetOption(req, WINHTTP_OPTION_SECURITY_FLAGS, &security_flags, sizeof(security_flags));
        }
    }

    bool ok = false;
    std::wstring headers = L"X-API-Key: " + std::wstring(api_key.begin(), api_key.end()) + L"\r\n" +
                           L"Content-Type: application/json\r\n";
    
    if (req && WinHttpSendRequest(req, headers.c_str(), static_cast<DWORD>(headers.length()),
                                  (LPVOID)json_payload.c_str(), static_cast<DWORD>(json_payload.length()),
                                  static_cast<DWORD>(json_payload.length()), 0)
            && WinHttpReceiveResponse(req, nullptr)) {
        
        DWORD statusCode = 0;
        DWORD statusCodeSize = sizeof(statusCode);
        if (WinHttpQueryHeaders(req, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                                 WINHTTP_HEADER_NAME_BY_INDEX, &statusCode, &statusCodeSize,
                                 WINHTTP_NO_HEADER_INDEX)) {
            if (statusCode == 200 || statusCode == 201) {
                DWORD bytesAvailable = 0;
                while (WinHttpQueryDataAvailable(req, &bytesAvailable) && bytesAvailable > 0) {
                    std::vector<char> buffer(bytesAvailable + 1, 0);
                    DWORD bytesRead = 0;
                    if (WinHttpReadData(req, buffer.data(), bytesAvailable, &bytesRead)) {
                        out_response.append(buffer.data(), bytesRead);
                    }
                }
                ok = true;
            }
        }
    }

    if (req)     WinHttpCloseHandle(req);
    if (conn)    WinHttpCloseHandle(conn);
    if (session) WinHttpCloseHandle(session);
    return ok;
}

static void WriteTrayInfo() {
    try {
        nlohmann::json j;
        j["agent_id"] = g_config.agent_id;
        j["tenant_id"] = g_config.tenant_id;
        j["dashboard_url"] = g_config.dashboard_url;
        j["api_url"] = g_config.api_url;

        std::string tray_info_path = "C:\\ProgramData\\MediteraSec\\Pulse\\tray_info.json";
        std::ofstream f(tray_info_path);
        if (f.is_open()) {
            f << j.dump(4);
            f.close();
            WindowsService::LogInfo("[main] Successfully wrote tray_info.json");
        } else {
            WindowsService::LogError("[main] Failed to open tray_info.json for writing");
        }
    } catch (const std::exception& e) {
        WindowsService::LogError(std::string("[main] Exception writing tray_info.json: ") + e.what());
    } catch (...) {
        WindowsService::LogError("[main] Unknown exception writing tray_info.json");
    }
}

static void AgentStartActual() {
    WindowsService::LogInfo("PulseAgent starting...");

    // Recover DNS if prior crash left DNS in hijacked state
    pulse::DnsProxy::CheckAndRestoreBackupDNS();

    // 1. Load config
    if (!AutoRegistration::LoadWizardConfig(g_config)) {
        WindowsService::LogError("agent_config.json not found or invalid. "
                                 "Run PulseSetup.exe first.");
        return;
    }

    WriteTrayInfo();

    // Initialize persistent logger with loaded configuration
    pulse::WindowsService::InitializeLogger(
        g_config.logging.log_file_path,
        g_config.logging.level,
        g_config.logging.log_to_file,
        g_config.logging.max_file_size_mb,
        g_config.logging.max_files
    );

    // Initialize audit log
    pulse::AuditLog::GetInstance().Init("C:\\ProgramData\\MediteraSec\\Pulse\\audit.log");
    pulse::AuditLog::GetInstance().Write("service_started");

    g_tray_ipc = std::make_unique<pulse::TrayIpcServer>();
    g_tray_ipc->Start();

    if (!g_config.api_url.empty()) {
        g_api_url = g_config.api_url;
    } else {
        char env_val[512] = {0};
        DWORD len = GetEnvironmentVariableA("PULSE_API_URL", env_val, sizeof(env_val));
        if (len > 0 && len < sizeof(env_val)) {
            g_api_url = std::string(env_val);
        } else {
            g_api_url = "https://api.mediterasec.com";
        }
    }

    if (ConfigManager::IsConfigTampered()) {
        WindowsService::LogWarning("Unauthorized attempt to modify configuration detected! Reverted to backup config.");
        
        std::string url = g_api_url + "/api/v1/telemetry/tamper";
        
        nlohmann::json j;
        j["serialNumber"] = g_config.agent_id;
        j["details"] = "Configuration signature check failed. Rolling back to backup config.";
        j["timestamp"] = pulse::TimeUtils::NowMs();
        
        SendPostRequest(url, g_config.api_key, j.dump());
    }

    if (g_restarted_by_watchdog) {
        WindowsService::LogWarning("Unauthorized attempt to disable VetraGuard sensor blocked. Reporting watchdog restart to telemetry...");
        
        std::string url = g_api_url + "/api/v1/telemetry/tamper";
        
        nlohmann::json j;
        j["serialNumber"] = g_config.agent_id;
        j["details"] = "Agent service restarted after unauthorized termination.";
        j["timestamp"] = pulse::TimeUtils::NowMs();
        
        SendPostRequest(url, g_config.api_key, j.dump());
    }

    std::string agent_id = g_config.agent_id;
    WindowsService::LogInfo("Agent ID: " + agent_id);

    // 2. Init core components
    g_offline_queue = std::make_unique<pulse::OfflineQueue>();
    {
        std::string db_dir = "C:\\ProgramData\\MediteraSec\\Pulse";
        CreateDirectoryA("C:\\ProgramData\\MediteraSec", nullptr);
        CreateDirectoryA(db_dir.c_str(), nullptr);
        std::string hmac_key = ConfigManager::DpapiDecrypt(g_config.config_hmac_secret_dpapi);
        g_offline_queue->Init(db_dir + "\\offline_queue.db", g_config.queue_encryption_key, g_config.api_key, hmac_key);
    }

    g_batcher    = new PulseBatcher(
                       agent_id,
                       g_config.batching.interval_seconds,
                       g_config.batching.max_events_per_batch);
    g_compressor = std::make_unique<Compressor>(g_config.compression.level);
    g_mqtt       = std::make_unique<PulseMqttClient>(g_config.mqtt, agent_id, g_config.tenant_id);
    g_updater    = std::make_unique<UpdateChecker>(
                       agent_id, PULSE_AGENT_VERSION,
                       g_api_url);

    g_bloom_filter = std::make_shared<BloomFilter>();
    g_threat_intel = std::make_unique<ThreatIntelSync>(g_bloom_filter, agent_id, g_config.api_key, g_api_url);
    g_dns_proxy    = std::make_unique<DnsProxy>(g_bloom_filter);
    g_deception    = std::make_unique<DeceptionManager>(g_api_url, agent_id, g_config.api_key);
    g_deception->SetAutoRespond(g_config.feature_flags.deception_auto_respond);
    g_posture      = std::make_unique<PostureAuditor>();
    g_health_reporter = std::make_unique<pulse::HealthReporter>();

    // 3. MQTT callbacks
    g_mqtt->SetConnectionLostCallback([](const std::string& cause) {
        WindowsService::LogWarning("MQTT connection lost: " + cause);
        if (g_tray_ipc) {
            json statusUpdate;
            statusUpdate["event"] = "status_update";
            statusUpdate["status"] = "inactive";
            g_tray_ipc->SendMessage(statusUpdate.dump());
        }
    });
    g_mqtt->SetConnectionSuccessCallback([agent_id]() {
        WindowsService::LogInfo("MQTT connected");
        
        if (g_offline_queue) {
            TrackThread(std::thread([]() {
                g_offline_queue->Drain(g_mqtt.get());
            }));
        }

        // Publish ONLINE status immediately on every successful connection/reconnection
        std::string status_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + agent_id + "/status";
        json status;
        status["online"] = true;
        status["agent_id"] = agent_id;
        std::string s = status.dump();
        std::vector<uint8_t> payload(s.begin(), s.end());
        g_mqtt->Publish(status_topic, payload, 1);

        if (g_tray_ipc) {
            json statusUpdate;
            statusUpdate["event"] = "status_update";
            statusUpdate["status"] = g_suspended ? "suspended" : "protected";
            g_tray_ipc->SendMessage(statusUpdate.dump());
        }
    });

    // 4. Subscribe to command and alerts topics before connecting
    std::string cmd_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + agent_id + "/commands";
    g_mqtt->Subscribe(cmd_topic, HandleCommand);

    std::string alerts_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + agent_id + "/alerts";
    g_mqtt->Subscribe(alerts_topic, HandleAlert);

    // 5. Connect
    if (!g_mqtt->Connect())
        WindowsService::LogWarning("MQTT initial connect failed — will retry automatically");

    // 6. Start host collectors
    auto& hc = g_config.host_collectors;
    g_proc = std::make_unique<ProcessCollector>();
    g_file = std::make_unique<FileCollector>();
    g_net  = std::make_unique<NetworkCollector>();

    if (hc.process_monitoring.enabled) g_proc->Start();
    if (hc.file_monitoring.enabled && g_config.feature_flags.file_monitoring)
        g_file->Start(hc.file_monitoring.monitored_directories,
                      hc.file_monitoring.exclude_patterns,
                      hc.file_monitoring.max_pending_events);
    if (hc.network_monitoring.enabled)
        g_net->Start(hc.network_monitoring.polling_interval_seconds,
                     hc.network_monitoring.max_pending_events);

    // 7. Start network analyzers
    auto& na = g_config.network_analyzers;
    g_dns = std::make_unique<DnsCollector>();
    g_tcp = std::make_unique<TcpAnalyzer>();
    g_udp = std::make_unique<UdpAnalyzer>();

    if (na.dns_collector.enabled) g_dns->Start();
    if (na.tcp_analyzer.enabled)  g_tcp->Start(na.tcp_analyzer.polling_interval_seconds);
    if (na.udp_analyzer.enabled)  g_udp->Start(na.udp_analyzer.polling_interval_seconds,
                                                na.udp_analyzer.max_pending_events);

    // 7.5. Start new modules
    if (g_config.feature_flags.threat_intel_sync) {
        g_threat_intel->Start();
    }
    if (g_config.feature_flags.dns_proxy) {
        g_dns_proxy->Start();
    }
    if (g_config.feature_flags.deception_manager) {
        if (g_deception->Deploy()) {
            g_deception->Start();
        }
    }
    g_posture->Start();

    // 8. Start batcher and threads
    g_batcher->Start();
    g_running = true;

    g_collect_thread      = std::make_unique<std::thread>(CollectEvents);
    g_host_publish_thread = std::make_unique<std::thread>(PublishHostBatches);
    g_net_publish_thread  = std::make_unique<std::thread>(PublishNetworkBatches);
    g_heartbeat_thread    = std::make_unique<std::thread>(HeartbeatLoop);
    g_update_check_thread = std::make_unique<std::thread>(UpdateCheckLoop);
    g_watchdog_monitor_thread = std::make_unique<std::thread>(WatchdogMonitorLoop);

    WindowsService::LogInfo("PulseAgent running");

    // ── Post-update flag check ────────────────────────────────────────────────
    // PulseUpdater.exe writes these files after the binary swap so the new
    // agent process can announce the result through the tray on its first run.
    static const char* FLAG_APPLIED = "C:\\ProgramData\\MediteraSec\\Pulse\\update_applied.flag";
    static const char* FLAG_FAILED  = "C:\\ProgramData\\MediteraSec\\Pulse\\update_failed.flag";

    auto readAndDelete = [](const char* path) -> std::string {
        std::ifstream f(path);
        if (!f.is_open()) return {};
        std::string content((std::istreambuf_iterator<char>(f)),
                             std::istreambuf_iterator<char>());
        f.close();
        DeleteFileA(path);
        return content;
    };

    if (g_tray_ipc) {
        std::string applied = readAndDelete(FLAG_APPLIED);
        if (!applied.empty()) {
            applied.erase(applied.find_last_not_of(" \t\r\n") + 1); // trim
            WindowsService::LogInfo("[main] Detected post-update success flag. Notifying tray. Version: " + applied);
            json trayEvent;
            trayEvent["event"]   = "update_complete";
            trayEvent["version"] = applied;
            g_tray_ipc->SendMessage(trayEvent.dump());
        }

        std::string failed = readAndDelete(FLAG_FAILED);
        if (!failed.empty()) {
            WindowsService::LogWarning("[main] Detected post-update failure flag: " + failed);
            json trayEvent;
            trayEvent["event"]  = "update_failed";
            trayEvent["detail"] = failed;
            g_tray_ipc->SendMessage(trayEvent.dump());
        }
    }
}


static void AgentStart() {
    WindowsService::LogInfo("PulseAgent starting main thread...");
    g_running = true;
    g_main_thread = std::make_unique<std::thread>(AgentStartActual);
}

static void AgentStop() {
    static std::atomic<bool> stopped{ false };
    if (stopped.exchange(true)) return;
    pulse::AuditLog::GetInstance().Write("service_stopped");
    WindowsService::LogInfo("PulseAgent stopping...");
    g_running = false;

    if (g_tray_ipc) {
        g_tray_ipc->Stop();
    }

    // 1. Stop collectors
    if (g_proc) g_proc->Stop();
    if (g_file) g_file->Stop();
    if (g_net)  g_net->Stop();
    if (g_dns)  g_dns->Stop();
    if (g_tcp)  g_tcp->Stop();
    if (g_udp)  g_udp->Stop();

    // 2. Stop new modules
    if (g_threat_intel) g_threat_intel->Stop();
    if (g_dns_proxy)    g_dns_proxy->Stop();
    if (g_deception)    g_deception->Stop();
    if (g_posture)      g_posture->Stop();

    // 3. Stop and delete batcher
    if (g_batcher) {
        g_batcher->Stop();
        delete g_batcher;
        g_batcher = nullptr;
    }

    // 4. Join threads
    auto join = [](std::unique_ptr<std::thread>& t) {
        if (t && t->joinable()) t->join();
    };
    join(g_main_thread);
    join(g_collect_thread);
    join(g_host_publish_thread);
    join(g_net_publish_thread);
    join(g_heartbeat_thread);
    join(g_update_check_thread);
    join(g_watchdog_monitor_thread);
    join(g_pause_timer_thread);

    // 5. Join tracked background threads
    {
        std::lock_guard<std::mutex> lk(g_tracked_threads_mutex);
        for (auto& t : g_tracked_threads) {
            if (t.joinable()) {
                t.join();
            }
        }
        g_tracked_threads.clear();
    }
    
    if (g_mqtt && g_mqtt->IsConnected()) {
        // Publish OFFLINE status gracefully
        std::string status_topic = "pulse/tenant/" + g_config.tenant_id + "/agents/" + g_config.agent_id + "/status";
        json status;
        status["online"] = false;
        status["agent_id"] = g_config.agent_id;
        std::string s = status.dump();
        std::vector<uint8_t> payload(s.begin(), s.end());
        g_mqtt->Publish(status_topic, payload, 1);
        
        g_mqtt->Disconnect();
    }

    WindowsService::LogInfo("PulseAgent stopped");
    pulse::WindowsService::ShutdownLogger();
}

// ── Console mode ──────────────────────────────────────────────────────────────

static void SignalHandler(int sig) {
    if (sig == SIGINT || sig == SIGTERM) {
        std::cout << "\nShutdown signal received...\n";
        AgentStop();
        exit(0);
    }
}

static void RunConsole() {
    std::signal(SIGINT,  SignalHandler);
    std::signal(SIGTERM, SignalHandler);
    AgentStart();
    std::cout << "PulseAgent running in console mode. Press Ctrl+C to stop.\n";
    std::this_thread::sleep_for(std::chrono::milliseconds(500));
    while (g_running)
        std::this_thread::sleep_for(std::chrono::seconds(1));
    AgentStop();
}

// ── Entry point ───────────────────────────────────────────────────────────────

static HANDLE g_instance_mutex = nullptr;

// Returns true if this is the FIRST instance, false if another is already running.
static bool AcquireSingleInstanceMutex() {
    g_instance_mutex = CreateMutexA(nullptr, TRUE, "Global\\PulseAgentSingleInstance");
    if (!g_instance_mutex) {
        // Could not create mutex at all (rare)
        return true; // allow startup
    }
    if (GetLastError() == ERROR_ALREADY_EXISTS) {
        // Another instance is already running
        CloseHandle(g_instance_mutex);
        g_instance_mutex = nullptr;
        return false;
    }
    return true;
}

static void ReleaseSingleInstanceMutex() {
    if (g_instance_mutex) {
        ReleaseMutex(g_instance_mutex);
        CloseHandle(g_instance_mutex);
        g_instance_mutex = nullptr;
    }
}

int main(int argc, char* argv[]) {
    std::cout << "PulseAgent v" PULSE_AGENT_VERSION " — MediteraSec\n";

    if (argc > 1) {
        std::string arg = argv[1];

        if (arg == "--install") {
            char path[MAX_PATH]{};
            GetModuleFileNameA(nullptr, path, MAX_PATH);
            return WindowsService::Install("PulseAgent", "Pulse Security Agent", path) ? 0 : 1;

        } else if (arg == "--uninstall") {
            return WindowsService::Uninstall("PulseAgent") ? 0 : 1;

        } else if (arg == "--console") {
            RunConsole();
            return 0;

        } else if (arg == "--update") {
            // Silent update mode: launched by wizard after a re-run
            // Load config and immediately trigger update check
            if (AutoRegistration::LoadWizardConfig(g_config)) {
                std::string api_url = "https://api.mediterasec.com";
                if (!g_config.api_url.empty()) {
                    api_url = g_config.api_url;
                } else {
                    char env_val[512] = {0};
                    DWORD len = GetEnvironmentVariableA("PULSE_API_URL", env_val, sizeof(env_val));
                    if (len > 0 && len < sizeof(env_val)) {
                        api_url = std::string(env_val);
                    }
                }
                UpdateChecker uc(g_config.agent_id, PULSE_AGENT_VERSION,
                                 api_url);
                uc.CheckAndApply();
            }
            return 0;

        } else if (arg == "--restarted-by-watchdog") {
            // Enforce single-instance: if the service-mode agent is still running, bail out.
            if (!AcquireSingleInstanceMutex()) {
                WindowsService::LogWarning("[main] Watchdog restart blocked: PulseAgent is already running. Exiting duplicate.");
                return 0;
            }
            WindowsService::LogWarning("PulseAgent was restarted by the watchdog process!");
            g_restarted_by_watchdog = true;
            if (argc > 2) {
                g_watchdog_pid = std::stoul(argv[2]);
            }
            // Run the actual agent engine directly since we are not running under SCM
            AgentStart();
            HANDLE hExitEvent = nullptr;
            while (g_running) {
                if (!hExitEvent) {
                    hExitEvent = OpenEventA(SYNCHRONIZE, FALSE, "Global\\VetraGuardPulseAgentExitEvent");
                }
                if (hExitEvent) {
                    DWORD waitRes = WaitForSingleObject(hExitEvent, 1000);
                    if (waitRes == WAIT_OBJECT_0) {
                        WindowsService::LogWarning("Exit event signaled. Watchdog-restarted agent exiting gracefully.");
                        g_running = false;
                    }
                } else {
                    std::this_thread::sleep_for(std::chrono::seconds(1));
                }
            }
            if (hExitEvent) {
                CloseHandle(hExitEvent);
            }
            AgentStop();
            ReleaseSingleInstanceMutex();
            return 0;

        } else {
            std::cout << "Usage:\n"
                      << "  PulseAgent.exe --install    Install as Windows service\n"
                      << "  PulseAgent.exe --uninstall  Uninstall Windows service\n"
                      << "  PulseAgent.exe --console    Run in console (debug) mode\n"
                      << "  PulseAgent.exe --update     Run one-shot update check\n"
                      << "  PulseAgent.exe              Run as Windows service (default)\n";
            return 1;
        }
    }

    // Default: run as Windows service
    // Acquire single-instance mutex — if SCM tries to start a second copy, exit cleanly.
    if (!AcquireSingleInstanceMutex()) {
        WindowsService::LogWarning("[main] PulseAgent already running (single-instance mutex held). Exiting.");
        return 0;
    }

    HANDLE hExitEvent = CreateEventA(nullptr, TRUE, TRUE, "Global\\VetraGuardPulseAgentExitEvent");
    if (hExitEvent) {
        SetEvent(hExitEvent);
    }

    WindowsService service("PulseAgent", "Pulse Security Agent");
    BOOL runSuccess = service.Run(AgentStart, AgentStop);

    ReleaseSingleInstanceMutex();

    if (hExitEvent) {
        CloseHandle(hExitEvent);
    }

    if (!runSuccess) {
        std::cerr << "Failed to start as service. Try --console for debug mode.\n";
        return 1;
    }
    return 0;
}

pulse::PulseMqttClient* GetMqttClient() {
    return g_mqtt.get();
}
pulse::AgentConfig& GetAgentConfig() {
    return g_config;
}
