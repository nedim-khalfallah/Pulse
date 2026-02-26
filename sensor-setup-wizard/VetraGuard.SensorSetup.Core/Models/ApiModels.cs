namespace VetraGuard.SensorSetup.Core.Models
{
    /// <summary>
    /// API response models for backend communication
    /// </summary>
    public class ApiResponse<T>
    {
        public bool Success { get; set; }
        public T? Data { get; set; }
        public string? Message { get; set; }
        public string? Error { get; set; }
    }

    public class ClientInfo
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Slug { get; set; } = string.Empty;
        public string SubscriptionTier { get; set; } = string.Empty;
        public int MaxSensors { get; set; }
        public bool IsActive { get; set; }
    }

    public class SensorRegistrationResponse
    {
        public string SensorId { get; set; } = string.Empty;
        public string ClientId { get; set; } = string.Empty;
        public string Message { get; set; } = string.Empty;
    }

    public class SensorRegistrationRequest
    {
        public string SerialNumber { get; set; } = string.Empty;
        public string ClientSlug { get; set; } = string.Empty;
        public string Hostname { get; set; } = string.Empty;
        public string SensorType { get; set; } = "host_sensor";
        public string? IpAddress { get; set; }
        public string? SoftwareVersion { get; set; } = "1.0.0";
        public Dictionary<string, string>? Metadata { get; set; }
    }

    public class ValidationResult
    {
        public bool IsValid { get; set; }
        public string? ErrorMessage { get; set; }

        public static ValidationResult Success() => new() { IsValid = true };
        public static ValidationResult Error(string message) => new() { IsValid = false, ErrorMessage = message };
    }
}
