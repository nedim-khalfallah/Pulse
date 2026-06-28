#include <gtest/gtest.h>
#include <string>

namespace pulse {
bool IsInteractiveUserProfile(const std::string& profile_path);
}

TEST(DeceptionFilter, RejectsNetworkService) {
    EXPECT_FALSE(pulse::IsInteractiveUserProfile("C:\\Users\\NetworkService"));
}

TEST(DeceptionFilter, RejectsLocalService) {
    EXPECT_FALSE(pulse::IsInteractiveUserProfile("C:\\Users\\LocalService"));
}

TEST(DeceptionFilter, RejectsIISAppPool) {
    EXPECT_FALSE(pulse::IsInteractiveUserProfile("C:\\Users\\iis_apppool_default"));
}

TEST(DeceptionFilter, RejectsSystemProfile) {
    EXPECT_FALSE(pulse::IsInteractiveUserProfile("C:\\Windows\\system32\\config\\systemprofile"));
}

TEST(DeceptionFilter, AcceptsNormalUser) {
    EXPECT_FALSE(pulse::IsInteractiveUserProfile("C:\\Users\\NonExistentPath"));
}
