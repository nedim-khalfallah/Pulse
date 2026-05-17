using Pulse.Setup.UI.Properties;

namespace Pulse.Setup.UI.ViewModels;

public sealed class ConsentViewModel : BaseViewModel
{
    private bool _agreed;
    public bool Agreed
    {
        get => _agreed;
        set { Set(ref _agreed, value); NextCommand.RaiseCanExecuteChanged(); }
    }

    public string ConsentText    => Strings.Consent_Body;
    public string CheckboxLabel  => Strings.Consent_Checkbox;
    public string NextLabel      => Strings.Consent_Next;

    public RelayCommand NextCommand { get; }

    // Raised by MainWindow code-behind to advance the wizard
    public event Action? NextRequested;

    public ConsentViewModel()
    {
        NextCommand = new RelayCommand(
            () => NextRequested?.Invoke(),
            () => Agreed);
    }
}
