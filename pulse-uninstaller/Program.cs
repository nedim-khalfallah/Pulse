using System;
using System.IO;
using System.Diagnostics;
using System.Net.Http;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace PulseUninstaller
{
    class Program
    {
        static async Task Main(string[] args)
        {
            Console.WriteLine("=================================================");
            Console.WriteLine("VetraGuard Pulse Agent - Uninstaller Sequence");
            Console.WriteLine("=================================================");

            string configPath = @"C:\ProgramData\MediteraSec\Pulse\agent_config.json";
            string agentId = "";
            string apiKey = "";
            string apiUrl = "https://api.mediterasec.com";

            // Load agent config first
            if (File.Exists(configPath))
            {
                try
                {
                    string configJson = File.ReadAllText(configPath);
                    using (JsonDocument doc = JsonDocument.Parse(configJson))
                    {
                        var root = doc.RootElement;
                        if (root.TryGetProperty("agent_id", out var idProp)) agentId = idProp.GetString() ?? "";
                        if (root.TryGetProperty("api_key", out var keyProp)) apiKey = keyProp.GetString() ?? "";
                        if (root.TryGetProperty("api_url", out var urlProp)) apiUrl = urlProp.GetString() ?? "https://api.mediterasec.com";
                    }
                    Console.WriteLine($"Loaded config: Agent ID = {agentId}, API URL = {apiUrl}");
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"Warning: Failed to parse agent config: {ex.Message}");
                }
            }

            // Step 1: Stop PulseAgent service
            Console.WriteLine("Stopping PulseAgent service...");
            RunCommand("sc.exe", "stop PulseAgent");
            await Task.Delay(2000);

            // Step 2: Delete PulseAgent service
            Console.WriteLine("Deleting PulseAgent service...");
            RunCommand("sc.exe", "delete PulseAgent");

            // Step 3: Kill watchdog, tray, and agent processes
            Console.WriteLine("Terminating any running VetraGuard processes...");
            KillProcess("PulseWatchdog");
            KillProcess("PulseTray");
            KillProcess("PulseAgent");

            // Step 4: Clean up decoy/canary files
            CleanDecoyFiles();

            // Step 5: Deregister via backend API
            if (!string.IsNullOrEmpty(agentId) && !string.IsNullOrEmpty(apiKey))
            {
                Console.WriteLine("Deregistering agent from backend...");
                await DeregisterAgent(apiUrl, agentId, apiKey);
            }

            // Step 6: Remove PulseTray auto-run registry key
            Console.WriteLine("Removing startup registry entries...");
            try
            {
                using (RegistryKey? key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
                {
                    if (key != null)
                    {
                        key.DeleteValue("PulseTray", false);
                    }
                }
                using (RegistryKey? key = Registry.LocalMachine.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
                {
                    if (key != null)
                    {
                        key.DeleteValue("PulseTray", false);
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Warning: Failed to remove registry values: {ex.Message}");
            }

            // Step 7: Clean up ProgramData folder
            Console.WriteLine("Cleaning up installation directories...");
            try
            {
                string pulseDir = @"C:\ProgramData\MediteraSec\Pulse";
                if (Directory.Exists(pulseDir))
                {
                    foreach (string file in Directory.GetFiles(pulseDir, "*.*", SearchOption.AllDirectories))
                    {
                        if (file.Contains(@"\logs\")) continue;
                        try { File.Delete(file); } catch { }
                    }
                    foreach (string dir in Directory.GetDirectories(pulseDir, "*", SearchOption.AllDirectories))
                    {
                        if (dir.Contains(@"\logs")) continue;
                        try { Directory.Delete(dir, true); } catch { }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Warning: Folder cleanup partially failed: {ex.Message}");
            }

            Console.WriteLine("Uninstall sequence complete.");

            // Self-deletion of the installation directory if executed from there
            if (args.Length > 0 && args[0] == "--remote-wipe")
            {
                Console.WriteLine("Initiating self-deletion...");
                SelfDelete();
            }
        }

        static void RunCommand(string filename, string arguments)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(filename, arguments)
                {
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    RedirectStandardOutput = true
                };
                using (Process? p = Process.Start(psi))
                {
                    p?.WaitForExit(30000);
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error running {filename} {arguments}: {ex.Message}");
            }
        }

        static void KillProcess(string name)
        {
            try
            {
                foreach (var proc in Process.GetProcessesByName(name))
                {
                    Console.WriteLine($"Killing process: {proc.ProcessName} (PID: {proc.Id})");
                    proc.Kill();
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Warning: Failed to kill {name}: {ex.Message}");
            }
        }

        static void CleanDecoyFiles()
        {
            string manifestPath = @"C:\ProgramData\MediteraSec\Pulse\deception_manifest.json";
            string pathsPath = @"C:\ProgramData\MediteraSec\Pulse\deception_manager_paths.json";

            void DeleteFileIfExists(string path)
            {
                if (File.Exists(path))
                {
                    try
                    {
                        File.SetAttributes(path, FileAttributes.Normal);
                        File.Delete(path);
                        Console.WriteLine($"Deleted decoy: {path}");
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"Warning: Failed to delete decoy {path}: {ex.Message}");
                    }
                }
            }

            void ProcessManifest(string path)
            {
                if (File.Exists(path))
                {
                    try
                    {
                        string json = File.ReadAllText(path);
                        using (JsonDocument doc = JsonDocument.Parse(json))
                        {
                            var root = doc.RootElement;
                            if (root.TryGetProperty("canary_files", out var canaryProp))
                            {
                                foreach (var element in canaryProp.EnumerateArray())
                                {
                                    DeleteFileIfExists(element.GetString() ?? "");
                                }
                            }
                            if (root.TryGetProperty("honey_tokens", out var honeyProp))
                            {
                                foreach (var element in honeyProp.EnumerateArray())
                                {
                                    DeleteFileIfExists(element.GetString() ?? "");
                                }
                            }
                        }
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"Warning: Failed to parse manifest {path}: {ex.Message}");
                    }
                }
            }

            ProcessManifest(manifestPath);
            ProcessManifest(pathsPath);
        }

        static async Task DeregisterAgent(string apiUrl, string agentId, string apiKey)
        {
            try
            {
                using (HttpClient client = new HttpClient())
                {
                    client.DefaultRequestHeaders.Add("X-API-Key", apiKey);
                    
                    string baseUrl = apiUrl.TrimEnd('/');
                    if (!baseUrl.Contains("/api/v1"))
                    {
                        baseUrl = $"{baseUrl}/api/v1";
                    }
                    string url = $"{baseUrl}/agents/{agentId}/deregister";
                    
                    HttpResponseMessage response = await client.DeleteAsync(url);
                    if (response.IsSuccessStatusCode)
                    {
                        Console.WriteLine("Successfully deregistered from backend.");
                    }
                    else
                    {
                        Console.WriteLine($"Failed to deregister. Status code: {response.StatusCode}");
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Warning: Failed to contact backend: {ex.Message}");
            }
        }

        static void SelfDelete()
        {
            try
            {
                string myPath = Process.GetCurrentProcess().MainModule?.FileName ?? "";
                if (string.IsNullOrEmpty(myPath)) return;

                string batchPath = Path.Combine(Path.GetTempPath(), "pulse_self_delete.bat");
                string dir = Path.GetDirectoryName(myPath) ?? "";

                string[] lines = {
                    "@echo off",
                    ":loop",
                    "tasklist | find /i \"PulseUninstaller\" >nul",
                    "if not errorlevel 1 (",
                    "    timeout /t 1 /nobreak >nul",
                    "    goto loop",
                    ")",
                    $"rmdir /s /q \"{dir}\"",
                    $"del \"{batchPath}\""
                };

                File.WriteAllLines(batchPath, lines);

                ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", $"/c \"{batchPath}\"")
                {
                    CreateNoWindow = true,
                    UseShellExecute = false
                };
                Process.Start(psi);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Warning: Self delete batch spawn failed: {ex.Message}");
            }
        }
    }
}
