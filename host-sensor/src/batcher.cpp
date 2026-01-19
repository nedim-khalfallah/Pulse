#include "batcher.h"
#include <iostream>
#include <thread>


namespace vetraguard {

Batcher::Batcher(const std::string &sensor_id, int interval_seconds,
                 int max_events_per_batch)
    : sensor_id_(sensor_id), interval_seconds_(interval_seconds),
      max_events_per_batch_(max_events_per_batch), running_(false),
      sequence_number_(0) {

  current_batch_.sensor_id = sensor_id_;
  last_batch_time_ = std::chrono::system_clock::now();
}

Batcher::~Batcher() { Stop(); }

void Batcher::Start() {
  if (running_) {
    return;
  }

  running_ = true;
  batching_thread_ =
      std::make_unique<std::thread>(&Batcher::BatchingLoop, this);
}

void Batcher::Stop() {
  if (!running_) {
    return;
  }

  running_ = false;

  if (batching_thread_ && batching_thread_->joinable()) {
    batching_thread_->join();
  }

  // Create final batch if there are pending events
  {
    std::lock_guard<std::mutex> lock(batch_mutex_);
    if (current_batch_.GetTotalEventCount() > 0) {
      CreateBatch();
    }
  }
}

void Batcher::AddProcessEvent(const ProcessEvent &event) {
  std::lock_guard<std::mutex> lock(batch_mutex_);
  current_batch_.process_events.push_back(event);
}

void Batcher::AddFileEvent(const FileEvent &event) {
  std::lock_guard<std::mutex> lock(batch_mutex_);
  current_batch_.file_events.push_back(event);
}

void Batcher::AddNetworkEvent(const NetworkEvent &event) {
  std::lock_guard<std::mutex> lock(batch_mutex_);
  current_batch_.network_events.push_back(event);
}

bool Batcher::GetNextBatch(TelemetryBatch &batch, int timeout_ms) {
  std::unique_lock<std::mutex> lock(ready_mutex_);

  if (timeout_ms < 0) {
    // Wait indefinitely
    ready_cv_.wait(lock,
                   [this] { return !ready_batches_.empty() || !running_; });
  } else {
    // Wait with timeout
    auto timeout = std::chrono::milliseconds(timeout_ms);
    if (!ready_cv_.wait_for(lock, timeout, [this] {
          return !ready_batches_.empty() || !running_;
        })) {
      return false; // Timeout
    }
  }

  if (ready_batches_.empty()) {
    return false;
  }

  batch = std::move(ready_batches_.front());
  ready_batches_.erase(ready_batches_.begin());

  return true;
}

bool Batcher::IsBatchReady() const {
  std::lock_guard<std::mutex> lock(ready_mutex_);
  return !ready_batches_.empty();
}

void Batcher::BatchingLoop() {
  while (running_) {
    // Sleep for a short interval
    std::this_thread::sleep_for(std::chrono::seconds(1));

    // Check if we should create a batch
    if (ShouldCreateBatch()) {
      std::lock_guard<std::mutex> lock(batch_mutex_);
      CreateBatch();
    }
  }
}

void Batcher::CreateBatch() {
  if (current_batch_.GetTotalEventCount() == 0) {
    return;
  }

  // Set batch metadata
  current_batch_.batch_timestamp = std::chrono::system_clock::now();
  current_batch_.sequence_number = sequence_number_++;
  current_batch_.is_compressed = false;
  current_batch_.uncompressed_size = 0;
  current_batch_.compressed_size = 0;

  // Move current batch to ready queue
  {
    std::lock_guard<std::mutex> lock(ready_mutex_);
    ready_batches_.push_back(std::move(current_batch_));
  }

  // Reset current batch
  current_batch_ = TelemetryBatch();
  current_batch_.sensor_id = sensor_id_;

  // Update last batch time
  last_batch_time_ = std::chrono::system_clock::now();

  // Notify waiting threads
  ready_cv_.notify_one();
}

bool Batcher::ShouldCreateBatch() const {
  std::lock_guard<std::mutex> lock(batch_mutex_);

  // Check event count
  if (current_batch_.GetTotalEventCount() >=
      static_cast<size_t>(max_events_per_batch_)) {
    return true;
  }

  // Check time interval
  auto now = std::chrono::system_clock::now();
  auto elapsed =
      std::chrono::duration_cast<std::chrono::seconds>(now - last_batch_time_)
          .count();
  if (elapsed >= interval_seconds_ && current_batch_.GetTotalEventCount() > 0) {
    return true;
  }

  return false;
}

} // namespace vetraguard
