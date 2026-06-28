#include <gtest/gtest.h>
#include "bloom_filter.h"
#include <fstream>
#include <vector>

TEST(BloomFilterTest, LoadAndCheckInvalidFile) {
    pulse::BloomFilter filter;
    EXPECT_FALSE(filter.LoadFromFile("non_existent_file.bin"));
    EXPECT_FALSE(filter.Contains("test.com"));
    EXPECT_FALSE(filter.IsValid());
}

TEST(BloomFilterTest, LoadAndCheckValidFile) {
    std::string test_file = "test_bloom_filter.bin";
    
    // Header
    char magic[4] = {'P', 'B', 'F', '\0'};
    uint32_t m = 1048576; // size in bits
    uint32_t k = 4;       // hash functions
    std::vector<uint8_t> bit_array(m / 8, 0);

    // Let's insert "evil.com"
    std::string item = "evil.com";
    
    auto fnv1a = [](const std::string& input, uint32_t seed) -> uint32_t {
        uint32_t hash = seed;
        for (char c : input) {
            hash ^= static_cast<uint8_t>(c);
            hash *= 16777619;
        }
        return hash;
    };

    uint32_t h1 = fnv1a(item, 0x811c9dc5);
    uint32_t h2 = fnv1a(item, 0x811c9dc6);

    for (uint32_t i = 0; i < k; ++i) {
        uint32_t hash = h1 + i * h2;
        uint32_t bitIndex = hash % m;
        uint32_t byteIndex = bitIndex / 8;
        uint32_t bitOffset = bitIndex % 8;
        bit_array[byteIndex] |= (1 << bitOffset);
    }

    // Write file
    std::ofstream out(test_file, std::ios::binary);
    ASSERT_TRUE(out.is_open());
    out.write(magic, 4);
    out.write(reinterpret_cast<const char*>(&m), 4);
    out.write(reinterpret_cast<const char*>(&k), 4);
    out.write(reinterpret_cast<const char*>(bit_array.data()), bit_array.size());
    out.close();

    // Load filter
    pulse::BloomFilter filter;
    EXPECT_TRUE(filter.LoadFromFile(test_file));
    EXPECT_TRUE(filter.IsValid());

    // Check "evil.com"
    EXPECT_TRUE(filter.Contains("evil.com"));
    EXPECT_TRUE(filter.Contains("  EVIL.COM  ")); // case-insensitivity and trimming
    
    // Check non-existent
    EXPECT_FALSE(filter.Contains("google.com"));

    // Cleanup
    std::remove(test_file.c_str());
}
