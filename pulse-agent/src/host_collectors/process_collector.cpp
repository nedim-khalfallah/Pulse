#include "host_collectors/process_collector.h"
#include "service.h"
#include <iostream>
#include <vector>
#include <string>
#include <chrono>

#include <windows.h>
#include <winevt.h>

#pragma comment(lib, "wevtapi.lib")

#ifdef PROCESS_CREATE
#undef PROCESS_CREATE
#endif
#ifdef PROCESS_TERMINATE
#undef PROCESS_TERMINATE
#endif

namespace pulse {

static std::string WStringToString(const std::wstring& wstr) {
    if (wstr.empty()) return "";
    int sz = WideCharToMultiByte(CP_UTF8, 0, wstr.c_str(), -1, nullptr, 0, nullptr, nullptr);
    if (sz <= 1) return "";
    std::string str(sz - 1, 0);
    WideCharToMultiByte(CP_UTF8, 0, wstr.c_str(), -1, &str[0], sz, nullptr, nullptr);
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

static void HandleSubscriptionEvent(ProcessCollector* collector, EVT_HANDLE hEvent) {
    EVT_HANDLE hContext = NULL;
    DWORD dwBufferSize = 0;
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
                    std::wstring wExePath = GetStringVal(pRenderedValues[1]);
                    std::wstring wCmdLine = GetStringVal(pRenderedValues[2]);
                    std::wstring wUsername = GetStringVal(pRenderedValues[3]);
                    
                    ev.executable_path = WStringToString(wExePath);
                    ev.command_line = WStringToString(wCmdLine);
                    ev.username = WStringToString(wUsername);
                    ev.process_id = GetHexVal(pRenderedValues[4]);
                    ev.parent_process_id = GetHexVal(pRenderedValues[5]);
                    
                    WindowsService::LogInfo("[ProcessCollector] Process Create: " + ev.executable_path + " cmd: " + ev.command_line);
                } else if (eventId == 4689) {
                    std::wstring wExePath = GetStringVal(pRenderedValues[6]);
                    std::wstring wUsername = GetStringVal(pRenderedValues[3]);

                    ev.executable_path = WStringToString(wExePath);
                    ev.username = WStringToString(wUsername);
                    ev.process_id = GetHexVal(pRenderedValues[5]);
                    
                    WindowsService::LogInfo("[ProcessCollector] Process Terminate: " + ev.executable_path);
                }

                collector->OnProcessEvent(ev);
            }
        } else {
            WindowsService::LogError("[ProcessCollector] EvtRender failed: " + std::to_string(GetLastError()));
        }
    } else {
        WindowsService::LogError("[ProcessCollector] EvtRender size query failed: " + std::to_string(GetLastError()));
    }

    if (hContext) EvtClose(hContext);
}

ProcessCollector::ProcessCollector() = default;
ProcessCollector::~ProcessCollector() { Stop(); }

void ProcessCollector::Start() {
    if (running_) return;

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
        return;
    }

    running_ = true;
}

void ProcessCollector::Stop() {
    if (!running_) return;
    running_ = false;

    if (subscription_) {
        EvtClose(static_cast<EVT_HANDLE>(subscription_));
        subscription_ = nullptr;
    }
}

std::vector<ProcessEvent> ProcessCollector::GetEvents() {
    std::lock_guard<std::mutex> lk(events_mutex_);
    return std::exchange(pending_events_, {});
}

void ProcessCollector::OnProcessEvent(const ProcessEvent& ev) {
    std::lock_guard<std::mutex> lk(events_mutex_);
    pending_events_.push_back(ev);
}

} // namespace pulse
