using System.Collections.Generic;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using VetraGuard.SensorSetup.UI.Views;
using VetraGuard.SensorSetup.Core.Services;
using VetraGuard.SensorSetup.Core.Models;

namespace VetraGuard.SensorSetup.UI
{
    public partial class MainWindow : Window
    {
        private int _currentStep = 0;
        private readonly List<string> _stepNames;
        private readonly ValidationService _validationService;
        private SensorType _selectedSensorType = SensorType.HostSensor;
        
        private WelcomeView? _welcomeView;
        private CredentialsView? _credentialsView;
        private ValidationView? _validationView;
        private InstallationView? _installationView;
        private SuccessView? _successView;

        public MainWindow()
        {
            InitializeComponent();

            _stepNames = new List<string> { "Welcome", "Credentials", "Validation", "Installation", "Success" };
            _validationService = new ValidationService();
            
            // Start with welcome view
            ShowStep(0);
        }

        private void ShowStep(int stepIndex)
        {
            _currentStep = stepIndex;

            // Show header only on welcome screen
            HeaderPanel.Visibility = stepIndex == 0 ? Visibility.Visible : Visibility.Collapsed;

            switch (stepIndex)
            {
                case 0: // Welcome
                    _welcomeView ??= new WelcomeView();
                    ContentArea.Content = _welcomeView;
                    BackButton.Visibility = Visibility.Collapsed;
                    NextButton.Content = "Get Started →";
                    NextButton.IsEnabled = true;
                    NextButton.Visibility = Visibility.Visible;
                    break;

                case 1: // Credentials
                    _credentialsView ??= new CredentialsView();
                    ContentArea.Content = _credentialsView;
                    BackButton.Visibility = Visibility.Visible;
                    NextButton.Content = "Validate & Continue →";
                    NextButton.IsEnabled = true;
                    NextButton.Visibility = Visibility.Visible;
                    break;

                case 2: // Validation
                    _validationView ??= new ValidationView();
                    ContentArea.Content = _validationView;
                    BackButton.Visibility = Visibility.Visible;
                    NextButton.Content = "Install →";
                    NextButton.IsEnabled = false; // Disabled until validation completes
                    NextButton.Visibility = Visibility.Visible;
                    
                    // Start validation
                    _ = RunValidation();
                    break;

                case 3: // Installation
                    _installationView ??= new InstallationView();
                    ContentArea.Content = _installationView;
                    BackButton.Visibility = Visibility.Collapsed;
                    NextButton.Visibility = Visibility.Collapsed;
                    
                    // Start installation
                    _ = RunInstallation();
                    break;

                case 4: // Success
                    _successView ??= new SuccessView();
                    ContentArea.Content = _successView;
                    BackButton.Visibility = Visibility.Collapsed;
                    NextButton.Content = "Finish";
                    NextButton.Visibility = Visibility.Visible;
                    NextButton.IsEnabled = true;
                    break;
            }
        }

        private async Task RunValidation()
        {
            if (_credentialsView == null || _validationView == null) return;

            var clientSlug = _credentialsView.ViewModel.ClientSlug;
            var apiKey = _credentialsView.ViewModel.ApiKey;
            var backendUrl = _credentialsView.ViewModel.BackendUrl;

            await _validationView.StartValidation(clientSlug, apiKey, backendUrl);

            if (_validationView.ViewModel.IsSuccess)
            {
                NextButton.IsEnabled = true;
            }
            else
            {
                // Show error and allow going back
                BackButton.IsEnabled = true;
                NextButton.Content = "Retry →";
                NextButton.IsEnabled = false;
            }
        }

        private async Task RunInstallation()
        {
            if (_credentialsView == null || _installationView == null || _validationView == null) return;

            var clientSlug = _credentialsView.ViewModel.ClientSlug;
            var apiKey = _credentialsView.ViewModel.ApiKey;
            var backendUrl = _credentialsView.ViewModel.BackendUrl;

            // Pass sensor type to installation
            await _installationView.StartInstallation(clientSlug, apiKey, backendUrl, _selectedSensorType);

            if (_installationView.ViewModel.HasError)
            {
                MessageBox.Show(_installationView.ViewModel.ErrorMessage, "Installation Failed", 
                    MessageBoxButton.OK, MessageBoxImage.Error);
                Close();
            }
            else
            {
                // Proceed to success
                _successView ??= new SuccessView();
                _successView.SetInstallationInfo(
                    _installationView.ViewModel.SensorId,
                    _validationView.ViewModel.ClientInfo?.Name ?? "Unknown"
                );
                ShowStep(4);
            }
        }

        private void BackButton_Click(object sender, RoutedEventArgs e)
        {
            if (_currentStep > 0)
            {
                ShowStep(_currentStep - 1);
            }
        }

        private void NextButton_Click(object sender, RoutedEventArgs e)
        {
            // On welcome screen, show sensor type selector before proceeding
            if (_currentStep == 0)
            {
                var result = MessageBox.Show(
                    "Choose the sensor type to install:\n\n" +
                    "💻 Host Sensor - Monitors system processes, file operations, and local network connections\n\n" +
                    "🌐 Network Sensor - Captures and analyzes network traffic (TCP, UDP, HTTP, DNS)\n\n" +
                    "Click 'Yes' for Host Sensor or 'No' for Network Sensor",
                    "Select Sensor Type",
                    MessageBoxButton.YesNoCancel,
                    MessageBoxImage.Question);

                if (result == MessageBoxResult.Cancel)
                {
                    return; // User cancelled
                }

                _selectedSensorType = result == MessageBoxResult.Yes ? SensorType.HostSensor : SensorType.NetworkSensor;
            }

            if (_currentStep == 4)
            {
                // Finish button
                Close();
                return;
            }

            // Validate current step before proceeding
            if (_currentStep == 1 && _credentialsView != null)
            {
                // Validate credentials input with ValidationService
                var clientResult = _validationService.ValidateClientSlug(_credentialsView.ViewModel.ClientSlug);
                if (!clientResult.IsValid)
                {
                    MessageBox.Show(clientResult.ErrorMessage, "Validation Error", 
                        MessageBoxButton.OK, MessageBoxImage.Warning);
                    return;
                }

                var apiKeyResult = _validationService.ValidateApiKey(_credentialsView.ViewModel.ApiKey);
                if (!apiKeyResult.IsValid)
                {
                    MessageBox.Show(apiKeyResult.ErrorMessage, "Validation Error", 
                        MessageBoxButton.OK, MessageBoxImage.Warning);
                    return;
                }

                var urlResult = _validationService.ValidateBackendUrl(_credentialsView.ViewModel.BackendUrl);
                if (!urlResult.IsValid)
                {
                    MessageBox.Show(urlResult.ErrorMessage, "Validation Error", 
                        MessageBoxButton.OK, MessageBoxImage.Warning);
                    return;
                }
            }

            // Move to next step
            ShowStep(_currentStep + 1);
        }
    }
}
