using System;
using System.Linq;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using Pulse.Setup.Core.Services;

namespace Pulse.Setup.UI;

/// <summary>
/// T2.11 — Silent update and provisioning mode.
/// When launched by the installer with --silent, skip the wizard UI
/// entirely. If --update is passed, tell the already-installed PulseAgent.exe
/// to check for updates. Otherwise, perform a silent provisioning and installation.
/// </summary>
public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        // Parse args before the WPF window initialises
        var args = e.Args;

        bool silent = args.Any(a => a.Equals("--silent", StringComparison.OrdinalIgnoreCase));
        bool update = args.Any(a => a.Equals("--update", StringComparison.OrdinalIgnoreCase));

        string? tokenArg = null;
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (args[i].Equals("--token", StringComparison.OrdinalIgnoreCase))
            {
                tokenArg = args[i + 1].Trim();
                break;
            }
        }

        if (silent)
        {
            if (update)
            {
                RunSilentUpdate();
                Shutdown(0);
                return; // do not call base — no window
            }
            else
            {
                int exitCode = Task.Run(async () => await RunSilentProvisionAsync(tokenArg)).GetAwaiter().GetResult();
                Shutdown(exitCode);
                return; // do not call base — no window
            }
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

    /// <summary>
    /// Performs provisioning and installation silently in the background.
    /// </summary>
    private static async Task<int> RunSilentProvisionAsync(string? tokenArg)
    {
        try
        {
            string? token = tokenArg;
            if (string.IsNullOrWhiteSpace(token))
            {
                token = TokenReader.ReadEmbeddedToken();
            }

            if (string.IsNullOrWhiteSpace(token))
            {
                Console.Error.WriteLine("Error: No provision token was found or supplied.");
                return 1;
            }

            string? serverUrl = TokenReader.ReadServerUrl();

            using var http = new HttpClient();
            var provision = new ProvisionService(http);
            var install = new InstallService(http);

            if (!string.IsNullOrWhiteSpace(serverUrl))
            {
                install.SetBaseUrl(serverUrl);
            }

            Console.WriteLine("Provisioning agent silently...");
            var res = await provision.ProvisionAsync(token, serverUrl, CancellationToken.None);
            Console.WriteLine($"Provisioned successfully. Agent ID: {res.AgentId}");

            Console.WriteLine("Installing agent service...");
            await install.InstallAgentAsync(CancellationToken.None);
            Console.WriteLine("Agent service installed and started.");

            Console.WriteLine("Waiting for agent heartbeat...");
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
            await install.WaitForHeartbeatAsync(res.AgentId, cts.Token);
            Console.WriteLine("Heartbeat confirmed. Protection is active!");
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"Error during silent installation: {ex.Message}");
            return 2;
        }
    }
}
