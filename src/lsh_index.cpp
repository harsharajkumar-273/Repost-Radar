#include "lsh_index.h"
#include <algorithm>

namespace repost_radar {

LSHIndex::LSHIndex(size_t initial_capacity) {
    // Shards are already initialized by their constructors
}

uint32_t LSHIndex::hashBand(const uint32_t* band_start) {
    uint32_t h = 1000003;
    for (size_t i = 0; i < ROWS_PER_BAND; ++i) {
        h = ((h * 1000003) ^ band_start[i]) & 0x7fffffff;
    }
    return h;
}

size_t LSHIndex::getShardIdx(size_t band, uint32_t bucketHash) const {
    // Combine band index and bucket hash to select a shard
    return (band * 31 + (bucketHash % NUM_SHARDS)) % (BANDS * NUM_SHARDS);
}

void LSHIndex::insert(std::string_view postId, const Signature& sig) {
    std::string_view stable_id;
    {
        std::lock_guard<std::mutex> lock(registry_mutex);
        auto [it, inserted] = id_registry.insert(std::string(postId));
        stable_id = *it;
    }

    for (size_t b = 0; b < BANDS; ++b) {
        uint32_t bucketHash = hashBand(&sig[b * ROWS_PER_BAND]);
        size_t shardIdx = getShardIdx(b, bucketHash);
        
        Shard& shard = shards[shardIdx];
        std::unique_lock lock(shard.mutex);
        shard.table[bucketHash].push_back(stable_id);
    }
}

std::vector<std::string_view> LSHIndex::query(const Signature& sig) const {
    std::vector<std::string_view> candidates;
    candidates.reserve(128); // Heuristic

    for (size_t b = 0; b < BANDS; ++b) {
        uint32_t bucketHash = hashBand(&sig[b * ROWS_PER_BAND]);
        size_t shardIdx = getShardIdx(b, bucketHash);
        
        const Shard& shard = shards[shardIdx];
        std::shared_lock lock(shard.mutex);
        
        auto it = shard.table.find(bucketHash);
        if (it != shard.table.end()) {
            for (auto id : it->second) {
                candidates.push_back(id);
            }
        }
    }

    // Deduplicate candidates
    std::sort(candidates.begin(), candidates.end());
    candidates.erase(std::unique(candidates.begin(), candidates.end()), candidates.end());
    
    return candidates;
}

} // namespace repost_radar
