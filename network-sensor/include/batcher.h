#pragma once

#include "telemetry.h"
#include <atomic>
#include <condition_variable>
#include <memory>
#include <mutex>
#include <queue>
#include <string>

namespace vetraguard {

class Batcher {
public:
  Batcher(const std::string &sensor_id, int interval_seconds,
          int max_events_per_batch);
  ~Batcher();

  void Start();
  void Stop();

  void AddTcpEvent(const TcpConnectionEvent &event);
  void AddUdpEvent(const UdpPacketEvent &event);
  void AddHttpEvent(const HttpRequestEvent &event);
  void AddDnsEvent(const DnsQueryEvent &event);

  bool GetNextBatch(TelemetryBatch &batch, int timeout_ms);

private:
  void BatcherThread();
  void CreateBatch();

  std::string sensor_id_;
  int interval_seconds_;
  int max_events_per_batch_;

  std::atomic<bool> running_;
  std::unique_ptr<std::thread> thread_;

  TelemetryBatch current_batch_;
  std::queue<TelemetryBatch> ready_batches_;

  std::mutex mutex_;
  std::condition_variable cv_;

  uint64_t next_batch_id_;
};

} // namespace vetraguard
