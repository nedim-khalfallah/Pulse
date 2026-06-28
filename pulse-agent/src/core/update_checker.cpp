#include "update_checker.h"
#include "service.h"
#include <fstream>
#include <iostream>
#include <nlohmann/json.hpp>
#include <sstream>
#include <windows.h>
#include <winhttp.h>
#include <thread>
#include <chrono>

#pragma comment(lib, "winhttp.lib")
#include <openssl/evp.h>
#include <vector>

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
      backend_url_(backend_url)
{
    // Warn early if PulseUpdater.exe is missing — OTA will silently fail without it
    if (GetFileAttributesA(UPDATER_PATH) == INVALID_FILE_ATTRIBUTES) {
        WindowsService::LogWarning(
            std::string("[UpdateChecker] WARNING: PulseUpdater.exe not found at ") +
            UPDATER_PATH +
            ". OTA self-update will be disabled until the file is present. "
            "Re-download the setup package or copy PulseUpdater.exe manually.");
    }
}

// ── Public: polling flow ──────────────────────────────────────────────────────

bool UpdateChecker::CheckAndApply() {
    // Build URL: GET /api/agents/update-check?agent_id=...&current_version=...
    std::string url = backend_url_ + "/api/v1/agents/update-check"
                    + "?agent_id=" + agent_id_
                    + "&current_version=" + current_version_;

    std::string response_body;

    // Simple WinHTTP GET
    std::wstring wurl(url.begin(), url.end());
    URL_COMPONENTS components{};
    components.dwStructSize = sizeof(components);
    wchar_t host[256]{}, path[512]{};
    components.lpszHostName    = host; components.dwHostNameLength = 256;
    components.lpszUrlPath     = path; components.dwUrlPathLength  = 512;
    WinHttpCrackUrl(wurl.c_str(), static_cast<DWORD>(wurl.size()), 0, &components);

    HINTERNET session = WinHttpOpen(L"PulseAgent/1.0",
                                    WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                                    WINHTTP_NO_PROXY_NAME,
                                    WINHTTP_NO_PROXY_BYPASS, 0);
    if (!session) return false;

    std::wstring whost(host);
    std::wstring wpath(path);

    HINTERNET conn = WinHttpConnect(session, whost.c_str(), components.nPort, 0);
    if (!conn) { WinHttpCloseHandle(session); return false; }

    DWORD flags = (components.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
    HINTERNET req = WinHttpOpenRequest(conn, L"GET", wpath.c_str(),
                                       nullptr, WINHTTP_NO_REFERER,
                                       WINHTTP_DEFAULT_ACCEPT_TYPES, flags);
    if (!req) { WinHttpCloseHandle(conn); WinHttpCloseHandle(session); return false; }
    if (req) {
        DWORD dwEnableSSLRevocation = WINHTTP_ENABLE_SSL_REVOCATION;
        WinHttpSetOption(req, WINHTTP_OPTION_ENABLE_FEATURE, &dwEnableSSLRevocation, sizeof(dwEnableSSLRevocation));
    }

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

        std::string version   = j.value("latest_version", "");
        std::string signature = j.value("signature",      "");

        if (j.contains("binaries") && j["binaries"].is_array()) {
            return ApplyMultiBinaryUpdate(version, j["binaries"], signature);
        } else {
            std::string download_url = j.value("download_url",   "");
            std::string checksum     = j.value("checksum",       "");
            return ApplyCommandUpdate(version, download_url, checksum, signature);
        }
    } catch (...) {
        return false;
    }
}

// ── Public: command-driven flow ───────────────────────────────────────────────

