#pragma once

#include "telemetry.h"
#include <atomic>
#include <memory>
#include <vector>


namespace vetraguard {

// Network Collector monitors network connections
class NetworkCollector {
public:
  NetworkCollector();
  ~NetworkCollector();

  // Start monitoring with polling interval in seconds
  bool Start(int polling_interval_seconds);

  // Stop monitoring
  void Stop();

  // Get collected events and clear internal buffer
  std::vector<NetworkEvent> GetEvents();

  // Check if collector is running
  bool IsRunning() const;

private:
  class Impl;
  std::unique_ptr<Impl> impl_;
  std::atomic<bool> running_;
};

} // namespace vetraguard
