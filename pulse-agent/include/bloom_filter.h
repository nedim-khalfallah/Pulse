#pragma once

#include <string>
#include <vector>
#include <mutex>
#include <cstdint>

namespace pulse {

class BloomFilter {
public:
    BloomFilter();
    ~BloomFilter() = default;

    // Load Bloom Filter from file. Returns true if successful.
    bool LoadFromFile(const std::string& filepath);

    // Checks if the given item (e.g. domain or IP) is in the filter.
    // Case-insensitive, trims whitespace.
    bool Contains(const std::string& item);

    // Checks if the Bloom Filter is successfully loaded and valid.
    bool IsValid() const { return valid_; }

private:
    uint32_t Fnv1a(const std::string& input, uint32_t seed);

    mutable std::mutex mutex_;
    bool valid_{ false };
    uint32_t m_{ 0 }; // size in bits
    uint32_t k_{ 0 }; // number of hash functions
    std::vector<uint8_t> bit_array_;

    static const std::vector<uint32_t> SEEDS;
};

} // namespace pulse
