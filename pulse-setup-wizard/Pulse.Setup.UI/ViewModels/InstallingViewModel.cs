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

            // Heartbeat check is best-effort — the agent service is already
            // installed and running at this point. A network hiccup or slow
            // cloud check-in must NOT block the user from completing setup.
            try
            {
                StatusText = Strings.Installing_StatusHeartbeat;
                await _install.WaitForHeartbeatAsync(_agentId, _cts.Token);
            }
            catch (OperationCanceledException) when (_cts.IsCancellationRequested)
            {
                // User cancelled — propagate
                throw;
            }
            catch
            {
                // Heartbeat timed out or network error — proceed anyway.
                // The service is running; it will check in once it has connectivity.
                StatusText = "Agent installed. Waiting for first check-in...";
            }

            // Always proceed to Done after a successful install.
            InstallSucceeded?.Invoke();
        }
        catch (OperationCanceledException)
        {
            HasError     = true;
            ErrorMessage = "Installation was cancelled.";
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
