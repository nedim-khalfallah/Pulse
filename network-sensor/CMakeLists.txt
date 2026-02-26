cmake_minimum_required(VERSION 3.20)
project(VetraGuardNetworkSensor VERSION 1.0.0 LANGUAGES CXX)

# Set C++ standard
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# Set output directories
set(CMAKE_RUNTIME_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/bin)
set(CMAKE_LIBRARY_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/lib)
set(CMAKE_ARCHIVE_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/lib)

# Find required packages
find_package(ZLIB REQUIRED)
find_package(nlohmann_json CONFIG REQUIRED)
find_package(eclipse-paho-mqtt-c REQUIRED)
find_package(PahoMqttCpp REQUIRED)

# Source files
set(SOURCES
    src/main.cpp
    src/config.cpp
    src/telemetry.cpp
    src/packet_capture.cpp
    src/packet_decoder.cpp
    src/analyzers/tcp_analyzer.cpp
    src/analyzers/udp_analyzer.cpp
    src/analyzers/http_analyzer.cpp
    src/analyzers/dns_analyzer.cpp
    src/batcher.cpp
    src/compressor.cpp
    src/mqtt_client.cpp
    src/service.cpp
    src/http_client.cpp
    src/auto_registration.cpp
)

# Header files
set(HEADERS
    include/config.h
    include/telemetry.h
    include/packet_capture.h
    include/packet_decoder.h
    include/analyzers/tcp_analyzer.h
    include/analyzers/udp_analyzer.h
    include/analyzers/http_analyzer.h
    include/analyzers/dns_analyzer.h
    include/batcher.h
    include/compressor.h
    include/mqtt_client.h
    include/service.h
    include/http_client.h
    include/auto_registration.h
)

# Create executable
add_executable(${PROJECT_NAME} ${SOURCES} ${HEADERS})

# Include directories
target_include_directories(${PROJECT_NAME} PRIVATE
    ${CMAKE_SOURCE_DIR}/include
    ${CMAKE_SOURCE_DIR}/include/analyzers
)

# Compile definitions
# Note: Using proper header order (winsock2.h before windows.h) instead of macros
target_compile_definitions(${PROJECT_NAME} PRIVATE
    NOMINMAX
)

# Link libraries
target_link_libraries(${PROJECT_NAME} PRIVATE
    ZLIB::ZLIB
    nlohmann_json::nlohmann_json
    eclipse-paho-mqtt-c::paho-mqtt3as
    PahoMqttCpp::paho-mqttpp3
    # Windows libraries
    ws2_32       # Winsock
    advapi32     # Windows Services
    userenv      # User environment
    winhttp      # HTTP client
)

# Compiler flags
if(MSVC)
    target_compile_options(${PROJECT_NAME} PRIVATE
        /W4          # Warning level 4
        /WX-         # Don't treat warnings as errors
        /MP          # Multi-processor compilation
        /permissive- # Standards conformance
    )
    target_link_options(${PROJECT_NAME} PRIVATE /SUBSYSTEM:CONSOLE)
endif()

# Copy config file to build directory for all configurations
add_custom_command(TARGET ${PROJECT_NAME} POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different
        ${CMAKE_SOURCE_DIR}/config/sensor_config.json
        $<TARGET_FILE_DIR:${PROJECT_NAME}>/sensor_config.json
    COMMENT "Copying sensor_config.json to output directory"
)

# Installation rules
install(TARGETS ${PROJECT_NAME} RUNTIME DESTINATION bin)
install(FILES config/sensor_config.json DESTINATION bin)
