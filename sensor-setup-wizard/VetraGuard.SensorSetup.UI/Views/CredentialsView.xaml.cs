using System.Windows.Controls;
using VetraGuard.SensorSetup.UI.ViewModels;

namespace VetraGuard.SensorSetup.UI.Views
{
    public partial class CredentialsView : UserControl
    {
        public CredentialsViewModel ViewModel { get; }

        public CredentialsView()
        {
            InitializeComponent();
            ViewModel = new CredentialsViewModel();
            DataContext = ViewModel;
        }
    }
}
