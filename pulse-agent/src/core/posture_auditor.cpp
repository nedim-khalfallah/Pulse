#include "posture_auditor.h"
#include "service.h"
#include <windows.h>
#include <netfw.h>
#include <comdef.h>
#include <Wbemidl.h>
#include <iostream>

#pragma comment(lib, "wbemuuid.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "oleaut32.lib")

namespace pulse {

static std::string GetOSBuild() {
    typedef LONG(WINAPI* RtlGetVersionPtr)(PRTL_OSVERSIONINFOW);
    HMODULE hMod = GetModuleHandleA("ntdll.dll");
    if (hMod) {
        RtlGetVersionPtr pRtlGetVersion = (RtlGetVersionPtr)GetProcAddress(hMod, "RtlGetVersion");
        if (pRtlGetVersion) {
            RTL_OSVERSIONINFOW ovi{};
            ovi.dwOSVersionInfoSize = sizeof(ovi);
            if (pRtlGetVersion(&ovi) == 0) {
                return "Windows " + std::to_string(ovi.dwMajorVersion) + "." + std::to_string(ovi.dwMinorVersion) + " Build " + std::to_string(ovi.dwBuildNumber);
            }
        }
    }
    return "Windows Unknown";
}

static bool CheckDefenderService() {
    bool enabled = false;
    SC_HANDLE hSCM = OpenSCManager(nullptr, nullptr, SC_MANAGER_CONNECT);
    if (hSCM) {
        SC_HANDLE hService = OpenService(hSCM, "WinDefend", SERVICE_QUERY_STATUS);
        if (hService) {
            SERVICE_STATUS status{};
            if (QueryServiceStatus(hService, &status)) {
                enabled = (status.dwCurrentState == SERVICE_RUNNING);
            }
            CloseServiceHandle(hService);
        }
        CloseServiceHandle(hSCM);
    }
    return enabled;
}

static bool CheckDefenderRegistry() {
    HKEY hKey = nullptr;
    // Check if real-time monitoring is explicitly disabled via policy registry key
    LONG res = RegOpenKeyExA(
        HKEY_LOCAL_MACHINE,
        "SOFTWARE\\Microsoft\\Windows Defender\\Real-Time Protection",
        0,
        KEY_READ,
        &hKey
    );
    if (res == ERROR_SUCCESS && hKey) {
        DWORD dwValue = 0;
        DWORD dwSize = sizeof(dwValue);
        res = RegQueryValueExA(hKey, "DisableRealtimeMonitoring", nullptr, nullptr, (LPBYTE)&dwValue, &dwSize);
        RegCloseKey(hKey);
        if (res == ERROR_SUCCESS && dwValue != 0) {
            return false; // Explicitly disabled
        }
    }
    return true; // Not explicitly disabled
}

static bool CheckFirewallCOM() {
    bool enabled = false;
    HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    // If COM was already initialized, it might return RPC_E_CHANGED_MODE or S_FALSE.
    // We only uninitialize if we successfully initialized it here.
    bool comInitialized = SUCCEEDED(hr);

    INetFwPolicy2* pNetFwPolicy2 = nullptr;
    hr = CoCreateInstance(
        __uuidof(NetFwPolicy2),
        nullptr,
        CLSCTX_INPROC_SERVER,
        __uuidof(INetFwPolicy2),
        (void**)&pNetFwPolicy2
    );

    if (SUCCEEDED(hr) && pNetFwPolicy2) {
        VARIANT_BOOL domainEnabled = VARIANT_FALSE;
        VARIANT_BOOL privateEnabled = VARIANT_FALSE;
        VARIANT_BOOL publicEnabled = VARIANT_FALSE;

        pNetFwPolicy2->get_FirewallEnabled(NET_FW_PROFILE2_DOMAIN, &domainEnabled);
        pNetFwPolicy2->get_FirewallEnabled(NET_FW_PROFILE2_PRIVATE, &privateEnabled);
        pNetFwPolicy2->get_FirewallEnabled(NET_FW_PROFILE2_PUBLIC, &publicEnabled);

        // If private or public is enabled, consider firewall enabled
        if (privateEnabled == VARIANT_TRUE || publicEnabled == VARIANT_TRUE || domainEnabled == VARIANT_TRUE) {
            enabled = true;
        }
        pNetFwPolicy2->Release();
    }

    if (comInitialized) {
        CoUninitialize();
    }
    return enabled;
}

static bool CheckBitLockerWMI() {
    bool enabled = false;
    HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    bool comInitialized = SUCCEEDED(hr);

    IWbemLocator* pLoc = nullptr;
    hr = CoCreateInstance(
        CLSID_WbemLocator,
        0,
        CLSCTX_INPROC_SERVER,
        IID_IWbemLocator,
        (LPVOID*)&pLoc
    );

    if (SUCCEEDED(hr) && pLoc) {
        IWbemServices* pSvc = nullptr;
        hr = pLoc->ConnectServer(
            _bstr_t(L"ROOT\\CIMV2\\Security\\MicrosoftVolumeEncryption"),
            nullptr,
            nullptr,
            0,
            NULL,
            0,
            0,
            &pSvc
        );

        if (SUCCEEDED(hr) && pSvc) {
            hr = CoSetProxyBlanket(
                pSvc,
                RPC_C_AUTHN_WINNT,
                RPC_C_AUTHZ_NONE,
                nullptr,
                RPC_C_AUTHN_LEVEL_CALL,
                RPC_C_IMP_LEVEL_IMPERSONATE,
                nullptr,
                EOAC_NONE
            );

            IEnumWbemClassObject* pEnumerator = nullptr;
            hr = pSvc->ExecQuery(
                bstr_t("WQL"),
                bstr_t("SELECT ProtectionStatus FROM Win32_EncryptableVolume WHERE DriveLetter = 'C:'"),
                WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
                nullptr,
                &pEnumerator
            );

            if (SUCCEEDED(hr) && pEnumerator) {
                IWbemClassObject* pclsObj = nullptr;
                ULONG uReturn = 0;
                while (pEnumerator) {
                    hr = pEnumerator->Next(WBEM_INFINITE, 1, &pclsObj, &uReturn);
                    if (uReturn == 0) {
                        break;
                    }
                    VARIANT vtProp;
                    hr = pclsObj->Get(L"ProtectionStatus", 0, &vtProp, 0, 0);
                    if (SUCCEEDED(hr)) {
                        if (vtProp.vt == VT_I4 && vtProp.lVal == 1) {
                            enabled = true;
                        }
                        VariantClear(&vtProp);
                    }
                    pclsObj->Release();
                }
                pEnumerator->Release();
            }
            pSvc->Release();
        }
        pLoc->Release();
    }

    if (comInitialized) {
        CoUninitialize();
    }
    return enabled;
}

PostureAuditor::PostureAuditor() {
    current_state_.os_build = GetOSBuild();
}

PostureAuditor::~PostureAuditor() {
    Stop();
}

void PostureAuditor::Start() {
    if (running_) return;
    running_ = true;
    audit_thread_ = std::make_unique<std::thread>(&PostureAuditor::RunLoop, this);
}

void PostureAuditor::Stop() {
    if (!running_) return;
    running_ = false;
    if (audit_thread_ && audit_thread_->joinable()) {
        audit_thread_->join();
    }
    audit_thread_.reset();
}

nlohmann::json PostureAuditor::GetPostureJson() {
    std::lock_guard<std::mutex> lock(mutex_);
    nlohmann::json j;
    j["firewall_enabled"] = current_state_.firewall_enabled;
    j["defender_enabled"] = current_state_.defender_enabled;
    j["bitlocker_enabled"] = current_state_.bitlocker_enabled;
    j["os_build"] = current_state_.os_build;
    return j;
}

void PostureAuditor::RunLoop() {
    // Run immediate audit on start
    AuditSystem();

    while (running_) {
        // Wait 60 seconds, checking running_ status every second
        for (int i = 0; i < 60 && running_; ++i) {
            std::this_thread::sleep_for(std::chrono::seconds(1));
        }
        if (running_) {
            AuditSystem();
        }
    }
}

void PostureAuditor::AuditSystem() {
    bool fw = CheckFirewallCOM();
    bool defender_service = CheckDefenderService();
    bool defender_reg = CheckDefenderRegistry();
    bool bitlocker = CheckBitLockerWMI();

    bool def_enabled = defender_service && defender_reg;

    {
        std::lock_guard<std::mutex> lock(mutex_);
        current_state_.firewall_enabled = fw;
        current_state_.defender_enabled = def_enabled;
        current_state_.bitlocker_enabled = bitlocker;
    }

    WindowsService::LogInfo("[PostureAuditor] System Posture Check: Firewall=" + std::string(fw ? "ON" : "OFF") +
                           ", Defender=" + std::string(def_enabled ? "ON" : "OFF") +
                           ", BitLocker=" + std::string(bitlocker ? "ON" : "OFF"));
}

} // namespace pulse
