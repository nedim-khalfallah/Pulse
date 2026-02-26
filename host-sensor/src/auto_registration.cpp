// Fix Windows header order to avoid winsock conflicts
#define WIN32_LEAN_AND_MEAN
#define _WINSOCKAPI_

#include "auto_registration.h"
#include "config.h"
#include "http_client.h"
#include <iostream>
#include <iphlpapi.h>
#include <nlohmann/json.hpp>
#include <windows.h>
#include <winsock2.h>


#pragma comment(lib, "iphlpapi.lib")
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
  payload["sensorType"] = "host_sensor";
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
  IP_ADAPTER_INFO adapterInfo[16];
  DWORD bufferSize = sizeof(adapterInfo);

  if (GetAdaptersInfo(adapterInfo, &bufferSize) == ERROR_SUCCESS) {
    PIP_ADAPTER_INFO adapter = adapterInfo;
    if (adapter) {
      char mac[18];
      sprintf_s(mac, sizeof(mac), "%02X:%02X:%02X:%02X:%02X:%02X",
                adapter->Address[0], adapter->Address[1], adapter->Address[2],
                adapter->Address[3], adapter->Address[4], adapter->Address[5]);
      return std::string(mac);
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
