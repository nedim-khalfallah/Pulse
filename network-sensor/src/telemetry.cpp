#include "telemetry.h"
#include <chrono>
#include <sstream>

namespace vetraguard {

static std::string EventTypeToString(NetworkEventType type) {
  switch (type) {
  case NetworkEventType::PACKET_CAPTURED:
    return "packet_captured";
  case NetworkEventType::CONNECTION_ESTABLISHED:
    return "connection_established";
  case NetworkEventType::CONNECTION_CLOSED:
    return "connection_closed";
  case NetworkEventType::PORT_SCAN_DETECTED:
    return "port_scan_detected";
  case NetworkEventType::SYN_FLOOD_DETECTED:
    return "syn_flood_detected";
  case NetworkEventType::DNS_QUERY:
    return "dns_query";
  case NetworkEventType::DNS_RESPONSE:
    return "dns_response";
  case NetworkEventType::HTTP_REQUEST:
    return "http_request";
  case NetworkEventType::HTTP_RESPONSE:
    return "http_response";
  case NetworkEventType::PROTOCOL_VIOLATION:
    return "protocol_violation";
  case NetworkEventType::SUSPICIOUS_TRAFFIC:
    return "suspicious_traffic";
  default:
    return "unknown";
  }
}

nlohmann::json NetworkEvent::ToJson() const {
  return nlohmann::json{{"timestamp_ms", timestamp_ms},
                        {"event_type", EventTypeToString(event_type)},
                        {"src_ip", src_ip},
                        {"dst_ip", dst_ip},
                        {"src_port", src_port},
                        {"dst_port", dst_port},
                        {"protocol", protocol},
                        {"packet_size", packet_size},
                        {"details", details}};
}

nlohmann::json TcpConnectionEvent::ToJson() const {
  auto base = NetworkEvent::ToJson();
  base["tcp_flags"] = tcp_flags;
  base["seq_number"] = seq_number;
  base["ack_number"] = ack_number;
  base["window_size"] = window_size;
  base["connection_state"] = connection_state;
  return base;
}

nlohmann::json UdpPacketEvent::ToJson() const {
  auto base = NetworkEvent::ToJson();
  base["length"] = length;
  base["payload_hash"] = payload_hash;
  return base;
}

nlohmann::json HttpRequestEvent::ToJson() const {
  auto base = NetworkEvent::ToJson();
  base["method"] = method;
  base["uri"] = uri;
  base["host"] = host;
  base["user_agent"] = user_agent;
  base["referer"] = referer;

  nlohmann::json header_arr = nlohmann::json::array();
  for (const auto &[key, value] : headers) {
    header_arr.push_back({{"key", key}, {"value", value}});
  }
  base["headers"] = header_arr;
  return base;
}

nlohmann::json DnsQueryEvent::ToJson() const {
  auto base = NetworkEvent::ToJson();
  base["query_name"] = query_name;
  base["query_type"] = query_type;
  base["transaction_id"] = transaction_id;
  base["answers"] = answers;
  base["is_suspicious"] = is_suspicious;
  return base;
}

TelemetryBatch::TelemetryBatch()
    : batch_id(0), timestamp_ms(0), is_compressed(false), uncompressed_size(0),
      compressed_size(0) {
  auto now = std::chrono::system_clock::now();
  timestamp_ms = std::chrono::duration_cast<std::chrono::milliseconds>(
                     now.time_since_epoch())
                     .count();
}

void TelemetryBatch::AddTcpEvent(const TcpConnectionEvent &event) {
  tcp_events.push_back(event);
}

void TelemetryBatch::AddUdpEvent(const UdpPacketEvent &event) {
  udp_events.push_back(event);
}

void TelemetryBatch::AddHttpEvent(const HttpRequestEvent &event) {
  http_events.push_back(event);
}

void TelemetryBatch::AddDnsEvent(const DnsQueryEvent &event) {
  dns_events.push_back(event);
}

size_t TelemetryBatch::GetTotalEventCount() const {
  return tcp_events.size() + udp_events.size() + http_events.size() +
         dns_events.size();
}

std::vector<uint8_t> TelemetryBatch::Serialize() const {
  nlohmann::json j;
  j["sensor_id"] = sensor_id;
  j["batch_id"] = batch_id;
  j["timestamp_ms"] = timestamp_ms;
  j["is_compressed"] = is_compressed;
  j["uncompressed_size"] = uncompressed_size;
  j["compressed_size"] = compressed_size;

  nlohmann::json tcp_arr = nlohmann::json::array();
  for (const auto &event : tcp_events) {
    tcp_arr.push_back(event.ToJson());
  }
  j["tcp_events"] = tcp_arr;

  nlohmann::json udp_arr = nlohmann::json::array();
  for (const auto &event : udp_events) {
    udp_arr.push_back(event.ToJson());
  }
  j["udp_events"] = udp_arr;

  nlohmann::json http_arr = nlohmann::json::array();
  for (const auto &event : http_events) {
    http_arr.push_back(event.ToJson());
  }
  j["http_events"] = http_arr;

  nlohmann::json dns_arr = nlohmann::json::array();
  for (const auto &event : dns_events) {
    dns_arr.push_back(event.ToJson());
  }
  j["dns_events"] = dns_arr;

  std::string json_str = j.dump();
  return std::vector<uint8_t>(json_str.begin(), json_str.end());
}

void TelemetryBatch::Clear() {
  tcp_events.clear();
  udp_events.clear();
  http_events.clear();
  dns_events.clear();
}

} // namespace vetraguard
