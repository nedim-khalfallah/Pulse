#pragma once

#include <string>

#include <nlohmann/json.hpp>

namespace pulse {

/**
 * UpdateChecker — called on startup and every 24 hours.
 *
 * Flow:
 *   1. GET /api/agents/update-check?agent_id=<id>&current_version=<ver>
 *   2. If update_available == true:
 *      a. Download binary to temp path over HTTPS
 *      b. Verify SHA-256 checksum
 *      c. Write update manifest to ProgramData so updater picks it up
 *      d. Launch PulseUpdater.exe (separate ~50KB binary) which:
 *         - Stops this service
 *         - Copies backup to agent_backup.exe
 *         - Replaces PulseAgent.exe
 *         - Restarts the service
 */
class UpdateChecker {
public:
    UpdateChecker(const std::string& agent_id,
                  const std::string& current_version,
                  const std::string& backend_url);
    ~UpdateChecker() = default;

    // Returns true if an update was found and the updater was launched.
    // Call this on startup and from a 24-hour background timer.
    bool CheckAndApply();

    // Called when the backend sends a command message:
    // { "command": "update", "version": "...", "download_url": "...", "checksum": "..." }
    bool ApplyCommandUpdate(const std::string& version,
                            const std::string& download_url,
                            const std::string& checksum,
                            const std::string& signature);

    bool ApplyMultiBinaryUpdate(const std::string& version,
                                const nlohmann::json& binaries,
                                const std::string& signature);

private:
    std::string agent_id_;
    std::string current_version_;
    std::string backend_url_;

    bool DownloadFile(const std::string& url, const std::string& dest_path);
    bool VerifyChecksum(const std::string& file_path, const std::string& expected_sha256);
    bool LaunchUpdater(const std::string& new_binary_path, const std::string& version);
    void WriteUpdateManifest(const std::string& new_binary_path, const std::string& version);
};

} // namespace pulse
