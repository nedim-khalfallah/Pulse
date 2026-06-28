#include "deception_manager.h"
#include "service.h"
#include "telemetry.h"
#include "audit_log.h"
#include <fstream>
#include <iostream>
#include <sstream>
#include <algorithm>
#include <nlohmann/json.hpp>
#include <winhttp.h>
#include <restartmanager.h>
#include <vector>
#include <sddl.h>
#include <aclapi.h>

#pragma comment(lib, "winhttp.lib")
#pragma comment(lib, "rstrtmgr.lib")
#pragma comment(lib, "advapi32.lib")

namespace pulse {

static bool ProtectFileWithDacl(const std::string& path) {
    const char* dacl_str = "D:P(A;;FA;;;SY)(A;;FA;;;BA)";
    PSECURITY_DESCRIPTOR psd = nullptr;
    ULONG sd_size = 0;
    if (!ConvertStringSecurityDescriptorToSecurityDescriptorA(dacl_str, SDDL_REVISION_1, &psd, &sd_size)) {
        return false;
    }

    PACL pdacl = nullptr;
    BOOL dacl_present = FALSE;
    BOOL dacl_defaulted = FALSE;
    if (!GetSecurityDescriptorDacl(psd, &dacl_present, &pdacl, &dacl_defaulted)) {
        LocalFree(psd);
        return false;
    }

    DWORD result = SetNamedSecurityInfoA(
        const_cast<char*>(path.c_str()),
        SE_FILE_OBJECT,
        DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
        nullptr, nullptr, pdacl, nullptr
    );

    LocalFree(psd);
    return (result == ERROR_SUCCESS);
}

static bool SendPostRequest(const std::string& url, const std::string& api_key, const std::string& json_payload) {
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

    DWORD protocols = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2 | WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3;
    WinHttpSetOption(session, WINHTTP_OPTION_SECURE_PROTOCOLS, &protocols, sizeof(protocols));

    std::wstring whost(host);
    std::wstring wpath(path);
    HINTERNET conn = WinHttpConnect(session, whost.c_str(), comp.nPort, 0);
    DWORD flags = (comp.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
    HINTERNET req = conn
        ? WinHttpOpenRequest(conn, L"POST", wpath.c_str(), nullptr,
                             WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags)
        : nullptr;

    if (req && flags == WINHTTP_FLAG_SECURE) {
        if (whost == L"localhost" || whost == L"127.0.0.1") {
            DWORD security_flags = SECURITY_FLAG_IGNORE_UNKNOWN_CA |
                                   SECURITY_FLAG_IGNORE_CERT_CN_INVALID |
                                   SECURITY_FLAG_IGNORE_CERT_DATE_INVALID;
            WinHttpSetOption(req, WINHTTP_OPTION_SECURITY_FLAGS, &security_flags, sizeof(security_flags));
        }
    }

    bool ok = false;
    std::wstring headers = L"X-API-Key: " + std::wstring(api_key.begin(), api_key.end()) + L"\r\n" +
                           L"Content-Type: application/json\r\n";
    
    if (req && WinHttpSendRequest(req, headers.c_str(), static_cast<DWORD>(headers.length()),
                                  (LPVOID)json_payload.c_str(), static_cast<DWORD>(json_payload.length()),
                                  static_cast<DWORD>(json_payload.length()), 0)
            && WinHttpReceiveResponse(req, nullptr)) {
        
        DWORD statusCode = 0;
        DWORD statusCodeSize = sizeof(statusCode);
        if (WinHttpQueryHeaders(req, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                                 WINHTTP_HEADER_NAME_BY_INDEX, &statusCode, &statusCodeSize,
                                 WINHTTP_NO_HEADER_INDEX)) {
            if (statusCode == 200 || statusCode == 201) {
                ok = true;
            } else {
                std::cerr << "[DeceptionManager] Post failed with HTTP status code: " << statusCode << std::endl;
            }
        }
    }

    if (req)     WinHttpCloseHandle(req);
    if (conn)    WinHttpCloseHandle(conn);
    if (session) WinHttpCloseHandle(session);
    return ok;
}

DeceptionManager::DeceptionManager(const std::string& base_url, const std::string& agent_id, const std::string& api_key)
    : base_url_(base_url), agent_id_(agent_id), api_key_(api_key) {}

DeceptionManager::~DeceptionManager() {
    Stop();
}

bool IsInteractiveUserProfile(const std::string& profile_path) {
    // 1. Skip profiles matching known service account prefixes or locations
    std::string path_lower = profile_path;
    for (auto& c : path_lower) c = static_cast<char>(std::tolower(c));

    // Skip if path contains typical service profiles folders
    if (path_lower.find("serviceprofiles") != std::string::npos ||
        path_lower.find("system32\\config\\systemprofile") != std::string::npos ||
        path_lower.find("networkservice") != std::string::npos ||
        path_lower.find("localservice") != std::string::npos ||
        path_lower.find("iisapppool") != std::string::npos ||
        path_lower.find("mssql$") != std::string::npos) {
        return false;
    }

    // Extract the folder name to check for typical service user prefixes
    size_t last_slash = profile_path.find_last_of("\\/");
    if (last_slash != std::string::npos) {
        std::string name = path_lower.substr(last_slash + 1);
        if (name == "networkservice" || name == "localservice" || name == "systemprofile" ||
            name.rfind("iis", 0) == 0 || name.rfind("mssql", 0) == 0 || name.rfind("sql", 0) == 0) {
            return false;
        }
    }

    // 2. Query registry ProfileList to verify ProfileFlags
    HKEY hKeyParent = nullptr;
    if (RegOpenKeyExA(HKEY_LOCAL_MACHINE, "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\ProfileList", 0, KEY_READ, &hKeyParent) != ERROR_SUCCESS) {
        return true; // Fallback to allowing if we cannot open the registry
    }

    bool matched = false;
    bool is_interactive = false;

    char subkey_name[256];
    DWORD subkey_len = sizeof(subkey_name);
    DWORD index = 0;

    while (RegEnumKeyExA(hKeyParent, index++, subkey_name, &subkey_len, nullptr, nullptr, nullptr, nullptr) == ERROR_SUCCESS) {
        subkey_len = sizeof(subkey_name);
        HKEY hKeySub = nullptr;
        if (RegOpenKeyExA(hKeyParent, subkey_name, 0, KEY_READ, &hKeySub) == ERROR_SUCCESS) {
            char image_path[MAX_PATH]{};
            DWORD image_path_len = sizeof(image_path);
            DWORD type = 0;
            if (RegQueryValueExA(hKeySub, "ProfileImagePath", nullptr, &type, reinterpret_cast<LPBYTE>(image_path), &image_path_len) == ERROR_SUCCESS) {
                // Expand environment variables
                char expanded_path[MAX_PATH]{};
                ExpandEnvironmentStringsA(image_path, expanded_path, MAX_PATH);

                std::string expanded_str = expanded_path;
                for (auto& c : expanded_str) c = static_cast<char>(std::tolower(c));

                // Compare with target profile path
                if (expanded_str == path_lower) {
                    matched = true;
                    DWORD flags = 0;
                    DWORD flags_len = sizeof(flags);
                    if (RegQueryValueExA(hKeySub, "ProfileFlags", nullptr, nullptr, reinterpret_cast<LPBYTE>(&flags), &flags_len) == ERROR_SUCCESS) {
                        is_interactive = (flags == 0);
                    } else {
                        is_interactive = true;
                    }
                    RegCloseKey(hKeySub);
                    break;
                }
            }
            RegCloseKey(hKeySub);
        }
    }

    RegCloseKey(hKeyParent);
    return matched ? is_interactive : false;
}

bool DeceptionManager::Deploy() {
    // 1. Canaries
    std::string public_docs = "C:\\Users\\Public\\Documents";
    canary_paths_ = {
        public_docs + "\\salary_2026.xlsx",
        public_docs + "\\000_financial_records.pdf",
        public_docs + "\\payroll_backup.docx"
    };

    for (const auto& path : canary_paths_) {
        if (GetFileAttributesA(path.c_str()) != INVALID_FILE_ATTRIBUTES) {
            WindowsService::LogInfo("[DeceptionManager] Canary file already exists: " + path);
            continue;
        }
        std::ofstream f(path);
        if (f.is_open()) {
            if (path.find("salary_2026.xlsx") != std::string::npos) {
                f << "VetraGuard Canary File - Internal Salary Audit 2026. DO NOT MODIFY.\n";
            } else if (path.find("000_financial_records.pdf") != std::string::npos) {
                f << "%PDF-1.5\n%VetraGuard Canary File - Financial Records\n";
            } else {
                f << "VetraGuard Canary File - Payroll backup 2026.\n";
            }
            f.close();
            SetFileAttributesA(path.c_str(), FILE_ATTRIBUTE_HIDDEN);
            WindowsService::LogInfo("[DeceptionManager] Deployed canary file: " + path);
        } else {
            WindowsService::LogError("[DeceptionManager] Failed to create canary file: " + path);
        }
    }

    // 2. Honey Tokens
    std::vector<std::string> target_dirs;
    
    // Find all user directories in C:\Users to place decoys in real user profiles
    WIN32_FIND_DATAA find_data;
    HANDLE hFind = FindFirstFileA("C:\\Users\\*", &find_data);
    if (hFind != INVALID_HANDLE_VALUE) {
        do {
            if (find_data.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) {
                std::string name = find_data.cFileName;
                if (name != "." && name != ".." && name != "Public" && name != "Default" && name != "Default User" && name != "All Users") {
                    std::string profile_path = "C:\\Users\\" + name;
                    if (IsInteractiveUserProfile(profile_path)) {
                        target_dirs.push_back(profile_path);
                    }
                }
            }
        } while (FindNextFileA(hFind, &find_data));
        FindClose(hFind);
    }
    
    // Fallback to USERPROFILE if no user dirs found
    if (target_dirs.empty()) {
        char user_profile[MAX_PATH]{};
        DWORD len = GetEnvironmentVariableA("USERPROFILE", user_profile, sizeof(user_profile));
        if (len > 0 && len < sizeof(user_profile)) {
            std::string profile_path(user_profile);
            if (IsInteractiveUserProfile(profile_path)) {
                target_dirs.push_back(profile_path);
            }
        }
    }

    // Clean up old decoys in systemprofile (if we are SYSTEM) to avoid background scan spam
    DeleteFileA("C:\\WINDOWS\\system32\\config\\systemprofile\\.aws\\credentials");
    DeleteFileA("C:\\WINDOWS\\system32\\config\\systemprofile\\.ssh\\id_rsa");

    honey_token_paths_.clear();

    for (const auto& profile_str : target_dirs) {
        std::string aws_dir = profile_str + "\\.aws";
        std::string ssh_dir = profile_str + "\\.ssh";

        CreateDirectoryA(aws_dir.c_str(), nullptr);
        CreateDirectoryA(ssh_dir.c_str(), nullptr);

        std::string aws_creds = aws_dir + "\\credentials";
        std::string ssh_key = ssh_dir + "\\id_rsa";

        if (GetFileAttributesA(aws_creds.c_str()) == INVALID_FILE_ATTRIBUTES) {
            std::ofstream f_aws(aws_creds);
            if (f_aws.is_open()) {
                f_aws << "[default]\n";
                f_aws << "aws_access_key_id = AKIAIOSFODNN7EXAMPLE\n";
                f_aws << "aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY\n";
                f_aws.close();
                honey_token_paths_.push_back(aws_creds);
                WindowsService::LogInfo("[DeceptionManager] Deployed decoy AWS credentials at " + aws_creds);
            }
        } else {
            honey_token_paths_.push_back(aws_creds);
            WindowsService::LogInfo("[DeceptionManager] Decoy AWS credentials already exist at " + aws_creds);
        }

        if (GetFileAttributesA(ssh_key.c_str()) == INVALID_FILE_ATTRIBUTES) {
            std::ofstream f_ssh(ssh_key);
            if (f_ssh.is_open()) {
                f_ssh << "-----BEGIN OPENSSH PRIVATE KEY-----\n";
                f_ssh << "b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtcn\n";
                f_ssh << "NhAAAAAwEAAQAAAYEA0G56K3W1/2Byp3t6L4Fm/y6/nDeaP9s4xWf8pC0uM1b9y2Y9Zt8d\n";
                f_ssh << "-----END OPENSSH PRIVATE KEY-----\n";
                f_ssh.close();
                honey_token_paths_.push_back(ssh_key);
                WindowsService::LogInfo("[DeceptionManager] Deployed decoy SSH key at " + ssh_key);
            }
        } else {
            honey_token_paths_.push_back(ssh_key);
            WindowsService::LogInfo("[DeceptionManager] Decoy SSH key already exists at " + ssh_key);
        }
    }

    // Write all deployed decoy paths to manifest file
    try {
        nlohmann::json manifest;
        manifest["canary_files"] = canary_paths_;
        manifest["honey_tokens"] = honey_token_paths_;
        std::string manifest_path = "C:\\ProgramData\\MediteraSec\\Pulse\\deception_manifest.json";
        std::ofstream manifest_file(manifest_path);
        if (manifest_file.is_open()) {
            manifest_file << manifest.dump(4);
            manifest_file.close();
            if (ProtectFileWithDacl(manifest_path)) {
                WindowsService::LogInfo("[DeceptionManager] Deception manifest written and secured with DACL successfully.");
            } else {
                WindowsService::LogWarning("[DeceptionManager] Deception manifest written but failed to apply DACL. Error: " + std::to_string(GetLastError()));
            }
        }
    } catch (const std::exception& e) {
        WindowsService::LogError("[DeceptionManager] Failed to write deception manifest: " + std::string(e.what()));
    }

    return true;
}

void DeceptionManager::Start() {
    if (running_) return;
    running_ = true;

    // We watch folders:
    // 1. C:\Users\Public\Documents (for canary files)
    // 2. C:\Users\<user>\.aws and C:\Users\<user>\.ssh (for decoy credentials & keys)

    // Canary Directory
    std::string public_docs = "C:\\Users\\Public\\Documents";
    watch_threads_.push_back(std::make_unique<std::thread>(&DeceptionManager::WatchDirectory, this, public_docs,
        std::vector<std::string>{"salary_2026.xlsx", "000_financial_records.pdf", "payroll_backup.docx"}, false));

    // Find all user directories in C:\Users to watch in real user profiles
    std::vector<std::string> target_dirs;
    WIN32_FIND_DATAA find_data;
    HANDLE hFind = FindFirstFileA("C:\\Users\\*", &find_data);
    if (hFind != INVALID_HANDLE_VALUE) {
        do {
            if (find_data.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) {
                std::string name = find_data.cFileName;
                if (name != "." && name != ".." && name != "Public" && name != "Default" && name != "Default User" && name != "All Users") {
                    target_dirs.push_back("C:\\Users\\" + name);
                }
            }
        } while (FindNextFileA(hFind, &find_data));
        FindClose(hFind);
    }
    
    if (target_dirs.empty()) {
        char user_profile[MAX_PATH]{};
        DWORD len = GetEnvironmentVariableA("USERPROFILE", user_profile, sizeof(user_profile));
        if (len > 0 && len < sizeof(user_profile)) {
            target_dirs.push_back(std::string(user_profile));
        }
    }
    
    for (const auto& profile_str : target_dirs) {
        std::string aws_dir = profile_str + "\\.aws";
        std::string ssh_dir = profile_str + "\\.ssh";
        
        if (GetFileAttributesA(aws_dir.c_str()) != INVALID_FILE_ATTRIBUTES) {
            watch_threads_.push_back(std::make_unique<std::thread>(&DeceptionManager::WatchDirectory, this, aws_dir,
                std::vector<std::string>{"credentials"}, true));
            WindowsService::LogInfo("[DeceptionManager] Monitoring directory: " + aws_dir);
        }
        if (GetFileAttributesA(ssh_dir.c_str()) != INVALID_FILE_ATTRIBUTES) {
            watch_threads_.push_back(std::make_unique<std::thread>(&DeceptionManager::WatchDirectory, this, ssh_dir,
                std::vector<std::string>{"id_rsa"}, true));
            WindowsService::LogInfo("[DeceptionManager] Monitoring directory: " + ssh_dir);
        }
    }
}

void DeceptionManager::Stop() {
    if (!running_) return;
    running_ = false;

    // Close all directory handles to interrupt blocking ReadDirectoryChangesW calls
    {
        std::lock_guard<std::mutex> lock(handles_mutex_);
        for (HANDLE h : dir_handles_) {
            if (h != INVALID_HANDLE_VALUE) {
                CloseHandle(h);
            }
        }
        dir_handles_.clear();
    }

    for (auto& t : watch_threads_) {
        if (t && t->joinable()) {
            t->join();
        }
    }
    watch_threads_.clear();
}

void DeceptionManager::WatchDirectory(const std::string& dir_path, const std::vector<std::string>& files_to_monitor, bool is_honey_token) {
    HANDLE hDir = CreateFileA(
        dir_path.c_str(),
        FILE_LIST_DIRECTORY,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
        nullptr,
        OPEN_EXISTING,
        FILE_FLAG_BACKUP_SEMANTICS,
        nullptr
    );

    if (hDir == INVALID_HANDLE_VALUE) {
        WindowsService::LogError("[DeceptionManager] Failed to watch directory: " + dir_path + ". Error: " + std::to_string(GetLastError()));
        return;
    }

    {
        std::lock_guard<std::mutex> lock(handles_mutex_);
        dir_handles_.push_back(hDir);
    }

    alignas(DWORD) BYTE buffer[4096];
    DWORD bytes_returned = 0;

    WindowsService::LogInfo("[DeceptionManager] Monitoring directory: " + dir_path);

    DWORD notifyFilter = FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_LAST_WRITE | FILE_NOTIFY_CHANGE_SIZE;
    if (is_honey_token) {
        notifyFilter |= FILE_NOTIFY_CHANGE_LAST_ACCESS;
    }

    while (running_) {
        BOOL success = ReadDirectoryChangesW(
            hDir,
            buffer,
            sizeof(buffer),
            FALSE,
            notifyFilter,
            &bytes_returned,
            nullptr,
            nullptr
        );

        if (!success) {
            // Usually aborted because directory handle was closed on Stop()
            break;
        }

        if (bytes_returned < sizeof(FILE_NOTIFY_INFORMATION)) {
            continue;
        }

        DWORD curOffset = 0;
        while (curOffset + sizeof(FILE_NOTIFY_INFORMATION) <= bytes_returned) {
            FILE_NOTIFY_INFORMATION* fni = reinterpret_cast<FILE_NOTIFY_INFORMATION*>(buffer + curOffset);
            
            // Check that the filename field is within the returned bytes
            if (curOffset + offsetof(FILE_NOTIFY_INFORMATION, FileName) + fni->FileNameLength > bytes_returned) {
                break;
            }

            std::wstring wname(fni->FileName, fni->FileNameLength / sizeof(wchar_t));
            std::string filename(wname.begin(), wname.end());

            // Normalize filename to lowercase
            std::string filename_lower = filename;
            std::transform(filename_lower.begin(), filename_lower.end(), filename_lower.begin(), [](unsigned char c) {
                return std::tolower(c);
            });

            for (const auto& monitored : files_to_monitor) {
                std::string monitored_lower = monitored;
                std::transform(monitored_lower.begin(), monitored_lower.end(), monitored_lower.begin(), [](unsigned char c) {
                    return std::tolower(c);
                });

                if (filename_lower == monitored_lower) {
                    std::string full_path = dir_path + "\\" + filename;
                    
                    // Trigger alert
                    DWORD targetPid = GetProcessIdUsingFile(full_path);
                    
                    bool ignore = false;
                    std::string process_path = "unknown";
                    if (targetPid != 0) {
                        if (targetPid == GetCurrentProcessId()) {
                            ignore = true;
                        } else {
                            HANDLE hProcess = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, targetPid);
                            if (hProcess) {
                                char pathBuf[MAX_PATH]{};
                                DWORD size = MAX_PATH;
                                if (QueryFullProcessImageNameA(hProcess, 0, pathBuf, &size)) {
                                    process_path = pathBuf;
                                    std::string procName = process_path.substr(process_path.find_last_of("\\/") + 1);
                                    std::transform(procName.begin(), procName.end(), procName.begin(), [](unsigned char c) {
                                        return std::tolower(c);
                                    });
                                    if (procName == "avp.exe" || 
                                        procName == "msedgewebview2.exe" || 
                                        procName == "msmpeng.exe" || 
                                        procName == "searchindexer.exe" ||
                                        procName == "pulseagent.exe" ||
                                        procName == "pulse-watchdog.exe" ||
                                        procName == "system" ||
                                        procName == "falcon-sensor.exe" ||
                                        procName == "sentinelagent.exe" ||
                                        procName == "sentinelmonitor.exe" ||
                                        procName == "sophosfs.exe" ||
                                        procName == "sophosclean.exe" ||
                                        procName == "sophossps.exe" ||
                                        procName == "sophoshealth.exe" ||
                                        procName == "taniumclient.exe" ||
                                        procName == "veeam.backup.shell.exe" ||
                                        procName == "veeam.backup.service.exe") {
                                        ignore = true;
                                        WindowsService::LogInfo("[DeceptionManager] Ignoring decoy access from trusted/AV process: " + procName + " (PID: " + std::to_string(targetPid) + ")");
                                    }
                                }
                                CloseHandle(hProcess);
                            }
                        }
                    }

                    if (!ignore) {
                        WindowsService::LogWarning("[DeceptionManager] Decoy file accessed: " + full_path + " by PID: " + std::to_string(targetPid));
                        ReportAlert(is_honey_token, targetPid, full_path);
                        if (targetPid != 0) {
                            if (auto_respond_) {
                                TerminateProcessId(targetPid, full_path);
                            } else {
                                WindowsService::LogInfo("[DeceptionManager] Auto-respond is disabled. PID " + std::to_string(targetPid) + " was not terminated.");
                            }
                        }
                    }
                }
            }

            if (fni->NextEntryOffset == 0) {
                break;
            }
            if (fni->NextEntryOffset > bytes_returned || curOffset + fni->NextEntryOffset > bytes_returned) {
                break;
            }
            curOffset += fni->NextEntryOffset;
        }
    }
}

static bool EnableDebugPrivilege() {
    HANDLE hToken;
    LUID luid;
    TOKEN_PRIVILEGES tp;

    if (!OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &hToken)) {
        return false;
    }

