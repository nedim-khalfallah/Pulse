#include "batcher.h"
#include <iostream>
#include <thread>

namespace vetraguard {

Batcher::Batcher(const std::string &sensor_id, int interval_seconds,
                 int max_events_per_batch)
    : sensor_id_(sensor_id), interval_seconds_(interval_seconds),
      max_events_per_batch_(max_events_per_batch), running_(false),
      next_batch_id_(1) {
  current_batch_.sensor_id = sensor_id_;
}

Batcher::~Batcher() { Stop(); }

void Batcher::Start() {
  if (running_) {
    return;
  }

  running_ = true;
  thread_ = std::make_unique<std::thread>(&Batcher::BatcherThread, this);
}

void Batcher::Stop() {
  if (!running_) {
    return;
  }

  running_ = false;

  if (thread_ && thread_->joinable()) {
    thread_->join();
  }
}

void Batcher::AddTcpEvent(const TcpConnectionEvent &event) {
  std::lock_guard<std::mutex> lock(mutex_);
  current_batch_.AddTcpEvent(event);
}

void Batcher::AddUdpEvent(const UdpPacketEvent &event) {
  std::lock_guard<std::mutex> lock(mutex_);
  current_batch_.AddUdpEvent(event);
}

void Batcher::AddHttpEvent(const HttpRequestEvent &event) {
  std::lock_guard<std::mutex> lock(mutex_);
  current_batch_.AddHttpEvent(event);
}

void Batcher::AddDnsEvent(const DnsQueryEvent &event) {
  std::lock_guard<std::mutex> lock(mutex_);
  current_batch_.AddDnsEvent(event);
}

bool Batcher::GetNextBatch(TelemetryBatch &batch, int timeout_ms) {
  std::unique_lock<std::mutex> lock(mutex_);

  if (timeout_ms < 0) {
    cv_.wait(lock, [this] { return !ready_batches_.empty() || !running_; });
  } else {
    auto timeout = std::chrono::milliseconds(timeout_ms);
    if (!cv_.wait_for(lock, timeout, [this] {
          return !ready_batches_.empty() || !running_;
        })) {
      return false; // Timeout
    }
  }

  if (ready_batches_.empty()) {
    return false;
  }

  batch = std::move(ready_batches_.front());
  ready_batches_.pop();

  return true;
}

void Batcher::BatcherThread() {
  auto last_batch_time = std::chrono::system_clock::now();

  while (running_) {
    std::this_thread::sleep_for(std::chrono::seconds(1));

    auto now = std::chrono::system_clock::now();
    auto elapsed =
        std::chrono::duration_cast<std::chrono::seconds>(now - last_batch_time)
            .count();

    std::lock_guard<std::mutex> lock(mutex_);

    bool should_create = (current_batch_.GetTotalEventCount() >=
                          static_cast<size_t>(max_events_per_batch_)) ||
                         (elapsed >= interval_seconds_ &&
                          current_batch_.GetTotalEventCount() > 0);

    if (should_create) {
      CreateBatch();
      last_batch_time = now;
    }
  }
}

void Batcher::CreateBatch() {
  if (current_batch_.GetTotalEventCount() == 0) {
    return;
  }

  current_batch_.batch_id = next_batch_id_++;

  ready_batches_.push(std::move(current_batch_));

  // Reset current batch
  current_batch_ = TelemetryBatch();
  current_batch_.sensor_id = sensor_id_;

  // Notify waiting threads
  cv_.notify_one();
}

} // namespace vetraguard
