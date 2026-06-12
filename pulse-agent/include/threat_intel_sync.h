#pragma once

#include <string>
#include <memory>
#include <atomic>
#include <thread>
#include "bloom_filter.h"

namespace pulse {

class ThreatIntelSync {
public:
    ThreatIntelSync(std::shared_ptr<BloomFilter> filter, const std::string& agent_id, const std::string& api_key, const std::string& api_url = "");
    ~ThreatIntelSync();

    void Start();
    void Stop();

    // Runs a one-time sync synchronously. Returns true if successful.
    bool SyncNow();

    bool IsRunning() const { return running_; }
    std::string GetLastSyncTime() const { return last_sync_time_; }

private:
    void RunLoop();
    bool DownloadFilter(const std::string& url, const std::string& dest_path);

    std::shared_ptr<BloomFilter> filter_;
    std::string agent_id_;
    std::string api_key_;
    std::string base_url_;
    std::atomic<bool> running_{ false };
    std::string last_sync_time_{ "never" };

    std::unique_ptr<std::thread> sync_thread_;

    static constexpr const char* DEFAULT_DEST_PATH =
        "C:\\ProgramData\\MediteraSec\\Pulse\\delta-cache.bin";
};

} // namespace pulse
