using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using VetraGuard.SensorSetup.Core.Models;

namespace VetraGuard.SensorSetup.Core.Services
{
    /// <summary>
    /// Service for installing the sensor as a Windows service
    /// </summary>
    public class InstallService
    {
        private const string HOST_SERVICE_NAME = "VetraGuardHostSensor";
        private const string HOST_SENSOR_EXE_NAME = "VetraGuardHostSensor.exe";
        
        private const string NETWORK_SERVICE_NAME = "VetraGuardNetworkSensor";
        private const string NETWORK_SENSOR_EXE_NAME = "VetraGuardNetworkSensor.exe";

        /// <summary>
        /// Get local IP address
        /// </summary>
        public string GetLocalIPAddress()
        {
            try
            {
                var host = Dns.GetHostEntry(Dns.GetHostName());
                foreach (var ip in host.AddressList)
                {
                    if (ip.AddressFamily == AddressFamily.InterNetwork)
                    {
                        return ip.ToString();
                    }
                }
                return "127.0.0.1";
            }
            catch
            {
                return "127.0.0.1";
            }
        }

        /// <summary>
        /// Copy sensor binary to installation directory
        /// </summary>
        public async Task<(bool Success, string? Error)> CopySensorBinary(SensorType sensorType = SensorType.HostSensor)
        {
            try
            {
                var (sensorFolder, exeName, configName) = sensorType == SensorType.NetworkSensor
                    ? ("network-sensor", NETWORK_SENSOR_EXE_NAME, "network_sensor_config.json")
                    : ("host-sensor", HOST_SENSOR_EXE_NAME, "sensor_config.json");

                // Source: assume sensor executable is in a known location relative to this installer
                var currentDir = AppDomain.CurrentDomain.BaseDirectory;
                var sourcePath = Path.Combine(currentDir, "..", "..", "..", "..", sensorFolder, "build", "bin", "Release", exeName);
                sourcePath = Path.GetFullPath(sourcePath);

                // Destination: C:\Program Files\VetraGuard
                var destDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "VetraGuard");
                var destPath = Path.Combine(destDir, exeName);

                // Check if source exists
                if (!File.Exists(sourcePath))
                {
                    return (false, $"Sensor executable not found at: {sourcePath}. Please build the {sensorType} sensor first.");
                }

                // Create destination directory
                if (!Directory.Exists(destDir))
                {
                    Directory.CreateDirectory(destDir);
                }

                // Copy config file
                var configSource = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), 
                    "VetraGuard", configName);
                var configDest = Path.Combine(destDir, configName);
                
                if (File.Exists(configSource))
                {
                    await Task.Run(() => File.Copy(configSource, configDest, true));
                }

                // Copy executable
                await Task.Run(() => File.Copy(sourcePath, destPath, true));

                return (true, null);
            }
            catch (UnauthorizedAccessException)
            {
                return (false, "Access denied. Please run the installer as Administrator.");
            }
            catch (Exception ex)
            {
                return (false, $"Failed to copy sensor binary: {ex.Message}");
            }
        }

        /// <summary>
        /// Install sensor as Windows service using PowerShell
        /// </summary>
        public async Task<(bool Success, string? Error)> InstallWindowsService(SensorType sensorType = SensorType.HostSensor)
        {
            try
            {
                var (serviceName, exeName, displayName, description) = sensorType == SensorType.NetworkSensor
                    ? (NETWORK_SERVICE_NAME, NETWORK_SENSOR_EXE_NAME, "VetraGuard Network Sensor", "VetraGuard network traffic monitoring and analysis agent")
                    : (HOST_SERVICE_NAME, HOST_SENSOR_EXE_NAME, "VetraGuard Host Sensor", "VetraGuard endpoint protection and monitoring agent");

                var exePath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), 
                    "VetraGuard", exeName);

                // Create PowerShell script to install service
                var psScript = $@"
$serviceName = '{serviceName}'
$exePath = '{exePath}'

# Check if service exists
$service = Get-Service -Name $serviceName -ErrorAction SilentlyContinue

if ($service) {{
    Write-Host 'Service already exists, stopping and removing...'
    Stop-Service -Name $serviceName -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    sc.exe delete $serviceName
    Start-Sleep -Seconds 2
}}

# Create service using sc.exe
sc.exe create $serviceName binPath= $exePath start= auto DisplayName= '{displayName}'
sc.exe description $serviceName '{description}'

Write-Host 'Service installed successfully'
";

                var result = await RunPowerShellScript(psScript);
                return result;
            }
            catch (Exception ex)
            {
                return (false, $"Failed to install service: {ex.Message}");
            }
        }

        /// <summary>
        /// Start the Windows service
        /// </summary>
        public async Task<(bool Success, string? Error)> StartService(SensorType sensorType = SensorType.HostSensor)
        {
            try
            {
                var serviceName = sensorType == SensorType.NetworkSensor ? NETWORK_SERVICE_NAME : HOST_SERVICE_NAME;

                var psScript = $@"
Start-Service -Name '{serviceName}' -ErrorAction Stop
Start-Sleep -Seconds 2
$status = (Get-Service -Name '{serviceName}').Status
if ($status -eq 'Running') {{
    Write-Host 'Service started successfully'
}} else {{
    throw 'Service failed to start'
}}
";

                var result = await RunPowerShellScript(psScript);
                return result;
            }
            catch (Exception ex)
            {
                return (false, $"Failed to start service: {ex.Message}");
            }
        }

        /// <summary>
        /// Execute PowerShell script
        /// </summary>
        private async Task<(bool Success, string? Error)> RunPowerShellScript(string script)
        {
            try
            {
                var process = new Process
                {
                    StartInfo = new ProcessStartInfo
                    {
                        FileName = "powershell.exe",
                        Arguments = $"-ExecutionPolicy Bypass -Command \"{script.Replace("\"", "\"\"")}\"",
                        RedirectStandardOutput = true,
                        RedirectStandardError = true,
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        Verb = "runas" // Run as administrator
                    }
                };

                process.Start();
                var output = await process.StandardOutput.ReadToEndAsync();
                var error = await process.StandardError.ReadToEndAsync();
                await process.WaitForExitAsync();

                if (process.ExitCode == 0)
                {
                    return (true, null);
                }
                else
                {
                    return (false, string.IsNullOrEmpty(error) ? output : error);
                }
            }
            catch (Exception ex)
            {
                return (false, ex.Message);
            }
        }
    }
}
