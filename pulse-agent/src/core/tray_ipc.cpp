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

    // Force disconnect and close pipe handle to break blocked ConnectNamedPipe call
    if (m_pipeHandle != INVALID_HANDLE_VALUE) {
        DisconnectNamedPipe(m_pipeHandle);
        CloseHandle(m_pipeHandle);
        m_pipeHandle = INVALID_HANDLE_VALUE;
    }

    if (m_thread.joinable()) {
        m_thread.join();
    }
}

void TrayIpcServer::SendMessage(const std::string& message) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_clientConnected || m_pipeHandle == INVALID_HANDLE_VALUE) {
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
        // Write failed, assume client disconnected
        m_clientConnected = false;
        DisconnectNamedPipe(m_pipeHandle);
    }
}

void TrayIpcServer::RunServer() {
    while (m_running) {
        // Construct Security Attributes using SDDL to grant Authenticated Users connection rights
        // "D:(A;;GRGW;;;AU)" -> Allow Generic Read / Generic Write to Authenticated Users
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
        }

        m_pipeHandle = CreateNamedPipeA(
            "\\\\.\\pipe\\Global\\PulseTrayPipe",
            PIPE_ACCESS_OUTBOUND, // Outbound only
            PIPE_TYPE_BYTE | PIPE_WAIT,
            1, // Max instances
            4096, // Out buffer
            4096, // In buffer
            0,
            &sa
        );

        if (pSD) {
            LocalFree(pSD);
        }

        if (m_pipeHandle == INVALID_HANDLE_VALUE) {
            std::this_thread::sleep_for(std::chrono::seconds(2));
            continue;
        }

        // Wait for client connection (blocks until client connects or stop closes the handle)
        BOOL connected = ConnectNamedPipe(m_pipeHandle, nullptr) ?
            TRUE : (GetLastError() == ERROR_PIPE_CONNECTED);

        if (connected && m_running) {
            m_clientConnected = true;
            
            // Loop while client remains connected and server is running
            while (m_clientConnected && m_running) {
                std::this_thread::sleep_for(std::chrono::milliseconds(200));
            }
        } else {
            CloseHandle(m_pipeHandle);
            m_pipeHandle = INVALID_HANDLE_VALUE;
        }
    }
}

} // namespace pulse
