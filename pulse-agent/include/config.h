#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace pulse {

// ── MQTT ─────────────────────────────────────────────────────────────────────
struct MqttConfig {
    std::string broker_host;
    int         broker_port   = 443;       // Always 443 — firewall-friendly TLS
    std::string client_id;
    std::string username;
    std::string password;
    bool        tls           = true;
    int         qos           = 1;
    int         keep_alive_seconds          = 60;
    int         reconnect_interval_seconds  = 5;
};

// ── Batching ─────────────────────────────────────────────────────────────────
struct BatchingConfig {
    int interval_seconds       = 30;
    int max_events_per_batch   = 1000;
};

// ── Compression ──────────────────────────────────────────────────────────────
struct CompressionConfig {
    bool enabled = true;
    int  level   = 6;   // zlib 0-9
};

// ── Host collector toggles ────────────────────────────────────────────────────
struct ProcessMonitoringConfig {
    bool enabled = true;
};

struct FileMonitoringConfig {
    bool                     enabled = true;
    std::vector<std::string> monitored_directories;
    std::vector<std::string> exclude_patterns;
};

struct HostNetworkMonitoringConfig {
    bool enabled                     = true;
    int  polling_interval_seconds    = 5;
};

struct HostCollectorsConfig {
    ProcessMonitoringConfig     process_monitoring;
    FileMonitoringConfig        file_monitoring;
    HostNetworkMonitoringConfig network_monitoring;
};

// ── Network analyzer toggles ─────────────────────────────────────────────────
struct DnsCollectorConfig {
    bool enabled = true;
};

struct TcpAnalyzerConfig {
    bool enabled             = true;
    int  polling_interval_seconds = 5;
};

struct UdpAnalyzerConfig {
    bool enabled             = true;
    int  polling_interval_seconds = 5;
};

struct NetworkAnalyzersConfig {
    DnsCollectorConfig dns_collector;
    TcpAnalyzerConfig  tcp_analyzer;
    UdpAnalyzerConfig  udp_analyzer;
};

// ── Logging ──────────────────────────────────────────────────────────────────
struct LoggingConfig {
    std::string level        = "INFO";
    bool        log_to_file  = true;
    // Canonical paths per SKILL.md
    std::string log_file_path =
        "C:\\ProgramData\\MediteraSec\\Pulse\\logs\\agent.log";
};

// ── Alert Policy ─────────────────────────────────────────────────────────────
struct AlertPolicyConfig {
    bool suppress_low = false;
    int  throttle_medium_batch_multiplier = 1;
    bool escalate_critical_immediately = true;
};

// ── Feature Flags ─────────────────────────────────────────────────────────────
struct FeatureFlagsConfig {
    bool deception_manager = true;
    bool dns_proxy         = true;
    bool file_monitoring   = true;
    bool threat_intel_sync = true;
};

// ── Root agent config (written by WPF wizard) ────────────────────────────────
// File location: C:\ProgramData\MediteraSec\Pulse\agent_config.json
struct AgentConfig {
    // Identity (from provisioning response)
    std::string agent_id;
    std::string tenant_id;
    std::string api_key;
    std::string api_url;
    std::string dashboard_url; // Wait, dashboard_url is also here in C#

    // MQTT (from provisioning response)
    MqttConfig mqtt;

    // Runtime tuning
    BatchingConfig           batching;
    CompressionConfig        compression;
    HostCollectorsConfig     host_collectors;
    NetworkAnalyzersConfig   network_analyzers;
    LoggingConfig            logging;
    AlertPolicyConfig        alert_policy;
    FeatureFlagsConfig       feature_flags;
};


// ── Config manager ───────────────────────────────────────────────────────────
class ConfigManager {
public:
    static constexpr const char* DEFAULT_CONFIG_PATH =
        "C:\\ProgramData\\MediteraSec\\Pulse\\agent_config.json";

    static bool       LoadConfig(const std::string& path, AgentConfig& out);
    static bool       ValidateConfig(const AgentConfig& config);
    static AgentConfig GetDefaultConfig();
    static bool       IsConfigTampered();


private:
    static void SetDefaults(AgentConfig& config);
};

} // namespace pulse
