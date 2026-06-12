#pragma once
#include <string>
#include <thread>
#include <atomic>
#include <mutex>
#include <windows.h>

namespace pulse {

class TrayIpcServer {
public:
    TrayIpcServer();
    ~TrayIpcServer();

    bool Start();
    void Stop();

    void SendMessage(const std::string& message);
    bool IsClientConnected() const { return m_clientConnected; }

private:
    void RunServer();

    std::thread m_thread;
    std::atomic<bool> m_running;
    std::mutex m_mutex;
    HANDLE m_pipeHandle;
    std::atomic<bool> m_clientConnected;
};

} // namespace pulse
