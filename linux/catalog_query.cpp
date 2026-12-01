#include "letter_variants.h"
#include "search.h"
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string_view>

namespace {
std::string Field(const std::wstring& text) {
    auto field = SwashMoji::WideToUtf8(text);
    for (auto& character : field)
        if (character == '\t' || character == '\r' || character == '\n') character = ' ';
    return field;
}
}

int main(int argc, char** argv) {
    if (argc != 3) return 2;
    const std::string_view mode = argv[1];
    if (mode != "emoji" && mode != "letters") return 2;

    SwashMoji::Catalog catalog;
    if (mode == "emoji") {
        const auto directory = std::filesystem::path(argv[2]);
        std::ifstream emojis(directory / "emojis.txt", std::ios::binary);
        std::ifstream intents(directory / "intent_phrases.tsv", std::ios::binary);
        if (!catalog.Load(emojis) || !catalog.LoadIntents(intents)) {
            std::cerr << "Could not read the SwashMoji catalog or intent phrases.\n";
            return 1;
        }
    }

    const SwashMoji::Profile profile;
    std::string request;
    while (std::getline(std::cin, request)) {
        const bool valid = request.size() <= 4096 && request.find('\0') == std::string::npos;
        const auto query = valid ? SwashMoji::Utf8ToWide(request) : std::wstring{};
        if (valid && (request.empty() || !query.empty())) {
            const auto results = mode == "emoji" ? SwashMoji::Search(catalog, profile, query) :
                SwashMoji::SearchLetterVariants(query, profile.letterUsage, profile.letterHistory,
                                                profile.settings.sortByUsage);
            bool first = true;
            for (const auto& result : results) {
                if (!first) std::cout << '\t';
                std::cout << Field(result.payload) << '\t' << Field(result.label);
                first = false;
            }
        }
        std::cout << '\n' << std::flush;
        if (!std::cout) return 1;
    }
    return std::cin.eof() ? 0 : 1;
}
