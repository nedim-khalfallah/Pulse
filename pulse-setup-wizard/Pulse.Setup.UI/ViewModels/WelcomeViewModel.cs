using Pulse.Setup.Core.Helpers;
using Pulse.Setup.UI.Properties;

namespace Pulse.Setup.UI.ViewModels;

public sealed class WelcomeViewModel : BaseViewModel
{
    private readonly RegistrationDetector.AgentState _agentState;

    public WelcomeViewModel()
    {
        _agentState = RegistrationDetector.Detect();
    }

    // ── Bindings ──────────────────────────────────────────────────────────────

    public string Headline => _agentState == RegistrationDetector.AgentState.AlreadyProvisioned
        ? Strings.Welcome_HeadlineReinstall
        : Strings.Welcome_Headline;

    public string Subtitle => _agentState == RegistrationDetector.AgentState.AlreadyProvisioned
        ? Strings.Welcome_SubtitleReinstall
        : Strings.Welcome_Subtitle;

    public bool IsReinstall =>
        _agentState == RegistrationDetector.AgentState.AlreadyProvisioned;

    public string NextLabel => Strings.Welcome_Next;
}
