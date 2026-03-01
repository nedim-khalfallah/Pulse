using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using VetraGuard.SensorSetup.UI.ViewModels;

namespace VetraGuard.SensorSetup.UI.Views
{
    public partial class SuccessView : UserControl
    {
        public SuccessViewModel ViewModel { get; }

        public SuccessView()
        {
            InitializeComponent();
            ViewModel = new SuccessViewModel();
            DataContext = ViewModel;
        }

        public void SetInstallationInfo(string? sensorId, string clientName)
        {
            ViewModel.SensorId = sensorId ?? "Unknown";
            ViewModel.ClientName = clientName;
            ViewModel.Hostname = Environment.MachineName;
        }

        private void OpenDashboard_Click(object sender, RoutedEventArgs e)
        {
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = "http://localhost:3002",
                    UseShellExecute = true
                });
            }
            catch
            {
                MessageBox.Show("Failed to open dashboard. Please navigate to http://localhost:3002 manually.", 
                    "VetraGuard", MessageBoxButton.OK, MessageBoxImage.Information);
            }
        }

        private void ViewLogs_Click(object sender, RoutedEventArgs e)
        {
            try
            {
                var logPath = @"C:\ProgramData\VetraGuard\sensor.log";
                if (File.Exists(logPath))
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = "notepad.exe",
                        Arguments = logPath,
                        UseShellExecute = true
                    });
                }
                else
                {
                    MessageBox.Show("Log file not found yet. The sensor may still be initializing.", 
                        "VetraGuard", MessageBoxButton.OK, MessageBoxImage.Information);
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show($"Failed to open logs: {ex.Message}", 
                    "VetraGuard", MessageBoxButton.OK, MessageBoxImage.Error);
            }
        }
    }
}
