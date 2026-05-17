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
    case HostEventType::PROCESS_CREATE:    return "process_create";
    case HostEventType::PROCESS_TERMINATE: return "process_terminate";
    case HostEventType::FILE_CREATE:       return "file_create";
    case HostEventType::FILE_MODIFY:       return "file_modify";
    case HostEventType::FILE_DELETE:       return "file_delete";
    case HostEventType::NETWORK_CONNECT:   return "network_connect";
    case HostEventType::NETWORK_DISCONNECT:return "network_disconnect";
    case HostEventType::USER_LOGON:        return "user_logon";
    case HostEventType::USER_LOGOFF:       return "user_logoff";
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
        json ev;
        ev["type"]             = HostEventTypeStr(e.type);
        ev["timestamp"]        = TimeUtils::TimestampToIso8601(e.timestamp);
        ev["process_id"]       = e.process_id;
        ev["parent_process_id"]= e.parent_process_id;
        ev["executable_path"]  = e.executable_path;
        ev["command_line"]     = e.command_line;
        ev["username"]         = e.username;
        ev["session_id"]       = e.session_id;
        proc_arr.push_back(ev);
    }
    j["process_events"] = proc_arr;

    json file_arr = json::array();
    for (const auto& e : file_events) {
        json ev;
        ev["type"]         = HostEventTypeStr(e.type);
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