    if (!LookupPrivilegeValueA(nullptr, "SeDebugPrivilege", &luid)) {
        CloseHandle(hToken);
        return false;
    }

    tp.PrivilegeCount = 1;
    tp.Privileges[0].Luid = luid;
    tp.Privileges[0].Attributes = SE_PRIVILEGE_ENABLED;

    if (!AdjustTokenPrivileges(hToken, FALSE, &tp, sizeof(TOKEN_PRIVILEGES), nullptr, nullptr)) {
        CloseHandle(hToken);
        return false;
    }

    CloseHandle(hToken);
    return true;
}

DWORD DeceptionManager::GetProcessIdUsingFile(const std::string& filepath) {
    EnableDebugPrivilege();

    // Sleep for 50ms to allow OS handle tables to update after file changes
    std::this_thread::sleep_for(std::chrono::milliseconds(50));

    DWORD dwSession;
    WCHAR szSessionKey[CCH_RM_SESSION_KEY + 1] = { 0 };

    DWORD dwError = RmStartSession(&dwSession, 0, szSessionKey);
    if (dwError != ERROR_SUCCESS) {
        WindowsService::LogError("[DeceptionManager] RmStartSession failed: " + std::to_string(dwError));
        return 0;
    }

    std::wstring wpath(filepath.begin(), filepath.end());
    PCWSTR pszFile = wpath.c_str();

    dwError = RmRegisterResources(dwSession, 1, &pszFile, 0, nullptr, 0, nullptr);
    if (dwError != ERROR_SUCCESS) {
        WindowsService::LogError("[DeceptionManager] RmRegisterResources failed: " + std::to_string(dwError));
        RmEndSession(dwSession);
        return 0;
    }

    UINT nProcInfoNeeded = 0;
    UINT nProcInfo = 0;
    DWORD dwRebootReasons = RmRebootReasonNone;

    dwError = RmGetList(dwSession, &nProcInfoNeeded, &nProcInfo, nullptr, &dwRebootReasons);
    WindowsService::LogInfo("[DeceptionManager] RmGetList first call for " + filepath + ": dwError=" + std::to_string(dwError) + ", nProcInfoNeeded=" + std::to_string(nProcInfoNeeded));

    if (dwError == ERROR_MORE_DATA) {
        std::vector<RM_PROCESS_INFO> rgpi(nProcInfoNeeded);
        nProcInfo = nProcInfoNeeded;

        dwError = RmGetList(dwSession, &nProcInfoNeeded, &nProcInfo, rgpi.data(), &dwRebootReasons);
        if (dwError == ERROR_SUCCESS) {
            DWORD myPid = GetCurrentProcessId();
            WindowsService::LogInfo("[DeceptionManager] Restart Manager found processes: count=" + std::to_string(nProcInfo));
            for (UINT i = 0; i < nProcInfo; i++) {
                DWORD pid = rgpi[i].Process.dwProcessId;
                WindowsService::LogInfo("[DeceptionManager] Process locking file: PID=" + std::to_string(pid));
                if (pid != myPid && pid != 0) {
                    RmEndSession(dwSession);
                    return pid;
                }
            }
        } else {
            WindowsService::LogError("[DeceptionManager] RmGetList failed to retrieve data: " + std::to_string(dwError));
        }
    } else if (dwError != ERROR_SUCCESS) {
        WindowsService::LogError("[DeceptionManager] RmGetList failed to query size: " + std::to_string(dwError));
    }

    RmEndSession(dwSession);
    return 0;
}

