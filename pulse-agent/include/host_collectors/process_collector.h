#pragma once

#include "telemetry.h"
#include <atomic>
#include <mutex>
#include <thread>
#include <vector>

namespace pulse {

/**
 * ProcessCollector — subscribes to ETW Microsoft-Windows-Security-Auditing
 * (Event IDs 4688 / 4689) for process create/terminate events.
 * Also hooks ETW Microsoft-Windows-Kernel-Process for lower-level events.
 */
class ProcessCollector {
public:
    ProcessCollector();
    ~ProcessCollector();

    void Start();
    void Stop();
    bool IsRunning() const { return running_; }

    // Drain the internal event queue — called by the collection loop
    std::vector<ProcessEvent> GetEvents();

private:
    std::atomic<bool>         running_{ false };
    std::unique_ptr<std::thread> etw_thread_;

    mutable std::mutex        events_mutex_;
    std::vector<ProcessEvent> pending_events_;

    void EtwLoop();
    void OnProcessEvent(const ProcessEvent& ev);
};

} // namespace pulse
