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
currencies. The grid reserves three rows of 32-pixel tiles so the picker stays in place
while you type, even when no results match.
Arrow keys move the selection while search keeps focus. Emoji names appear
beneath the grid for the selected result. Press **Enter** or click a result to insert and close.
Press **Ctrl+Enter** or **Ctrl+click** a result to insert and return to the same query and selection.
Use **Shift+Enter** to copy. **Copy instead** (Alt+C) appears when insertion is unavailable.
**Alt+Enter** has no action in either mode.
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
7. Repeat step 6 with **Ctrl+click** on the second letter tile, then press
   **Alt+Enter**. Expect one insertion and no additional text. A single click
   on another tile should insert it once and close the picker.
8. Repeat step 5 with **Alt+C** when **Copy instead** appears. Confirm the
   copied text remains available after dismissal.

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

On December 15, 2026, an isolated GNOME Shell 50.1 Wayland session delivered
eight copies of 🏃🏻‍♀️‍➡️ (80 UTF-16 units) per submission to the GTK fixture.
Ctrl+Enter followed by Enter produced exactly two sequences and preserved the
clipboard sentinel. Alt+C copied a letter with noneditable focus. A separate
instrumented run delivered `ú` with Ctrl+click and `úú` after Ctrl+Enter.
The synthetic pointer test required a delay between Ctrl press and click.
A shortened activation timeout also allowed explicit copying after expiry.
These checks have not been repeated on Shell 46.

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

## Windows feature parity roadmap

Use the [Windows user guide](docs/user-guide.md) as the behavior checklist for
both supported GNOME Wayland releases. Match user actions, saved data and
recovery behavior. Use GNOME controls for tray and startup functions. Track
XWayland direct insertion separately from native Wayland acceptance. Other
desktops need their own activation and insertion adapters.

