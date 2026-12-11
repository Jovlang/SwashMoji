# Linux port plan

The picker supports Ubuntu 24.04 LTS with GNOME Shell 46 and Ubuntu 26.04 LTS
with GNOME Shell 50 on Wayland. The GNOME Shell extension owns desktop shortcuts,
target tracking, positioning and input-method submission. The GTK4/libadwaita
picker communicates with it over session D-Bus.
Continue building the picker on the shared C++17 `SwashMojiCore`. Runtime
operation stays offline.

## GNOME Wayland picker

On Ubuntu 24.04 or 26.04 with a supported GNOME Wayland session, install the
build tools and runtime packages if needed. From the repository root, build and
package the extension, catalog and search helper together.

```sh
sudo apt install build-essential cmake ninja-build libicu-dev \
  gjs gir1.2-gtk-4.0 gir1.2-adw-1 gnome-shell
cmake -S . -B build-linux -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build-linux --target swashmoji-gnome-package
gnome-extensions install --force build-linux/swashmoji@jovlang.shell-extension.zip
```

Sign out and back into the Wayland session so GNOME discovers the extension,
then run `gnome-extensions enable swashmoji@jovlang`. Use **Alt+E** to search
emoji across the catalog's six languages. Use **Alt+I** to browse all letter
variants, type a case-sensitive base letter to filter, or type `$` for
currencies. The grid uses 32-pixel tiles and shows up to three rows before scrolling.
Arrow keys move the selection while search keeps focus. Emoji names appear
beneath the grid for the selected result. Press **Enter** or double-click to insert and close.
Press **Ctrl+Enter** to insert and return to the same query and selection.
Use **Shift+Enter** to copy. **Copy instead** appears when insertion is unavailable.
With an empty search, previous choices appear first. **Alt+T** switches between
most recent and most used in both pickers and keeps the current selection.
Most recent is the default. The sort preference and learning survive restarts.

For a standalone copy-only picker, run
`gjs -m build-linux/gnome-extension/picker.js` with optional mode `letters`.
When another picker owns the profile, the standalone picker displays a profile
notice and keeps its choices in memory.

If the picker reports an incomplete installation, rebuild and reinstall the ZIP
from the package target above. The bundle includes the executable search helper,
`emojis.txt`, and `intent_phrases.tsv`.

