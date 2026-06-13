using System;
using System.Threading;
using System.Windows.Forms;

namespace PulseTray
{
    static class Program
    {
        private static Mutex? _mutex;

        [STAThread]
        static void Main()
        {
            // Enforce single instance within the current user session.
            // Use Local\ (not Global\) so that an admin-launched instance (from the
            // wizard's Done step) does not permanently block the per-user startup-key
            // launch that runs at a lower integrity level after reboot.
            const string mutexName = @"Local\PulseTrayInstance";
            bool mutexCreated = false;
            try { _mutex = new Mutex(true, mutexName, out mutexCreated); }
            catch { /* ignore access-denied on mutex creation */ }

            if (!mutexCreated)
            {
                // Another instance is already running in this session — exit silently.
                return;
            }

            ApplicationConfiguration.Initialize();
            
            using (var controller = new TrayController())
            {
                Application.Run(controller);
            }

            // Release Mutex on shutdown
            _mutex.ReleaseMutex();
            _mutex.Dispose();
        }
    }
}
