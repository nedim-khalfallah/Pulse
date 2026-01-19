#pragma once

#include <cstdint>
#include <functional>
#include <string>
#include <vector>

namespace vetraguard {

struct PacketInfo {
  uint64_t timestamp_ms;
  uint32_t length;
  std::vector<uint8_t> data;
};

using PacketCallback = std::function<void(const PacketInfo &)>;

class PacketCapture {
public:
  PacketCapture();
  ~PacketCapture();

  // Initialize capture on interface
  bool Initialize(const std::string &interface_name, bool promiscuous,
                  int buffer_size_mb, int snapshot_len);

  // Set BPF filter
  bool SetFilter(const std::string &bpf_filter);

  // Start/stop capture
  bool Start(PacketCallback callback);
  void Stop();

  bool IsRunning() const;

  // Get available network interfaces
  static std::vector<std::string> GetAvailableInterfaces();

private:
  class Impl;
  Impl *pimpl;
};

} // namespace vetraguard
