using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using VetraGuard.SensorSetup.Core.Models;

namespace VetraGuard.SensorSetup.Core.Services
{
    /// <summary>
    /// Service for communicating with the VetraGuard backend API
    /// </summary>
    public class ApiService
    {
        private readonly HttpClient _httpClient;
        private readonly JsonSerializerOptions _jsonOptions;

        public ApiService()
        {
            _httpClient = new HttpClient
            {
                Timeout = TimeSpan.FromSeconds(30)
            };

            _jsonOptions = new JsonSerializerOptions
            {
                PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
                WriteIndented = false
            };
        }

        /// <summary>
        /// Validate client credentials and retrieve client info
        /// </summary>
        public async Task<(bool Success, ClientInfo? Client, string? Error)> ValidateClient(
            string clientSlug, string apiKey, string backendUrl)
        {
            try
            {
                var request = new HttpRequestMessage(HttpMethod.Get, $"{backendUrl}/api/public/clients/{clientSlug}/validate");
                request.Headers.Add("X-API-Key", apiKey);

                var response = await _httpClient.SendAsync(request);

                if (response.IsSuccessStatusCode)
                {
                    var client = await response.Content.ReadFromJsonAsync<ClientInfo>(_jsonOptions);
                    return (true, client, null);
                }
                else if (response.StatusCode == System.Net.HttpStatusCode.Unauthorized)
                {
                    return (false, null, "Invalid API key. Please check your credentials.");
                }
                else if (response.StatusCode == System.Net.HttpStatusCode.NotFound)
                {
                    return (false, null, "Client ID not recognized. Please verify with your administrator.");
                }
                else
                {
                    var errorContent = await response.Content.ReadAsStringAsync();
                    return (false, null, $"Server error: {response.StatusCode}");
                }
            }
            catch (HttpRequestException ex)
            {
                return (false, null, $"Cannot reach backend server. Please check the backend URL and your network connection. ({ex.Message})");
            }
            catch (TaskCanceledException)
            {
                return (false, null, "Request timed out. Please check your network connection.");
            }
            catch (Exception ex)
            {
                return (false, null, $"Unexpected error: {ex.Message}");
            }
        }

        /// <summary>
        /// Register sensor with the backend
        /// </summary>
        public async Task<(bool Success, SensorRegistrationResponse? Response, string? Error)> RegisterSensor(
            SensorRegistrationRequest request, string apiKey, string backendUrl)
        {
            try
            {
                var httpRequest = new HttpRequestMessage(HttpMethod.Post, $"{backendUrl}/api/sensors/auto-register");
                httpRequest.Headers.Add("X-API-Key", apiKey);
                httpRequest.Content = new StringContent(
                    JsonSerializer.Serialize(request, _jsonOptions),
                    Encoding.UTF8,
                    "application/json");

                var response = await _httpClient.SendAsync(httpRequest);

                if (response.IsSuccessStatusCode)
                {
                    var registerResponse = await response.Content.ReadFromJsonAsync<SensorRegistrationResponse>(_jsonOptions);
                    return (true, registerResponse, null);
                }
                else if (response.StatusCode == System.Net.HttpStatusCode.Conflict)
                {
                    return (false, null, "This sensor is already registered. If you need to re-register, please unregister it first from the dashboard.");
                }
                else if (response.StatusCode == System.Net.HttpStatusCode.BadRequest)
                {
                    var errorContent = await response.Content.ReadAsStringAsync();
                    try
                    {
                        var errorObject = JsonSerializer.Deserialize<Dictionary<string, object>>(errorContent);
                        if (errorObject?.ContainsKey("message") == true)
                        {
                            return (false, null, errorObject["message"].ToString());
                        }
                    }
                    catch { }
                    return (false, null, "Invalid request. Please check your configuration.");
                }
                else
                {
                    return (false, null, $"Registration failed with status code: {response.StatusCode}");
                }
            }
            catch (HttpRequestException ex)
            {
                return (false, null, $"Cannot reach backend server: {ex.Message}");
            }
            catch (TaskCanceledException)
            {
                return (false, null, "Registration request timed out.");
            }
            catch (Exception ex)
            {
                return (false, null, $"Unexpected error during registration: {ex.Message}");
            }
        }
    }
}
