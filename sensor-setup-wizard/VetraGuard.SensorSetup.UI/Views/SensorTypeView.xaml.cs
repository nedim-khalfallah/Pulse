using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using VetraGuard.SensorSetup.Core.Models;

namespace VetraGuard.SensorSetup.UI.Views
{
    public partial class SensorTypeView : UserControl
    {
        public SensorType SelectedSensorType => NetworkSensorRadio.IsChecked == true 
            ? SensorType.NetworkSensor 
            : SensorType.HostSensor;

        public SensorTypeView()
        {
            InitializeComponent();
        }

        private void HostSensorCard_Click(object sender, MouseButtonEventArgs e)
        {
            HostSensorRadio.IsChecked = true;
        }

        private void NetworkSensorCard_Click(object sender, MouseButtonEventArgs e)
        {
            NetworkSensorRadio.IsChecked = true;
        }

        private void Card_MouseEnter(object sender, MouseEventArgs e)
        {
            if (sender is Border border)
            {
                border.BorderThickness = new Thickness(2);
                border.BorderBrush = (SolidColorBrush)FindResource("AccentPrimary");
            }
        }

        private void Card_MouseLeave(object sender, MouseEventArgs e)
        {
            if (sender is Border border)
            {
                var radio = border.Name == "HostSensorCard" ? HostSensorRadio : NetworkSensorRadio;
                if (radio.IsChecked != true)
                {
                    border.BorderThickness = new Thickness(2);
                    border.BorderBrush = (SolidColorBrush)FindResource("GlassBorder");
                }
            }
        }
    }
}
