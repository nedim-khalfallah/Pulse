#include <windows.h>
#include <string>
#include <iostream>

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
    Sleep(1000);

    while (true) {
        HANDLE hProcess = OpenProcess(SYNCHRONIZE | PROCESS_TERMINATE, FALSE, pid);
        if (hProcess == nullptr || hProcess == INVALID_HANDLE_VALUE) {
            std::cerr << "[Watchdog] Failed to open process handle for PID: " << pid << "\n";
            // Wait and try again or exit if agent path is empty
            Sleep(2000);
            continue;
        }

        std::cout << "[Watchdog] Monitoring PulseAgent PID: " << pid << "\n";
        
        DWORD waitResult = WaitForSingleObject(hProcess, INFINITE);
        DWORD exitCode = 0;
        bool isCleanExit = false;
        if (waitResult == WAIT_OBJECT_0) {
            if (GetExitCodeProcess(hProcess, &exitCode)) {
                if (exitCode == 0) {
                    isCleanExit = true;
                }
            }
        }
        CloseHandle(hProcess);

        if (waitResult == WAIT_OBJECT_0) {
            if (isCleanExit) {
                std::cout << "[Watchdog] PulseAgent exited gracefully (exit code 0). Watchdog exiting.\n";
                break;
            }
            std::cout << "[Watchdog] PulseAgent PID " << pid << " terminated with code " << exitCode << ". Restarting...\n";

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
                Sleep(5000); // Wait before retrying
            }
        } else {
            std::cerr << "[Watchdog] Wait failed or was interrupted. Error: " << GetLastError() << "\n";
            Sleep(2000);
        }
    }

    return 0;
}
