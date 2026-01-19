#include "analyzers/udp_analyzer.h"
#include "packet_decoder.h"

namespace vetraguard {

UdpAnalyzer::UdpAnalyzer(bool detect_amplification)
    : detect_amplification_(detect_amplification) {}

void UdpAnalyzer::AnalyzePacket(const DecodedPacket &packet,
                                std::vector<UdpPacketEvent> &events) {
  if (!packet.has_udp)
    return;

  if (detect_amplification_) {
    DetectAmplification(packet, events);
  }

  // Create standard UDP event
  UdpPacketEvent event;
  event.timestamp_ms = packet.timestamp_ms;
  event.event_type = NetworkEventType::PACKET_CAPTURED;
  event.src_ip = PacketDecoder::IpToString(packet.ipv4.src_ip);
  event.dst_ip = PacketDecoder::IpToString(packet.ipv4.dst_ip);
  event.src_port = packet.udp.src_port;
  event.dst_port = packet.udp.dst_port;
  event.protocol = "UDP";
  event.packet_size = packet.ipv4.total_length;
  event.length = packet.udp.length;
  event.payload_hash = ""; // Would compute hash of payload

  events.push_back(event);
}

void UdpAnalyzer::DetectAmplification(const DecodedPacket &packet,
                                      std::vector<UdpPacketEvent> &events) {
  // Simple amplification detection: Check for common amplification ports
  uint16_t port = packet.udp.src_port;
  bool is_amplification_port = (port == 53 ||   // DNS
                                port == 123 ||  // NTP
                                port == 161 ||  // SNMP
                                port == 1900 || // SSDP
                                port == 19);    // CHARGEN

  if (is_amplification_port && packet.udp.length > 512) {
    UdpPacketEvent event;
    event.timestamp_ms = packet.timestamp_ms;
    event.event_type = NetworkEventType::SUSPICIOUS_TRAFFIC;
    event.src_ip = PacketDecoder::IpToString(packet.ipv4.src_ip);
    event.dst_ip = PacketDecoder::IpToString(packet.ipv4.dst_ip);
    event.src_port = packet.udp.src_port;
    event.dst_port = packet.udp.dst_port;
    event.protocol = "UDP";
    event.details = "Possible amplification attack";
    events.push_back(event);
  }
}

void UdpAnalyzer::Reset() { amplification_tracker_.clear(); }

} // namespace vetraguard
