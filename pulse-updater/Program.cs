using System;
using System.IO;
using System.Linq;
using System.ServiceProcess;
using System.Text.Json;
using System.Threading;

namespace PulseUpdater
{
    class Program
    {
        private static readonly string LogFilePath = @"C:\ProgramData\MediteraSec\Pulse\logs\updater.log";

        static void Log(string message)
        {
            var line = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] {message}";
            Console.WriteLine(line);
            try
            {
                var dir = Path.GetDirectoryName(LogFilePath);
                if (!string.IsNullOrEmpty(dir))
                {
                    Directory.CreateDirectory(dir);
                }
                File.AppendAllText(LogFilePath, line + Environment.NewLine);
            }
            catch { }
        }

        static void Main(string[] args)
        {
            Log("PulseUpdater started.");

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
            {
                manifestPath = @"C:\ProgramData\MediteraSec\Pulse\update_manifest.json";
            }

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
                    var root = doc.RootElement;
                    string newBinary = root.GetProperty("new_binary").GetString() ?? "";
                    string backupPath = root.GetProperty("backup_path").GetString() ?? "";
                    string serviceName = root.GetProperty("service_name").GetString() ?? "PulseAgent";

                    Log($"New binary path: {newBinary}");
                    Log($"Backup path: {backupPath}");
                    Log($"Service name: {serviceName}");

                    if (string.IsNullOrEmpty(newBinary) || !File.Exists(newBinary))
                    {
                        Log("Error: New binary file not found.");
                        Environment.Exit(2);
                    }

                    // 1. Stop service
                    Log($"Stopping service '{serviceName}'...");
                    using (var sc = new ServiceController(serviceName))
                    {
                        if (sc.Status != ServiceControllerStatus.Stopped)
                        {
                            try
                            {
                                sc.Stop();
                            }
                            catch (Exception ex)
                            {
                                Log($"Warning calling sc.Stop(): {ex.Message}");
                            }

                            Log("Waiting for service to stop...");
                            sc.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(30));
                        }
                    }
                    Log("Service stopped.");

                    // Force terminate any remaining PulseAgent processes to free locks
                    try
                    {
                        foreach (var p in System.Diagnostics.Process.GetProcessesByName("PulseAgent"))
                        {
                            Log($"Killing process {p.Id}...");
                            p.Kill();
                        }
                        Thread.Sleep(1000); // Wait for file handles to be released
                    }
                    catch (Exception ex)
                    {
                        Log($"Warning terminating processes: {ex.Message}");
                    }

                    // 2. Backup old binary
                    string targetDir = @"C:\ProgramData\MediteraSec\Pulse";
                    string targetBinary = Path.Combine(targetDir, "PulseAgent.exe");

                    if (File.Exists(targetBinary))
                    {
                        Log($"Backing up '{targetBinary}' to '{backupPath}'...");
                        File.Copy(targetBinary, backupPath, overwrite: true);
                    }

                    // 3. Replace binary
                    Log($"Replacing '{targetBinary}' with '{newBinary}'...");
                    File.Copy(newBinary, targetBinary, overwrite: true);

                    // 4. Start service
                    Log($"Starting service '{serviceName}'...");
                    using (var sc = new ServiceController(serviceName))
                    {
                        sc.Start();
                        sc.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(30));
                    }
                    Log("Service started successfully.");

                    // 5. Clean up temp new_binary
                    try
                    {
                        File.Delete(newBinary);
                        Log("Temporary update file cleaned up.");
                    }
                    catch { }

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
