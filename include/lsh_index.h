#pragma once
#include "common.h"
#include <vector>
#include <mutex>
#include <unordered_map>
#include <unordered_set>
#include <string>
#include <shared_mutex>
#include <atomic>

namespace repost_radar {

// Concurrent, Slab-allocated LSH Index
class LSHIndex {
public:
    LSHIndex(size_t initial_capacity = 1000000);

    void insert(std::string_view postId, const Signature& sig);
    std::vector<std::string_view> query(const Signature& sig) const;

private:
    struct Bucket {
        std::vector<std::string_view> postIds;
    };

    // Sharded hash map to reduce contention
    static constexpr size_t NUM_SHARDS = 128;
    
    struct Shard {
        mutable std::shared_mutex mutex;
        // bucket_hash -> list of post IDs
        std::unordered_map<uint32_t, std::vector<std::string_view>> table;
    };

    std::array<Shard, BANDS * NUM_SHARDS> shards;

    // Central registry to manage lifetime of post ID strings
    std::unordered_set<std::string> id_registry;
    mutable std::mutex registry_mutex;

    static uint32_t hashBand(const uint32_t* band_start);
    size_t getShardIdx(size_t band, uint32_t bucketHash) const;
};

} // namespace repost_radar
