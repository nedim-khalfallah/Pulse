#include "collectors/network_collector.h"

// IMPORTANT: winsock2.h and ws2tcpip.h must come BEFORE Windows.h
#include <Windows.h>
#include <iphlpapi.h>
#include <winsock2.h>
#include <ws2tcpip.h>


#include <iostream>
#include <mutex>
#include <sstream>
#include <thread>
#include <unordered_set>

#pragma comment(lib, "iphlpapi.lib")
#pragma comment(lib, "ws2_32.lib")

namespace vetraguard {

// Helper to convert DWORD IP to string
static std::string IpToString(DWORD ip) {
  struct in_addr addr;
  addr.S_un.S_addr = ip;
  char buffer[INET_ADDRSTRLEN];
  inet_ntop(AF_INET, &addr, buffer, INET_ADDRSTRLEN);
  return std::string(buffer);
}

// PIMPL implementation for NetworkCollector
class NetworkCollector::Impl {
public:
  Impl() : running_(false), polling_interval_(5) {}

  ~Impl() { Stop(); }

  bool Start(int polling_interval_seconds) {
    if (running_) {
      return true;
    }

    polling_interval_ = polling_interval_seconds;
    running_ = true;

    // Start monitoring thread
    monitor_thread_ = std::make_unique<std::thread>(&Impl::MonitorThread, this);

    return true;
  }

  void Stop() {
    if (!running_) {
      return;
    }

    running_ = false;

    if (monitor_thread_ && monitor_thread_->joinable()) {
      monitor_thread_->join();
    }
  }

  std::vector<NetworkEvent> GetEvents() {
    std::lock_guard<std::mutex> lock(events_mutex_);
    std::vector<NetworkEvent> events = std::move(events_);
    events_.clear();
    return events;
  }

  bool IsRunning() const { return running_; }

private:
  void MonitorThread() {
    std::cout << "Network collector monitoring started" << std::endl;

    while (running_) {
      // Poll TCP connections
      PollTcpConnections();

      // Poll UDP connections
      PollUdpConnections();

      // Sleep
      std::this_thread::sleep_for(std::chrono::seconds(polling_interval_));
    }

    std::cout << "Network collector monitoring stopped" << std::endl;
  }

  void PollTcpConnections() {
    PMIB_TCPTABLE_OWNER_PID tcp_table = nullptr;
    DWORD size = 0;

    // Get size
    GetExtendedTcpTable(nullptr, &size, FALSE, AF_INET, TCP_TABLE_OWNER_PID_ALL,
                        0);

    tcp_table = reinterpret_cast<PMIB_TCPTABLE_OWNER_PID>(new uint8_t[size]);

    if (GetExtendedTcpTable(tcp_table, &size, FALSE, AF_INET,
                            TCP_TABLE_OWNER_PID_ALL, 0) == NO_ERROR) {

      for (DWORD i = 0; i < tcp_table->dwNumEntries; i++) {
        auto &row = tcp_table->table[i];

        // Create connection ID for tracking
        std::stringstream ss;
        ss << row.dwLocalAddr << ":" << row.dwLocalPort << "-"
           << row.dwRemoteAddr << ":" << row.dwRemotePort;
        std::string conn_id = ss.str();

        // Check if this is a new connection
        if (tracked_connections_.find(conn_id) == tracked_connections_.end()) {
          // New connection detected
          NetworkEvent event;
          event.type = EventType::NETWORK_CONNECT;
          event.timestamp = std::chrono::system_clock::now();
          event.process_id = row.dwOwningPid;
          event.process_name = GetProcessName(row.dwOwningPid);
          event.local_address = IpToString(row.dwLocalAddr);
          event.local_port = ntohs(static_cast<uint16_t>(row.dwLocalPort));
          event.remote_address = IpToString(row.dwRemoteAddr);
          event.remote_port = ntohs(static_cast<uint16_t>(row.dwRemotePort));
          event.protocol = "TCP";

          switch (row.dwState) {
          case MIB_TCP_STATE_CLOSED:
            event.state = "CLOSED";
            break;
          case MIB_TCP_STATE_LISTEN:
            event.state = "LISTEN";
            break;
          case MIB_TCP_STATE_SYN_SENT:
            event.state = "SYN_SENT";
            break;
          case MIB_TCP_STATE_SYN_RCVD:
            event.state = "SYN_RCVD";
            break;
          case MIB_TCP_STATE_ESTAB:
            event.state = "ESTABLISHED";
            break;
          case MIB_TCP_STATE_FIN_WAIT1:
            event.state = "FIN_WAIT1";
            break;
          case MIB_TCP_STATE_FIN_WAIT2:
            event.state = "FIN_WAIT2";
            break;
          case MIB_TCP_STATE_CLOSE_WAIT:
            event.state = "CLOSE_WAIT";
            break;
          case MIB_TCP_STATE_CLOSING:
            event.state = "CLOSING";
            break;
          case MIB_TCP_STATE_LAST_ACK:
            event.state = "LAST_ACK";
            break;
          case MIB_TCP_STATE_TIME_WAIT:
            event.state = "TIME_WAIT";
            break;
          case MIB_TCP_STATE_DELETE_TCB:
            event.state = "DELETE_TCB";
            break;
          default:
            event.state = "UNKNOWN";
            break;
          }

          AddEvent(event);
          tracked_connections_.insert(conn_id);
        }
      }
    }

    delete[] reinterpret_cast<uint8_t *>(tcp_table);
  }

