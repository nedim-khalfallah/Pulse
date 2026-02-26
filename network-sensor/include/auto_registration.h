#pragma once

#include "config.h"
#include <string>

namespace vetraguard {

struct RegistrationResult {
  bool success;
  std::string sensorId;
  std::string clientId;
  std::string message;
  std::string error;
};

/**
 * Handles automatic sensor registration with the backend
 */
class AutoRegistration {
public:
  /**
   * Register the sensor with the backend API
   * @param config Sensor configuration (contains API key, backend URL, etc.)
   * @return RegistrationResult with success status and details
   */
  static RegistrationResult Register(const SensorConfig &config);

  /**
   * Check if sensor is already registered
   * @param config Sensor configuration
   * @return true if already registered
   */
  static bool IsRegistered(const SensorConfig &config);

private:
  static std::string GetHostname();
  static std::string GetIPAddress();
  static std::string GetMACAddress();
  static std::string GetOSVersion();
};

} // namespace vetraguard
