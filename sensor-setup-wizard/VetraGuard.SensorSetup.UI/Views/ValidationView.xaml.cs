using System;
using System.Threading.Tasks;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Animation;
using VetraGuard.SensorSetup.UI.ViewModels;

namespace VetraGuard.SensorSetup.UI.Views
{
    public partial class ValidationView : UserControl
    {
        public ValidationViewModel ViewModel { get; }

        public ValidationView()
        {
            InitializeComponent();
            ViewModel = new ValidationViewModel();
            DataContext = ViewModel;
            
            // Start rotation animation for spinner
            var rotation = new DoubleAnimation
            {
                From = 0,
                To = 360,
                Duration = TimeSpan.FromSeconds(1),
                RepeatBehavior = RepeatBehavior.Forever
            };
            SpinnerRotate.BeginAnimation(RotateTransform.AngleProperty, rotation);
        }

        public async Task StartValidation(string clientSlug, string apiKey, string backendUrl)
        {
            await ViewModel.ValidateConnection(clientSlug, apiKey, backendUrl);
            
            // Update step icons based on result
            if (ViewModel.IsSuccess)
            {
                Step1Icon.Text = "✓";
                Step2Icon.Text = "✓";
                Step3Icon.Text = "✓";
                Step4Icon.Text = "✓";
            }
            else
            {
                Step1Icon.Text = "✗";
                Step2Icon.Text = "✗";
                Step3Icon.Text = "✗";
                Step4Icon.Text = "✗";
            }
        }
    }
}
