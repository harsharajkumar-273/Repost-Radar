#include "shingler.h"
#include "minhash.h"
#include "lsh_index.h"
#include <iostream>
#include <chrono>
#include <string>
#include <vector>

using namespace repost_radar;

int main() {
    std::cout << "═══════════════════════════════════════\n";
    std::cout << "  Repost Radar: High-Performance Engine \n";
    std::cout << "═══════════════════════════════════════\n";

    MinHasher hasher;
    LSHIndex index;

    // Simulated data stream
    std::string text1 = "The quick brown fox jumps over the lazy dog";
    std::string text2 = "The quick brown fox jumps over the lazy dog perfectly"; // Near duplicate
    std::string text3 = "This is a completely different sentence for testing purposes";

    auto process = [&](std::string_view id, std::string_view text) {
        auto t0 = std::chrono::high_resolution_clock::now();
        
        // 1. Zero-copy shingling
        auto shingles = Shingler::computeShingles(text);
        
        // 2. SIMD MinHash
        Signature sig;
        hasher.computeSignature(shingles, sig);
        
        // 3. Query candidates
        auto candidates = index.query(sig);
        
        // 4. Index new post
        index.insert(id, sig);

        auto t1 = std::chrono::high_resolution_clock::now();
        auto duration = std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

        std::cout << "Processed [" << id << "] in " << duration << " us. Candidates: " << candidates.size() << "\n";
        for (auto c : candidates) {
            std::cout << "  -> Candidate: " << c << "\n";
        }
    };

    process("post_1", text1);
    process("post_2", text2);
    process("post_3", text3);

    return 0;
}
