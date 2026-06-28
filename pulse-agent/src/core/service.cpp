#include "service.h"
#include <atomic>
#include <iostream>
#include <sstream>
#include <fstream>
#include <thread>
#include <mutex>
#include <filesystem>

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

static std::mutex g_log_mutex;
static std::ofstream g_log_file;
static std::string g_log_file_path;
static std::string g_log_level = "WARNING";
static bool g_log_to_file = true;
static int g_log_max_size_mb = 10;
static int g_log_max_files = 5;

static int LogLevelToInt(const std::string& level) {
    if (level == "DEBUG") return 0;
    if (level == "INFO") return 1;
    if (level == "WARNING") return 2;
    if (level == "ERROR") return 3;
    return 1;
}

static int MessageTypeToLogLevel(WORD type) {
    if (type == EVENTLOG_ERROR_TYPE) return 3;
    if (type == EVENTLOG_WARNING_TYPE) return 2;
    return 1;
}

static void RotateLogs() {
    if (g_log_file.is_open()) {
        g_log_file.close();
    }

    for (int i = g_log_max_files - 1; i >= 1; --i) {
        std::string old_name = g_log_file_path + "." + std::to_string(i);
        std::string new_name = g_log_file_path + "." + std::to_string(i + 1);
        if (std::filesystem::exists(old_name)) {
            std::error_code ec;
            std::filesystem::rename(old_name, new_name, ec);
        }
    }

    std::string backup_1 = g_log_file_path + ".1";
    if (std::filesystem::exists(g_log_file_path)) {
        std::error_code ec;
        std::filesystem::rename(g_log_file_path, backup_1, ec);
    }

    g_log_file.open(g_log_file_path, std::ios::app);
}

static void WriteEventLog(WORD type, const std::string& message) {
    // 1. Write to Event Log
    HANDLE h = RegisterEventSourceA(nullptr, "PulseAgent");
    if (h) {
        const char* arr[] = { message.c_str() };
        ReportEventA(h, type, 0, 0, nullptr, 1, 0, arr, nullptr);
        DeregisterEventSource(h);
    }

    // Filter by configured log level
    if (MessageTypeToLogLevel(type) < LogLevelToInt(g_log_level)) {
        return;
    }

    // 2. Write to File Log
    if (!g_log_to_file) return;

    std::lock_guard<std::mutex> lock(g_log_mutex);
    
    if (!g_log_file_path.empty() && !g_log_file.is_open()) {
        try {
            std::filesystem::path p(g_log_file_path);
            std::filesystem::create_directories(p.parent_path());
            g_log_file.open(g_log_file_path, std::ios::app);
        } catch (...) {}
    }

    if (!g_log_file.is_open()) {
        std::string fallback_path = "C:\\ProgramData\\MediteraSec\\Pulse\\agent.log";
        try {
            std::filesystem::path p(fallback_path);
            std::filesystem::create_directories(p.parent_path());
            g_log_file.open(fallback_path, std::ios::app);
        } catch (...) {}
    }

    if (g_log_file.is_open()) {
        g_log_file.seekp(0, std::ios::end);
        long long current_size = g_log_file.tellp();
        if (current_size >= static_cast<long long>(g_log_max_size_mb) * 1024 * 1024) {
            RotateLogs();
        }

        if (type == EVENTLOG_ERROR_TYPE) g_log_file << "[ERROR] ";
        else if (type == EVENTLOG_WARNING_TYPE) g_log_file << "[WARN] ";
        else g_log_file << "[INFO] ";
        g_log_file << message << "\n";
        g_log_file.flush();
    }
}

void WindowsService::LogInfo   (const std::string& m) { WriteEventLog(EVENTLOG_INFORMATION_TYPE, m); }
void WindowsService::LogWarning(const std::string& m) { WriteEventLog(EVENTLOG_WARNING_TYPE, m); }
void WindowsService::LogError  (const std::string& m) { WriteEventLog(EVENTLOG_ERROR_TYPE, m); }

void WindowsService::InitializeLogger(const std::string& log_file_path,
                                     const std::string& level,
                                     bool log_to_file,
                                     int max_file_size_mb,
                                     int max_files) {
    std::lock_guard<std::mutex> lock(g_log_mutex);
    if (g_log_file.is_open()) {
        g_log_file.close();
    }
    g_log_file_path = log_file_path;
    g_log_level = level;
    g_log_to_file = log_to_file;
    g_log_max_size_mb = max_file_size_mb;
    g_log_max_files = max_files;

    try {
        std::filesystem::path p(g_log_file_path);
        std::filesystem::create_directories(p.parent_path());
        g_log_file.open(g_log_file_path, std::ios::app);
    } catch (...) {}
}

void WindowsService::ShutdownLogger() {
    std::lock_guard<std::mutex> lock(g_log_mutex);
    if (g_log_file.is_open()) {
        g_log_file.close();
    }
}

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

void WindowsService::StopService() {
    ReportStatus(SERVICE_STOP_PENDING, NO_ERROR, 30000);
    if (stop_func_) stop_func_();
    if (shutdown_evt_) {
        SetEvent(shutdown_evt_);
    }
    ReportStatus(SERVICE_STOPPED, NO_ERROR, 0);
    LogInfo("PulseAgent stopped");
}

void WINAPI WindowsService::ServiceCtrlHandler(DWORD ctrl) {
    if (!instance_) return;
    switch (ctrl) {
    case SERVICE_CONTROL_STOP:
    case SERVICE_CONTROL_SHUTDOWN:
        instance_->StopService();
        break;
    case SERVICE_CONTROL_INTERROGATE:
    default:
        break;
    }
}

} // namespace pulse
