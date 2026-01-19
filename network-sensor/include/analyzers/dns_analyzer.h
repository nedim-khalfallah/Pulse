#pragma once

#include "packet_decoder.h"
#include "telemetry.h"
#include <string>
#include <vector>

namespace vetraguard {

class DnsAnalyzer {
public:
  DnsAnalyzer(bool detect_tunneling, bool detect_dga);

  void AnalyzePacket(const DecodedPacket &packet,
                     std::vector<DnsQueryEvent> &events);

  void Reset();

private:
  bool IsDnsPacket(uint16_t port) const;
  DnsQueryEvent ParseDnsQuery(const DecodedPacket &packet,
                              const std::vector<uint8_t> &payload) const;
  bool IsTunneling(const DnsQueryEvent &event) const;
  bool IsDga(const DnsQueryEvent &event) const;

  bool detect_tunneling_;
  bool detect_dga_;
};

} // namespace vetraguard
