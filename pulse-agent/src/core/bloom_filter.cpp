#include "bloom_filter.h"
#include <fstream>
#include <iostream>
#include <algorithm>
#include <cctype>

namespace pulse {

const std::vector<uint32_t> BloomFilter::SEEDS = {
    0x811c9dc5,
    0x811c9dc6,
    0x811c9dc7,
    0x811c9dc8
};

BloomFilter::BloomFilter() = default;

static std::string TrimAndLowercase(const std::string& input) {
    std::string s = input;
    // Trim leading whitespace
    s.erase(s.begin(), std::find_if(s.begin(), s.end(), [](unsigned char ch) {
        return !std::isspace(ch);
    }));
    // Trim trailing whitespace
    s.erase(std::find_if(s.rbegin(), s.rend(), [](unsigned char ch) {
        return !std::isspace(ch);
    }).base(), s.end());
    // Convert to lowercase
    std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) {
        return std::tolower(c);
    });
    return s;
}

bool BloomFilter::LoadFromFile(const std::string& filepath) {
    std::lock_guard<std::mutex> lock(mutex_);
    valid_ = false;

    std::ifstream file(filepath, std::ios::binary);
    if (!file.is_open()) {
        std::cerr << "[BloomFilter] Failed to open file: " << filepath << std::endl;
        return false;
    }

    // Read header
    char magic[4] = {0};
    if (!file.read(magic, 4)) return false;
    if (magic[0] != 'P' || magic[1] != 'B' || magic[2] != 'F' || magic[3] != '\0') {
        std::cerr << "[BloomFilter] Invalid magic header" << std::endl;
        return false;
    }

    uint32_t m = 0;
    uint32_t k = 0;
    if (!file.read(reinterpret_cast<char*>(&m), 4)) return false;
    if (!file.read(reinterpret_cast<char*>(&k), 4)) return false;

    if (m == 0 || k == 0 || k > 100) {
        std::cerr << "[BloomFilter] Invalid parameters in header: m=" << m << ", k=" << k << std::endl;
        return false;
    }

    uint32_t bytes_to_read = m / 8;
    if (m % 8 != 0) {
        bytes_to_read += 1;
    }

    std::vector<uint8_t> buffer(bytes_to_read);
    if (!file.read(reinterpret_cast<char*>(buffer.data()), bytes_to_read)) {
        std::cerr << "[BloomFilter] Failed to read expected bit array bytes: " << bytes_to_read << std::endl;
        return false;
    }

    m_ = m;
    k_ = k;
    bit_array_ = std::move(buffer);
    valid_ = true;

    std::cout << "[BloomFilter] Successfully loaded bloom filter: m=" << m_ << ", k=" << k_ << std::endl;
    return true;
}

bool BloomFilter::Contains(const std::string& item) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!valid_ || bit_array_.empty()) {
        return false;
    }

    std::string normalized = TrimAndLowercase(item);
    if (normalized.empty()) {
        return false;
    }

    uint32_t h1 = Fnv1a(normalized, 0x811c9dc5);
    uint32_t h2 = Fnv1a(normalized, 0x811c9dc6);

    for (uint32_t i = 0; i < k_; ++i) {
        uint32_t hash = h1 + i * h2;
        uint32_t bitIndex = hash % m_;
        uint32_t byteIndex = bitIndex / 8;
        uint32_t bitOffset = bitIndex % 8;

        if (byteIndex >= bit_array_.size()) {
            return false;
        }

        if ((bit_array_[byteIndex] & (1 << bitOffset)) == 0) {
            return false;
        }
    }

    return true;
}

uint32_t BloomFilter::Fnv1a(const std::string& input, uint32_t seed) {
    uint32_t hash = seed;
    for (char c : input) {
        hash ^= static_cast<uint8_t>(c);
        hash *= 16777619;
    }
    return hash;
}

} // namespace pulse
