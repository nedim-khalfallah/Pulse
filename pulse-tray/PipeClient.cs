using System;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace PulseTray
{
    public class PipeClient
    {
        private const string PipeName = @"Global\PulseTrayPipe";
        private readonly CancellationTokenSource _cts = new CancellationTokenSource();
        private Task? _clientTask;

        public event Action<string>? OnStatusUpdate;
        public event Action<JsonElement>? OnNewAlert;
        public event Action<string, string>? OnSuspended;
        public event Action<int>? OnGracePeriod;
        public event Action<bool, bool, bool, bool>? OnNotificationFilter;
        public event Action? OnConnected;
        public event Action? OnDisconnected;

        // Update lifecycle events
        public event Action<string>? OnUpdateStarting;  // version
        public event Action<string>? OnUpdateComplete;  // version
        public event Action<string>? OnUpdateFailed;    // detail

        public void Start()
        {
            _clientTask = Task.Run(ConnectionLoop);
        }

        public void Stop()
        {
            _cts.Cancel();
            _clientTask?.Wait(2000);
        }

        private async Task ConnectionLoop()
        {
            while (!_cts.Token.IsCancellationRequested)
            {
                try
                {
                    using (var pipeStream = new NamedPipeClientStream(".", PipeName, PipeDirection.In, PipeOptions.Asynchronous))
                    {
                        // Attempt connection with a short timeout
                        await pipeStream.ConnectAsync(3000, _cts.Token);
                        OnConnected?.Invoke();

                        using (var reader = new StreamReader(pipeStream, Encoding.UTF8))
                        {
                            while (pipeStream.IsConnected && !_cts.Token.IsCancellationRequested)
                            {
                                string? line = await reader.ReadLineAsync(_cts.Token);
                                if (line == null)
                                {
                                    // Pipe closed by server
                                    break;
                                }

                                ProcessMessage(line);
                            }
                        }
                    }
                }
                catch (OperationCanceledException)
                {
                    break;
                }
                catch (Exception)
                {
                    // Connection failed or lost, sleep and retry
                }

                OnDisconnected?.Invoke();
                try
                {
                    await Task.Delay(5000, _cts.Token);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
            }
        }

        private void ProcessMessage(string jsonStr)
        {
            try
            {
                if (jsonStr.Contains("\"event\":\"ping\"") || jsonStr.Contains("\"event\":\"ping\""))
                {
                    return; // Silent discard
                }
                Program.WriteLog($"Raw IPC message received: {jsonStr}");
                using (var doc = JsonDocument.Parse(jsonStr))
                {
                    var root = doc.RootElement;
                    if (!root.TryGetProperty("event", out var eventProp)) 
                    {
                        Program.WriteLog("IPC message missing 'event' property.");
                        return;
                    }
                    string eventName = eventProp.GetString() ?? "";
                    Program.WriteLog($"IPC event parsed: {eventName}");

                    switch (eventName)
                    {
                        case "status_update":
                            if (root.TryGetProperty("status", out var statusProp))
                            {
                                OnStatusUpdate?.Invoke(statusProp.GetString() ?? "protected");
                            }
                            break;

                        case "new_alert":
                            OnNewAlert?.Invoke(root.Clone());
                            break;

                        case "suspended":
                            string reason = root.TryGetProperty("reason", out var rProp) ? rProp.GetString() ?? "" : "";
                            string msg = root.TryGetProperty("message", out var mProp) ? mProp.GetString() ?? "" : "";
                            OnSuspended?.Invoke(reason, msg);
                            break;

                        case "grace_period":
                            if (root.TryGetProperty("days_remaining", out var daysProp))
                            {
                                OnGracePeriod?.Invoke(daysProp.GetInt32());
                            }
                            break;

                        case "set_notification_filter":
                            bool showCritical = root.TryGetProperty("show_critical", out var sc) ? sc.GetBoolean() : true;
                            bool showHigh = root.TryGetProperty("show_high", out var sh) ? sh.GetBoolean() : true;
                            bool showMedium = root.TryGetProperty("show_medium", out var sm) ? sm.GetBoolean() : false;
                            bool showLow = root.TryGetProperty("show_low", out var sl) ? sl.GetBoolean() : false;
                            OnNotificationFilter?.Invoke(showCritical, showHigh, showMedium, showLow);
                            break;

                        case "update_starting":
                            string startVersion = root.TryGetProperty("version", out var svProp) ? svProp.GetString() ?? "" : "";
                            OnUpdateStarting?.Invoke(startVersion);
                            break;

                        case "update_complete":
                            string doneVersion = root.TryGetProperty("version", out var dvProp) ? dvProp.GetString() ?? "" : "";
                            OnUpdateComplete?.Invoke(doneVersion);
                            break;

                        case "update_failed":
                            string failDetail = root.TryGetProperty("detail", out var fdProp) ? fdProp.GetString() ?? "" : "";
                            OnUpdateFailed?.Invoke(failDetail);
                            break;
                    }
                }
            }
            catch (Exception ex)
            {
                Program.WriteLog($"ProcessMessage failed: {ex.Message}. Raw string: {jsonStr}");
            }
        }
    }
}
