#include "health_reporter.h"
#include <psapi.h>

#pragma comment(lib, "psapi.lib")

namespace pulse {

static ULONGLONG FtToU64(const FILETIME& ft) {
    return (((ULONGLONG)ft.dwHighDateTime) << 32) | ft.dwLowDateTime;
}

HealthReporter::HealthReporter()
    : last_system_time_(0), last_process_time_(0), num_processors_(-1) {
    SYSTEM_INFO sys_info;
    GetSystemInfo(&sys_info);
    num_processors_ = (sys_info.dwNumberOfProcessors > 0) ? sys_info.dwNumberOfProcessors : 1;
}

HealthReporter::~HealthReporter() {}

double HealthReporter::GetCpuPercent() {
    FILETIME now, creation_time, exit_time, kernel_time, user_time;
    GetSystemTimeAsFileTime(&now);

    if (!GetProcessTimes(GetCurrentProcess(), &creation_time, &exit_time, &kernel_time, &user_time)) {
        return 0.0;
    }

    ULONGLONG system_time = FtToU64(now);
    ULONGLONG process_time = FtToU64(kernel_time) + FtToU64(user_time);

    double percent = 0.0;
    if (last_system_time_ > 0 && system_time > last_system_time_) {
        ULONGLONG system_delta = system_time - last_system_time_;
        ULONGLONG process_delta = process_time - last_process_time_;
        if (system_delta > 0) {
            percent = (double)(process_delta * 100) / (double)system_delta;
            percent /= num_processors_;
        }
    }

    last_system_time_ = system_time;
    last_process_time_ = process_time;

    return percent;
}

double HealthReporter::GetMemoryMb() {
    PROCESS_MEMORY_COUNTERS pmc;
    if (GetProcessMemoryInfo(GetCurrentProcess(), &pmc, sizeof(pmc))) {
        return (double)pmc.WorkingSetSize / (1024.0 * 1024.0);
    }
    return 0.0;
}

bool HealthReporter::GetWatchdogAlive(HANDLE watchdog_handle, DWORD watchdog_pid) {
    if (watchdog_handle != nullptr && watchdog_handle != INVALID_HANDLE_VALUE) {
        DWORD exit_code = 0;
        if (GetExitCodeProcess(watchdog_handle, &exit_code)) {
            return exit_code == STILL_ACTIVE;
        }
    }
    if (watchdog_pid > 0) {
        HANDLE h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, watchdog_pid);
        if (h != nullptr) {
            DWORD exit_code = 0;
            bool active = false;
            if (GetExitCodeProcess(h, &exit_code)) {
                active = (exit_code == STILL_ACTIVE);
            }
            CloseHandle(h);
            return active;
        }
    }
    return false;
}

} // namespace pulse
