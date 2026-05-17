#pragma once

#include "telemetry.h"
#include <atomic>
#include <mutex>
#include <thread>
#include <vector>

namespace pulse {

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

    void PollLoop();
    void SnapshotTcpConnections();
};

} // namespace pulse
