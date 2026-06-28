using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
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

        static string CalculateSHA256(string filePath)
        {
            using (var sha256 = SHA256.Create())
            {
                using (var stream = File.OpenRead(filePath))
                {
                    var hash = sha256.ComputeHash(stream);
                    return BitConverter.ToString(hash).Replace("-", "").ToLowerInvariant();
                }
            }
        }

        private static string GetTargetBinaryPath()
        {
            try
            {
                using (var key = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"Software\MediteraSec\Pulse"))
                {
                    string? dir = key?.GetValue("InstallDir") as string;
                    if (!string.IsNullOrEmpty(dir))
                    {
                        return Path.Combine(dir, "PulseAgent.exe");
                    }
                }
            }
            catch { }
            return Path.Combine(DataDir, "PulseAgent.exe");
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
                    string newVersion   = root.TryGetProperty("version", out var vEl) ? vEl.GetString() ?? "" : "";

                    if (root.TryGetProperty("binaries", out var binariesEl) && binariesEl.ValueKind == JsonValueKind.Array)
                    {
                        Log("Multi-binary manifest detected.");
                        bool hasAgent = false;
                        foreach (var bin in binariesEl.EnumerateArray())
                        {
                            string name = bin.GetProperty("name").GetString() ?? "";
                            if (name.Equals("PulseAgent.exe", StringComparison.OrdinalIgnoreCase))
                            {
                                hasAgent = true;
                            }
                        }

                        string serviceName = root.TryGetProperty("service_name", out var sEl) ? sEl.GetString() ?? "PulseAgent" : "PulseAgent";
                        string backupPath = root.TryGetProperty("backup_path", out var bEl) ? bEl.GetString() ?? "" : "";

                        // Read old version
                        string oldVersion = "(unknown)";
                        try
                        {
                            var existing = FileVersionInfo.GetVersionInfo(GetTargetBinaryPath());
                            oldVersion = existing.ProductVersion ?? "(unknown)";
                        }
                        catch { }

                        if (hasAgent)
                        {
                            Log("Updating PulseAgent.exe. Stopping service first.");
                            // 1. Stop service
                            Log($"Stopping service '{serviceName}'...");
                            using (var sc = new ServiceController(serviceName))
                            {
                                if (sc.Status != ServiceControllerStatus.Stopped)
                                {
                                    try { sc.Stop(); }
                                    catch (Exception ex) { Log($"Warning calling sc.Stop(): {ex.Message}"); }
                                    sc.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(30));
                                }
                            }

                            // Kill any lingering agent processes
                            try
                            {
                                foreach (var p in Process.GetProcessesByName("PulseAgent"))
                                {
                                    p.Kill();
                                }
                                Thread.Sleep(1000);
                            }
                            catch { }

                            // 2. Perform updates for all binaries in the manifest
                            var replacedBinaries = new System.Collections.Generic.List<(string Target, string Temp, string Backup)>();
                            try
                            {
                                foreach (var bin in binariesEl.EnumerateArray())
                                {
                                    string name = bin.GetProperty("name").GetString() ?? "";
                                    string tempPath = bin.GetProperty("local_temp_path").GetString() ?? "";

                                    string targetPath;
                                    string binBackupPath;

                                    if (name.Equals("PulseAgent.exe", StringComparison.OrdinalIgnoreCase))
                                    {
                                        targetPath = GetTargetBinaryPath();
                                        binBackupPath = backupPath;
                                    }
                                    else
                                    {
                                        string installDir = Path.GetDirectoryName(GetTargetBinaryPath()) ?? DataDir;
                                        targetPath = Path.Combine(installDir, name);
                                        binBackupPath = Path.Combine(installDir, name + ".bak");
                                    }

                                    // Kill process if it's not the agent (agent is already stopped)
                                    string processName = Path.GetFileNameWithoutExtension(name);
                                    try
                                    {
                                        foreach (var p in Process.GetProcessesByName(processName))
                                        {
                                            p.Kill();
                                        }
                                    }
                                    catch { }

                                    if (File.Exists(targetPath))
                                    {
                                        Log($"Backing up '{targetPath}' to '{binBackupPath}'...");
                                        File.Copy(targetPath, binBackupPath, overwrite: true);
                                    }

                                    Log($"Replacing '{targetPath}' with '{tempPath}'...");
                                    File.Copy(tempPath, targetPath, overwrite: true);
                                    replacedBinaries.Add((targetPath, tempPath, binBackupPath));
                                }

                                // 3. Start service
                                Log($"Starting service '{serviceName}'...");
                                using (var sc = new ServiceController(serviceName))
                                {
                                    sc.Start();
                                    sc.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(30));
                                }

                                // 4. Health check
                                Log("Performing post-start health check (30 seconds)...");
                                bool healthy = true;
                                using (var sc = new ServiceController(serviceName))
                                {
                                    for (int i = 0; i < 10; i++)
                                    {
                                        Thread.Sleep(3000);
                                        sc.Refresh();
                                        if (sc.Status != ServiceControllerStatus.Running)
                                        {
                                            healthy = false;
                                            break;
                                        }
                                    }
                                }

                                if (!healthy)
                                {
                                    throw new Exception("Service unhealthy after update");
                                }
                            }
                            catch (Exception ex)
                            {
                                Log($"Update failed: {ex.Message}. Rolling back all replaced binaries...");
                                // Rollback service
                                try
                                {
                                    using (var sc = new ServiceController(serviceName))
                                    {
                                        if (sc.Status != ServiceControllerStatus.Stopped)
                                        {
                                            sc.Stop();
                                            sc.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(20));
                                        }
                                    }
                                }
                                catch { }

                                foreach (var item in replacedBinaries)
                                {
                                    try
                                    {
                                        if (File.Exists(item.Backup))
                                        {
                                            File.Copy(item.Backup, item.Target, overwrite: true);
                                        }
                                    }
                                    catch { }
                                }

                                try
                                {
                                    using (var sc = new ServiceController(serviceName))
                                    {
                                        sc.Start();
                                        sc.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(30));
                                    }
                                }
                                catch { }

                                File.WriteAllText(FlagFailed, $"rollback_ok:{oldVersion}");
                                Environment.Exit(10);
                            }
                        }
                        else
                        {
                            Log("Agent service update NOT required. Updating other binaries in-place.");
                            foreach (var bin in binariesEl.EnumerateArray())
                            {
                                string name = bin.GetProperty("name").GetString() ?? "";
                                string tempPath = bin.GetProperty("local_temp_path").GetString() ?? "";

                                string installDir = Path.GetDirectoryName(GetTargetBinaryPath()) ?? DataDir;
                                string targetPath = Path.Combine(installDir, name);
                                string binBackupPath = Path.Combine(installDir, name + ".bak");

                                string processName = Path.GetFileNameWithoutExtension(name);
                                Log($"Killing any running '{processName}' processes...");
                                try
                                {
                                    foreach (var p in Process.GetProcessesByName(processName))
                                    {
                                        p.Kill();
                                    }
                                    Thread.Sleep(500);
                                }
                                catch { }

                                if (File.Exists(targetPath))
                                {
                                    Log($"Backing up '{targetPath}' to '{binBackupPath}'...");
                                    File.Copy(targetPath, binBackupPath, overwrite: true);
                                }

                                Log($"Replacing '{targetPath}' with '{tempPath}'...");
                                File.Copy(tempPath, targetPath, overwrite: true);
                            }
                        }

                        // Write success flag and clean up temp files
                        File.WriteAllText(FlagApplied, newVersion);
                        Log($"Wrote {FlagApplied} with version {newVersion}.");

                        foreach (var bin in binariesEl.EnumerateArray())
                        {
                            try
                            {
                                string tempPath = bin.GetProperty("local_temp_path").GetString() ?? "";
                                if (File.Exists(tempPath)) File.Delete(tempPath);
                            }
                            catch { }
                        }
                        Log("Update completed successfully.");
                    }
                    else
                    {
                        // Classic single binary update logic
                        string newBinary    = root.GetProperty("new_binary").GetString()  ?? "";
                        string backupPath   = root.GetProperty("backup_path").GetString() ?? "";
                        string serviceName  = root.GetProperty("service_name").GetString() ?? "PulseAgent";
                        string expectedChecksum = root.TryGetProperty("checksum", out var hashEl) ? hashEl.GetString() ?? "" : "";

                        // Read current version from the existing binary's manifest before overwriting
                        string oldVersion = "(unknown)";
                        try
                        {
                            var existing = FileVersionInfo.GetVersionInfo(GetTargetBinaryPath());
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

                        if (!string.IsNullOrEmpty(expectedChecksum))
                        {
                            Log("Verifying SHA-256 checksum of downloaded binary...");
                            string actualChecksum = CalculateSHA256(newBinary);
                            if (!string.Equals(actualChecksum, expectedChecksum, StringComparison.OrdinalIgnoreCase))
                            {
                                Log($"Error: SHA-256 checksum mismatch! Expected: {expectedChecksum}, Actual: {actualChecksum}");
                                Environment.Exit(4);
                            }
                            Log("Checksum verification passed successfully.");
                        }
                        else
                        {
                            Log("Warning: No expected checksum found in manifest. Skipping checksum verification.");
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
                        string targetBinary = GetTargetBinaryPath();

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

                        // Write success flag for the agent to read on restart
                        File.WriteAllText(FlagApplied, newVersion);
                        Log($"Wrote {FlagApplied} with version {newVersion}.");

                        // ── 5. Post-start health check (poll for 30 seconds) ─
                        Log("Performing post-start health check (30 seconds)...");
                        bool healthy = true;
                        using (var sc = new ServiceController(serviceName))
                        {
                            for (int i = 0; i < 10; i++)
                            {
                                Thread.Sleep(3000);
                                sc.Refresh();
                                if (sc.Status != ServiceControllerStatus.Running)
                                {
                                    Log($"Service is '{sc.Status}' during health check — new binary appears unhealthy.");
                                    healthy = false;
                                    break;
                                }
                            }
                        }

                        if (!healthy)
                        {
                            Rollback(serviceName, backupPath, targetBinary, oldVersion);
                            return;
                        }
                        Log("Update completed successfully.");
                    }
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