Keep the [resident picker and helper](#current-scope). The helper owns the
profile lock, validation and writes. GTK owns drafts and presentation. Shell
owns global bindings, target identity, positioning and submission. Keep profile
contents out of Shell. Build in the following order, with desktop tests in
each phase. Phases 3 and 4 can proceed independently after phase 2.

### 1. Close input gaps first

- Implemented exact Enter modifier handling, single-click insertion,
  Ctrl+click through the Ctrl+Enter path and Alt+C recovery. Reserve Alt+Enter
  until Details is available and keep it inactive in letter mode.
- The picker and Shell now accept combinations up to 512 UTF-16 units.
  Keep the control-character, single-letter, sender, request and sequence checks.
  Run the GJS protocol and Python catalog tests alongside desktop checks.
- Exercise cancellation, expiry, duplicate submission, peer exit and focus
  changes during keep-open. Preserve query and selection on failure. Never
  retry partial input automatically or silently paste.

**Pass when** the [GTK fixture](#verify-with-a-gtk-text-field) receives each
intended payload exactly once, direct input preserves the clipboard, and copied
text survives dismissal. Count one choice per acknowledged submission or
successful explicit copy. Check actual receipt separately from Shell's reply.

### 2. Add settings and language controls

- Extend the helper commands in `linux/catalog_query.cpp` to read settings and
  apply validated edits. Use lossless framing for editable strings and paths.
  The current result formatter replaces tabs and line breaks. Test malformed
  requests, stale search responses, lock contention and save errors.
- Provide a GNOME menu for opening either picker, Settings, Languages,
  My vocabulary, sorting and learning. Route launcher requests to the resident
  instance. Without Shell, offer settings, browsing and explicit copy.
- Implement one or two distinct display languages and independent interface
  language selection. Reuse shared locale metadata, name formatting and
  translations. Add localized Linux messages and F1 help for all six languages.
  Preserve authored text and English fallback.
- Expose **Learn from searches**, current sort and confirmed history clearing.
  Refresh ranking snapshots on activation and after clearing history. Keep
  repeated choices stable and preserve selection on explicit sort changes.

**Pass when** Save survives restart, Close discards drafts, and a Norwegian
query can show Italian and German names with French controls. Verify fuzzy
matching follows display preferences. Test learning off and clearing both
histories against [learning rules](docs/learning.md), retaining personal
vocabulary, favorites and preferences.

### 3. Complete picker navigation and appearance

- Match [selection behavior](docs/selection.md) for Tab traversal, arrows,
  Ctrl+arrows, paging, Home/End and text editing, including Ctrl+Backspace
  and undo. Support one to three adaptive rows (Alt+1–3), installed emoji
  fonts (Alt+F), selected names (Alt+S) and brief change feedback.
- Add global tone cycling (Alt+K), the result menu and Details (Alt+D or
  Alt+Enter). Preview valid variants including mixed tones. A single variant
  needs only Close. Consume **Use once** only after successful insertion or
  copy. Preserve the family identity and global preference.
- Keep letter mode free of placeholder, ordinary footer space and emoji
  actions. Preserve error recovery, case, currency filtering and Alt+T.

**Pass when** deterministic grids with 1, 10, 11 and 31 results resize and
navigate correctly. Retain selection across appearance changes. Check Cancel,
failed and successful one-time choices, and Alt+S isolation in letter mode.

### 4. Make personal vocabulary editable

- Add a resizable GTK vocabulary window with multilingual target search,
  alias creation, editing and deletion, Alt+A, **Teach this phrase** for empty
  results, Alt+P and favorite reordering/removal. Use shared validation for
  [alias conflicts](docs/search.md) and the ten-pin limit.
- Add the [combination editor](docs/combinations.md) with ordered tiles,
  explicit variants, add/remove/reorder and draft cancellation. Apply edits
  through core operations and refresh affected results by stable ID.

**Pass when** an alias, reordered pins and a combination survive restart.
Reject 1 and 9 entries, accept 2 and 8. Editing retains the ID, tone changes
leave exact payloads intact, and deletion clears dependent personalization.
Verify a repeated combination counts as one result per successful action.

### 5. Complete activation and portable profiles

- Add shortcut capture, reset and conflict reporting. Map Win to Super,
  reserve Alt+I and preserve extra GSettings accelerators such as F14.
  Distinguish requested and active bindings. Test conflicts and rollback on
  both Shell versions. Keep settings reachable if registration fails.
- Use extension enablement for session startup and disablement for exit.
  Explain these controls in Settings. Keep machine state outside the profile.
- Export a portable [version 9 profile](docs/profile-format.md). Validate
  imports in isolation, confirm replacement, check shortcut availability,
  then commit through atomic save and backup. Restore previous bindings and
  state on failed import. Never scan Windows directories on Linux.

**Pass when** Windows → Linux → Windows preserves supported settings, exact
sequences, IDs and learning. Test older profiles, corrupt input, future
versions, backup recovery, unwritable storage and occupied shortcuts. Verify
failed imports leave the working profile and shortcut intact.

### 6. Verify and package

- Run [Linux GCC and Clang builds and Windows checks](CONTRIBUTING.md) in CI.
  Extend `tests/linux_catalog_test.py` and shared CTest suites alongside each
  phase. Include Unicode boundaries, normalization and migration fixtures.
  Use isolated XDG directories and Windows profiles for every test.
- Keep interactive checks separate. On GNOME 46 and 50 record client version,
  backend, exact received text, clipboard, focus return and recovery for GTK,
  Qt, browsers and Electron. Test keyboard layouts, held modifiers, screen
  readers, font fallback, mixed scaling and caret/pointer placement.
- For XWayland verify explicit copy and manual paste. Keep direct insertion
  listed as a gap until a reliable path passes the same receipt and clipboard
  checks. Record unsupported clients and untested combinations separately.
- Produce one reproducible Ubuntu package with the extension, compiled schemas,
  picker, helper, catalog, phrases, licenses and dependency notices. Test clean
  install, offline use, upgrade and removal with profile retention.

**Release gate** Publish the results in the [compatibility matrix](#verification-results)
and [release validation](docs/release-validation.md). Update the README feature
gaps, setup instructions and user guide against verified behavior. Keep any
remaining exceptions visible when describing parity.

### Check typing and window stability

After building the GNOME package, run the standalone GTK check with Xvfb and
xdotool. It uses a temporary profile and checks focus and geometry in both modes.
Use the Wayland fixture above to verify Shell focus and insertion separately.

```sh
timeout 30 xvfb-run -a dbus-run-session -- bash tests/linux_picker_typing.sh
```
