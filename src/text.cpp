#include "text.h"
#include <algorithm>
#include <unordered_map>

namespace SwashMoji {
size_t Utf16Length(std::wstring_view value) {
    if constexpr (sizeof(wchar_t) == 2) return value.size();
    return value.size() + std::count_if(value.begin(), value.end(), [](wchar_t unit) {
        return unit > 0xFFFF;
    });
}

bool Utf16Less(std::wstring_view left, std::wstring_view right) {
    if constexpr (sizeof(wchar_t) == 2) return left < right;
    // Supplementary characters start with a surrogate in UTF-16, which sorts
    // before BMP characters at U+E000 and above.
    const auto order = [](wchar_t value) {
        return value >= 0xE000 && value <= 0xFFFF ? value + 0x110000 : value;
    };
    return std::lexicographical_compare(left.begin(), left.end(), right.begin(), right.end(),
                                      [&](wchar_t a, wchar_t b) { return order(a) < order(b); });
}

std::wstring NormalizePhrase(const std::wstring& text) { return JoinWords(SplitWords(Lower(text))); }

bool StartsWith(const std::wstring& word, const std::wstring& prefix) {
    return word.size() >= prefix.size() && word.compare(0, prefix.size(), prefix) == 0;
}

std::wstring NormalizeSearchWord(const std::wstring& word) {
    static const std::unordered_map<std::wstring, std::wstring> forms{
        {L"smiles", L"smile"}, {L"smiled", L"smile"}, {L"smiling", L"smile"},
        {L"grins", L"grin"}, {L"grinned", L"grin"}, {L"grinning", L"grin"},
        {L"laughs", L"laugh"}, {L"laughed", L"laugh"}, {L"laughing", L"laugh"},
        {L"cries", L"cry"}, {L"cried", L"cry"}, {L"crying", L"cry"},
        {L"rolls", L"roll"}, {L"rolled", L"roll"}, {L"rolling", L"roll"},
        {L"blushes", L"blush"}, {L"blushed", L"blush"}, {L"blushing", L"blush"}
    };
    const auto known = forms.find(word);
    if (known != forms.end()) return known->second;
    if (word.size() > 3 && word.back() == L's' && word.compare(word.size() - 2, 2, L"ss") != 0) {
        return word.substr(0, word.size() - 1);
    }
    return word;
}

std::wstring JoinWords(const std::vector<std::wstring>& words) {
    std::wstring result;
    for (const auto& word : words) {
        if (!result.empty()) result += L' ';
        result += word;
    }
    return result;
}

}
