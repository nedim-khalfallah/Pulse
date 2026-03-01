using VetraGuard.SensorSetup.Core.Services;
using VetraGuard.SensorSetup.Core.Models;

namespace VetraGuard.SensorSetup.UI.ViewModels
{
    public class ValidationViewModel : ViewModelBase
    {
        private readonly ApiService _apiService;
        private bool _isValidating;
        private bool _isSuccess;
        private bool _hasError;
        private string _errorMessage = string.Empty;
        private string _clientName = string.Empty;
        private string _sensorQuota = string.Empty;
        private string _connectionLatency = string.Empty;

        public ClientInfo? ClientInfo { get; private set; }

        public bool IsValidating
        {
            get => _isValidating;
            set => SetProperty(ref _isValidating, value);
        }

        public bool IsSuccess
        {
            get => _isSuccess;
            set => SetProperty(ref _isSuccess, value);
        }

        public bool HasError
        {
            get => _hasError;
            set => SetProperty(ref _hasError, value);
        }

        public string ErrorMessage
        {
            get => _errorMessage;
            set => SetProperty(ref _errorMessage, value);
        }

        public string ClientName
        {
            get => _clientName;
            set => SetProperty(ref _clientName, value);
        }

        public string SensorQuota
        {
            get => _sensorQuota;
            set => SetProperty(ref _sensorQuota, value);
        }

        public string ConnectionLatency
        {
            get => _connectionLatency;
            set => SetProperty(ref _connectionLatency, value);
        }

        public ValidationViewModel()
        {
            _apiService = new ApiService();
        }

        public async Task ValidateConnection(string clientSlug, string apiKey, string backendUrl)
        {
            IsValidating = true;
            IsSuccess = false;
            HasError = false;

            var startTime = DateTime.Now;

            try
            {
                var (success, client, error) = await _apiService.ValidateClient(clientSlug, apiKey, backendUrl);

                var latency = (DateTime.Now - startTime).TotalMilliseconds;

                if (success && client != null)
                {
                    ClientInfo = client;
                    IsSuccess = true;
                    ClientName = client.Name;
                    SensorQuota = $"Active / {client.MaxSensors} max";
                    ConnectionLatency = $"{latency:F0}ms";
                }
                else
                {
                    HasError = true;
                    ErrorMessage = error ?? "Unknown error occurred";
                }
            }
            catch (Exception ex)
            {
                HasError = true;
                ErrorMessage = $"Unexpected error: {ex.Message}";
            }
            finally
            {
                IsValidating = false;
            }
        }
    }
}
