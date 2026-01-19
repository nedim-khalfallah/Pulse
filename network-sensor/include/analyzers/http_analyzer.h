#pragma once

#include "packet_decoder.h"
#include "telemetry.h"
#include <string>
#include <vector>

namespace vetraguard {

class HttpAnalyzer {
public:
  HttpAnalyzer(bool parse_headers, bool detect_anomalies);

  void AnalyzePacket(const DecodedPacket &packet,
                     std::vector<HttpRequestEvent> &events);

  void Reset();

private:
  bool IsHttpPacket(const std::vector<uint8_t> &payload) const;
  HttpRequestEvent ParseHttpRequest(const DecodedPacket &packet,
                                    const std::vector<uint8_t> &payload) const;
  bool IsAnomalous(const HttpRequestEvent &event) const;

  bool parse_headers_;
  bool detect_anomalies_;
};

} // namespace vetraguard
