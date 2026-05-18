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
static std::unique_ptr<pulse::PulseMqttClient> g_mqtt;
static PulseBatcher*                           g_batcher = nullptr;
static std::unique_ptr<pulse::Compressor>      g_compressor;
static std::unique_ptr<pulse::UpdateChecker>   g_updater;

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
            g_mqtt->Publish("vetraguard/telemetry/host", payload, g_config.mqtt.qos);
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
            g_mqtt->Publish("vetraguard/telemetry/network", payload, g_config.mqtt.qos);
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
            std::string topic = "vetraguard/agents/" + g_config.agent_id + "/heartbeat";
            json hb;
            hb["agent_id"]  = g_config.agent_id;
            hb["version"]   = PULSE_AGENT_VERSION;
            hb["timestamp"] = TimeUtils::NowIso8601();
            hb["os"]        = AutoRegistration::GetOSVersion();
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
        }
    } catch (...) {
        WindowsService::LogError("[main] Failed to parse command: " + payload);
    }
}

// ── Service start / stop ──────────────────────────────────────────────────────

static void AgentStartActual() {
    WindowsService::LogInfo("PulseAgent starting...");

    // 1. Load config
    if (!AutoRegistration::LoadWizardConfig(g_config)) {
        WindowsService::LogError("agent_config.json not found or invalid. "
                                 "Run PulseSetup.exe first.");
        return;
    }

    std::string agent_id = g_config.agent_id;
    WindowsService::LogInfo("Agent ID: " + agent_id);

    // 2. Init core components
    g_batcher    = new PulseBatcher(
                       "pulse-agent-" + agent_id,
                       g_config.batching.interval_seconds,
                       g_config.batching.max_events_per_batch);
    g_compressor = std::make_unique<Compressor>(g_config.compression.level);
    g_mqtt       = std::make_unique<PulseMqttClient>(g_config.mqtt, agent_id);
    g_updater    = std::make_unique<UpdateChecker>(
                       agent_id, PULSE_AGENT_VERSION,
                       "https://api.mediterasec.com");

    // 3. MQTT callbacks
    g_mqtt->SetConnectionLostCallback([](const std::string& cause) {
        WindowsService::LogWarning("MQTT connection lost: " + cause);
    });
    g_mqtt->SetConnectionSuccessCallback([agent_id]() {
        WindowsService::LogInfo("MQTT connected");
        
        // Publish ONLINE status immediately on every successful connection/reconnection
        std::string status_topic = "vetraguard/agents/" + agent_id + "/status";
        json status;
        status["online"] = true;
        status["agent_id"] = agent_id;
        std::string s = status.dump();
        std::vector<uint8_t> payload(s.begin(), s.end());
        g_mqtt->Publish(status_topic, payload, 1);
    });

    // 4. Subscribe to command topic before connecting
    std::string cmd_topic = "vetraguard/agents/" + agent_id + "/commands";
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

    // 8. Start batcher and threads
    g_batcher->Start();
    g_running = true;

    g_collect_thread      = std::make_unique<std::thread>(CollectEvents);
    g_host_publish_thread = std::make_unique<std::thread>(PublishHostBatches);
    g_net_publish_thread  = std::make_unique<std::thread>(PublishNetworkBatches);
    g_heartbeat_thread    = std::make_unique<std::thread>(HeartbeatLoop);
    g_update_check_thread = std::make_unique<std::thread>(UpdateCheckLoop);

    WindowsService::LogInfo("PulseAgent running");
}

static void AgentStart() {
    WindowsService::LogInfo("PulseAgent starting main thread...");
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

    // Stop collectors
    if (g_proc) g_proc->Stop();
    if (g_file) g_file->Stop();
    if (g_net)  g_net->Stop();
    if (g_dns)  g_dns->Stop();
    if (g_tcp)  g_tcp->Stop();
    if (g_udp)  g_udp->Stop();

    if (g_batcher) {
        g_batcher->Stop();
        delete g_batcher;
        g_batcher = nullptr;
    }
    
    if (g_mqtt && g_mqtt->IsConnected()) {
        // Publish OFFLINE status gracefully
        std::string status_topic = "vetraguard/agents/" + g_config.agent_id + "/status";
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
                UpdateChecker uc(g_config.agent_id, PULSE_AGENT_VERSION,
                                 "https://api.mediterasec.com");
                uc.CheckAndApply();
            }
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
    WindowsService service("PulseAgent", "Pulse Security Agent");
    if (!service.Run(AgentStart, AgentStop)) {
        std::cerr << "Failed to start as service. Try --console for debug mode.\n";
        return 1;
    }
    return 0;
}
