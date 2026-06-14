using System;
using System.IO;
using System.Threading;
using System.Windows.Forms;

namespace PulseTray
{
    static class Program
    {
        private static Mutex? _mutex;
        private static readonly string LogPath =
            @"C:\ProgramData\MediteraSec\Pulse\tray_crash.log";

        [System.Runtime.InteropServices.DllImport("shell32.dll", SetLastError = true)]
        private static extern void SetCurrentProcessExplicitAppUserModelID([System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.LPWStr)] string appId);

        [STAThread]
        static void Main()
        {
            // Catch any unhandled exception and write it to a log file
            // so we can diagnose silent startup crashes.
            AppDomain.CurrentDomain.UnhandledException += (s, e) =>
                WriteLog("UnhandledException: " + e.ExceptionObject?.ToString());

            Application.ThreadException += (s, e) =>
                WriteLog("ThreadException: " + e.Exception?.ToString());

            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);

            try
            {
                WriteLog("Main() started");

                // Set AUMID explicitly for this process
                try
                {
                    SetCurrentProcessExplicitAppUserModelID("MediteraSec.PulseTray");
                    WriteLog("AUMID set explicitly to MediteraSec.PulseTray");
                }
                catch (Exception ex)
                {
                    WriteLog("Failed to set explicit AUMID: " + ex.Message);
                }

                // Ensure registry keys are created
                try
                {
                    ToastNotificationService.EnsureAumidRegistered();
                    WriteLog("EnsureAumidRegistered completed");
                }
                catch (Exception ex)
                {
                    WriteLog("EnsureAumidRegistered failed: " + ex.Message);
                }

                // ── Single-instance guard ──────────────────────────────────────
                const string mutexName = @"Local\PulseTrayInstance";
                bool owned = false;
                try
                {
                    _mutex = new Mutex(true, mutexName, out owned);
                }
                catch (AbandonedMutexException)
                {
                    owned = true; // previous instance was force-killed
                }
                catch (Exception ex)
                {
                    WriteLog("Mutex error (continuing): " + ex.Message);
                    owned = true;
                }

                if (!owned)
                {
                    WriteLog("Another instance is running — exiting.");
                    return;
                }

                WriteLog("Mutex acquired. Initialising...");
                Thread.Sleep(300); // let the shell notification area settle

                ApplicationConfiguration.Initialize();
                WriteLog("ApplicationConfiguration done.");

                // Set SynchronizationContext explicitly so cross-thread callbacks marshal to the UI thread
                SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
                WriteLog("SynchronizationContext set. Creating TrayController...");

                using var controller = new TrayController();
                WriteLog("TrayController created. Running message loop...");
                Application.Run(controller);
                WriteLog("Application.Run exited.");
            }
            catch (Exception ex)
            {
                WriteLog("FATAL: " + ex.ToString());
                MessageBox.Show(
                    "Pulse tray crashed:\n\n" + ex.Message +
                    "\n\nSee: " + LogPath,
                    "Pulse Error",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
            }
            finally
            {
                try { _mutex?.ReleaseMutex(); } catch { }
                _mutex?.Dispose();
            }
        }

        internal static void WriteLog(string msg)
        {
            try
            {
                File.AppendAllText(LogPath,
                    $"[{DateTime.Now:HH:mm:ss.fff}] {msg}\r\n");
            }
            catch { }
        }
    }
}
