using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.ServiceProcess;
using System.Text.Json;
using System.Threading;

namespace PulseUpdater
{
    class Program
    {
        private static readonly string LogFilePath   = @"C:\ProgramData\MediteraSec\Pulse\logs\updater.log";
        private static readonly string DataDir       = @"C:\ProgramData\MediteraSec\Pulse";
        private static readonly string FlagApplied   = @"C:\ProgramData\MediteraSec\Pulse\update_applied.flag";
        private static readonly string FlagFailed    = @"C:\ProgramData\MediteraSec\Pulse\update_failed.flag";

        static void Log(string message)
        {
            var line = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] {message}";
            Console.WriteLine(line);
            try
            {
                var dir = Path.GetDirectoryName(LogFilePath);
                if (!string.IsNullOrEmpty(dir))
                    Directory.CreateDirectory(dir);
                File.AppendAllText(LogFilePath, line + Environment.NewLine);
            }
            catch { }
        }

        // ── Rollback ──────────────────────────────────────────────────────────
        static void Rollback(string serviceName, string backupPath, string targetBinary, string oldVersion)
        {
            Log("=== ROLLBACK INITIATED ===");
            try
            {
                using (var sc = new ServiceController(serviceName))
                {
                    if (sc.Status != ServiceControllerStatus.Stopped)
                    {
                        try { sc.Stop(); } catch { }
                        sc.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(20));
                    }
                }
            }
            catch (Exception ex) { Log($"Warning stopping service during rollback: {ex.Message}"); }

            // Kill any lingering processes
            try
            {
                foreach (var p in System.Diagnostics.Process.GetProcessesByName("PulseAgent"))
                {
                    Log($"Killing process {p.Id} during rollback...");
                    p.Kill();
                }
                Thread.Sleep(1000);
            }
            catch { }

            if (File.Exists(backupPath))
            {
                Log($"Restoring backup from '{backupPath}' to '{targetBinary}'...");
                File.Copy(backupPath, targetBinary, overwrite: true);
            }
            else
            {
                Log("ERROR: No backup found — cannot restore. Service will remain stopped.");
                File.WriteAllText(FlagFailed, $"no_backup:{oldVersion}");
                Environment.Exit(11);
            }

