using System;
using System.Drawing;
using System.Windows.Forms;
using System.Text.Json;
using Microsoft.Win32;
using System.Runtime.InteropServices;
using System.Diagnostics;
using System.IO;

namespace PulseTray
{
    public class TrayController : ApplicationContext
    {
        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern bool DestroyIcon(IntPtr handle);

        private readonly NotifyIcon _notifyIcon;
        private readonly PipeClient _pipeClient;
        private readonly SynchronizationContext? _syncContext;
        
        // Severity preferences
        private bool _showCritical = true;
        private bool _showHigh = true;
        private bool _showMedium = false;
        private bool _showLow = false;

        // Runtime states
        private string _status = "protected"; // protected, alert, critical, inactive, suspended
        private bool _agentConnected = false;
        private string _agentVersion = "1.0.0";
        private string _tenantId = "Default";
        private int _daysRemaining = 0;
        private bool _isUpdating = false;        // true while OTA swap is in progress
        private string _pendingUpdateVersion = ""; // version being installed

        // Dynamic Icons cached
        private static readonly Icon ProtectedIcon = GenerateShieldIcon(Color.FromArgb(16, 185, 129)); // Vibrant Green
        private static readonly Icon WarningIcon = GenerateShieldIcon(Color.FromArgb(245, 158, 11), false, true); // Amber
        private static readonly Icon AlertIcon = GenerateShieldIcon(Color.FromArgb(239, 68, 68), false, true); // Red
        private static readonly Icon SuspendedIcon = GenerateShieldIcon(Color.FromArgb(107, 114, 128), true); // Grey with Lock
        private static readonly Icon InactiveIcon = GenerateShieldIcon(Color.FromArgb(156, 163, 175)); // Slate grey
        private static readonly Icon UpdatingIcon = GenerateShieldIcon(Color.FromArgb(59, 130, 246), false, true); // Blue with !

        public TrayController()
        {
            _syncContext = SynchronizationContext.Current;

            // 1. Load configuration and preferences
            LoadPrefs();
            LoadAgentConfig();

            // 2. Register for startup
            StartupRegistrar.Register();

            // 3. Initialize Named Pipe client
            _pipeClient = new PipeClient();
            _pipeClient.OnConnected += HandleConnected;
            _pipeClient.OnDisconnected += HandleDisconnected;
            _pipeClient.OnStatusUpdate += HandleStatusUpdate;
            _pipeClient.OnNewAlert += HandleNewAlert;
            _pipeClient.OnSuspended += HandleSuspended;
            _pipeClient.OnGracePeriod += HandleGracePeriod;
            _pipeClient.OnNotificationFilter += HandleNotificationFilter;
            _pipeClient.OnUpdateStarting += HandleUpdateStarting;
            _pipeClient.OnUpdateComplete += HandleUpdateComplete;
            _pipeClient.OnUpdateFailed += HandleUpdateFailed;

            // 4. Create the tray icon
            _notifyIcon = new NotifyIcon
            {
                Icon = InactiveIcon,
                Text = "Pulse — Connecting to agent...",
                Visible = true
            };

            // Double click opens the dashboard
            _notifyIcon.DoubleClick += (s, e) => OpenDashboard();

            // Build initial menu
            RebuildContextMenu();

            // 5. Start the Named Pipe client
            _pipeClient.Start();
        }

        private static Icon GenerateShieldIcon(Color color, bool drawLock = false, bool drawWarning = false)
        {
            using (Bitmap bmp = new Bitmap(32, 32))
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);

                // Define a smooth shield shape
                PointF[] shieldPoints = new PointF[]
                {
                    new PointF(16, 2),
                    new PointF(28, 6),
                    new PointF(28, 18),
                    new PointF(16, 29),
                    new PointF(4, 18),
                    new PointF(4, 6)
                };

                // Fill shield body
                using (var brush = new SolidBrush(color))
                {
                    g.FillPolygon(brush, shieldPoints);
                }

                // Draw shield border
                using (var pen = new Pen(Color.FromArgb(200, 255, 255, 255), 2.5f))
                {
                    g.DrawPolygon(pen, shieldPoints);
                }

