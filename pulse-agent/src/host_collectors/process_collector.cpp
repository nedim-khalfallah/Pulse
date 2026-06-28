#include "host_collectors/process_collector.h"
#include "service.h"
#include <iostream>
#include <vector>
#include <string>
#include <chrono>

#include <windows.h>
#include <winevt.h>
#include <ntsecapi.h>

#pragma comment(lib, "wevtapi.lib")

#ifdef PROCESS_CREATE
#undef PROCESS_CREATE
#endif
#ifdef PROCESS_TERMINATE
#undef PROCESS_TERMINATE
#endif

#include <bcrypt.h>
#include <wintrust.h>
#include <softpub.h>
#include <winver.h>
#include <fstream>

#pragma comment(lib, "bcrypt.lib")
#pragma comment(lib, "wintrust.lib")
#pragma comment(lib, "version.lib")

namespace pulse {

static std::string CalculateFileSHA256(const std::string& file_path) {
    if (file_path.empty()) return "";

    BCRYPT_ALG_HANDLE alg = nullptr;
    if (BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA256_ALGORITHM, nullptr, 0) != 0)
        return "";

    DWORD hash_obj_size = 0, result = 0;
    if (BCryptGetProperty(alg, BCRYPT_OBJECT_LENGTH,
                          reinterpret_cast<PUCHAR>(&hash_obj_size), sizeof(DWORD), &result, 0) != 0) {
        BCryptCloseAlgorithmProvider(alg, 0);
        return "";
    }

    std::vector<BYTE> hash_obj(hash_obj_size);
    BCRYPT_HASH_HANDLE hash_h = nullptr;
    if (BCryptCreateHash(alg, &hash_h, hash_obj.data(), hash_obj_size, nullptr, 0, 0) != 0) {
        BCryptCloseAlgorithmProvider(alg, 0);
        return "";
    }

    std::ifstream f(file_path, std::ios::binary);
    if (!f.is_open()) {
        BCryptDestroyHash(hash_h);
        BCryptCloseAlgorithmProvider(alg, 0);
        return "";
    }

    char buf[65536];
    while (f.read(buf, sizeof(buf)) || f.gcount() > 0) {
        BCryptHashData(hash_h, reinterpret_cast<PUCHAR>(buf),
                       static_cast<ULONG>(f.gcount()), 0);
    }

    BYTE digest[32]{};
    BCryptFinishHash(hash_h, digest, sizeof(digest), 0);
    BCryptDestroyHash(hash_h);
    BCryptCloseAlgorithmProvider(alg, 0);

    char hex[65]{};
    for (int i = 0; i < 32; ++i) {
        sprintf_s(hex + i * 2, 3, "%02x", digest[i]);
    }
    return std::string(hex);
}

static bool IsFileSignatureValid(const std::string& file_path) {
    if (file_path.empty()) return false;
    
    std::wstring wpath(file_path.begin(), file_path.end());
    
    WINTRUST_FILE_INFO fileInfo{};
    fileInfo.cbStruct = sizeof(fileInfo);
    fileInfo.pcwszFilePath = wpath.c_str();
    
    WINTRUST_DATA trustData{};
    trustData.cbStruct = sizeof(trustData);
    trustData.dwUIChoice = WTD_UI_NONE;
    trustData.fdwRevocationChecks = WTD_REVOCATION_CHECK_CHAIN_EXCLUDE_ROOT;
    trustData.dwUnionChoice = WTD_CHOICE_FILE;
    trustData.pFile = &fileInfo;
    trustData.dwStateAction = WTD_STATEACTION_VERIFY;
    
    GUID policyGUID = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    LONG status = WinVerifyTrust(nullptr, &policyGUID, &trustData);
    
    trustData.dwStateAction = WTD_STATEACTION_CLOSE;
    WinVerifyTrust(nullptr, &policyGUID, &trustData);
    
    return status == ERROR_SUCCESS;
}

