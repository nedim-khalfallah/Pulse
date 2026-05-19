#include "config.h"
#include <fstream>
#include <iostream>
#include <nlohmann/json.hpp>

using json = nlohmann::json;

namespace pulse {

bool ConfigManager::LoadConfig(const std::string& path, AgentConfig& out) {
    SetDefaults(out);
    try {
        std::ifstream f(path);
        if (!f.is_open()) {
            std::cerr << "[Config] Cannot open: " << path << "\n";
            return false;
        }

        json j;
        f >> j;

        // Identity
        out.agent_id  = j.value("agent_id",  "");
        out.tenant_id = j.value("tenant_id", "");

        // MQTT (written by WPF wizard from provisioning response)
        if (j.contains("mqtt")) {
            auto& m = j["mqtt"];
            out.mqtt.broker_host               = m.value("mqtt_host", "mqtt.mediterasec.com");
            out.mqtt.broker_port               = m.value("mqtt_port", 443);
            out.mqtt.username                  = m.value("mqtt_username", "");
            out.mqtt.password                  = m.value("mqtt_password", "");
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
            }
            if (hc.contains("network_monitoring")) {
                auto& nm = hc["network_monitoring"];
                out.host_collectors.network_monitoring.enabled =
                    nm.value("enabled", true);
                out.host_collectors.network_monitoring.polling_interval_seconds =
                    nm.value("polling_interval_seconds", 5);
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
            }
        }

        // Logging
        if (j.contains("logging")) {
            auto& l = j["logging"];
            out.logging.level         = l.value("level", "INFO");
            out.logging.log_to_file   = l.value("log_to_file", true);
            out.logging.log_file_path = l.value("log_file_path",
                "C:\\ProgramData\\MediteraSec\\Pulse\\logs\\agent.log");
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
    c.agent_id  = "";
    c.tenant_id = "";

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
        "C:\\Windows\\System32",
        "C:\\Program Files",
        "C:\\Users"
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

    c.logging.level         = "INFO";
    c.logging.log_to_file   = true;
    c.logging.log_file_path = "C:\\ProgramData\\MediteraSec\\Pulse\\logs\\agent.log";
}

} // namespace pulse
