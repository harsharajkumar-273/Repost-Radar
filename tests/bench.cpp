#include "shingler.h"
#include "minhash.h"
#include "lsh_index.h"
#include <iostream>
#include <chrono>
#include <vector>
#include <thread>
#include <atomic>

using namespace repost_radar;

int main() {
    const int N = 10000;
    const int num_threads = 4;
    MinHasher hasher;
    LSHIndex index;
    
    std::vector<std::string> corpus;
    for (int i = 0; i < N; ++i) {
        corpus.push_back("This is a test document number " + std::to_string(i) + " with some extra text to simulate real workload.");
    }

    std::vector<std::thread> threads;
    auto t0 = std::chrono::high_resolution_clock::now();

    auto worker = [&](int thread_id) {
        for (int i = thread_id; i < N; i += num_threads) {
            auto shingles = Shingler::computeShingles(corpus[i]);
            Signature sig;
            hasher.computeSignature(shingles, sig);
            index.insert("id_" + std::to_string(i), sig);
        }
    };

    for (int t = 0; t < num_threads; ++t) {
        threads.emplace_back(worker, t);
    }

    for (auto& th : threads) {
        th.join();
    }

    auto t1 = std::chrono::high_resolution_clock::now();
    auto duration = std::chrono::duration_cast<std::chrono::milliseconds>(t1 - t0).count();

    std::cout << "Benchmarked " << N << " documents across " << num_threads << " threads in " << duration << " ms\n";
    std::cout << "Throughput: " << (N * 1000.0 / duration) << " docs/sec\n";

    return 0;
}