static std::string GetFileCompanyName(const std::string& file_path) {
    DWORD dummy = 0;
    DWORD size = GetFileVersionInfoSizeA(file_path.c_str(), &dummy);
    if (size == 0) return "";

    std::vector<BYTE> data(size);
    if (!GetFileVersionInfoA(file_path.c_str(), 0, size, data.data())) return "";

    struct LANGANDCODEPAGE {
        WORD wLanguage;
        WORD wCodePage;
    } *lpTranslate;
    UINT cbTranslate = 0;

    if (!VerQueryValueA(data.data(), "\\VarFileInfo\\Translation", (LPVOID*)&lpTranslate, &cbTranslate))
        return "";

    for (unsigned int i = 0; i < (cbTranslate / sizeof(struct LANGANDCODEPAGE)); i++) {
        char subBlock[50];
        sprintf_s(subBlock, sizeof(subBlock), "\\StringFileInfo\\%04x%04x\\CompanyName",
                  lpTranslate[i].wLanguage, lpTranslate[i].wCodePage);
        
        char* companyName = nullptr;
        UINT len = 0;
        if (VerQueryValueA(data.data(), subBlock, (LPVOID*)&companyName, &len) && len > 0 && companyName != nullptr) {
            return std::string(companyName);
        }
    }
    return "";
}

static std::string WStringToString(const std::wstring& wstr) {
    if (wstr.empty()) return "";
    int sz = WideCharToMultiByte(CP_UTF8, 0, wstr.c_str(), static_cast<int>(wstr.length()), nullptr, 0, nullptr, nullptr);
    if (sz <= 0) return "";
    std::string str(sz, 0);
    WideCharToMultiByte(CP_UTF8, 0, wstr.c_str(), static_cast<int>(wstr.length()), &str[0], sz, nullptr, nullptr);
    return str;
}

static std::wstring GetStringVal(const EVT_VARIANT& var) {
    if (var.Type == EvtVarTypeString && var.StringVal != nullptr) {
        return var.StringVal;
    }
    return L"";
}

static uint32_t GetHexVal(const EVT_VARIANT& var) {
    if (var.Type == EvtVarTypeString && var.StringVal != nullptr) {
        try {
            return static_cast<uint32_t>(std::wcstoul(var.StringVal, nullptr, 16));
        } catch (...) {
            return 0;
        }
    }
    if (var.Type == EvtVarTypeSizeT) return static_cast<uint32_t>(var.SizeTVal);
    if (var.Type == EvtVarTypeUInt32) return var.UInt32Val;
    if (var.Type == EvtVarTypeUInt64) return static_cast<uint32_t>(var.UInt64Val);
    return 0;
}

static std::wstring GetSafeStringVal(PEVT_VARIANT pValues, DWORD count, DWORD index) {
    if (index >= count) return L"";
    return GetStringVal(pValues[index]);
}

static uint32_t GetSafeHexVal(PEVT_VARIANT pValues, DWORD count, DWORD index) {
    if (index >= count) return 0;
    return GetHexVal(pValues[index]);
}

