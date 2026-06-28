#include "dns_proxy.h"
#include "service.h"
#include <iostream>
#include <algorithm>
#include <sstream>
#include <winsock2.h>
#include <ws2tcpip.h>
#include <iphlpapi.h>

#pragma comment(lib, "ws2_32.lib")
#pragma comment(lib, "iphlpapi.lib")

namespace pulse {

static std::string ParseDnsName(const uint8_t* buf, int size, int& offset, int depth = 0) {
    if (depth > 10) return "";
    std::string name;
    int curr = offset;
    bool first = true;
    while (curr < size) {
        uint8_t len = buf[curr];
        if (len == 0) {
            curr++;
            break;
        }
        if ((len & 0xC0) == 0xC0) {
            if (curr + 1 >= size) return "";
            int ptr = ((len & 0x3F) << 8) | buf[curr + 1];
            int temp_offset = ptr;
            std::string target = ParseDnsName(buf, size, temp_offset, depth + 1);
            if (!first && !target.empty()) name += ".";
            name += target;
            curr += 2;
            break;
        } else {
            curr++;
            if (curr + len > size) return "";
            if (!first) name += ".";
            name.append(reinterpret_cast<const char*>(buf + curr), len);
            curr += len;
            first = false;
        }
    }
    offset = curr;
    return name;
}

DnsProxy::DnsProxy(std::shared_ptr<BloomFilter> filter) : filter_(filter) {}

DnsProxy::~DnsProxy() {
    Stop();
}

void DnsProxy::Start() {
    if (running_) return;
    running_ = true;
    server_thread_ = std::make_unique<std::thread>(&DnsProxy::RunServer, this);
}

void DnsProxy::Stop() {
    if (!running_) return;
    running_ = false;
    if (server_thread_ && server_thread_->joinable()) {
        server_thread_->join();
    }
    server_thread_.reset();
}

std::vector<DnsQueryEvent> DnsProxy::GetEvents() {
    std::lock_guard<std::mutex> lk(events_mutex_);
    return std::exchange(pending_events_, {});
}

static bool SetRegistryString(HKEY hRoot, const std::wstring& subkey, const std::wstring& valueName, const std::wstring& valueData) {
    HKEY hKey;
    if (RegCreateKeyExW(hRoot, subkey.c_str(), 0, nullptr, REG_OPTION_NON_VOLATILE, KEY_WRITE, nullptr, &hKey, nullptr) == ERROR_SUCCESS) {
        LONG res = RegSetValueExW(hKey, valueName.c_str(), 0, REG_SZ, (const BYTE*)valueData.c_str(), (DWORD)((valueData.length() + 1) * sizeof(wchar_t)));
        RegCloseKey(hKey);
        return res == ERROR_SUCCESS;
    }
    return false;
}

static bool SetRegistryDword(HKEY hRoot, const std::wstring& subkey, const std::wstring& valueName, DWORD valueData) {
    HKEY hKey;
    if (RegCreateKeyExW(hRoot, subkey.c_str(), 0, nullptr, REG_OPTION_NON_VOLATILE, KEY_WRITE, nullptr, &hKey, nullptr) == ERROR_SUCCESS) {
        LONG res = RegSetValueExW(hKey, valueName.c_str(), 0, REG_DWORD, (const BYTE*)&valueData, sizeof(DWORD));
        RegCloseKey(hKey);
        return res == ERROR_SUCCESS;
    }
    return false;
}

static bool GetRegistryString(HKEY hRoot, const std::wstring& subkey, const std::wstring& valueName, std::wstring& outValue) {
    HKEY hKey;
    if (RegOpenKeyExW(hRoot, subkey.c_str(), 0, KEY_READ, &hKey) == ERROR_SUCCESS) {
        wchar_t buf[2048]{};
        DWORD bufSize = sizeof(buf);
        DWORD type = 0;
        LONG res = RegQueryValueExW(hKey, valueName.c_str(), nullptr, &type, (BYTE*)buf, &bufSize);
        RegCloseKey(hKey);
        if (res == ERROR_SUCCESS && (type == REG_SZ || type == REG_EXPAND_SZ)) {
            outValue = buf;
            return true;
        }
    }
    return false;
}

static bool GetRegistryDword(HKEY hRoot, const std::wstring& subkey, const std::wstring& valueName, DWORD& outValue) {
    HKEY hKey;
    if (RegOpenKeyExW(hRoot, subkey.c_str(), 0, KEY_READ, &hKey) == ERROR_SUCCESS) {
        DWORD val = 0;
        DWORD valSize = sizeof(val);
        DWORD type = 0;
        LONG res = RegQueryValueExW(hKey, valueName.c_str(), nullptr, &type, (BYTE*)&val, &valSize);
        RegCloseKey(hKey);
        if (res == ERROR_SUCCESS && type == REG_DWORD) {
            outValue = val;
            return true;
        }
    }
    return false;
}

typedef BOOL(WINAPI* LPFN_DhcpNotifyConfigChange)(
    LPWSTR lpwszServerName,
    LPWSTR lpwszAdapterName,
    BOOL bNewIpAddress,
    DWORD dwIpIndex,
    DWORD dwIpAddress,
    DWORD dwSubNetMask,
    int nServiceOption
);

void DnsProxy::NotifyDnsChange(const std::wstring& adapterGuid) {
    HMODULE hModule = LoadLibraryW(L"dhcpcsvc.dll");
    if (hModule) {
        LPFN_DhcpNotifyConfigChange pfnDhcpNotifyConfigChange = 
            (LPFN_DhcpNotifyConfigChange)GetProcAddress(hModule, "DhcpNotifyConfigChange");
        if (pfnDhcpNotifyConfigChange) {
            pfnDhcpNotifyConfigChange(nullptr, const_cast<LPWSTR>(adapterGuid.c_str()), FALSE, 0, 0, 0, 0);
        }
        FreeLibrary(hModule);
    }
}

void DnsProxy::CheckAndRestoreBackupDNS() {
    std::wstring backupRoot = L"SOFTWARE\\MediteraSec\\Pulse\\DnsBackup";
    HKEY hKey;
    if (RegOpenKeyExW(HKEY_LOCAL_MACHINE, backupRoot.c_str(), 0, KEY_READ, &hKey) == ERROR_SUCCESS) {
        wchar_t subkeyName[256]{};
        DWORD subkeyNameSize = 256;
        DWORD index = 0;
        std::vector<std::wstring> adapterGuids;
        while (RegEnumKeyExW(hKey, index, subkeyName, &subkeyNameSize, nullptr, nullptr, nullptr, nullptr) == ERROR_SUCCESS) {
            adapterGuids.push_back(subkeyName);
            index++;
            subkeyNameSize = 256;
        }
        RegCloseKey(hKey);

        for (const auto& wguid : adapterGuids) {
            std::wstring backupSubkey = backupRoot + L"\\" + wguid;
            DWORD isDhcp = 1;
            std::wstring nameServer = L"";
            
            GetRegistryDword(HKEY_LOCAL_MACHINE, backupSubkey, L"IsDhcp", isDhcp);
            GetRegistryString(HKEY_LOCAL_MACHINE, backupSubkey, L"NameServer", nameServer);

            std::wstring adapterSubkey = L"SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces\\" + wguid;
            if (isDhcp) {
                SetRegistryString(HKEY_LOCAL_MACHINE, adapterSubkey, L"NameServer", L"");
                WindowsService::LogInfo("[DnsProxy] Crash recovery: Restored DNS for adapter " + std::string(wguid.begin(), wguid.end()) + " to DHCP");
            } else {
                SetRegistryString(HKEY_LOCAL_MACHINE, adapterSubkey, L"NameServer", nameServer);
                WindowsService::LogInfo("[DnsProxy] Crash recovery: Restored DNS for adapter " + std::string(wguid.begin(), wguid.end()) + " to static: " + std::string(nameServer.begin(), nameServer.end()));
            }
            NotifyDnsChange(wguid);

            RegDeleteTreeW(HKEY_LOCAL_MACHINE, backupSubkey.c_str());
        }
    }
}

void DnsProxy::HijackDns() {
    ULONG outBufLen = 15000;
    PIP_ADAPTER_ADDRESSES addresses = nullptr;
    ULONG flags = GAA_FLAG_INCLUDE_ALL_INTERFACES;
    DWORD result = ERROR_SUCCESS;
    ULONG iterations = 0;

    do {
        addresses = (PIP_ADAPTER_ADDRESSES)malloc(outBufLen);
        if (addresses == nullptr) {
            WindowsService::LogError("[DnsProxy] Out of memory allocating adapters buffer");
            return;
        }

        result = GetAdaptersAddresses(AF_INET, flags, nullptr, addresses, &outBufLen);
        if (result == ERROR_BUFFER_OVERFLOW) {
            free(addresses);
            addresses = nullptr;
        } else {
            break;
        }
        iterations++;
    } while ((result == ERROR_BUFFER_OVERFLOW) && (iterations < 3));

    if (result == NO_ERROR && addresses != nullptr) {
        for (PIP_ADAPTER_ADDRESSES curr = addresses; curr != nullptr; curr = curr->Next) {
            if (curr->OperStatus == IfOperStatusUp && curr->IfType != IF_TYPE_SOFTWARE_LOOPBACK) {
                std::wstring wname = curr->FriendlyName ? curr->FriendlyName : L"";
                if (wname.empty()) continue;

                std::string guidStr = curr->AdapterName;
                std::wstring wguid(guidStr.begin(), guidStr.end());

                AdapterDnsInfo info;
                info.friendly_name = wname;
                info.adapter_guid = wguid;
                info.is_dhcp = (curr->Dhcpv4Enabled != 0);

                IP_ADAPTER_DNS_SERVER_ADDRESS* dns = curr->FirstDnsServerAddress;
                while (dns != nullptr) {
                    if (dns->Address.lpSockaddr != nullptr && dns->Address.lpSockaddr->sa_family == AF_INET) {
                        sockaddr_in* sa = (sockaddr_in*)dns->Address.lpSockaddr;
                        char ipStr[64] = {0};
                        inet_ntop(AF_INET, &(sa->sin_addr), ipStr, sizeof(ipStr));
                        if (strlen(ipStr) > 0) {
                            info.dns_servers.push_back(ipStr);
                        }
                    }
                    dns = dns->Next;
                }

                // Read current NameServer to back up
                std::wstring nameServerRegVal;
                std::wstring interfaceSubkey = L"SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces\\" + wguid;
                if (!GetRegistryString(HKEY_LOCAL_MACHINE, interfaceSubkey, L"NameServer", nameServerRegVal)) {
                    // Fallback to building from dns_servers list
                    for (size_t i = 0; i < info.dns_servers.size(); ++i) {
                        if (i > 0) nameServerRegVal += L" ";
                        nameServerRegVal += std::wstring(info.dns_servers[i].begin(), info.dns_servers[i].end());
                    }
                }

                // Write backup registry key
                std::wstring backupSubkey = L"SOFTWARE\\MediteraSec\\Pulse\\DnsBackup\\" + wguid;
                SetRegistryString(HKEY_LOCAL_MACHINE, backupSubkey, L"FriendlyName", wname);
                SetRegistryDword(HKEY_LOCAL_MACHINE, backupSubkey, L"IsDhcp", info.is_dhcp ? 1 : 0);
                SetRegistryString(HKEY_LOCAL_MACHINE, backupSubkey, L"NameServer", info.is_dhcp ? L"" : nameServerRegVal);

                // Overwrite with 127.0.0.1
                SetRegistryString(HKEY_LOCAL_MACHINE, interfaceSubkey, L"NameServer", L"127.0.0.1");

                // Notify configuration changes
                NotifyDnsChange(wguid);

                original_dns_settings_[wname] = info;

                int len = WideCharToMultiByte(CP_UTF8, 0, wname.c_str(), static_cast<int>(wname.length()), nullptr, 0, nullptr, nullptr);
                std::string logName(len, 0);
                WideCharToMultiByte(CP_UTF8, 0, wname.c_str(), static_cast<int>(wname.length()), &logName[0], len, nullptr, nullptr);
                WindowsService::LogInfo("[DnsProxy] Hijacked DNS for adapter: " + logName + " to 127.0.0.1");
            }
        }
    } else {
        WindowsService::LogError("[DnsProxy] GetAdaptersAddresses failed with error: " + std::to_string(result));
    }

    if (addresses != nullptr) {
        free(addresses);
    }
}

void DnsProxy::RestoreDns() {
    for (auto const& [wname, info] : original_dns_settings_) {
        int len = WideCharToMultiByte(CP_UTF8, 0, wname.c_str(), static_cast<int>(wname.length()), nullptr, 0, nullptr, nullptr);
        std::string logName(len, 0);
        WideCharToMultiByte(CP_UTF8, 0, wname.c_str(), static_cast<int>(wname.length()), &logName[0], len, nullptr, nullptr);

        std::wstring interfaceSubkey = L"SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces\\" + info.adapter_guid;
        if (info.is_dhcp) {
            SetRegistryString(HKEY_LOCAL_MACHINE, interfaceSubkey, L"NameServer", L"");
            WindowsService::LogInfo("[DnsProxy] Restored DNS for adapter: " + logName + " to DHCP");
        } else {
            std::wstring nameServerRegVal;
            for (size_t i = 0; i < info.dns_servers.size(); ++i) {
                if (i > 0) nameServerRegVal += L" ";
                nameServerRegVal += std::wstring(info.dns_servers[i].begin(), info.dns_servers[i].end());
            }
            SetRegistryString(HKEY_LOCAL_MACHINE, interfaceSubkey, L"NameServer", nameServerRegVal);
            WindowsService::LogInfo("[DnsProxy] Restored DNS for adapter: " + logName + " to original static servers");
        }
        NotifyDnsChange(info.adapter_guid);

        // Delete backup registry key
        std::wstring backupSubkey = L"SOFTWARE\\MediteraSec\\Pulse\\DnsBackup\\" + info.adapter_guid;
        RegDeleteTreeW(HKEY_LOCAL_MACHINE, backupSubkey.c_str());
    }
    original_dns_settings_.clear();
}

void DnsProxy::RunServer() {
    WSADATA wsaData;
    if (WSAStartup(MAKEWORD(2, 2), &wsaData) != 0) {
        WindowsService::LogError("[DnsProxy] WSAStartup failed");
        return;
    }

    SOCKET serverSocket = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (serverSocket == INVALID_SOCKET) {
        WindowsService::LogError("[DnsProxy] socket creation failed");
        WSACleanup();
        return;
    }

    BOOL optval = TRUE;
    setsockopt(serverSocket, SOL_SOCKET, SO_REUSEADDR, (const char*)&optval, sizeof(optval));

    sockaddr_in serverAddr{};
    serverAddr.sin_family = AF_INET;
    serverAddr.sin_addr.s_addr = inet_addr("127.0.0.1");
    serverAddr.sin_port = htons(53);

    if (bind(serverSocket, (sockaddr*)&serverAddr, sizeof(serverAddr)) == SOCKET_ERROR) {
        WindowsService::LogError("[DnsProxy] bind to 127.0.0.1:53 failed. Port 53 might be in use.");
        closesocket(serverSocket);
        WSACleanup();
        return;
    }

    WindowsService::LogInfo("[DnsProxy] DNS UDP Proxy listening on 127.0.0.1:53");

    HijackDns();

    std::vector<uint8_t> buffer(4096);
    while (running_) {
        fd_set readfds;
        FD_ZERO(&readfds);
        FD_SET(serverSocket, &readfds);

        timeval tv{};
        tv.tv_sec = 1;
        tv.tv_usec = 0;

        int sel = select(0, &readfds, nullptr, nullptr, &tv);
        if (sel == SOCKET_ERROR) {
            break;
        }
        if (sel == 0) {
            continue;
        }

        sockaddr_in clientAddr{};
        int clientAddrLen = sizeof(clientAddr);
        int bytesReceived = recvfrom(serverSocket, reinterpret_cast<char*>(buffer.data()), static_cast<int>(buffer.size()), 0,
                                     (sockaddr*)&clientAddr, &clientAddrLen);

        if (bytesReceived <= 12) {
            continue;
        }

        int offset = 12;
        std::string domain = ParseDnsName(buffer.data(), bytesReceived, offset);

        if (domain.empty()) {
            continue;
        }

        bool block = filter_->Contains(domain);

        if (block) {
            int questionEnd = offset + 4;
            if (questionEnd > bytesReceived) {
                continue;
            }

            std::vector<uint8_t> response(questionEnd + 16);
            memcpy(response.data(), buffer.data(), questionEnd);

            response[2] = 0x81;
            response[3] = 0x80;

            response[6] = 0x00;
            response[7] = 0x01;

            response[questionEnd]     = 0xC0;
            response[questionEnd + 1] = 0x0C;
            response[questionEnd + 2] = 0x00;
            response[questionEnd + 3] = 0x01;
            response[questionEnd + 4] = 0x00;
            response[questionEnd + 5] = 0x01;
            response[questionEnd + 6] = 0x00;
            response[questionEnd + 7] = 0x00;
            response[questionEnd + 8] = 0x00;
            response[questionEnd + 9] = 0x3C;
            response[questionEnd + 10] = 0x00;
            response[questionEnd + 11] = 0x04;
            response[questionEnd + 12] = 127;
            response[questionEnd + 13] = 0;
            response[questionEnd + 14] = 0;
            response[questionEnd + 15] = 2;

            sendto(serverSocket, reinterpret_cast<const char*>(response.data()), static_cast<int>(response.size()), 0,
                   (sockaddr*)&clientAddr, clientAddrLen);

            DnsQueryEvent ev{};
            ev.timestamp_ms = TimeUtils::NowMs();
            ev.query_name = domain;
            ev.query_type = "A";
            ev.answers = {"127.0.0.2"};
            ev.src_ip = "127.0.0.1";
            ev.dst_ip = "127.0.0.1";
            ev.is_suspicious = true;
            ev.details = "blocked_by_pre_execution_intel";
            ev.protocol = "DNS";

            {
                std::lock_guard<std::mutex> lk(events_mutex_);
                pending_events_.push_back(ev);
            }

            WindowsService::LogWarning("[DnsProxy] Intercepted and blocked blacklisted domain: " + domain);
        } else {
            std::string upstreamIP = "8.8.8.8";
            for (auto const& [name, info] : original_dns_settings_) {
                if (!info.dns_servers.empty()) {
                    upstreamIP = info.dns_servers[0];
                    break;
                }
            }

            SOCKET clientSocket = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
            if (clientSocket != INVALID_SOCKET) {
                DWORD timeoutVal = 2000;
                setsockopt(clientSocket, SOL_SOCKET, SO_RCVTIMEO, (const char*)&timeoutVal, sizeof(timeoutVal));

                sockaddr_in upstreamAddr{};
                upstreamAddr.sin_family = AF_INET;
                upstreamAddr.sin_addr.s_addr = inet_addr(upstreamIP.c_str());
                upstreamAddr.sin_port = htons(53);

                int sent = sendto(clientSocket, reinterpret_cast<const char*>(buffer.data()), bytesReceived, 0,
                                  (sockaddr*)&upstreamAddr, sizeof(upstreamAddr));
                if (sent != SOCKET_ERROR) {
                    std::vector<uint8_t> upstreamBuf(4096);
                    sockaddr_in fromAddr{};
                    int fromAddrLen = sizeof(fromAddr);
                    int recvLen = recvfrom(clientSocket, reinterpret_cast<char*>(upstreamBuf.data()), static_cast<int>(upstreamBuf.size()), 0,
                                           (sockaddr*)&fromAddr, &fromAddrLen);
                    if (recvLen > 0) {
                        sendto(serverSocket, reinterpret_cast<const char*>(upstreamBuf.data()), recvLen, 0,
                               (sockaddr*)&clientAddr, clientAddrLen);
                    }
                }
                closesocket(clientSocket);
            }
        }
    }

    RestoreDns();
    closesocket(serverSocket);
    WSACleanup();
}

void DnsProxy::InjectSimulatedBlock(const std::string& domain) {
    DnsQueryEvent ev{};
    ev.timestamp_ms = TimeUtils::NowMs();
    ev.query_name = domain;
    ev.query_type = "A";
    ev.answers = {"127.0.0.2"};
    ev.src_ip = "127.0.0.1";
    ev.dst_ip = "127.0.0.1";
    ev.is_suspicious = true;
    ev.details = "blocked_by_pre_execution_intel";
    ev.protocol = "DNS";

    {
        std::lock_guard<std::mutex> lk(events_mutex_);
        pending_events_.push_back(ev);
    }
    WindowsService::LogInfo("[DnsProxy] Injected simulated DNS block event for: " + domain);
}

} // namespace pulse
