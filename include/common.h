#pragma once
#include <cstdint>
#include <vector>
#include <string_view>
#include <array>

namespace repost_radar {

static constexpr size_t NUM_HASHES = 128;
static constexpr size_t SHINGLE_SIZE = 3;
static constexpr size_t BANDS = 16;
static constexpr size_t ROWS_PER_BAND = NUM_HASHES / BANDS; // 8
static constexpr uint32_t PRIME = 4294967311u;
static constexpr float SIMILARITY_THRESHOLD = 0.4f;

using Signature = std::array<uint32_t, NUM_HASHES>;

struct Post {
    std::string_view id;
    std::string_view content;
    Signature signature;
};

} // namespace repost_radar
