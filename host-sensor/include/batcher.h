#pragma once

#include "telemetry.h"
#include <atomic>
#include <condition_variable>
#include <memory>
#include <mutex>


namespace vetraguard {

// Batcher manages event accumulation and batch creation
class Batcher {
public:
  Batcher(const std::string &sensor_id, int interval_seconds,
          int max_events_per_batch);
  ~Batcher();

  // Start batching (spawns background thread)
  void Start();

  // Stop batching
  void Stop();

  // Add events
  void AddProcessEvent(const ProcessEvent &event);
  void AddFileEvent(const FileEvent &event);
  void AddNetworkEvent(const NetworkEvent &event);

  // Get next batch (blocking call, waits for batch to be ready)
  bool GetNextBatch(TelemetryBatch &batch, int timeout_ms = -1);

  // Check if batch is ready
  bool IsBatchReady() const;

private:
  void BatchingLoop();
  void CreateBatch();
  bool ShouldCreateBatch() const;

  std::string sensor_id_;
  int interval_seconds_;
  int max_events_per_batch_;

  // Current batch being accumulated
  TelemetryBatch current_batch_;
  mutable std::mutex batch_mutex_;

  // Ready batches queue
  std::vector<TelemetryBatch> ready_batches_;
  mutable std::mutex ready_mutex_;
  std::condition_variable ready_cv_;

  // Batching thread
  std::unique_ptr<std::thread> batching_thread_;
  std::atomic<bool> running_;

  // Sequence tracking
  std::atomic<uint32_t> sequence_number_;

  // Last batch time
  Timestamp last_batch_time_;
};

} // namespace vetraguard
