#include "analyzers/dns_analyzer.h"
#include "packet_decoder.h"
#include <algorithm>
#include <cctype>

namespace vetraguard {

DnsAnalyzer::DnsAnalyzer(bool detect_tunneling, bool detect_dga)
    : detect_tunneling_(detect_tunneling), detect_dga_(detect_dga) {}

void DnsAnalyzer::AnalyzePacket(const DecodedPacket &packet,
                                std::vector<DnsQueryEvent> &events) {
  if (!packet.has_udp || packet.payload.empty())
    return;

  if (!IsDnsPacket(packet.udp.dst_port) && !IsDnsPacket(packet.udp.src_port))
    return;

  DnsQueryEvent event = ParseDnsQuery(packet, packet.payload);

  if (detect_tunneling_ && IsTunneling(event)) {
    event.is_suspicious = true;
    event.details = "Possible DNS tunneling detected";
  }

  if (detect_dga_ && IsDga(event)) {
    event.is_suspicious = true;
    event.details = "Possible DGA domain detected";
  }

  events.push_back(event);
}

bool DnsAnalyzer::IsDnsPacket(uint16_t port) const { return port == 53; }

DnsQueryEvent
DnsAnalyzer::ParseDnsQuery(const DecodedPacket &packet,
                           const std::vector<uint8_t> &payload) const {
  DnsQueryEvent event;
  event.timestamp_ms = packet.timestamp_ms;
  event.event_type = NetworkEventType::DNS_QUERY;
  event.src_ip = PacketDecoder::IpToString(packet.ipv4.src_ip);
  event.dst_ip = PacketDecoder::IpToString(packet.ipv4.dst_ip);
  event.src_port = packet.udp.src_port;
  event.dst_port = packet.udp.dst_port;
  event.protocol = "DNS";
  event.packet_size = packet.ipv4.total_length;
  event.is_suspicious = false;

  // Simplified DNS parsing (would need full DNS parser)
  if (payload.size() >= 12) {
    event.transaction_id = (payload[0] << 8) | payload[1];
    // Would parse query name from payload[12+]
    event.query_name = "example.com"; // Placeholder
    event.query_type = "A";           // Placeholder
  }

  return event;
}

bool DnsAnalyzer::IsTunneling(const DnsQueryEvent &event) const {
  // Simple tunneling detection: unusually long domain names
  if (event.query_name.length() > 100)
    return true;

  // High entropy in domain name (random-looking)
  size_t digit_count = std::count_if(event.query_name.begin(),
                                     event.query_name.end(), ::isdigit);
  if (digit_count > event.query_name.length() / 2)
    return true;

  return false;
}

bool DnsAnalyzer::IsDga(const DnsQueryEvent &event) const {
  // Simple DGA detection: random-looking domain with no vowels
  std::string domain = event.query_name;
  std::transform(domain.begin(), domain.end(), domain.begin(), ::tolower);

  size_t vowel_count = 0;
  for (char c : domain) {
    if (c == 'a' || c == 'e' || c == 'i' || c == 'o' || c == 'u')
      vowel_count++;
  }

  // If less than 10% vowels, likely DGA
  return (vowel_count < domain.length() / 10);
}

void DnsAnalyzer::Reset() {}

} // namespace vetraguard