  void PollUdpConnections() {
    PMIB_UDPTABLE_OWNER_PID udp_table = nullptr;
    DWORD size = 0;

    // Get size
    GetExtendedUdpTable(nullptr, &size, FALSE, AF_INET, UDP_TABLE_OWNER_PID, 0);

    udp_table = reinterpret_cast<PMIB_UDPTABLE_OWNER_PID>(new uint8_t[size]);

    if (GetExtendedUdpTable(udp_table, &size, FALSE, AF_INET,
                            UDP_TABLE_OWNER_PID, 0) == NO_ERROR) {

      for (DWORD i = 0; i < udp_table->dwNumEntries; i++) {
        auto &row = udp_table->table[i];

        // Create connection ID
        std::stringstream ss;
        ss << row.dwLocalAddr << ":" << row.dwLocalPort;
        std::string conn_id = ss.str();

        // Check if this is a new connection
        if (tracked_connections_.find(conn_id) == tracked_connections_.end()) {
          NetworkEvent event;
          event.type = EventType::NETWORK_CONNECT;
          event.timestamp = std::chrono::system_clock::now();
          event.process_id = row.dwOwningPid;
          event.process_name = GetProcessName(row.dwOwningPid);
          event.local_address = IpToString(row.dwLocalAddr);
          event.local_port = ntohs(static_cast<uint16_t>(row.dwLocalPort));
          event.remote_address = "0.0.0.0";
          event.remote_port = 0;
          event.protocol = "UDP";
          event.state = "LISTENING";

          AddEvent(event);
          tracked_connections_.insert(conn_id);
        }
      }
    }

    delete[] reinterpret_cast<uint8_t *>(udp_table);
  }

  std::string GetProcessName(DWORD pid) {
    HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (process == nullptr) {
      return "unknown";
    }

    char path[MAX_PATH];
    DWORD size = MAX_PATH;

    if (QueryFullProcessImageNameA(process, 0, path, &size)) {
      std::string full_path(path);
      size_t pos = full_path.find_last_of("\\/");
      CloseHandle(process);
      return (pos != std::string::npos) ? full_path.substr(pos + 1) : full_path;
    }

    CloseHandle(process);
    return "unknown";
  }

  void AddEvent(const NetworkEvent &event) {
    std::lock_guard<std::mutex> lock(events_mutex_);
    events_.push_back(event);
  }

  std::atomic<bool> running_;
  int polling_interval_;
  std::unique_ptr<std::thread> monitor_thread_;

  std::vector<NetworkEvent> events_;
  std::mutex events_mutex_;

  std::unordered_set<std::string> tracked_connections_;
};

// NetworkCollector public implementation

NetworkCollector::NetworkCollector()
    : impl_(std::make_unique<Impl>()), running_(false) {}

NetworkCollector::~NetworkCollector() = default;

bool NetworkCollector::Start(int polling_interval_seconds) {
  bool result = impl_->Start(polling_interval_seconds);
  running_ = result;
  return result;
}

void NetworkCollector::Stop() {
  impl_->Stop();
  running_ = false;
}

std::vector<NetworkEvent> NetworkCollector::GetEvents() {
  return impl_->GetEvents();
}

bool NetworkCollector::IsRunning() const { return running_; }

} // namespace vetraguard