The extension positions the picker near the text caret inside the target
monitor's work area. It prefers the Shell input method's cursor-location signal.
GNOME 46's private `_cursorRect` is an optional fallback and must describe a
rectangle inside the focused window that changed since the last focus transition.
When a usable caret position is unavailable, placement follows the pointer.
The extension checks the original Wayland window and Shell input context before
submitting. The Shell API reports submission only. The target application
controls delivery and which text field is focused within the window.
[Mutter 46.2 Wayland text input implementation](https://github.com/GNOME/mutter/blob/46.2/src/wayland/meta-wayland-text-input.c).

Run `gnome-extensions disable swashmoji@jovlang` to release the picker shortcuts.

### Open the emoji picker by double-tapping Shift

If you use [keyd](https://github.com/rvaiya/keyd), map two taps of either Shift key
to **F14**. A dedicated key works across keyboard layouts and avoids sending
Alt by itself to an application that uses it to focus its menu. GNOME can
receive the F14 key as `XF86Launch5` or `F14`, depending on XKB options.
Add both names to the picker shortcuts after installing the extension.

```sh
extension_dir="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/swashmoji@jovlang"
gsettings --schemadir "$extension_dir/schemas" set \
  org.gnome.shell.extensions.swashmoji open-emoji "['<Alt>e', 'XF86Launch5', 'F14']"
```

If you've customized `open-emoji`, include your existing shortcuts in that list.
Merge these settings into the keyd configuration that matches your keyboard,
keeping its device IDs and other bindings.

```ini
[global]
oneshot_timeout = 300

[main]
leftshift = overload(shift, oneshot(swashmoji))
rightshift = overload(shift, oneshot(swashmoji))

[swashmoji]
leftshift = overload(shift, f14)
rightshift = overload(shift, f14)
```

Run `sudo keyd reload` after saving. Tap and release Shift twice, with less than
300 ms between the first release and the second press. You can use the same
Shift key twice or alternate between them. Holding Shift while typing still
shifts the keys. The timeout applies to all one-shot layers in that keyd
configuration.

## Current scope

Enabling the extension starts one resident GTK4/libadwaita picker and one
local C++ search helper. The helper loads the catalog and intent phrases once
and keeps the normalized search data in memory. It serves both picker modes
over pipes using `SwashMojiCore`. The picker reuses the undecorated window,
search field and virtualized grid. Dismissal hides the window. Each activation
resets the query, takes a fresh ranking snapshot and selects the first result.
The activation expires after 90 seconds. For each submission the extension
verifies the sender's process, activation ID, and submission sequence, and
checks the payload before restoring focus. See the [insertion notes](docs/insertion.md#gnome-wayland).

The helper uses the shared version 9 profile at
`${XDG_DATA_HOME:-$HOME/.local/share}/SwashMoji/profile.tsv`. It holds an
exclusive lock on the profile directory and uses the shared atomic save and
backup recovery. It records choices after Shell acknowledges submission or the
picker successfully claims the clipboard. Emoji search learns the complete
normalized query within each match class. Letter counts and recency are stored
separately. New choices take effect on the next activation. See
[learning rules](docs/learning.md) and [profile format](docs/profile-format.md).

## Verify with a GTK text field

Run `GDK_BACKEND=wayland GTK_IM_MODULE=wayland gjs -m tests/linux_picker_target.js`
in a Wayland session. The fixture logs window activation, text changes and
clipboard reads to the terminal.

1. Focus the test field and press **Ctrl+J** to replace the clipboard with
   `sentinel`. Press **Ctrl+B** to confirm it.
2. Press **Alt+E**, type `razzo`, then press **Enter**. Check that the picker closes, the test window
   regains focus and the fixture prints `ENTRY=🚀` once. Press **Ctrl+B** and
   check for `CLIP=sentinel`. If you've enabled double Shift, repeat from a
   cleared field using that gesture to open the picker.
3. Press **Alt+I**, type `au`, then press **Down** and **Enter**. The `u`
   replaces `a`. Check for `ENTRY=🚀ú` once and
   `CLIP=sentinel` on the next **Ctrl+B**.
4. Press **Alt+E**, type `bra jobbet`, then press **Shift+Enter**. After the
   picker closes, press **Ctrl+B**. Expect `CLIP=👏` with no additional `ENTRY` log.
5. Press **Ctrl+J**, then **Tab** to focus the noneditable button. Open the
   picker again, type `rocket` and press **Enter** twice, then **Escape**. After returning to
   the test window, **Ctrl+B** should still report `CLIP=sentinel`. Open the
   picker again, type `rocket` and use **Shift+Enter**. Expect `CLIP=🚀` without a text change.
6. Focus and clear the editable field. Use **Ctrl+J** to reset the clipboard to
   `sentinel`. Open the emoji picker, type `razzo`, and press **Ctrl+Enter**.
   Expect one 🚀 in the text field and the picker to regain focus with the same
   query and result. With Ctrl still held, press **Enter** again and expect exactly
   two 🚀. Release Ctrl, press **Escape**, then **Ctrl+B** to confirm the clipboard
   still holds `sentinel`. Repeat with the second `u` result in the letter picker
   to check that the picker retains a non-default selection.

## Native Wayland and XWayland compatibility

Applications in a GNOME Wayland session can use native Wayland or run as X11
clients through XWayland. Direct insertion uses the GNOME Shell input method
and requires a native Wayland client with an active compatible text context.
For XWayland clients, use **Copy instead** or **Shift+Enter**, then paste in the
target application. The picker explains when the target is an XWayland client
and offers explicit copying immediately. Direct insertion leaves the clipboard
untouched.

### ChatGPT desktop

On the user's desktop, ChatGPT started under XWayland by default. In that
configuration the app flickered and SwashMoji could not insert text directly.
Quit the running ChatGPT process, then launch it with the native Wayland flag.

```sh
chatgpt --ozone-platform=wayland
```

The user confirmed that launching with this flag resolved both the flickering
and the insertion failure. The user also confirmed direct insertion in a native
Wayland browser and native GTK apps. Those reports cover the tested clients.

### Verification results

| Client | Display backend | Result |
| --- | --- | --- |
| GTK4 entry in nested Ubuntu 24.04.5, GNOME Shell 46.0, Mutter 46.2, GTK 4.14.5 | Native Wayland | Automated desktop check. The original window regained focus and received `🚀` then `ü` exactly once. The clipboard sentinel survived both insertions. Explicit copy remained available after the picker closed. |
| Browser on the user's desktop | Native Wayland | User confirmed direct insertion. Browser version and clipboard outcome were unreported. |
| ChatGPT desktop | Native Wayland with `--ozone-platform=wayland` | User confirmed direct insertion and stable rendering. |
| ChatGPT desktop | XWayland | User reported direct insertion failure and flickering. |
| Other Qt and Electron clients | Varies | Verify the actual display backend and text input path per client. |

The nested GTK check also confirmed that repeated Enter leaves the clipboard
unchanged when the target has no editable context. Shift+Enter still copies.
The isolated session could not initialize Mutter's XWayland services, so the
automated copy-only check used a native Wayland window with noneditable focus.

With the searchable picker, the nested GTK fixture received `🚀` from
`razzo` and `ú` from the second result for `u`. Both insertions preserved
the clipboard sentinel. Copying the top result for `bra jobbet` produced
`👏` without changing the entry.

The resident picker repeated these flows using the same GTK and catalog
processes. An editable GTK target supplied a caret anchor. A noneditable target
used the pointer fallback.

On GNOME Shell 50.1, a headless GTK run verified repeated emoji insertion with
Ctrl held, repeated insertion of a non-default letter variant, and clipboard
preservation. Switching windows after a commit canceled the picker's focus return.

Continue testing shortcut conflicts, caret placement and multi-monitor behavior
on the reference GNOME Wayland session.

## Shared core

Port and verify the core independently of desktop integration. The Linux
CMake build compiles shared catalog, search, ranking, localization, profile and
picker logic with Linux adapters for Unicode text, atomic writes and combination
IDs. See [Linux build and test commands](CONTRIBUTING.md#build-the-linux-core).

- Separate platform adapters from reusable catalog, search, ranking, learning,
  picker-session state, localization tables, and profile logic. Keep UI
  coordination in the respective application frontend.
- Keep native wide strings at the C++ API boundary. Count persistent limits
  and compare search tie-breaks in UTF-16 order on both platforms. Keep disk
  formats UTF-8.
- Linux uses ICU NFKC, simple Unicode lowercase and character classification.
  Verify compatibility with Windows against existing tests and extend coverage
  for normalization differences found in practice.
  [ICU normalization documentation](https://unicode-org.github.io/icu/userguide/transforms/normalization/).
- Keep atomic replacement and combination-ID generation in the platform
  adapters. Run the shared regression tests on Windows as well as Linux.

**Completion criterion:** shared behavior tests pass on Linux and Windows with
identical catalog identities and representative search/ranking results. Preserve
the multilingual search policy, profile limits, and family identities described
in the existing technical documentation.

## Build the shared Linux picker

Build a native GTK4/libadwaita application linked to the shared C++ core. The
app owns the picker, settings, vocabulary, accessibility and profile writes.
The GNOME Shell extension owns shortcuts, focus and target tracking,
positioning where available, and text submission. Validate emoji
rendering, dependency size and deployment on Ubuntu 24.04's toolkit baseline.

- Implement emoji and letter pickers first, preserving keyboard navigation,
  compact rows, selection, stable session ranking, skin tones, and display
  languages.
- Preserve the letter picker's lack of a placeholder, ordinary status line, or
  reserved footer space. Insertion errors and **Copy instead** remain available.
- Preserve learning controls, separate emoji and letter histories, and immediate
  sort changes that retain selection.
- Add Details, aliases, favorites, saved combinations, languages, settings,
  profile import/export, and translated help.
- Reuse `Emoji::names`, locale metadata, and shared display-name formatting.
  Keep interface language independent of display languages and search scope.
- Include launcher and settings access independent of the extension. Opening
  the picker without an external target supports browsing and explicit copying.

**Completion criterion:** feature and keyboard parity, with explicit platform
exceptions for activation, positioning, focus restoration, and insertion.

## Complete Linux platform services

- Use asynchronous session D-Bus for requests between the GNOME Shell extension
  and the picker. Pass the mode and request ID on activation. Return the selected
  UTF-8 text and report the submission outcome. Catalog, search, ranking,
  learning and profile data stay in the app and C++ core.
- Keep target identity and validation in the desktop integration. Verify bus peer
  ownership, validate payloads, and reject stale or duplicate submissions.
  Clear pending requests on cancellation, timeout, peer exit or backend shutdown.
  Continue testing the keep-open focus round trip in different Wayland clients.
- Preserve insertion failure semantics: retain query and selection, never retry
  partial input automatically, and record a choice only after completed
  submission or explicit copying. Distinguish submission from verified receipt
  by the destination application.
- Implement Linux clipboard ownership and lifetime behavior explicitly, keeping
  copied text available after the picker closes. Direct insertion must leave
  the clipboard untouched.
- Store profiles under `$XDG_DATA_HOME/SwashMoji`, falling back to
  `~/.local/share/SwashMoji`.
- Connect the existing atomic storage and backup recovery to the Linux picker.
  Add single-instance coordination before the frontend writes a real profile.
- Preserve version 9 profile compatibility where possible. Translate existing
  shortcut values at the platform boundary, including the Win/Super modifier.
  Account for compositor-managed shortcut bindings separately from requested
  profile preferences. Introduce a new profile version only when persistent
  semantics require it.
- Preserve combination IDs, exact payloads, and all learning data during profile
  import/export. Do not automatically import Windows directories on Linux.
- Make startup registration a separate per-user Linux setting, outside the
  profile, using the appropriate desktop integration.

**Completion criterion:** isolated storage and platform tests demonstrate safe
recovery, portable profile round-trips, and clear behavior when capabilities or
permissions are unavailable.

## Verify and package

- Add Linux GCC/Clang CI while retaining Windows build and regression checks.
- Port shared tests and add focused coverage for Unicode boundaries,
  normalization parity, profile migration, backups, stable IDs, and filesystem
  failures. Keep desktop tests separate from ordinary CTest runs.
- Use isolated profiles for every test. Never access the user's real profile.
- Run desktop acceptance checks for exact emoji sequences, letter variants,
  keyboard layouts, held modifiers, focus changes, repeated insertion, clipboard
  preservation, mixed DPI, emoji fonts, and accessibility.
- Test representative GTK, Qt, browser and Electron clients on GNOME Wayland.
  Record whether each tested application is native Wayland or XWayland.
- Begin with one distribution package and a defined dependency baseline.
  Evaluate AppImage or Flatpak after desktop integration works; do not assume
  packaging removes compositor or permission limitations.
- Include the catalog, curated phrases, application license, Unicode license,
  and required dependency notices. Preserve deterministic offline catalog
  regeneration.
- Update `README.md`, `CONTRIBUTING.md`, the user guide, relevant technical
  documents, and release evidence with Linux commands and verified limitations.

**Completion criterion:** a reproducible Linux package, passing shared tests on
Windows and Linux, and a published compatibility matrix for the GNOME Wayland
reference session.

## Next milestone

Continue desktop acceptance of profile-backed ranking, and add Linux settings
and vocabulary controls. Keep the verified GNOME Wayland activation, insertion
and explicit-copy behavior throughout the frontend work.
