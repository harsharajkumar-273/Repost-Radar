#include "shingler.h"
#include <algorithm>
#include <cctype>

namespace repost_radar {

// djb2 hash for speed (converts to lowercase on the fly to match JS normalize)
uint32_t Shingler::fastHash(std::string_view s) {
    uint32_t hash = 5381;
    for (char c : s) {
        hash = ((hash << 5) + hash) + static_cast<uint8_t>(std::tolower(static_cast<unsigned char>(c)));
    }
    return hash;
}

std::vector<uint32_t> Shingler::computeShingles(std::string_view text) {
    std::vector<std::string_view> words;
    words.reserve(text.size() / 5); // Heuristic

    size_t start = 0;
    while (start < text.size()) {
        // Skip non-alphanumeric, but skip URLs completely if found (matches JS regex)
        while (start < text.size() && !std::isalnum(static_cast<unsigned char>(text[start]))) {
            bool is_url = false;
            if (start + 7 <= text.size() && text.compare(start, 7, "http://") == 0) is_url = true;
            else if (start + 8 <= text.size() && text.compare(start, 8, "https://") == 0) is_url = true;

            if (is_url) {
                while (start < text.size() && !std::isspace(static_cast<unsigned char>(text[start]))) {
                    start++;
                }
            } else {
                start++;
            }
        }
        if (start >= text.size()) break;

        size_t end = start;
        while (end < text.size() && (std::isalnum(static_cast<unsigned char>(text[end])) || text[end] == '\'')) {
            end++;
        }

        words.push_back(text.substr(start, end - start));
        start = end;
    }

    if (words.size() < SHINGLE_SIZE) {
        std::vector<uint32_t> fallback;
        for (auto w : words) fallback.push_back(fastHash(w));
        return fallback;
    }

    std::vector<uint32_t> shingles;
    shingles.reserve(words.size() - SHINGLE_SIZE + 1);

    for (size_t i = 0; i <= words.size() - SHINGLE_SIZE; ++i) {
        // Simulates hashing the space-joined trigram "word1 word2 word3" sequentially
        // without allocating any dynamic strings.
        uint32_t hash = 5381;
        for (size_t j = 0; j < SHINGLE_SIZE; ++j) {
            if (j > 0) {
                hash = ((hash << 5) + hash) + ' ';
            }
            for (char c : words[i + j]) {
                hash = ((hash << 5) + hash) + static_cast<uint8_t>(std::tolower(static_cast<unsigned char>(c)));
            }
        }
        shingles.push_back(hash);
    }

    return shingles;
}

} // namespace repost_radar
