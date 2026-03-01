#include "analyzers/dns_analyzer.h"
#include "analyzers/http_analyzer.h"
#include "analyzers/tcp_analyzer.h"
#include "analyzers/udp_analyzer.h"
#include "auto_registration.h"
#include "batcher.h"
#include "compressor.h"
#include "config.h"
#include "mqtt_client.h"
#include "packet_capture.h"
#include "packet_decoder.h"
#include "service.h"
#include "telemetry.h"

#include <Windows.h>
#include <atomic>
#include <csignal>
#include <iostream>
#include <memory>
#include <thread>

using namespace vetraguard;

// Global components
std::unique_ptr<PacketCapture> packet_capture;
std::unique_ptr<TcpAnalyzer> tcp_analyzer;
std::unique_ptr<UdpAnalyzer> udp_analyzer;
std::unique_ptr<HttpAnalyzer> http_analyzer;
std::unique_ptr<DnsAnalyzer> dns_analyzer;
std::unique_ptr<Batcher> batcher;
std::unique_ptr<Compressor> compressor;
std::unique_ptr<MqttClient> mqtt_client;

std::atomic<bool> running(false);
std::unique_ptr<std::thread> telemetry_thread;

SensorConfig config;

// Packet processing callback
void ProcessPacket(const PacketInfo &packet_info) {
  // Decode packet
  auto decoded = PacketDecoder::Decode(
      packet_info.data.data(), static_cast<uint32_t>(packet_info.data.size()),
      packet_info.timestamp_ms);

  if (!decoded.valid)
    return;

  // Analyze with protocol analyzers
  if (decoded.has_tcp && config.analyzers.tcp.enabled) {
    std::vector<TcpConnectionEvent> tcp_events;
    tcp_analyzer->AnalyzePacket(decoded, tcp_events);
    for (const auto &event : tcp_events) {
      batcher->AddTcpEvent(event);
    }
  }

  if (decoded.has_udp && config.analyzers.udp.enabled) {
    std::vector<UdpPacketEvent> udp_events;
    udp_analyzer->AnalyzePacket(decoded, udp_events);
    for (const auto &event : udp_events) {
      batcher->AddUdpEvent(event);
    }

    if (config.analyzers.http.enabled) {
      std::vector<HttpRequestEvent> http_events;
      http_analyzer->AnalyzePacket(decoded, http_events);
      for (const auto &event : http_events) {
        batcher->AddHttpEvent(event);
      }
    }

    if (config.analyzers.dns.enabled) {
      std::vector<DnsQueryEvent> dns_events;
      dns_analyzer->AnalyzePacket(decoded, dns_events);
      for (const auto &event : dns_events) {
        batcher->AddDnsEvent(event);
      }
    }
  }
}

// Telemetry publishing thread
void PublishTelemetry() {
  std::cout << "Telemetry publishing thread started" << std::endl;

  while (running) {
    TelemetryBatch batch;

    if (batcher->GetNextBatch(batch, 5000)) {
      std::cout << "Got batch with " << batch.GetTotalEventCount() << " events"
                << std::endl;

      auto serialized = batch.Serialize();
      batch.uncompressed_size = static_cast<uint32_t>(serialized.size());

      std::cout << "Serialized batch: " << serialized.size() << " bytes"
                << std::endl;

      std::vector<uint8_t> payload;
      if (config.compression.enabled) {
        if (compressor->Compress(serialized, payload)) {
          batch.is_compressed = true;
          batch.compressed_size = static_cast<uint32_t>(payload.size());
          std::cout << "Compressed: " << serialized.size() << " -> "
                    << payload.size() << " bytes (ratio: "
                    << compressor->GetLastCompressionRatio() << ")"
                    << std::endl;
        } else {
          std::cerr << "Compression failed, sending uncompressed" << std::endl;
          payload = serialized;
        }
      } else {
        payload = serialized;
      }

      if (mqtt_client->IsConnected()) {
        if (mqtt_client->Publish(config.mqtt.topic, payload, config.mqtt.qos)) {
          std::cout << "Published batch successfully" << std::endl;
        } else {
          std::cerr << "Failed to publish batch" << std::endl;
        }
      } else {
        std::cerr << "MQTT client not connected, skipping publish" << std::endl;
      }
    }
  }

  std::cout << "Telemetry publishing thread stopped" << std::endl;
}

