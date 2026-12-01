# Linux port plan

Target Ubuntu 24.04 LTS with GNOME Shell 46 on Wayland first. A GNOME Shell
extension written in GJS provides the primary desktop integration. A native
GTK4/libadwaita picker connects to it over session D-Bus and uses SwashMoji's
existing C++17 core. Preserve the native Windows application, its behavior and
its build workflow. Runtime operation must remain offline.

The first desktop integration prototype lives in `linux/`. It offers one fixed
choice per mode and runs without building the C++ application. Defer KDE Plasma,
X11 sessions, other desktop environments and other GNOME Shell versions.

## Try the prototype

On Ubuntu 24.04 with GNOME 46 on Wayland, install the GJS, GTK4 and libadwaita
introspection packages if needed.

```sh
sudo apt install gjs gir1.2-gtk-4.0 gir1.2-adw-1 gnome-shell
bundle_dir=$(mktemp -d)
gnome-extensions pack --extra-source=picker.js --extra-source=protocol.js \
  --out-dir="$bundle_dir" linux
gnome-extensions install "$bundle_dir/swashmoji@jovlang.shell-extension.zip"
```

Sign out and back into the Wayland session so GNOME discovers the extension,
then run `gnome-extensions enable swashmoji@jovlang`. Open a native GTK text field
and use **Alt+E** for 🚀 or **Alt+I** for ü. Select the choice with Enter or a
click. **Copy instead** or **Shift+Enter** copies explicitly. To try the picker
without the extension, run `gjs -m linux/picker.js` for emoji or
`gjs -m linux/picker.js letters` for letters.

