#include "service.h"

#define WIN32_LEAN_AND_MEAN
#include <Windows.h>

#include <iostream>
#include <sstream>

namespace vetraguard {

// Static instance pointer
WindowsService *WindowsService::instance_ = nullptr;

WindowsService::WindowsService(const std::string &service_name,
                               const std::string &display_name)
    : service_name_(service_name), display_name_(display_name),
      service_status_handle_(nullptr) {

  service_status_.dwServiceType = SERVICE_WIN32_OWN_PROCESS;
  service_status_.dwCurrentState = SERVICE_STOPPED;
  service_status_.dwControlsAccepted =
      SERVICE_ACCEPT_STOP | SERVICE_ACCEPT_SHUTDOWN;
  service_status_.dwWin32ExitCode = NO_ERROR;
  service_status_.dwServiceSpecificExitCode = 0;
  service_status_.dwCheckPoint = 0;
  service_status_.dwWaitHint = 0;

  instance_ = this;
}

WindowsService::~WindowsService() { instance_ = nullptr; }

bool WindowsService::Install(const std::string &service_name,
                             const std::string &display_name,
                             const std::string &executable_path) {
  SC_HANDLE sc_manager =
      OpenSCManagerA(nullptr, nullptr, SC_MANAGER_CREATE_SERVICE);
  if (sc_manager == nullptr) {
    std::cerr << "Failed to open SC Manager. Error: " << GetLastError()
              << std::endl;
    return false;
  }

  SC_HANDLE service = CreateServiceA(
      sc_manager, service_name.c_str(), display_name.c_str(),
      SERVICE_ALL_ACCESS, SERVICE_WIN32_OWN_PROCESS, SERVICE_AUTO_START,
      SERVICE_ERROR_NORMAL, executable_path.c_str(), nullptr, nullptr, nullptr,
      nullptr, nullptr);

  if (service == nullptr) {
    DWORD error = GetLastError();
    if (error == ERROR_SERVICE_EXISTS) {
      std::cout << "Service already exists." << std::endl;
    } else {
      std::cerr << "Failed to create service. Error: " << error << std::endl;
    }
    CloseServiceHandle(sc_manager);
    return false;
  }

  std::cout << "Service installed successfully." << std::endl;

  CloseServiceHandle(service);
  CloseServiceHandle(sc_manager);
  return true;
}

bool WindowsService::Uninstall(const std::string &service_name) {
  SC_HANDLE sc_manager = OpenSCManagerA(nullptr, nullptr, SC_MANAGER_CONNECT);
  if (sc_manager == nullptr) {
    std::cerr << "Failed to open SC Manager. Error: " << GetLastError()
              << std::endl;
    return false;
  }

  SC_HANDLE service =
      OpenServiceA(sc_manager, service_name.c_str(), SERVICE_STOP | DELETE);
  if (service == nullptr) {
    std::cerr << "Failed to open service. Error: " << GetLastError()
              << std::endl;
    CloseServiceHandle(sc_manager);
    return false;
  }

  // Try to stop the service
  SERVICE_STATUS status;
  ControlService(service, SERVICE_CONTROL_STOP, &status);

  // Delete the service
  if (!DeleteService(service)) {
    std::cerr << "Failed to delete service. Error: " << GetLastError()
              << std::endl;
    CloseServiceHandle(service);
    CloseServiceHandle(sc_manager);
    return false;
  }

  std::cout << "Service uninstalled successfully." << std::endl;

  CloseServiceHandle(service);
  CloseServiceHandle(sc_manager);
  return true;
}

bool WindowsService::Run(std::function<void()> start_func,
                         std::function<void()> stop_func) {
  start_func_ = start_func;
  stop_func_ = stop_func;

  SERVICE_TABLE_ENTRYA service_table[] = {
      {const_cast<char *>(service_name_.c_str()), ServiceMain},
      {nullptr, nullptr}};

  if (!StartServiceCtrlDispatcherA(service_table)) {
    DWORD error = GetLastError();
    if (error == ERROR_FAILED_SERVICE_CONTROLLER_CONNECT) {
      std::cerr
          << "Not running as a service. Use --console for standalone mode."
          << std::endl;
    } else {
      std::cerr << "StartServiceCtrlDispatcher failed. Error: " << error
                << std::endl;
    }
    return false;
  }

  return true;
}

void WindowsService::ReportStatus(DWORD current_state, DWORD exit_code,
                                  DWORD wait_hint) {
  service_status_.dwCurrentState = current_state;
  service_status_.dwWin32ExitCode = exit_code;
  service_status_.dwWaitHint = wait_hint;

  if (current_state == SERVICE_START_PENDING) {
    service_status_.dwControlsAccepted = 0;
  } else {
    service_status_.dwControlsAccepted =
        SERVICE_ACCEPT_STOP | SERVICE_ACCEPT_SHUTDOWN;
  }

  if (current_state == SERVICE_RUNNING || current_state == SERVICE_STOPPED) {
    service_status_.dwCheckPoint = 0;
  } else {
    service_status_.dwCheckPoint++;
  }

  SetServiceStatus(service_status_handle_, &service_status_);
}

void WindowsService::LogInfo(const std::string &message) {
  std::cout << "[INFO] " << message << std::endl;
  // TODO: Write to Windows Event Log
}

void WindowsService::LogWarning(const std::string &message) {
  std::cout << "[WARNING] " << message << std::endl;
  // TODO: Write to Windows Event Log
}

void WindowsService::LogError(const std::string &message) {
  std::cerr << "[ERROR] " << message << std::endl;
  // TODO: Write to Windows Event Log
}

void WINAPI WindowsService::ServiceMain(DWORD argc, LPSTR *argv) {
  if (instance_ == nullptr) {
    return;
  }

  instance_->service_status_handle_ = RegisterServiceCtrlHandlerA(
      instance_->service_name_.c_str(), ServiceCtrlHandler);

  if (instance_->service_status_handle_ == nullptr) {
    return;
  }

  instance_->ReportStatus(SERVICE_START_PENDING, NO_ERROR, 3000);

  // Start the service
  if (instance_->start_func_) {
    instance_->start_func_();
  }

  instance_->ReportStatus(SERVICE_RUNNING, NO_ERROR, 0);
  instance_->LogInfo("Service started successfully");
}

void WINAPI WindowsService::ServiceCtrlHandler(DWORD ctrl_code) {
  if (instance_ == nullptr) {
    return;
  }

  switch (ctrl_code) {
  case SERVICE_CONTROL_STOP:
  case SERVICE_CONTROL_SHUTDOWN:
    instance_->ReportStatus(SERVICE_STOP_PENDING, NO_ERROR, 3000);

    if (instance_->stop_func_) {
      instance_->stop_func_();
    }

    instance_->ReportStatus(SERVICE_STOPPED, NO_ERROR, 0);
    instance_->LogInfo("Service stopped");
    break;

  case SERVICE_CONTROL_INTERROGATE:
    break;

  default:
    break;
  }
}

} // namespace vetraguard