// Service start function
void ServiceStart() {
  std::cout << "VetraGuard Network Sensor Starting..." << std::endl;

  // Load configuration
  if (!ConfigManager::LoadConfig("sensor_config.json", config)) {
    std::cerr << "Failed to load configuration, using defaults" << std::endl;
    config = ConfigManager::GetDefaultConfig();
  }

  std::cout << "Configuration loaded. Sensor ID: " << config.sensor_id
            << std::endl;

  // Attempt auto-registration if configured
  if (!config.serial_number.empty() && !config.backend_url.empty() &&
      !config.api_key.empty()) {
    std::cout << "Attempting auto-registration..." << std::endl;
    auto regResult = AutoRegistration::Register(config);
    if (regResult.success) {
      // Update sensor_id with registered ID if provided
      if (!regResult.sensorId.empty()) {
        config.sensor_id = regResult.sensorId;
        std::cout << "Auto-registration successful! Updated sensor ID: "
                  << config.sensor_id << std::endl;
      }
    } else {
      std::cerr << "Auto-registration failed: " << regResult.error << std::endl;
      std::cout << "Continuing with existing sensor ID..." << std::endl;
    }
  } else {
    std::cout << "Auto-registration not configured, using existing sensor ID"
              << std::endl;
  }

  // Initialize components
  batcher = std::make_unique<Batcher>(config.sensor_id,
                                      config.batching.interval_seconds,
                                      config.batching.max_events_per_batch);

  compressor = std::make_unique<Compressor>(config.compression.level);
  mqtt_client = std::make_unique<MqttClient>(config.mqtt);

  // Initialize analyzers
  tcp_analyzer =
      std::make_unique<TcpAnalyzer>(config.analyzers.tcp.track_connections,
                                    config.analyzers.tcp.detect_port_scans,
                                    config.analyzers.tcp.detect_syn_floods);

  udp_analyzer =
      std::make_unique<UdpAnalyzer>(config.analyzers.udp.detect_amplification);

  http_analyzer =
      std::make_unique<HttpAnalyzer>(config.analyzers.http.parse_headers,
                                     config.analyzers.http.detect_anomalies);

  dns_analyzer = std::make_unique<DnsAnalyzer>(
      config.analyzers.dns.detect_tunneling, config.analyzers.dns.detect_dga);

  // Initialize packet capture
  packet_capture = std::make_unique<PacketCapture>();

  // Connect to MQTT broker
  std::cout << "Connecting to MQTT broker: " << config.mqtt.broker_host << ":"
            << config.mqtt.broker_port << std::endl;

  if (!mqtt_client->Connect()) {
    std::cerr << "Failed to connect to MQTT broker" << std::endl;
  } else {
    std::cout << "Connected to MQTT broker" << std::endl;
  }

  // Start batcher
  batcher->Start();

  // Start telemetry publishing thread
  running = true;
  telemetry_thread = std::make_unique<std::thread>(PublishTelemetry);

  // Start packet capture
  std::cout << "Starting packet capture on interface: "
            << config.capture.interface_name << std::endl;

  if (!packet_capture->Initialize(
          config.capture.interface_name, config.capture.promiscuous_mode,
          config.capture.buffer_size_mb, config.capture.snapshot_length)) {
    std::cerr << "Failed to initialize packet capture" << std::endl;
  }

  if (!config.capture.bpf_filter.empty()) {
    packet_capture->SetFilter(config.capture.bpf_filter);
  }

  if (!packet_capture->Start(ProcessPacket)) {
    std::cerr << "Failed to start packet capture" << std::endl;
  }

  std::cout << "VetraGuard Network Sensor Running" << std::endl;
}

// Service stop function
void ServiceStop() {
  std::cout << "VetraGuard Network Sensor Stopping..." << std::endl;

  running = false;

  // Stop packet capture
  if (packet_capture) {
    packet_capture->Stop();
  }

  // Wait for telemetry thread
  if (telemetry_thread && telemetry_thread->joinable()) {
    telemetry_thread->join();
  }

  // Stop batcher
  if (batcher) {
    batcher->Stop();
  }

  // Disconnect MQTT
  if (mqtt_client) {
    mqtt_client->Disconnect();
  }

  std::cout << "VetraGuard Network Sensor Stopped" << std::endl;
}

// Signal handler for console mode
void SignalHandler(int signal) {
  if (signal == SIGINT || signal == SIGTERM) {
    std::cout << "\nReceived shutdown signal..." << std::endl;
    ServiceStop();
    exit(0);
  }
}

// Console mode
void RunConsole() {
  std::signal(SIGINT, SignalHandler);
  std::signal(SIGTERM, SignalHandler);

  ServiceStart();

  std::cout << "Press Ctrl+C to stop..." << std::endl;

  // Keep running
  while (running) {
    std::this_thread::sleep_for(std::chrono::seconds(1));
  }

  ServiceStop();
}

// Main entry point
int main(int argc, char *argv[]) {
  std::cout << "VetraGuard Network Sensor v1.0.0" << std::endl;
  std::cout << "=================================" << std::endl;

  // Parse command line arguments
  if (argc > 1) {
    std::string arg = argv[1];

    if (arg == "--install") {
      char exe_path[MAX_PATH];
      GetModuleFileNameA(nullptr, exe_path, MAX_PATH);

      return WindowsService::Install("VetraGuardNetworkSensor",
                                     "VetraGuard Network Sensor", exe_path)
                 ? 0
                 : 1;
    } else if (arg == "--uninstall") {
      return WindowsService::Uninstall("VetraGuardNetworkSensor") ? 0 : 1;
    } else if (arg == "--console") {
      RunConsole();
      return 0;
    } else {
      std::cout << "Usage:" << std::endl;
      std::cout << "  NetworkSensor.exe --install    Install as Windows service"
                << std::endl;
      std::cout << "  NetworkSensor.exe --uninstall  Uninstall Windows service"
                << std::endl;
      std::cout << "  NetworkSensor.exe --console    Run in console mode"
                << std::endl;
      std::cout << "  NetworkSensor.exe              Run as Windows service"
                << std::endl;
      return 1;
    }
  }

  // Run as Windows service (default)
  WindowsService service("VetraGuardNetworkSensor",
                         "VetraGuard Network Sensor");

  if (!service.Run(ServiceStart, ServiceStop)) {
    std::cerr << "Failed to start service" << std::endl;
    return 1;
  }

  return 0;
}
