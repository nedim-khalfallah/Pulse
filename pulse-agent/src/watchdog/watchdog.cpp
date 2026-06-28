#include <windows.h>
#include <string>
#include <iostream>

// Backoff delays in milliseconds for consecutive restarts
static const DWORD kRestartDelays[] = { 5000, 10000, 20000, 30000 };
static const int   kMaxRestartDelays = 4;
// After this many ms of stable uptime, reset the failure counter
static const DWORD kStableUptimeMs = 5 * 60 * 1000; // 5 minutes

int main(int argc, char* argv[]) {
    // Expected arguments: pulse-watchdog.exe --monitor <AgentPID> <AgentPath>
    if (argc < 4) {
        std::cerr << "Usage: pulse-watchdog.exe --monitor <AgentPID> <AgentPath>\n";
        return 1;
    }

    std::string mode = argv[1];
    if (mode != "--monitor") {
        std::cerr << "Invalid mode: " << mode << "\n";
        return 1;
    }

    DWORD pid = std::stoul(argv[2]);
    std::string agentPath = argv[3];

    // Wait a brief moment to let startup stabilize
    Sleep(2000);

    int consecutiveFailures = 0;

    while (true) {
        HANDLE hProcess = OpenProcess(SYNCHRONIZE | PROCESS_TERMINATE, FALSE, pid);
        if (hProcess == nullptr || hProcess == INVALID_HANDLE_VALUE) {
            std::cerr << "[Watchdog] Failed to open process handle for PID: " << pid << "\n";
            Sleep(2000);
            continue;
        }

        std::cout << "[Watchdog] Monitoring PulseAgent PID: " << pid << "\n";

        // Record start time to measure uptime
        ULONGLONG monitorStart = GetTickCount64();

        DWORD waitResult = WaitForSingleObject(hProcess, INFINITE);
        DWORD exitCode = 0;
        bool isCleanExit = false;
        ULONGLONG uptimeMs = GetTickCount64() - monitorStart;

        if (waitResult == WAIT_OBJECT_0) {
            if (GetExitCodeProcess(hProcess, &exitCode)) {
                isCleanExit = (exitCode == 0);
            }
        }
        CloseHandle(hProcess);

        if (waitResult == WAIT_OBJECT_0) {
            if (isCleanExit) {
                std::cout << "[Watchdog] PulseAgent exited gracefully (exit code 0). Watchdog exiting.\n";
                break;
            }

            // Reset failure counter if the agent ran stably for a while
            if (uptimeMs >= kStableUptimeMs) {
                consecutiveFailures = 0;
            } else {
                consecutiveFailures++;
            }

            // Calculate backoff delay
            int delayIdx = consecutiveFailures - 1;
            if (delayIdx < 0) delayIdx = 0;
            if (delayIdx >= kMaxRestartDelays) delayIdx = kMaxRestartDelays - 1;
            DWORD delayMs = kRestartDelays[delayIdx];

            std::cout << "[Watchdog] PulseAgent PID " << pid << " terminated with code " << exitCode
                      << " (uptime " << uptimeMs / 1000 << "s, failures=" << consecutiveFailures
                      << "). Waiting " << delayMs / 1000 << "s before restart...\n";

            Sleep(delayMs);

            // Check for the single-instance mutex — if agent came back on its own (service restart),
            // don't spawn a duplicate.
            HANDLE hMutex = OpenMutexA(SYNCHRONIZE, FALSE, "Global\\PulseAgentSingleInstance");
            if (hMutex != nullptr) {
                CloseHandle(hMutex);
                std::cout << "[Watchdog] PulseAgent single-instance mutex is held; another instance is running. Not restarting.\n";
                // Update pid to the running process (we can't easily get it here, so just exit watchdog)
                // The running agent will spawn its own watchdog.
                break;
            }

            STARTUPINFOA si{};
            si.cb = sizeof(si);
            PROCESS_INFORMATION pi{};
            std::string cmd = "\"" + agentPath + "\" --restarted-by-watchdog " + std::to_string(GetCurrentProcessId());

            BOOL success = CreateProcessA(
                nullptr,
                const_cast<char*>(cmd.c_str()),
                nullptr,
                nullptr,
                FALSE,
                CREATE_NO_WINDOW,
                nullptr,
                nullptr,
                &si,
                &pi
            );

            if (success) {
                pid = pi.dwProcessId;
                std::cout << "[Watchdog] PulseAgent restarted. New PID: " << pid << "\n";
                CloseHandle(pi.hProcess);
                CloseHandle(pi.hThread);
            } else {
                std::cerr << "[Watchdog] Failed to restart PulseAgent. Error: " << GetLastError() << "\n";
                Sleep(5000);
            }
        } else {
            std::cerr << "[Watchdog] Wait failed or was interrupted. Error: " << GetLastError() << "\n";
            Sleep(2000);
        }
    }

    return 0;
}
