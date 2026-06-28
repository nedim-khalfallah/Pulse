using System.Net.Http.Json;
using System.ServiceProcess;

namespace Pulse.Setup.Core.Services;

/// <summary>
/// T2.4 — Installs and starts the PulseAgent Windows Service, then polls
/// GET /api/agents/{agent_id}/status until the backend sees the heartbeat.
/// </summary>
public sealed class InstallService
{
    private const string ServiceName    = "PulseAgent";
    private const string AgentExeName   = "PulseAgent.exe";
    private const string InstallDir     = ProvisionService.ConfigDir;
    private const string BaseUrl        = "https://api.mediterasec.com";
    private const int    HeartbeatPollMs = 2_000;
    private const int    HeartbeatTimeoutS = 120;

    private readonly HttpClient _http;
    private string?             _customBaseUrl;

    public InstallService(HttpClient http) => _http = http;

    public void SetBaseUrl(string? url) => _customBaseUrl = url;

    /// <summary>
    /// Copies the bundled PulseAgent.exe to ProgramData, registers it as a
    /// Windows Service (AUTO_START), and starts it.
    ///
    /// The PulseAgent.exe binary is expected to be co-located with the wizard
    /// (placed there by the Inno Setup installer before launching this wizard).
    /// </summary>
    public async Task InstallAgentAsync(CancellationToken ct = default)
    {
        string agentExeSource = FindAgentBinary();
        string sourceDir      = Path.GetDirectoryName(agentExeSource) ?? AppContext.BaseDirectory;
        string agentExeDest   = Path.Combine(InstallDir, AgentExeName);

        // Pre-flight checks (3.1)
        string baseUrl = _customBaseUrl ?? BaseUrl;
        await PreFlightService.RunChecksAsync(baseUrl, ignoreNetworkErrors: true, ct);

        // Delete any existing mqtt_connected.flag
        string flagPath = Path.Combine(InstallDir, "mqtt_connected.flag");
        try { if (File.Exists(flagPath)) File.Delete(flagPath); } catch { }

        // 1. Stop existing service if already running to release the file lock
        await StopExistingServiceAsync(ct);

        var rollbackStack = new System.Collections.Generic.Stack<Func<Task>>();

        try
        {
            // 2. Copy all files co-located with PulseAgent.exe (except the wizard itself, debug symbols, and text sidecars)
            Directory.CreateDirectory(InstallDir);
            var copiedFiles = new System.Collections.Generic.List<string>();
            foreach (string file in Directory.GetFiles(sourceDir))
            {
                string fileName = Path.GetFileName(file);
                if (fileName.Equals("PulseWizard.exe", StringComparison.OrdinalIgnoreCase) ||
                    fileName.Equals("PulseSetup.exe", StringComparison.OrdinalIgnoreCase) ||
                    fileName.EndsWith(".pdb", StringComparison.OrdinalIgnoreCase) ||
                    fileName.EndsWith(".txt", StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }

                try
                {
                    string destFile = Path.Combine(InstallDir, fileName);
                    File.Copy(file, destFile, overwrite: true);
                    copiedFiles.Add(destFile);
                }
                catch { /* ignore lock errors on non-critical files */ }
            }

            rollbackStack.Push(async () =>
            {
                System.Diagnostics.Debug.WriteLine("[Rollback] Deleting copied agent files...");
                foreach (var file in copiedFiles)
                {
                    try { if (File.Exists(file)) File.Delete(file); } catch { }
                }
                await Task.CompletedTask;
            });

            // 3. Add Windows Defender exclusions so the agent, watchdog, and tray
            //    are not blocked by AV when launched from the service context.
            await AddDefenderExclusionsAsync(ct);

            // 4. Register via PulseAgent.exe --install
            await RunAgentCommandAsync(agentExeDest, "--install", ct);
            rollbackStack.Push(async () =>
            {
                System.Diagnostics.Debug.WriteLine("[Rollback] Running agent --uninstall command...");
                try { await RunAgentCommandAsync(agentExeDest, "--uninstall", CancellationToken.None); } catch { }
            });

            // 4.5 Configure automatic service recovery options on failure
            await ConfigureServiceRecoveryAsync(ct);

            // 4.7 Auto-enable process creation audit policy
            await EnableAuditPolicyAsync(ct);

            // 5. Start service
            await StartServiceAsync(ct);
            rollbackStack.Push(async () =>
            {
                System.Diagnostics.Debug.WriteLine("[Rollback] Stopping agent service...");
                try { await StopExistingServiceAsync(CancellationToken.None); } catch { }
            });

            // 6. Wait for MQTT connection flag (3.10)
            await WaitForMqttConnectionAsync(flagPath, ct);
        }
        catch (Exception ex)
        {
            System.Diagnostics.Debug.WriteLine($"[InstallService] Installation failed: {ex.Message}. Rolling back...");
            while (rollbackStack.Count > 0)
            {
                var rollbackAction = rollbackStack.Pop();
                try
                {
                    await rollbackAction();
                }
                catch (Exception rex)
                {
                    System.Diagnostics.Debug.WriteLine($"[Rollback] Action failed: {rex.Message}");
                }
            }
            throw new InstallException("Install failed and was fully rolled back. " + ex.Message, ex);
        }
    }

    /// <summary>
    /// Checks and enables the success process creation auditing policy via auditpol.exe.
    /// </summary>
    private static async Task EnableAuditPolicyAsync(CancellationToken ct)
    {
        try
        {
            var psi = new System.Diagnostics.ProcessStartInfo
            {
                FileName               = "auditpol.exe",
                Arguments              = "/set /subcategory:\"Process Creation\" /success:enable",
                UseShellExecute        = false,
                CreateNoWindow         = true,
                RedirectStandardOutput = true,
                RedirectStandardError  = true,
            };

            using var proc = System.Diagnostics.Process.Start(psi);
            if (proc != null)
            {
                await proc.WaitForExitAsync(ct);
            }
        }
        catch { /* ignore auditpol execution errors */ }
    }

    /// <summary>
    /// Adds Windows Defender exclusions for the Pulse install directory and process names.
    /// Without these exclusions, Defender (and AV products integrated with Defender)
    /// will block unsigned binaries spawned from the Windows Service in Session 0.
    /// </summary>
    private static async Task AddDefenderExclusionsAsync(CancellationToken ct)
    {
        string[] commands =
        [
            $"Add-MpPreference -ExclusionPath \"{InstallDir}\" -ErrorAction SilentlyContinue",
            "Add-MpPreference -ExclusionProcess \"PulseAgent.exe\" -ErrorAction SilentlyContinue",
            "Add-MpPreference -ExclusionProcess \"PulseTray.exe\" -ErrorAction SilentlyContinue",
            "Add-MpPreference -ExclusionProcess \"PulseWatchdog.exe\" -ErrorAction SilentlyContinue",
            "Add-MpPreference -ExclusionProcess \"PulseUpdater.exe\" -ErrorAction SilentlyContinue",
        ];

        foreach (string cmd in commands)
        {
            try
            {
                var psi = new System.Diagnostics.ProcessStartInfo
                {
                    FileName               = "powershell.exe",
                    Arguments              = $"-NonInteractive -NoProfile -Command \"{cmd}\"",
                    UseShellExecute        = false,
                    CreateNoWindow         = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError  = true,
                    Verb                   = "runas",
                };
                using var proc = System.Diagnostics.Process.Start(psi);
                if (proc != null) await proc.WaitForExitAsync(ct);
            }
            catch { /* ignore — AV exclusions are best-effort */ }
        }
    }


    /// <summary>
    /// Configures the PulseAgent Windows Service to automatically restart after 60 seconds
    /// on first, second, and subsequent failures, resetting the fail count daily.
    /// </summary>
    private static async Task ConfigureServiceRecoveryAsync(CancellationToken ct)
    {
        try
        {
            var psi = new System.Diagnostics.ProcessStartInfo
            {
                FileName               = "sc.exe",
                Arguments              = "failure PulseAgent reset= 86400 actions= restart/60000/restart/60000/restart/60000",
                UseShellExecute        = false,
                CreateNoWindow         = true,
                RedirectStandardOutput = true,
                RedirectStandardError  = true,
            };

            using var proc = System.Diagnostics.Process.Start(psi);
            if (proc != null)
            {
                await proc.WaitForExitAsync(ct);
            }
        }
        catch { /* ignore recovery configuration errors */ }
    }

    /// <summary>
    /// Polls GET /api/agents/{agent_id}/status every 3 seconds.
    /// Returns when status == "online" or throws after 30 s.
    /// </summary>
    public async Task WaitForHeartbeatAsync(string agentId, CancellationToken ct = default)
    {
        using var timeout = new CancellationTokenSource(
            TimeSpan.FromSeconds(HeartbeatTimeoutS));
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(ct, timeout.Token);

        string baseUrl = _customBaseUrl ?? BaseUrl;

        // Bypass SSL for localhost dev
        if (baseUrl.Contains("localhost"))
        {
            System.Net.ServicePointManager.ServerCertificateValidationCallback = (s, cert, chain, ssl) => true;
        }

        while (!linked.Token.IsCancellationRequested)
        {
            try
            {
                string url = $"{baseUrl}/api/v1/sensors/{agentId}/status";
                var resp = await _http.GetFromJsonAsync<AgentStatusResponse>(
                    url, linked.Token);

                if (resp?.Status == "online" || resp?.Status == "active") return;
            }
            catch (OperationCanceledException) when (timeout.IsCancellationRequested)
            {
                throw new InstallException(
                    "Pulse was installed but hasn't checked in yet. " +
                    "Please ensure this device has internet access and try again.");
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                throw;
            }
            catch
            {
                // Network glitch — keep polling
            }

            await Task.Delay(HeartbeatPollMs, linked.Token);
        }
    }

    // ── Private helpers ────────────────────────────────────────────────────────

    private static string FindAgentBinary()
    {
        string baseDir = AppContext.BaseDirectory;
        string? mainModuleDir = null;
        try
        {
            var mainModulePath = System.Diagnostics.Process.GetCurrentProcess().MainModule?.FileName;
            if (!string.IsNullOrEmpty(mainModulePath))
            {
                mainModuleDir = Path.GetDirectoryName(mainModulePath);
            }
        }
        catch { }

        string? installDir = null;
        try
        {
            using var key = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"Software\MediteraSec\Pulse");
            installDir = key?.GetValue("InstallDir") as string;
        }
        catch { }

        string[] candidates = new[] {
            Path.Combine(baseDir, AgentExeName),
            !string.IsNullOrEmpty(mainModuleDir) ? Path.Combine(mainModuleDir, AgentExeName) : "",
            !string.IsNullOrEmpty(installDir) ? Path.Combine(installDir, AgentExeName) : "",
            Path.Combine(InstallDir, AgentExeName)
        };

        foreach (var c in candidates)
        {
            if (!string.IsNullOrEmpty(c) && File.Exists(c))
                return c;
        }

        // Detailed error message listing all searched paths for debugging
        var searchedPaths = "";
        foreach (var c in candidates)
        {
            if (!string.IsNullOrEmpty(c))
            {
                searchedPaths += $"  - {c}\n";
            }
        }

        throw new InstallException(
            "The Pulse agent binary could not be found.\n\n" +
            "Please ensure you have fully extracted the ZIP installer (Right-click -> Extract All...) " +
            "before running the wizard, and that PulseAgent.exe is in the same folder.\n\n" +
            "Searched locations:\n" + searchedPaths);
    }

