#pragma once

#include "telemetry.h"
#include <atomic>
#include <memory>
#include <vector>


namespace vetraguard {

// Process Collector monitors process creation and termination
class ProcessCollector {
public:
  ProcessCollector();
  ~ProcessCollector();

  // Start monitoring
  bool Start();

  // Stop monitoring
  void Stop();

  // Get collected events and clear internal buffer
  std::vector<ProcessEvent> GetEvents();

  // Check if collector is running
  bool IsRunning() const;

private:
  class Impl;
  std::unique_ptr<Impl> impl_;
  std::atomic<bool> running_;
};

} // namespace vetraguard
