using System;
using Microsoft.Win32;
using System.Windows.Forms;

namespace PulseTray
{
    public static class StartupRegistrar
    {
        private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string AppName = "PulseTray";
        private static string GetPermanentInstallPath()
        {
            try
            {
                using (RegistryKey? key = Registry.LocalMachine.OpenSubKey(@"Software\MediteraSec\Pulse"))
                {
                    string? dir = key?.GetValue("InstallDir") as string;
                    if (!string.IsNullOrEmpty(dir))
                    {
                        return System.IO.Path.Combine(dir, "PulseTray.exe");
                    }
                }
            }
            catch { }
            return Application.ExecutablePath;
        }

        public static void Register()
        {
            try
            {
                using (RegistryKey? key = Registry.CurrentUser.OpenSubKey(RunKeyPath, true))
                {
                    if (key != null)
                    {
                        string installPath = GetPermanentInstallPath();
                        key.SetValue(AppName, $"\"{installPath}\"");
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
