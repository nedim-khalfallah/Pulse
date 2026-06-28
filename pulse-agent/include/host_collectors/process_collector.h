#pragma once

#include "telemetry.h"
#include <atomic>
#include <mutex>
#include <thread>
#include <vector>
#include <condition_variable>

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
    std::string GetStatusString() const { return status_.load(); }

    // Drain the internal event queue — called by the collection loop
    std::vector<ProcessEvent> GetEvents();
    void OnProcessEvent(const ProcessEvent& ev);
    void EnqueueEvent(const ProcessEvent& ev);

private:
    void WorkerLoop();

    std::atomic<bool>         running_{ false };
    std::atomic<const char*>  status_{ "stopped" };
    void*                     subscription_{ nullptr };

    mutable std::mutex        events_mutex_;
    std::vector<ProcessEvent> pending_events_;

    std::mutex                queue_mutex_;
    std::condition_variable   queue_cv_;
    std::vector<ProcessEvent> queue_;
    std::unique_ptr<std::thread> worker_thread_;
};

} // namespace pulse
