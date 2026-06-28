#include "telemetry.h"
#include <chrono>
#include <iomanip>
#include <nlohmann/json.hpp>
#include <sstream>

using json = nlohmann::json;

namespace pulse {

// ── TimeUtils ─────────────────────────────────────────────────────────────────

uint64_t TimeUtils::NowMs() {
    return static_cast<uint64_t>(
        std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::system_clock::now().time_since_epoch()).count());
}

std::string TimeUtils::TimestampToIso8601(const std::chrono::system_clock::time_point& ts) {
    auto tt = std::chrono::system_clock::to_time_t(ts);
    auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(
        ts.time_since_epoch()).count() % 1000;
    std::ostringstream ss;
    ss << std::put_time(std::gmtime(&tt), "%Y-%m-%dT%H:%M:%S")
       << '.' << std::setw(3) << std::setfill('0') << ms << 'Z';
    return ss.str();
}

std::string TimeUtils::NowIso8601() {
    return TimestampToIso8601(std::chrono::system_clock::now());
}

// ── HOST BATCH serialization ──────────────────────────────────────────────────

static std::string HostEventTypeStr(HostEventType t) {
    switch (t) {
    case HostEventType::HOST_PROCESS_CREATE:    return "process_created";
    case HostEventType::HOST_PROCESS_TERMINATE: return "process_terminated";
    case HostEventType::HOST_FILE_CREATE:       return "file_created";
    case HostEventType::HOST_FILE_MODIFY:       return "file_modified";
    case HostEventType::HOST_FILE_DELETE:       return "file_deleted";
    case HostEventType::HOST_NETWORK_CONNECT:   return "connection_established";
    case HostEventType::HOST_NETWORK_DISCONNECT:return "connection_terminated";
    case HostEventType::HOST_USER_LOGON:        return "user_logged_in";
    case HostEventType::HOST_USER_LOGOFF:       return "user_logged_out";
    default:                               return "unknown";
    }
}

std::vector<uint8_t> HostBatch::Serialize() const {
    json j;
    j["sensor_id"]    = sensor_id;
    j["batch_id"]     = batch_id;
    j["timestamp_ms"] = timestamp_ms;

    json proc_arr = json::array();
    for (const auto& e : process_events) {
        std::string proc_name;
        auto pos = e.executable_path.find_last_of("\\/");
        if (pos != std::string::npos) {
            proc_name = e.executable_path.substr(pos + 1);
        } else {
            proc_name = e.executable_path;
        }
        std::transform(proc_name.begin(), proc_name.end(), proc_name.begin(),
                       [](unsigned char c){ return std::tolower(c); });

        // Event format 1 (past tense)
        json ev1;
        std::string type_str_past = HostEventTypeStr(e.type); // "process_created"
        ev1["type"]             = type_str_past;
        ev1["event_type"]       = type_str_past; 
        ev1["timestamp"]        = TimeUtils::TimestampToIso8601(e.timestamp);
        ev1["process_id"]       = e.process_id;
        ev1["parent_process_id"]= e.parent_process_id;
        ev1["executable_path"]  = e.executable_path;
        ev1["command_line"]     = e.command_line;
        ev1["username"]         = e.username;
        ev1["session_id"]       = e.session_id;
        ev1["process_name"]     = proc_name;
        ev1["process_hash"]            = e.process_hash;
        ev1["process_signature_valid"] = e.process_signature_valid;
        ev1["process_publisher"]       = e.process_publisher;
        // Aliases for Sigma rules
        ev1["CommandLine"]      = e.command_line;
        ev1["Image"]            = e.executable_path;
        proc_arr.push_back(ev1);

        // Event format 2 (present tense) for older DB rules
        json ev2 = ev1;
        std::string type_str_present;
        if (e.type == HostEventType::HOST_PROCESS_CREATE) type_str_present = "process_create";
        else if (e.type == HostEventType::HOST_PROCESS_TERMINATE) type_str_present = "process_terminate";
        else type_str_present = type_str_past;
        
        ev2["type"]       = type_str_present;
        ev2["event_type"] = type_str_present;
        proc_arr.push_back(ev2);
    }
    j["process_events"] = proc_arr;

    json file_arr = json::array();
    for (const auto& e : file_events) {
        json ev;
        std::string type_str = HostEventTypeStr(e.type);
        ev["type"]         = type_str;
        ev["event_type"]   = type_str;
        ev["timestamp"]    = TimeUtils::TimestampToIso8601(e.timestamp);
        ev["file_path"]    = e.file_path;
        ev["process_id"]   = e.process_id;
        ev["process_name"] = e.process_name;
        file_arr.push_back(ev);
    }
    j["file_events"] = file_arr;

    json net_arr = json::array();
    for (const auto& e : network_events) {
        json ev;
        ev["type"]           = HostEventTypeStr(e.type);
        ev["timestamp"]      = TimeUtils::TimestampToIso8601(e.timestamp);
        ev["process_id"]     = e.process_id;
        ev["process_name"]   = e.process_name;
        ev["local_address"]  = e.local_address;
        ev["local_port"]     = e.local_port;
        ev["remote_address"] = e.remote_address;
        ev["remote_port"]    = e.remote_port;
        ev["protocol"]       = e.protocol;
        ev["state"]          = e.state;
        net_arr.push_back(ev);
    }
    j["network_events"] = net_arr;

    std::string s = j.dump();
    return std::vector<uint8_t>(s.begin(), s.end());
}