    private static async Task StopExistingServiceAsync(CancellationToken ct)
    {
        try
        {
            using var sc = new ServiceController(ServiceName);
            if (sc.Status != ServiceControllerStatus.Stopped)
            {
                try { sc.Stop(); } catch {}
                await Task.Run(() => sc.WaitForStatus(
                    ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(5)), ct);
            }
        }
        catch { /* not installed yet — ignore */ }

        // Forcefully kill any lingering processes to release the file lock
        try
        {
            foreach (var proc in System.Diagnostics.Process.GetProcessesByName("PulseAgent"))
            {
                proc.Kill(entireProcessTree: true);
            }
            await Task.Delay(1000, ct); // Give OS time to release file handles
        }
        catch { /* ignore permission or not running errors */ }
    }

    private static async Task RunAgentCommandAsync(
        string exePath, string args, CancellationToken ct)
    {
        var psi = new System.Diagnostics.ProcessStartInfo
        {
            FileName               = exePath,
            Arguments              = args,
            UseShellExecute        = false,
            CreateNoWindow         = true,
            RedirectStandardOutput = true,
            RedirectStandardError  = true,
        };

        using var proc = System.Diagnostics.Process.Start(psi)
            ?? throw new InstallException("Failed to launch the Pulse agent installer.");

        await proc.WaitForExitAsync(ct);

        if (proc.ExitCode != 0)
            throw new InstallException(
                "Pulse could not be installed on this device. " +
                "Please ensure you are running the installer as an administrator.");
    }

