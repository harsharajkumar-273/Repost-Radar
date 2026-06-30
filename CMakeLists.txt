cmake_minimum_required(VERSION 3.16)
project(repost_radar_engine CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_BUILD_TYPE Release)

# Enable SIMD instructions (AVX2/AVX-512)
if(MSVC)
    add_compile_options(/arch:AVX2)
else()
    add_compile_options(-mavx2 -march=native -O3)
endif()

# Find threads
find_package(Threads REQUIRED)

include_directories(include)

add_executable(repost_radar_engine
    src/main.cpp
    src/shingler.cpp
    src/minhash.cpp
    src/lsh_index.cpp
)

target_link_libraries(repost_radar_engine PRIVATE Threads::Threads)

add_executable(bench_repost tests/bench.cpp src/shingler.cpp src/minhash.cpp src/lsh_index.cpp)
target_link_libraries(bench_repost PRIVATE Threads::Threads)
