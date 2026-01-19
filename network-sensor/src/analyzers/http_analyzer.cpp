#include "analyzers/http_analyzer.h"
#include "packet_decoder.h"
#include <algorithm>
#include <sstream>

namespace vetraguard {

HttpAnalyzer::HttpAnalyzer(bool parse_headers, bool detect_anomalies)
    : parse_headers_(parse_headers), detect_anomalies_(detect_anomalies) {}

void HttpAnalyzer::AnalyzePacket(const DecodedPacket &packet,
                                 std::vector<HttpRequestEvent> &events) {
  if (!packet.has_tcp || packet.payload.empty())
    return;

  if (!IsHttpPacket(packet.payload))
    return;

  HttpRequestEvent event = ParseHttpRequest(packet, packet.payload);

  if (detect_anomalies_ && IsAnomalous(event)) {
    event.event_type = NetworkEventType::PROTOCOL_VIOLATION;
    event.details = "Anomalous HTTP request detected";
  }

  events.push_back(event);
}

bool HttpAnalyzer::IsHttpPacket(const std::vector<uint8_t> &payload) const {
  if (payload.size() < 4)
    return false;

  // Check for HTTP methods
  std::string start(payload.begin(), payload.begin() + 4);
  return (start == "GET " || start == "POST" || start == "PUT " ||
          start == "HEAD");
}

HttpRequestEvent
HttpAnalyzer::ParseHttpRequest(const DecodedPacket &packet,
                               const std::vector<uint8_t> &payload) const {
  HttpRequestEvent event;
  event.timestamp_ms = packet.timestamp_ms;
  event.event_type = NetworkEventType::HTTP_REQUEST;
  event.src_ip = PacketDecoder::IpToString(packet.ipv4.src_ip);
  event.dst_ip = PacketDecoder::IpToString(packet.ipv4.dst_ip);
  event.src_port = packet.tcp.src_port;
  event.dst_port = packet.tcp.dst_port;
  event.protocol = "HTTP";
  event.packet_size = packet.ipv4.total_length;

  // Parse HTTP request line
  std::string http_data(payload.begin(), payload.end());
  std::istringstream iss(http_data);
  std::string line;

  // First line: METHOD URI HTTP/1.x
  if (std::getline(iss, line)) {
    std::istringstream line_stream(line);
    line_stream >> event.method >> event.uri;
  }

  // Parse headers (simplified)
  if (parse_headers_) {
    while (std::getline(iss, line) && !line.empty() && line != "\r") {
      size_t colon = line.find(':');
      if (colon != std::string::npos) {
        std::string key = line.substr(0, colon);
        std::string value = line.substr(colon + 2);

        if (key == "Host")
          event.host = value;
        else if (key == "User-Agent")
          event.user_agent = value;
        else if (key == "Referer")
          event.referer = value;

        event.headers.push_back({key, value});
      }
    }
  }

  return event;
}

bool HttpAnalyzer::IsAnomalous(const HttpRequestEvent &event) const {
  // Simple anomaly detection
  if (event.method.empty() || event.uri.empty())
    return true;

  // Check for SQL injection patterns
  if (event.uri.find("' OR ") != std::string::npos ||
      event.uri.find("1=1") != std::string::npos)
    return true;

  // Check for XSS patterns
  if (event.uri.find("<script>") != std::string::npos)
    return true;

  return false;
}

void HttpAnalyzer::Reset() {}

} // namespace vetraguard
