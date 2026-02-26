// Fix Windows header order to avoid winsock conflicts
#define WIN32_LEAN_AND_MEAN
#define _WINSOCKAPI_ // Prevent winsock.h from being included

#include "http_client.h"
#include <windows.h>
#include <winhttp.h>
#include <winsock2.h>


#include <iostream>
#include <vector>


#pragma comment(lib, "winhttp.lib")

namespace vetraguard {

HttpClient::HttpClient() {
  hSession_ = WinHttpOpen(L"VetraGuard Host Sensor/1.0",
                          WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
                          WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);

  if (!hSession_) {
    std::cerr << "WinHttpOpen failed: " << GetLastError() << std::endl;
  }
}

HttpClient::~HttpClient() {
  if (hSession_) {
    WinHttpCloseHandle(static_cast<HINTERNET>(hSession_));
  }
}

// Helper to convert string to wstring
static std::wstring ToWide(const std::string &str) {
  if (str.empty())
    return L"";
  int size = MultiByteToWideChar(CP_UTF8, 0, str.c_str(),
                                 static_cast<int>(str.length()), nullptr, 0);
  std::wstring result(size, 0);
  MultiByteToWideChar(CP_UTF8, 0, str.c_str(), static_cast<int>(str.length()),
                      &result[0], size);
  return result;
}

HttpResponse
HttpClient::Post(const std::string &url, const std::string &body,
                 const std::unordered_map<std::string, std::string> &headers) {
  HttpResponse response;
  response.statusCode = 0;

  if (!hSession_) {
    response.body = "HTTP session not initialized";
    return response;
  }

  // Parse URL
  URL_COMPONENTS urlComp = {0};
  urlComp.dwStructSize = sizeof(urlComp);

  wchar_t hostName[256] = {0};
  wchar_t urlPath[1024] = {0};

  urlComp.lpszHostName = hostName;
  urlComp.dwHostNameLength = sizeof(hostName) / sizeof(wchar_t);
  urlComp.lpszUrlPath = urlPath;
  urlComp.dwUrlPathLength = sizeof(urlPath) / sizeof(wchar_t);

  std::wstring wUrl = ToWide(url);

  if (!WinHttpCrackUrl(wUrl.c_str(), static_cast<DWORD>(wUrl.length()), 0,
                       &urlComp)) {
    response.body = "Failed to parse URL";
    return response;
  }

  // Connect to server
  HINTERNET hConnect = WinHttpConnect(static_cast<HINTERNET>(hSession_),
                                      hostName, urlComp.nPort, 0);

  if (!hConnect) {
    response.body = "Connection failed";
    return response;
  }

  // Create request
  HINTERNET hRequest = WinHttpOpenRequest(
      hConnect, L"POST", urlPath, nullptr, WINHTTP_NO_REFERER,
      WINHTTP_DEFAULT_ACCEPT_TYPES,
      (urlComp.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0);

  if (!hRequest) {
    WinHttpCloseHandle(hConnect);
    response.body = "Failed to create request";
    return response;
  }

  // Add headers
  std::wstring headerString = L"Content-Type: application/json\r\n";
  for (const auto &pair : headers) {
    headerString += ToWide(pair.first) + L": " + ToWide(pair.second) + L"\r\n";
  }

  WinHttpAddRequestHeaders(hRequest, headerString.c_str(),
                           static_cast<DWORD>(headerString.length()),
                           WINHTTP_ADDREQ_FLAG_ADD);

  // Send request
  BOOL success = WinHttpSendRequest(
      hRequest, WINHTTP_NO_ADDITIONAL_HEADERS, 0,
      const_cast<LPVOID>(static_cast<const void *>(body.c_str())),
      static_cast<DWORD>(body.length()), static_cast<DWORD>(body.length()), 0);

  if (!success) {
    WinHttpCloseHandle(hRequest);
    WinHttpCloseHandle(hConnect);
    response.body = "Failed to send request: " + std::to_string(GetLastError());
    return response;
  }

  // Receive response
  success = WinHttpReceiveResponse(hRequest, nullptr);
  if (!success) {
    WinHttpCloseHandle(hRequest);
    WinHttpCloseHandle(hConnect);
    response.body = "Failed to receive response";
    return response;
  }

  // Get status code
  DWORD statusCode = 0;
  DWORD size = sizeof(statusCode);
  WinHttpQueryHeaders(hRequest,
                      WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                      WINHTTP_HEADER_NAME_BY_INDEX, &statusCode, &size,
                      WINHTTP_NO_HEADER_INDEX);
  response.statusCode = static_cast<int>(statusCode);

  // Read response body
  std::string responseBody;
  DWORD bytesAvailable = 0;

  while (WinHttpQueryDataAvailable(hRequest, &bytesAvailable) &&
         bytesAvailable > 0) {
    std::vector<char> buffer(bytesAvailable + 1, 0);
    DWORD bytesRead = 0;

    if (WinHttpReadData(hRequest, buffer.data(), bytesAvailable, &bytesRead)) {
      responseBody.append(buffer.data(), bytesRead);
    }
  }

  response.body = responseBody;

  // Cleanup
  WinHttpCloseHandle(hRequest);
  WinHttpCloseHandle(hConnect);

  return response;
}

HttpResponse
HttpClient::Get(const std::string &url,
                const std::unordered_map<std::string, std::string> &headers) {
  HttpResponse response;
  response.statusCode = 0;
  response.body = "GET not implemented";
  return response;
}

} // namespace vetraguard
