#define WIN32_LEAN_AND_MEAN
#define _WINSOCKAPI_
#include "network_analyzers/udp_analyzer.h"
#include "service.h"
#include <windows.h>
#include <winsock2.h>
#include <ws2tcpip.h>
#include <iphlpapi.h>
#include <psapi.h>
#include <thread>

#pragma comment(lib, "iphlpapi.lib")
#pragma comment(lib, "ws2_32.lib")
#pragma comment(lib, "psapi.lib")

namespace pulse {

static std::string Ipv4Str(DWORD addr) {
    in_addr a{}; a.S_un.S_addr = addr;
    char buf[INET_ADDRSTRLEN]{};
    inet_ntop(AF_INET, &a, buf, sizeof(buf));
    return std::string(buf);
}

static std::string ProcessName(DWORD pid) {
    HANDLE h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (!h) return "";
    char path[MAX_PATH]{};
    DWORD sz = sizeof(path);
    QueryFullProcessImageNameA(h, 0, path, &sz);
    CloseHandle(h);
    std::string s(path);
    auto pos = s.rfind('\\');
    return pos == std::string::npos ? s : s.substr(pos + 1);
}

// ── UdpAnalyzer ───────────────────────────────────────────────────────────────

UdpAnalyzer::UdpAnalyzer()  = default;
UdpAnalyzer::~UdpAnalyzer() { Stop(); }

void UdpAnalyzer::Start(int interval_sec, int max_pending_events) {
    if (running_) return;
    polling_interval_seconds_ = interval_sec;
    max_pending_events_ = max_pending_events;
    running_ = true;
    poll_thread_ = std::make_unique<std::thread>(&UdpAnalyzer::PollLoop, this);
}

void UdpAnalyzer::Stop() {
    if (!running_) return;
    running_ = false;
    if (poll_thread_ && poll_thread_->joinable()) poll_thread_->join();
}

std::vector<UdpEndpointEvent> UdpAnalyzer::GetEvents() {
    std::lock_guard<std::mutex> lk(events_mutex_);
    return std::exchange(pending_events_, {});
}

void UdpAnalyzer::PollLoop() {
    while (running_) {
        SnapshotUdpEndpoints();
        for (int i = 0; i < polling_interval_seconds_ * 10 && running_; ++i)
            std::this_thread::sleep_for(std::chrono::milliseconds(100));
    }
}

void UdpAnalyzer::SnapshotUdpEndpoints() {
    DWORD sz = 0;
    GetExtendedUdpTable(nullptr, &sz, FALSE, AF_INET, UDP_TABLE_OWNER_PID, 0);
    std::vector<BYTE> buf(sz);
    if (GetExtendedUdpTable(buf.data(), &sz, FALSE, AF_INET,
                            UDP_TABLE_OWNER_PID, 0) != NO_ERROR)
        return;

    auto* tbl = reinterpret_cast<MIB_UDPTABLE_OWNER_PID*>(buf.data());
    uint64_t now_ms = static_cast<uint64_t>(
        std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::system_clock::now().time_since_epoch()).count());

    for (DWORD i = 0; i < tbl->dwNumEntries; ++i) {
        auto& row = tbl->table[i];

        UdpEndpointEvent ev{};
        ev.timestamp_ms  = now_ms;
        ev.local_ip      = Ipv4Str(row.dwLocalAddr);
        ev.local_port    = ntohs(static_cast<u_short>(row.dwLocalPort));
        ev.process_id    = row.dwOwningPid;
        ev.process_name  = ProcessName(row.dwOwningPid);

        std::lock_guard<std::mutex> lk(events_mutex_);
        if (pending_events_.size() >= static_cast<size_t>(max_pending_events_)) {
            pending_events_.erase(pending_events_.begin());
            static uint64_t last_log_time = 0;
            uint64_t now = std::chrono::duration_cast<std::chrono::seconds>(
                std::chrono::steady_clock::now().time_since_epoch()).count();
            if (now - last_log_time >= 60) {
                WindowsService::LogWarning("[UdpAnalyzer] Event queue full. Dropped oldest event.");
                last_log_time = now;
            }
        }
        pending_events_.push_back(ev);
    }
}

} // namespace pulse
