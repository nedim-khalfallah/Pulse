#include "auto_registration.h"
#include "config.h"
#include <fstream>
#include <iostream>
#include <nlohmann/json.hpp>

#define WIN32_LEAN_AND_MEAN
#define _WINSOCKAPI_
#include <windows.h>
#include <winsock2.h>
#include <iphlpapi.h>

#pragma comment(lib, "iphlpapi.lib")
#pragma comment(lib, "ws2_32.lib")

namespace pulse {

using json = nlohmann::json;

bool AutoRegistration::LoadWizardConfig(AgentConfig& config_out) {
    return ConfigManager::LoadConfig(ConfigManager::DEFAULT_CONFIG_PATH, config_out);
}

bool AutoRegistration::IsConfigured() {
    std::ifstream f(ConfigManager::DEFAULT_CONFIG_PATH);
    if (!f.is_open()) return false;
    try {
        json j;
        f >> j;
        std::string id = j.value("agent_id", "");
        return !id.empty();
    } catch (...) {
        return false;
    }
}

std::string AutoRegistration::GetHostname() {
    char buf[256] = {};
    DWORD sz = sizeof(buf);
    return GetComputerNameA(buf, &sz) ? std::string(buf) : "unknown";
}

std::string AutoRegistration::GetIPAddress() {
    char hostname[256] = {};
    if (gethostname(hostname, sizeof(hostname)) != 0) return "0.0.0.0";
    struct hostent* h = gethostbyname(hostname);
    if (!h || !h->h_addr_list[0]) return "0.0.0.0";
    struct in_addr addr{};
    memcpy(&addr, h->h_addr_list[0], sizeof(addr));
    return std::string(inet_ntoa(addr));
}

std::string AutoRegistration::GetMACAddress() {
    IP_ADAPTER_INFO info[16];
    DWORD sz = sizeof(info);
    if (GetAdaptersInfo(info, &sz) != ERROR_SUCCESS) return "00:00:00:00:00:00";
    auto* a = info;
    char mac[18];
    sprintf_s(mac, sizeof(mac), "%02X:%02X:%02X:%02X:%02X:%02X",
              a->Address[0], a->Address[1], a->Address[2],
              a->Address[3], a->Address[4], a->Address[5]);
    return std::string(mac);
}

std::string AutoRegistration::GetOSVersion() {
    // RtlGetVersion is the reliable way on Win10+ (GetVersionEx is deprecated)
    typedef NTSTATUS(WINAPI* RtlGetVersionPtr)(OSVERSIONINFOEXW*);
    auto fn = reinterpret_cast<RtlGetVersionPtr>(
        GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "RtlGetVersion"));
    if (fn) {
        OSVERSIONINFOEXW vi{};
        vi.dwOSVersionInfoSize = sizeof(vi);
        if (fn(&vi) == 0) {
            return "Windows " + std::to_string(vi.dwMajorVersion) + "." +
                   std::to_string(vi.dwMinorVersion) + " Build " +
                   std::to_string(vi.dwBuildNumber);
        }
    }
    return "Windows";
}

} // namespace pulse
