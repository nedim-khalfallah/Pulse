using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

namespace PulseTray
{
    public static class DashboardLinkService
    {
        private const string ConfigPath = @"C:\ProgramData\MediteraSec\Pulse\agent_config.json";
        private static readonly HttpClient _httpClient = new HttpClient();

        static DashboardLinkService()
        {
            _httpClient.Timeout = TimeSpan.FromSeconds(10);
            _httpClient.DefaultRequestHeaders.UserAgent.ParseAdd("PulseTray/1.0");
        }

        public static async Task OpenDashboardAsync()
        {
            string ssoUrl = await GetSSOLinkAsync(null);
            OpenUrl(ssoUrl);
        }

        public static async Task SyncNotificationFilterAsync(bool showCritical, bool showHigh, bool showMedium, bool showLow)
        {
            string agentId = "";
            string apiKey = "";
            string apiUrl = "";

            try
            {
                if (File.Exists(ConfigPath))
                {
                    string json = await File.ReadAllTextAsync(ConfigPath);
                    using (var doc = JsonDocument.Parse(json))
                    {
                        var root = doc.RootElement;
                        if (root.TryGetProperty("agent_id", out var idProp))
                        {
                            agentId = idProp.GetString() ?? "";
                        }
                        if (root.TryGetProperty("api_key", out var keyProp))
                        {
                            apiKey = keyProp.GetString() ?? "";
                        }
                        if (root.TryGetProperty("api_url", out var apiProp))
                        {
                            apiUrl = apiProp.GetString() ?? "";
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Program.WriteLog($"Failed to parse agent config in SyncNotificationFilterAsync: {ex.Message}");
            }

            if (string.IsNullOrEmpty(apiUrl))
            {
                apiUrl = "http://localhost:3001";
            }
            apiUrl = apiUrl.TrimEnd('/');

            if (string.IsNullOrEmpty(agentId) || string.IsNullOrEmpty(apiKey))
            {
                Program.WriteLog("SyncNotificationFilterAsync: Missing agentId or apiKey, skipping sync.");
                return;
            }

            try
            {
                string requestUrl = $"{apiUrl}/api/v1/agents/{agentId}/notification-filter";
                
                if (apiUrl.Contains("localhost") || apiUrl.Contains("127.0.0.1"))
                {
                    System.Net.ServicePointManager.ServerCertificateValidationCallback = (s, cert, chain, ssl) => true;
                }

                using (var request = new HttpRequestMessage(HttpMethod.Post, requestUrl))
                {
                    request.Headers.Add("X-API-Key", apiKey);
                    
                    var payloadObj = new
                    {
                        show_critical = showCritical,
                        show_high = showHigh,
                        show_medium = showMedium,
                        show_low = showLow
                    };
                    string payload = JsonSerializer.Serialize(payloadObj);
                    request.Content = new StringContent(payload, Encoding.UTF8, "application/json");

                    using (var response = await _httpClient.SendAsync(request))
                    {
                        if (response.IsSuccessStatusCode)
                        {
                            Program.WriteLog("SyncNotificationFilterAsync: Successfully synchronized filters with backend.");
                        }
                        else
                        {
                            Program.WriteLog($"SyncNotificationFilterAsync: Backend returned error status code: {response.StatusCode}");
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Program.WriteLog($"SyncNotificationFilterAsync: Failed to sync with backend: {ex.Message}");
            }
        }

        public static async Task OpenAlertAsync(int alertId)
        {
            string ssoUrl = await GetSSOLinkAsync(alertId);
            OpenUrl(ssoUrl);
        }

        private static async Task<string> GetSSOLinkAsync(int? alertId)
        {
            string fallbackDashboardUrl = "https://pulse.mediterasec.com";
            string agentId = "";
            string apiKey = "";
            string apiUrl = "";

            try
            {
                if (File.Exists(ConfigPath))
                {
                    string json = await File.ReadAllTextAsync(ConfigPath);
                    using (var doc = JsonDocument.Parse(json))
                    {
                        var root = doc.RootElement;
                        if (root.TryGetProperty("agent_id", out var idProp))
                        {
                            agentId = idProp.GetString() ?? "";
                        }
                        if (root.TryGetProperty("api_key", out var keyProp))
                        {
                            apiKey = keyProp.GetString() ?? "";
                        }
                        if (root.TryGetProperty("api_url", out var apiProp))
                        {
                            apiUrl = apiProp.GetString() ?? "";
                        }
                        if (root.TryGetProperty("dashboard_url", out var dashProp))
                        {
                            fallbackDashboardUrl = dashProp.GetString() ?? "http://localhost:3000";
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Debug.WriteLine($"Failed to parse agent config: {ex.Message}");
            }

            // Clean up URLs
            if (string.IsNullOrEmpty(apiUrl))
            {
                apiUrl = "http://localhost:3001";
            }
            apiUrl = apiUrl.TrimEnd('/');

            // If we don't have an agent ID or API Key, fall back to plain dashboard
            if (string.IsNullOrEmpty(agentId) || string.IsNullOrEmpty(apiKey))
            {
                return alertId.HasValue 
                    ? $"{fallbackDashboardUrl}/alerts?alertId={alertId.Value}" 
                    : $"{fallbackDashboardUrl}/alerts";
            }

            try
            {
                string requestUrl = $"{apiUrl}/api/v1/agents/{agentId}/dashboard-link";
                
                // Bypass SSL check for localhost development
                if (apiUrl.Contains("localhost") || apiUrl.Contains("127.0.0.1"))
                {
                    System.Net.ServicePointManager.ServerCertificateValidationCallback = (s, cert, chain, ssl) => true;
                }

                using (var request = new HttpRequestMessage(HttpMethod.Post, requestUrl))
                {
                    request.Headers.Add("X-API-Key", apiKey);
                    
                    if (alertId.HasValue)
                    {
                        var payload = JsonSerializer.Serialize(new { alertId = alertId.Value });
                        request.Content = new StringContent(payload, Encoding.UTF8, "application/json");
                    }
                    else
                    {
                        request.Content = new StringContent("{}", Encoding.UTF8, "application/json");
                    }

                    using (var response = await _httpClient.SendAsync(request))
                    {
                        if (response.IsSuccessStatusCode)
                        {
                            string responseJson = await response.Content.ReadAsStringAsync();
                            using (var resDoc = JsonDocument.Parse(responseJson))
                            {
                                if (resDoc.RootElement.TryGetProperty("url", out var urlProp))
                                {
                                    string ssoUrl = urlProp.GetString() ?? "";
                                    if (!string.IsNullOrEmpty(ssoUrl))
                                    {
                                        return ssoUrl;
                                    }
                                }
                            }
                        }
                        else
                        {
                            Debug.WriteLine($"Backend returned error status code: {response.StatusCode}");
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Debug.WriteLine($"Failed to request SSO dashboard link: {ex.Message}");
            }

            // Fallback if HTTP call fails
            return alertId.HasValue 
                ? $"{fallbackDashboardUrl}/alerts?alertId={alertId.Value}" 
                : $"{fallbackDashboardUrl}/alerts";
        }

        private static void OpenUrl(string url)
        {
            try
            {
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            }
            catch (Exception ex)
            {
                Debug.WriteLine($"Failed to open URL in browser: {ex.Message}");
            }
        }

        /// <summary>
        /// Opens the dashboard Sensors page where the admin can trigger an OTA update.
        /// The update check itself runs on the agent polling cycle; this gives the user
        /// a quick path to initiate one manually from the admin dashboard.
        /// </summary>
        public static void CheckForUpdates()
        {
            try
            {
                string dashboardUrl = "https://pulse.mediterasec.com";
                try
                {
                    if (File.Exists(ConfigPath))
                    {
                        using var doc = JsonDocument.Parse(File.ReadAllText(ConfigPath));
                        if (doc.RootElement.TryGetProperty("dashboard_url", out var p))
                        {
                            string u = p.GetString() ?? "";
                            if (!string.IsNullOrEmpty(u)) dashboardUrl = u.TrimEnd('/');
                        }
                    }
                }
                catch { }

                OpenUrl($"{dashboardUrl}/sensors");
            }
            catch (Exception ex)
            {
                Program.WriteLog($"CheckForUpdates failed: {ex.Message}");
            }
        }
    }
}
