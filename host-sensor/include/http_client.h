#pragma once

#include <optional>
#include <string>
#include <unordered_map>


namespace vetraguard {

struct HttpResponse {
  int statusCode;
  std::string body;
  std::unordered_map<std::string, std::string> headers;
  bool success() const { return statusCode >= 200 && statusCode < 300; }
};

/**
 * Simple HTTP client using WinHTTP for sensor registration
 */
class HttpClient {
public:
  HttpClient();
  ~HttpClient();

  /**
   * Perform HTTP POST request
   * @param url Full URL to POST to
   * @param body Request body (JSON)
   * @param headers Request headers
   * @return HttpResponse with status code and body
   */
  HttpResponse
  Post(const std::string &url, const std::string &body,
       const std::unordered_map<std::string, std::string> &headers);

  /**
   * Perform HTTP GET request
   * @param url Full URL to GET
   * @param headers Request headers
   * @return HttpResponse with status code and body
   */
  HttpResponse Get(const std::string &url,
                   const std::unordered_map<std::string, std::string> &headers);

private:
  void *hSession_; // HINTERNET handle
};

} // namespace vetraguard
