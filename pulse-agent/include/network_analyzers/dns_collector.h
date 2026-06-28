#pragma once

#include "telemetry.h"
#include <atomic>
#include <mutex>
#include <thread>
#include <vector>

namespace pulse {

/**
 * DnsCollector — subscribes to the ETW provider
 * "Microsoft-Windows-DNS-Client" (GUID {1c95126e-7eea-49a9-a3fe-a378b03ddb4d})
 * to capture DNS queries and responses at the system level.
 *
 * No Npcap, no raw sockets — pure ETW, zero kernel driver requirement.
 * Produces DnsQueryEvent records for the NETWORK batch.
 */
class DnsCollector {
public:
    DnsCollector();
    ~DnsCollector();

    void Start();
    void Stop();
    bool IsRunning() const { return running_; }
    std::string GetStatusString() const { return status_.load(); }

    std::vector<DnsQueryEvent> GetEvents();
    void OnDnsEvent(const DnsQueryEvent& ev);

private:
    std::atomic<bool> running_{ false };
    std::atomic<const char*> status_{ "stopped" };
    std::unique_ptr<std::thread> etw_thread_;

    mutable std::mutex         events_mutex_;
    std::vector<DnsQueryEvent> pending_events_;

    void EtwLoop();
};

} // namespace pulse
