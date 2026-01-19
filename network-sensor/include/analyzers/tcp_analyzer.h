#pragma once

#include "packet_decoder.h"
#include "telemetry.h"
#include <map>
#include <string>

namespace vetraguard {

struct TcpConnection {
  std::string src_ip;
  std::string dst_ip;
  uint16_t src_port;
  uint16_t dst_port;
  uint32_t seq_number;
  uint32_t ack_number;
  std::string state;
  uint64_t first_seen_ms;
  uint64_t last_seen_ms;
};

class TcpAnalyzer {
public:
  TcpAnalyzer(bool track_connections, bool detect_port_scans,
              bool detect_syn_floods);

  void AnalyzePacket(const DecodedPacket &packet,
                     std::vector<TcpConnectionEvent> &events);

  void Reset();

private:
  void TrackConnection(const DecodedPacket &packet);
  void DetectPortScan(const DecodedPacket &packet,
                      std::vector<TcpConnectionEvent> &events);
  void DetectSynFlood(const DecodedPacket &packet,
                      std::vector<TcpConnectionEvent> &events);

  bool track_connections_;
  bool detect_port_scans_;
  bool detect_syn_floods_;

  std::map<std::string, TcpConnection> connections_;
  std::map<std::string, std::vector<uint16_t>> port_scan_tracker_;
  std::map<std::string, uint64_t> syn_flood_tracker_;
};

} // namespace vetraguard
