#pragma once
#include "common.h"
#ifdef __AVX2__
#include <immintrin.h>
#endif

namespace repost_radar {

class MinHasher {
public:
    MinHasher();

    // SIMD Vectorized MinHash generation.
    // Processes 128 hash functions in parallel using AVX2.
    void computeSignature(const std::vector<uint32_t>& shingles, Signature& out_sig) const;

private:
    // Parameters for 128 hash functions (a, b)
    alignas(32) uint32_t a_params[NUM_HASHES];
    alignas(32) uint32_t b_params[NUM_HASHES];
};

} // namespace repost_radar
