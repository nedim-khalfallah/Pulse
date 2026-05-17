#pragma once
#include <cstdint>
#include <vector>

namespace pulse {

class Compressor {
public:
    explicit Compressor(int compression_level = 6);
    ~Compressor();

    bool  Compress(const std::vector<uint8_t>& input,
                   std::vector<uint8_t>& output);
    bool  Decompress(const std::vector<uint8_t>& input,
                     std::vector<uint8_t>& output);
    float GetLastCompressionRatio() const;

private:
    int   compression_level_;
    float last_compression_ratio_;
};

} // namespace pulse
