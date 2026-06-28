#include "network_analyzers/dns_collector.h"
#include "service.h"
#include <iostream>
#include <string>
#include <cmath>
#include <map>
#include <algorithm>
#include <vector>

// ETW headers
#include <evntrace.h>
#include <evntcons.h>
#include <tdh.h>

#pragma comment(lib, "tdh.lib")

namespace pulse {

// ETW session name
static constexpr LPCWSTR DNS_ETW_SESSION = L"PulseAgentDnsCollector";

// Microsoft-Windows-DNS-Client GUID
// {1C95126E-7EEA-49A9-A3FE-A378B03DDB4D}
static const GUID DNS_CLIENT_GUID =
    { 0x1c95126e, 0x7eea, 0x49a9,
      { 0xa3, 0xfe, 0xa3, 0x78, 0xb0, 0x3d, 0xdb, 0x4d } };

struct DnsEtwCtx {
    DnsCollector* collector;
};

// Helper: read a wide-string TDH property by name
static std::string ReadWideProperty(PEVENT_RECORD rec, LPCWSTR prop_name) {
    PROPERTY_DATA_DESCRIPTOR desc{};
    desc.PropertyName = reinterpret_cast<ULONGLONG>(prop_name);
    desc.ArrayIndex   = ULONG_MAX;

    DWORD sz = 0;
    if (TdhGetPropertySize(rec, 0, nullptr, 1, &desc, &sz) != ERROR_SUCCESS || sz == 0)
        return {};

    std::vector<BYTE> buf(sz);
    if (TdhGetProperty(rec, 0, nullptr, 1, &desc, sz, buf.data()) != ERROR_SUCCESS)
        return {};

    auto* ws = reinterpret_cast<WCHAR*>(buf.data());
    int n = WideCharToMultiByte(CP_UTF8, 0, ws, -1, nullptr, 0, nullptr, nullptr);
    std::string result(n, '\0');
    WideCharToMultiByte(CP_UTF8, 0, ws, -1, result.data(), n, nullptr, nullptr);
    if (!result.empty() && result.back() == '\0') result.pop_back();
    return result;
}

static double CalculateShannonEntropy(const std::string& input) {
    if (input.empty()) return 0.0;
    std::map<char, int> freq;
    for (char c : input) {
        freq[c]++;
    }
    double entropy = 0.0;
    double len = static_cast<double>(input.length());
    for (auto const& [c, count] : freq) {
        double p = static_cast<double>(count) / len;
        entropy -= p * std::log2(p);
    }
    return entropy;
}

static bool IsWhitelistedDomain(const std::string& domain) {
    std::string lower = domain;
    std::transform(lower.begin(), lower.end(), lower.begin(), ::tolower);

    static const std::vector<std::string> whitelist = {
        ".microsoft.com",
        ".windows.com",
        ".live.com",
        ".office.com",
        ".office365.com",
        ".skype.com",
        ".outlook.com",
        ".azure.com",
        ".microsoftonline.com",
        ".akadns.net",
        ".google.com",
        ".gstatic.com",
        ".googleapis.com",
        ".googleusercontent.com",
        ".youtube.com",
        ".ytimg.com",
        ".amazonaws.com",
        ".aws.amazon.com",
        ".cloudflare.com",
        ".akamai.net",
        ".akamaihd.net",
        ".akamaized.net",
        ".fastly.net",
        ".cloudfront.net"
    };

    for (const auto& suffix : whitelist) {
        if (lower == suffix.substr(1) || (lower.size() > suffix.size() && lower.compare(lower.size() - suffix.size(), suffix.size(), suffix) == 0)) {
            return true;
        }
    }
    return false;
}

static VOID WINAPI DnsEtwCallback(PEVENT_RECORD record) {
    if (!record || !record->UserContext) return;
    auto* ctx = static_cast<DnsEtwCtx*>(record->UserContext);

    // Event ID 3006 = DNS query / response (DNS-Client provider)
    // Event ID 3008 = DNS response received
    USHORT id = record->EventHeader.EventDescriptor.Id;
    if (id != 3006 && id != 3008) return;

    DnsQueryEvent ev{};
    ev.timestamp_ms    = static_cast<uint64_t>(
        record->EventHeader.TimeStamp.QuadPart / 10000); // 100ns → ms
    ev.query_name  = ReadWideProperty(record, L"QueryName");
    ev.query_type  = ReadWideProperty(record, L"QueryType");
    ev.protocol    = "DNS";

    std::string server_list = ReadWideProperty(record, L"ServerList");
    if (!server_list.empty()) {
        size_t semi = server_list.find(';');
        if (semi != std::string::npos) {
            ev.dst_ip = server_list.substr(0, semi);
        } else {
            ev.dst_ip = server_list;
        }
    }

    // Upgraded DNS tunneling detection heuristic
    if (!ev.query_name.empty() && !IsWhitelistedDomain(ev.query_name)) {
        if (ev.query_name.size() > 128) {
            ev.is_suspicious = true;
            ev.details = "Possible DNS tunneling: unusually long query name (" + std::to_string(ev.query_name.size()) + " chars)";
        } else if (ev.query_name.size() >= 32) {
            // Parse labels to isolate subdomains
            std::vector<std::string> labels;
            size_t start = 0;
            while (true) {
                size_t dot = ev.query_name.find('.', start);
                if (dot == std::string::npos) {
                    labels.push_back(ev.query_name.substr(start));
                    break;
                }
                labels.push_back(ev.query_name.substr(start, dot - start));
                start = dot + 1;
            }

            if (labels.size() >= 3) {
                std::string subdomain = "";
                for (size_t i = 0; i < labels.size() - 2; ++i) {
                    if (!subdomain.empty()) subdomain += ".";
                    subdomain += labels[i];
                }
                if (subdomain.size() >= 16) {
                    double entropy = CalculateShannonEntropy(subdomain);
                    if (entropy > 4.5) {
                        ev.is_suspicious = true;
                        ev.details = "Possible DNS tunneling: high subdomain entropy (" + std::to_string(entropy) + ")";
                    }
                }
            }
        }
    }

    ctx->collector->OnDnsEvent(ev);
}

// ── DnsCollector ──────────────────────────────────────────────────────────────

DnsCollector::DnsCollector()  = default;
DnsCollector::~DnsCollector() { Stop(); }

void DnsCollector::Start() {
    if (running_) return;

    DWORD props_sz = sizeof(EVENT_TRACE_PROPERTIES) + sizeof(WCHAR) * 1024;
    auto* props = reinterpret_cast<EVENT_TRACE_PROPERTIES*>(new BYTE[props_sz]{});
    props->Wnode.BufferSize = props_sz;
    props->Wnode.Flags      = WNODE_FLAG_TRACED_GUID;
    props->LogFileMode      = EVENT_TRACE_REAL_TIME_MODE;
    props->LoggerNameOffset = sizeof(EVENT_TRACE_PROPERTIES);

    TRACEHANDLE session = 0;
    ULONG rc = StartTraceW(&session, DNS_ETW_SESSION, props);
    if (rc == ERROR_ALREADY_EXISTS) {
        ControlTraceW(0, DNS_ETW_SESSION, props, EVENT_TRACE_CONTROL_STOP);
        rc = StartTraceW(&session, DNS_ETW_SESSION, props);
    }

    if (rc != ERROR_SUCCESS) {
        WindowsService::LogError("[DnsCollector] StartTrace failed: " + std::to_string(rc));
        delete[] reinterpret_cast<BYTE*>(props);
        status_ = "degraded";
        return;
    }

    EnableTraceEx2(session, &DNS_CLIENT_GUID,
                   EVENT_CONTROL_CODE_ENABLE_PROVIDER,
                   TRACE_LEVEL_INFORMATION, 0, 0, 0, nullptr);

    delete[] reinterpret_cast<BYTE*>(props);

    running_ = true;
    status_ = "running";
    etw_thread_ = std::make_unique<std::thread>(&DnsCollector::EtwLoop, this);
}

void DnsCollector::Stop() {
    if (!running_) return;
    running_ = false;
    status_ = "stopped";

    // Stop ETW session to unblock ProcessTrace()
    DWORD sz = sizeof(EVENT_TRACE_PROPERTIES) + sizeof(WCHAR) * 1024;
    auto* props = reinterpret_cast<EVENT_TRACE_PROPERTIES*>(new BYTE[sz]{});
    props->Wnode.BufferSize = sz;
    ControlTraceW(0, DNS_ETW_SESSION, props, EVENT_TRACE_CONTROL_STOP);
    delete[] reinterpret_cast<BYTE*>(props);

    if (etw_thread_ && etw_thread_->joinable()) etw_thread_->join();
}

std::vector<DnsQueryEvent> DnsCollector::GetEvents() {
    std::lock_guard<std::mutex> lk(events_mutex_);
    return std::exchange(pending_events_, {});
}

void DnsCollector::EtwLoop() {
    DnsEtwCtx ctx{ this };
    EVENT_TRACE_LOGFILEW logfile{};
    logfile.LoggerName          = const_cast<LPWSTR>(DNS_ETW_SESSION);
    logfile.ProcessTraceMode    = PROCESS_TRACE_MODE_REAL_TIME | PROCESS_TRACE_MODE_EVENT_RECORD;
    logfile.EventRecordCallback = DnsEtwCallback;
    logfile.Context             = &ctx;

    TRACEHANDLE consumer = OpenTraceW(&logfile);
    if (consumer == INVALID_PROCESSTRACE_HANDLE) {
        status_ = "degraded";
        running_ = false;
        return;
    }

    ProcessTrace(&consumer, 1, nullptr, nullptr);
    CloseTrace(consumer);
}

void DnsCollector::OnDnsEvent(const DnsQueryEvent& ev) {
    std::lock_guard<std::mutex> lk(events_mutex_);
    pending_events_.push_back(ev);
}

} // namespace pulse
