#include "config.h"
#include "mqtt_client.h"

static pulse::AgentConfig g_dummy_config;

pulse::PulseMqttClient* GetMqttClient() {
    return nullptr;
}

pulse::AgentConfig& GetAgentConfig() {
    return g_dummy_config;
}
