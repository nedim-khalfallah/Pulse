using System;
using System.Diagnostics;
using System.IO;
using System.Text.Json;
using Microsoft.Toolkit.Uwp.Notifications;
using Microsoft.Win32;

namespace PulseTray
{
    public static class ToastNotificationService
    {
        private const string Aumid = "MediteraSec.PulseTray";
        private static string _dashboardUrl = "https://pulse.mediterasec.com";

        static ToastNotificationService()
        {
            // 1. Register AUMID in the registry so Windows can route toasts to this process.
            //    This is required for unpackaged Win32 apps — without it Windows silently
            //    discards every toast even though the builder's .Show() call succeeds.
            EnsureAumidRegistered();

            // 2. Read dashboard URL from tray info config
            try
            {
                string configPath = @"C:\ProgramData\MediteraSec\Pulse\tray_info.json";
                if (File.Exists(configPath))
                {
                    using var doc = JsonDocument.Parse(File.ReadAllText(configPath));
                    if (doc.RootElement.TryGetProperty("dashboard_url", out var p))
                    {
                        string url = p.GetString() ?? "";
                        if (!string.IsNullOrEmpty(url))
                            _dashboardUrl = url.TrimEnd('/');
                    }
                }
            }
            catch { }

            // 3. Wire up toast action callbacks
            ToastNotificationManagerCompat.OnActivated += toastArgs =>
            {
                string args = toastArgs.Argument ?? "";
                try
                {
                    if (args.StartsWith("action=view_alert"))
                    {
                        var qs = System.Web.HttpUtility.ParseQueryString(args);
                        if (int.TryParse(qs["alert_id"], out int id))
                            _ = DashboardLinkService.OpenAlertAsync(id);
                        else
                            _ = DashboardLinkService.OpenDashboardAsync();
                    }
                    else if (args.Contains("contact_support"))
                    {
                        Process.Start(new ProcessStartInfo($"{_dashboardUrl}/support")
                            { UseShellExecute = true });
                    }
                }
                catch { }
            };
        }

        // ── AUMID bootstrap ────────────────────────────────────────────────────

        internal static void EnsureAumidRegistered()
        {
            try
            {
                const string regPath = @"SOFTWARE\Classes\AppUserModelId\" + Aumid;
                using var key = Registry.CurrentUser.CreateSubKey(regPath, true);
                key?.SetValue("DisplayName", "Pulse");
                key?.SetValue("IconUri",
                    @"C:\ProgramData\MediteraSec\Pulse\PulseTray.exe");
            }
            catch { }
        }

        // ── Public API ─────────────────────────────────────────────────────────

        private static string CleanMarkdown(string text)
        {
            if (string.IsNullOrEmpty(text)) return "";

            var lines = text.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.None);
            var resultLines = new System.Collections.Generic.List<string>();

            foreach (var line in lines)
            {
                string cleaned = line.Trim();

                // Skip horizontal rules
                if (cleaned.StartsWith("---") || cleaned.StartsWith("***"))
                    continue;

                // Skip code block boundaries (e.g. ```bash)
                if (cleaned.StartsWith("```"))
                    continue;

                // Remove header indicators (e.g. ###)
                if (cleaned.StartsWith("#"))
                {
                    cleaned = cleaned.TrimStart('#').Trim();
                }

                // Remove bullet list indicators and format with bullet point
                if (cleaned.StartsWith("* ") || cleaned.StartsWith("- ") || cleaned.StartsWith("+ "))
                {
                    cleaned = "• " + cleaned.Substring(2).Trim();
                }

                // Strip bold, italic, and inline code markers
                cleaned = cleaned.Replace("**", "").Replace("__", "");
                cleaned = cleaned.Replace("*", "").Replace("_", "");
                cleaned = cleaned.Replace("`", "");

                if (!string.IsNullOrEmpty(cleaned))
                {
                    resultLines.Add(cleaned);
                }
            }

            return string.Join("\n", resultLines);
        }

