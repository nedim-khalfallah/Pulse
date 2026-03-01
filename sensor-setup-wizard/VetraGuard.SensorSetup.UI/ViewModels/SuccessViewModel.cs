namespace VetraGuard.SensorSetup.UI.ViewModels
{
    public class SuccessViewModel : ViewModelBase
    {
        private string _sensorId = string.Empty;
        private string _hostname = string.Empty;
        private string _clientName = string.Empty;

        public string SensorId
        {
            get => _sensorId;
            set => SetProperty(ref _sensorId, value);
        }

        public string Hostname
        {
            get => _hostname;
            set => SetProperty(ref _hostname, value);
        }

        public string ClientName
        {
            get => _clientName;
            set => SetProperty(ref _clientName, value);
        }
    }
}
