#include "telemetry.h"
#include <cstring>
#include <iomanip>
#include <sstream>


namespace vetraguard {

// Helper: Serialize string
static void SerializeString(std::vector<uint8_t> &buffer,
                            const std::string &str) {
  uint32_t size = static_cast<uint32_t>(str.size());
  buffer.insert(buffer.end(), reinterpret_cast<uint8_t *>(&size),
                reinterpret_cast<uint8_t *>(&size) + sizeof(size));
  buffer.insert(buffer.end(), str.begin(), str.end());
}

// Helper: Serialize uint32_t
static void SerializeUInt32(std::vector<uint8_t> &buffer, uint32_t value) {
  buffer.insert(buffer.end(), reinterpret_cast<uint8_t *>(&value),
                reinterpret_cast<uint8_t *>(&value) + sizeof(value));
}

// Helper: Serialize uint16_t
static void SerializeUInt16(std::vector<uint8_t> &buffer, uint16_t value) {
  buffer.insert(buffer.end(), reinterpret_cast<uint8_t *>(&value),
                reinterpret_cast<uint8_t *>(&value) + sizeof(value));
}

// Helper: Serialize uint8_t
static void SerializeUInt8(std::vector<uint8_t> &buffer, uint8_t value) {
  buffer.push_back(value);
}

// Helper: Serialize timestamp
static void SerializeTimestamp(std::vector<uint8_t> &buffer,
                               const Timestamp &ts) {
  uint64_t ms = TimeUtils::TimestampToUnixMs(ts);
  buffer.insert(buffer.end(), reinterpret_cast<uint8_t *>(&ms),
                reinterpret_cast<uint8_t *>(&ms) + sizeof(ms));
}

// TelemetryBatch implementation

std::vector<uint8_t> TelemetryBatch::Serialize() const {
  std::vector<uint8_t> buffer;

  // Serialize header
  SerializeString(buffer, sensor_id);
  SerializeTimestamp(buffer, batch_timestamp);
  SerializeUInt32(buffer, sequence_number);

  // Serialize process events
  SerializeUInt32(buffer, static_cast<uint32_t>(process_events.size()));
  for (const auto &event : process_events) {
    SerializeUInt8(buffer, static_cast<uint8_t>(event.type));
    SerializeTimestamp(buffer, event.timestamp);
    SerializeUInt32(buffer, event.process_id);
    SerializeUInt32(buffer, event.parent_process_id);
    SerializeString(buffer, event.executable_path);
    SerializeString(buffer, event.command_line);
    SerializeString(buffer, event.username);
    SerializeUInt32(buffer, event.session_id);
  }

  // Serialize file events
  SerializeUInt32(buffer, static_cast<uint32_t>(file_events.size()));
  for (const auto &event : file_events) {
    SerializeUInt8(buffer, static_cast<uint8_t>(event.type));
    SerializeTimestamp(buffer, event.timestamp);
    SerializeString(buffer, event.file_path);
    SerializeUInt32(buffer, event.process_id);
    SerializeString(buffer, event.process_name);
  }

  // Serialize network events
  SerializeUInt32(buffer, static_cast<uint32_t>(network_events.size()));
  for (const auto &event : network_events) {
    SerializeUInt8(buffer, static_cast<uint8_t>(event.type));
    SerializeTimestamp(buffer, event.timestamp);
    SerializeUInt32(buffer, event.process_id);
    SerializeString(buffer, event.process_name);
    SerializeString(buffer, event.local_address);
    SerializeUInt16(buffer, event.local_port);
    SerializeString(buffer, event.remote_address);
    SerializeUInt16(buffer, event.remote_port);
    SerializeString(buffer, event.protocol);
    SerializeString(buffer, event.state);
  }

  return buffer;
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
