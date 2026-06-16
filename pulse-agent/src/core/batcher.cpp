#include "batcher.h"
#include "telemetry.h"
#include <iostream>
#include <thread>

namespace pulse {

PulseBatcher::PulseBatcher(const std::string& agent_id,
                           int interval_seconds,
                           int max_events_per_batch)
    : agent_id_(agent_id),
      interval_seconds_(interval_seconds),
      max_events_per_batch_(max_events_per_batch) {

    current_host_batch_.sensor_id = agent_id_;
    current_host_batch_.batch_id  = 0;
    current_net_batch_.sensor_id  = agent_id_;
    current_net_batch_.batch_id   = 0;
    last_batch_time_ = std::chrono::system_clock::now();
}

PulseBatcher::~PulseBatcher() { Stop(); }

void PulseBatcher::Start() {
    if (running_) return;
    running_ = true;
    batching_thread_ = std::make_unique<std::thread>(&PulseBatcher::BatchingLoop, this);
}

void PulseBatcher::Stop() {
    if (!running_) return;
    running_ = false;
    host_ready_cv_.notify_all();
    net_ready_cv_.notify_all();
    if (batching_thread_ && batching_thread_->joinable())
        batching_thread_->join();
    // Flush any remaining events
    FlushBothBatches();
}

// ── Host event ingestion ──────────────────────────────────────────────────────

void PulseBatcher::AddProcessEvent(const ProcessEvent& ev) {
    bool suppress = false;
    bool escalate = false;
    {
        std::lock_guard<std::mutex> lk(alert_policy_mutex_);
        suppress = alert_policy_.suppress_low;
        escalate = alert_policy_.escalate_critical_immediately;
    }

    if (suppress && ev.process_signature_valid && ev.process_hash.empty()) {
        return; // Suppress/drop low-priority telemetry only if hash is not present
    }

    bool should_escalate = false;
    {
        std::lock_guard<std::mutex> lk(host_batch_mutex_);
        current_host_batch_.process_events.push_back(ev);
        if (!ev.process_signature_valid && escalate) {
            should_escalate = true;
        }
    }

    if (should_escalate) {
        FlushBothBatches();
    }
}

void PulseBatcher::AddFileEvent(const FileEvent& ev) {
    bool suppress = false;
    {
        std::lock_guard<std::mutex> lk(alert_policy_mutex_);
        suppress = alert_policy_.suppress_low;
    }
    if (suppress) {
        return; // Drop standard file event under suppress_low
    }
    std::lock_guard<std::mutex> lk(host_batch_mutex_);
    current_host_batch_.file_events.push_back(ev);
}

void PulseBatcher::AddNetworkEvent(const NetworkEvent& ev) {
    bool suppress = false;
    {
        std::lock_guard<std::mutex> lk(alert_policy_mutex_);
        suppress = alert_policy_.suppress_low;
    }
    if (suppress) {
        return; // Drop standard host network event under suppress_low
    }
    std::lock_guard<std::mutex> lk(host_batch_mutex_);
    current_host_batch_.network_events.push_back(ev);
}

// ── Network event ingestion ───────────────────────────────────────────────────

void PulseBatcher::AddTcpEvent(const TcpConnectionEvent& ev) {
    bool suppress = false;
    {
        std::lock_guard<std::mutex> lk(alert_policy_mutex_);
        suppress = alert_policy_.suppress_low;
    }
    if (suppress) {
        return; // Drop standard TCP connection event under suppress_low
    }
    std::lock_guard<std::mutex> lk(net_batch_mutex_);
    current_net_batch_.tcp_events.push_back(ev);
}

void PulseBatcher::AddUdpEvent(const UdpEndpointEvent& ev) {
    bool suppress = false;
    {
        std::lock_guard<std::mutex> lk(alert_policy_mutex_);
        suppress = alert_policy_.suppress_low;
    }
    if (suppress) {
        return; // Drop standard UDP connection event under suppress_low
    }
    std::lock_guard<std::mutex> lk(net_batch_mutex_);
    current_net_batch_.udp_events.push_back(ev);
}

void PulseBatcher::AddDnsEvent(const DnsQueryEvent& ev) {
    bool suppress = false;
    bool escalate = false;
    {
        std::lock_guard<std::mutex> lk(alert_policy_mutex_);
        suppress = alert_policy_.suppress_low;
        escalate = alert_policy_.escalate_critical_immediately;
    }

    if (suppress && !ev.is_suspicious) {
        return; // Drop standard non-suspicious DNS query under suppress_low
    }

    bool should_escalate = false;
    {
        std::lock_guard<std::mutex> lk(net_batch_mutex_);
        current_net_batch_.dns_events.push_back(ev);
        if (ev.is_suspicious && escalate) {
            should_escalate = true;
        }
    }

    if (should_escalate) {
        FlushBothBatches();
    }
}

// ── Consumers ─────────────────────────────────────────────────────────────────

bool PulseBatcher::GetNextHostBatch(HostBatch& batch, int timeout_ms) {
    std::unique_lock<std::mutex> lk(host_ready_mutex_);
    if (timeout_ms < 0) {
        host_ready_cv_.wait(lk, [this] {
            return !ready_host_batches_.empty() || !running_;
        });
    } else {
        host_ready_cv_.wait_for(lk, std::chrono::milliseconds(timeout_ms), [this] {
            return !ready_host_batches_.empty() || !running_;
        });
    }
    if (ready_host_batches_.empty()) return false;
    batch = std::move(ready_host_batches_.front());
    ready_host_batches_.erase(ready_host_batches_.begin());
    return true;
}

bool PulseBatcher::GetNextNetworkBatch(NetworkBatch& batch, int timeout_ms) {
    std::unique_lock<std::mutex> lk(net_ready_mutex_);
    if (timeout_ms < 0) {
        net_ready_cv_.wait(lk, [this] {
            return !ready_net_batches_.empty() || !running_;
        });
    } else {
        net_ready_cv_.wait_for(lk, std::chrono::milliseconds(timeout_ms), [this] {
            return !ready_net_batches_.empty() || !running_;
        });
    }
    if (ready_net_batches_.empty()) return false;
    batch = std::move(ready_net_batches_.front());
    ready_net_batches_.erase(ready_net_batches_.begin());
    return true;
}

// ── Internal ──────────────────────────────────────────────────────────────────

void PulseBatcher::BatchingLoop() {
    while (running_) {
        std::this_thread::sleep_for(std::chrono::seconds(1));
        if (ShouldFlush())
            FlushBothBatches();
    }
}

void PulseBatcher::FlushBothBatches() {
    uint64_t now_ms = TimeUtils::NowMs();
    size_t host_events = 0;
    size_t net_events = 0;

    // ── Host batch ────────────────────────────────────────────────────────────
    {
        std::lock_guard<std::mutex> lk(host_batch_mutex_);
        host_events = current_host_batch_.GetTotalEventCount();
        if (host_events > 0) {
            current_host_batch_.batch_id    = sequence_number_++;
            current_host_batch_.timestamp_ms = now_ms;
            current_host_batch_.is_compressed = false;
            {
                std::lock_guard<std::mutex> rlk(host_ready_mutex_);
                ready_host_batches_.push_back(std::move(current_host_batch_));
            }
            host_ready_cv_.notify_one();
            current_host_batch_ = HostBatch{};
            current_host_batch_.sensor_id = agent_id_;
        }
    }

    // ── Network batch ─────────────────────────────────────────────────────────
    {
        std::lock_guard<std::mutex> lk(net_batch_mutex_);
        net_events = current_net_batch_.GetTotalEventCount();
        if (net_events > 0) {
            current_net_batch_.batch_id     = sequence_number_++;
            current_net_batch_.timestamp_ms  = now_ms;
            current_net_batch_.is_compressed = false;
            {
                std::lock_guard<std::mutex> rlk(net_ready_mutex_);
                ready_net_batches_.push_back(std::move(current_net_batch_));
            }
            net_ready_cv_.notify_one();
            current_net_batch_ = NetworkBatch{};
            current_net_batch_.sensor_id = agent_id_;
        }
    }

    if (host_events > 0 || net_events > 0) {
        last_batch_size_ = host_events + net_events;
    }

    last_batch_time_ = std::chrono::system_clock::now();
}

void PulseBatcher::SetAlertPolicy(const AlertPolicyConfig& policy) {
    std::lock_guard<std::mutex> lk(alert_policy_mutex_);
    alert_policy_ = policy;
}

bool PulseBatcher::ShouldFlush() const {
    // Check max-events cap (host side)
    {
        std::lock_guard<std::mutex> lk(host_batch_mutex_);
        if (current_host_batch_.GetTotalEventCount() >=
            static_cast<size_t>(max_events_per_batch_))
            return true;
    }
    // Check max-events cap (network side)
    {
        std::lock_guard<std::mutex> lk(net_batch_mutex_);
        if (current_net_batch_.GetTotalEventCount() >=
            static_cast<size_t>(max_events_per_batch_))
            return true;
    }

    // Determine target interval based on policy and critical events presence
    int target_interval = interval_seconds_;
    int multiplier = 1;
    {
        std::lock_guard<std::mutex> lk(alert_policy_mutex_);
        multiplier = alert_policy_.throttle_medium_batch_multiplier;
    }

    if (multiplier > 1) {
        bool has_critical = false;
        {
            std::lock_guard<std::mutex> hl(host_batch_mutex_);
            for (const auto& ev : current_host_batch_.process_events) {
                if (!ev.process_signature_valid) {
                    has_critical = true;
                    break;
                }
            }
        }
        if (!has_critical) {
            std::lock_guard<std::mutex> nl(net_batch_mutex_);
            for (const auto& ev : current_net_batch_.dns_events) {
                if (ev.is_suspicious) {
                    has_critical = true;
                    break;
                }
            }
        }
        if (!has_critical) {
            target_interval = interval_seconds_ * multiplier;
        }
    }

    // Check time interval
    auto elapsed = std::chrono::duration_cast<std::chrono::seconds>(
        std::chrono::system_clock::now() - last_batch_time_).count();
    if (elapsed >= target_interval) {
        std::lock_guard<std::mutex> hl(host_batch_mutex_);
        std::lock_guard<std::mutex> nl(net_batch_mutex_);
        return current_host_batch_.GetTotalEventCount() > 0 ||
               current_net_batch_.GetTotalEventCount() > 0;
    }
    return false;
}

} // namespace pulse
