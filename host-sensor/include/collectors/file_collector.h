#pragma once

#include "telemetry.h"
#include <atomic>
#include <memory>
#include <string>
#include <vector>


namespace vetraguard {

// File Collector monitors file system changes
class FileCollector {
public:
  FileCollector();
  ~FileCollector();

  // Start monitoring specified directories
  bool Start(const std::vector<std::string> &directories,
             const std::vector<std::string> &exclude_patterns);

  // Stop monitoring
  void Stop();

  // Get collected events and clear internal buffer
  std::vector<FileEvent> GetEvents();

  // Check if collector is running
  bool IsRunning() const;

private:
  class Impl;
  std::unique_ptr<Impl> impl_;
  std::atomic<bool> running_;
};

} // namespace vetraguard
