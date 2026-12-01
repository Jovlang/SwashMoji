#include "text.h"
#include <unicode/normalizer2.h>
#include <unicode/uchar.h>
#include <unicode/unistr.h>
#include <unicode/utf8.h>
#include <cstdint>
#include <limits>

namespace SwashMoji {
static_assert(sizeof(wchar_t) == 4, "Linux wide strings store Unicode code points");

std::wstring Utf8ToWide(const std::string& value) {
    if (value.size() > static_cast<size_t>(std::numeric_limits<int32_t>::max())) return {};
    std::wstring result;
    const auto length = static_cast<int32_t>(value.size());
    const auto* bytes = reinterpret_cast<const uint8_t*>(value.data());
    for (int32_t offset = 0; offset < length;) {
        UChar32 character;
        U8_NEXT(bytes, offset, length, character);
        if (character < 0) return {};
        result += static_cast<wchar_t>(character);
    }
    return result;
}

namespace {
icu::UnicodeString ToIcu(std::wstring_view text) {
    icu::UnicodeString result;
    for (const auto character : text) {
        const auto scalar = static_cast<uint32_t>(character);
        if (scalar > 0x10FFFF || (scalar >= 0xD800 && scalar <= 0xDFFF)) {
            result.setToBogus();
            break;
        }
        result.append(static_cast<UChar32>(character));
    }
    return result;
}
}

std::string WideToUtf8(const std::wstring& value) {
    const auto utf16 = ToIcu(value);
    if (utf16.isBogus()) return {};
    std::string result;
    return utf16.toUTF8String(result);
}

std::wstring Lower(std::wstring text) {
    UErrorCode status = U_ZERO_ERROR;
    const auto* nfkc = icu::Normalizer2::getNFKCInstance(status);
    if (U_FAILURE(status)) return {};
    const auto utf16 = ToIcu(text);
    if (utf16.isBogus()) return {};
    const auto normalized = nfkc->normalize(utf16, status);
    if (U_FAILURE(status)) return {};
    std::wstring result;
    for (int32_t offset = 0; offset < normalized.length();) {
        const auto character = normalized.char32At(offset);
        result += static_cast<wchar_t>(u_tolower(character));
        offset += U16_LENGTH(character);
    }
    return result;
}

std::vector<std::wstring> SplitWords(const std::wstring& text) {
    std::vector<std::wstring> words;
    const auto isWord = [](wchar_t character) {
        return u_isalpha(character) || u_isdigit(character);
    };
    size_t start = 0;
    while (start < text.size()) {
        while (start < text.size() && !isWord(text[start])) ++start;
        if (start == text.size()) break;
        size_t end = start;
        while (end < text.size() && isWord(text[end])) ++end;
        words.push_back(text.substr(start, end - start));
        start = end;
    }
    return words;
}
}
