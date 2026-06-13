using System.Net.Http;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using Pulse.Setup.Core.Services;
using Pulse.Setup.UI.Properties;
using Pulse.Setup.UI.ViewModels;
using Pulse.Setup.UI.Views;

namespace Pulse.Setup.UI;

public partial class MainWindow : Window
{
    // ── Wizard state ──────────────────────────────────────────────────────────
    private enum Step { Welcome = 0, Consent, Activate, Installing, Done }
    private Step _current = Step.Welcome;

    // Services (shared HttpClient — single instance per MSDN guidance)
    private readonly HttpClient        _http;
    private readonly ProvisionService  _provision;
    private readonly InstallService    _install;

    // ViewModels that survive navigation (automated screens)
    private ActivateViewModel?   _activateVm;
    private InstallingViewModel? _installingVm;
    private string               _agentId = string.Empty;

    // Step labels for the indicator bar
    private static readonly string[] StepLabels =
    [
        Strings.Step_Welcome, Strings.Step_Consent,
        Strings.Step_Activate, Strings.Step_Install, Strings.Step_Done
    ];

    public MainWindow()
    {
        InitializeComponent();

        var server = Pulse.Setup.Core.Services.TokenReader.ReadServerUrl();

        // For local dev with self-signed certs, we must use a custom handler
        if (server?.Contains("localhost") == true)
        {
            var handler = new HttpClientHandler
            {
                ServerCertificateCustomValidationCallback = (m, c, ch, s) => true
            };
            _http = new HttpClient(handler);
        }
        else
        {
            _http = new HttpClient();
        }

        _provision = new ProvisionService(_http);
        _install   = new InstallService(_http);
        _install.SetBaseUrl(server);

        BuildStepBar();
        NavigateTo(Step.Welcome);
    }

    // ── Step indicator ────────────────────────────────────────────────────────
    private void BuildStepBar()
    {
        StepBar.Children.Clear();
        for (int i = 0; i < StepLabels.Length; i++)
        {
            var idx = i; // capture
            var tb = new TextBlock
            {
                Text              = StepLabels[i],
                FontSize          = 11,
                HorizontalAlignment = HorizontalAlignment.Center,
                Foreground        = i == (int)_current
                    ? (Brush)FindResource("Accent")
                    : (Brush)FindResource("TextSecondary"),
                FontWeight = i == (int)_current ? FontWeights.SemiBold : FontWeights.Normal,
            };
            StepBar.Children.Add(tb);
        }
    }

    private void RefreshStepBar()
    {
        for (int i = 0; i < StepBar.Children.Count; i++)
        {
            if (StepBar.Children[i] is TextBlock tb)
            {
                tb.Foreground  = i == (int)_current
                    ? (Brush)FindResource("Accent")
                    : i < (int)_current
                        ? (Brush)FindResource("SuccessBrush")
                        : (Brush)FindResource("TextSecondary");
                tb.FontWeight  = i == (int)_current ? FontWeights.SemiBold : FontWeights.Normal;
            }
        }
    }

    // ── Navigation ────────────────────────────────────────────────────────────
    private void NavigateTo(Step step)
    {
        _current = step;
        RefreshStepBar();

        BackBtn.Visibility  = step == Step.Welcome ? Visibility.Collapsed : Visibility.Visible;
        NextBtn.Visibility  = Visibility.Visible;
        NextBtn.IsEnabled   = true;

        switch (step)
        {
            case Step.Welcome:
                var welcomeVm = new WelcomeViewModel();
                ContentHost.Content = new WelcomeView { DataContext = welcomeVm };
                NextBtn.Content     = welcomeVm.NextLabel;
                BackBtn.Visibility  = Visibility.Collapsed;
                break;

            case Step.Consent:
            {
                var consentVm = new ConsentViewModel();
                consentVm.NextRequested += () => NavigateTo(Step.Activate);
                // Sync the global Next button with the VM's Agreed state
                consentVm.PropertyChanged += (s, ev) => {
                    if (ev.PropertyName == nameof(ConsentViewModel.Agreed))
                    {
                        Dispatcher.Invoke(() => NextBtn.IsEnabled = consentVm.Agreed);
                    }
                };
                ContentHost.Content = new ConsentView { DataContext = consentVm };
                NextBtn.Visibility  = Visibility.Visible;
                NextBtn.IsEnabled   = consentVm.Agreed;
                NextBtn.Content     = consentVm.NextLabel;
                BackBtn.Visibility  = Visibility.Visible;
                break;
            }

            case Step.Activate:
            {
                var token = Pulse.Setup.Core.Services.TokenReader.ReadEmbeddedToken() ?? string.Empty;
                var server = Pulse.Setup.Core.Services.TokenReader.ReadServerUrl();

                _activateVm = new ActivateViewModel(_provision, token, server);
                _activateVm.ProvisionSucceeded += id =>
                {
                    _agentId = id;
                    Dispatcher.Invoke(() => NavigateTo(Step.Installing));
                };

                ContentHost.Content = new ActivateView { DataContext = _activateVm };
                NextBtn.Visibility  = Visibility.Collapsed; // automated
                BackBtn.Visibility  = Visibility.Collapsed; // no going back after provision starts
                _ = _activateVm.RunAsync();
                break;
            }

            case Step.Installing:
            {
                _installingVm = new InstallingViewModel(_install, _agentId);
                _installingVm.InstallSucceeded += () =>
                    Dispatcher.Invoke(() => NavigateTo(Step.Done));

                ContentHost.Content = new InstallingView { DataContext = _installingVm };
                NextBtn.Visibility  = Visibility.Collapsed;
                BackBtn.Visibility  = Visibility.Collapsed;
                _ = _installingVm.RunAsync();
                break;
            }

            case Step.Done:
                ContentHost.Content = new DoneView { DataContext = new DoneViewModel() };
                NextBtn.Visibility  = Visibility.Collapsed;
                BackBtn.Visibility  = Visibility.Collapsed;

                // Launch the tray app upon successful setup.
                // The wizard runs elevated (requireAdministrator), so we MUST de-elevate
                // before launching PulseTray, otherwise it runs as Administrator which:
                //   - Prevents the tray icon from appearing in the user's notification area
                //   - Creates an elevated mutex that blocks the startup-key auto-launch
                // Solution: launch through explorer.exe which runs at the user's normal level.
                try
                {
                    string trayPath = System.IO.Path.Combine(Pulse.Setup.Core.Services.ProvisionService.ConfigDir, "PulseTray.exe");
                    if (System.IO.File.Exists(trayPath))
                    {
                        // explorer.exe ShellExecute de-elevates the launched process to normal user token
                        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo
                        {
                            FileName        = "explorer.exe",
                            Arguments       = $"\"{trayPath}\"",
                            UseShellExecute = true,
                        });
                    }
                }
                catch { }
                break;
        }
    }

    // ── Button handlers (only code-behind allowed by SKILL.md) ───────────────
    private void NextBtn_Click(object sender, RoutedEventArgs e)
    {
        var next = _current switch
        {
            Step.Welcome  => Step.Consent,
            Step.Consent  => Step.Activate,
            _             => _current
        };
        if (next != _current) NavigateTo(next);
    }

    private void BackBtn_Click(object sender, RoutedEventArgs e)
    {
        _activateVm?.Cancel();
        _installingVm?.Cancel();

        var prev = _current switch
        {
            Step.Consent    => Step.Welcome,
            Step.Activate   => Step.Consent,
            _               => _current
        };
        if (prev != _current) NavigateTo(prev);
    }
}
