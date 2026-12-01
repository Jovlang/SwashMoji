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
    if (argc != 2) return 2;
    const auto directory = std::filesystem::path(argv[1]);
    std::ifstream emojis(directory / "emojis.txt", std::ios::binary);
    std::ifstream intents(directory / "intent_phrases.tsv", std::ios::binary);
    SwashMoji::Catalog catalog;
    if (!catalog.Load(emojis) || !catalog.LoadIntents(intents)) {
        std::cerr << "Could not read the SwashMoji catalog or intent phrases.\n";
        return 1;
    }

    const SwashMoji::Profile profile;
    std::string request;
    while (std::getline(std::cin, request)) {
        const auto separator = request.find('\t');
        const auto mode = std::string_view(request).substr(0, separator);
        if (separator == std::string::npos || (mode != "emoji" && mode != "letters") ||
            request.size() > 4096 || request.find('\0') != std::string::npos) {
            std::cout << '\n' << std::flush;
            continue;
        }
        const auto bytes = request.substr(separator + 1);
        const auto query = SwashMoji::Utf8ToWide(bytes);
        if (bytes.empty() || !query.empty()) {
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
