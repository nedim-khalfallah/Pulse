#include "batcher.h"
#include "collectors/file_collector.h"
#include "collectors/network_collector.h"
#include "collectors/process_collector.h"
#include "compressor.h"
#include "config.h"
#include "mqtt_client.h"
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
std::unique_ptr<ProcessCollector> process_collector;
std::unique_ptr<FileCollector> file_collector;
std::unique_ptr<NetworkCollector> network_collector;
std::unique_ptr<Batcher> batcher;
std::unique_ptr<Compressor> compressor;
std::unique_ptr<MqttClient> mqtt_client;

std::atomic<bool> running(false);
std::unique_ptr<std::thread> telemetry_thread;

SensorConfig config;

// Function to publish telemetry
void PublishTelemetry() {
  std::cout << "Telemetry publishing thread started" << std::endl;

  while (running) {
    TelemetryBatch batch;

    // Wait for next batch (with timeout)
    if (batcher->GetNextBatch(batch, 5000)) {
      std::cout << "Got batch with " << batch.GetTotalEventCount() << " events"
                << std::endl;

      // Serialize
      auto serialized = batch.Serialize();
      batch.uncompressed_size = static_cast<uint32_t>(serialized.size());

      std::cout << "Serialized batch: " << serialized.size() << " bytes"
                << std::endl;

      // Compress if enabled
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

      // Publish via MQTT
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

// Function to collect events from collectors
void CollectEvents() {
  std::cout << "Event collection thread started" << std::endl;

  while (running) {
    // Collect process events
    if (config.collectors.process_monitoring.enabled &&
        process_collector->IsRunning()) {
      auto events = process_collector->GetEvents();
      for (const auto &event : events) {
        batcher->AddProcessEvent(event);
      }
    }

    // Collect file events
    if (config.collectors.file_monitoring.enabled &&
        file_collector->IsRunning()) {
      auto events = file_collector->GetEvents();
      for (const auto &event : events) {
        batcher->AddFileEvent(event);
      }
    }

    // Collect network events
    if (config.collectors.network_monitoring.enabled &&
        network_collector->IsRunning()) {
      auto events = network_collector->GetEvents();
      for (const auto &event : events) {
        batcher->AddNetworkEvent(event);
      }
    }

    // Sleep briefly
    std::this_thread::sleep_for(std::chrono::seconds(1));
  }

  std::cout << "Event collection thread stopped" << std::endl;
}

// Start function for service
void ServiceStart() {
  std::cout << "VetraGuard Host Sensor Starting..." << std::endl;

  // Load configuration
  if (!ConfigManager::LoadConfig("sensor_config.json", config)) {
    std::cerr << "Failed to load configuration, using defaults" << std::endl;
    config = ConfigManager::GetDefaultConfig();
  }

  std::cout << "Configuration loaded. Sensor ID: " << config.sensor_id
            << std::endl;

  // Initialize components
  batcher = std::make_unique<Batcher>(config.sensor_id,
                                      config.batching.interval_seconds,
                                      config.batching.max_events_per_batch);

  compressor = std::make_unique<Compressor>(config.compression.level);

  mqtt_client = std::make_unique<MqttClient>(config.mqtt);

  // Initialize collectors
  process_collector = std::make_unique<ProcessCollector>();
  file_collector = std::make_unique<FileCollector>();
  network_collector = std::make_unique<NetworkCollector>();

  // Connect to MQTT broker
  std::cout << "Connecting to MQTT broker: " << config.mqtt.broker_host << ":"
            << config.mqtt.broker_port << std::endl;

  if (!mqtt_client->Connect()) {
    std::cerr << "Failed to connect to MQTT broker" << std::endl;
  } else {
    std::cout << "Connected to MQTT broker" << std::endl;
  }

  // Start collectors
  if (config.collectors.process_monitoring.enabled) {
    std::cout << "Starting process collector..." << std::endl;
    process_collector->Start();
  }

  if (config.collectors.file_monitoring.enabled) {
    std::cout << "Starting file collector..." << std::endl;
    file_collector->Start(
        config.collectors.file_monitoring.monitored_directories,
        config.collectors.file_monitoring.exclude_patterns);
  }

  if (config.collectors.network_monitoring.enabled) {
    std::cout << "Starting network collector..." << std::endl;
    network_collector->Start(
        config.collectors.network_monitoring.polling_interval_seconds);
  }

  // Start batcher
  batcher->Start();

  // Start telemetry publishing thread
  running = true;
  telemetry_thread = std::make_unique<std::thread>(PublishTelemetry);

  // Start event collection in main thread (or separate thread)
  std::thread collection_thread(CollectEvents);

  std::cout << "VetraGuard Host Sensor Running" << std::endl;

  // Wait for stop signal (in service mode, this will be called from
  // ServiceCtrlHandler) In console mode, wait for Ctrl+C
  collection_thread.join();
}

// Stop function for service
void ServiceStop() {
  std::cout << "VetraGuard Host Sensor Stopping..." << std::endl;

  running = false;

  // Wait for telemetry thread
  if (telemetry_thread && telemetry_thread->joinable()) {
    telemetry_thread->join();
  }

  // Stop collectors
  if (process_collector) {
    process_collector->Stop();
  }
  if (file_collector) {
    file_collector->Stop();
  }
  if (network_collector) {
    network_collector->Stop();
  }

  // Stop batcher
  if (batcher) {
    batcher->Stop();
  }

  // Disconnect MQTT
  if (mqtt_client) {
    mqtt_client->Disconnect();
  }

  std::cout << "VetraGuard Host Sensor Stopped" << std::endl;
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
  std::cout << "VetraGuard Host Sensor v1.0.0" << std::endl;
  std::cout << "==============================" << std::endl;

  // Parse command line arguments
  if (argc > 1) {
    std::string arg = argv[1];

    if (arg == "--install") {
      char exe_path[MAX_PATH];
      GetModuleFileNameA(nullptr, exe_path, MAX_PATH);

      return WindowsService::Install("VetraGuardHostSensor",
                                     "VetraGuard Host Sensor", exe_path)
                 ? 0
                 : 1;
    } else if (arg == "--uninstall") {
      return WindowsService::Uninstall("VetraGuardHostSensor") ? 0 : 1;
    } else if (arg == "--console") {
      RunConsole();
      return 0;
    } else {
      std::cout << "Usage:" << std::endl;
      std::cout << "  VetraGuardHostSensor.exe --install    Install as Windows "
                   "service"
                << std::endl;
      std::cout
          << "  VetraGuardHostSensor.exe --uninstall  Uninstall Windows service"
          << std::endl;
      std::cout << "  VetraGuardHostSensor.exe --console    Run in console mode"
                << std::endl;
      std::cout
          << "  VetraGuardHostSensor.exe              Run as Windows service"
          << std::endl;
      return 1;
    }
  }

  // Run as Windows service (default)
  WindowsService service("VetraGuardHostSensor", "VetraGuard Host Sensor");

  if (!service.Run(ServiceStart, ServiceStop)) {
    std::cerr << "Failed to start service" << std::endl;
    return 1;
  }

  return 0;
}
