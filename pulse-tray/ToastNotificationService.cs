using System;
using System.Diagnostics;
using System.IO;
using System.Text.Json;
using Microsoft.Toolkit.Uwp.Notifications;

namespace PulseTray
{
    public static class ToastNotificationService
    {
        private static string _dashboardUrl = "http://localhost:3000";

        static ToastNotificationService()
        {
            // Try to resolve the dashboard URL from the agent config if possible
            try
            {
                string configPath = @"C:\ProgramData\MediteraSec\Pulse\agent_config.json";
                if (File.Exists(configPath))
                {
                    string json = File.ReadAllText(configPath);
                    using (var doc = JsonDocument.Parse(json))
                    {
                        var root = doc.RootElement;
                        // If there is an api_url, we can map it to port 3000 for dashboard
                        if (root.TryGetProperty("api_url", out var apiProp))
                        {
                            string url = apiProp.GetString() ?? "";
                            if (!string.IsNullOrEmpty(url))
                            {
                                var uri = new Uri(url);
                                _dashboardUrl = $"{uri.Scheme}://{uri.Host}:3000";
                            }
                        }
                    }
                }
            }
            catch
            {
                // Fallback to default
            }

            // Register Toast Activation Callback
            ToastNotificationManagerCompat.OnActivated += toastArgs =>
            {
                // Executed in background thread when toast is clicked
                string args = toastArgs.Argument;
                if (args.StartsWith("action=view_alert"))
                {
                    try
                    {
                        var queryParams = System.Web.HttpUtility.ParseQueryString(args);
                        string? alertIdStr = queryParams["alert_id"];
                        if (int.TryParse(alertIdStr, out int alertId))
                        {
                            _ = DashboardLinkService.OpenAlertAsync(alertId);
                        }
                        else
                        {
                            _ = DashboardLinkService.OpenDashboardAsync();
                        }
                    }
                    catch
                    {
                        // Ignore
                    }
                }
                else if (args == "action=contact_support")
                {
                    try
                    {
                        Process.Start(new ProcessStartInfo($"{_dashboardUrl}/support") { UseShellExecute = true });
                    }
                    catch
                    {
                        // Ignore
                    }
                }
            };
        }

        public static void ShowAlert(int alertId, string severity, string title, string description)
        {
            new ToastContentBuilder()
                .AddHeader("VgAlerts", "VetraGuard Pulse Alert", "action=view_alerts")
                .AddText($"⚠️ {severity.ToUpper()} SECURITY ALERT")
                .AddText(title)
                .AddText(description)
                .AddButton(new ToastButton("View Details", $"action=view_alert&alert_id={alertId}")
                {
                    ActivationType = ToastActivationType.Foreground
                })
                .AddButton(new ToastButtonDismiss("Dismiss"))
                .Show();
        }

        public static void ShowSuspension(string reason, string message)
        {
            new ToastContentBuilder()
                .AddHeader("VgStatus", "VetraGuard Protection Status", "action=status")
                .AddText("🔒 PROTECTION SUSPENDED")
                .AddText(string.IsNullOrEmpty(message) ? "Your organization's subscription is inactive. Protection has been paused." : message)
                .AddButton(new ToastButton("Contact Support", "action=contact_support")
                {
                    ActivationType = ToastActivationType.Foreground
                })
                .AddButton(new ToastButtonDismiss("Dismiss"))
                .Show();
        }

        public static void ShowGracePeriod(int daysRemaining)
        {
            new ToastContentBuilder()
                .AddHeader("VgStatus", "VetraGuard Protection Status", "action=status")
                .AddText("⚠️ SUBSCRIPTION WARNING")
                .AddText($"Your organization's subscription expires in {daysRemaining} days. Contact your IT administrator to renew.")
                .AddButton(new ToastButton("Renew Now", "action=contact_support")
                {
                    ActivationType = ToastActivationType.Foreground
                })
                .AddButton(new ToastButtonDismiss("Dismiss"))
                .Show();
        }
    }
}
