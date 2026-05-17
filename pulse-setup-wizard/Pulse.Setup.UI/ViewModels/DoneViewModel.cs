using Pulse.Setup.UI.Properties;

namespace Pulse.Setup.UI.ViewModels;

public sealed class DoneViewModel : BaseViewModel
{
    public string Headline       => Strings.Done_Headline;
    public string Body           => Strings.Done_Body;
    public string DashboardLabel => Strings.Done_Dashboard;
    public string CloseLabel     => Strings.Done_Close;

    public RelayCommand OpenDashboardCommand { get; } = new RelayCommand(
        () => System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(
            "https://pulse.mediterasec.com") { UseShellExecute = true }));
}
