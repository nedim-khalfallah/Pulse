#pragma once

#include "packet_decoder.h"
#include "telemetry.h"
#include <map>
#include <vector>

namespace vetraguard {

class UdpAnalyzer {
public:
  UdpAnalyzer(bool detect_amplification);

  void AnalyzePacket(const DecodedPacket &packet,
                     std::vector<UdpPacketEvent> &events);

  void Reset();

private:
  void DetectAmplification(const DecodedPacket &packet,
                           std::vector<UdpPacketEvent> &events);

  bool detect_amplification_;
  std::map<std::string, uint64_t> amplification_tracker_;
};

} // namespace vetraguard
