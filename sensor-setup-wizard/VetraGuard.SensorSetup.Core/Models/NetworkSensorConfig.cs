namespace VetraGuard.SensorSetup.Core.Models
{
    /// <summary>
    /// Network sensor configuration model matching the JSON structure
    /// </summary>
    public class NetworkSensorConfig
    {
        public string SerialNumber { get; set; } = string.Empty;
        public string ClientSlug { get; set; } = string.Empty;
        public string SensorId { get; set; } = "network-sensor-001";
        public string ApiKey { get; set; } = string.Empty;
        public string BackendUrl { get; set; } = "http://localhost:3001";
        
        public NetworkMqttConfig Mqtt { get; set; } = new();
        public BatchingConfig Batching { get; set; } = new();
        public CompressionConfig Compression { get; set; } = new();
        public CaptureConfig Capture { get; set; } = new();
        public AnalyzersConfig Analyzers { get; set; } = new();
        public NetworkLoggingConfig Logging { get; set; } = new();
    }

    public class NetworkMqttConfig
    {
        public string BrokerHost { get; set; } = "localhost";
        public int BrokerPort { get; set; } = 1883;
        public string ClientId { get; set; } = "vetraguard_network_sensor";
        public string Topic { get; set; } = "vetraguard/telemetry/network";
        public int Qos { get; set; } = 1;
        public string Username { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
        public int KeepAliveSeconds { get; set; } = 90;
        public int ReconnectIntervalSeconds { get; set; } = 5;
    }

    public class CaptureConfig
    {
        public string Interface { get; set; } = "auto";
        public bool PromiscuousMode { get; set; } = true;
        public int BufferSizeMb { get; set; } = 10;
        public int SnapshotLength { get; set; } = 65535;
        public string BpfFilter { get; set; } = string.Empty;
    }

    public class AnalyzersConfig
    {
        public TcpAnalyzerConfig Tcp { get; set; } = new();
        public UdpAnalyzerConfig Udp { get; set; } = new();
        public HttpAnalyzerConfig Http { get; set; } = new();
        public DnsAnalyzerConfig Dns { get; set; } = new();
    }

    public class TcpAnalyzerConfig
    {
        public bool Enabled { get; set; } = true;
        public bool TrackConnections { get; set; } = true;
        public bool DetectPortScans { get; set; } = true;
        public bool DetectSynFloods { get; set; } = true;
    }

    public class UdpAnalyzerConfig
    {
        public bool Enabled { get; set; } = true;
        public bool DetectAmplification { get; set; } = true;
    }

    public class HttpAnalyzerConfig
    {
        public bool Enabled { get; set; } = true;
        public bool ParseHeaders { get; set; } = true;
        public bool DetectAnomalies { get; set; } = true;
    }

    public class DnsAnalyzerConfig
    {
        public bool Enabled { get; set; } = true;
        public bool DetectTunneling { get; set; } = true;
        public bool DetectDga { get; set; } = true;
    }

    public class NetworkLoggingConfig
    {
        public string Level { get; set; } = "INFO";
        public bool LogToFile { get; set; } = true;
        public string LogFilePath { get; set; } = @"C:\ProgramData\VetraGuard\network_sensor.log";
    }

    /// <summary>
    /// Enum for sensor types
    /// </summary>
    public enum SensorType
    {
        HostSensor,
        NetworkSensor
    }
}
