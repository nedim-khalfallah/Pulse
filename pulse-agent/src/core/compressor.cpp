#include "compressor.h"
#include <iostream>
#include <zlib.h>

namespace pulse {

Compressor::Compressor(int compression_level)
    : compression_level_(compression_level), last_compression_ratio_(0.0f) {
    if (compression_level_ < 0 || compression_level_ > 9)
        compression_level_ = 6;
}

Compressor::~Compressor() = default;

bool Compressor::Compress(const std::vector<uint8_t>& input,
                          std::vector<uint8_t>& output) {
    if (input.empty()) return false;

    uLong bound = compressBound(static_cast<uLong>(input.size()));
    output.resize(bound);

    int rc = compress2(output.data(), &bound, input.data(),
                       static_cast<uLong>(input.size()), compression_level_);
    if (rc != Z_OK) {
        std::cerr << "[Compressor] compress2 failed: " << rc << "\n";
        return false;
    }
    output.resize(bound);
    last_compression_ratio_ =
        static_cast<float>(output.size()) / static_cast<float>(input.size());
    return true;
}

bool Compressor::Decompress(const std::vector<uint8_t>& input,
                            std::vector<uint8_t>& output) {
    if (input.empty()) return false;

    uLong dest_size = static_cast<uLong>(input.size()) * 4;
    output.resize(dest_size);

    for (int attempt = 0; attempt < 6; ++attempt) {
        uLong cur = dest_size;
        int rc = uncompress(output.data(), &cur, input.data(),
                            static_cast<uLong>(input.size()));
        if (rc == Z_OK) { output.resize(cur); return true; }
        if (rc == Z_BUF_ERROR) { dest_size *= 2; output.resize(dest_size); }
        else { std::cerr << "[Compressor] uncompress failed: " << rc << "\n"; return false; }
    }
    std::cerr << "[Compressor] Decompress: exceeded size attempts\n";
    return false;
}

float Compressor::GetLastCompressionRatio() const {
    return last_compression_ratio_;
}

} // namespace pulse
