#include "config.h"
#include <fstream>
#include <iostream>
#include <nlohmann/json.hpp>

using json = nlohmann::json;

namespace vetraguard {

bool ConfigManager::LoadConfig(const std::string &config_file_path,
                               SensorConfig &config) {
  try {
    // Read JSON file
    std::ifstream config_file(config_file_path);
    if (!config_file.is_open()) {
      std::cerr << "Failed to open config file: " << config_file_path
                << std::endl;
      return false;
    }

    json j;
    config_file >> j;

    // Parse sensor ID and registration settings
    config.sensor_id = j.value("sensor_id", "unknown-sensor");
    config.serial_number = j.value("serial_number", "");
    config.client_slug = j.value("client_slug", "");
    config.api_key = j.value("api_key", "");
    config.backend_url = j.value("backend_url", "http://localhost:3001");

    // Parse MQTT config
    auto mqtt = j["mqtt"];
    config.mqtt.broker_host = mqtt.value("broker_host", "localhost");
    config.mqtt.broker_port = mqtt.value("broker_port", 1883);
    config.mqtt.client_id = mqtt.value("client_id", "vetraguard_host_sensor");
    config.mqtt.topic = mqtt.value("topic", "vetraguard/telemetry/host");
    config.mqtt.qos = mqtt.value("qos", 1);
    config.mqtt.username = mqtt.value("username", "");
    config.mqtt.password = mqtt.value("password", "");
    config.mqtt.keep_alive_seconds = mqtt.value("keep_alive_seconds", 60);
    config.mqtt.reconnect_interval_seconds =
        mqtt.value("reconnect_interval_seconds", 5);

    // Parse batching config
    auto batching = j["batching"];
    config.batching.interval_seconds = batching.value("interval_seconds", 30);
    config.batching.max_events_per_batch =
        batching.value("max_events_per_batch", 1000);

    // Parse compression config
    auto compression = j["compression"];
    config.compression.enabled = compression.value("enabled", true);
    config.compression.level = compression.value("level", 6);

    // Parse collectors config
    auto collectors = j["collectors"];

    auto proc_mon = collectors["process_monitoring"];
    config.collectors.process_monitoring.enabled =
        proc_mon.value("enabled", true);

    auto file_mon = collectors["file_monitoring"];
    config.collectors.file_monitoring.enabled = file_mon.value("enabled", true);
    if (file_mon.contains("monitored_directories")) {
      config.collectors.file_monitoring.monitored_directories =
          file_mon["monitored_directories"].get<std::vector<std::string>>();
    }
    if (file_mon.contains("exclude_patterns")) {
      config.collectors.file_monitoring.exclude_patterns =
          file_mon["exclude_patterns"].get<std::vector<std::string>>();
    }

    auto net_mon = collectors["network_monitoring"];
    config.collectors.network_monitoring.enabled =
        net_mon.value("enabled", true);
    config.collectors.network_monitoring.polling_interval_seconds =
        net_mon.value("polling_interval_seconds", 5);

    // Parse logging config
    auto logging = j["logging"];
    config.logging.level = logging.value("level", "INFO");
    config.logging.log_to_file = logging.value("log_to_file", true);
    config.logging.log_file_path = logging.value(
        "log_file_path", "C:\\ProgramData\\VetraGuard\\sensor.log");

    return ValidateConfig(config);

  } catch (const std::exception &e) {
    std::cerr << "Error parsing config: " << e.what() << std::endl;
    return false;
  }
}

bool ConfigManager::ValidateConfig(const SensorConfig &config) {
  // Validate MQTT settings
  if (config.mqtt.broker_host.empty()) {
    std::cerr << "Invalid config: MQTT broker host is empty" << std::endl;
    return false;
  }

  if (config.mqtt.broker_port <= 0 || config.mqtt.broker_port > 65535) {
    std::cerr << "Invalid config: MQTT broker port out of range" << std::endl;
    return false;
  }

  // Validate batching settings
  if (config.batching.interval_seconds <= 0) {
    std::cerr << "Invalid config: Batching interval must be positive"
              << std::endl;
    return false;
  }

  if (config.batching.max_events_per_batch <= 0) {
    std::cerr << "Invalid config: Max events per batch must be positive"
              << std::endl;
    return false;
  }

  // Validate compression level
  if (config.compression.level < 0 || config.compression.level > 9) {
    std::cerr << "Invalid config: Compression level must be 0-9" << std::endl;
    return false;
  }

  return true;
}

SensorConfig ConfigManager::GetDefaultConfig() {
  SensorConfig config;
  SetDefaults(config);
  return config;
}

void ConfigManager::SetDefaults(SensorConfig &config) {
  config.sensor_id = "host-sensor-default";
  config.serial_number = "";
  config.client_slug = "";
  config.api_key = "";
  config.backend_url = "http://localhost:3001";

  config.mqtt.broker_host = "localhost";
  config.mqtt.broker_port = 1883;
  config.mqtt.client_id = "vetraguard_host_sensor";
  config.mqtt.topic = "vetraguard/telemetry/host";
  config.mqtt.qos = 1;
  config.mqtt.keep_alive_seconds = 60;
  config.mqtt.reconnect_interval_seconds = 5;

  config.batching.interval_seconds = 30;
  config.batching.max_events_per_batch = 1000;

  config.compression.enabled = true;
  config.compression.level = 6;

  config.collectors.process_monitoring.enabled = true;
  config.collectors.file_monitoring.enabled = true;
  config.collectors.network_monitoring.enabled = true;
  config.collectors.network_monitoring.polling_interval_seconds = 5;

  config.logging.level = "INFO";
  config.logging.log_to_file = true;
  config.logging.log_file_path = "C:\\ProgramData\\VetraGuard\\sensor.log";
}

} // namespace vetraguard
