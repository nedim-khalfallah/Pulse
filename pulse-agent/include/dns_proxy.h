#pragma once

#include <string>
#include <vector>
#include <mutex>
#include <atomic>
#include <thread>
#include <memory>
#include <map>
#include "bloom_filter.h"
#include "telemetry.h"

namespace pulse {

struct AdapterDnsInfo {
    std::wstring friendly_name;
    std::wstring adapter_guid;
    bool is_dhcp = true;
    std::vector<std::string> dns_servers;
};

class DnsProxy {
public:
    DnsProxy(std::shared_ptr<BloomFilter> filter);
    ~DnsProxy();

    void Start();
    void Stop();
    bool IsRunning() const { return running_; }

    std::vector<DnsQueryEvent> GetEvents();
    void InjectSimulatedBlock(const std::string& domain);

    static void CheckAndRestoreBackupDNS();
    static void NotifyDnsChange(const std::wstring& adapterGuid);

private:
    void RunServer();
    void HijackDns();
    void RestoreDns();

    std::shared_ptr<BloomFilter> filter_;
    std::atomic<bool> running_{ false };
    std::unique_ptr<std::thread> server_thread_;

    mutable std::mutex events_mutex_;
    std::vector<DnsQueryEvent> pending_events_;

    std::map<std::wstring, AdapterDnsInfo> original_dns_settings_;
};

} // namespace pulse
