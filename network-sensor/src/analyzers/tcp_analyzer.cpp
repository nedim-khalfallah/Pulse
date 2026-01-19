#include "analyzers/tcp_analyzer.h"
#include "packet_decoder.h"
#include <chrono>

namespace vetraguard {

TcpAnalyzer::TcpAnalyzer(bool track_connections, bool detect_port_scans,
                         bool detect_syn_floods)
    : track_connections_(track_connections),
      detect_port_scans_(detect_port_scans),
      detect_syn_floods_(detect_syn_floods) {}

void TcpAnalyzer::AnalyzePacket(const DecodedPacket &packet,
                                std::vector<TcpConnectionEvent> &events) {
  if (!packet.has_tcp)
    return;

  if (track_connections_) {
    TrackConnection(packet);
  }

  if (detect_port_scans_) {
    DetectPortScan(packet, events);
  }

  if (detect_syn_floods_) {
    DetectSynFlood(packet, events);
  }

  // Create standard TCP event
  TcpConnectionEvent event;
  event.timestamp_ms = packet.timestamp_ms;
  event.event_type = NetworkEventType::CONNECTION_ESTABLISHED;
  event.src_ip = PacketDecoder::IpToString(packet.ipv4.src_ip);
  event.dst_ip = PacketDecoder::IpToString(packet.ipv4.dst_ip);
  event.src_port = packet.tcp.src_port;
  event.dst_port = packet.tcp.dst_port;
  event.protocol = "TCP";
  event.packet_size = packet.ipv4.total_length;
  event.tcp_flags = PacketDecoder::TcpFlagsToString(packet.tcp.flags);
  event.seq_number = packet.tcp.seq_number;
  event.ack_number = packet.tcp.ack_number;
  event.window_size = packet.tcp.window_size;
  event.connection_state = "ESTABLISHED";

  events.push_back(event);
}

void TcpAnalyzer::TrackConnection(const DecodedPacket &packet) {
  std::string key = PacketDecoder::IpToString(packet.ipv4.src_ip) + ":" +
                    std::to_string(packet.tcp.src_port) + "-" +
                    PacketDecoder::IpToString(packet.ipv4.dst_ip) + ":" +
                    std::to_string(packet.tcp.dst_port);

  auto it = connections_.find(key);
  if (it == connections_.end()) {
    TcpConnection conn;
    conn.src_ip = PacketDecoder::IpToString(packet.ipv4.src_ip);
    conn.dst_ip = PacketDecoder::IpToString(packet.ipv4.dst_ip);
    conn.src_port = packet.tcp.src_port;
    conn.dst_port = packet.tcp.dst_port;
    conn.seq_number = packet.tcp.seq_number;
    conn.ack_number = packet.tcp.ack_number;
    conn.first_seen_ms = packet.timestamp_ms;
    conn.last_seen_ms = packet.timestamp_ms;
    conn.state = "NEW";
    connections_[key] = conn;
  } else {
    it->second.last_seen_ms = packet.timestamp_ms;
  }
}

void TcpAnalyzer::DetectPortScan(const DecodedPacket &packet,
                                 std::vector<TcpConnectionEvent> &events) {
  // Simple port scan detection: track unique destination ports per source IP
  if (packet.tcp.flags & 0x02) { // SYN flag
    std::string src_ip = PacketDecoder::IpToString(packet.ipv4.src_ip);
    port_scan_tracker_[src_ip].push_back(packet.tcp.dst_port);

    // If more than 10 unique ports in short time, flag as port scan
    if (port_scan_tracker_[src_ip].size() > 10) {
      TcpConnectionEvent event;
      event.timestamp_ms = packet.timestamp_ms;
      event.event_type = NetworkEventType::PORT_SCAN_DETECTED;
      event.src_ip = src_ip;
      event.dst_ip = PacketDecoder::IpToString(packet.ipv4.dst_ip);
      event.protocol = "TCP";
      event.details = "Port scan detected";
      events.push_back(event);

      port_scan_tracker_[src_ip].clear();
    }
  }
}

void TcpAnalyzer::DetectSynFlood(const DecodedPacket &packet,
                                 std::vector<TcpConnectionEvent> &events) {
  // Simple SYN flood detection: track SYN packets per destination IP
  if (packet.tcp.flags & 0x02) { // SYN flag
    std::string dst_ip = PacketDecoder::IpToString(packet.ipv4.dst_ip);
    syn_flood_tracker_[dst_ip]++;

    // If more than 100 SYNs in short time, flag as SYN flood
    if (syn_flood_tracker_[dst_ip] > 100) {
      TcpConnectionEvent event;
      event.timestamp_ms = packet.timestamp_ms;
      event.event_type = NetworkEventType::SYN_FLOOD_DETECTED;
      event.dst_ip = dst_ip;
      event.protocol = "TCP";
      event.details = "SYN flood detected";
      events.push_back(event);

      syn_flood_tracker_[dst_ip] = 0;
    }
  }
}

void TcpAnalyzer::Reset() {
  connections_.clear();
  port_scan_tracker_.clear();
  syn_flood_tracker_.clear();
}

} // namespace vetraguard
