// Prevent windows.h from including winsock.h (we use winsock2.h instead)
#ifndef _WINSOCKAPI_
#define _WINSOCKAPI_
#endif
#include <windows.h>
#include <winsock2.h>
#include <ws2tcpip.h>

#include "auto_registration.h"
#include "config.h"
#include "http_client.h"
#include <iomanip>
#include <iostream>
#include <nlohmann/json.hpp>
#include <sstream>

#pragma comment(lib, "ws2_32.lib")

namespace vetraguard {

using json = nlohmann::json;

RegistrationResult AutoRegistration::Register(const SensorConfig &config) {
  RegistrationResult result;
  result.success = false;

  // Validate required fields
  if (config.api_key.empty()) {
    result.error = "API key not configured";
    std::cerr << "[AutoReg] " << result.error << std::endl;
    return result;
  }

  if (config.backend_url.empty()) {
    result.error = "Backend URL not configured";
    std::cerr << "[AutoReg] " << result.error << std::endl;
    return result;
  }

  // Build registration payload
  json payload;
  payload["serialNumber"] = config.serial_number;
  payload["clientSlug"] = config.client_slug;
  payload["hostname"] = GetHostname();
  payload["sensorType"] = "network_sensor";
  payload["ipAddress"] = GetIPAddress();
  payload["softwareVersion"] = "1.0.0";

  json metadata;
  metadata["os"] = "Windows";
  metadata["osVersion"] = GetOSVersion();
  metadata["macAddress"] = GetMACAddress();
  payload["metadata"] = metadata;

  std::string url = config.backend_url + "/api/sensors/auto-register";
  std::string body = payload.dump();

  std::cout << "[AutoReg] Registering sensor with backend: " << url
            << std::endl;
  std::cout << "[AutoReg] Serial: " << config.serial_number
            << ", Client: " << config.client_slug << std::endl;

  // Make HTTP request
  HttpClient client;
  std::unordered_map<std::string, std::string> headers;
  headers["X-API-Key"] = config.api_key;

  HttpResponse response = client.Post(url, body, headers);

  if (response.success()) {
    try {
      json responseJson = json::parse(response.body);
      result.success = true;
      result.sensorId = responseJson.value("sensorId", "");
      result.clientId = responseJson.value("clientId", "");
      result.message = responseJson.value("message", "Registered successfully");

      std::cout << "[AutoReg] Registration successful! Sensor ID: "
                << result.sensorId << std::endl;
    } catch (const json::exception &e) {
      result.success = true;
      result.message = "Registered (response parse error)";
      std::cout << "[AutoReg] Registration successful (parse warning)"
                << std::endl;
    }
  } else {
    result.error =
        "HTTP " + std::to_string(response.statusCode) + ": " + response.body;
    std::cerr << "[AutoReg] Registration failed: " << result.error << std::endl;

    // Parse error message from response if possible
    try {
      json errorJson = json::parse(response.body);
      if (errorJson.contains("message")) {
        result.error = errorJson["message"].get<std::string>();
      }
    } catch (...) {
    }
  }

  return result;
}

bool AutoRegistration::IsRegistered(const SensorConfig &config) {
  return false;
}

std::string AutoRegistration::GetHostname() {
  char hostname[256] = {0};
  DWORD size = sizeof(hostname);
  if (GetComputerNameA(hostname, &size)) {
    return std::string(hostname);
  }
  return "unknown";
}

std::string AutoRegistration::GetIPAddress() {
  char hostname[256];
  if (gethostname(hostname, sizeof(hostname)) != 0) {
    return "0.0.0.0";
  }

  struct hostent *host = gethostbyname(hostname);
  if (!host || !host->h_addr_list[0]) {
    return "0.0.0.0";
  }

  struct in_addr addr;
  memcpy(&addr, host->h_addr_list[0], sizeof(addr));
  return inet_ntoa(addr);
}

std::string AutoRegistration::GetMACAddress() {
  // Get MAC address using WMI query via command line
  // This avoids iphlpapi.h header conflicts
  HANDLE pipe_read, pipe_write;
  SECURITY_ATTRIBUTES sa = {sizeof(SECURITY_ATTRIBUTES), NULL, TRUE};

  if (!CreatePipe(&pipe_read, &pipe_write, &sa, 0)) {
    return "00:00:00:00:00:00";
  }

  STARTUPINFOA si = {0};
  PROCESS_INFORMATION pi = {0};
  si.cb = sizeof(si);
  si.dwFlags = STARTF_USESTDHANDLES | STARTF_USESHOWWINDOW;
  si.hStdOutput = pipe_write;
  si.hStdError = pipe_write;
  si.wShowWindow = SW_HIDE;

  char cmd[] = "cmd /c getmac /fo csv /nh";
  if (!CreateProcessA(NULL, cmd, NULL, NULL, TRUE, CREATE_NO_WINDOW, NULL, NULL,
                      &si, &pi)) {
    CloseHandle(pipe_read);
    CloseHandle(pipe_write);
    return "00:00:00:00:00:00";
  }

  CloseHandle(pipe_write);

  char buffer[512] = {0};
  DWORD bytes_read;
  ReadFile(pipe_read, buffer, sizeof(buffer) - 1, &bytes_read, NULL);

  CloseHandle(pipe_read);
  WaitForSingleObject(pi.hProcess, 1000);
  CloseHandle(pi.hProcess);
  CloseHandle(pi.hThread);

  // Parse MAC from output (first quoted field)
  std::string output(buffer);
  size_t start = output.find('"');
  if (start != std::string::npos) {
    size_t end = output.find('"', start + 1);
    if (end != std::string::npos && end > start + 1) {
      std::string mac = output.substr(start + 1, end - start - 1);
      // Replace dashes with colons
      for (char &c : mac) {
        if (c == '-')
          c = ':';
      }
      return mac;
    }
  }

  return "00:00:00:00:00:00";
}

std::string AutoRegistration::GetOSVersion() {
  OSVERSIONINFOA osvi = {0};
  osvi.dwOSVersionInfoSize = sizeof(osvi);

#pragma warning(push)
#pragma warning(disable : 4996)
  if (GetVersionExA(&osvi)) {
    return "Windows " + std::to_string(osvi.dwMajorVersion) + "." +
           std::to_string(osvi.dwMinorVersion);
  }
#pragma warning(pop)

  return "Windows";
}

} // namespace vetraguard
