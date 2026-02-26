using System.IO;
using System.Text.Json;
using VetraGuard.SensorSetup.Core.Models;

namespace VetraGuard.SensorSetup.Core.Services
{
    /// <summary>
    /// Service for managing sensor configuration files
    /// </summary>
    public class ConfigService
    {
        private readonly JsonSerializerOptions _jsonOptions;

        public ConfigService()
        {
            _jsonOptions = new JsonSerializerOptions
            {
                PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
                WriteIndented = true
            };
        }

        /// <summary>
        /// Create a sensor configuration with the given parameters
        /// </summary>
        public SensorConfig CreateConfig(string clientSlug, string apiKey, string backendUrl)
        {
            var hostname = Environment.MachineName;
            var serialNumber = $"VG-HS-{clientSlug}-{hostname}";

            return new SensorConfig
            {
                SerialNumber = serialNumber,
                ClientSlug = clientSlug,
                ApiKey = apiKey,
                BackendUrl = backendUrl,
                Mqtt = new MqttConfig
                {
                    BrokerHost = "localhost",
                    BrokerPort = 1883,
                    ClientId = "vetraguard_host_sensor",
                    Topic = "vetraguard/telemetry/host",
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
                Collectors = new CollectorsConfig
                {
                    ProcessMonitoring = new ProcessMonitoringConfig { Enabled = true },
                    FileMonitoring = new FileMonitoringConfig
                    {
                        Enabled = true,
                        MonitoredDirectories = new List<string>
                        {
                            @"C:\Windows\System32",
                            @"C:\Program Files",
                            @"C:\Users"
                        },
                        ExcludePatterns = new List<string> { "*.tmp", "*.log", "*~" }
                    },
                    NetworkMonitoring = new NetworkMonitoringConfig
                    {
                        Enabled = true,
                        PollingIntervalSeconds = 5
                    }
                },
                Logging = new LoggingConfig
                {
                    Level = "INFO",
                    LogToFile = true,
                    LogFilePath = @"C:\ProgramData\VetraGuard\sensor.log"
                }
            };
        }

        /// <summary>
        /// Save configuration to JSON file
        /// </summary>
        public async Task<(bool Success, string? Error)> SaveConfig(SensorConfig config, string filePath)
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
        public async Task<(bool Success, SensorConfig? Config, string? Error)> LoadConfig(string filePath)
        {
            try
            {
                if (!File.Exists(filePath))
                {
                    return (false, null, "Configuration file not found.");
                }

                var json = await File.ReadAllTextAsync(filePath);
                var config = JsonSerializer.Deserialize<SensorConfig>(json, _jsonOptions);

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
    }
}
