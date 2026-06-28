; Inno Setup Script for VetraGuard Pulse Agent
; Packages all compiled binaries and handles silent/automatic provisioning.

[Setup]
AppId={{E8C78FA2-C32A-4D78-9B9D-1F0A805D2D5B}
AppName=VetraGuard Pulse
AppVersion=1.0.0
AppPublisher=MediteraSec
VersionInfoVersion=1.0.0
VersionInfoCompany=MediteraSec
VersionInfoDescription=VetraGuard Pulse Agent Installer
VersionInfoProductName=VetraGuard Pulse
DefaultDirName={commonpf}\MediteraSec\Pulse
DefaultGroupName=VetraGuard Pulse
DisableProgramGroupPage=yes
OutputBaseFilename=PulseSetup-1.0.0
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
OutputDir=dist

[Files]
Source: "..\pulse-agent\dist\PulseAgent.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\pulse-agent\dist\PulseWatchdog.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\pulse-agent\dist\PulseTray.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\pulse-agent\dist\PulseUpdater.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\pulse-agent\dist\PulseSetup.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\pulse-agent\dist\PulseUninstaller.exe"; DestDir: "{app}"; Flags: ignoreversion

[Registry]
Root: HKA; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "PulseTray"; ValueData: """{app}\PulseTray.exe"""; Flags: uninsdeletevalue
Root: HKLM; Subkey: "Software\MediteraSec\Pulse"; ValueType: string; ValueName: "InstallDir"; ValueData: "{app}"; Flags: uninsdeletekey

[Run]
; Silent mode run: if installer is running silently and token is supplied, run silent provisioning
Filename: "{app}\PulseSetup.exe"; Parameters: "--silent --token {param:TOKEN}"; Flags: runhidden; Check: IsSilentAndTokenProvided

; Normal GUI run: if installer is not silent, launch the wizard post-install
Filename: "{app}\PulseSetup.exe"; Description: "Configure and activate VetraGuard Pulse"; Flags: postinstall nowait skipifsilent

[UninstallRun]
; Run the uninstaller to clean up service, watchdog, tray, decoy honey tokens, and database associations
Filename: "{app}\PulseUninstaller.exe"; Flags: runhidden waituntilterminated

[Code]
function IsSilentAndTokenProvided: Boolean;
var
  Token: string;
begin
  Token := ExpandConstant('{param:TOKEN|}');
  Result := WizardSilent and (Token <> '');
end;
