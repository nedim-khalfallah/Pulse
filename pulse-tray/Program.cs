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
            // Enforce single instance across the user session
            const string mutexName = @"Global\PulseTrayInstance";
            _mutex = new Mutex(true, mutexName, out bool isNewInstance);

            if (!isNewInstance)
            {
                // Another instance is already running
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
