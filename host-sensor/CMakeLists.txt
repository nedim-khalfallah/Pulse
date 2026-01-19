cmake_minimum_required(VERSION 3.20)
project(VetraGuardHostSensor VERSION 1.0.0 LANGUAGES CXX)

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

# Option to build tests
option(BUILD_TESTS "Build unit tests" OFF)

# Source files
set(SOURCES
    src/main.cpp
    src/config.cpp
    src/telemetry.cpp
    src/batcher.cpp
    src/compressor.cpp
    src/mqtt_client.cpp
    src/service.cpp
    src/collectors/process_collector.cpp
    src/collectors/file_collector.cpp
    src/collectors/network_collector.cpp
)

# Header files
set(HEADERS
    include/config.h
    include/telemetry.h
    include/batcher.h
    include/compressor.h
    include/mqtt_client.h
    include/service.h
    include/collectors/process_collector.h
    include/collectors/file_collector.h
    include/collectors/network_collector.h
)

# Create executable
add_executable(${PROJECT_NAME} ${SOURCES} ${HEADERS})

# Include directories
target_include_directories(${PROJECT_NAME} PRIVATE
    ${CMAKE_SOURCE_DIR}/include
    ${CMAKE_SOURCE_DIR}/include/collectors
)

# Compile definitions - prevent winsock.h conflicts
target_compile_definitions(${PROJECT_NAME} PRIVATE
    WIN32_LEAN_AND_MEAN
    _WINSOCKAPI_
    NOMINMAX
)

# Link libraries
target_link_libraries(${PROJECT_NAME} PRIVATE
    ZLIB::ZLIB
    nlohmann_json::nlohmann_json
    eclipse-paho-mqtt-c::paho-mqtt3as
    PahoMqttCpp::paho-mqttpp3
    # Windows libraries
    tdh          # Event Tracing for Windows
    iphlpapi     # IP Helper API
    ws2_32       # Winsock
    advapi32     # Windows Services
    userenv      # User environment
)

# Compiler flags
if(MSVC)
    target_compile_options(${PROJECT_NAME} PRIVATE
        /W4          # Warning level 4
        /WX-         # Don't treat warnings as errors (for now)
        /MP          # Multi-processor compilation
        /permissive- # Standards conformance
    )
    # Set subsystem to console for testing, can change to Windows for service
    target_link_options(${PROJECT_NAME} PRIVATE /SUBSYSTEM:CONSOLE)
endif()

# Copy config file to build directory for all configurations
# This ensures the config file is in the same directory as the executable
add_custom_command(TARGET ${PROJECT_NAME} POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different
        ${CMAKE_SOURCE_DIR}/config/sensor_config.json
        $<TARGET_FILE_DIR:${PROJECT_NAME}>/sensor_config.json
    COMMENT "Copying sensor_config.json to output directory"
)

# Build tests if enabled
if(BUILD_TESTS)
    enable_testing()
    find_package(GTest REQUIRED)
    add_subdirectory(tests)
endif()

# Installation rules
install(TARGETS ${PROJECT_NAME} RUNTIME DESTINATION bin)
install(FILES config/sensor_config.json DESTINATION bin)
