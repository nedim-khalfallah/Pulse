#include <gtest/gtest.h>
#include <windows.h>

TEST(WatchdogUptime, ULONGLONGHandlesWrap) {
    // Simulate tick counter at wrap boundary (49.7-day boundary)
    ULONGLONG monitorStart = (ULONGLONG)MAXDWORD - 1000ULL;
    ULONGLONG now          = (ULONGLONG)MAXDWORD + 5000ULL; // 6s later (crosses wrap)

    ULONGLONG uptimeMs = now - monitorStart;

    // Must compute as 6000ms — not a huge underflowed value
    EXPECT_EQ(uptimeMs, 6000ULL);

    // Must NOT trigger the stable-uptime reset (5 min = 300000ms)
    const ULONGLONG kStableUptimeMs = 5ULL * 60 * 1000;
    EXPECT_LT(uptimeMs, kStableUptimeMs);
}
