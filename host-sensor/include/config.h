#pragma once

#include <cstdint>
#include <string>
#include <vector>


namespace vetraguard {

// MQTT Configuration
struct MqttConfig {
  std::string broker_host;
  int broker_port;
  std::string client_id;
  std::string topic;
  int qos;
  std::string username;
  std::string password;
  int keep_alive_seconds;
  int reconnect_interval_seconds;
};

// Batching Configuration
struct BatchingConfig {
  int interval_seconds;
  int max_events_per_batch;
};

// Compression Configuration
struct CompressionConfig {
  bool enabled;
  int level; // 0-9, where 6 is default
};

// Process Monitoring Configuration
struct ProcessMonitoringConfig {
  bool enabled;
};

// File Monitoring Configuration
struct FileMonitoringConfig {
  bool enabled;
  std::vector<std::string> monitored_directories;
  std::vector<std::string> exclude_patterns;
};

// Network Monitoring Configuration
struct NetworkMonitoringConfig {
  bool enabled;
  int polling_interval_seconds;
};

// Collectors Configuration
struct CollectorsConfig {
  ProcessMonitoringConfig process_monitoring;
  FileMonitoringConfig file_monitoring;
  NetworkMonitoringConfig network_monitoring;
};

// Logging Configuration
struct LoggingConfig {
  std::string level;
  bool log_to_file;
  std::string log_file_path;
};

// Main Sensor Configuration
struct SensorConfig {
  std::string sensor_id;
  std::string serial_number; // Unique sensor serial number
  std::string client_slug;   // Client identifier
  std::string api_key;       // API key for auto-registration
  std::string backend_url;   // Backend URL for registration
  MqttConfig mqtt;
  BatchingConfig batching;
  CompressionConfig compression;
  CollectorsConfig collectors;
  LoggingConfig logging;
};

// Configuration Manager
class ConfigManager {
public:
  // Load configuration from JSON file
  static bool LoadConfig(const std::string &config_file_path,
                         SensorConfig &config);

  // Validate configuration
  static bool ValidateConfig(const SensorConfig &config);

  // Get default configuration
  static SensorConfig GetDefaultConfig();

private:
  static void SetDefaults(SensorConfig &config);
};

} // namespace vetraguard
