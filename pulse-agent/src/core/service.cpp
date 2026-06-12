#include "service.h"
#include <atomic>
#include <iostream>
#include <sstream>
#include <fstream>
#include <thread>

namespace pulse {

WindowsService* WindowsService::instance_ = nullptr;

WindowsService::WindowsService(const std::string& service_name,
                               const std::string& display_name)
    : service_name_(service_name), display_name_(display_name) {

    service_status_.dwServiceType             = SERVICE_WIN32_OWN_PROCESS;
    service_status_.dwCurrentState            = SERVICE_STOPPED;
    service_status_.dwControlsAccepted        = SERVICE_ACCEPT_STOP | SERVICE_ACCEPT_SHUTDOWN;
    service_status_.dwWin32ExitCode           = NO_ERROR;
    service_status_.dwServiceSpecificExitCode = 0;
    service_status_.dwCheckPoint              = 0;
    service_status_.dwWaitHint               = 0;

    shutdown_evt_ = CreateEventA(nullptr, TRUE, FALSE, nullptr);
    instance_ = this;
}

WindowsService::~WindowsService() {
    if (shutdown_evt_) {
        CloseHandle(shutdown_evt_);
        shutdown_evt_ = nullptr;
    }
    instance_ = nullptr;
}

bool WindowsService::Run(std::function<void()> start_func,
                         std::function<void()> stop_func) {
    start_func_ = start_func;
    stop_func_  = stop_func;

    SERVICE_TABLE_ENTRYA table[] = {
        { const_cast<char*>(service_name_.c_str()), ServiceMain },
        { nullptr, nullptr }
    };

    if (!StartServiceCtrlDispatcherA(table)) {
        DWORD err = GetLastError();
        if (err == ERROR_FAILED_SERVICE_CONTROLLER_CONNECT)
            std::cerr << "[Service] Not running as a Windows service. Use --console.\n";
        else
            std::cerr << "[Service] StartServiceCtrlDispatcher failed: " << err << "\n";
        return false;
    }
    return true;
}

bool WindowsService::Install(const std::string& service_name,
                             const std::string& display_name,
                             const std::string& executable_path) {
    SC_HANDLE scm = OpenSCManagerA(nullptr, nullptr, SC_MANAGER_CREATE_SERVICE);
    if (!scm) { std::cerr << "[Service] OpenSCManager failed: " << GetLastError() << "\n"; return false; }

    SC_HANDLE svc = CreateServiceA(
        scm, service_name.c_str(), display_name.c_str(),
        SERVICE_ALL_ACCESS, SERVICE_WIN32_OWN_PROCESS,
        SERVICE_AUTO_START, SERVICE_ERROR_NORMAL,
        executable_path.c_str(),
        nullptr, nullptr, nullptr, nullptr, nullptr);

    if (!svc) {
        DWORD err = GetLastError();
        if (err == ERROR_SERVICE_EXISTS)
            std::cout << "[Service] Service already installed.\n";
        else
            std::cerr << "[Service] CreateService failed: " << err << "\n";
        CloseServiceHandle(scm);
        return err == ERROR_SERVICE_EXISTS;
    }

    // Set description
    SERVICE_DESCRIPTIONA desc{};
    std::string desc_str = "MediteraSec Pulse unified security agent";
    desc.lpDescription   = const_cast<char*>(desc_str.c_str());
    ChangeServiceConfig2A(svc, SERVICE_CONFIG_DESCRIPTION, &desc);

    std::cout << "[Service] PulseAgent installed successfully.\n";
    CloseServiceHandle(svc);
    CloseServiceHandle(scm);
    return true;
}

bool WindowsService::Uninstall(const std::string& service_name) {
    SC_HANDLE scm = OpenSCManagerA(nullptr, nullptr, SC_MANAGER_CONNECT);
    if (!scm) { std::cerr << "[Service] OpenSCManager failed: " << GetLastError() << "\n"; return false; }

    SC_HANDLE svc = OpenServiceA(scm, service_name.c_str(), SERVICE_STOP | DELETE);
    if (!svc) {
        std::cerr << "[Service] OpenService failed: " << GetLastError() << "\n";
        CloseServiceHandle(scm);
        return false;
    }

    SERVICE_STATUS status{};
    ControlService(svc, SERVICE_CONTROL_STOP, &status);

    bool ok = DeleteService(svc) != 0;
    if (!ok) std::cerr << "[Service] DeleteService failed: " << GetLastError() << "\n";
    else     std::cout << "[Service] PulseAgent uninstalled.\n";

    CloseServiceHandle(svc);
    CloseServiceHandle(scm);
    return ok;
}

void WindowsService::ReportStatus(DWORD state, DWORD exit_code, DWORD wait_hint) {
    service_status_.dwCurrentState  = state;
    service_status_.dwWin32ExitCode = exit_code;
    service_status_.dwWaitHint     = wait_hint;
    service_status_.dwControlsAccepted =
        (state == SERVICE_START_PENDING) ? 0
                                         : SERVICE_ACCEPT_STOP | SERVICE_ACCEPT_SHUTDOWN;
    if (state == SERVICE_RUNNING || state == SERVICE_STOPPED)
        service_status_.dwCheckPoint = 0;
    else
        ++service_status_.dwCheckPoint;
    SetServiceStatus(service_status_handle_, &service_status_);
}

// ── Logging to Windows Event Log ─────────────────────────────────────────────

static void WriteEventLog(WORD type, const std::string& message) {
    // 1. Write to Event Log
    HANDLE h = RegisterEventSourceA(nullptr, "PulseAgent");
    if (h) {
        const char* arr[] = { message.c_str() };
        ReportEventA(h, type, 0, 0, nullptr, 1, 0, arr, nullptr);
        DeregisterEventSource(h);
    }

    // 2. Write to File Log
    std::ofstream f("C:\\ProgramData\\MediteraSec\\Pulse\\agent.log", std::ios::app);
    if (f.is_open()) {
        if (type == EVENTLOG_ERROR_TYPE) f << "[ERROR] ";
        else if (type == EVENTLOG_WARNING_TYPE) f << "[WARN] ";
        else f << "[INFO] ";
        f << message << "\n";
        f.close();
    }
}

void WindowsService::LogInfo   (const std::string& m) { WriteEventLog(EVENTLOG_INFORMATION_TYPE, m); }
void WindowsService::LogWarning(const std::string& m) { WriteEventLog(EVENTLOG_WARNING_TYPE, m); }
void WindowsService::LogError  (const std::string& m) { WriteEventLog(EVENTLOG_ERROR_TYPE, m); }

// ── SCM callbacks (must be static WINAPI) ────────────────────────────────────

void WINAPI WindowsService::ServiceMain(DWORD, LPSTR*) {
    if (!instance_) return;

    instance_->service_status_handle_ = RegisterServiceCtrlHandlerA(
        instance_->service_name_.c_str(), ServiceCtrlHandler);
    if (!instance_->service_status_handle_) return;

    // Report START_PENDING with a generous wait hint.
    // Bump checkpoint every few seconds so SCM doesn't time us out during
    // the MQTT connect / ETW setup / honey-token deployment phase.
    instance_->ReportStatus(SERVICE_START_PENDING, NO_ERROR, 60000);

    // Launch agent on a background thread so this SCM thread stays responsive.
    std::atomic<bool> startDone{ false };
    std::thread startThread([&startDone]() {
        if (instance_->start_func_) instance_->start_func_();
        startDone = true;
    });

    // Keep sending START_PENDING while initialization is in progress.
    while (!startDone) {
        Sleep(4000);  // every 4 s, well within the 60-s window
        if (!startDone) {
            instance_->ReportStatus(SERVICE_START_PENDING, NO_ERROR, 60000);
        }
    }
    startThread.join();

    instance_->ReportStatus(SERVICE_RUNNING, NO_ERROR, 0);
    LogInfo("PulseAgent started");

    if (instance_->shutdown_evt_) {
        WaitForSingleObject(instance_->shutdown_evt_, INFINITE);
    }
}

void WINAPI WindowsService::ServiceCtrlHandler(DWORD ctrl) {
    if (!instance_) return;
    switch (ctrl) {
    case SERVICE_CONTROL_STOP:
    case SERVICE_CONTROL_SHUTDOWN:
        instance_->ReportStatus(SERVICE_STOP_PENDING, NO_ERROR, 30000);
        if (instance_->stop_func_) instance_->stop_func_();
        
        if (instance_->shutdown_evt_) {
            SetEvent(instance_->shutdown_evt_);
        }
        
        instance_->ReportStatus(SERVICE_STOPPED, NO_ERROR, 0);
        LogInfo("PulseAgent stopped");
        break;
    case SERVICE_CONTROL_INTERROGATE:
    default:
        break;
    }
}

} // namespace pulse
