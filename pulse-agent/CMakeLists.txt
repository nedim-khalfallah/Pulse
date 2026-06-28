cmake_minimum_required(VERSION 3.20)

# ─── Version ──────────────────────────────────────────────────────────────────
# Read version from VERSION file — edit that file or run scripts/bump-version.ps1
file(STRINGS "${CMAKE_SOURCE_DIR}/VERSION" PROJECT_VERSION_STRING
     LIMIT_COUNT 1 REGEX "[0-9]+\\.[0-9]+\\.[0-9]+")
string(STRIP "${PROJECT_VERSION_STRING}" PROJECT_VERSION_STRING)

project(PulseAgent VERSION ${PROJECT_VERSION_STRING} LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# Use static MSVC runtime to match vcpkg x64-windows-static triplet
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

set(CMAKE_RUNTIME_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/bin)
set(CMAKE_LIBRARY_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/lib)
set(CMAKE_ARCHIVE_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/lib)

# ─── Dependencies ─────────────────────────────────────────────────────────────
find_package(ZLIB REQUIRED)
find_package(nlohmann_json CONFIG REQUIRED)
find_package(eclipse-paho-mqtt-c REQUIRED)
find_package(PahoMqttCpp REQUIRED)
find_package(unofficial-sqlite3 CONFIG REQUIRED)
find_package(OpenSSL REQUIRED)

if(TARGET eclipse-paho-mqtt-c::paho-mqtt3as-static)
    set(PAHO_C_LIB eclipse-paho-mqtt-c::paho-mqtt3as-static)
else()
    set(PAHO_C_LIB eclipse-paho-mqtt-c::paho-mqtt3as)
endif()

if(TARGET PahoMqttCpp::paho-mqttpp3-static)
    set(PAHO_CPP_LIB PahoMqttCpp::paho-mqttpp3-static)
else()
    set(PAHO_CPP_LIB PahoMqttCpp::paho-mqttpp3)
endif()

option(BUILD_TESTS "Build unit tests" OFF)

# ─── Sources ──────────────────────────────────────────────────────────────────
set(SOURCES_LIB
    src/core/config.cpp
    src/core/telemetry.cpp
    src/core/batcher.cpp
    src/core/compressor.cpp
    src/core/mqtt_client.cpp
    src/core/service.cpp
    src/core/update_checker.cpp
    src/core/auto_registration.cpp
    src/core/bloom_filter.cpp
    src/core/threat_intel_sync.cpp
    src/core/deception_manager.cpp
    src/core/posture_auditor.cpp
    src/core/tray_ipc.cpp
    src/core/health_reporter.cpp
    src/core/offline_queue.cpp
    src/core/audit_log.cpp
    src/host_collectors/process_collector.cpp
    src/host_collectors/file_collector.cpp
    src/host_collectors/network_collector.cpp
    src/network_analyzers/dns_collector.cpp
    src/network_analyzers/tcp_analyzer.cpp
    src/network_analyzers/udp_analyzer.cpp
    src/network_analyzers/dns_proxy.cpp
)

set(HEADERS
    include/config.h
    include/telemetry.h
    include/batcher.h
    include/compressor.h
    include/mqtt_client.h
    include/service.h
    include/update_checker.h
    include/auto_registration.h
    include/bloom_filter.h
    include/threat_intel_sync.h
    include/deception_manager.h
    include/posture_auditor.h
    include/tray_ipc.h
    include/health_reporter.h
    include/offline_queue.h
    include/audit_log.h
    include/host_collectors/process_collector.h
    include/host_collectors/file_collector.h
    include/host_collectors/network_collector.h
    include/network_analyzers/dns_collector.h
    include/network_analyzers/tcp_analyzer.h
    include/network_analyzers/udp_analyzer.h
    include/dns_proxy.h
)

# Core Static Library
add_library(pulse_core_lib STATIC ${SOURCES_LIB} ${HEADERS})

# Watchdog target
add_executable(pulse-watchdog src/watchdog/watchdog.cpp)
target_compile_definitions(pulse-watchdog PRIVATE WIN32_LEAN_AND_MEAN NOMINMAX)
if(MSVC)
    target_compile_options(pulse-watchdog PRIVATE /W4 /WX- /MP /permissive-)
endif()

# ─── Include paths ────────────────────────────────────────────────────────────
target_include_directories(pulse_core_lib PUBLIC
    ${CMAKE_SOURCE_DIR}/include
    ${CMAKE_SOURCE_DIR}/include/host_collectors
    ${CMAKE_SOURCE_DIR}/include/network_analyzers
)

# ─── Compile definitions ──────────────────────────────────────────────────────
target_compile_definitions(pulse_core_lib PUBLIC
    WIN32_LEAN_AND_MEAN
    _WINSOCK_DEPRECATED_NO_WARNINGS
    NOMINMAX
    PULSE_AGENT_VERSION="${PROJECT_VERSION}"
    $<$<CONFIG:Debug>:PULSE_DEBUG_BUILD>
)

# ─── Link libraries ───────────────────────────────────────────────────────────
target_link_libraries(pulse_core_lib PUBLIC
    ZLIB::ZLIB
    nlohmann_json::nlohmann_json
    unofficial::sqlite3::sqlite3
    ${PAHO_C_LIB}
    ${PAHO_CPP_LIB}
    tdh          # ETW — process events, DNS-Client provider
    iphlpapi     # TCP/UDP connection enumeration
    ws2_32       # Winsock
    advapi32     # Windows Services + Registry
    userenv      # User environment queries
    winhttp      # HTTPS download
    bcrypt       # Hashing helper
    wintrust     # Signature helper
    version      # Publisher info helper
    OpenSSL::Crypto
)

# ─── Compiler flags ───────────────────────────────────────────────────────────
if(MSVC)
    target_compile_options(pulse_core_lib PRIVATE
        /W4
        /WX-
        /MP
        /permissive-
    )
endif()
 
# PulseAgent Executable
add_executable(${PROJECT_NAME} src/main.cpp)
target_link_libraries(${PROJECT_NAME} PRIVATE pulse_core_lib)
target_include_directories(${PROJECT_NAME} PRIVATE ${CMAKE_SOURCE_DIR}/include)
if(MSVC)
    target_compile_options(${PROJECT_NAME} PRIVATE /W4 /WX- /MP /permissive-)
    target_link_options(${PROJECT_NAME} PRIVATE /SUBSYSTEM:WINDOWS /ENTRY:mainCRTStartup)
endif()

# ─── Tests ────────────────────────────────────────────────────────────────────
if(BUILD_TESTS)
    enable_testing()
    include(FetchContent)
    FetchContent_Declare(
      googletest
      URL https://github.com/google/googletest/archive/refs/tags/v1.14.0.zip
    )
    set(gtest_force_shared_crt ON CACHE BOOL "" FORCE)
    FetchContent_MakeAvailable(googletest)
    add_subdirectory(tests)
endif()

# ─── Install ──────────────────────────────────────────────────────────────────
install(TARGETS ${PROJECT_NAME} pulse-watchdog RUNTIME DESTINATION bin)
