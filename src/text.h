#pragma once
#include <string>
#include <string_view>
#include <vector>

namespace SwashMoji {
// Wide strings use the platform representation. Persistent limits count UTF-16 code units.
size_t Utf16Length(std::wstring_view value);
bool Utf16Less(std::wstring_view left, std::wstring_view right);
std::wstring Utf8ToWide(const std::string& value);
std::string WideToUtf8(const std::wstring& value);
std::wstring Lower(std::wstring text);
std::wstring NormalizePhrase(const std::wstring& text);
std::vector<std::wstring> SplitWords(const std::wstring& text);
bool StartsWith(const std::wstring& word, const std::wstring& prefix);
std::wstring NormalizeSearchWord(const std::wstring& word);
std::wstring JoinWords(const std::vector<std::wstring>& words);
}
