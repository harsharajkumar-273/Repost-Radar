#pragma once
#include "common.h"
#include <vector>
#include <string_view>

namespace repost_radar {

class Shingler {
public:
    // Zero-copy tokenizer: returns a vector of hash values for shingles.
    // Does not allocate memory for the shingles themselves.
    static std::vector<uint32_t> computeShingles(std::string_view text);

private:
    static uint32_t fastHash(std::string_view s);
};

} // namespace repost_radar