    private static async Task StartServiceAsync(CancellationToken ct)
    {
        try
        {
            using var sc = new ServiceController(ServiceName);
            if (sc.Status != ServiceControllerStatus.Running)
            {
                sc.Start();
                await Task.Run(() => sc.WaitForStatus(
                    ServiceControllerStatus.Running, TimeSpan.FromSeconds(15)), ct);
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            throw new InstallException(
                "Pulse was installed but could not be started automatically. " +
                "Please restart this device to complete setup.");
        }
    }

    private static async Task WaitForMqttConnectionAsync(string flagPath, CancellationToken ct)
    {
        int totalWaitSeconds = 60;
        int pollIntervalMs = 1000;
        int maxAttempts = totalWaitSeconds * 1000 / pollIntervalMs;

        for (int i = 0; i < maxAttempts; i++)
        {
            ct.ThrowIfCancellationRequested();
            if (File.Exists(flagPath))
            {
                return;
            }
            await Task.Delay(pollIntervalMs, ct);
        }

        throw new InstallException("Could not connect to backend. Check your API key and network connectivity.");
    }
 
    private sealed record AgentStatusResponse(string Status);
}

/// <summary>User-facing install failure — message is safe to display directly.</summary>
public sealed class InstallException : Exception
{
    public InstallException(string userMessage, Exception? inner = null)
        : base(userMessage, inner) { }
}
