using System.IO;
using System.Text.Json;
using VetraGuard.SensorSetup.Core.Models;

namespace VetraGuard.SensorSetup.Core.Services
{
    /// <summary>
    /// Service for managing network sensor configuration files
    /// </summary>
    public class NetworkConfigService
    {
        private readonly JsonSerializerOptions _jsonOptions;

        public NetworkConfigService()
        {
            _jsonOptions = new JsonSerializerOptions
            {
                PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
                WriteIndented = true
            };
        }

        /// <summary>
        /// Create a network sensor configuration with the given parameters
        /// </summary>
        public NetworkSensorConfig CreateConfig(string clientSlug, string apiKey, string backendUrl, string? networkInterface = null)
        {
            var hostname = Environment.MachineName;
            var serialNumber = $"VG-NS-{clientSlug}-{hostname}";

            return new NetworkSensorConfig
            {
                SerialNumber = serialNumber,
                ClientSlug = clientSlug,
                ApiKey = apiKey,
                BackendUrl = backendUrl,
                SensorId = $"network-sensor-{hostname.ToLower()}",
                Mqtt = new NetworkMqttConfig
                {
                    BrokerHost = "localhost",
                    BrokerPort = 1883,
                    ClientId = "vetraguard_network_sensor",
                    Topic = "vetraguard/telemetry/network",
                    Qos = 1,
                    KeepAliveSeconds = 90,
                    ReconnectIntervalSeconds = 5
                },
                Batching = new BatchingConfig
                {
                    IntervalSeconds = 30,
                    MaxEventsPerBatch = 1000
                },
                Compression = new CompressionConfig
                {
                    Enabled = true,
                    Level = 6
                },
                Capture = new CaptureConfig
                {
                    Interface = networkInterface ?? "auto",
                    PromiscuousMode = true,
                    BufferSizeMb = 10,
                    SnapshotLength = 65535,
                    BpfFilter = string.Empty
                },
                Analyzers = new AnalyzersConfig
                {
                    Tcp = new TcpAnalyzerConfig
                    {
                        Enabled = true,
                        TrackConnections = true,
                        DetectPortScans = true,
                        DetectSynFloods = true
                    },
                    Udp = new UdpAnalyzerConfig
                    {
                        Enabled = true,
                        DetectAmplification = true
                    },
                    Http = new HttpAnalyzerConfig
                    {
                        Enabled = true,
                        ParseHeaders = true,
                        DetectAnomalies = true
                    },
                    Dns = new DnsAnalyzerConfig
                    {
                        Enabled = true,
                        DetectTunneling = true,
                        DetectDga = true
                    }
                },
                Logging = new NetworkLoggingConfig
                {
                    Level = "INFO",
                    LogToFile = true,
                    LogFilePath = @"C:\ProgramData\VetraGuard\network_sensor.log"
                }
            };
        }

        /// <summary>
        /// Save configuration to JSON file
        /// </summary>
        public async Task<(bool Success, string? Error)> SaveConfig(NetworkSensorConfig config, string filePath)
        {
            try
            {
                // Ensure directory exists
                var directory = Path.GetDirectoryName(filePath);
                if (!string.IsNullOrEmpty(directory) && !Directory.Exists(directory))
                {
                    Directory.CreateDirectory(directory);
                }

                // Serialize and save
                var json = JsonSerializer.Serialize(config, _jsonOptions);
                await File.WriteAllTextAsync(filePath, json);

                return (true, null);
            }
            catch (UnauthorizedAccessException)
            {
                return (false, "Access denied. Please run the installer as Administrator.");
            }
            catch (IOException ex)
            {
                return (false, $"Failed to write configuration file: {ex.Message}");
            }
            catch (Exception ex)
            {
                return (false, $"Unexpected error saving configuration: {ex.Message}");
            }
        }

        /// <summary>
        /// Load configuration from JSON file
        /// </summary>
        public async Task<(bool Success, NetworkSensorConfig? Config, string? Error)> LoadConfig(string filePath)
        {
            try
            {
                if (!File.Exists(filePath))
                {
                    return (false, null, "Configuration file not found.");
                }

                var json = await File.ReadAllTextAsync(filePath);
                var config = JsonSerializer.Deserialize<NetworkSensorConfig>(json, _jsonOptions);

                if (config == null)
                {
                    return (false, null, "Failed to parse configuration file.");
                }

                return (true, config, null);
            }
            catch (JsonException ex)
            {
                return (false, null, $"Invalid JSON format: {ex.Message}");
            }
            catch (Exception ex)
            {
                return (false, null, $"Error loading configuration: {ex.Message}");
            }
        }

        /// <summary>
        /// Get list of available network interfaces
        /// </summary>
        public List<string> GetNetworkInterfaces()
        {
            var interfaces = new List<string> { "auto" };

            try
            {
                var adapters = System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces();
                foreach (var adapter in adapters.Where(a => a.OperationalStatus == System.Net.NetworkInformation.OperationalStatus.Up))
                {
                    interfaces.Add($"{adapter.Name} ({adapter.Description})");
                }
            }
            catch
            {
                // If we can't get interfaces, just return "auto"
            }

            return interfaces;
        }
    }
}
