using Pulse.Setup.Core.Services;
using Pulse.Setup.UI.Properties;

namespace Pulse.Setup.UI.ViewModels;

public sealed class ActivateViewModel : BaseViewModel
{
    private string _statusText = string.Empty;
    private bool   _isBusy;
    private bool   _hasError;
    private string _errorMessage = string.Empty;

    public string StatusText    { get => _statusText;    set => Set(ref _statusText, value); }
    public bool   IsBusy        { get => _isBusy;        set => Set(ref _isBusy, value); }
    public bool   HasError      { get => _hasError;      set => Set(ref _hasError, value); }
    public string ErrorMessage  { get => _errorMessage;  set => Set(ref _errorMessage, value); }
    public bool   ShowRetry     => HasError && !IsBusy;

    public RelayCommand RetryCommand { get; }

    // Raised when provisioning succeeded — carries the resulting agent_id
    public event Action<string>? ProvisionSucceeded;

    private readonly ProvisionService _provision;
    private readonly string           _token;
    private readonly string?          _serverUrl;
    private CancellationTokenSource?  _cts;

    public ActivateViewModel(ProvisionService provision, string token, string? serverUrl = null)
    {
        _provision = provision;
        _token     = token;
        _serverUrl = serverUrl;
        RetryCommand = new RelayCommand(() => _ = RunAsync());
    }

    public async Task RunAsync()
    {
        _cts?.Cancel();
        _cts = new CancellationTokenSource();

        HasError     = false;
        IsBusy       = true;
        StatusText   = Strings.Activate_Status;
        Notify(nameof(ShowRetry));

        try
        {
            var result = await _provision.ProvisionAsync(_token, _serverUrl, _cts.Token);
            StatusText = Strings.Activate_Success;
            ProvisionSucceeded?.Invoke(result.AgentId);
        }
        catch (OperationCanceledException) { /* user cancelled — stay on screen */ }
        catch (Exception ex)
        {
            HasError     = true;
            ErrorMessage = ex.Message; // ProvisionException.Message is always user-safe
        }
        finally
        {
            IsBusy = false;
            Notify(nameof(ShowRetry));
        }
    }

    public void Cancel() => _cts?.Cancel();
}
