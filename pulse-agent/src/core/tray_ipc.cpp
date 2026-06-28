#include "tray_ipc.h"
#include "service.h"
#include <sddl.h>
#include <chrono>

namespace pulse {

TrayIpcServer::TrayIpcServer()
    : m_running(false), m_pipeHandle(INVALID_HANDLE_VALUE), m_clientConnected(false) {}

TrayIpcServer::~TrayIpcServer() {
    Stop();
}

bool TrayIpcServer::Start() {
    m_running = true;
    m_thread = std::thread(&TrayIpcServer::RunServer, this);
    return true;
}

void TrayIpcServer::Stop() {
    m_running = false;

    {
        std::lock_guard<std::mutex> lock(m_mutex);
        // Force disconnect and close pipe handle to break blocked ConnectNamedPipe call
        if (m_pipeHandle != INVALID_HANDLE_VALUE) {
            DisconnectNamedPipe(m_pipeHandle);
            CloseHandle(m_pipeHandle);
            m_pipeHandle = INVALID_HANDLE_VALUE;
        }
        m_clientConnected = false;
    }

    if (m_thread.joinable()) {
        m_thread.join();
    }
}

void TrayIpcServer::SendMessage(const std::string& message) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_clientConnected || m_pipeHandle == INVALID_HANDLE_VALUE) {
        WindowsService::LogWarning("[TrayIpc] Skip SendMessage: client not connected");
        return;
    }

    std::string msgWithNewLine = message + "\n";
    DWORD bytesWritten = 0;
    BOOL success = WriteFile(
        m_pipeHandle,
        msgWithNewLine.c_str(),
        static_cast<DWORD>(msgWithNewLine.size()),
        &bytesWritten,
        nullptr
    );

    if (!success) {
        WindowsService::LogError("[TrayIpc] WriteFile failed, disconnecting client. Error: " + std::to_string(GetLastError()));
        m_clientConnected = false;
        DisconnectNamedPipe(m_pipeHandle);
    } else {
        WindowsService::LogInfo("[TrayIpc] Successfully wrote " + std::to_string(bytesWritten) + " bytes to client");
    }
}

void TrayIpcServer::RunServer() {
    WindowsService::LogInfo("[TrayIpc] Server thread started");
    while (m_running) {
        // Construct Security Attributes using SDDL to grant Authenticated Users connection rights
        SECURITY_ATTRIBUTES sa{};
        sa.nLength = sizeof(sa);
        sa.bInheritHandle = FALSE;

        PSECURITY_DESCRIPTOR pSD = nullptr;
        if (ConvertStringSecurityDescriptorToSecurityDescriptorA(
            "D:(A;;GRGW;;;AU)",
            SDDL_REVISION_1,
            &pSD,
            nullptr
        )) {
            sa.lpSecurityDescriptor = pSD;
        } else {
            WindowsService::LogError("[TrayIpc] ConvertStringSecurityDescriptorToSecurityDescriptorA failed. Error: " + std::to_string(GetLastError()));
        }

        HANDLE hPipe = CreateNamedPipeA(
            "\\\\.\\pipe\\Global\\PulseTrayPipe",
            PIPE_ACCESS_OUTBOUND, // Outbound only
            PIPE_TYPE_BYTE | PIPE_WAIT,
            1, // Max instances
            4096, // Out buffer
            4096, // In buffer
            0,
            &sa
        );

        {
            std::lock_guard<std::mutex> lock(m_mutex);
            m_pipeHandle = hPipe;
        }

        if (pSD) {
            LocalFree(pSD);
        }

        if (hPipe == INVALID_HANDLE_VALUE) {
            WindowsService::LogError("[TrayIpc] CreateNamedPipeA failed. Error: " + std::to_string(GetLastError()));
            std::this_thread::sleep_for(std::chrono::seconds(2));
            continue;
        }

        WindowsService::LogInfo("[TrayIpc] Named pipe created. Waiting for client to connect...");

        // Wait for client connection (blocks until client connects or stop closes the handle)
        BOOL connected = ConnectNamedPipe(m_pipeHandle, nullptr) ?
            TRUE : (GetLastError() == ERROR_PIPE_CONNECTED);

        if (connected && m_running) {
            WindowsService::LogInfo("[TrayIpc] Client connected successfully!");
            {
                std::lock_guard<std::mutex> lock(m_mutex);
                m_clientConnected = true;
            }
            
            int heartbeatCounter = 0;
            // Loop while client remains connected and server is running
            while (m_clientConnected && m_running) {
                std::this_thread::sleep_for(std::chrono::milliseconds(200));
                
                heartbeatCounter++;
                if (heartbeatCounter >= 25) { // Every 5 seconds (25 * 200ms)
                    heartbeatCounter = 0;
                    // Send a lightweight ping message to verify connection
                    SendMessage("{\"event\":\"ping\"}");
                }
            }
            WindowsService::LogInfo("[TrayIpc] Client loop exited. m_clientConnected=" + std::to_string(m_clientConnected));
        } else {
            WindowsService::LogWarning("[TrayIpc] ConnectNamedPipe returned false/aborted. Error: " + std::to_string(GetLastError()));
        }

        {
            std::lock_guard<std::mutex> lock(m_mutex);
            if (m_pipeHandle != INVALID_HANDLE_VALUE) {
                CloseHandle(m_pipeHandle);
                m_pipeHandle = INVALID_HANDLE_VALUE;
            }
            m_clientConnected = false;
        }
    }
    WindowsService::LogInfo("[TrayIpc] Server thread exiting");
}

} // namespace pulse
