using System.Threading.Tasks;
using System.Windows.Controls;
using VetraGuard.SensorSetup.UI.ViewModels;
using VetraGuard.SensorSetup.Core.Models;

namespace VetraGuard.SensorSetup.UI.Views
{
    public partial class InstallationView : UserControl
    {
        public InstallationViewModel ViewModel { get; }

        public InstallationView()
        {
            InitializeComponent();
            ViewModel = new InstallationViewModel();
            DataContext = ViewModel;
        }

        public async Task StartInstallation(string clientSlug, string apiKey, string backendUrl, SensorType sensorType = SensorType.HostSensor)
        {
            await ViewModel.Install(clientSlug, apiKey, backendUrl, sensorType);
        }
    }
}
