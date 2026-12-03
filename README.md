# SwashMoji

**The fast Windows emoji picker that learns your vocabulary.**

SwashMoji is a lightweight, native emoji picker built for people who use emoji often and want to find the right one instantly.

Press **Alt+E** and start typing. SwashMoji learns which emoji you actually use and brings your favorites to the front. Press **Alt+T** to switch between recently used and most-used emoji.

Need a letter variant or currency symbol? Press **Alt+I** from any app to browse accented letters and variants such as `ü`, `è`, `æ`, and `ß`. Type a base letter to filter, or `$` for currency symbols, choose with the arrow keys, and press **Enter**. Both views learn from your choices; **Alt+T** switches between recently used and most used here too.

Search naturally across multiple languages — no language switching required. SwashMoji searches every supported language at once, while displaying emoji names in **one or two languages you choose**.

Make the vocabulary yours with **custom aliases, pinned favorites, and reusable emoji combinations**. Turn the words you actually type into the emoji and sequences you actually want.

And because SwashMoji is a **native Windows app**, it launches instantly, stays tiny in the background, and doesn't bring an entire browser engine along for the ride.

**Fast. Personal. Multilingual. Native.**

**SwashMoji — your emoji picker should know your vocabulary.** 🙂🚀

## Download

**[Download SwashMoji for Windows x64](https://github.com/Jovlang/SwashMoji/releases/download/v0.4.1/SwashMoji-portable.zip)** — portable ZIP, no installation required.

Extract all files into one folder, run `SwashMoji.exe`, and press **Alt+E**.
Keep the included data and license files beside the executable.
Use **Settings...** in the tray menu to change `Alt+E` or enable startup with Windows.

See the [v0.4.1 release](https://github.com/Jovlang/SwashMoji/releases/tag/v0.4.1) for release notes and the SHA-256 checksum.
To build from source, follow [CONTRIBUTING.md](CONTRIBUTING.md#build-on-windows).

An experimental [Linux prototype](LINUX.md) is available for GNOME Shell 46 and 50
on Wayland.

## Screenshots

**Your emoji, ready to use.** Browse the compact picker with names in your chosen languages.

![SwashMoji picker with three rows of emoji and English and Norwegian names](docs/screenshots/emoji-picker.png)

**Find the right emoji as you type.** Searching `christ` brings up Christmas-related results.

![Search results for christ, with Christmas tree selected](docs/screenshots/search-christmas.png)

**Search across languages.** Type the Italian `ragazza` while keeping names displayed in English and Norwegian.

![Italian search for ragazza with English and Norwegian result names](docs/screenshots/search-italian.png)

**Make words your own.** Create custom aliases and manage pinned favorites in **My vocabulary**.

![Vocabulary editor mapping the alias fedrelandet to the Norwegian flag](docs/screenshots/vocabulary-editor.png)

**Save a whole sequence.** Build reusable emoji combinations under a short name or trigger.

![Combination editor with deploy selected and a moai and rocket sequence](docs/screenshots/combination-editor.png)

**Your letter variants, ready to use.** Open **Alt+I** with an empty field to browse all variants, ordered by recent use or frequency.

![Letter variant picker with an empty field, three rows of variants, and ü selected](docs/screenshots/letter-variants.png)

**An alternative version of a letter.** Type `u` to see only its variants, ranked using the same usage history. Choose with the arrow keys and press **Enter**.

![Letter variant picker filtered by u, with ü selected in a single row of variants](docs/screenshots/letter-variants-u.png)

## Essential shortcuts

| Key | Action |
| --- | --- |
| `Alt+E` | Open the emoji picker |
| `Alt+I` | Open letter variants (`u` → `ü`) and currency symbols (`$` → `€`) |
| `Alt+T` | Switch recently used / most used in either picker |
| `Enter` | Insert without changing the clipboard |
| `Ctrl+Enter` | Insert and keep the picker open |
| `Shift+Enter` | Copy to the clipboard |
| `Esc` / `F1` | Close / show help |

## Documentation

- [User guide](docs/user-guide.md) – all features, shortcuts, and settings.
- [Search and languages](docs/search.md), [learning](docs/learning.md), and [combinations](docs/combinations.md) – details and rules.
- [Contributing](CONTRIBUTING.md) – building, testing, and technical documentation.
- [Release status](docs/release-validation.md) – verified results and remaining testing.


## Incidental language learning

Because SwashMoji searches all supported languages at once while displaying names in one or two languages of your choice, ordinary emoji searches can also provide a little incidental vocabulary learning. Search for the Norwegian `julenissen`, for example, and 🎅 may show *Babbo Natale · Weihnachtsmann*; search for `fireworks` and 🎆 may show *fuochi d'artificio · Feuerwerk*.

The emoji itself provides a shared visual meaning, so unfamiliar words can often be understood from context without switching languages or looking up a translation. SwashMoji is not intended to be a language-learning app—this is simply a useful side effect of making its multilingual catalog visible.

## License

SwashMoji is licensed under the [GNU General Public License version 3](LICENSE)
(`GPL-3.0-only`).

Search names and keywords are based on Unicode CLDR, under the
[Unicode License v3](third_party/UNICODE_LICENSE.txt).