        public static void ShowAlert(int alertId, string severity, string title, string description)
        {
            try
            {
                string icon = severity.ToLower() switch
                {
                    "critical" => "🔴",
                    "high"     => "🟠",
                    "medium"   => "🟡",
                    _          => "🔵"
                };

                string cleanedDesc = CleanMarkdown(description);

                new ToastContentBuilder()
                    .AddText($"{icon} {severity.ToUpper()} SECURITY ALERT")
                    .AddText(title)
                    .AddText(cleanedDesc)
                    .AddButton(new ToastButton("See More",
                        $"action=view_alert&alert_id={alertId}")
                    {
                        ActivationType = ToastActivationType.Foreground
                    })
                    .AddButton(new ToastButtonDismiss("Dismiss"))
                    .Show(toast =>
                    {
                        toast.Tag   = $"alert-{alertId}";
                        toast.Group = "pulse-alerts";
                    });

                Program.WriteLog($"Toast shown for alert {alertId} ({severity})");
            }
            catch (Exception ex)
            {
                Program.WriteLog($"ShowAlert failed: {ex.Message}");
            }
        }

        public static void ShowSuspension(string reason, string message)
        {
            try
            {
                new ToastContentBuilder()
                    .AddText("🔒 PROTECTION SUSPENDED")
                    .AddText(string.IsNullOrEmpty(message)
                        ? "Your organization's subscription is inactive. Protection has been paused."
                        : message)
                    .AddButton(new ToastButton("Contact Support", "action=contact_support")
                    {
                        ActivationType = ToastActivationType.Foreground
                    })
                    .AddButton(new ToastButtonDismiss("Dismiss"))
                    .Show();
            }
            catch { }
        }

        public static void ShowGracePeriod(int daysRemaining)
        {
            try
            {
                new ToastContentBuilder()
                    .AddText("⚠️ SUBSCRIPTION WARNING")
                    .AddText($"Your organization's subscription expires in {daysRemaining} days. " +
                             "Contact your IT administrator to renew.")
                    .AddButton(new ToastButton("Renew Now", "action=contact_support")
                    {
                        ActivationType = ToastActivationType.Foreground
                    })
                    .AddButton(new ToastButtonDismiss("Dismiss"))
                    .Show();
            }
            catch { }
        }

        // ── Update lifecycle toasts ────────────────────────────────────────────

        public static void ShowUpdateStarting(string version)
        {
            try
            {
                string versionLabel = string.IsNullOrEmpty(version) ? "a new version" : $"v{version}";
                new ToastContentBuilder()
                    .AddText("🔄 VetraGuard Pulse Updating")
                    .AddText($"Updating to {versionLabel}. Your device remains protected during the update.")
                    .Show(toast =>
                    {
                        toast.Tag   = "update-progress";
                        toast.Group = "pulse-updates";
                    });

                Program.WriteLog($"Toast shown: update starting → {versionLabel}");
            }
            catch (Exception ex)
            {
                Program.WriteLog($"ShowUpdateStarting failed: {ex.Message}");
            }
        }

        public static void ShowUpdateComplete(string version)
        {
            try
            {
                string versionLabel = string.IsNullOrEmpty(version) ? "the latest version" : $"v{version}";
                new ToastContentBuilder()
                    .AddText($"✅ VetraGuard Pulse Updated to {versionLabel}")
                    .AddText("Your device is protected and running the latest agent.")
                    .Show(toast =>
                    {
                        toast.Tag   = "update-progress";
                        toast.Group = "pulse-updates";
                    });

                Program.WriteLog($"Toast shown: update complete → {versionLabel}");
            }
            catch (Exception ex)
            {
                Program.WriteLog($"ShowUpdateComplete failed: {ex.Message}");
            }
        }

        public static void ShowUpdateFailed(string detail)
        {
            try
            {
                new ToastContentBuilder()
                    .AddText("⚠️ VetraGuard Pulse Update Failed")
                    .AddText("The update could not be applied. Your previous version is still active.")
                    .AddButton(new ToastButton("Contact Support", "action=contact_support")
                    {
                        ActivationType = ToastActivationType.Foreground
                    })
                    .AddButton(new ToastButtonDismiss("Dismiss"))
                    .Show(toast =>
                    {
                        toast.Tag   = "update-progress";
                        toast.Group = "pulse-updates";
                    });

                Program.WriteLog($"Toast shown: update failed. Detail: {detail}");
            }
            catch (Exception ex)
            {
                Program.WriteLog($"ShowUpdateFailed failed: {ex.Message}");
            }
        }
    }
}
