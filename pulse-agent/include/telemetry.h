#pragma once

// Unified telemetry types for PulseAgent.
// Defines both the HOST batch (vetraguard/telemetry/host) and
// the NETWORK batch (vetraguard/telemetry/network) schemas exactly
// as the detection engine expects — do NOT change field names.

#include <chrono>
#include <cstdint>
#include <string>
#include <vector>
#include <optional>
#include <nlohmann/json.hpp>

namespace pulse {

// ─────────────────────────────────────────────────────────────────────────────
// HOST TELEMETRY TYPES  (topic: vetraguard/telemetry/host)
// ─────────────────────────────────────────────────────────────────────────────

enum class HostEventType : uint8_t {
    HOST_PROCESS_CREATE    = 1,
    HOST_PROCESS_TERMINATE = 2,
    HOST_FILE_CREATE       = 3,
    HOST_FILE_MODIFY       = 4,
    HOST_FILE_DELETE       = 5,
    HOST_NETWORK_CONNECT   = 6,
    HOST_NETWORK_DISCONNECT = 7,
    HOST_USER_LOGON        = 8,
    HOST_USER_LOGOFF       = 9,
};

struct ProcessEvent {
    HostEventType type;
    std::chrono::system_clock::time_point timestamp;
    uint32_t      process_id;
    uint32_t      parent_process_id;
    std::string   executable_path;
    std::string   command_line;
    std::string   username;
    uint32_t      session_id;
    std::string   process_hash;
    // Checked via WinVerifyTrust with WTD_REVOCATION_CHECK_CHAIN_EXCLUDE_ROOT
    bool          process_signature_valid;
    std::string   process_publisher;
};

struct FileEvent {
    HostEventType type;
    std::chrono::system_clock::time_point timestamp;
    std::string   file_path;
    uint32_t      process_id;
    std::string   process_name;
};

struct NetworkEvent {
    HostEventType type;
    std::chrono::system_clock::time_point timestamp;
    uint32_t      process_id;
    std::string   process_name;
    std::string   local_address;
    uint16_t      local_port;
    std::string   remote_address;
    uint16_t      remote_port;
    std::string   protocol;  // "TCP" | "UDP"
    std::string   state;     // "ESTABLISHED" | "LISTENING" etc.
};

// HOST batch — serialized to vetraguard/telemetry/host
struct HostBatch {
    std::string sensor_id;     // "pulse-agent-<HOSTNAME>"
    uint64_t    batch_id;
    uint64_t    timestamp_ms;

    std::vector<ProcessEvent> process_events;
    std::vector<FileEvent>    file_events;
    std::vector<NetworkEvent> network_events;

    // Metadata
    bool     is_compressed;
    uint32_t uncompressed_size;
    uint32_t compressed_size;

    size_t GetTotalEventCount() const {
        return process_events.size() + file_events.size() + network_events.size();
    }

    std::vector<uint8_t> Serialize() const;
    void Clear();
};

// ─────────────────────────────────────────────────────────────────────────────
// NETWORK TELEMETRY TYPES  (topic: vetraguard/telemetry/network)
// ─────────────────────────────────────────────────────────────────────────────

struct TcpConnectionEvent {
    uint64_t    timestamp_ms;
    std::string src_ip;
    std::string dst_ip;
    uint16_t    src_port;
    uint16_t    dst_port;
    std::string state;          // "ESTABLISHED" | "CLOSE_WAIT" | "TIME_WAIT" etc.
    uint32_t    process_id;
    std::string process_name;
    std::string protocol = "TCP";

    // ML flow features
    std::optional<double>   duration;
    std::optional<uint64_t> src_bytes;
    std::optional<uint64_t> dst_bytes;
    std::optional<uint64_t> src_pkts;
    std::optional<uint64_t> dst_pkts;
    std::optional<double>   pkt_len_mean;
    std::optional<double>   pkt_len_std;
    std::optional<double>   iat_mean;
    std::optional<double>   iat_std;

    nlohmann::json ToJson() const;
};

struct UdpEndpointEvent {
    uint64_t    timestamp_ms;
    std::string local_ip;
    uint16_t    local_port;
    uint32_t    process_id;
    std::string process_name;
    std::string protocol = "UDP";

    nlohmann::json ToJson() const;
};

struct DnsQueryEvent {
    uint64_t    timestamp_ms;
    std::string query_name;
    std::string query_type;     // "A" | "AAAA" | "CNAME" etc.
    uint16_t    transaction_id;
    std::vector<std::string> answers;
    std::string src_ip;
    std::string dst_ip;
    bool        is_suspicious = false;
    std::string details;
    std::string protocol = "DNS";

    nlohmann::json ToJson() const;
};

// NETWORK batch — serialized to vetraguard/telemetry/network
struct NetworkBatch {
    std::string sensor_id;     // "pulse-agent-<HOSTNAME>"
    uint64_t    batch_id;
    uint64_t    timestamp_ms;

    std::vector<TcpConnectionEvent> tcp_events;
    std::vector<UdpEndpointEvent>   udp_events;
    std::vector<DnsQueryEvent>      dns_events;
    // http_events deliberately empty for v1 — field required by detection engine schema
    std::vector<nlohmann::json>     http_events;

    bool     is_compressed;
    uint32_t uncompressed_size;
    uint32_t compressed_size;

    size_t GetTotalEventCount() const {
        return tcp_events.size() + udp_events.size() + dns_events.size();
    }

    std::vector<uint8_t> Serialize() const;
    void Clear();
};

// ─────────────────────────────────────────────────────────────────────────────
// Shared time utilities
// ─────────────────────────────────────────────────────────────────────────────
namespace TimeUtils {
    uint64_t    NowMs();
    std::string TimestampToIso8601(const std::chrono::system_clock::time_point& ts);
    std::string NowIso8601();
}

} // namespace pulse
