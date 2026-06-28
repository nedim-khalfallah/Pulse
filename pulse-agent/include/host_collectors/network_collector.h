#pragma once

#include "telemetry.h"
#include <atomic>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace pulse {

/**
 * NetworkCollector (host side) — uses GetExtendedTcpTable / GetExtendedUdpTable
 * from iphlpapi to snapshot active TCP/UDP connections and associate them with
 * processes.  Produces NetworkEvent records for the HOST batch.
 *
 * No Npcap, no raw sockets.
 */
class NetworkCollector {
public:
    NetworkCollector();
    ~NetworkCollector();

    void Start(int polling_interval_seconds = 5, int max_pending_events = 10000);
    void Stop();
    bool IsRunning() const { return running_; }

    std::vector<NetworkEvent> GetEvents();

private:
    std::atomic<bool> running_{ false };
    int polling_interval_seconds_{ 5 };
    int max_pending_events_{ 10000 };

    std::unique_ptr<std::thread> poll_thread_;

    mutable std::mutex        events_mutex_;
    std::vector<NetworkEvent> pending_events_;

    void PollLoop();
    void SnapshotConnections();
};

} // namespace pulse
