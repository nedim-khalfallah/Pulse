#include "threat_intel_sync.h"
#include "service.h"
#include <fstream>
#include <iostream>
#include <vector>
#include <windows.h>
#include <winhttp.h>
#include <openssl/evp.h>
#include <openssl/hmac.h>

#pragma comment(lib, "winhttp.lib")

namespace pulse {

ThreatIntelSync::ThreatIntelSync(std::shared_ptr<BloomFilter> filter, const std::string& agent_id, const std::string& api_key, const std::string& api_url)
    : filter_(filter), agent_id_(agent_id), api_key_(api_key) {
    if (!api_url.empty()) {
        base_url_ = api_url;
    } else {
        // Get base URL from environment or fallback
        char env_val[512] = {0};
        DWORD len = GetEnvironmentVariableA("PULSE_API_URL", env_val, sizeof(env_val));
        if (len > 0 && len < sizeof(env_val)) {
            base_url_ = std::string(env_val);
        } else {
            base_url_ = "https://api.mediterasec.com";
        }
    }

    // Ensure ProgramData dir exists
    CreateDirectoryA("C:\\ProgramData\\MediteraSec", nullptr);
    CreateDirectoryA("C:\\ProgramData\\MediteraSec\\Pulse", nullptr);
}

ThreatIntelSync::~ThreatIntelSync() {
    Stop();
}

void ThreatIntelSync::Start() {
    if (running_) return;
    running_ = true;
    sync_thread_ = std::make_unique<std::thread>(&ThreatIntelSync::RunLoop, this);
}

void ThreatIntelSync::Stop() {
    if (!running_) return;
    running_ = false;
    if (sync_thread_ && sync_thread_->joinable()) {
        sync_thread_->join();
    }
    sync_thread_.reset();
}

bool ThreatIntelSync::SyncNow() {
    std::string url = base_url_ + "/api/v1/threat-intel/delta-cache?agent_id=" + agent_id_;
    WindowsService::LogInfo("[ThreatIntelSync] Syncing threat intel from " + url);

    if (DownloadFilter(url, DEFAULT_DEST_PATH)) {
        WindowsService::LogInfo("[ThreatIntelSync] Bloom filter downloaded successfully. Reloading...");
        if (filter_->LoadFromFile(DEFAULT_DEST_PATH)) {
            SYSTEMTIME st;
            GetSystemTime(&st);
            char buffer[32];
            sprintf_s(buffer, "%04d-%02d-%02dT%02d:%02d:%02dZ", 
                      st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond);
            last_sync_time_ = buffer;
            return true;
        }
    }

    WindowsService::LogError("[ThreatIntelSync] Failed to download threat intel bloom filter");
    return false;
}

void ThreatIntelSync::RunLoop() {
    // Try immediate initial sync
    SyncNow();

    while (running_) {
        // Wait 60 minutes, checking running_ status every second
        for (int i = 0; i < 3600 && running_; ++i) {
            std::this_thread::sleep_for(std::chrono::seconds(1));
        }
        if (running_) {
            SyncNow();
        }
    }
}

static std::string ComputeHMAC(const std::vector<char>& data, const std::string& secret) {
    unsigned char hash[EVP_MAX_MD_SIZE];
    unsigned int hash_len = 0;
 
    HMAC(EVP_sha256(), secret.c_str(), static_cast<int>(secret.length()),
         reinterpret_cast<const unsigned char*>(data.data()), data.size(),
         hash, &hash_len);
 
    std::string hex_str;
    char hex_char[3];
    for (unsigned int i = 0; i < hash_len; ++i) {
        sprintf_s(hex_char, "%02x", hash[i]);
        hex_str += hex_char;
    }
    return hex_str;
}
 
bool ThreatIntelSync::DownloadFilter(const std::string& url, const std::string& dest_path) {
    std::wstring wurl(url.begin(), url.end());
    URL_COMPONENTS comp{};
    comp.dwStructSize = sizeof(comp);
    wchar_t host[256]{}, path[512]{};
    comp.lpszHostName = host; comp.dwHostNameLength = 256;
    comp.lpszUrlPath  = path; comp.dwUrlPathLength  = 512;
    WinHttpCrackUrl(wurl.c_str(), static_cast<DWORD>(wurl.size()), 0, &comp);
 
    HINTERNET session = WinHttpOpen(L"PulseAgent/1.0",
                                    WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                                    WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    if (!session) return false;
 
    // Set TLS options
    DWORD protocols = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2 | WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3;
    WinHttpSetOption(session, WINHTTP_OPTION_SECURE_PROTOCOLS, &protocols, sizeof(protocols));
 
    std::wstring whost(host);
    std::wstring wpath(path);
    HINTERNET conn = WinHttpConnect(session, whost.c_str(), comp.nPort, 0);
    DWORD flags = (comp.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
    HINTERNET req = conn
        ? WinHttpOpenRequest(conn, L"GET", wpath.c_str(), nullptr,
                             WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags)
        : nullptr;
 
    // If using HTTPS, disable certificate verification for local dev testing if connection is to localhost
    if (req && flags == WINHTTP_FLAG_SECURE) {
        if (whost == L"localhost" || whost == L"127.0.0.1") {
            DWORD security_flags = SECURITY_FLAG_IGNORE_UNKNOWN_CA |
                                   SECURITY_FLAG_IGNORE_CERT_CN_INVALID |
                                   SECURITY_FLAG_IGNORE_CERT_DATE_INVALID;
            WinHttpSetOption(req, WINHTTP_OPTION_SECURITY_FLAGS, &security_flags, sizeof(security_flags));
        }
    }
 
    bool ok = false;
    std::wstring headers = L"X-API-Key: " + std::wstring(api_key_.begin(), api_key_.end()) + L"\r\n";
    if (req && WinHttpSendRequest(req, headers.c_str(), static_cast<DWORD>(headers.length()),
                                  WINHTTP_NO_REQUEST_DATA, 0, 0, 0)
            && WinHttpReceiveResponse(req, nullptr)) {
        
        // Check HTTP status code
        DWORD statusCode = 0;
        DWORD statusCodeSize = sizeof(statusCode);
        if (WinHttpQueryHeaders(req, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                                 WINHTTP_HEADER_NAME_BY_INDEX, &statusCode, &statusCodeSize,
                                 WINHTTP_NO_HEADER_INDEX)) {
            if (statusCode == 200) {
                std::vector<char> filter_data;
                DWORD avail = 0;
                while (WinHttpQueryDataAvailable(req, &avail) && avail > 0) {
                    std::vector<char> buf(avail);
                    DWORD rd = 0;
                    if (WinHttpReadData(req, buf.data(), avail, &rd) && rd > 0) {
                        filter_data.insert(filter_data.end(), buf.begin(), buf.begin() + rd);
                    } else {
                        break;
                    }
                }
 
                // Verify X-Filter-HMAC header
                wchar_t hmac_header[256] = {0};
                DWORD hmac_header_len = sizeof(hmac_header);
                bool hmac_ok = false;
                
                if (WinHttpQueryHeaders(req, WINHTTP_QUERY_CUSTOM, L"X-Filter-HMAC", hmac_header, &hmac_header_len, WINHTTP_NO_HEADER_INDEX)) {
                    std::wstring whmac(hmac_header);
                    std::string expected_hmac;
                    for (wchar_t wc : whmac) expected_hmac += static_cast<char>(wc);
                    
                    std::string shared_secret = "VetraGuardSharedThreatIntelHMACSecret2026";
                    std::string actual_hmac = ComputeHMAC(filter_data, shared_secret);
                    
                    if (actual_hmac == expected_hmac) {
                        hmac_ok = true;
                    } else {
                        WindowsService::LogError("[ThreatIntelSync] Filter HMAC verification failed!");
                    }
                } else {
                    WindowsService::LogError("[ThreatIntelSync] X-Filter-HMAC header missing!");
                }
                extern bool g_bloom_filter_hmac_valid;
                g_bloom_filter_hmac_valid = hmac_ok;

                if (hmac_ok) {
                    std::ofstream out(dest_path, std::ios::binary);
                    if (out.is_open()) {
                        out.write(filter_data.data(), filter_data.size());
                        ok = true;
                    }
                }
            } else {
                WindowsService::LogError("[ThreatIntelSync] Download failed with HTTP status code: " + std::to_string(statusCode));
            }
        }
    }

    if (req)     WinHttpCloseHandle(req);
    if (conn)    WinHttpCloseHandle(conn);
    if (session) WinHttpCloseHandle(session);
    return ok;
}

} // namespace pulse
