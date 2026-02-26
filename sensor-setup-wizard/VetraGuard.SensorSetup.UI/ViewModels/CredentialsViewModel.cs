namespace VetraGuard.SensorSetup.UI.ViewModels
{
    public class CredentialsViewModel : ViewModelBase
    {
        private string _clientSlug = string.Empty;
        private string _apiKey = string.Empty;
        private string _backendUrl = "http://localhost:3001";
        private bool _isApiKeyVisible = false;

        public string ClientSlug
        {
            get => _clientSlug;
            set => SetProperty(ref _clientSlug, value);
        }

        public string ApiKey
        {
            get => _apiKey;
            set => SetProperty(ref _apiKey, value);
        }

        public string BackendUrl
        {
            get => _backendUrl;
            set => SetProperty(ref _backendUrl, value);
        }

        public bool IsApiKeyVisible
        {
            get => _isApiKeyVisible;
            set => SetProperty(ref _isApiKeyVisible, value);
        }
    }
}
