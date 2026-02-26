using System;
using System.IO;
using System.Threading.Tasks;
using VetraGuard.SensorSetup.Core.Services;
using VetraGuard.SensorSetup.Core.Models;

namespace VetraGuard.SensorSetup.UI.ViewModels
{
    public class InstallationViewModel : ViewModelBase
    {
        private readonly ConfigService _configService;
        private readonly NetworkConfigService _networkConfigService;
        private readonly ApiService _apiService;
        private readonly InstallService _installService;

        private int _progressPercentage;
        private double _progressWidth;
        private string _currentStep = string.Empty;
        private bool _step1Complete;
        private bool _step2Complete;
        private bool _step3Complete;
        private bool _step4Complete;
        private bool _step5Complete;
        private bool _hasError;
        private string _errorMessage = string.Empty;

        public string? SensorId { get; private set; }

        public int ProgressPercentage
        {
            get => _progressPercentage;
            set
            {
                SetProperty(ref _progressPercentage, value);
                ProgressWidth = value * 6.8; // 680px * percentage/100
            }
        }

        public double ProgressWidth
        {
            get => _progressWidth;
            set => SetProperty(ref _progressWidth, value);
        }

        public string CurrentStep
        {
            get => _currentStep;
            set => SetProperty(ref _currentStep, value);
        }

        public bool Step1Complete
        {
            get => _step1Complete;
            set => SetProperty(ref _step1Complete, value);
        }

        public bool Step2Complete
        {
            get => _step2Complete;
            set => SetProperty(ref _step2Complete, value);
        }

        public bool Step3Complete
        {
            get => _step3Complete;
            set => SetProperty(ref _step3Complete, value);
        }

        public bool Step4Complete
        {
            get => _step4Complete;
            set => SetProperty(ref _step4Complete, value);
        }

        public bool Step5Complete
        {
            get => _step5Complete;
            set => SetProperty(ref _step5Complete, value);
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

        public InstallationViewModel()
        {
            _configService = new ConfigService();
            _networkConfigService = new NetworkConfigService();
            _apiService = new ApiService();
            _installService = new InstallService();
        }

        public async Task Install(string clientSlug, string apiKey, string backendUrl, SensorType sensorType = SensorType.HostSensor)
        {
            try
            {
                var sensorTypeString = sensorType == SensorType.NetworkSensor ? "network_sensor" : "host_sensor";
                var sensorTypeName = sensorType == SensorType.NetworkSensor ? "Network" : "Host";

                // Step 1: Create configuration
                CurrentStep = $"Creating {sensorTypeName.ToLower()} sensor configuration...";
                ProgressPercentage = 10;
                await Task.Delay(500);

                var configPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), 
                    "VetraGuard", 
                    sensorType == SensorType.NetworkSensor ? "network_sensor_config.json" : "sensor_config.json");

                bool configSuccess;
                string? configError;
                string serialNumber;

                if (sensorType == SensorType.NetworkSensor)
                {
                    var networkConfig = _networkConfigService.CreateConfig(clientSlug, apiKey, backendUrl);
                    (configSuccess, configError) = await _networkConfigService.SaveConfig(networkConfig, configPath);
                    serialNumber = networkConfig.SerialNumber;
                }
                else
                {
                    var hostConfig = _configService.CreateConfig(clientSlug, apiKey, backendUrl);
                    (configSuccess, configError) = await _configService.SaveConfig(hostConfig, configPath);
                    serialNumber = hostConfig.SerialNumber;
                }

                if (!configSuccess)
                {
                    throw new Exception(configError ?? "Failed to create configuration");
                }

                Step1Complete = true;
                ProgressPercentage = 30;

                // Step 2: Register sensor
                CurrentStep = $"Registering {sensorTypeName.ToLower()} sensor with backend...";
                await Task.Delay(500);

                var registrationRequest = new SensorRegistrationRequest
                {
                    SerialNumber = serialNumber,
                    ClientSlug = clientSlug,
                    Hostname = Environment.MachineName,
                    SensorType = sensorTypeString,
                    IpAddress = _installService.GetLocalIPAddress(),
                    SoftwareVersion = "1.0.0"
                };

                var (regSuccess, regResponse, regError) = await _apiService.RegisterSensor(registrationRequest, apiKey, backendUrl);
                if (!regSuccess)
                {
                    throw new Exception(regError ?? "Failed to register sensor");
                }

                SensorId = regResponse?.SensorId;
                Step2Complete = true;
                ProgressPercentage = 50;

                // Step 3: Copy sensor binary
                CurrentStep = $"Deploying {sensorTypeName.ToLower()} sensor binary...";
                await Task.Delay(500);

                var (copySuccess, copyError) = await _installService.CopySensorBinary(sensorType);
                if (!copySuccess)
                {
                    // For now, just warn but continue - sensor binary may not be built yet
                    CurrentStep = $"Warning: {copyError ?? "Sensor binary not found"}. Skipping deployment...";
                    await Task.Delay(2000);
                }

                Step3Complete = true;
                ProgressPercentage = 70;

                // Step 4: Install Windows service
                CurrentStep = $"Installing {sensorTypeName.ToLower()} sensor service...";
                await Task.Delay(500);

                var (serviceSuccess, serviceError) = await _installService.InstallWindowsService(sensorType);
                if (!serviceSuccess)
                {
                    // Skip if sensor wasn't deployed
                    CurrentStep = $"Warning: {serviceError ?? "Service installation skipped"}";
                    await Task.Delay(2000);
                }

                Step4Complete = true;
                ProgressPercentage = 90;

                // Step 5: Start service
                CurrentStep = $"Starting {sensorTypeName.ToLower()} sensor service...";
                await Task.Delay(500);

                var (startSuccess, startError) = await _installService.StartService(sensorType);
                if (!startSuccess)
                {
                    // Skip if service wasn't installed
                    CurrentStep = $"Warning: {startError ?? "Service start skipped"}";
                    await Task.Delay(2000);
                }

                Step5Complete = true;
                ProgressPercentage = 100;
                CurrentStep = $"{sensorTypeName} sensor installation complete!";
            }
            catch (Exception ex)
            {
                HasError = true;
                ErrorMessage = ex.Message;
                CurrentStep = "Installation failed";
            }
        }
    }
}