static void HandleSubscriptionEvent(ProcessCollector* collector, EVT_HANDLE hEvent) {
    EVT_HANDLE hContext = NULL;
    DWORD dwBufferUsed = 0;
    DWORD dwPropertyCount = 0;

    LPCWSTR ppPaths[] = {
        L"Event/System/EventID",                         // 0
        L"Event/EventData/Data[@Name='NewProcessName']", // 1
        L"Event/EventData/Data[@Name='CommandLine']",    // 2
        L"Event/EventData/Data[@Name='SubjectUserName']",// 3
        L"Event/EventData/Data[@Name='NewProcessId']",   // 4
        L"Event/EventData/Data[@Name='ProcessId']",      // 5
        L"Event/EventData/Data[@Name='ProcessName']"     // 6
    };

    hContext = EvtCreateRenderContext(7, ppPaths, EvtRenderContextValues);
    if (!hContext) {
        WindowsService::LogError("[ProcessCollector] EvtCreateRenderContext failed");
        return;
    }

    EvtRender(hContext, hEvent, EvtRenderEventValues, 0, NULL, &dwBufferUsed, &dwPropertyCount);
    if (GetLastError() == ERROR_INSUFFICIENT_BUFFER) {
        std::vector<BYTE> buffer(dwBufferUsed);
        if (EvtRender(hContext, hEvent, EvtRenderEventValues, (DWORD)buffer.size(), buffer.data(), &dwBufferUsed, &dwPropertyCount)) {
            PEVT_VARIANT pRenderedValues = reinterpret_cast<PEVT_VARIANT>(buffer.data());
            
            uint16_t eventId = 0;
            if (dwPropertyCount > 0) {
                if (pRenderedValues[0].Type == EvtVarTypeUInt16) {
                    eventId = pRenderedValues[0].UInt16Val;
                } else if (pRenderedValues[0].Type == EvtVarTypeUInt32) {
                    eventId = static_cast<uint16_t>(pRenderedValues[0].UInt32Val);
                } else if (pRenderedValues[0].Type == EvtVarTypeInt32) {
                    eventId = static_cast<uint16_t>(pRenderedValues[0].Int32Val);
                } else {
                    WindowsService::LogWarning("[ProcessCollector] Unexpected EventID Type: " + std::to_string(pRenderedValues[0].Type));
                }
            }

            WindowsService::LogInfo("[ProcessCollector] Received event ID: " + std::to_string(eventId));

            if (eventId == 4688 || eventId == 4689) {
                ProcessEvent ev{};
                ev.timestamp = std::chrono::system_clock::now();
                ev.type = (eventId == 4688) ? HostEventType::HOST_PROCESS_CREATE : HostEventType::HOST_PROCESS_TERMINATE;

                if (eventId == 4688) {
                    std::wstring wExePath = GetSafeStringVal(pRenderedValues, dwPropertyCount, 1);
                    std::wstring wCmdLine = GetSafeStringVal(pRenderedValues, dwPropertyCount, 2);
                    std::wstring wUsername = GetSafeStringVal(pRenderedValues, dwPropertyCount, 3);
                    
                    ev.executable_path = WStringToString(wExePath);
                    ev.command_line = WStringToString(wCmdLine);
                    ev.username = WStringToString(wUsername);
                    ev.process_id = GetSafeHexVal(pRenderedValues, dwPropertyCount, 4);
                    ev.parent_process_id = GetSafeHexVal(pRenderedValues, dwPropertyCount, 5);
                    
                    WindowsService::LogInfo("[ProcessCollector] Process Create: " + ev.executable_path + " cmd: " + ev.command_line);
                } else if (eventId == 4689) {
                    std::wstring wExePath = GetSafeStringVal(pRenderedValues, dwPropertyCount, 6);
                    std::wstring wUsername = GetSafeStringVal(pRenderedValues, dwPropertyCount, 3);

                    ev.executable_path = WStringToString(wExePath);
                    ev.username = WStringToString(wUsername);
                    ev.process_id = GetSafeHexVal(pRenderedValues, dwPropertyCount, 5);
                    
                    WindowsService::LogInfo("[ProcessCollector] Process Terminate: " + ev.executable_path);
                }

                collector->EnqueueEvent(ev);
            }
        } else {
            WindowsService::LogError("[ProcessCollector] EvtRender failed: " + std::to_string(GetLastError()));
        }
    } else {
        WindowsService::LogError("[ProcessCollector] EvtRender size query failed: " + std::to_string(GetLastError()));
    }

    if (hContext) EvtClose(hContext);
}

static bool IsProcessTrackingEnabled() {
    GUID subcat = { 0x0cce922b, 0x69ae, 0x11d9, { 0xbe, 0xd3, 0x50, 0x50, 0x54, 0x50, 0x30, 0x30 } };
    PAUDIT_POLICY_INFORMATION pPolicy = nullptr;
    if (AuditQuerySystemPolicy(&subcat, 1, &pPolicy)) {
        bool enabled = false;
        if (pPolicy) {
            if (pPolicy->AuditingInformation & 1) { // 1 = SUCCESS
                enabled = true;
            }
            AuditFree(pPolicy);
        }
        return enabled;
    } else {
        WindowsService::LogWarning("[ProcessCollector] AuditQuerySystemPolicy failed with error: " + std::to_string(GetLastError()));
    }
    return false;
}

