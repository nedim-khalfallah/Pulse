#pragma once

#include <nlohmann/json.hpp>
#include <string>
#include <vector>

namespace vetraguard {

struct MqttConfig {
  std::string broker_host = "localhost";
  int broker_port = 1883;
  std::string client_id = "vetraguard_network_sensor";
  std::string topic = "vetraguard/telemetry/network";
  int qos = 1;
  std::string username;
  std::string password;
  int keep_alive_seconds = 60;
  int reconnect_interval_seconds = 5;
};

struct BatchingConfig {
  int interval_seconds = 30;
  int max_events_per_batch = 1000;
};

struct CompressionConfig {
  bool enabled = true;
  int level = 6;
};

struct CaptureConfig {
  std::string interface_name =
      "auto"; // Named interface_name to avoid Windows 'interface' macro
  bool promiscuous_mode = true;
  int buffer_size_mb = 10;
  int snapshot_length = 65535;
  std::string bpf_filter;
};

struct TcpAnalyzerConfig {
  bool enabled = true;
  bool track_connections = true;
  bool detect_port_scans = true;
  bool detect_syn_floods = true;
};

struct UdpAnalyzerConfig {
  bool enabled = true;
  bool detect_amplification = true;
};

struct HttpAnalyzerConfig {
  bool enabled = true;
  bool parse_headers = true;
  bool detect_anomalies = true;
};

struct DnsAnalyzerConfig {
  bool enabled = true;
  bool detect_tunneling = true;
  bool detect_dga = true;
};

struct AnalyzersConfig {
  TcpAnalyzerConfig tcp;
  UdpAnalyzerConfig udp;
  HttpAnalyzerConfig http;
  DnsAnalyzerConfig dns;
};

struct LoggingConfig {
  std::string level = "INFO";
  bool log_to_file = true;
  std::string log_file_path = "C:\\ProgramData\\VetraGuard\\network_sensor.log";
};

struct SensorConfig {
  std::string sensor_id;
  std::string serial_number; // Unique sensor serial number
  std::string client_slug;   // Client identifier
  std::string api_key;       // API key for auto-registration
  std::string backend_url;   // Backend URL for registration
  MqttConfig mqtt;
  BatchingConfig batching;
  CompressionConfig compression;
  CaptureConfig capture;
  AnalyzersConfig analyzers;
  LoggingConfig logging;
};

class ConfigManager {
public:
  static bool LoadConfig(const std::string &filepath, SensorConfig &config);
  static SensorConfig GetDefaultConfig();
  static bool SaveConfig(const std::string &filepath,
                         const SensorConfig &config);

private:
  static void from_json(const nlohmann::json &j, SensorConfig &config);
  static void to_json(nlohmann::json &j, const SensorConfig &config);
};

} // namespace vetraguard
