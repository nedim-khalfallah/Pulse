#pragma once

#include "config.h"
#include <string>

namespace pulse {

struct ProvisionResult {
    bool        success   = false;
    std::string error;
    AgentConfig config;   // populated on success — written to agent_config.json
};

/**
 * AutoRegistration — reads agent_config.json written by the WPF wizard.
 * The wizard already exchanged the provision token with the backend and wrote
 * the MQTT credentials.  This class simply loads that file and validates it.
 *
 * If the config file is absent (e.g. first run before wizard completes),
 * returns an error so the service can exit gracefully.
 */
class AutoRegistration {
public:
    // Load the config written by the wizard. Returns false if not present or invalid.
    static bool LoadWizardConfig(AgentConfig& config_out);

    // Detect if wizard has run (config file exists and has a non-empty agent_id)
    static bool IsConfigured();

    // System info helpers (used to populate heartbeat payload)
    static std::string GetHostname();
    static std::string GetIPAddress();
    static std::string GetMACAddress();
    static std::string GetOSVersion();
};

} // namespace pulse
