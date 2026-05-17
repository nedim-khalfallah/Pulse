using System.Windows;
using Pulse.Setup.Core.Services;

namespace Pulse.Setup.UI;

/// <summary>
/// T2.11 — Silent update mode.
/// When launched by the installer with --silent --update, skip the wizard UI
/// entirely and tell the already-installed PulseAgent.exe to check for updates.
/// </summary>
public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        // Parse args before the WPF window initialises
        var args = e.Args;

        bool silent = args.Contains("--silent", StringComparer.OrdinalIgnoreCase);
        bool update = args.Contains("--update", StringComparer.OrdinalIgnoreCase);

        if (silent && update)
        {
            RunSilentUpdate();
            Shutdown(0);
            return; // do not call base — no window
        }

        base.OnStartup(e);
    }

    /// <summary>
    /// Runs PulseAgent.exe --update in the background and exits.
    /// No UI shown — this path is used by automated installer re-runs.
    /// </summary>
    private static void RunSilentUpdate()
    {
        const string agentExe = ProvisionService.ConfigDir + @"\PulseAgent.exe";
        if (!System.IO.File.Exists(agentExe)) return;

        var psi = new System.Diagnostics.ProcessStartInfo
        {
            FileName        = agentExe,
            Arguments       = "--update",
            UseShellExecute = false,
            CreateNoWindow  = true,
        };

        try { System.Diagnostics.Process.Start(psi); }
        catch { /* best-effort */ }
    }
}
