using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Pulse.Setup.Core.Services
{
    public static class PreFlightService
    {
        [DllImport("advapi32.dll", SetLastError = true)]
        private static extern bool AuditQuerySystemPolicy(
            ref Guid pSubCategoryGuids,
            uint dwPolicyCount,
            out IntPtr ppAuditPolicyInformation);

        [DllImport("advapi32.dll")]
        private static extern void AuditFree(IntPtr pBuffer);

        [StructLayout(LayoutKind.Sequential)]
        private struct AUDIT_POLICY_INFORMATION
        {
            public Guid AuditSubCategoryGuid;
            public uint AuditingInformation;
            public Guid AuditCategoryGuid;
        }

        public static async Task RunChecksAsync(string apiUrl, bool ignoreNetworkErrors, CancellationToken ct)
        {
            // 1. Windows build version check (>= 17763 / RS5)
            if (Environment.OSVersion.Platform == PlatformID.Win32NT)
            {
                if (Environment.OSVersion.Version.Build < 17763)
                {
                    throw new InstallException($"Installation blocked: VetraGuard Pulse requires Windows 10 version 1809 (Build 17763) or newer. Current build: {Environment.OSVersion.Version.Build}.");
                }
            }

            // 2. Disk space check (>= 200MB free)
            try
            {
                string root = Path.GetPathRoot(ProvisionService.ConfigDir) ?? @"C:\";
                var drive = new DriveInfo(root);
                if (drive.AvailableFreeSpace < 200 * 1024 * 1024)
                {
                    throw new InstallException($"Installation blocked: Insufficient disk space on drive {root}. At least 200MB of free space is required (found {drive.AvailableFreeSpace / (1024 * 1024)}MB).");
                }
            }
            catch (InstallException) { throw; }
            catch (Exception ex)
            {
                System.Diagnostics.Debug.WriteLine($"[PreFlight] Disk space check failed: {ex.Message}");
            }

            // 3. Network reachability check
            bool networkOk = false;
            try
            {
                var uri = new Uri(apiUrl);
                int port = uri.Port == -1 ? 443 : uri.Port;
                using var tcp = new TcpClient();
                var connectTask = tcp.ConnectAsync(uri.Host, port);
                await Task.WhenAny(connectTask, Task.Delay(5000));
                networkOk = tcp.Connected;
            }
            catch { }

            if (!networkOk && !ignoreNetworkErrors)
            {
                throw new InstallException($"Installation blocked: Unable to connect to the VetraGuard activation servers at {apiUrl}. Please verify your internet connection or check firewall rules.");
            }

            // 4. Port 53 availability
            bool port53Available = true;
            try
            {
                using var socket = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
                socket.Bind(new IPEndPoint(IPAddress.Parse("127.0.0.1"), 53));
            }
            catch
            {
                port53Available = false;
            }

            if (!port53Available)
            {
                System.Diagnostics.Debug.WriteLine("[PreFlight] Port 53 bind test failed. Disabling DNS proxy in config.");
                try
                {
                    if (File.Exists(ProvisionService.ConfigPath))
                    {
                        var json = File.ReadAllText(ProvisionService.ConfigPath);
                        var config = JsonSerializer.Deserialize<Models.AgentConfig>(json, new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                        if (config != null && config.FeatureFlags != null && config.FeatureFlags.DnsProxy)
                        {
                            config.FeatureFlags.DnsProxy = false;
                            var updatedJson = JsonSerializer.Serialize(config, new JsonSerializerOptions { WriteIndented = true });
                            File.WriteAllText(ProvisionService.ConfigPath, updatedJson);
                        }
                    }
                }
                catch (Exception ex)
                {
                    System.Diagnostics.Debug.WriteLine($"[PreFlight] Failed to auto-disable DNS proxy in config: {ex.Message}");
                }
            }

            // 5. Audit policy checks
            bool auditPolicyEnabled = false;
            try
            {
                Guid subcat = new Guid("0cce922b-69ae-11d9-bed3-505054503030");
                IntPtr pBuffer = IntPtr.Zero;
                if (AuditQuerySystemPolicy(ref subcat, 1, out pBuffer) && pBuffer != IntPtr.Zero)
                {
                    var info = Marshal.PtrToStructure<AUDIT_POLICY_INFORMATION>(pBuffer);
                    auditPolicyEnabled = (info.AuditingInformation & 1) != 0;
                    AuditFree(pBuffer);
                }
            }
            catch (Exception ex)
            {
                System.Diagnostics.Debug.WriteLine($"[PreFlight] AuditQuerySystemPolicy query failed: {ex.Message}");
            }

            if (!auditPolicyEnabled)
            {
                System.Diagnostics.Debug.WriteLine("[PreFlight] Process auditing policy is disabled.");
            }
        }
    }
}
