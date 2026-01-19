#pragma once

#include <Windows.h>
#include <functional>
#include <string>


namespace vetraguard {

// Windows Service wrapper
class WindowsService {
public:
  WindowsService(const std::string &service_name,
                 const std::string &display_name);
  ~WindowsService();

  // Install service
  static bool Install(const std::string &service_name,
                      const std::string &display_name,
                      const std::string &executable_path);

  // Uninstall service
  static bool Uninstall(const std::string &service_name);

  // Run as service (blocks until service stops)
  bool Run(std::function<void()> start_func, std::function<void()> stop_func);

  // Report service status
  void ReportStatus(DWORD current_state, DWORD exit_code = NO_ERROR,
                    DWORD wait_hint = 0);

  // Log messages to Windows Event Log
  void LogInfo(const std::string &message);
  void LogWarning(const std::string &message);
  void LogError(const std::string &message);

private:
  static void WINAPI ServiceMain(DWORD argc, LPSTR *argv);
  static void WINAPI ServiceCtrlHandler(DWORD ctrl_code);

  std::string service_name_;
  std::string display_name_;

  SERVICE_STATUS service_status_;
  SERVICE_STATUS_HANDLE service_status_handle_;

  std::function<void()> start_func_;
  std::function<void()> stop_func_;

  static WindowsService *instance_;
};

} // namespace vetraguard
