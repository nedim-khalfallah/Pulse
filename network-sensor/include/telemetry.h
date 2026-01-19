#pragma once

#include <cstdint>
#include <nlohmann/json.hpp>
#include <string>
#include <vector>

namespace vetraguard {

// Network event types
enum class NetworkEventType {
  PACKET_CAPTURED,
  CONNECTION_ESTABLISHED,
  CONNECTION_CLOSED,
  PORT_SCAN_DETECTED,
  SYN_FLOOD_DETECTED,
  DNS_QUERY,
  DNS_RESPONSE,
  HTTP_REQUEST,
  HTTP_RESPONSE,
  PROTOCOL_VIOLATION,
  SUSPICIOUS_TRAFFIC
};

// Base network event
struct NetworkEvent {
  uint64_t timestamp_ms;
  NetworkEventType event_type;
  std::string src_ip;
  std::string dst_ip;
  uint16_t src_port;
  uint16_t dst_port;
  std::string protocol;
  uint32_t packet_size;
  std::string details;

  nlohmann::json ToJson() const;
};

// TCP connection event
struct TcpConnectionEvent : public NetworkEvent {
  std::string tcp_flags;
  uint32_t seq_number;
  uint32_t ack_number;
  uint16_t window_size;
  std::string connection_state;

  nlohmann::json ToJson() const;
};

// UDP packet event
struct UdpPacketEvent : public NetworkEvent {
  uint16_t length;
  std::string payload_hash;

  nlohmann::json ToJson() const;
};

// HTTP request event
struct HttpRequestEvent : public NetworkEvent {
  std::string method;
  std::string uri;
  std::string host;
  std::string user_agent;
  std::string referer;
  std::vector<std::pair<std::string, std::string>> headers;

  nlohmann::json ToJson() const;
};

// DNS query event
struct DnsQueryEvent : public NetworkEvent {
  std::string query_name;
  std::string query_type;
  uint16_t transaction_id;
  std::vector<std::string> answers;
  bool is_suspicious;

  nlohmann::json ToJson() const;
};

// Telemetry batch
class TelemetryBatch {
public:
  TelemetryBatch();

  void AddTcpEvent(const TcpConnectionEvent &event);
  void AddUdpEvent(const UdpPacketEvent &event);
  void AddHttpEvent(const HttpRequestEvent &event);
  void AddDnsEvent(const DnsQueryEvent &event);

  size_t GetTotalEventCount() const;
  std::vector<uint8_t> Serialize() const;
  void Clear();

  std::string sensor_id;
  uint64_t batch_id;
  uint64_t timestamp_ms;
  bool is_compressed;
  uint32_t uncompressed_size;
  uint32_t compressed_size;

private:
  std::vector<TcpConnectionEvent> tcp_events;
  std::vector<UdpPacketEvent> udp_events;
  std::vector<HttpRequestEvent> http_events;
  std::vector<DnsQueryEvent> dns_events;
};

} // namespace vetraguard
