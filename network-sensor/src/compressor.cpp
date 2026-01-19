#include "compressor.h"
#include <iostream>
#include <zlib.h>


namespace vetraguard {

Compressor::Compressor(int compression_level)
    : compression_level_(compression_level), last_compression_ratio_(0.0f) {
  // Validate compression level
  if (compression_level_ < 0 || compression_level_ > 9) {
    compression_level_ = 6; // Default
  }
}

Compressor::~Compressor() = default;

bool Compressor::Compress(const std::vector<uint8_t> &input,
                          std::vector<uint8_t> &output) {
  if (input.empty()) {
    return false;
  }

  // Estimate compressed size (worst case: slightly larger than input)
  uLong compressed_size = compressBound(static_cast<uLong>(input.size()));
  output.resize(compressed_size);

  // Compress
  int result = compress2(output.data(), &compressed_size, input.data(),
                         static_cast<uLong>(input.size()), compression_level_);

  if (result != Z_OK) {
    std::cerr << "Compression failed with error code: " << result << std::endl;
    return false;
  }

  // Resize to actual compressed size
  output.resize(compressed_size);

  // Calculate compression ratio
  last_compression_ratio_ =
      static_cast<float>(output.size()) / static_cast<float>(input.size());

  return true;
}

bool Compressor::Decompress(const std::vector<uint8_t> &input,
                            std::vector<uint8_t> &output) {
  if (input.empty()) {
    return false;
  }

  // Start with estimated size (2x compressed size)
  uLong decompressed_size = input.size() * 2;
  output.resize(decompressed_size);

  // Try decompression, increase buffer if needed
  int result;
  int attempts = 0;
  const int max_attempts = 5;

  while (attempts < max_attempts) {
    uLong current_size = decompressed_size;
    result = uncompress(output.data(), &current_size, input.data(),
                        static_cast<uLong>(input.size()));

    if (result == Z_OK) {
      output.resize(current_size);
      return true;
    }

    if (result == Z_BUF_ERROR) {
      // Buffer too small, try doubling
      decompressed_size *= 2;
      output.resize(decompressed_size);
      attempts++;
    } else {
      std::cerr << "Decompression failed with error code: " << result
                << std::endl;
      return false;
    }
  }

  std::cerr << "Decompression failed: exceeded max size attempts" << std::endl;
  return false;
}

float Compressor::GetLastCompressionRatio() const {
  return last_compression_ratio_;
}

} // namespace vetraguard
