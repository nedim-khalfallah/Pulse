using System.Text.RegularExpressions;
using VetraGuard.SensorSetup.Core.Models;

namespace VetraGuard.SensorSetup.Core.Services
{
    /// <summary>
    /// Service for validating user inputs
    /// </summary>
    public class ValidationService
    {
        /// <summary>
        /// Validate client slug format
        /// </summary>
        public ValidationResult ValidateClientSlug(string clientSlug)
        {
            if (string.IsNullOrWhiteSpace(clientSlug))
                return ValidationResult.Error("Client ID is required");

            if (clientSlug.Length < 3)
                return ValidationResult.Error("Client ID must be at least 3 characters");

            if (clientSlug.Length > 50)
                return ValidationResult.Error("Client ID must be less than 50 characters");

            // Only allow alphanumeric and dash
            if (!Regex.IsMatch(clientSlug, @"^[a-z0-9-]+$"))
                return ValidationResult.Error("Client ID can only contain lowercase letters, numbers, and dashes");

            return ValidationResult.Success();
        }

        /// <summary>
        /// Validate API key format
        /// </summary>
        public ValidationResult ValidateApiKey(string apiKey)
        {
            if (string.IsNullOrWhiteSpace(apiKey))
                return ValidationResult.Error("API Key is required");

            if (apiKey.Length < 10)
                return ValidationResult.Error("API Key is too short");

            return ValidationResult.Success();
        }

        /// <summary>
        /// Validate backend URL format
        /// </summary>
        public ValidationResult ValidateBackendUrl(string backendUrl)
        {
            if (string.IsNullOrWhiteSpace(backendUrl))
                return ValidationResult.Error("Backend URL is required");

            if (!Uri.TryCreate(backendUrl, UriKind.Absolute, out var uri))
                return ValidationResult.Error("Invalid URL format");

            if (uri.Scheme != "http" && uri.Scheme != "https")
                return ValidationResult.Error("URL must start with http:// or https://");

            return ValidationResult.Success();
        }

        /// <summary>
        /// Validate all required fields for connection
        /// </summary>
        public ValidationResult ValidateConnectionFields(string clientSlug, string apiKey, string backendUrl)
        {
            var slugResult = ValidateClientSlug(clientSlug);
            if (!slugResult.IsValid) return slugResult;

            var keyResult = ValidateApiKey(apiKey);
            if (!keyResult.IsValid) return keyResult;

            var urlResult = ValidateBackendUrl(backendUrl);
            if (!urlResult.IsValid) return urlResult;

            return ValidationResult.Success();
        }
    }
}