void HostBatch::Clear() {
    process_events.clear();
    file_events.clear();
    network_events.clear();
    batch_id = 0; timestamp_ms = 0;
}

// ── NETWORK BATCH serialization ───────────────────────────────────────────────

nlohmann::json TcpConnectionEvent::ToJson() const {
    json j;
    j["timestamp_ms"]  = timestamp_ms;
    j["src_ip"]        = src_ip;
    j["dst_ip"]        = dst_ip;
    j["src_port"]      = src_port;
    j["dst_port"]      = dst_port;
    j["state"]         = state;
    j["process_id"]    = process_id;
    j["process_name"]  = process_name;
    j["protocol"]      = protocol;
    
    // ML flow features
    j["duration"]      = duration ? nlohmann::json(*duration) : nlohmann::json(nullptr);
    j["src_bytes"]     = src_bytes ? nlohmann::json(*src_bytes) : nlohmann::json(nullptr);
    j["dst_bytes"]     = dst_bytes ? nlohmann::json(*dst_bytes) : nlohmann::json(nullptr);
    j["src_pkts"]      = src_pkts ? nlohmann::json(*src_pkts) : nlohmann::json(nullptr);
    j["dst_pkts"]      = dst_pkts ? nlohmann::json(*dst_pkts) : nlohmann::json(nullptr);
    j["pkt_len_mean"]  = pkt_len_mean ? nlohmann::json(*pkt_len_mean) : nlohmann::json(nullptr);
    j["pkt_len_std"]   = pkt_len_std ? nlohmann::json(*pkt_len_std) : nlohmann::json(nullptr);
    j["iat_mean"]      = iat_mean ? nlohmann::json(*iat_mean) : nlohmann::json(nullptr);
    j["iat_std"]       = iat_std ? nlohmann::json(*iat_std) : nlohmann::json(nullptr);
    
    return j;
}

nlohmann::json UdpEndpointEvent::ToJson() const {
    json j;
    j["timestamp_ms"]  = timestamp_ms;
    j["local_ip"]      = local_ip;
    j["local_port"]    = local_port;
    j["process_id"]    = process_id;
    j["process_name"]  = process_name;
    j["protocol"]      = protocol;
    return j;
}

nlohmann::json DnsQueryEvent::ToJson() const {
    json j;
    j["timestamp_ms"]    = timestamp_ms;
    j["query_name"]      = query_name;
    j["query_type"]      = query_type;
    j["transaction_id"]  = transaction_id;
    j["answers"]         = answers;
    j["src_ip"]          = src_ip;
    j["dst_ip"]          = dst_ip;
    j["is_suspicious"]   = is_suspicious;
    j["details"]         = details;
    j["protocol"]        = protocol;
    return j;
}

std::vector<uint8_t> NetworkBatch::Serialize() const {
    json j;
    j["sensor_id"]    = sensor_id;
    j["batch_id"]     = batch_id;
    j["timestamp_ms"] = timestamp_ms;

    json tcp_arr = json::array();
    for (const auto& e : tcp_events) tcp_arr.push_back(e.ToJson());
    j["tcp_events"] = tcp_arr;

    json udp_arr = json::array();
    for (const auto& e : udp_events) udp_arr.push_back(e.ToJson());
    j["udp_events"] = udp_arr;

    json dns_arr = json::array();
    for (const auto& e : dns_events) dns_arr.push_back(e.ToJson());
    j["dns_events"] = dns_arr;

    j["http_events"] = json::array(); // always empty in v1, required by schema

    std::string s = j.dump();
    return std::vector<uint8_t>(s.begin(), s.end());
}

void NetworkBatch::Clear() {
    tcp_events.clear(); udp_events.clear();
    dns_events.clear(); http_events.clear();
    batch_id = 0; timestamp_ms = 0;
}

} // namespace pulse
