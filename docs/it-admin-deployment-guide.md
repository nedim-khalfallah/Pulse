# IT Administrator Deployment Guide — Pulse Agent Silent Installation
This guide provides IT administrators with instructions on packaging, pre-seeding, and silently deploying the **VetraGuard Pulse Agent** across Windows workstations using Active Directory Group Policy Objects (GPO) or Microsoft Intune.

---

## 1. System Requirements & Prerequisites
Before deploying the agent, verify that target endpoints meet the following requirements:
* **Operating System**: Windows 10 (Build 19041+) or Windows 11.
* **Architecture**: x64 only.
* **Runtime**: .NET 8.0 Desktop Runtime (installed automatically if deploying via the self-contained installer).
* **Permissions**: Local administrator rights (required for service installation and ACL restrictions).
* **Network Connectivity**:
  * Outbound access to the Pulse API base URL (`https://api.mediterasec.com` or local equivalent) over HTTPS (port 443).
  * Outbound access to the Pulse MQTT Broker (`mqtt.mediterasec.com` or local equivalent) over secure MQTT (port 8883 / TLS).

---

## 2. Command-Line Parameters
The `PulseSetup-{version}.exe` installer is built using Inno Setup and supports several standard and custom command-line parameters for unattended installation.

| Parameter | Required | Description |
| :--- | :--- | :--- |
| `/VERYSILENT` | Yes | Runs the installer completely in the background without displaying a user interface or progress bar. |
| `/NORESTART` | Yes | Prevents the installer from restarting the system after completion. |
| `/TOKEN=<token>` | Yes (for provisioning) | The 48-character single-use or multi-seat provision token generated from the Pulse Admin/Superadmin portal. |
| `/SUPPRESSMSGBOXES` | No | Suppresses any installer alert boxes, answering with default choices. |
| `/LOG="<path>"` | No | Outputs the installer logs to a specified file path (e.g., `/LOG="C:\temp\pulse-install.log"`). |

### Example Command
```cmd
PulseSetup-1.0.0.exe /VERYSILENT /NORESTART /TOKEN=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKL /LOG="C:\Windows\Temp\PulseInstall.log"
```

---

## 3. Active Directory GPO Deployment
Active Directory GPOs require `.msi` packages or startup scripts. Since the Pulse Agent is distributed as a signed `.exe`, deployment must be configured via a **Computer Startup Script**.

### Step 1: Prepare the Shared Folder
1. Create a secure network share (e.g., `\\corp-dc\Deployments\Pulse\`).
2. Grant **Domain Computers** read privileges to the share.
3. Place `PulseSetup-1.0.0.exe` into the folder.

### Step 2: Create the Batch Script
Create a script named `install-pulse.bat` and place it in the same shared folder:
```cmd
@echo off
:: Check if PulseAgent service is already running
sc query PulseAgent | find "RUNNING" >nul
if %ERRORLEVEL% equ 0 (
    echo Pulse Agent is already installed and running. Skipping setup.
    exit /b 0
)

:: Run silent installation with organization token
"\\corp-dc\Deployments\Pulse\PulseSetup-1.0.0.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /TOKEN=YOUR_48_CHAR_PROVISION_TOKEN_HERE /LOG="C:\Windows\Temp\PulseAgentInstall.log"
```

### Step 3: Configure the GPO
1. Open **Group Policy Management Console (GPMC)**.
2. Create a new GPO (e.g., `VetraGuard Pulse Agent Deployment`) and link it to the target Organizational Unit (OU).
3. Right-click the GPO and select **Edit**.
4. Navigate to: **Computer Configuration** ➔ **Policies** ➔ **Windows Settings** ➔ **Scripts (Startup/Shutdown)**.
5. Double-click **Startup**, click **Add**, and select the network path to `install-pulse.bat`.
6. Click **OK** and close the editor.
7. Force a policy update on client machines by running `gpupdate /force` or restarting the machines.

---

## 4. Microsoft Intune Deployment
Intune supports deploying Win32 applications using the Microsoft Win32 Content Prep Tool.

### Step 1: Package the Installer (.intunewin)
1. Download the **Microsoft Win32 Content Prep Tool** (`IntuneWinAppUtil.exe`).
2. Run the tool to package `PulseSetup-1.0.0.exe`:
   ```cmd
   IntuneWinAppUtil.exe -c <folder_containing_installer> -s PulseSetup-1.0.0.exe -o <output_folder>
   ```
   This generates `PulseSetup-1.0.0.intunewin`.

### Step 2: Add App to Intune Portal
1. Navigate to **Microsoft Intune admin center** ➔ **Apps** ➔ **All apps** ➔ **Add**.
2. Select App Type: **Windows app (Win32)**.
3. Upload the `PulseSetup-1.0.0.intunewin` package.

### Step 3: Configure App Properties
Configure the install parameters on the **Program** tab:
* **Install command**:
  `PulseSetup-1.0.0.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /TOKEN=YOUR_ORGANIZATION_TOKEN`
* **Uninstall command**:
  `"C:\Program Files\MediteraSec\Pulse\PulseUninstaller.exe"`
* **Install behavior**: **System**
* **Device restart behavior**: **App install may force a device restart** (select **No action** to prevent forced reboots).

### Step 4: Configure Detection Rules
Detection rules verify whether the agent installed successfully:
* **Rule format**: **Manually configure detection rules**
* **Rule type**: **File**
* **Path**: `C:\Program Files\MediteraSec\Pulse`
* **File or folder**: `PulseAgent.exe`
* **Detection method**: **File or folder exists**

---

## 5. Security & Permission Hardening
The Pulse Agent handles sensitive configuration, including encrypted client API keys and MQTT credentials, stored locally.

### Config Path
`C:\ProgramData\MediteraSec\Pulse\agent_config.json`

### Access Control Lists (ACLs)
During silent installation, the setup wizard disables inheritance on `agent_config.json` and restricts file permissions using Windows SIDs:
* **SYSTEM**: Full Control (Required for running the `PulseAgent` Windows Service).
* **Administrators** (Built-in Local Administrators group): Full Control (Required for IT admin configuration and upgrades).
* **Users / Everyone**: **Access Denied** (Normal users cannot read, write, or view the file, preventing credential harvesting or tampering).

IT administrators can verify these settings manually via Command Prompt:
```cmd
icacls C:\ProgramData\MediteraSec\Pulse\agent_config.json
```
Expected output:
```text
C:\ProgramData\MediteraSec\Pulse\agent_config.json NT AUTHORITY\SYSTEM:(F)
                                                   BUILTIN\Administrators:(F)
Successfully processed 1 files; Failed processing 0 files
```

---

## 6. Troubleshooting & Uptime Verification
If the agent is not reporting status to the Pulse Console:
1. **Check Service Uptime**:
   Open a PowerShell terminal as Administrator and run:
   ```powershell
   Get-Service PulseAgent
   ```
2. **Review Local Agent Logs**:
   Logs are located in `C:\ProgramData\MediteraSec\Pulse\logs\`. Look for connection errors or TLS handshake failures.
3. **Verify Local Audit Trail**:
   Review the local JSON Lines audit trail for service and tamper alerts:
   `C:\ProgramData\MediteraSec\Pulse\audit.log`
