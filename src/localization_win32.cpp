#include "localization.h"
#include <iterator>
#include <cwctype>

namespace SwashMoji {
namespace {
std::wstring StripMnemonic(std::wstring text) {
    std::wstring result;
    for (size_t p = 0; p < text.size(); ++p) {
        if (text[p] != L'&') result += text[p];
        else if (p + 1 < text.size() && text[p + 1] == L'&') { result += L'&'; ++p; }
    }
    return result;
}
std::wstring PreserveMnemonic(const std::wstring& original, const std::wstring& translated) {
    wchar_t key{};
    for (size_t p = 0; p + 1 < original.size(); ++p) {
        if (original[p] != L'&') continue;
        if (original[p + 1] == L'&') { ++p; continue; }
        key = original[p + 1]; break;
    }
    std::wstring result;
    bool assigned = false;
    for (const auto character : translated) {
        if (key && !assigned && towlower(character) == towlower(key)) {
            result += L'&'; assigned = true;
        }
        if (character == L'&') result += L'&';
        result += character;
    }
    if (key && !assigned) { result += L" (&"; result += key; result += L')'; }
    return result;
}
BOOL CALLBACK LocalizeChild(HWND child, LPARAM parameter) {
    const auto* locale = reinterpret_cast<const std::string*>(parameter);
    // Translate labels only. Edit/list contents can contain personal vocabulary
    // that happens to equal a translation key.
    wchar_t className[32]{};
    GetClassNameW(child, className, static_cast<int>(std::size(className)));
    if (_wcsicmp(className, L"STATIC") && _wcsicmp(className, L"BUTTON")) return TRUE;
    wchar_t text[1024]{};
    GetWindowTextW(child, text, static_cast<int>(std::size(text)));
    if (!*text) return TRUE;
    auto translated = UiText(*locale, StripMnemonic(text).c_str());
    if (translated != StripMnemonic(text)) SetWindowTextW(child, PreserveMnemonic(text, translated).c_str());
    return TRUE;
}
}

void LocalizeDialog(HWND dialog, const std::string& locale) {
    wchar_t title[1024]{};
    GetWindowTextW(dialog, title, static_cast<int>(std::size(title)));
    const auto localized = UiText(locale, title);
    SetWindowTextW(dialog, localized.c_str());
    EnumChildWindows(dialog, LocalizeChild, reinterpret_cast<LPARAM>(&locale));
}
}