void DeceptionManager::TerminateProcessId(DWORD pid, const std::string& filepath) {
    if (pid == 0 || pid == GetCurrentProcessId()) return;

    HANDLE hProcess = OpenProcess(PROCESS_TERMINATE, FALSE, pid);
    if (hProcess != nullptr) {
        TerminateProcess(hProcess, 0xFEED);
        CloseHandle(hProcess);
        WindowsService::LogWarning("[DeceptionManager] Terminated process " + std::to_string(pid) + " for tampering with decoy: " + filepath);
    } else {
        WindowsService::LogError("[DeceptionManager] Failed to terminate process " + std::to_string(pid) + " for accessing decoy: " + filepath + ". Error: " + std::to_string(GetLastError()));
    }
}

void DeceptionManager::ReportAlert(bool is_honey_token, DWORD pid, const std::string& filepath) {
    nlohmann::json j;
    j["serialNumber"] = agent_id_;
    j["pid"] = pid;
    j["filepath"] = filepath;
    j["timestamp"] = pulse::TimeUtils::NowMs();

    std::string process_path = "unknown";
    if (pid != 0) {
        HANDLE hProcess = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
        if (hProcess) {
            char pathBuf[MAX_PATH]{};
            DWORD size = MAX_PATH;
            if (QueryFullProcessImageNameA(hProcess, 0, pathBuf, &size)) {
                process_path = pathBuf;
            }
            CloseHandle(hProcess);
        }
    }
    j["process_path"] = process_path;

    std::string payload = j.dump();
    std::string endpoint = is_honey_token ? "/api/v1/telemetry/deception" : "/api/v1/telemetry/canary";
    std::string url = base_url_ + endpoint;

    WindowsService::LogWarning("[DeceptionManager] Reporting alert to " + url + " for PID " + std::to_string(pid) + " / File: " + filepath);
    
    bool success = SendPostRequest(url, api_key_, payload);
    if (success) {
        WindowsService::LogInfo("[DeceptionManager] Alert reported successfully.");
    } else {
        WindowsService::LogError("[DeceptionManager] Failed to report alert to backend.");
    }

    nlohmann::json audit_payload;
    audit_payload["is_honey_token"] = is_honey_token;
    audit_payload["pid"] = pid;
    audit_payload["filepath"] = filepath;
    audit_payload["process_path"] = process_path;
    pulse::AuditLog::GetInstance().Write("deception_triggered", audit_payload);
}

} // namespace pulse
