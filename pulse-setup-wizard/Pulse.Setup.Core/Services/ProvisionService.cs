using System.Net.Http.Json;
using System.Text.Json;
using Pulse.Setup.Core.Models;

namespace Pulse.Setup.Core.Services;

/// <summary>
/// T2.3 — Calls POST /api/agents/provision, persists the MQTT credentials,
/// and writes agent_config.json to the canonical ProgramData path.
/// </summary>
public sealed class ProvisionService
{
    public const string ConfigDir  = @"C:\ProgramData\MediteraSec\Pulse";
    public const string ConfigPath = ConfigDir + @"\agent_config.json";

    private const string BaseUrl   = "https://api.mediterasec.com";
    private const int    TimeoutMs = 15_000;
    private const int    MaxRetries = 2;

    private readonly HttpClient _http;

    public ProvisionService(HttpClient http)
    {
        _http = http;
        _http.Timeout = TimeSpan.FromMilliseconds(TimeoutMs);
        _http.DefaultRequestHeaders.UserAgent.ParseAdd("PulseWizard/1.0");
    }

    /// <summary>
    /// Exchange the provision token for MQTT credentials, then write agent_config.json.
    /// Throws <see cref="ProvisionException"/> on failure with a user-friendly message.
    /// </summary>
    public async Task<ProvisionResponse> ProvisionAsync(
        string token, string? customBaseUrl = null, CancellationToken ct = default)
    {
        string baseUrl = customBaseUrl ?? BaseUrl;

        // Bypass SSL for localhost dev
        if (baseUrl.Contains("localhost"))
        {
            System.Net.ServicePointManager.ServerCertificateValidationCallback = (s, cert, chain, ssl) => true;
        }

        ProvisionResponse? response = null;
        Exception? lastEx = null;

        string? existingAgentId = null;
        string? existingQueueKeyDpapi = null;
        if (File.Exists(ConfigPath))
        {
            try 
            {
                var existingJson = File.ReadAllText(ConfigPath);
                var existingConfig = JsonSerializer.Deserialize<AgentConfig>(existingJson, 
                    new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                existingAgentId = existingConfig?.AgentId;
                existingQueueKeyDpapi = existingConfig?.QueueEncryptionKeyDpapi;
            } 
            catch { /* corrupted or old format, ignore */ }
        }

        for (int attempt = 0; attempt <= MaxRetries; attempt++)
        {
            ct.ThrowIfCancellationRequested();
            try
            {
                using var req = new HttpRequestMessage(
                    HttpMethod.Post, $"{baseUrl}/api/v1/agents/provision");
                req.Content = JsonContent.Create(new 
                { 
                    token = token,
                    hostname = Environment.MachineName,
                    os_version = System.Runtime.InteropServices.RuntimeInformation.OSDescription,
                    existing_agent_id = existingAgentId
                });

                using var resp = await _http.SendAsync(req, ct);

                if (resp.StatusCode == System.Net.HttpStatusCode.Gone ||
                    resp.StatusCode == System.Net.HttpStatusCode.Unauthorized)
                {
                    throw new ProvisionException(
                        "Your activation code has expired or has already been used. " +
                        "Please contact your MediteraSec administrator for a new one.");
                }

                if (resp.StatusCode == System.Net.HttpStatusCode.TooManyRequests)
                {
                    throw new ProvisionException(
                        "Too many activation attempts. Please wait a few minutes and try again.");
                }

                if (!resp.IsSuccessStatusCode)
                {
                    throw new ProvisionException(
                        "Activation failed. Please check your internet connection and try again.");
                }

                response = await resp.Content.ReadFromJsonAsync<ProvisionResponse>(
                    cancellationToken: ct);

                if (response is null || string.IsNullOrEmpty(response.AgentId))
                    throw new ProvisionException(
                        "Received an unexpected response from the server. Please try again.");

                break; // success
            }
            catch (ProvisionException)
            {
                throw; // don't retry auth / logic errors
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                lastEx = ex;
                if (attempt < MaxRetries)
                    await Task.Delay(1500 * (attempt + 1), ct);
            }
        }

        if (response is null)
            throw new ProvisionException(
                "Could not reach the activation server. " +
                "Please check your internet connection and try again.",
                lastEx);

        // Persist config
        await WriteConfigAsync(response, existingQueueKeyDpapi, ct);
        return response;
    }

    /// <summary>Writes agent_config.json to ProgramData.</summary>
    private static async Task WriteConfigAsync(ProvisionResponse r, string? existingQueueKeyDpapi, CancellationToken ct)
    {
        Directory.CreateDirectory(ConfigDir);

        string hmacSecret = r.ConfigHmacSecret;
        if (string.IsNullOrEmpty(hmacSecret))
        {
            var bytes = new byte[32];
            using (var rng = System.Security.Cryptography.RandomNumberGenerator.Create())
            {
                rng.GetBytes(bytes);
            }
            hmacSecret = BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
        }

        string hmacSecretDpapi = string.Empty;
        string? apiKeyDpapi = null;
        string? mqttPasswordDpapi = null;
        string? queueEncryptionKeyDpapi = existingQueueKeyDpapi;

        if (OperatingSystem.IsWindows())
        {
            byte[] secretBytes = System.Text.Encoding.UTF8.GetBytes(hmacSecret);
            byte[] protectedBytes = System.Security.Cryptography.ProtectedData.Protect(secretBytes, null, System.Security.Cryptography.DataProtectionScope.LocalMachine);
            hmacSecretDpapi = Convert.ToBase64String(protectedBytes);

            if (!string.IsNullOrEmpty(r.ApiKey))
            {
                byte[] apiBytes = System.Text.Encoding.UTF8.GetBytes(r.ApiKey);
                byte[] protectedApiBytes = System.Security.Cryptography.ProtectedData.Protect(apiBytes, null, System.Security.Cryptography.DataProtectionScope.LocalMachine);
                apiKeyDpapi = Convert.ToBase64String(protectedApiBytes);
            }

            if (!string.IsNullOrEmpty(r.MqttPassword))
            {
                byte[] pwdBytes = System.Text.Encoding.UTF8.GetBytes(r.MqttPassword);
                byte[] protectedPwdBytes = System.Security.Cryptography.ProtectedData.Protect(pwdBytes, null, System.Security.Cryptography.DataProtectionScope.LocalMachine);
                mqttPasswordDpapi = Convert.ToBase64String(protectedPwdBytes);
            }

            if (string.IsNullOrEmpty(queueEncryptionKeyDpapi))
            {
                byte[] queueKeyBytes;
                if (!string.IsNullOrEmpty(r.QueueEncryptionKey))
                {
                    queueKeyBytes = Convert.FromHexString(r.QueueEncryptionKey);
                }
                else
                {
                    queueKeyBytes = new byte[32];
                    using (var rng = System.Security.Cryptography.RandomNumberGenerator.Create())
                    {
                        rng.GetBytes(queueKeyBytes);
                    }
                }
                byte[] protectedQueueBytes = System.Security.Cryptography.ProtectedData.Protect(queueKeyBytes, null, System.Security.Cryptography.DataProtectionScope.LocalMachine);
                queueEncryptionKeyDpapi = Convert.ToBase64String(protectedQueueBytes);
            }
        }

        var config = new AgentConfig
        {
            AgentId  = r.AgentId,
            TenantId = r.TenantId,
            ApiKeyDpapi = apiKeyDpapi,
            ApiKey   = apiKeyDpapi != null ? null : r.ApiKey,
            ApiUrl   = r.ApiUrl,
            DashboardUrl = r.DashboardUrl,
            ConfigHmacSecretDpapi = hmacSecretDpapi,
            QueueEncryptionKeyDpapi = queueEncryptionKeyDpapi,
            Mqtt = new MqttSection
            {
                MqttHost     = r.MqttHost,
                MqttPort     = r.MqttPort,
                MqttUsername = r.MqttUsername,
                MqttPasswordDpapi = mqttPasswordDpapi,
                MqttPassword = mqttPasswordDpapi != null ? null : r.MqttPassword,
                MqttTls      = r.MqttTls,
            },
            FeatureFlags = r.FeatureFlags
        };

        var opts = new JsonSerializerOptions { WriteIndented = true };
        var json = JsonSerializer.Serialize(config, opts);
        await File.WriteAllTextAsync(ConfigPath, json, ct);

        // Also write tray_info.json (non-sensitive fields for the Tray UI)
        string trayInfoPath = ConfigDir + @"\tray_info.json";
        var trayInfo = new
        {
            agent_id = r.AgentId,
            tenant_id = r.TenantId,
            dashboard_url = r.DashboardUrl,
            api_url = r.ApiUrl
        };
        var trayJson = JsonSerializer.Serialize(trayInfo, opts);
        await File.WriteAllTextAsync(trayInfoPath, trayJson, ct);

        if (OperatingSystem.IsWindows())
        {
            try
            {
                var fileInfo = new FileInfo(ConfigPath);
                var fileSecurity = new System.Security.AccessControl.FileSecurity();
                fileSecurity.SetAccessRuleProtection(true, false);

                var systemSid = new System.Security.Principal.SecurityIdentifier(
                    System.Security.Principal.WellKnownSidType.LocalSystemSid, null);
                fileSecurity.AddAccessRule(new System.Security.AccessControl.FileSystemAccessRule(
                    systemSid,
                    System.Security.AccessControl.FileSystemRights.FullControl,
                    System.Security.AccessControl.AccessControlType.Allow));

                var adminSid = new System.Security.Principal.SecurityIdentifier(
                    System.Security.Principal.WellKnownSidType.BuiltinAdministratorsSid, null);
                fileSecurity.AddAccessRule(new System.Security.AccessControl.FileSystemAccessRule(
                    adminSid,
                    System.Security.AccessControl.FileSystemRights.FullControl,
                    System.Security.AccessControl.AccessControlType.Allow));

                fileInfo.SetAccessControl(fileSecurity);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[Security] Warning: Failed to set ACLs on config file: {ex.Message}");
            }
        }
    }
}

/// <summary>User-facing provision failure — message is safe to display directly.</summary>
public sealed class ProvisionException : Exception
{
    public ProvisionException(string userMessage, Exception? inner = null)
        : base(userMessage, inner) { }
}
