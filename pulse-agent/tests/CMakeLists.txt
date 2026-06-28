add_executable(pulse_tests
    test_bloom_filter.cpp
    test_watchdog_uptime.cpp
    test_deception_filter.cpp
    stubs.cpp
)
target_link_libraries(pulse_tests PRIVATE gtest_main pulse_core_lib)
target_include_directories(pulse_tests PRIVATE ${CMAKE_SOURCE_DIR}/include)
include(GoogleTest)
gtest_discover_tests(pulse_tests)
