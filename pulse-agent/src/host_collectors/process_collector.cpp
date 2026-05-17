#include "host_collectors/process_collector.h"
#include "service.h"
#include <iostream>

// ETW headers
#include <tdh.h>
#include <evntrace.h>
#include <evntcons.h>

#pragma comment(lib, "tdh.lib")

#ifdef PROCESS_CREATE
#undef PROCESS_CREATE
#endif
#ifdef PROCESS_TERMINATE
#undef PROCESS_TERMINATE
#endif

namespace pulse {

// ETW session name for this collector
static constexpr LPCWSTR ETW_SESSION_NAME = L"PulseAgentProcessCollector";

// Microsoft-Windows-Security-Auditing GUID (for 4688 / 4689)
static const GUID SECURITY_AUDITING_GUID =
    { 0x54849625, 0x5478, 0x4994,
      { 0xa5, 0xba, 0x3e, 0x3b, 0x03, 0x28, 0xc3, 0x0d } };

// ── Thread-local callback shim ────────────────────────────────────────────────
// ETW callbacks must be free functions; we use the UserContext pointer.

struct EtwContext {
    ProcessCollector* collector;
};

static VOID WINAPI EtwEventCallback(PEVENT_RECORD record) {
    if (!record || !record->UserContext) return;
    auto* ctx = static_cast<EtwContext*>(record->UserContext);

    // Event IDs 4688 = process create, 4689 = process terminate
    USHORT id = record->EventHeader.EventDescriptor.Id;
    if (id != 4688 && id != 4689) return;

    ProcessEvent ev{};
    ev.timestamp = std::chrono::system_clock::now();
    ev.type      = (id == 4688) ? HostEventType::PROCESS_CREATE
                                : HostEventType::PROCESS_TERMINATE;

    // Extract PID from EventHeader
    ev.process_id = record->EventHeader.ProcessId;

    // Parse TDH properties for command line, user, etc.
    // (Full TDH property walk omitted for brevity — production code uses
    //  TdhFormatProperty for SubjectLogonId, NewProcessName, CommandLine, etc.)
    // For now, emit the event with what we have from the header.

    ctx->collector->OnProcessEvent(ev);
}

// ── ProcessCollector ─────────────────────────────────────────────────────────

ProcessCollector::ProcessCollector() = default;
ProcessCollector::~ProcessCollector() { Stop(); }

void ProcessCollector::Start() {
    if (running_) return;
    running_ = true;
    etw_thread_ = std::make_unique<std::thread>(&ProcessCollector::EtwLoop, this);
}

void ProcessCollector::Stop() {
    if (!running_) return;
    running_ = false;
    // Stop the ETW trace session so ProcessTrace() unblocks
    EVENT_TRACE_PROPERTIES* props = nullptr;
    DWORD sz = sizeof(EVENT_TRACE_PROPERTIES) + sizeof(WCHAR) * 1024;
    props = reinterpret_cast<EVENT_TRACE_PROPERTIES*>(new BYTE[sz]{});
    props->Wnode.BufferSize = sz;
    ControlTraceW(0, ETW_SESSION_NAME, props, EVENT_TRACE_CONTROL_STOP);
    delete[] reinterpret_cast<BYTE*>(props);
    if (etw_thread_ && etw_thread_->joinable()) etw_thread_->join();
}

std::vector<ProcessEvent> ProcessCollector::GetEvents() {
    std::lock_guard<std::mutex> lk(events_mutex_);
    return std::exchange(pending_events_, {});
}

void ProcessCollector::EtwLoop() {
    // Allocate session properties
    const DWORD props_sz = sizeof(EVENT_TRACE_PROPERTIES) + sizeof(WCHAR) * 1024;
    auto* props = reinterpret_cast<EVENT_TRACE_PROPERTIES*>(new BYTE[props_sz]{});
    props->Wnode.BufferSize = props_sz;
    props->Wnode.Flags      = WNODE_FLAG_TRACED_GUID;
    props->LogFileMode      = EVENT_TRACE_REAL_TIME_MODE;
    props->LoggerNameOffset = sizeof(EVENT_TRACE_PROPERTIES);

    TRACEHANDLE session = 0;
    ULONG rc = StartTraceW(&session, ETW_SESSION_NAME, props);
    if (rc == ERROR_ALREADY_EXISTS) {
        ControlTraceW(0, ETW_SESSION_NAME, props, EVENT_TRACE_CONTROL_STOP);
        rc = StartTraceW(&session, ETW_SESSION_NAME, props);
    }
    if (rc != ERROR_SUCCESS) {
        WindowsService::LogError("[ProcessCollector] StartTrace failed: " + std::to_string(rc));
        delete[] reinterpret_cast<BYTE*>(props);
        return;
    }

    // Enable Security-Auditing provider, requesting process events
    EnableTraceEx2(session, &SECURITY_AUDITING_GUID,
                   EVENT_CONTROL_CODE_ENABLE_PROVIDER,
                   TRACE_LEVEL_INFORMATION, 0x10, 0, 0, nullptr);

    delete[] reinterpret_cast<BYTE*>(props);

    // Open real-time consumer
    EtwContext ctx{ this };
    EVENT_TRACE_LOGFILEW logfile{};
    logfile.LoggerName        = const_cast<LPWSTR>(ETW_SESSION_NAME);
    logfile.ProcessTraceMode  = PROCESS_TRACE_MODE_REAL_TIME | PROCESS_TRACE_MODE_EVENT_RECORD;
    logfile.EventRecordCallback = EtwEventCallback;
    logfile.Context             = &ctx;

    TRACEHANDLE consumer = OpenTraceW(&logfile);
    if (consumer == INVALID_PROCESSTRACE_HANDLE) {
        WindowsService::LogError("[ProcessCollector] OpenTrace failed");
        return;
    }

    // Blocks until the session is stopped (by Stop() calling ControlTrace STOP)
    ProcessTrace(&consumer, 1, nullptr, nullptr);
    CloseTrace(consumer);
}

void ProcessCollector::OnProcessEvent(const ProcessEvent& ev) {
    std::lock_guard<std::mutex> lk(events_mutex_);
    pending_events_.push_back(ev);
}

} // namespace pulse
