cmake_minimum_required(VERSION 3.22.1)
project(kirinki_streamforge_jni LANGUAGES C CXX)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS OFF)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

set(KIRINKI_CPP_DIR "" CACHE PATH "Path to Feanor-Labs/kirinki cpp directory")
if(NOT KIRINKI_CPP_DIR OR NOT EXISTS "${KIRINKI_CPP_DIR}/include/kirinki.h")
    message(FATAL_ERROR "KIRINKI_CPP_DIR must point to Feanor-Labs/kirinki/cpp (containing include/kirinki.h)")
endif()

set(KIRINKI_BUILD_SHARED OFF CACHE BOOL "" FORCE)
set(KIRINKI_BUILD_CLI OFF CACHE BOOL "" FORCE)
set(KIRINKI_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(KIRINKI_ENABLE_WERROR OFF CACHE BOOL "" FORCE)

add_subdirectory("${KIRINKI_CPP_DIR}" "${CMAKE_CURRENT_BINARY_DIR}/kirinki_cpp")

add_library(kirinki_jni SHARED kirinki_jni.c)
set_target_properties(kirinki_jni PROPERTIES
    C_VISIBILITY_PRESET hidden
    CXX_VISIBILITY_PRESET hidden
    VISIBILITY_INLINES_HIDDEN ON
    LINKER_LANGUAGE CXX
)
target_include_directories(kirinki_jni PRIVATE "${KIRINKI_CPP_DIR}/include")
target_compile_options(kirinki_jni PRIVATE
    -Wall
    -Wextra
    $<$<NOT:$<CONFIG:Debug>>:-O3>
)
target_link_libraries(kirinki_jni PRIVATE kirinki)

if(ANDROID)
    find_library(ANDROID_LOG_LIB log)
    if(ANDROID_LOG_LIB)
        target_link_libraries(kirinki_jni PRIVATE "${ANDROID_LOG_LIB}")
    endif()
    target_link_options(kirinki_jni PRIVATE
        -Wl,-soname,libkirinki_jni.so
        -Wl,--gc-sections
        -Wl,-z,max-page-size=16384
        -Wl,--version-script=${CMAKE_CURRENT_LIST_DIR}/exports.map
        -Wl,--no-undefined
    )
endif()
