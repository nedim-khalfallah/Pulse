#include "config.h"
#include <fstream>
#include <iostream>

namespace vetraguard {

bool ConfigManager::LoadConfig(const std::string &filepath,
                               SensorConfig &config) {
  try {
    std::ifstream file(filepath);
    if (!file.is_open()) {
      std::cerr << "Failed to open config file: " << filepath << std::endl;
      return false;
    }

    nlohmann::json j;
    file >> j;
    from_json(j, config);
    return true;
  } catch (const std::exception &e) {
    std::cerr << "Error loading config: " << e.what() << std::endl;
    return false;
  }
}

SensorConfig ConfigManager::GetDefaultConfig() {
  SensorConfig config;
  config.sensor_id = "network-sensor-default";
  config.mqtt.broker_host = "localhost";
  config.mqtt.broker_port = 1883;
  config.mqtt.client_id = "vetraguard_network_sensor";
  config.mqtt.topic = "vetraguard/telemetry/network";
  config.mqtt.qos = 1;
  config.mqtt.keep_alive_seconds = 60;
  config.mqtt.reconnect_interval_seconds = 5;

  config.batching.interval_seconds = 30;
  config.batching.max_events_per_batch = 1000;

  config.compression.enabled = true;
  config.compression.level = 6;

  config.capture.interface_name = "auto";
  config.capture.promiscuous_mode = true;
  config.capture.buffer_size_mb = 10;
  config.capture.snapshot_length = 65535;

  config.analyzers.tcp.enabled = true;
  config.analyzers.tcp.track_connections = true;
  config.analyzers.tcp.detect_port_scans = true;
  config.analyzers.tcp.detect_syn_floods = true;

  config.analyzers.udp.enabled = true;
  config.analyzers.udp.detect_amplification = true;

  config.analyzers.http.enabled = true;
  config.analyzers.http.parse_headers = true;
  config.analyzers.http.detect_anomalies = true;

  config.analyzers.dns.enabled = true;
  config.analyzers.dns.detect_tunneling = true;
  config.analyzers.dns.detect_dga = true;

  config.logging.level = "INFO";
  config.logging.log_to_file = true;
  config.logging.log_file_path =
      "C:\\ProgramData\\VetraGuard\\network_sensor.log";

  return config;
}

bool ConfigManager::SaveConfig(const std::string &filepath,
                               const SensorConfig &config) {
  try {
    nlohmann::json j;
    to_json(j, config);

    std::ofstream file(filepath);
    if (!file.is_open()) {
      return false;
    }

    file << j.dump(2);
    return true;
  } catch (const std::exception &e) {
    std::cerr << "Error saving config: " << e.what() << std::endl;
    return false;
  }
}

void ConfigManager::from_json(const nlohmann::json &j, SensorConfig &config) {
  config.sensor_id = j.value("sensor_id", "network-sensor-default");

  if (j.contains("mqtt")) {
    auto mqtt = j["mqtt"];
    config.mqtt.broker_host = mqtt.value("broker_host", "localhost");
    config.mqtt.broker_port = mqtt.value("broker_port", 1883);
    config.mqtt.client_id =
        mqtt.value("client_id", "vetraguard_network_sensor");
    config.mqtt.topic = mqtt.value("topic", "vetraguard/telemetry/network");
    config.mqtt.qos = mqtt.value("qos", 1);
    config.mqtt.username = mqtt.value("username", "");
    config.mqtt.password = mqtt.value("password", "");
    config.mqtt.keep_alive_seconds = mqtt.value("keep_alive_seconds", 60);
    config.mqtt.reconnect_interval_seconds =
        mqtt.value("reconnect_interval_seconds", 5);
  }

  if (j.contains("batching")) {
    auto batching = j["batching"];
    config.batching.interval_seconds = batching.value("interval_seconds", 30);
    config.batching.max_events_per_batch =
        batching.value("max_events_per_batch", 1000);
  }

  if (j.contains("compression")) {
    auto compression = j["compression"];
    config.compression.enabled = compression.value("enabled", true);
    config.compression.level = compression.value("level", 6);
  }

  if (j.contains("capture")) {
    auto capture = j["capture"];
    config.capture.interface_name = capture.value("interface", "auto");
    config.capture.promiscuous_mode = capture.value("promiscuous_mode", true);
    config.capture.buffer_size_mb = capture.value("buffer_size_mb", 10);
    config.capture.snapshot_length = capture.value("snapshot_length", 65535);
    config.capture.bpf_filter = capture.value("bpf_filter", "");
  }

  if (j.contains("analyzers")) {
    auto analyzers = j["analyzers"];

    if (analyzers.contains("tcp")) {
      auto tcp = analyzers["tcp"];
      config.analyzers.tcp.enabled = tcp.value("enabled", true);
      config.analyzers.tcp.track_connections =
          tcp.value("track_connections", true);
      config.analyzers.tcp.detect_port_scans =
          tcp.value("detect_port_scans", true);
      config.analyzers.tcp.detect_syn_floods =
          tcp.value("detect_syn_floods", true);
    }

    if (analyzers.contains("udp")) {
      auto udp = analyzers["udp"];
      config.analyzers.udp.enabled = udp.value("enabled", true);
      config.analyzers.udp.detect_amplification =
          udp.value("detect_amplification", true);
    }

    if (analyzers.contains("http")) {
      auto http = analyzers["http"];
      config.analyzers.http.enabled = http.value("enabled", true);
      config.analyzers.http.parse_headers = http.value("parse_headers", true);
      config.analyzers.http.detect_anomalies =
          http.value("detect_anomalies", true);
    }

    if (analyzers.contains("dns")) {
      auto dns = analyzers["dns"];
      config.analyzers.dns.enabled = dns.value("enabled", true);
      config.analyzers.dns.detect_tunneling =
          dns.value("detect_tunneling", true);
      config.analyzers.dns.detect_dga = dns.value("detect_dga", true);
    }
  }

  if (j.contains("logging")) {
    auto logging = j["logging"];
    config.logging.level = logging.value("level", "INFO");
    config.logging.log_to_file = logging.value("log_to_file", true);
    config.logging.log_file_path = logging.value(
        "log_file_path", "C:\\ProgramData\\VetraGuard\\network_sensor.log");
  }
}

void ConfigManager::to_json(nlohmann::json &j, const SensorConfig &config) {
  j = nlohmann::json{
      {"sensor_id", config.sensor_id},
      {"mqtt",
       {{"broker_host", config.mqtt.broker_host},
        {"broker_port", config.mqtt.broker_port},
        {"client_id", config.mqtt.client_id},
        {"topic", config.mqtt.topic},
        {"qos", config.mqtt.qos},
        {"username", config.mqtt.username},
        {"password", config.mqtt.password},
        {"keep_alive_seconds", config.mqtt.keep_alive_seconds},
        {"reconnect_interval_seconds",
         config.mqtt.reconnect_interval_seconds}}},
      {"batching",
       {{"interval_seconds", config.batching.interval_seconds},
        {"max_events_per_batch", config.batching.max_events_per_batch}}},
      {"compression",
       {{"enabled", config.compression.enabled},
        {"level", config.compression.level}}},
      {"capture",
       {{"interface", config.capture.interface_name},
        {"promiscuous_mode", config.capture.promiscuous_mode},
        {"buffer_size_mb", config.capture.buffer_size_mb},
        {"snapshot_length", config.capture.snapshot_length},
        {"bpf_filter", config.capture.bpf_filter}}},
      {"analyzers",
       {{"tcp",
         {{"enabled", config.analyzers.tcp.enabled},
          {"track_connections", config.analyzers.tcp.track_connections},
          {"detect_port_scans", config.analyzers.tcp.detect_port_scans},
          {"detect_syn_floods", config.analyzers.tcp.detect_syn_floods}}},
        {"udp",
         {{"enabled", config.analyzers.udp.enabled},
          {"detect_amplification", config.analyzers.udp.detect_amplification}}},
        {"http",
         {{"enabled", config.analyzers.http.enabled},
          {"parse_headers", config.analyzers.http.parse_headers},
          {"detect_anomalies", config.analyzers.http.detect_anomalies}}},
        {"dns",
         {{"enabled", config.analyzers.dns.enabled},
          {"detect_tunneling", config.analyzers.dns.detect_tunneling},
          {"detect_dga", config.analyzers.dns.detect_dga}}}}},
      {"logging",
       {{"level", config.logging.level},
        {"log_to_file", config.logging.log_to_file},
        {"log_file_path", config.logging.log_file_path}}}};
}

} // namespace vetraguard
