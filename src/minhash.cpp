#include "minhash.h"
#include <random>

namespace repost_radar {

MinHasher::MinHasher() {
    // Custom LCG matching the TypeScript implementation for coefficient parity
    uint32_t seed = 42;
    auto lcg = [&]() {
        seed = (1664525 * seed + 1013904223) & 0xffffffff;
        return seed;
    };
    for (size_t i = 0; i < NUM_HASHES; ++i) {
        a_params[i] = lcg() | 1;
        b_params[i] = lcg();
    }
}

void MinHasher::computeSignature(const std::vector<uint32_t>& shingles, Signature& out_sig) const {
    // Initialize minimums to max value
    out_sig.fill(0xFFFFFFFFu);

    if (shingles.empty()) return;

#ifdef __AVX2__
    // Process shingles one by one, updating 128 minimums in parallel using AVX2
    for (uint32_t s : shingles) {
        // We use AVX2 to process 8 hash functions at a time.
        // 128 hashes / 8 = 16 iterations.
        __m256i s_vec = _mm256_set1_epi32(static_cast<int>(s));
        __m256i prime_vec = _mm256_set1_epi32(static_cast<int>(PRIME));

        for (size_t i = 0; i < NUM_HASHES; i += 8) {
            // Load 8 'a' and 'b' parameters
            __m256i a_vec = _mm256_load_si256(reinterpret_cast<const __m256i*>(&a_params[i]));
            __m256i b_vec = _mm256_load_si256(reinterpret_cast<const __m256i*>(&b_params[i]));

            // Fast 32-bit linear hash: (a * s + b)
            __m256i hash_vec = _mm256_add_epi32(_mm256_mullo_epi32(a_vec, s_vec), b_vec);
            
            // Load current minimums
            __m256i min_vec = _mm256_loadu_si256(reinterpret_cast<const __m256i*>(&out_sig[i]));
            
            // Compute new minimums
            __m256i new_min = _mm256_min_epu32(min_vec, hash_vec);
            
            // Store back
            _mm256_storeu_si256(reinterpret_cast<__m256i*>(&out_sig[i]), new_min);
        }
    }
#else
    // Fallback portable implementation for non-AVX2 environments (e.g. Apple Silicon)
    for (uint32_t s : shingles) {
        for (size_t i = 0; i < NUM_HASHES; ++i) {
            uint32_t hash = a_params[i] * s + b_params[i];
            if (hash < out_sig[i]) {
                out_sig[i] = hash;
            }
        }
    }
#endif
}

} // namespace repost_radar
