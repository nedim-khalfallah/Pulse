using System.Text.Json;

namespace Pulse.Setup.Core.Helpers;

/// <summary>
/// T2.12 — Detects whether Pulse has already been provisioned on this machine
/// so the wizard can show a "re-registration" notice instead of a first-time
/// welcome, or skip provisioning if the service is already running.
/// </summary>
public static class RegistrationDetector
{
    private const string ConfigPath = ProvisionService.ConfigDir
                                    + @"\agent_config.json";

    // Alias so callers don't need to reference ProvisionService
    private const string ConfigDir = ProvisionService.ConfigDir;

    public enum AgentState
    {
        /// <summary>No config file found — first-time install.</summary>
        NotInstalled,

        /// <summary>Config exists and contains a valid agent_id — already provisioned.</summary>
        AlreadyProvisioned,

        /// <summary>Config file exists but is corrupt or missing agent_id — needs re-provision.</summary>
        ConfigCorrupt,
    }

    public static AgentState Detect()
    {
        if (!File.Exists(ConfigPath)) return AgentState.NotInstalled;

        try
        {
            var json = File.ReadAllText(ConfigPath);
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;

            if (root.TryGetProperty("agent_id", out var id) &&
                !string.IsNullOrWhiteSpace(id.GetString()))
                return AgentState.AlreadyProvisioned;

            return AgentState.ConfigCorrupt;
        }
        catch
        {
            return AgentState.ConfigCorrupt;
        }
    }

    /// <summary>
    /// Returns the agent_id stored in the existing config, or null.
    /// </summary>
    public static string? GetExistingAgentId()
    {
        if (!File.Exists(ConfigPath)) return null;
        try
        {
            var json = File.ReadAllText(ConfigPath);
            using var doc = JsonDocument.Parse(json);
            doc.RootElement.TryGetProperty("agent_id", out var id);
            return id.GetString();
        }
        catch { return null; }
    }
}

// Make ProvisionService.ConfigDir accessible without circular dependency
file static class ProvisionService
{
    public const string ConfigDir  = @"C:\ProgramData\MediteraSec\Pulse";
}
