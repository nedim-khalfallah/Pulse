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

#include "host_collectors/file_collector.h"
#include "host_collectors/network_collector.h"
#include "host_collectors/process_collector.h"

#include "network_analyzers/dns_collector.h"
#include "network_analyzers/tcp_analyzer.h"
#include "network_analyzers/udp_analyzer.h"

using namespace pulse;
using json = nlohmann::json;

// ── Global components ─────────────────────────────────────────────────────────

static pulse::AgentConfig                      g_config;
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

static HANDLE g_watchdog_process = nullptr;
static std::unique_ptr<std::thread> g_watchdog_monitor_thread;
static bool g_restarted_by_watchdog = false;
static DWORD g_watchdog_pid = 0;

// Host collectors
static std::unique_ptr<pulse::ProcessCollector> g_proc;
static std::unique_ptr<pulse::FileCollector>    g_file;
static std::unique_ptr<pulse::NetworkCollector> g_net;

// Network analyzers
static std::unique_ptr<pulse::DnsCollector>    g_dns;
static std::unique_ptr<pulse::TcpAnalyzer>     g_tcp;
static std::unique_ptr<pulse::UdpAnalyzer>     g_udp;

static std::atomic<bool> g_running{ false };

// Background threads
static std::unique_ptr<std::thread> g_main_thread;
static std::unique_ptr<std::thread> g_host_publish_thread;
static std::unique_ptr<std::thread> g_net_publish_thread;
static std::unique_ptr<std::thread> g_collect_thread;
static std::unique_ptr<std::thread> g_heartbeat_thread;
static std::unique_ptr<std::thread> g_update_check_thread;

// ── Helpers ───────────────────────────────────────────────────────────────────

static std::vector<uint8_t> MaybeCompress(const std::vector<uint8_t>& raw) {
    if (!g_config.compression.enabled) return raw;
    std::vector<uint8_t> out;
    return g_compressor->Compress(raw, out) ? out : raw;
}

// ── Publishing threads ────────────────────────────────────────────────────────

static void PublishHostBatches() {
    while (g_running) {
        HostBatch batch;
        if (!g_batcher->GetNextHostBatch(batch, 5000)) continue;

        auto raw     = batch.Serialize();
        auto payload = MaybeCompress(raw);

        if (g_mqtt->IsConnected()) {
            g_mqtt->Publish("pulse/telemetry/host", payload, g_config.mqtt.qos);
        }
    }
}