static bool VerifyEd25519Signature(const std::string& version,
                                   const std::string& download_url,
                                   const std::string& checksum,
                                   const std::string& signature_hex) {
    if (signature_hex.length() != 128) {
        WindowsService::LogError("[UpdateChecker] Ed25519 signature hex must be 128 characters.");
        return false;
    }

    // Decode hex signature
    std::vector<unsigned char> sig(64);
    for (size_t i = 0; i < 64; ++i) {
        std::string byteString = signature_hex.substr(i * 2, 2);
        sig[i] = static_cast<unsigned char>(strtol(byteString.c_str(), nullptr, 16));
    }

    // Hardcoded public key (32 bytes)
    static const unsigned char pubkey_bytes[32] = {
        0x38, 0x03, 0x3f, 0xc4, 0xd2, 0xc9, 0x8a, 0x77,
        0xbe, 0x7d, 0xdc, 0x83, 0x88, 0x0b, 0xe7, 0x84,
        0xa3, 0xd9, 0xc1, 0xbc, 0x33, 0xef, 0xeb, 0xff,
        0x9c, 0xe1, 0x5b, 0x91, 0xf5, 0x0b, 0x14, 0x56
    };

    // Load raw public key
    EVP_PKEY* pkey = EVP_PKEY_new_raw_public_key(EVP_PKEY_ED25519, nullptr, pubkey_bytes, 32);
    if (!pkey) {
        WindowsService::LogError("[UpdateChecker] Failed to create EVP_PKEY from raw public key.");
        return false;
    }

    // Construct message to verify
    std::string msg = version + "|" + download_url + "|" + checksum;

    EVP_MD_CTX* md_ctx = EVP_MD_CTX_new();
    if (!md_ctx) {
        EVP_PKEY_free(pkey);
        WindowsService::LogError("[UpdateChecker] Failed to create EVP_MD_CTX.");
        return false;
    }

    bool verified = false;
    if (EVP_DigestVerifyInit(md_ctx, nullptr, nullptr, nullptr, pkey) > 0) {
        if (EVP_DigestVerify(md_ctx, sig.data(), sig.size(),
                              reinterpret_cast<const unsigned char*>(msg.data()), msg.size()) == 1) {
            verified = true;
        }
    }

    EVP_MD_CTX_free(md_ctx);
    EVP_PKEY_free(pkey);
    return verified;
}

