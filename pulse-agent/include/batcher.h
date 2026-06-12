#pragma once

#include "telemetry.h"
#include "config.h"
#include <atomic>
#include <condition_variable>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace pulse {

/**
 * PulseBatcher — merges host and network event queues and fires them on a
 * configurable interval (default 30 s) or when the max-events cap is hit.
 *
 * Extended from the host-sensor batcher to maintain two separate batch types:
 *   - HostBatch  → published to vetraguard/telemetry/host
 *   - NetworkBatch → published to vetraguard/telemetry/network
 */
class PulseBatcher {
public:
    PulseBatcher(const std::string& agent_id,
                 int interval_seconds,
                 int max_events_per_batch);
    ~PulseBatcher();

    void Start();
    void Stop();

    // Host events
    void AddProcessEvent(const ProcessEvent& event);
    void AddFileEvent(const FileEvent& event);
    void AddNetworkEvent(const NetworkEvent& event);

    // Network analyzer events
    void AddTcpEvent(const TcpConnectionEvent& event);
    void AddUdpEvent(const UdpEndpointEvent& event);
    void AddDnsEvent(const DnsQueryEvent& event);

    // Consumers: block until a batch is ready (returns false on timeout / stop)
    bool GetNextHostBatch(HostBatch& batch, int timeout_ms = -1);
    bool GetNextNetworkBatch(NetworkBatch& batch, int timeout_ms = -1);

    bool IsRunning() const { return running_; }
    size_t GetEventsLastBatch() const { return last_batch_size_.load(); }

    void SetAlertPolicy(const AlertPolicyConfig& policy);
    void FlushBothBatches();

private:
    std::string agent_id_;
    int         interval_seconds_;
    int         max_events_per_batch_;

    std::atomic<bool> running_{ false };
    uint64_t          sequence_number_{ 0 };

    // Host accumulator
    HostBatch             current_host_batch_;
    mutable std::mutex    host_batch_mutex_;
    std::vector<HostBatch> ready_host_batches_;
    std::mutex            host_ready_mutex_;
    std::condition_variable host_ready_cv_;

    // Network accumulator
    NetworkBatch             current_net_batch_;
    mutable std::mutex       net_batch_mutex_;
    std::vector<NetworkBatch> ready_net_batches_;
    std::mutex               net_ready_mutex_;
    std::condition_variable  net_ready_cv_;

    std::unique_ptr<std::thread> batching_thread_;
    std::chrono::system_clock::time_point last_batch_time_;
    std::atomic<size_t> last_batch_size_{ 0 };

    AlertPolicyConfig alert_policy_;
    mutable std::mutex alert_policy_mutex_;

    void BatchingLoop();
    bool ShouldFlush() const;
};

} // namespace pulse