static void PublishNetworkBatches() {
    while (g_running) {
        NetworkBatch batch;
        if (!g_batcher->GetNextNetworkBatch(batch, 5000)) continue;

        auto raw     = batch.Serialize();
        auto payload = MaybeCompress(raw);

        if (g_mqtt->IsConnected()) {
            g_mqtt->Publish("pulse/telemetry/network", payload, g_config.mqtt.qos);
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

static void HeartbeatLoop() {
    while (g_running) {
        if (g_mqtt->IsConnected()) {
            std::string topic = "pulse/agents/" + g_config.agent_id + "/heartbeat";
            json hb;
            hb["agent_id"]  = g_config.agent_id;
            hb["version"]   = PULSE_AGENT_VERSION;
            hb["timestamp"] = TimeUtils::NowIso8601();
            hb["os"]        = AutoRegistration::GetOSVersion();
            if (g_posture) {
                hb["posture"] = g_posture->GetPostureJson();
            }
            std::string s   = hb.dump();
            std::vector<uint8_t> payload(s.begin(), s.end());
            g_mqtt->Publish(topic, payload, 1);
        }
        // Sleep 15 s, but check g_running every second
        for (int i = 0; i < 15 && g_running; ++i)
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

// ── MQTT command handler ──────────────────────────────────────────────────────

static void HandleCommand(const std::string& payload) {
    try {
        json j = json::parse(payload);
        std::string cmd = j.value("command", "");
        if (cmd == "update") {
            g_updater->ApplyCommandUpdate(
                j.value("version",      ""),
                j.value("download_url", ""),
                j.value("checksum",     ""));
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

static void StartWatchdog(const std::string& agent_path, DWORD agent_pid) {
    std::string dir = agent_path.substr(0, agent_path.find_last_of("\\/"));
    std::string watchdog_path = dir + "\\pulse-watchdog.exe";

    std::string cmd = "\"" + watchdog_path + "\" --monitor " + std::to_string(agent_pid) + " \"" + agent_path + "\"";

    STARTUPINFOA si{};
    si.cb = sizeof(si);
    PROCESS_INFORMATION pi{};

    BOOL success = CreateProcessA(
        nullptr,
        const_cast<char*>(cmd.c_str()),
        nullptr,
        nullptr,
        FALSE,
        CREATE_NO_WINDOW,
        nullptr,
        nullptr,
        &si,
        &pi
    );

    if (success) {
        g_watchdog_process = pi.hProcess;
        CloseHandle(pi.hThread);
        WindowsService::LogInfo("[main] Watchdog process started successfully. PID: " + std::to_string(pi.dwProcessId));
    } else {
        WindowsService::LogError("[main] Failed to start watchdog process: " + std::to_string(GetLastError()));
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

static void AgentStartActual() {
    WindowsService::LogInfo("PulseAgent starting...");

    // 1. Load config
    if (!AutoRegistration::LoadWizardConfig(g_config)) {
        WindowsService::LogError("agent_config.json not found or invalid. "
                                 "Run PulseSetup.exe first.");
        return;
    }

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
    g_batcher    = new PulseBatcher(
                       agent_id,
                       g_config.batching.interval_seconds,
                       g_config.batching.max_events_per_batch);
    g_compressor = std::make_unique<Compressor>(g_config.compression.level);
    g_mqtt       = std::make_unique<PulseMqttClient>(g_config.mqtt, agent_id);
    g_updater    = std::make_unique<UpdateChecker>(
                       agent_id, PULSE_AGENT_VERSION,
                       g_api_url);

    g_bloom_filter = std::make_shared<BloomFilter>();
    g_threat_intel = std::make_unique<ThreatIntelSync>(g_bloom_filter, agent_id, g_config.api_key, g_api_url);
    g_dns_proxy    = std::make_unique<DnsProxy>(g_bloom_filter);
    g_deception    = std::make_unique<DeceptionManager>(g_api_url, agent_id, g_config.api_key);
    g_posture      = std::make_unique<PostureAuditor>();

    // 3. MQTT callbacks
    g_mqtt->SetConnectionLostCallback([](const std::string& cause) {
        WindowsService::LogWarning("MQTT connection lost: " + cause);
    });
    g_mqtt->SetConnectionSuccessCallback([agent_id]() {
        WindowsService::LogInfo("MQTT connected");
        
        // Publish ONLINE status immediately on every successful connection/reconnection
        std::string status_topic = "pulse/agents/" + agent_id + "/status";
        json status;
        status["online"] = true;
        status["agent_id"] = agent_id;
        std::string s = status.dump();
        std::vector<uint8_t> payload(s.begin(), s.end());
        g_mqtt->Publish(status_topic, payload, 1);
    });

    // 4. Subscribe to command topic before connecting
    std::string cmd_topic = "pulse/agents/" + agent_id + "/commands";
    g_mqtt->Subscribe(cmd_topic, HandleCommand);

    // 5. Connect
    if (!g_mqtt->Connect())
        WindowsService::LogWarning("MQTT initial connect failed — will retry automatically");

    // 6. Start host collectors
    auto& hc = g_config.host_collectors;
    g_proc = std::make_unique<ProcessCollector>();
    g_file = std::make_unique<FileCollector>();
    g_net  = std::make_unique<NetworkCollector>();

    if (hc.process_monitoring.enabled) g_proc->Start();
    if (hc.file_monitoring.enabled)
        g_file->Start(hc.file_monitoring.monitored_directories,
                      hc.file_monitoring.exclude_patterns);
    if (hc.network_monitoring.enabled)
        g_net->Start(hc.network_monitoring.polling_interval_seconds);

    // 7. Start network analyzers
    auto& na = g_config.network_analyzers;
    g_dns = std::make_unique<DnsCollector>();
    g_tcp = std::make_unique<TcpAnalyzer>();
    g_udp = std::make_unique<UdpAnalyzer>();

    if (na.dns_collector.enabled) g_dns->Start();
    if (na.tcp_analyzer.enabled)  g_tcp->Start(na.tcp_analyzer.polling_interval_seconds);
    if (na.udp_analyzer.enabled)  g_udp->Start(na.udp_analyzer.polling_interval_seconds);

    // 7.5. Start new modules
    g_threat_intel->Start();
    g_dns_proxy->Start();
    if (g_deception->Deploy()) {
        g_deception->Start();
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
}

static void AgentStart() {
    WindowsService::LogInfo("PulseAgent starting main thread...");
    g_running = true;
    g_main_thread = std::make_unique<std::thread>(AgentStartActual);
}

static void AgentStop() {
    WindowsService::LogInfo("PulseAgent stopping...");
    g_running = false;

    // Join threads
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

    // Stop collectors
    if (g_proc) g_proc->Stop();
    if (g_file) g_file->Stop();
    if (g_net)  g_net->Stop();
    if (g_dns)  g_dns->Stop();
    if (g_tcp)  g_tcp->Stop();
    if (g_udp)  g_udp->Stop();

    // Stop new modules
    if (g_threat_intel) g_threat_intel->Stop();
    if (g_dns_proxy)    g_dns_proxy->Stop();
    if (g_deception)    g_deception->Stop();
    if (g_posture)      g_posture->Stop();

    if (g_batcher) {
        g_batcher->Stop();
        delete g_batcher;
        g_batcher = nullptr;
    }
    
    if (g_mqtt && g_mqtt->IsConnected()) {
        // Publish OFFLINE status gracefully
        std::string status_topic = "pulse/agents/" + g_config.agent_id + "/status";
        json status;
        status["online"] = false;
        status["agent_id"] = g_config.agent_id;
        std::string s = status.dump();
        std::vector<uint8_t> payload(s.begin(), s.end());
        g_mqtt->Publish(status_topic, payload, 1);
        
        g_mqtt->Disconnect();
    }

    WindowsService::LogInfo("PulseAgent stopped");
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
    HANDLE hExitEvent = CreateEventA(nullptr, TRUE, TRUE, "Global\\VetraGuardPulseAgentExitEvent");
    if (hExitEvent) {
        SetEvent(hExitEvent);
    }

    WindowsService service("PulseAgent", "Pulse Security Agent");
    BOOL runSuccess = service.Run(AgentStart, AgentStop);

    if (hExitEvent) {
        CloseHandle(hExitEvent);
    }

    if (!runSuccess) {
        std::cerr << "Failed to start as service. Try --console for debug mode.\n";
        return 1;
    }
    return 0;
}
