#pragma once

#define WIN32_LEAN_AND_MEAN
#include <Windows.h>
#include <functional>
#include <string>

namespace pulse {

/**
 * WindowsService — identical harness to the existing sensors but renamed
 * PulseAgent. Supports --install / --uninstall / --console / --update flags.
 */
class WindowsService {
public:
    WindowsService(const std::string& service_name,
                   const std::string& display_name);
    ~WindowsService();

    // Service lifecycle
    bool Run(std::function<void()> start_func,
             std::function<void()> stop_func);

    // SCM install/uninstall (static — called before Run)
    static bool Install(const std::string& service_name,
                        const std::string& display_name,
                        const std::string& executable_path);
    static bool Uninstall(const std::string& service_name);

    // Logging (writes to Windows Event Log under source "PulseAgent")
    static void LogInfo   (const std::string& message);
    static void LogWarning(const std::string& message);
    static void LogError  (const std::string& message);

private:
    std::string service_name_;
    std::string display_name_;

    SERVICE_STATUS        service_status_{};
    SERVICE_STATUS_HANDLE service_status_handle_{ nullptr };
    HANDLE                shutdown_evt_{ nullptr };

    std::function<void()> start_func_;
    std::function<void()> stop_func_;

    void ReportStatus(DWORD current_state, DWORD exit_code = NO_ERROR,
                      DWORD wait_hint = 0);

    static void WINAPI ServiceMain(DWORD argc, LPSTR* argv);
    static void WINAPI ServiceCtrlHandler(DWORD ctrl_code);

    static WindowsService* instance_;
};

} // namespace pulse