The picker places its window near the pointer within the target monitor's work
area. The extension checks the original Wayland window and Shell input context
before submitting. The Shell API reports submission only. The target application
controls delivery and which text field is focused within the window.
[Mutter 46.2 Wayland text input implementation](https://github.com/GNOME/mutter/blob/46.2/src/wayland/meta-wayland-text-input.c).

Run `gnome-extensions disable swashmoji@jovlang` to release both shortcuts.

## Prototype scope

The prototype uses a GTK4/libadwaita picker implemented with GJS. Each shortcut
launches a local picker process with a single-use request that expires after
90 seconds. Submissions are restricted to the launched process and the choice
for that mode. There is no profile access. The catalog, search, learning, and
production picker are later milestones.

## Verify with a GTK text field

Run `GDK_BACKEND=wayland GTK_IM_MODULE=wayland gjs -m tests/linux_picker_target.js`
in the Wayland session. The fixture logs window activation, text changes and
clipboard reads to the terminal.

1. Focus the test field and press **Ctrl+J** to replace the clipboard with
   `sentinel`. Press **Ctrl+B** to confirm it.
2. Press **Alt+E**, then **Enter**. Check that the picker closes, the test window
   regains focus and the fixture prints `ENTRY=🚀` once. Press **Ctrl+B** and
   check for `CLIP=sentinel`.
3. Press **Alt+I**, then **Enter**. Check for `ENTRY=🚀ü` once and
   `CLIP=sentinel` on the next **Ctrl+B**.
4. Press **Alt+E**, then **Shift+Enter**. After the picker closes, press
   **Ctrl+B**. Expect `CLIP=🚀` with no additional `ENTRY` log.

### Verification results

Nested Wayland on Ubuntu 24.04.5 LTS with GNOME Shell 46.0, Mutter 46.2 and
GTK 4.14.5. The picker opened on the test monitor for both shortcuts.

| Client | Direct insertion | Explicit copy |
| --- | --- | --- |
| Native Wayland GTK4 entry | Original window regained focus. Received `🚀` and then `ü` exactly once each. The clipboard still held `sentinel` after each insertion. | The clipboard returned `🚀` after the picker closed. The entry still contained `🚀ü`. |
| Qt Wayland, XWayland, browsers and Electron | Unverified | Unverified |

A full login session, placement across multiple monitors and shortcut conflicts
still need verification.

## 1. Prove GNOME activation and insertion

- Register `Alt+E` and `Alt+I` in the extension for emoji and letter modes.
  Check conflicts and unregister the bindings on disable. Capture the original
  external window and available input context before opening the picker. Use
  caret position where reliable and test a monitor-aware positioning fallback.
- Open the GTK picker with one test emoji. Send the selection back over D-Bus,
  restore focus and revalidate the original window and active input context
  before committing text through GNOME Shell's input method. Cancel on a lost
  target or intervening user focus change. Verify the Shell 46 APIs on Ubuntu
  before building the full picker.
- Record exact OS, Shell and application versions, client backend, input
  method, placement, focus restoration, exact text received and clipboard
  outcome. Start with native GTK Wayland text fields.

| Client on GNOME Wayland | Initial direct insertion expectations |
| --- | --- |
| Native GTK on Wayland | First acceptance target. Verify representative text controls. |
| Qt on Wayland | Compatibility depends on the Qt version, backend and IM configuration. Clients that bypass the Shell input context cannot receive this commit. Direct insertion is outside the initial guarantee. |
| X11 apps under XWayland | X11 clients may use a toolkit IM module or XIM instead of the Shell's Wayland text-input path. Direct insertion is outside the initial guarantee. |
| Browser and Electron | Verify the actual display backend and input path for each tested application. |

When insertion is unavailable, retain the query and selection, explain the
outcome and offer **Copy instead** for manual paste. Direct insertion leaves
the clipboard untouched.

**Completion criterion:** on the reference session, the shortcut opens the
picker and the selected Unicode text reaches the original supported field
exactly once with the clipboard intact. Publish the compatibility matrix with
separate results for direct insertion, explicit copy and unverified cases.

## 2. Make SwashMojiCore portable

The current CMake configuration rejects Linux and includes Windows adapters in
`SwashMojiCore`. Unicode normalization, profile writes, localization UI helpers,
and combination-ID generation also contain Windows dependencies. Reuse
`src/catalog.cpp`, `src/search.cpp`, `src/ranking.h`, `src/personalization.cpp`
and `src/picker.cpp`. Isolate platform calls in `src/text.cpp`,
`src/storage.cpp` and combination-ID generation.

- Separate platform adapters from reusable catalog, search, ranking, learning,
  picker-session state, localization tables, and profile logic. Keep UI
  coordination in the respective application frontend.
- Resolve Unicode representation explicitly. Linux `wchar_t` is typically
  32-bit, while existing code assumes UTF-16 in several places. Prefer explicit
  UTF-16 internally, preserving current length limits and conversions at Windows
  API boundaries. Keep disk formats UTF-8.
- Evaluate ICU for NFKC normalization, invariant lowercase conversion, and
  Unicode character classification. Verify compatibility against existing
  Windows behavior; do not substitute case folding without reviewing its effect
  on search and persisted normalized keys. See the
  [ICU normalization documentation](https://unicode-org.github.io/icu/userguide/transforms/normalization/).
- Abstract atomic file replacement and stable combination-ID generation.
- Split CMake targets into shared code, Windows adapters/frontend, and Linux
  adapters/frontend. Preserve the existing Windows build workflow.

**Completion criterion:** shared behavior tests pass on Linux and Windows with
identical catalog identities and representative search/ranking results. Preserve
the multilingual search policy, profile limits, and family identities described
in the existing technical documentation.

## 3. Build the Linux picker

Build a native GTK4/libadwaita application linked to the shared C++ core. The
app owns the picker, settings, vocabulary, accessibility and profile writes.
The GJS extension owns desktop shortcuts, focus and target tracking, window
positioning where available, and input-method submission. Validate emoji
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

## 4. Add Linux platform services

- Use an asynchronous session D-Bus interface between the extension and the
  single-instance picker. The extension opens the picker with a mode and
  request ID. The app replies with the selected UTF-8 text or cancellation.
  The extension reports the submission outcome. Catalog, search, ranking,
  learning and profile data stay in the app and C++ core.
- Keep target identity and validation in the extension. Verify bus peer
  ownership, validate payloads, and reject stale or duplicate submissions.
  Clear pending requests on cancellation, timeout, peer exit or extension
  disable. Revalidate focus for each keep-open insertion and test the focus
  round trip before claiming parity. Keep the Win32 key-event adapter separate
  from GNOME text submission.
- Preserve insertion failure semantics: retain query and selection, never retry
  partial input automatically, and record a choice only after completed
  submission or explicit copying. Distinguish submission from verified receipt
  by the destination application.
- Implement Linux clipboard ownership and lifetime behavior explicitly, keeping
  copied text available after the picker closes. Direct insertion must leave
  the clipboard untouched.
- Store profiles under `$XDG_DATA_HOME/SwashMoji`, falling back to
  `~/.local/share/SwashMoji`.
- Implement same-directory temporary writes, file synchronization, atomic rename,
  directory synchronization, backup recovery, and single-instance coordination.
  Preserve unsupported-version protection and failed-write diagnostics.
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

## 5. Verify and package

- Add Linux GCC/Clang CI while retaining Windows build and regression checks.
- Port shared tests and add focused coverage for Unicode boundaries,
  normalization parity, profile migration, backups, stable IDs, and filesystem
  failures. Keep desktop tests separate from ordinary CTest runs.
- Use isolated profiles for every test. Never access the user's real profile.
- Run desktop acceptance checks for exact emoji sequences, letter variants,
  keyboard layouts, held modifiers, focus changes, repeated insertion, clipboard
  preservation, mixed DPI, emoji fonts, and accessibility.
- Test representative native, browser, and Electron applications on the GNOME 46
  Wayland reference session. Include Qt and XWayland cases to document limits. Record denied or unavailable integration as
  unverified or unsupported rather than passed.
- Begin with one distribution package and a defined dependency baseline.
  Evaluate AppImage or Flatpak after desktop integration works; do not assume
  packaging removes compositor or permission limitations.
- Include the catalog, curated phrases, application license, Unicode license,
  and required dependency notices. Preserve deterministic offline catalog
  regeneration.
- Update `README.md`, `CONTRIBUTING.md`, the user guide, relevant technical
  documents, and release evidence with Linux commands and verified limitations.

**Completion criterion:** a reproducible Linux package, passing shared tests on
both platforms, and a published acceptance matrix for the GNOME Wayland reference platform.

## First implementation milestone

Deliver the GJS shortcut, one-choice GTK picker, D-Bus round trip and
clipboard-preserving input-method submission prototype on Ubuntu 24.04 /
GNOME 46 / Wayland. Record exact delivery, focus restoration, explicit copy
and compatibility results before implementing the full picker.