            try
            {
                using (var sc = new ServiceController(serviceName))
                {
                    sc.Start();
                    sc.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(30));
                }
                Log($"Rollback complete. Service restored to version {oldVersion}.");
                File.WriteAllText(FlagFailed, $"rollback_ok:{oldVersion}");
            }
            catch (Exception ex)
            {
                Log($"ERROR: Service failed to start even after rollback: {ex.Message}");
                File.WriteAllText(FlagFailed, $"rollback_failed:{oldVersion}");
            }

            Environment.Exit(10); // distinct exit code: rollback performed
        }

        static void Main(string[] args)
        {
            Log("PulseUpdater started.");

            // Clean up any stale flags from a previous run
            try { if (File.Exists(FlagApplied)) File.Delete(FlagApplied); } catch { }
            try { if (File.Exists(FlagFailed))  File.Delete(FlagFailed);  } catch { }

            string? manifestPath = null;
            for (int i = 0; i < args.Length - 1; i++)
            {
                if (args[i].Equals("--manifest", StringComparison.OrdinalIgnoreCase))
                {
                    manifestPath = args[i + 1].Trim();
                    break;
                }
            }

            if (string.IsNullOrEmpty(manifestPath))
                manifestPath = @"C:\ProgramData\MediteraSec\Pulse\update_manifest.json";

            Log($"Using manifest: {manifestPath}");

            if (!File.Exists(manifestPath))
            {
                Log($"Error: Manifest file '{manifestPath}' not found.");
                Environment.Exit(1);
            }

            try
            {
                var json = File.ReadAllText(manifestPath);
                using (var doc = JsonDocument.Parse(json))
                {
                    var root        = doc.RootElement;
                    string newBinary    = root.GetProperty("new_binary").GetString()  ?? "";
                    string backupPath   = root.GetProperty("backup_path").GetString() ?? "";
                    string serviceName  = root.GetProperty("service_name").GetString() ?? "PulseAgent";
                    string newVersion   = root.TryGetProperty("version", out var vEl) ? vEl.GetString() ?? "" : "";

                    // Read current version from the existing binary's manifest before overwriting
                    string oldVersion = "(unknown)";
                    try
                    {
                        var existing = FileVersionInfo.GetVersionInfo(
                            Path.Combine(DataDir, "PulseAgent.exe"));
                        oldVersion = existing.ProductVersion ?? "(unknown)";
                    }
                    catch { }

                    Log($"New binary: {newBinary}  |  New version: {newVersion}");
                    Log($"Backup path: {backupPath}  |  Service: {serviceName}");

                    if (string.IsNullOrEmpty(newBinary) || !File.Exists(newBinary))
                    {
                        Log("Error: New binary file not found.");
                        Environment.Exit(2);
                    }

                    // ── 1. Stop service ───────────────────────────────────────
                    Log($"Stopping service '{serviceName}'...");
                    using (var sc = new ServiceController(serviceName))
                    {
                        if (sc.Status != ServiceControllerStatus.Stopped)
                        {
                            try { sc.Stop(); }
                            catch (Exception ex) { Log($"Warning calling sc.Stop(): {ex.Message}"); }

                            Log("Waiting for service to stop...");
                            sc.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(30));
                        }
                    }
                    Log("Service stopped.");

                    // Force terminate any remaining PulseAgent processes
                    try
                    {
                        foreach (var p in System.Diagnostics.Process.GetProcessesByName("PulseAgent"))
                        {
                            Log($"Killing process {p.Id}...");
                            p.Kill();
                        }
                        Thread.Sleep(1000);
                    }
                    catch (Exception ex) { Log($"Warning terminating processes: {ex.Message}"); }

                    // ── 2. Backup old binary ──────────────────────────────────
                    string targetDir    = DataDir;
                    string targetBinary = Path.Combine(targetDir, "PulseAgent.exe");

                    if (File.Exists(targetBinary))
                    {
                        Log($"Backing up '{targetBinary}' to '{backupPath}'...");
                        File.Copy(targetBinary, backupPath, overwrite: true);
                    }

                    // ── 3. Replace binary ─────────────────────────────────────
                    Log($"Replacing '{targetBinary}' with '{newBinary}'...");
                    File.Copy(newBinary, targetBinary, overwrite: true);

                    // ── 4. Start service ──────────────────────────────────────
                    Log($"Starting service '{serviceName}'...");
                    using (var sc = new ServiceController(serviceName))
                    {
                        sc.Start();
                        try
                        {
                            sc.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(30));
                        }
                        catch (Exception startEx)
                        {
                            Log($"Service failed to reach Running state: {startEx.Message}");
                            Rollback(serviceName, backupPath, targetBinary, oldVersion);
                            return; // unreachable — Rollback calls Environment.Exit
                        }
                    }

                    // ── 5. Post-start health check (wait 5 s, re-query status) ─
                    Log("Performing post-start health check...");
                    Thread.Sleep(5000);
                    using (var sc = new ServiceController(serviceName))
                    {
                        sc.Refresh();
                        if (sc.Status != ServiceControllerStatus.Running)
                        {
                            Log($"Service is '{sc.Status}' after 5 s — new binary appears unhealthy.");
                            Rollback(serviceName, backupPath, targetBinary, oldVersion);
                            return;
                        }
                    }
                    Log("Health check passed — service is Running.");

                    // ── 6. Clean up temp new_binary ───────────────────────────
                    try { File.Delete(newBinary); Log("Temporary update file cleaned up."); } catch { }

                    // ── 7. Write success flag for the agent to read on restart ─
                    File.WriteAllText(FlagApplied, newVersion);
                    Log($"Wrote {FlagApplied} with version {newVersion}.");

                    Log("Update completed successfully.");
                }
            }
            catch (Exception ex)
            {
                Log($"Fatal Error during update: {ex.Message}");
                Log(ex.StackTrace ?? "");
                Environment.Exit(3);
            }
        }
    }
}
