#pragma once

#include "telemetry.h"
#include <atomic>
#include <mutex>
#include <thread>
#include <vector>

namespace pulse {

/**
 * UdpAnalyzer — polls GetExtendedUdpTable (iphlpapi) on a configurable
 * interval to enumerate local UDP endpoints with PID association.
 * Produces UdpEndpointEvent records for the NETWORK batch.
 *
 * No Npcap, no raw sockets.
 */
class UdpAnalyzer {
public:
    UdpAnalyzer();
    ~UdpAnalyzer();

    void Start(int polling_interval_seconds = 5, int max_pending_events = 10000);
    void Stop();
    bool IsRunning() const { return running_; }

    std::vector<UdpEndpointEvent> GetEvents();

private:
    std::atomic<bool> running_{ false };
    int polling_interval_seconds_{ 5 };
    int max_pending_events_{ 10000 };
    std::unique_ptr<std::thread> poll_thread_;

    mutable std::mutex             events_mutex_;
    std::vector<UdpEndpointEvent>  pending_events_;

    void PollLoop();
    void SnapshotUdpEndpoints();
};

} // namespace pulse
