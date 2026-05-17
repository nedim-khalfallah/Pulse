#include "update_checker.h"
#include "service.h"
#include <fstream>
#include <iostream>
#include <nlohmann/json.hpp>
#include <sstream>
#include <windows.h>
#include <winhttp.h>

#pragma comment(lib, "winhttp.lib")

// SHA-256 via Windows CNG (no OpenSSL dependency)
#include <bcrypt.h>
#pragma comment(lib, "bcrypt.lib")

namespace pulse {

using json = nlohmann::json;

static constexpr const char* BACKUP_PATH =
    "C:\\ProgramData\\MediteraSec\\Pulse\\agent_backup.exe";
static constexpr const char* MANIFEST_PATH =
    "C:\\ProgramData\\MediteraSec\\Pulse\\update_manifest.json";
static constexpr const char* UPDATER_PATH =
    "C:\\ProgramData\\MediteraSec\\Pulse\\PulseUpdater.exe";

UpdateChecker::UpdateChecker(const std::string& agent_id,
                             const std::string& current_version,
                             const std::string& backend_url)
    : agent_id_(agent_id),
      current_version_(current_version),
      backend_url_(backend_url) {}

// ── Public: polling flow ──────────────────────────────────────────────────────

bool UpdateChecker::CheckAndApply() {
    // Build URL: GET /api/agents/update-check?agent_id=...&current_version=...
    std::string url = backend_url_ + "/api/agents/update-check"
                    + "?agent_id=" + agent_id_
                    + "&current_version=" + current_version_;

    std::string response_body;

    // Simple WinHTTP GET
    URL_COMPONENTSA components{};
    components.dwStructSize = sizeof(components);
    char host[256]{}, path[512]{};
    components.lpszHostName    = host; components.dwHostNameLength = sizeof(host);
    components.lpszUrlPath     = path; components.dwUrlPathLength  = sizeof(path);
    InternetCrackUrlA(url.c_str(), static_cast<DWORD>(url.size()), 0, &components);

    HINTERNET session = WinHttpOpen(L"PulseAgent/1.0",
                                    WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                                    WINHTTP_NO_PROXY_NAME,
                                    WINHTTP_NO_PROXY_BYPASS, 0);
    if (!session) return false;

    std::wstring whost(host, host + strlen(host));
    std::wstring wpath(path, path + strlen(path));

    HINTERNET conn = WinHttpConnect(session, whost.c_str(), components.nPort, 0);
    if (!conn) { WinHttpCloseHandle(session); return false; }

    DWORD flags = (components.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
    HINTERNET req = WinHttpOpenRequest(conn, L"GET", wpath.c_str(),
                                       nullptr, WINHTTP_NO_REFERER,
                                       WINHTTP_DEFAULT_ACCEPT_TYPES, flags);
    if (!req) { WinHttpCloseHandle(conn); WinHttpCloseHandle(session); return false; }

    bool sent = WinHttpSendRequest(req, WINHTTP_NO_ADDITIONAL_HEADERS, 0,
                                   WINHTTP_NO_REQUEST_DATA, 0, 0, 0)
             && WinHttpReceiveResponse(req, nullptr);

    if (sent) {
        DWORD avail = 0;
        while (WinHttpQueryDataAvailable(req, &avail) && avail > 0) {
            std::string chunk(avail, '\0');
            DWORD read = 0;
            WinHttpReadData(req, chunk.data(), avail, &read);
            chunk.resize(read);
            response_body += chunk;
        }
    }

    WinHttpCloseHandle(req);
    WinHttpCloseHandle(conn);
    WinHttpCloseHandle(session);

    if (response_body.empty()) return false;

    try {
        json j = json::parse(response_body);
        if (!j.value("update_available", false)) return false;

        std::string version      = j.value("latest_version", "");
        std::string download_url = j.value("download_url",   "");
        std::string checksum     = j.value("checksum",       "");

        return ApplyCommandUpdate(version, download_url, checksum);
    } catch (...) {
        return false;
    }
}

// ── Public: command-driven flow ───────────────────────────────────────────────

bool UpdateChecker::ApplyCommandUpdate(const std::string& version,
                                       const std::string& download_url,
                                       const std::string& checksum) {
    std::string tmp_path = std::string("C:\\ProgramData\\MediteraSec\\Pulse\\")
                         + "PulseAgent_" + version + ".exe";

    WindowsService::LogInfo("UpdateChecker: downloading v" + version);

    if (!DownloadFile(download_url, tmp_path)) {
        WindowsService::LogError("UpdateChecker: download failed for " + download_url);
        return false;
    }

    // Strip "sha256:" prefix if present
    std::string expected = checksum;
    if (expected.rfind("sha256:", 0) == 0) expected = expected.substr(7);

    if (!VerifyChecksum(tmp_path, expected)) {
        WindowsService::LogError("UpdateChecker: checksum mismatch — aborting update");
        DeleteFileA(tmp_path.c_str());
        return false;
    }

    WriteUpdateManifest(tmp_path, version);
    return LaunchUpdater(tmp_path, version);
}

// ── Private helpers ───────────────────────────────────────────────────────────

bool UpdateChecker::DownloadFile(const std::string& url,
                                  const std::string& dest_path) {
    // Re-use same WinHTTP pattern as CheckAndApply but write to file
    URL_COMPONENTSA comp{};
    comp.dwStructSize = sizeof(comp);
    char host[256]{}, path[512]{};
    comp.lpszHostName = host; comp.dwHostNameLength = sizeof(host);
    comp.lpszUrlPath  = path; comp.dwUrlPathLength  = sizeof(path);
    InternetCrackUrlA(url.c_str(), static_cast<DWORD>(url.size()), 0, &comp);

    HINTERNET session = WinHttpOpen(L"PulseAgent/1.0",
                                    WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                                    WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    if (!session) return false;

    std::wstring whost(host, host + strlen(host));
    std::wstring wpath(path, path + strlen(path));
    HINTERNET conn = WinHttpConnect(session, whost.c_str(), comp.nPort, 0);
    DWORD flags = (comp.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
    HINTERNET req = conn
        ? WinHttpOpenRequest(conn, L"GET", wpath.c_str(), nullptr,
                             WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags)
        : nullptr;

    bool ok = false;
    if (req && WinHttpSendRequest(req, WINHTTP_NO_ADDITIONAL_HEADERS, 0,
                                  WINHTTP_NO_REQUEST_DATA, 0, 0, 0)
            && WinHttpReceiveResponse(req, nullptr)) {
        std::ofstream out(dest_path, std::ios::binary);
        DWORD avail = 0;
        while (WinHttpQueryDataAvailable(req, &avail) && avail > 0) {
            std::vector<char> buf(avail);
            DWORD rd = 0;
            WinHttpReadData(req, buf.data(), avail, &rd);
            out.write(buf.data(), rd);
        }
        ok = true;
    }

    if (req)     WinHttpCloseHandle(req);
    if (conn)    WinHttpCloseHandle(conn);
    if (session) WinHttpCloseHandle(session);
    return ok;
}

bool UpdateChecker::VerifyChecksum(const std::string& file_path,
                                    const std::string& expected_sha256) {
    // SHA-256 via Windows CNG
    BCRYPT_ALG_HANDLE alg = nullptr;
    if (BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA256_ALGORITHM, nullptr, 0) != 0)
        return false;

    DWORD hash_obj_size = 0, result = 0;
    BCryptGetProperty(alg, BCRYPT_OBJECT_LENGTH,
                      reinterpret_cast<PUCHAR>(&hash_obj_size), sizeof(DWORD), &result, 0);

    std::vector<BYTE> hash_obj(hash_obj_size);
    BCRYPT_HASH_HANDLE hash_h = nullptr;
    BCryptCreateHash(alg, &hash_h, hash_obj.data(), hash_obj_size, nullptr, 0, 0);

    std::ifstream f(file_path, std::ios::binary);
    char buf[65536];
    while (f.read(buf, sizeof(buf)) || f.gcount() > 0)
        BCryptHashData(hash_h, reinterpret_cast<PUCHAR>(buf),
                       static_cast<ULONG>(f.gcount()), 0);

    BYTE digest[32]{};
    BCryptFinishHash(hash_h, digest, sizeof(digest), 0);
    BCryptDestroyHash(hash_h);
    BCryptCloseAlgorithmProvider(alg, 0);

    // Hex-encode
    char hex[65]{};
    for (int i = 0; i < 32; ++i)
        sprintf_s(hex + i * 2, 3, "%02x", digest[i]);

    bool match = (_stricmp(hex, expected_sha256.c_str()) == 0);
    if (!match)
        WindowsService::LogError(std::string("Checksum mismatch. Got: ") + hex
                                 + " Expected: " + expected_sha256);
    return match;
}

void UpdateChecker::WriteUpdateManifest(const std::string& new_binary_path,
                                         const std::string& version) {
    json manifest;
    manifest["new_binary"] = new_binary_path;
    manifest["version"]    = version;
    manifest["backup_path"]= BACKUP_PATH;
    manifest["service_name"] = "PulseAgent";

    std::ofstream f(MANIFEST_PATH);
    f << manifest.dump(2);
}

bool UpdateChecker::LaunchUpdater(const std::string& /*new_binary_path*/,
                                   const std::string& version) {
    // PulseUpdater.exe reads update_manifest.json and does the swap
    if (GetFileAttributesA(UPDATER_PATH) == INVALID_FILE_ATTRIBUTES) {
        WindowsService::LogError("PulseUpdater.exe not found at " + std::string(UPDATER_PATH));
        return false;
    }

    STARTUPINFOA si{}; si.cb = sizeof(si);
    PROCESS_INFORMATION pi{};
    std::string cmd = std::string(UPDATER_PATH) + " --manifest \"" + MANIFEST_PATH + "\"";

    bool ok = CreateProcessA(nullptr, const_cast<char*>(cmd.c_str()),
                             nullptr, nullptr, FALSE,
                             CREATE_NEW_PROCESS_GROUP | DETACHED_PROCESS,
                             nullptr, nullptr, &si, &pi) != 0;
    if (ok) {
        CloseHandle(pi.hProcess);
        CloseHandle(pi.hThread);
        WindowsService::LogInfo("UpdateChecker: updater launched for v" + version);
    } else {
        WindowsService::LogError("UpdateChecker: failed to launch updater: "
                                 + std::to_string(GetLastError()));
    }
    return ok;
}

} // namespace pulse
