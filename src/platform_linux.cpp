#include "platform.h"
#include <cerrno>
#include <cstdio>
#include <fcntl.h>
#include <sys/random.h>
#include <unistd.h>
#include <vector>

namespace SwashMoji::Platform {
std::wstring NewCombinationId() {
    unsigned char bytes[16];
    ssize_t count;
    do {
        count = getrandom(bytes, sizeof(bytes), 0);
    } while (count < 0 && errno == EINTR);
    if (count != sizeof(bytes)) return {};

    bytes[6] = (bytes[6] & 0x0F) | 0x40;
    bytes[8] = (bytes[8] & 0x3F) | 0x80;
    constexpr wchar_t hex[] = L"0123456789ABCDEF";
    std::wstring id = L"{";
    for (size_t index = 0; index < sizeof(bytes); ++index) {
        if (index == 4 || index == 6 || index == 8 || index == 10) id += L'-';
        id += hex[bytes[index] >> 4];
        id += hex[bytes[index] & 0x0F];
    }
    return id + L'}';
}

namespace {
bool Sync(int descriptor) {
    int result;
    do {
        result = fsync(descriptor);
    } while (result < 0 && errno == EINTR);
    return result == 0;
}
}

bool AtomicWrite(const std::filesystem::path& destination, const std::string& bytes) {
    const auto parent = destination.has_parent_path() ? destination.parent_path() : std::filesystem::path(".");
    const auto pattern = destination.string() + ".tmp.XXXXXX";
    std::vector<char> temporary(pattern.begin(), pattern.end());
    temporary.push_back('\0');
    const int directory = open(parent.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (directory < 0) return false;
    const int file = mkostemp(temporary.data(), O_CLOEXEC);
    if (file < 0) {
        close(directory);
        return false;
    }

    size_t offset = 0;
    while (offset < bytes.size()) {
        const auto written = write(file, bytes.data() + offset, bytes.size() - offset);
        if (written < 0 && errno == EINTR) continue;
        if (written <= 0) break;
        offset += static_cast<size_t>(written);
    }
    bool ok = offset == bytes.size() && Sync(file);
    if (close(file) < 0) ok = false;
    if (ok) ok = rename(temporary.data(), destination.c_str()) == 0;
    if (ok) ok = Sync(directory);
    else unlink(temporary.data());
    close(directory);
    return ok;
}
}