                if (drawLock)
                {
                    // Draw padlock shackle
                    using (var lockPen = new Pen(Color.White, 2f))
                    {
                        g.DrawArc(lockPen, 11, 7, 10, 10, 180, 180);
                    }
                    // Draw padlock body
                    using (var lockBrush = new SolidBrush(Color.White))
                    {
                        g.FillRectangle(lockBrush, 9, 13, 14, 10);
                    }
                }
                else if (drawWarning)
                {
                    // Draw bold exclamation mark in center
                    using (var font = new Font("Segoe UI", 12f, FontStyle.Bold))
                    using (var textBrush = new SolidBrush(Color.White))
                    {
                        g.DrawString("!", font, textBrush, 12, 4);
                    }
                }

                IntPtr hIcon = bmp.GetHicon();
                Icon icon = Icon.FromHandle(hIcon);
                // Note: hIcon is cloned inside Icon.FromHandle, but we should destroy the original hIcon to avoid leak
                DestroyIcon(hIcon);
                return icon;
            }
        }

        private void LoadPrefs()
        {
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(@"Software\MediteraSec\Pulse\TrayPrefs", false))
                {
                    if (key != null)
                    {
                        _showCritical = Convert.ToBoolean(key.GetValue("FilterCritical", true));
                        _showHigh = Convert.ToBoolean(key.GetValue("FilterHigh", true));
                        _showMedium = Convert.ToBoolean(key.GetValue("FilterMedium", false));
                        _showLow = Convert.ToBoolean(key.GetValue("FilterLow", false));
                    }
                }
            }
            catch { }
        }

        private void SavePrefs()
        {
            try
            {
                using (var key = Registry.CurrentUser.CreateSubKey(@"Software\MediteraSec\Pulse\TrayPrefs"))
                {
                    if (key != null)
                    {
                        key.SetValue("FilterCritical", _showCritical);
                        key.SetValue("FilterHigh", _showHigh);
                        key.SetValue("FilterMedium", _showMedium);
                        key.SetValue("FilterLow", _showLow);
                    }
                }
            }
            catch { }
        }

        private void SyncNotificationPrefs()
        {
            System.Threading.Tasks.Task.Run(async () =>
            {
                try
                {
                    await DashboardLinkService.SyncNotificationFilterAsync(_showCritical, _showHigh, _showMedium, _showLow);
                }
                catch (Exception ex)
                {
                    Program.WriteLog($"SyncNotificationPrefs failed: {ex.Message}");
                }
            });
        }

        private void LoadAgentConfig()
        {
            try
            {
                string configPath = @"C:\ProgramData\MediteraSec\Pulse\agent_config.json";
                if (File.Exists(configPath))
                {
                    string json = File.ReadAllText(configPath);
                    using (var doc = JsonDocument.Parse(json))
                    {
                        var root = doc.RootElement;
                        if (root.TryGetProperty("tenant_id", out var tenantProp))
                        {
                            _tenantId = tenantProp.GetString() ?? "Default";
                        }
                    }
                }
            }
            catch { }
        }

        private void RebuildContextMenu()
        {
            var menu = new ContextMenuStrip();

            // Header info
            var header = new ToolStripMenuItem($"🛡 Pulse v{_agentVersion}") { Enabled = false };
            header.Font = new Font(header.Font, FontStyle.Bold);
            menu.Items.Add(header);

            // Status message
            string statusStr = _isUpdating
                ? $"🔄 Updating to v{_pendingUpdateVersion}..."
                : _status switch
                {
                    "protected" => "✅ Protection: Active",
                    "alert" => "⚠️ Notice: Active Threats Detained",
                    "critical" => "🚨 Alert: Critical Host Breach",
                    "suspended" => "🔒 Subscription Suspended",
                    "inactive" => "⚪ Protection: Paused (Maintenance)",
                    "grace_period" => $"⚠️ Subscription Expiring ({_daysRemaining} days left)",
                    _ => "⚪ Protection: Suspended/Inactive"
                };
            menu.Items.Add(new ToolStripMenuItem(statusStr) { Enabled = false });

            // Connection sync indicator
            string connStr = _agentConnected ? "🕐 Sync status: Connected" : "❌ Sync status: Offline";
            menu.Items.Add(new ToolStripMenuItem(connStr) { Enabled = false });

            menu.Items.Add(new ToolStripSeparator());

            // Alert level checkboxes submenu
            var alertSubmenu = new ToolStripMenuItem("Alert Notifications");
            
            var critItem = new ToolStripMenuItem("Critical Alerts", null, (s, e) => { _showCritical = !_showCritical; SavePrefs(); SyncNotificationPrefs(); RebuildContextMenu(); }) { Checked = _showCritical, CheckOnClick = true };
            var highItem = new ToolStripMenuItem("High Severity", null, (s, e) => { _showHigh = !_showHigh; SavePrefs(); SyncNotificationPrefs(); RebuildContextMenu(); }) { Checked = _showHigh, CheckOnClick = true };
            var medItem = new ToolStripMenuItem("Medium Severity", null, (s, e) => { _showMedium = !_showMedium; SavePrefs(); SyncNotificationPrefs(); RebuildContextMenu(); }) { Checked = _showMedium, CheckOnClick = true };
            var lowItem = new ToolStripMenuItem("Low Severity", null, (s, e) => { _showLow = !_showLow; SavePrefs(); SyncNotificationPrefs(); RebuildContextMenu(); }) { Checked = _showLow, CheckOnClick = true };

            alertSubmenu.DropDownItems.Add(critItem);
            alertSubmenu.DropDownItems.Add(highItem);
            alertSubmenu.DropDownItems.Add(medItem);
            alertSubmenu.DropDownItems.Add(lowItem);
            menu.Items.Add(alertSubmenu);

            menu.Items.Add(new ToolStripSeparator());

            // Actions
            menu.Items.Add(new ToolStripMenuItem("Open Security Dashboard ↗", null, (s, e) => OpenDashboard()));
            menu.Items.Add(new ToolStripMenuItem("Check for updates...", null, (s, e) => DashboardLinkService.CheckForUpdates()));
            menu.Items.Add(new ToolStripMenuItem("About Pulse...", null, (s, e) => ShowAboutDialog()));

            menu.Items.Add(new ToolStripSeparator());

            // Exit
            menu.Items.Add(new ToolStripMenuItem("Exit", null, (s, e) => ExitApp()));

            _notifyIcon.ContextMenuStrip = menu;
        }

        private void UpdateTrayState()
        {
            Icon newIcon = InactiveIcon;
            string tooltip = "Pulse — Connecting to agent...";

            if (_isUpdating)
            {
                newIcon = UpdatingIcon;
                tooltip = $"Pulse — Updating to v{_pendingUpdateVersion}...";
            }
            else if (_agentConnected)
            {
                switch (_status)
                {
                    case "protected":
                        newIcon = ProtectedIcon;
                        tooltip = $"Pulse v{_agentVersion} — Protected";
                        break;
                    case "alert":
                        newIcon = WarningIcon;
                        tooltip = "Pulse — Warning: Threats Detected";
                        break;
                    case "critical":
                        newIcon = AlertIcon;
                        tooltip = "Pulse — Critical Security Alert!";
                        break;
                    case "suspended":
                        newIcon = SuspendedIcon;
                        tooltip = "Pulse — Protection Suspended";
                        break;
                    case "inactive":
                        newIcon = InactiveIcon;
                        tooltip = "Pulse — Protection Paused";
                        break;
                    case "grace_period":
                        newIcon = WarningIcon;
                        tooltip = $"Pulse — Warning: Subscription Expiring Soon ({_daysRemaining} days left)";
                        break;
                    default:
                        newIcon = InactiveIcon;
                        tooltip = "Pulse — Status Unknown";
                        break;
                }
            }
            else
            {
                newIcon = InactiveIcon;
                tooltip = "Pulse — Agent Service Offline";
            }

            _notifyIcon.Icon = newIcon;
            _notifyIcon.Text = tooltip.Length >= 64 ? tooltip.Substring(0, 60) + "..." : tooltip;

            RebuildContextMenu();
        }

        private void RunOnUi(Action action)
        {
            if (_syncContext != null)
            {
                _syncContext.Post(_ => action(), null);
            }
            else
            {
                action();
            }
        }

        private void HandleConnected() => RunOnUi(() =>
        {
            Program.WriteLog("IPC client connected to agent pipe.");
            _agentConnected = true;
            UpdateTrayState();
        });

        private void HandleDisconnected() => RunOnUi(() =>
        {
            Program.WriteLog("IPC client disconnected from agent pipe.");
            _agentConnected = false;
            UpdateTrayState();
        });

        private void HandleStatusUpdate(string status) => RunOnUi(() =>
        {
            Program.WriteLog($"Status update received: {status}");
            _status = status.ToLower();
            UpdateTrayState();
        });

        private void HandleNewAlert(JsonElement root) => RunOnUi(() =>
        {
            try
            {
                int alertId = root.TryGetProperty("alert_id", out var idProp) ? idProp.GetInt32() : 0;
                string severity = root.TryGetProperty("severity", out var sevProp) ? sevProp.GetString() ?? "low" : "low";
                string title = root.TryGetProperty("title", out var titleProp) ? titleProp.GetString() ?? "Security Notice" : "Security Notice";
                string desc = root.TryGetProperty("description", out var descProp) ? descProp.GetString() ?? "" : "";

                Program.WriteLog($"New alert received: Id={alertId}, Severity={severity}, Title='{title}'");

                // Apply severity filtering
                bool shouldShow = severity.ToLower() switch
                {
                    "critical" => _showCritical,
                    "high" => _showHigh,
                    "medium" => _showMedium,
                    "low" => _showLow,
                    _ => false
                };

                Program.WriteLog($"Alert filtering: shouldShow={shouldShow} (filters: crit={_showCritical}, high={_showHigh}, med={_showMedium}, low={_showLow})");

                if (shouldShow)
                {
                    ToastNotificationService.ShowAlert(alertId, severity, title, desc);
                }

                // If alert is critical or high, temporarily change tray status icon until next heartbeat
                if (severity.ToLower() == "critical")
                {
                    _status = "critical";
                    UpdateTrayState();
                }
                else if (severity.ToLower() == "high" && _status == "protected")
                {
                    _status = "alert";
                    UpdateTrayState();
                }
            }
            catch (Exception ex)
            {
                Program.WriteLog($"HandleNewAlert failed: {ex.Message}");
            }
        });

        private void HandleSuspended(string reason, string message) => RunOnUi(() =>
        {
            _status = "suspended";
            UpdateTrayState();
            ToastNotificationService.ShowSuspension(reason, message);
        });

        private void HandleGracePeriod(int daysRemaining) => RunOnUi(() =>
        {
            _status = "grace_period";
            _daysRemaining = daysRemaining;
            UpdateTrayState();
            RebuildContextMenu();
            ToastNotificationService.ShowGracePeriod(daysRemaining);
        });

        private void HandleNotificationFilter(bool showCritical, bool showHigh, bool showMedium, bool showLow) => RunOnUi(() =>
        {
            _showCritical = showCritical;
            _showHigh = showHigh;
            _showMedium = showMedium;
            _showLow = showLow;
            SavePrefs();
            RebuildContextMenu();
        });

        private void HandleUpdateStarting(string version) => RunOnUi(() =>
        {
            Program.WriteLog($"Update starting: v{version}");
            _isUpdating = true;
            _pendingUpdateVersion = version;
            UpdateTrayState();
            ToastNotificationService.ShowUpdateStarting(version);
        });

        private void HandleUpdateComplete(string version) => RunOnUi(() =>
        {
            Program.WriteLog($"Update complete: v{version}");
            _isUpdating = false;
            _pendingUpdateVersion = "";
            _agentVersion = string.IsNullOrEmpty(version) ? _agentVersion : version;
            UpdateTrayState();
            ToastNotificationService.ShowUpdateComplete(version);
        });

        private void HandleUpdateFailed(string detail) => RunOnUi(() =>
        {
            Program.WriteLog($"Update failed. Detail: {detail}");
            _isUpdating = false;
            _pendingUpdateVersion = "";
            UpdateTrayState();
            ToastNotificationService.ShowUpdateFailed(detail);
        });

        private void OpenDashboard()
        {
            _ = DashboardLinkService.OpenDashboardAsync();
        }

        private void ShowAboutDialog()
        {
            string info = $"Pulse Agent\n" +
                          $"Version: {_agentVersion}\n" +
                          $"Tenant Workspace: {_tenantId}\n" +
                          $"Protection Status: {_status.ToUpper()}\n\n" +
                          $"© 2026 MediteraSec. All rights reserved.";
            MessageBox.Show(info, "About Pulse", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        private void ExitApp()
        {
            _notifyIcon.Visible = false;
            _pipeClient.Stop();
            Application.Exit();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _notifyIcon?.Dispose();
                _pipeClient?.Stop();
            }
            base.Dispose(disposing);
        }
    }
}
