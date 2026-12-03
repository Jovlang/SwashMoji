# SwashMoji

**A fast emoji and letter picker for Windows and GNOME Wayland.**

SwashMoji is a lightweight, native emoji picker built for people who use emoji often and want to find the right one instantly.

Press **Alt+E** to search emoji names, keywords, and common phrases across six languages at once. Press **Alt+I** to browse accented letters and variants such as `ü`, `è`, `æ`, and `ß`. Type a base letter to filter, or `$` for currency symbols. Both pickers learn from your choices, and **Alt+T** switches between recently used and most-used results.

## Windows

**[Download SwashMoji for Windows x64](https://github.com/Jovlang/SwashMoji/releases/download/v0.4.1/SwashMoji-portable.zip)** — portable ZIP, no installation required.

Extract all files into one folder, run `SwashMoji.exe`, and press **Alt+E**.
Keep the included data and license files beside the executable.
Use **Settings...** in the tray menu to change `Alt+E` or enable startup with Windows.

Choose **one or two languages** for emoji names and personalize search with **custom aliases, pinned favorites, and reusable emoji combinations**.

See the [v0.4.1 release](https://github.com/Jovlang/SwashMoji/releases/tag/v0.4.1) for release notes and the SHA-256 checksum.
To build from source, follow [CONTRIBUTING.md](CONTRIBUTING.md#build-on-windows).

## GNOME Wayland

SwashMoji runs as a GNOME Shell extension with a GTK picker on **Ubuntu 24.04 LTS (GNOME Shell 46)** and **Ubuntu 26.04 LTS (GNOME Shell 50)**. Build and install the extension from source using the [GNOME setup instructions](LINUX.md#gnome-wayland-picker).

Use the arrow keys to select a result while typing. The picker saves your choices locally and works offline.

Direct insertion with **Enter** has been confirmed in native Wayland GTK apps, a browser, and ChatGPT desktop running in native Wayland mode. For XWayland apps, use **Shift+Enter** or **Copy instead**, then paste. See the [compatibility notes](LINUX.md#native-wayland-and-xwayland-compatibility) for tested setups.

Press **Ctrl+Enter** to insert and keep the picker open with the same query and selection.

### Feature gaps on GNOME

- **Vocabulary management** is available in Windows. The GNOME picker can use aliases, pinned favorites, and saved combinations already in its profile.
- **Language and appearance controls** are available in Windows, including the display and interface language selectors, emoji font and row settings, global skin-tone cycling, and the **Details** variant chooser. GNOME still searches all six catalog languages.
- **Profile and settings controls** are available in Windows, including profile import and export, learning and history controls, and a shortcut settings dialog. On GNOME, enabling the extension starts the picker with the Shell session.
- **Ctrl+click** for keep-open insertion and **F1** help are Windows features.

## Windows screenshots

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

## Windows shortcuts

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

- [Windows user guide](docs/user-guide.md) – features, shortcuts, and settings.
- [GNOME setup and compatibility](LINUX.md#gnome-wayland-picker) – installation and keyboard controls.
- [Search and languages](docs/search.md), [learning](docs/learning.md), and [combinations](docs/combinations.md) – details and rules.
- [Contributing](CONTRIBUTING.md) – building, testing, and technical documentation.
- [Release status](docs/release-validation.md) – verified results and remaining testing.


## Incidental language learning

On Windows, choosing two display languages lets you see their emoji names side by side while searching all six catalog languages. With Italian and German selected, searching for the Norwegian `julenissen` can show 🎅 with *Babbo Natale · Weihnachtsmann*. Searching for `fireworks` can show 🎆 with *fuochi d'artificio · Feuerwerk*.

The emoji gives you a visual clue to unfamiliar words as you search.

## License

SwashMoji is licensed under the [GNU General Public License version 3](LICENSE)
(`GPL-3.0-only`).

Search names and keywords are based on Unicode CLDR, under the
[Unicode License v3](third_party/UNICODE_LICENSE.txt).
