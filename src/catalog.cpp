#include "catalog.h"
#include "text.h"
#include <algorithm>
#include <limits>

namespace SwashMoji {
const std::vector<LocaleMetadata>& SupportedLocales() {
    static const std::vector<LocaleMetadata> locales{
        {"en", L"English", true}, {"nb", L"Norwegian", false},
        {"de", L"German", false}, {"it", L"Italian", false}, {"fr", L"French", false},
        {"es", L"Spanish", false}};
    return locales;
}

bool DisplayLanguages::Set(const std::vector<std::string>& locales) {
    if (locales.empty() || locales.size() > 2 || (locales.size() == 2 && locales[0] == locales[1])) return false;
    for (const auto& locale : locales) {
        const auto& supported = SupportedLocales();
        if (std::none_of(supported.begin(), supported.end(), [&](const auto& entry) { return locale == entry.code; })) return false;
    }
    locales_ = locales;
    return true;
}

std::wstring FormatEmojiDisplayName(const Emoji& emoji, const DisplayLanguages& languages) {
    const auto& locales = languages.Locales();
    return FormatEmojiDisplayName(emoji, locales[0], locales.size() == 2 ? locales[1] : "");
}

void SetEmojiLocalization(Emoji& emoji, const std::string& locale,
                          const std::wstring& name, const std::wstring& keywords) {
    if (locale.empty()) return;
    LocalizedEmojiName value;
    value.name = name;
    value.keywords = keywords.empty() ? name : keywords;
    value.lowerName = NormalizePhrase(name);
    value.lowerKeywords = NormalizePhrase(value.keywords);
    value.nameWords = SplitWords(value.lowerName);
    value.keywordWords = SplitWords(value.lowerKeywords);
    const auto& locales = SupportedLocales();
    const auto metadata = std::find_if(locales.begin(), locales.end(), [&](const auto& item) { return locale == item.code; });
    if (metadata != locales.end() && metadata->englishInflections) {
        for (const auto& word : value.nameWords) value.normalizedNameWords.push_back(NormalizeSearchWord(word));
        for (const auto& word : value.keywordWords) value.normalizedKeywordWords.push_back(NormalizeSearchWord(word));
    }
    emoji.names[locale] = std::move(value);
}

std::wstring GetEmojiName(const Emoji& emoji, const std::string& locale) {
    const auto found = emoji.names.find(locale);
    return found == emoji.names.end() ? L"" : found->second.name;
}

std::wstring GetBestEmojiName(const Emoji& emoji, const std::vector<std::string>& preferredLocales) {
    for (const auto& locale : preferredLocales) {
        const auto name = GetEmojiName(emoji, locale);
        if (!name.empty()) return name;
    }
    return GetEmojiName(emoji, "en");
}

std::wstring FormatEmojiDisplayName(const Emoji& emoji, const std::string& primary, const std::string& secondary) {
    auto name = GetEmojiName(emoji, primary);
    const auto other = secondary.empty() || secondary == primary ? L"" : GetEmojiName(emoji, secondary);
    if (name.empty()) name = other;
    else if (!other.empty() && name != other) name += kEmojiNameSeparator + other;
    return name.empty() ? GetEmojiName(emoji, "en") : name;
}

namespace {
constexpr size_t kToneWidth = std::wstring_view(L"🏽").size();

int ToneAt(const std::wstring& glyph, size_t index) {
    const auto unit = static_cast<unsigned int>(glyph[index]);
    if constexpr (kToneWidth == 2) {
        if (unit != 0xD83C || index + 1 == glyph.size()) return 0;
        const auto low = static_cast<unsigned int>(glyph[index + 1]);
        return low >= 0xDFFB && low <= 0xDFFF ? static_cast<int>(low - 0xDFFA) : 0;
    }
    return unit >= 0x1F3FB && unit <= 0x1F3FF ? static_cast<int>(unit - 0x1F3FA) : 0;
}
}

int SkinToneIndex(const std::wstring& glyph) {
    for (size_t index = 0; index < glyph.size(); ++index)
        if (const auto tone = ToneAt(glyph, index)) return tone;
    return 0;
}

bool UsesOnlySkinTone(const std::wstring& glyph, int tone) {
    bool found{};
    for (size_t index = 0; index < glyph.size(); ++index) {
        const auto current = ToneAt(glyph, index);
        if (!current) continue;
        if (current != tone) return false;
        found = true;
        index += kToneWidth - 1;
    }
    return found;
}

std::wstring WithoutSkinTone(const std::wstring& glyph) {
    std::wstring result;
    result.reserve(glyph.size());
    for (size_t index = 0; index < glyph.size(); ++index) {
        if (ToneAt(glyph, index)) index += kToneWidth - 1;
        else result.push_back(glyph[index]);
    }
    return result;
}

std::wstring SkinToneFamilyKey(const std::wstring& glyph) {
    std::wstring key = WithoutSkinTone(glyph);
    key.erase(std::remove(key.begin(), key.end(), static_cast<wchar_t>(0xFE0F)), key.end());
    return key;
}

bool Catalog::Load(std::istream& input) {
    entries_.clear();
    glyphIndex_.clear();
    variants_.clear();
    std::string line;
    while (std::getline(input, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (entries_.empty() && line.compare(0, 3, "\xEF\xBB\xBF") == 0) line.erase(0, 3);
        const size_t first = line.find('\t');
        const size_t separator = first == std::string::npos ? line.find(' ') : first;
        if (separator == std::string::npos) continue;
        std::vector<std::string> fields{line.substr(0, separator)};
        size_t start = separator + 1;
        for (;;) {
            const auto end = first == std::string::npos ? std::string::npos : line.find('\t', start);
            fields.push_back(line.substr(start, end == std::string::npos ? end : end - start));
            if (end == std::string::npos) break;
            start = end + 1;
        }
        if (fields.size() > 5 && (fields.size() - 5) % 3 != 0) continue;
        Emoji emoji;
        emoji.glyph = Utf8ToWide(fields[0]);
        if (emoji.glyph.empty() || glyphIndex_.count(emoji.glyph)) continue;
        SetEmojiLocalization(emoji, "en", Utf8ToWide(fields[1]), fields.size() > 2 ? Utf8ToWide(fields[2]) : L"");
        if (fields.size() > 3) SetEmojiLocalization(emoji, "nb", Utf8ToWide(fields[3]),
            fields.size() > 4 ? Utf8ToWide(fields[4]) : L"");
        bool valid = true;
        for (size_t i = 5; i < fields.size(); i += 3) {
            const auto& locale = fields[i];
            if (locale.empty() || locale.size() > 32 || emoji.names.count(locale) ||
                !std::all_of(locale.begin(), locale.end(), [](char c) {
                    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-';
                })) { valid = false; break; }
            SetEmojiLocalization(emoji, locale, Utf8ToWide(fields[i + 1]), Utf8ToWide(fields[i + 2]));
        }
        if (!valid) continue;
        glyphIndex_.emplace(emoji.glyph, entries_.size());
        entries_.push_back(std::move(emoji));
    }

    // Only associate a stripped sequence with a base that actually exists in the
    // catalog. In particular, a standalone skin-tone modifier has no empty base.
    std::map<std::wstring, std::wstring> bases;
    for (const auto& emoji : entries_) {
        if (!SkinToneIndex(emoji.glyph)) bases.emplace(SkinToneFamilyKey(emoji.glyph), emoji.glyph);
    }
    // These multi-person sequences have established single-glyph base forms.
    const std::map<std::wstring, std::wstring> alternateBases{
        {L"👩‍🤝‍👨", L"👫"}, {L"🧑‍❤‍💋‍🧑", L"💏"},
        {L"🧑‍❤‍🧑", L"💑"}, {L"🫱‍🫲", L"🤝"}
    };
    constexpr size_t missing = std::numeric_limits<size_t>::max();
    for (size_t index = 0; index < entries_.size(); ++index) {
        auto& emoji = entries_[index];
        std::wstring key = SkinToneFamilyKey(emoji.glyph);
        const auto alternate = alternateBases.find(key);
        if (!bases.count(key) && alternate != alternateBases.end() && Find(alternate->second)) {
            key = SkinToneFamilyKey(alternate->second);
        }
        emoji.family.value = bases.count(key) ? key : emoji.glyph;
        auto inserted = variants_.try_emplace(emoji.family.value);
        if (inserted.second) inserted.first->second.fill(missing);
        const int tone = SkinToneIndex(emoji.glyph);
        if (!tone || UsesOnlySkinTone(emoji.glyph, tone)) {
            auto& slot = inserted.first->second[tone];
            if (slot == missing) slot = index;
        }
    }
    return !input.bad() && !entries_.empty();
}

const Emoji* Catalog::Find(const std::wstring& glyph) const {
    const auto found = glyphIndex_.find(glyph);
    return found == glyphIndex_.end() ? nullptr : &entries_[found->second];
}

const Emoji* Catalog::FindFamily(const EmojiFamilyId& family) const {
    const auto found = variants_.find(family.value);
    if (found == variants_.end() || found->second[0] == std::numeric_limits<size_t>::max()) return nullptr;
    return &entries_[found->second[0]];
}

bool Catalog::LoadIntents(std::istream& input) {
    if (!input) return false;
    std::vector<std::vector<std::wstring>> pending(entries_.size());
    std::string line;
    while (std::getline(input, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (line.empty() || line[0] == '#') continue;
        const auto tab = line.find('\t');
        if (tab == std::string::npos) return false;
        const auto phrase = NormalizePhrase(Utf8ToWide(line.substr(0, tab)));
        const auto* emoji = Find(Utf8ToWide(line.substr(tab + 1)));
        if (phrase.empty() || !emoji) return false;
        const auto* base = FindFamily(emoji->family);
        if (!base) return false;
        auto& intents = pending[static_cast<size_t>(base - entries_.data())];
        if (std::find(intents.begin(), intents.end(), phrase) == intents.end()) intents.push_back(phrase);
    }
    if (input.bad()) return false;
    for (size_t i = 0; i < entries_.size(); ++i) entries_[i].intents = std::move(pending[i]);
    return true;
}

const Emoji* Catalog::PreferredVariant(const Emoji& emoji, int tone) const {
    if (tone < 1 || tone > 5) return &emoji;
    const auto found = variants_.find(emoji.family.value);
    if (found == variants_.end() || found->second[tone] == std::numeric_limits<size_t>::max()) return &emoji;
    return &entries_[found->second[tone]];
}

}