bool UpdateChecker::ApplyCommandUpdate(const std::string& version,
                                       const std::string& download_url,
                                       const std::string& checksum,
                                       const std::string& signature) {
    bool sig_ok = VerifyEd25519Signature(version, download_url, checksum, signature);
    extern bool g_ota_manifest_signature_valid;
    g_ota_manifest_signature_valid = sig_ok;
    if (!sig_ok) {
        WindowsService::LogError("[UpdateChecker] Manifest signature invalid");
        return false;
    }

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
    static const int MAX_ATTEMPTS       = 3;
    static const int BACKOFF_SECONDS[3] = {5, 15, 45};

    std::wstring wurl(url.begin(), url.end());
    URL_COMPONENTS comp{};
    comp.dwStructSize = sizeof(comp);
    wchar_t host[256]{}, path[512]{};
    comp.lpszHostName = host; comp.dwHostNameLength = 256;
    comp.lpszUrlPath  = path; comp.dwUrlPathLength  = 512;
    WinHttpCrackUrl(wurl.c_str(), static_cast<DWORD>(wurl.size()), 0, &comp);

    for (int attempt = 1; attempt <= MAX_ATTEMPTS; ++attempt) {
        HINTERNET session = WinHttpOpen(L"PulseAgent/1.0",
                                        WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                                        WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
        if (!session) {
            WindowsService::LogError("UpdateChecker: WinHttpOpen failed (attempt " + std::to_string(attempt) + ")");
            break; // no point retrying if the stack itself is broken
        }

        std::wstring whost(host);
        std::wstring wpath(path);
        HINTERNET conn = WinHttpConnect(session, whost.c_str(), comp.nPort, 0);
        DWORD flags = (comp.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
        HINTERNET req = conn
            ? WinHttpOpenRequest(conn, L"GET", wpath.c_str(), nullptr,
                                 WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags)
            : nullptr;
        if (req) {
            DWORD dwEnableSSLRevocation = WINHTTP_ENABLE_SSL_REVOCATION;
            WinHttpSetOption(req, WINHTTP_OPTION_ENABLE_FEATURE, &dwEnableSSLRevocation, sizeof(dwEnableSSLRevocation));
        }

        bool sent = req &&
                    WinHttpSendRequest(req, WINHTTP_NO_ADDITIONAL_HEADERS, 0,
                                       WINHTTP_NO_REQUEST_DATA, 0, 0, 0) &&
                    WinHttpReceiveResponse(req, nullptr);

        if (sent) {
            // Check HTTP status code — 401/403 means URL expired; stop retrying
            DWORD statusCode = 0;
            DWORD statusSize = sizeof(DWORD);
            WinHttpQueryHeaders(req,
                                WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                                WINHTTP_HEADER_NAME_BY_INDEX,
                                &statusCode, &statusSize, WINHTTP_NO_HEADER_INDEX);

            if (statusCode == 401 || statusCode == 403) {
                WindowsService::LogError("UpdateChecker: Download URL expired or unauthorized (HTTP " +
                                         std::to_string(statusCode) + "). Aborting — will retry at next check cycle.");
                if (req)     WinHttpCloseHandle(req);
                if (conn)    WinHttpCloseHandle(conn);
                if (session) WinHttpCloseHandle(session);
                return false;
            }

            if (statusCode == 200 || statusCode == 0 /* old WinHTTP path */) {
                std::ofstream out(dest_path, std::ios::binary);
                DWORD avail = 0;
                while (WinHttpQueryDataAvailable(req, &avail) && avail > 0) {
                    std::vector<char> buf(avail);
                    DWORD rd = 0;
                    WinHttpReadData(req, buf.data(), avail, &rd);
                    out.write(buf.data(), rd);
                }
                if (req)     WinHttpCloseHandle(req);
                if (conn)    WinHttpCloseHandle(conn);
                if (session) WinHttpCloseHandle(session);
                WindowsService::LogInfo("UpdateChecker: Download succeeded on attempt " + std::to_string(attempt));
                return true;
            }

            WindowsService::LogError("UpdateChecker: Unexpected HTTP status " + std::to_string(statusCode) +
                                      " on attempt " + std::to_string(attempt));
        } else {
            WindowsService::LogError("UpdateChecker: Network error on attempt " + std::to_string(attempt));
        }

        if (req)     WinHttpCloseHandle(req);
        if (conn)    WinHttpCloseHandle(conn);
        if (session) WinHttpCloseHandle(session);

        if (attempt < MAX_ATTEMPTS) {
            WindowsService::LogInfo("UpdateChecker: Retrying in " +
                                     std::to_string(BACKOFF_SECONDS[attempt - 1]) + " s...");
            std::this_thread::sleep_for(std::chrono::seconds(BACKOFF_SECONDS[attempt - 1]));
        }
    }

    WindowsService::LogError("UpdateChecker: Download failed after " +
                              std::to_string(MAX_ATTEMPTS) + " attempt(s). Giving up.");
    return false;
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

bool UpdateChecker::ApplyMultiBinaryUpdate(const std::string& version,
                                           const json& binaries,
                                           const std::string& signature) {
    // 1. Construct message for signature verification
    std::string msg = version;
    for (const auto& bin : binaries) {
        std::string name = bin.value("name", "");
        std::string url = bin.value("url", "");
        std::string checksum = bin.value("checksum", "");
        msg += "|" + name + "|" + url + "|" + checksum;
    }

    // 2. Verify signature
    if (signature.length() != 128) {
        WindowsService::LogError("[UpdateChecker] Ed25519 signature hex must be 128 characters.");
        return false;
    }
    std::vector<unsigned char> sig(64);
    for (size_t i = 0; i < 64; ++i) {
        std::string byteString = signature.substr(i * 2, 2);
        sig[i] = static_cast<unsigned char>(strtol(byteString.c_str(), nullptr, 16));
    }
    static const unsigned char pubkey_bytes[32] = {
        0x38, 0x03, 0x3f, 0xc4, 0xd2, 0xc9, 0x8a, 0x77,
        0xbe, 0x7d, 0xdc, 0x83, 0x88, 0x0b, 0xe7, 0x84,
        0xa3, 0xd9, 0xc1, 0xbc, 0x33, 0xef, 0xeb, 0xff,
        0x9c, 0xe1, 0x5b, 0x91, 0xf5, 0x0b, 0x14, 0x56
    };
    EVP_PKEY* pkey = EVP_PKEY_new_raw_public_key(EVP_PKEY_ED25519, nullptr, pubkey_bytes, 32);
    if (!pkey) {
        WindowsService::LogError("[UpdateChecker] Failed to load Ed25519 raw public key.");
        return false;
    }
    EVP_MD_CTX* md_ctx = EVP_MD_CTX_new();
    if (!md_ctx) {
        EVP_PKEY_free(pkey);
        WindowsService::LogError("[UpdateChecker] Failed to create EVP_MD_CTX.");
        return false;
    }
    bool verified = false;
    if (EVP_DigestVerifyInit(md_ctx, nullptr, nullptr, nullptr, pkey) > 0) {
        if (EVP_DigestVerify(md_ctx, sig.data(), sig.size(),
                              reinterpret_cast<const unsigned char*>(msg.data()), msg.size()) == 1) {
            verified = true;
        }
    }
    EVP_MD_CTX_free(md_ctx);
    EVP_PKEY_free(pkey);

    extern bool g_ota_manifest_signature_valid;
    g_ota_manifest_signature_valid = verified;
    if (!verified) {
        WindowsService::LogError("[UpdateChecker] Multi-binary update manifest signature invalid");
        return false;
    }

    // 3. Download and verify each binary
    json manifest_binaries = json::array();
    for (const auto& bin : binaries) {
        std::string name = bin.value("name", "");
        std::string url = bin.value("url", "");
        std::string checksum = bin.value("checksum", "");

        std::string tmp_path = std::string("C:\\ProgramData\\MediteraSec\\Pulse\\")
                             + name + "_" + version + ".tmp";

        WindowsService::LogInfo("UpdateChecker: downloading binary " + name + " v" + version);
        if (!DownloadFile(url, tmp_path)) {
            WindowsService::LogError("UpdateChecker: download failed for " + url);
            // Clean up already downloaded temp files
            for (const auto& mb : manifest_binaries) {
                DeleteFileA(mb["local_temp_path"].get<std::string>().c_str());
            }
            return false;
        }

        std::string expected = checksum;
        if (expected.rfind("sha256:", 0) == 0) expected = expected.substr(7);

        if (!VerifyChecksum(tmp_path, expected)) {
            WindowsService::LogError("UpdateChecker: checksum mismatch for " + name);
            DeleteFileA(tmp_path.c_str());
            for (const auto& mb : manifest_binaries) {
                DeleteFileA(mb["local_temp_path"].get<std::string>().c_str());
            }
            return false;
        }

        json mb;
        mb["name"] = name;
        mb["local_temp_path"] = tmp_path;
        mb["checksum"] = expected;
        manifest_binaries.push_back(mb);
    }

    // 4. Write manifest
    json manifest;
    manifest["version"] = version;
    manifest["binaries"] = manifest_binaries;
    manifest["backup_path"] = BACKUP_PATH;
    manifest["service_name"] = "PulseAgent";

    std::ofstream f(MANIFEST_PATH);
    if (!f.is_open()) {
        WindowsService::LogError("UpdateChecker: failed to open manifest path for writing");
        for (const auto& mb : manifest_binaries) {
            DeleteFileA(mb["local_temp_path"].get<std::string>().c_str());
        }
        return false;
    }
    f << manifest.dump(2);
    f.close();

    // 5. Launch updater
    return LaunchUpdater("", version);
}

} // namespace pulse
