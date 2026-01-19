#pragma once

#include <cstdint>
#include <vector>


namespace vetraguard {

// Compressor handles data compression using zlib
class Compressor {
public:
  Compressor(int compression_level = 6);
  ~Compressor();

  // Compress data
  bool Compress(const std::vector<uint8_t> &input,
                std::vector<uint8_t> &output);

  // Decompress data (for testing/verification)
  bool Decompress(const std::vector<uint8_t> &input,
                  std::vector<uint8_t> &output);

  // Get compression ratio of last operation
  float GetLastCompressionRatio() const;

private:
  int compression_level_;
  float last_compression_ratio_;
};

} // namespace vetraguard
