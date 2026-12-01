#pragma once
#include <filesystem>
#include <string>

namespace SwashMoji::Platform {
std::wstring NewCombinationId();
bool AtomicWrite(const std::filesystem::path& destination, const std::string& bytes);
}
