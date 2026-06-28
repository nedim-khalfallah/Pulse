using System.Text.Json.Serialization;

namespace Pulse.Setup.Core.Models;

/// <summary>Response from POST /api/agents/provision</summary>
public sealed class ProvisionResponse
{
    [JsonPropertyName("agent_id")]
    public string AgentId { get; init; } = string.Empty;

    [JsonPropertyName("tenant_id")]
    public string TenantId { get; init; } = string.Empty;

    [JsonPropertyName("mqtt_host")]
    public string MqttHost { get; init; } = string.Empty;

    [JsonPropertyName("mqtt_port")]
    public int MqttPort { get; init; } = 8883;

    [JsonPropertyName("mqtt_username")]
    public string MqttUsername { get; init; } = string.Empty;

    [JsonPropertyName("mqtt_password")]
    public string MqttPassword { get; init; } = string.Empty;

    [JsonPropertyName("mqtt_tls")]
    public bool MqttTls { get; init; } = true;

    [JsonPropertyName("api_key")]
    public string ApiKey { get; init; } = string.Empty;

    [JsonPropertyName("api_url")]
    public string ApiUrl { get; init; } = string.Empty;

    [JsonPropertyName("dashboard_url")]
    public string DashboardUrl { get; init; } = string.Empty;

    [JsonPropertyName("config_hmac_secret")]
    public string ConfigHmacSecret { get; init; } = string.Empty;

    [JsonPropertyName("queue_encryption_key")]
    public string QueueEncryptionKey { get; init; } = string.Empty;

    [JsonPropertyName("feature_flags")]
    public FeatureFlagsSection FeatureFlags { get; init; } = new();
}

/// <summary>
/// The full agent_config.json schema written to
/// C:\ProgramData\MediteraSec\Pulse\agent_config.json by the wizard.
/// Must match what AgentConfig in the C++ agent expects.
/// </summary>
public sealed class AgentConfig
{
    [JsonPropertyName("agent_id")]
    public string AgentId { get; set; } = string.Empty;

    [JsonPropertyName("tenant_id")]
    public string TenantId { get; set; } = string.Empty;

    [JsonPropertyName("api_key_dpapi")]
    public string? ApiKeyDpapi { get; set; }

    [JsonPropertyName("api_key")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? ApiKey { get; set; }

    [JsonPropertyName("api_url")]
    public string ApiUrl { get; set; } = string.Empty;

    [JsonPropertyName("dashboard_url")]
    public string DashboardUrl { get; set; } = string.Empty;

    [JsonPropertyName("config_hmac_secret_dpapi")]
    public string ConfigHmacSecretDpapi { get; set; } = string.Empty;

    [JsonPropertyName("queue_encryption_key_dpapi")]
    public string? QueueEncryptionKeyDpapi { get; set; }

    [JsonPropertyName("mqtt")]
    public MqttSection Mqtt { get; set; } = new();

    [JsonPropertyName("feature_flags")]
    public FeatureFlagsSection FeatureFlags { get; set; } = new();
}

public sealed class MqttSection
{
    [JsonPropertyName("mqtt_host")]
    public string MqttHost { get; set; } = string.Empty;

    [JsonPropertyName("mqtt_port")]
    public int MqttPort { get; set; } = 8883;

    [JsonPropertyName("mqtt_username")]
    public string MqttUsername { get; set; } = string.Empty;

    [JsonPropertyName("mqtt_password_dpapi")]
    public string? MqttPasswordDpapi { get; set; }

    [JsonPropertyName("mqtt_password")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? MqttPassword { get; set; }

    [JsonPropertyName("mqtt_tls")]
    public bool MqttTls { get; set; } = true;
}

public sealed class FeatureFlagsSection
{
    [JsonPropertyName("deception_manager")]
    public bool DeceptionManager { get; set; }

    [JsonPropertyName("dns_proxy")]
    public bool DnsProxy { get; set; }

    [JsonPropertyName("file_monitoring")]
    public bool FileMonitoring { get; set; }

    [JsonPropertyName("threat_intel_sync")]
    public bool ThreatIntelSync { get; set; }
}
