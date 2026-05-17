using Pulse.Setup.Core.Services;
using Pulse.Setup.UI.Properties;

namespace Pulse.Setup.UI.ViewModels;

public sealed class InstallingViewModel : BaseViewModel
{
    private string _statusText   = string.Empty;
    private bool   _isBusy;
    private bool   _hasError;
    private string _errorMessage = string.Empty;

    public string StatusText   { get => _statusText;   set => Set(ref _statusText, value); }
    public bool   IsBusy       { get => _isBusy;       set => Set(ref _isBusy, value); }
    public bool   HasError     { get => _hasError;     set => Set(ref _hasError, value); }
    public string ErrorMessage { get => _errorMessage; set => Set(ref _errorMessage, value); }
    public bool   ShowRetry    => HasError && !IsBusy;

    public RelayCommand RetryCommand { get; }

    // Raised when the agent is installed AND heartbeat confirmed
    public event Action? InstallSucceeded;

    private readonly InstallService      _install;
    private readonly string              _agentId;
    private CancellationTokenSource?     _cts;

    public InstallingViewModel(InstallService install, string agentId)
    {
        _install  = install;
        _agentId  = agentId;
        RetryCommand = new RelayCommand(() => _ = RunAsync());
    }

    public async Task RunAsync()
    {
        _cts?.Cancel();
        _cts = new CancellationTokenSource();

        HasError   = false;
        IsBusy     = true;
        Notify(nameof(ShowRetry));

        try
        {
            StatusText = Strings.Installing_StatusInstall;
            await _install.InstallAgentAsync(_cts.Token);

            StatusText = Strings.Installing_StatusHeartbeat;
            await _install.WaitForHeartbeatAsync(_agentId, _cts.Token);

            InstallSucceeded?.Invoke();
        }
        catch (OperationCanceledException)
        {
            HasError     = true;
            ErrorMessage = "The installation timed out or was cancelled. Please check your internet connection and try again.";
        }
        catch (Exception ex)
        {
            HasError     = true;
            ErrorMessage = ex.Message;
        }
        finally
        {
            IsBusy = false;
            Notify(nameof(ShowRetry));
        }
    }

    public void Cancel() => _cts?.Cancel();
}
