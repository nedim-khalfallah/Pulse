namespace VetraGuard.SensorSetup.Core.Models
{
    /// <summary>
    /// Sensor configuration model matching the JSON structure
    /// </summary>
    public class SensorConfig
    {
        public string SerialNumber { get; set; } = string.Empty;
        public string ClientSlug { get; set; } = string.Empty;
        public string SensorId { get; set; } = "host-sensor-001";
        public string ApiKey { get; set; } = string.Empty;
        public string BackendUrl { get; set; } = "http://localhost:3001";
        
        public MqttConfig Mqtt { get; set; } = new();
        public BatchingConfig Batching { get; set; } = new();
        public CompressionConfig Compression { get; set; } = new();
        public CollectorsConfig Collectors { get; set; } = new();
        public LoggingConfig Logging { get; set; } = new();
    }

    public class MqttConfig
    {
        public string BrokerHost { get; set; } = "localhost";
        public int BrokerPort { get; set; } = 1883;
        public string ClientId { get; set; } = "vetraguard_host_sensor";
        public string Topic { get; set; } = "vetraguard/telemetry/host";
        public int Qos { get; set; } = 1;
        public string Username { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
        public int KeepAliveSeconds { get; set; } = 90;
        public int ReconnectIntervalSeconds { get; set; } = 5;
    }

    public class BatchingConfig
    {
        public int IntervalSeconds { get; set; } = 30;
        public int MaxEventsPerBatch { get; set; } = 1000;
    }

    public class CompressionConfig
    {
        public bool Enabled { get; set; } = true;
        public int Level { get; set; } = 6;
    }

    public class CollectorsConfig
    {
        public ProcessMonitoringConfig ProcessMonitoring { get; set; } = new();
        public FileMonitoringConfig FileMonitoring { get; set; } = new();
        public NetworkMonitoringConfig NetworkMonitoring { get; set; } = new();
    }

    public class ProcessMonitoringConfig
    {
        public bool Enabled { get; set; } = true;
    }

    public class FileMonitoringConfig
    {
        public bool Enabled { get; set; } = true;
        public List<string> MonitoredDirectories { get; set; } = new();
        public List<string> ExcludePatterns { get; set; } = new();
    }

    public class NetworkMonitoringConfig
    {
        public bool Enabled { get; set; } = true;
        public int PollingIntervalSeconds { get; set; } = 5;
    }

    public class LoggingConfig
    {
        public string Level { get; set; } = "INFO";
        public bool LogToFile { get; set; } = true;
        public string LogFilePath { get; set; } = @"C:\ProgramData\VetraGuard\sensor.log";
    }
}
