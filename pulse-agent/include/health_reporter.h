#pragma once

#include <string>
#include <unordered_map>
#include <Windows.h>

namespace pulse {

class HealthReporter {
public:
    HealthReporter();
    ~HealthReporter();

    double GetCpuPercent();
    double GetMemoryMb();
    bool GetWatchdogAlive(HANDLE watchdog_handle, DWORD watchdog_pid);

private:
    ULONGLONG last_system_time_;
    ULONGLONG last_process_time_;
    int num_processors_;
};

} // namespace pulse
