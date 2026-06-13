using System;
using Microsoft.Win32;
using System.Windows.Forms;

namespace PulseTray
{
    public static class StartupRegistrar
    {
        private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string AppName = "PulseTray";
        // Always register the permanent install location, never the extraction/temp folder.
        private const string PermanentInstallPath = @"C:\ProgramData\MediteraSec\Pulse\PulseTray.exe";

        public static void Register()
        {
            try
            {
                using (RegistryKey? key = Registry.CurrentUser.OpenSubKey(RunKeyPath, true))
                {
                    if (key != null)
                    {
                        // Use the hardcoded permanent install path so the registry
                        // key survives reboots regardless of where PulseTray was
                        // first launched from (e.g. wizard extraction temp folder).
                        key.SetValue(AppName, $"\"{PermanentInstallPath}\"");
                    }
                }
            }
            catch
            {
                // Muted exceptions for write permission limits on HKCU
            }
        }

        public static void Unregister()
        {
            try
            {
                using (RegistryKey? key = Registry.CurrentUser.OpenSubKey(RunKeyPath, true))
                {
                    if (key != null)
                    {
                        key.DeleteValue(AppName, false);
                    }
                }
            }
            catch
            {
                // Muted
            }
        }

        public static bool IsRegistered()
        {
            try
            {
                using (RegistryKey? key = Registry.CurrentUser.OpenSubKey(RunKeyPath, false))
                {
                    if (key != null)
                    {
                        return key.GetValue(AppName) != null;
                    }
                }
            }
            catch
            {
                // Ignore
            }
            return false;
        }
    }
}