ProcessCollector::ProcessCollector() = default;
ProcessCollector::~ProcessCollector() { Stop(); }

void ProcessCollector::Start() {
    if (running_) return;

    if (!IsProcessTrackingEnabled()) {
        WindowsService::LogWarning("[ProcessCollector] Audit Process Creation is disabled. Collector is DEGRADED.");
        status_ = "degraded";
        return;
    }

    running_ = true;

    // Spawn background worker thread
    worker_thread_ = std::make_unique<std::thread>(&ProcessCollector::WorkerLoop, this);

    subscription_ = EvtSubscribe(
        NULL,
        NULL,
        L"Security",
        L"Event/System[EventID=4688 or EventID=4689]",
        NULL,
        this,
        [](EVT_SUBSCRIBE_NOTIFY_ACTION action, PVOID pContext, EVT_HANDLE hEvent) -> DWORD {
            if (action == EvtSubscribeActionDeliver) {
                auto* collector = static_cast<ProcessCollector*>(pContext);
                HandleSubscriptionEvent(collector, hEvent);
            }
            return ERROR_SUCCESS;
        },
        EvtSubscribeToFutureEvents
    );

    if (!subscription_) {
        WindowsService::LogError("[ProcessCollector] EvtSubscribe failed: " + std::to_string(GetLastError()));
        running_ = false;
        
        // Terminate worker thread
        queue_cv_.notify_all();
        if (worker_thread_ && worker_thread_->joinable()) {
            worker_thread_->join();
        }
        worker_thread_.reset();

        status_ = "degraded";
        return;
    }

    status_ = "running";
}

void ProcessCollector::Stop() {
    if (!running_) return;
    running_ = false;
    status_ = "stopped";

    if (subscription_) {
        EvtClose(static_cast<EVT_HANDLE>(subscription_));
        subscription_ = nullptr;
    }

    // Wake up and stop worker thread
    queue_cv_.notify_all();
    if (worker_thread_ && worker_thread_->joinable()) {
        worker_thread_->join();
    }
    worker_thread_.reset();

    // Clear queues
    std::lock_guard<std::mutex> lock(queue_mutex_);
    queue_.clear();
}

std::vector<ProcessEvent> ProcessCollector::GetEvents() {
    std::lock_guard<std::mutex> lk(events_mutex_);
    return std::exchange(pending_events_, {});
}

void ProcessCollector::OnProcessEvent(const ProcessEvent& ev) {
    std::lock_guard<std::mutex> lk(events_mutex_);
    pending_events_.push_back(ev);
}

void ProcessCollector::EnqueueEvent(const ProcessEvent& ev) {
    {
        std::lock_guard<std::mutex> lock(queue_mutex_);
        queue_.push_back(ev);
    }
    queue_cv_.notify_one();
}

void ProcessCollector::WorkerLoop() {
    while (running_) {
        ProcessEvent ev;
        {
            std::unique_lock<std::mutex> lock(queue_mutex_);
            queue_cv_.wait(lock, [this]() { return !queue_.empty() || !running_; });
            if (!running_ && queue_.empty()) {
                break;
            }
            ev = std::move(queue_.front());
            queue_.erase(queue_.begin());
        }

        if (ev.type == HostEventType::HOST_PROCESS_CREATE) {
            ev.process_hash = CalculateFileSHA256(ev.executable_path);
            ev.process_signature_valid = IsFileSignatureValid(ev.executable_path);
            ev.process_publisher = GetFileCompanyName(ev.executable_path);
            
            WindowsService::LogInfo("[ProcessCollector] Background worker processed hash for: " + ev.executable_path + " hash: " + ev.process_hash);
        }

        OnProcessEvent(ev);
    }
}

} // namespace pulse
