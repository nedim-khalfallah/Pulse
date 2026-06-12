#pragma once

#include "telemetry.h"
#include <atomic>
#include <mutex>
#include <thread>
#include <vector>
#include <map>
#include <string>

namespace pulse {

struct FlowStats {
    uint64_t start_time_ms;
    uint64_t last_seen_ms;
    uint64_t src_bytes_start = 0;
    uint64_t dst_bytes_start = 0;
    uint32_t src_pkts_start = 0;
    uint32_t dst_pkts_start = 0;
};

/**
 * TcpAnalyzer — polls GetExtendedTcpTable (iphlpapi) on a configurable
 * interval to enumerate active TCP connections with PID association.
 * Produces TcpConnectionEvent records for the NETWORK batch.
 *
 * No Npcap, no raw sockets.
 */
class TcpAnalyzer {
public:
    TcpAnalyzer();
    ~TcpAnalyzer();

    void Start(int polling_interval_seconds = 5);
    void Stop();
    bool IsRunning() const { return running_; }

    std::vector<TcpConnectionEvent> GetEvents();

private:
    std::atomic<bool> running_{ false };
    int polling_interval_seconds_{ 5 };
    std::unique_ptr<std::thread> poll_thread_;

    mutable std::mutex              events_mutex_;
    std::vector<TcpConnectionEvent> pending_events_;
    std::map<std::string, FlowStats> active_flows_;

    void PollLoop();
    void SnapshotTcpConnections();
};

} // namespace pulse
