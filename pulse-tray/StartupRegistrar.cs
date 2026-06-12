using System;
using Microsoft.Win32;
using System.Windows.Forms;

namespace PulseTray
{
    public static class StartupRegistrar
    {
        private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string AppName = "PulseTray";

        public static void Register()
        {
            try
            {
                using (RegistryKey? key = Registry.CurrentUser.OpenSubKey(RunKeyPath, true))
                {
                    if (key != null)
                    {
                        string path = Application.ExecutablePath;
                        key.SetValue(AppName, $"\"{path}\"");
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
