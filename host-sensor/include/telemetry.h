#pragma once

#include <chrono>
#include <cstdint>
#include <string>
#include <vector>


namespace vetraguard {

// Timestamp type
using Timestamp = std::chrono::system_clock::time_point;

// Event types
enum class EventType : uint8_t {
  PROCESS_CREATE = 1,
  PROCESS_TERMINATE = 2,
  FILE_CREATE = 3,
  FILE_MODIFY = 4,
  FILE_DELETE = 5,
  NETWORK_CONNECT = 6,
  NETWORK_DISCONNECT = 7
};

// Process Event
struct ProcessEvent {
  EventType type;
  Timestamp timestamp;
  uint32_t process_id;
  uint32_t parent_process_id;
  std::string executable_path;
  std::string command_line;
  std::string username;
  uint32_t session_id;
};

// File Event
struct FileEvent {
  EventType type;
  Timestamp timestamp;
  std::string file_path;
  uint32_t process_id;
  std::string process_name;
};

// Network Event
struct NetworkEvent {
  EventType type;
  Timestamp timestamp;
  uint32_t process_id;
  std::string process_name;
  std::string local_address;
  uint16_t local_port;
  std::string remote_address;
  uint16_t remote_port;
  std::string protocol; // "TCP" or "UDP"
  std::string state;    // "ESTABLISHED", "LISTENING", etc.
};

// Telemetry Batch
struct TelemetryBatch {
  std::string sensor_id;
  Timestamp batch_timestamp;
  uint32_t sequence_number;

  std::vector<ProcessEvent> process_events;
  std::vector<FileEvent> file_events;
  std::vector<NetworkEvent> network_events;

  // Metadata
  bool is_compressed;
  uint32_t uncompressed_size;
  uint32_t compressed_size;

  // Serialization
  std::vector<uint8_t> Serialize() const;
  static TelemetryBatch Deserialize(const std::vector<uint8_t> &data);

  // Helper methods
  size_t GetTotalEventCount() const;
  void Clear();
};

// Utility functions for timestamp conversion
namespace TimeUtils {
std::string TimestampToString(const Timestamp &ts);
Timestamp StringToTimestamp(const std::string &str);
uint64_t TimestampToUnixMs(const Timestamp &ts);
Timestamp UnixMsToTimestamp(uint64_t ms);
} // namespace TimeUtils

} // namespace vetraguard
