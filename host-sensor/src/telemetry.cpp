#include "telemetry.h"
#include <cstring>
#include <iomanip>
#include <nlohmann/json.hpp>
#include <sstream>

using json = nlohmann::json;

namespace vetraguard {

static std::string EventTypeToString(EventType type) {
  switch (type) {
  case EventType::PROCESS_CREATE:
    return "process_created";
  case EventType::PROCESS_TERMINATE:
    return "process_terminated";
  case EventType::FILE_CREATE:
    return "file_created";
  case EventType::FILE_MODIFY:
    return "file_modified";
  case EventType::FILE_DELETE:
    return "file_deleted";
  case EventType::NETWORK_CONNECT:
    return "connection_established";
  case EventType::NETWORK_DISCONNECT:
    return "connection_closed";
  default:
    return "unknown";
  }
}

// TelemetryBatch implementation

std::vector<uint8_t> TelemetryBatch::Serialize() const {
  json j;
  j["sensor_id"] = sensor_id;
  j["timestamp_ms"] = TimeUtils::TimestampToUnixMs(batch_timestamp);
  j["batch_id"] = sequence_number;

  // Process events
  json process_events_json = json::array();
  for (const auto &event : process_events) {
    json e;
    e["event_type"] = EventTypeToString(event.type);
    e["timestamp_ms"] = TimeUtils::TimestampToUnixMs(event.timestamp);
    e["process_id"] = event.process_id;
    e["parent_process_id"] = event.parent_process_id;
    e["process_name"] = event.executable_path;
    e["command_line"] = event.command_line;
    e["user"] = event.username;
    e["session_id"] = event.session_id;
    process_events_json.push_back(e);
  }
  j["process_events"] = process_events_json;

  // File events
  json file_events_json = json::array();
  for (const auto &event : file_events) {
    json e;
    e["event_type"] = EventTypeToString(event.type);
    e["timestamp_ms"] = TimeUtils::TimestampToUnixMs(event.timestamp);
    e["file_path"] = event.file_path;
    e["process_id"] = event.process_id;
    e["process_name"] = event.process_name;
    file_events_json.push_back(e);
  }
  j["file_events"] = file_events_json;

  // Network events
  json network_events_json = json::array();
  for (const auto &event : network_events) {
    json e;
    e["event_type"] = EventTypeToString(event.type);
    e["timestamp_ms"] = TimeUtils::TimestampToUnixMs(event.timestamp);
    e["process_id"] = event.process_id;
    e["process_name"] = event.process_name;
    e["source_ip"] = event.local_address;
    e["source_port"] = event.local_port;
    e["destination_ip"] = event.remote_address;
    e["destination_port"] = event.remote_port;
    e["protocol"] = event.protocol;
    e["state"] = event.state;
    network_events_json.push_back(e);
  }
  j["network_events"] = network_events_json;

  std::string dump = j.dump();
  return std::vector<uint8_t>(dump.begin(), dump.end());
}

TelemetryBatch TelemetryBatch::Deserialize(const std::vector<uint8_t> &data) {
  // TODO: Implement deserialization if needed for testing
  // For now, return empty batch
  TelemetryBatch batch;
  return batch;
}

size_t TelemetryBatch::GetTotalEventCount() const {
  return process_events.size() + file_events.size() + network_events.size();
}

void TelemetryBatch::Clear() {
  process_events.clear();
  file_events.clear();
  network_events.clear();
}

// TimeUtils implementation

std::string TimeUtils::TimestampToString(const Timestamp &ts) {
  auto time_t_val = std::chrono::system_clock::to_time_t(ts);
  std::stringstream ss;
  ss << std::put_time(std::localtime(&time_t_val), "%Y-%m-%d %H:%M:%S");
  return ss.str();
}

Timestamp TimeUtils::StringToTimestamp(const std::string &str) {
  // Simple implementation - returns current time
  // TODO: Proper parsing if needed
  return std::chrono::system_clock::now();
}

uint64_t TimeUtils::TimestampToUnixMs(const Timestamp &ts) {
  auto duration = ts.time_since_epoch();
  return std::chrono::duration_cast<std::chrono::milliseconds>(duration)
      .count();
}

Timestamp TimeUtils::UnixMsToTimestamp(uint64_t ms) {
  return Timestamp(std::chrono::milliseconds(ms));
}

} // namespace vetraguard
