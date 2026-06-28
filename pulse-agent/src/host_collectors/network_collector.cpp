#define WIN32_LEAN_AND_MEAN
#define _WINSOCKAPI_
#include "host_collectors/network_collector.h"
#include "service.h"
#include <windows.h>
#include <winsock2.h>
#include <ws2tcpip.h>
#include <iphlpapi.h>
#include <iostream>
#include <thread>

#pragma comment(lib, "iphlpapi.lib")
#pragma comment(lib, "ws2_32.lib")

namespace pulse {

NetworkCollector::NetworkCollector() = default;
NetworkCollector::~NetworkCollector() { Stop(); }

void NetworkCollector::Start(int interval_sec, int max_pending_events) {
    if (running_) return;
    polling_interval_seconds_ = interval_sec;
    max_pending_events_ = max_pending_events;
    running_ = true;
    poll_thread_ = std::make_unique<std::thread>(&NetworkCollector::PollLoop, this);
}

void NetworkCollector::Stop() {
    if (!running_) return;
    running_ = false;
    if (poll_thread_ && poll_thread_->joinable()) poll_thread_->join();
}

std::vector<NetworkEvent> NetworkCollector::GetEvents() {
    std::lock_guard<std::mutex> lk(events_mutex_);
    return std::exchange(pending_events_, {});
}

void NetworkCollector::PollLoop() {
    while (running_) {
        SnapshotConnections();
        for (int i = 0; i < polling_interval_seconds_ * 10 && running_; ++i)
            std::this_thread::sleep_for(std::chrono::milliseconds(100));
    }
}

// Helper: convert IPv4 address DWORD (network order) to dotted string
static std::string Ipv4ToString(DWORD addr) {
    in_addr a{}; a.S_un.S_addr = addr;
    char buf[INET_ADDRSTRLEN]{};
    inet_ntop(AF_INET, &a, buf, sizeof(buf));
    return std::string(buf);
}

void NetworkCollector::SnapshotConnections() {
    // ── TCP (INET4) ───────────────────────────────────────────────────────────
    DWORD sz = 0;
    GetExtendedTcpTable(nullptr, &sz, FALSE, AF_INET,
                        TCP_TABLE_OWNER_PID_ALL, 0);
    std::vector<BYTE> buf(sz);
    if (GetExtendedTcpTable(buf.data(), &sz, FALSE, AF_INET,
                            TCP_TABLE_OWNER_PID_ALL, 0) == NO_ERROR) {
        auto* tbl = reinterpret_cast<MIB_TCPTABLE_OWNER_PID*>(buf.data());
        for (DWORD i = 0; i < tbl->dwNumEntries; ++i) {
            auto& row = tbl->table[i];

            // Only emit ESTABLISHED connections
            if (row.dwState != MIB_TCP_STATE_ESTAB) continue;

            NetworkEvent ev{};
            ev.type           = HostEventType::HOST_NETWORK_CONNECT;
            ev.timestamp      = std::chrono::system_clock::now();
            ev.process_id     = row.dwOwningPid;
            ev.local_address  = Ipv4ToString(row.dwLocalAddr);
            ev.local_port     = ntohs(static_cast<u_short>(row.dwLocalPort));
            ev.remote_address = Ipv4ToString(row.dwRemoteAddr);
            ev.remote_port    = ntohs(static_cast<u_short>(row.dwRemotePort));
            ev.protocol       = "TCP";
            ev.state          = "ESTABLISHED";

            std::lock_guard<std::mutex> lk(events_mutex_);
            if (pending_events_.size() >= static_cast<size_t>(max_pending_events_)) {
                pending_events_.erase(pending_events_.begin());
                static uint64_t last_log_time = 0;
                uint64_t now = std::chrono::duration_cast<std::chrono::seconds>(
                    std::chrono::steady_clock::now().time_since_epoch()).count();
                if (now - last_log_time >= 60) {
                    WindowsService::LogWarning("[NetworkCollector] Event queue full. Dropped oldest event.");
                    last_log_time = now;
                }
            }
            pending_events_.push_back(ev);
        }
    }

    // ── UDP (INET4) ───────────────────────────────────────────────────────────
    sz = 0;
    GetExtendedUdpTable(nullptr, &sz, FALSE, AF_INET,
                        UDP_TABLE_OWNER_PID, 0);
    buf.resize(sz);
    if (GetExtendedUdpTable(buf.data(), &sz, FALSE, AF_INET,
                            UDP_TABLE_OWNER_PID, 0) == NO_ERROR) {
        auto* tbl = reinterpret_cast<MIB_UDPTABLE_OWNER_PID*>(buf.data());
        for (DWORD i = 0; i < tbl->dwNumEntries; ++i) {
            auto& row = tbl->table[i];

            NetworkEvent ev{};
            ev.type          = HostEventType::HOST_NETWORK_CONNECT;
            ev.timestamp     = std::chrono::system_clock::now();
            ev.process_id    = row.dwOwningPid;
            ev.local_address = Ipv4ToString(row.dwLocalAddr);
            ev.local_port    = ntohs(static_cast<u_short>(row.dwLocalPort));
            ev.protocol      = "UDP";
            ev.state         = "LISTENING";

            std::lock_guard<std::mutex> lk(events_mutex_);
            if (pending_events_.size() >= static_cast<size_t>(max_pending_events_)) {
                pending_events_.erase(pending_events_.begin());
                static uint64_t last_log_time = 0;
                uint64_t now = std::chrono::duration_cast<std::chrono::seconds>(
                    std::chrono::steady_clock::now().time_since_epoch()).count();
                if (now - last_log_time >= 60) {
                    WindowsService::LogWarning("[NetworkCollector] Event queue full. Dropped oldest event.");
                    last_log_time = now;
                }
            }
            pending_events_.push_back(ev);
        }
    }
}

} // namespace pulse
