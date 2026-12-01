#include "letter_variants.h"
#include "search.h"
#include "storage.h"
#include <cerrno>
#include <fcntl.h>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string_view>
#include <sys/file.h>
#include <unistd.h>

namespace {
using namespace SwashMoji;

class ProfileLock {
public:
    explicit ProfileLock(const std::filesystem::path& directory) {
        if (!directory.is_absolute()) return;
        std::error_code error;
        std::filesystem::create_directories(directory, error);
        if (error) return;
        // The profile files are replaced atomically, so lock the directory itself.
        fd_ = open(directory.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC);
        if (fd_ < 0) return;
        if (flock(fd_, LOCK_EX | LOCK_NB) == 0) return;
        busy_ = errno == EWOULDBLOCK;
        close(fd_);
        fd_ = -1;
    }
    ~ProfileLock() { if (fd_ >= 0) close(fd_); }
    ProfileLock(const ProfileLock&) = delete;
    ProfileLock& operator=(const ProfileLock&) = delete;

    bool Acquired() const { return fd_ >= 0; }
    std::wstring Diagnostic() const {
        return busy_ ? L"Another SwashMoji picker is using the profile. Changes remain in memory."
                     : L"Could not open the SwashMoji profile directory. Changes remain in memory.";
    }

private:
    int fd_{-1};
    bool busy_{};
};

std::string Field(const std::wstring& text) {
    auto field = WideToUtf8(text);
    for (auto& character : field)
        if (character == '\t' || character == '\r' || character == '\n') character = ' ';
    return field;
}

std::string_view TakeField(std::string_view& line) {
    const auto tab = line.find('\t');
    const auto field = line.substr(0, tab);
    line.remove_prefix(tab == std::string_view::npos ? line.size() : tab + 1);
    return field;
}

void WriteResults(const std::vector<SearchResult>& results) {
    bool first = true;
    for (const auto& result : results) {
        if (!first) std::cout << '\t';
        std::cout << (result.id.kind == ResultKind::Emoji ? "emoji" : "combination") << '\t'
                  << Field(result.id.value) << '\t' << Field(result.payload) << '\t' << Field(result.label);
        first = false;
    }
}

bool Record(Profile& profile, const Catalog& catalog, std::string_view fields) {
    const auto mode = TakeField(fields);
    const auto kind = TakeField(fields);
    const auto value = Utf8ToWide(std::string(TakeField(fields)));
    const auto query = Utf8ToWide(std::string(fields));
    if (value.empty() || (!fields.empty() && query.empty())) return false;
    if (mode == "letters") {
        if (kind != "emoji" || !profile.settings.learnQueries || !ValidLetterChoice(value)) return false;
        RecordLetterChoice(profile, value);
    } else {
        if (mode != "emoji" || (kind != "emoji" && kind != "combination")) return false;
        const ResultId id{kind == "emoji" ? ResultKind::Emoji : ResultKind::Combination, value};
        SearchResult resolved;
        if (!ResolveResult(catalog, profile, id, resolved)) return false;
        RecordChoice(profile, id, query);
    }
    return true;
}
}

int main(int argc, char** argv) {
    if (argc != 3) return 2;
    const auto directory = std::filesystem::path(argv[1]);
    std::ifstream emojis(directory / "emojis.txt", std::ios::binary);
    std::ifstream intents(directory / "intent_phrases.tsv", std::ios::binary);
    Catalog catalog;
    if (!catalog.Load(emojis) || !catalog.LoadIntents(intents)) {
        std::cerr << "Could not read the SwashMoji catalog or intent phrases.\n";
        return 1;
    }

    const std::filesystem::path profileDirectory(argv[2]);
    const ProfileLock lock(profileDirectory);
    ProfileStorage storage(profileDirectory);
    auto loaded = lock.Acquired() ? storage.Load(&catalog) : ProfileLoad{};
    auto& profile = loaded.profile;
    auto& diagnostic = loaded.diagnostic;
    if (!lock.Acquired()) diagnostic = lock.Diagnostic();
    const auto save = [&] {
        if (lock.Acquired()) storage.Save(profile, diagnostic);
    };

    RankingPreferences ranking;
    std::map<std::wstring, unsigned int> letterUsage;
    std::vector<std::wstring> letterHistory;
    bool opened = false;
    bool letters = false;
    std::string request;
    while (std::getline(std::cin, request)) {
        if (request.size() <= 4096 && request.find('\0') == std::string::npos) {
            std::string_view fields(request);
            const auto command = TakeField(fields);
            if (command == "open" && (fields == "emoji" || fields == "letters")) {
                opened = true;
                letters = fields == "letters";
                ranking = profile;
                if (letters && profile.settings.learnQueries) {
                    letterUsage = profile.letterUsage;
                    letterHistory = profile.letterHistory;
                }
                std::cout << Field(diagnostic);
            } else if (opened && command == "search") {
                const auto query = Utf8ToWide(std::string(fields));
                if (fields.empty() || !query.empty())
                    WriteResults(letters ? SearchLetterVariants(query, letterUsage, letterHistory,
                                                                 profile.settings.sortByUsage)
                                         : Search(catalog, profile, query, &ranking));
            } else if (opened && command == "sort" && fields.empty()) {
                profile.settings.sortByUsage = !profile.settings.sortByUsage;
                save();
                std::cout << (profile.settings.sortByUsage ? "usage" : "recent") << '\t' << Field(diagnostic);
            } else if (opened && command == "record") {
                if (Record(profile, catalog, fields)) save();
                std::cout << Field(diagnostic);
            }
        }
        std::cout << '\n' << std::flush;
        if (!std::cout) return 1;
    }
    return std::cin.eof() ? 0 : 1;
}
