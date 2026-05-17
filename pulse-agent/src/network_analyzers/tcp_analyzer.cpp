#define WIN32_LEAN_AND_MEAN
#define _WINSOCKAPI_
#include "network_analyzers/tcp_analyzer.h"
#include <windows.h>
#include <winsock2.h>
#include <ws2tcpip.h>
#include <iphlpapi.h>
#include <psapi.h>
#include <thread>
#include <iostream>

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

// Map TCP state DWORD → string label
static std::string TcpStateStr(DWORD state) {
    switch (state) {
    case MIB_TCP_STATE_CLOSED:      return "CLOSED";
    case MIB_TCP_STATE_LISTEN:      return "LISTEN";
    case MIB_TCP_STATE_SYN_SENT:    return "SYN_SENT";
    case MIB_TCP_STATE_SYN_RCVD:    return "SYN_RECEIVED";
    case MIB_TCP_STATE_ESTAB:       return "ESTABLISHED";
    case MIB_TCP_STATE_FIN_WAIT1:   return "FIN_WAIT_1";
    case MIB_TCP_STATE_FIN_WAIT2:   return "FIN_WAIT_2";
    case MIB_TCP_STATE_CLOSE_WAIT:  return "CLOSE_WAIT";
    case MIB_TCP_STATE_CLOSING:     return "CLOSING";
    case MIB_TCP_STATE_LAST_ACK:    return "LAST_ACK";
    case MIB_TCP_STATE_TIME_WAIT:   return "TIME_WAIT";
    case MIB_TCP_STATE_DELETE_TCB:  return "DELETE";
    default:                        return "UNKNOWN";
    }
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

// ── TcpAnalyzer ───────────────────────────────────────────────────────────────

TcpAnalyzer::TcpAnalyzer()  = default;
TcpAnalyzer::~TcpAnalyzer() { Stop(); }

void TcpAnalyzer::Start(int interval_sec) {
    if (running_) return;
    polling_interval_seconds_ = interval_sec;
    running_ = true;
    poll_thread_ = std::make_unique<std::thread>(&TcpAnalyzer::PollLoop, this);
}

void TcpAnalyzer::Stop() {
    if (!running_) return;
    running_ = false;
    if (poll_thread_ && poll_thread_->joinable()) poll_thread_->join();
}

std::vector<TcpConnectionEvent> TcpAnalyzer::GetEvents() {
    std::lock_guard<std::mutex> lk(events_mutex_);
    return std::exchange(pending_events_, {});
}

void TcpAnalyzer::PollLoop() {
    while (running_) {
        SnapshotTcpConnections();
        for (int i = 0; i < polling_interval_seconds_ * 10 && running_; ++i)
            std::this_thread::sleep_for(std::chrono::milliseconds(100));
    }
}

void TcpAnalyzer::SnapshotTcpConnections() {
    DWORD sz = 0;
    GetExtendedTcpTable(nullptr, &sz, FALSE, AF_INET,
                        TCP_TABLE_OWNER_PID_ALL, 0);
    std::vector<BYTE> buf(sz);
    if (GetExtendedTcpTable(buf.data(), &sz, FALSE, AF_INET,
                            TCP_TABLE_OWNER_PID_ALL, 0) != NO_ERROR)
        return;

    auto* tbl = reinterpret_cast<MIB_TCPTABLE_OWNER_PID*>(buf.data());
    uint64_t now_ms = static_cast<uint64_t>(
        std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::system_clock::now().time_since_epoch()).count());

    for (DWORD i = 0; i < tbl->dwNumEntries; ++i) {
        auto& row = tbl->table[i];
        // Emit all non-CLOSED connections for the network batch
        if (row.dwState == MIB_TCP_STATE_CLOSED) continue;

        TcpConnectionEvent ev{};
        ev.timestamp_ms  = now_ms;
        ev.src_ip        = Ipv4Str(row.dwLocalAddr);
        ev.src_port      = ntohs(static_cast<u_short>(row.dwLocalPort));
        ev.dst_ip        = Ipv4Str(row.dwRemoteAddr);
        ev.dst_port      = ntohs(static_cast<u_short>(row.dwRemotePort));
        ev.state         = TcpStateStr(row.dwState);
        ev.process_id    = row.dwOwningPid;
        ev.process_name  = ProcessName(row.dwOwningPid);

        std::lock_guard<std::mutex> lk(events_mutex_);
        pending_events_.push_back(ev);
    }
}

} // namespace pulse
