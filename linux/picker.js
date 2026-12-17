import Adw from 'gi://Adw?version=1';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Gtk from 'gi://Gtk?version=4.0';
import {validMode, validPayload, INTERFACE, PATH} from './protocol.js';

const resident = ARGV[0] === '--resident';
const service = resident ? ARGV[1] : null;
const standaloneMode = ARGV[0] ?? 'emoji';
if (resident ? ARGV.length !== 2 || !service.startsWith(':') :
    ARGV.length > 1 || !validMode(standaloneMode))
    throw new Error('Usage: gjs -m picker.js [emoji|letters]');

const errors = {
    expired: 'The insertion request expired. You can still copy the selection.',
    focus: 'The original text field could not be confirmed.',
    unavailable: 'The original window had no supported text input context.',
    xwayland: 'This application is running through XWayland. Copy the selection to paste it.',
    'submitted-no-return': 'Text was submitted. Close and reopen the picker to insert again.',
    unknown: 'Check the destination before pasting. The insertion outcome is unknown.',
};

const columns = 10;
const maxRows = 3;
const cellSize = 32;

const app = new Adw.Application({
    application_id: 'org.swashmoji.Picker',
    flags: Gio.ApplicationFlags.NON_UNIQUE,
});

app.connect('activate', () => {
    const content = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL, spacing: 4,
        margin_top: 5, margin_bottom: 5, margin_start: 5, margin_end: 5,
    });
    const window = new Adw.ApplicationWindow({
        application: app, title: 'SwashMoji', decorated: false, resizable: false,
        // Override libadwaita's minimum; the grid reserves three rows even during a search.
        width_request: columns * cellSize + 10, height_request: 1,
        default_width: columns * cellSize + 10, default_height: 1,
    });
    window.set_content(content);
    window.add_css_class('swashmoji-palette');

    const style = new Gtk.CssProvider();
    style.load_from_string(`
        window.swashmoji-palette {
            border: 1px solid alpha(@window_fg_color, 0.18);
            border-radius: 8px;
        }
        .swashmoji-palette entry {
            min-height: 24px;
            padding: 0 6px;
            border-radius: 5px;
        }
        .swashmoji-palette gridview {
            background: transparent;
        }
        .swashmoji-palette gridview > child {
            padding: 0;
            border-radius: 5px;
        }
        .swashmoji-palette gridview > child:hover {
            background-color: alpha(@window_fg_color, 0.10);
        }
        .swashmoji-palette gridview > child:selected {
            background-color: alpha(@accent_bg_color, 0.28);
            color: @window_fg_color;
        }
        .swashmoji-glyph { font-size: 22px; }
    `);
    Gtk.StyleContext.add_provider_for_display(window.get_display(), style,
        Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

    const entry = new Gtk.Entry();
    const model = Gtk.StringList.new([]);
    const selection = new Gtk.SingleSelection({model});
    const factory = new Gtk.SignalListItemFactory();
    factory.connect('setup', (_factory, item) => {
        const glyph = new Gtk.Label({width_request: cellSize, height_request: cellSize});
        glyph.add_css_class('swashmoji-glyph');
        // GridView treats Ctrl+click as selection, without emitting activate.
        const click = new Gtk.GestureClick({button: Gdk.BUTTON_PRIMARY});
        click.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
        let pressed;
        click.connect('pressed', gesture => {
            const modifiers = gesture.get_current_event_state() & Gtk.accelerator_get_default_mod_mask();
            pressed = modifiers === Gdk.ModifierType.CONTROL_MASK ? shown[item.get_position()] : null;
            gesture.set_state(pressed
                ? Gtk.EventSequenceState.CLAIMED : Gtk.EventSequenceState.DENIED);
        });
        click.connect('released', (_gesture, _count, x, y) => {
            const position = item.get_position();
            if (pressed && pressed === shown[position] && glyph.contains(x, y))
                activateItem(position, true);
            pressed = null;
        });
        glyph.add_controller(click);
        item.set_child(glyph);
    });
    factory.connect('bind', (_factory, item) => {
        const glyph = item.get_child();
        const text = item.get_item().get_string();
        glyph.set_label(text);
        glyph.update_property([Gtk.AccessibleProperty.LABEL],
            [shown[item.get_position()]?.name || text]);
    });
    const list = new Gtk.GridView({model: selection, factory, single_click_activate: true});
    list.set_max_columns(columns);
    list.set_min_columns(columns);
    const scroll = new Gtk.ScrolledWindow({
        child: list, min_content_height: cellSize * maxRows, hscrollbar_policy: Gtk.PolicyType.EXTERNAL,
        vscrollbar_policy: Gtk.PolicyType.EXTERNAL,
    });
    content.append(entry);
    content.append(scroll);
    const name = new Gtk.Label({
        xalign: 0, ellipsize: Pango.EllipsizeMode.END, max_width_chars: 1, visible: false,
    });
    name.add_css_class('caption');
    content.append(name);
    const recovery = new Gtk.Box({spacing: 6, visible: false});
    const message = new Gtk.Label({wrap: true, xalign: 0, hexpand: true, max_width_chars: 1, visible: false});
    message.add_css_class('caption');
    recovery.append(message);
    const copy = new Gtk.Button({
        label: service ? 'Copy instead' : 'Copy',
        sensitive: false, valign: Gtk.Align.CENTER, visible: false,
    });
    recovery.append(copy);
    content.append(recovery);

    const notice = new Gtk.Label({wrap: true, xalign: 0, max_width_chars: 1, visible: false});
    notice.add_css_class('caption');
    content.append(notice);

    const commands = [];
    let profileNotice = '';
    let sortNotice = '';
    let sortTimer = 0;
    const noResults = [];
    let session = null;
    let shown = noResults;
    let pending = false;
    let insertionError;
    let running = false;
    let wanted = null;
    let latestSearch = null;
    let stopping = false;
    let process;
    let output;
    let searchFailure;
    const encoder = new TextEncoder();

    function updateName() {
        const label = session?.mode === 'emoji' ? shown[selection.get_selected()]?.name : '';
        const empty = session?.mode === 'emoji' && !shown.length && !latestSearch && !searchFailure;
        name.set_label(label || (empty ? 'No results' : ''));
        name.set_tooltip_text(label || null);
    }
    selection.connect('notify::selected', updateName);

    function showMessage(text) {
        message.set_label(text);
        message.set_visible(true);
        recovery.set_visible(true);
    }

    function showError(status) {
        insertionError = status;
        showMessage(errors[status] ?? errors.unknown);
        copy.set_visible(true);
    }

    function updateNotice() {
        if (!session)
            return;
        const label = profileNotice || sortNotice;
        notice.set_label(label);
        notice.set_visible(Boolean(label));
    }

    function clearSortNotice() {
        if (sortTimer)
            GLib.source_remove(sortTimer);
        sortTimer = 0;
        sortNotice = '';
    }

    function setResults(results, preserveSelection = false) {
        const previous = preserveSelection ? shown[selection.get_selected()] : null;
        if (shown !== results) {
            const changed = results.length !== shown.length || results.some((result, index) =>
                result.text !== shown[index].text || result.name !== shown[index].name);
            // Even identical glyphs need the latest query for learning.
            shown = results;
            if (changed)
                model.splice(0, model.get_n_items(), results.map(result => result.text));
        }
        if (results.length > 0) {
            const index = previous ? results.findIndex(result =>
                result.kind === previous.kind && result.id === previous.id) : 0;
            selection.set_selected(Math.max(0, index));
            list.scroll_to(Math.max(0, index), 0, null);
        }
        copy.set_sensitive(results.length > 0 && !pending);
        updateName();
    }

    function showSearchError() {
        if (!session)
            return;
        latestSearch = wanted = null;
        setResults(noResults);
        showMessage(searchFailure);
    }

    function searchError(error, description = 'Could not load the SwashMoji catalog.') {
        console.error(error);
        if (process) {
            process.force_exit();
            process = null;
            app.release();
        }
        commands.length = 0;
        searchFailure = description;
        showSearchError();
    }

    function pump() {
        if (running || !process)
            return;
        // Preserve the order of session changes and saves. Only searches may be coalesced.
        const job = commands.shift() ?? wanted;
        if (!job) {
            if (stopping) {
                process.get_stdin_pipe().close(null);
                process = null;
                app.release();
            }
            return;
        }
        if (job === wanted)
            wanted = null;
        running = true;
        const input = process.get_stdin_pipe();
        const line = `${job.line}\n`;
        input.write_all_async(encoder.encode(line), GLib.PRIORITY_DEFAULT, null, (stream, result) => {
            try {
                stream.write_all_finish(result);
            } catch (error) {
                searchError(error);
                return;
            }
            output.read_line_async(GLib.PRIORITY_DEFAULT, null, (reader, readResult) => {
                running = false;
                try {
                    const [response] = reader.read_line_finish_utf8(readResult);
                    if (response === null)
                        throw new Error('Catalog helper exited');
                    job.receive(response);
                    pump();
                } catch (error) {
                    searchError(error);
                }
            });
        });
    }

    function updateProfileNotice(response) {
        profileNotice = response;
        updateNotice();
    }

    function search(preserveSelection = false) {
        if (!session)
            return;
        if (searchFailure) {
            showSearchError();
            return;
        }
        const {mode} = session;
        const query = entry.get_text().replace(/[\r\n]/g, ' ');
        const job = {
            line: `search\t${query}`,
            receive(response) {
                if (job !== latestSearch)
                    return;
                const fields = response ? response.split('\t') : [];
                const results = [];
                for (let index = 0; index + 3 < fields.length; index += 4) {
                    const [kind, id, text, name] = fields.slice(index, index + 4);
                    if (validPayload(mode, text))
                        results.push({kind, id, text, name, query});
                }
                latestSearch = null;
                setResults(results, preserveSelection);
            },
        };
        latestSearch = wanted = job;
        // Keep the previous grid painted, but never act on a stale choice.
        copy.set_sensitive(false);
        pump();
    }

    function toggleSort() {
        if (!session || pending || !process)
            return;
        const requested = session;
        commands.push({
            line: 'sort',
            receive(response) {
                const [mode, diagnostic] = response.split('\t');
                updateProfileNotice(diagnostic);
                if (session !== requested)
                    return;
                clearSortNotice();
                sortNotice = mode === 'usage' ? 'Most used' : 'Most recent';
                updateNotice();
                sortTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1200, () => {
                    sortTimer = 0;
                    sortNotice = '';
                    updateNotice();
                    return GLib.SOURCE_REMOVE;
                });
            },
        });
        search(true);
    }

    function remember(mode, result) {
        if (!process)
            return;
        const {kind, id, query} = result;
        commands.push({
            line: `record\t${mode}\t${kind}\t${id}\t${query}`,
            receive(diagnostic) {
                if (diagnostic && !session && !resident)
                    console.warn(diagnostic);
                updateProfileNotice(diagnostic);
            },
        });
        pump();
    }

    entry.connect('changed', () => search());

    function dismiss() {
        session = null;
        latestSearch = wanted = null;
        clearSortNotice();
        if (resident)
            window.set_visible(false);
        else
            window.close();
    }

    function stopHelper() {
        session = null;
        latestSearch = wanted = null;
        clearSortNotice();
        stopping = true;
        pump();
    }

    function shutdown() {
        stopHelper();
        window.destroy();
        app.release();
    }

    function open(mode, id, copyOnly) {
        session = {mode, id, sequence: 1};
        clearSortNotice();
        updateNotice();
        if (process)
            commands.push({line: `open	${mode}`, receive: updateProfileNotice});
        pending = false;
        insertionError = undefined;
        name.set_visible(mode === 'emoji');
        setResults(noResults);
        name.set_label('');
        entry.set_sensitive(true);
        list.set_sensitive(true);
        copy.set_visible(false);
        recovery.set_visible(false);
        if (copyOnly)
            showError(copyOnly);
        entry.update_property([Gtk.AccessibleProperty.LABEL],
            [mode === 'letters' ? 'Base letter or currency symbol' : 'Search emoji']);
        if (entry.get_text())
            entry.set_text('');
        else
            search();
        entry.set_max_length(mode === 'letters' ? 1 : 256);
        window.present();
        entry.grab_focus();
    }

    function copySelection() {
        const result = shown[selection.get_selected()];
        if (!session || pending || latestSearch || !result)
            return;
        const clipboard = window.get_clipboard();
        const provider = Gdk.ContentProvider.new_for_value(result.text);
        if (!clipboard.set_content(provider)) {
            showMessage('Could not copy the selection.');
            return;
        }

        // Wayland can require the source process to serve data after the
        // window closes. Release the application when ownership changes.
        app.hold();
        const changed = clipboard.connect('changed', () => {
            if (clipboard.get_content() === provider)
                return;
            clipboard.disconnect(changed);
            app.release();
        });
        remember(session.mode, result);
        dismiss();
    }

    function activateSelection(keepOpen = false) {
        const choice = shown[selection.get_selected()];
        if (!session || pending || latestSearch || !choice || insertionError)
            return;
        if (!service) {
            copySelection();
            return;
        }
        const requested = session;
        pending = true;
        entry.set_sensitive(false);
        list.set_sensitive(false);
        copy.set_sensitive(false);
        Gio.DBus.session.call(service, PATH, INTERFACE, 'Submit',
            new GLib.Variant('(susb)', [requested.id, requested.sequence++, choice.text, keepOpen]),
            new GLib.VariantType('(s)'),
            Gio.DBusCallFlags.NO_AUTO_START, 3000, null, (bus, result) => {
                let status;
                try {
                    [status] = bus.call_finish(result).deepUnpack();
                } catch {
                    status = 'unknown';
                }
                if (status === 'submitted' || status === 'submitted-no-return')
                    remember(requested.mode, choice);
                if (requested !== session)
                    return;
                pending = false;
                if (status === 'submitted' && !keepOpen) {
                    dismiss();
                } else {
                    entry.set_sensitive(true);
                    list.set_sensitive(true);
                    copy.set_sensitive(true);
                    if (status !== 'submitted')
                        showError(status);
                    entry.grab_focus_without_selecting();
                }
            });
    }
    function activateItem(position, keepOpen) {
        if (pending || latestSearch || position >= shown.length)
            return;
        selection.set_selected(position);
        if (service)
            activateSelection(keepOpen);
    }
    list.connect('activate', (_list, position) => activateItem(position, false));
    copy.connect('clicked', copySelection);
    window.connect('close-request', () => {
        if (pending)
            return true;
        if (resident) {
            dismiss();
            return true;
        }
        stopHelper();
        return false;
    });

    const keys = new Gtk.EventControllerKey();
    keys.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
    keys.connect('key-pressed', (_controller, key, _code, state) => {
        if (key === Gdk.KEY_Escape) {
            if (!pending)
                dismiss();
            return true;
        }
        const modifiers = state & Gtk.accelerator_get_default_mod_mask();
        if ((key === Gdk.KEY_t || key === Gdk.KEY_T) && modifiers === Gdk.ModifierType.ALT_MASK) {
            toggleSort();
            return true;
        }
        if ((key === Gdk.KEY_c || key === Gdk.KEY_C) &&
            modifiers === Gdk.ModifierType.ALT_MASK && insertionError) {
            copySelection();
            return true;
        }
        if (key === Gdk.KEY_Return || key === Gdk.KEY_KP_Enter) {
            if (modifiers === Gdk.ModifierType.SHIFT_MASK ||
                (modifiers === 0 && window.get_focus() === copy))
                copySelection();
            else if (service && (modifiers === 0 || modifiers === Gdk.ModifierType.CONTROL_MASK))
                activateSelection(modifiers !== 0);
            return true;
        }
        const focused = window.get_focus();
        const editing = focused === entry || focused?.is_ancestor(entry);
        const step = shown.length > columns ? columns : 1;
        const movement = key === Gdk.KEY_Left ? -1 : key === Gdk.KEY_Right ? 1 :
            key === Gdk.KEY_Up ? -step : key === Gdk.KEY_Down ? step : 0;
        if (editing && !latestSearch && shown.length && movement && !(state & (Gdk.ModifierType.SHIFT_MASK |
                Gdk.ModifierType.ALT_MASK | Gdk.ModifierType.SUPER_MASK))) {
            const index = Math.max(0, Math.min(shown.length - 1,
                selection.get_selected() + movement));
            selection.set_selected(index);
            list.scroll_to(index, 0, null);
            return true;
        }
        if (editing && session?.mode === 'letters' && !(state & (Gdk.ModifierType.CONTROL_MASK |
                Gdk.ModifierType.ALT_MASK | Gdk.ModifierType.SUPER_MASK))) {
            const character = String.fromCodePoint(Gdk.keyval_to_unicode(key));
            if (/^[a-zA-Z$]$/.test(character)) {
                entry.set_text(character);
                entry.set_position(-1);
                return true;
            }
        }
        return false;
    });
    window.add_controller(keys);
    try {
        const directory = Gio.File.new_for_uri(import.meta.url).get_parent();
        const files = ['swashmoji-catalog', 'emojis.txt', 'intent_phrases.tsv'];
        const missing = files.filter(file => !directory.get_child(file).query_exists(null));
        if (missing.length > 0) {
            searchError(`SwashMoji package is missing: ${missing.join(', ')}`,
                'This SwashMoji installation is incomplete. Reinstall the complete extension package.');
        } else {
            const profileDirectory = GLib.build_filenamev([GLib.get_user_data_dir(), 'SwashMoji']);
            process = Gio.Subprocess.new(
                [directory.get_child(files[0]).get_path(), directory.get_path(), profileDirectory],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
            app.hold();
            output = new Gio.DataInputStream({base_stream: process.get_stdout_pipe()});
        }
    } catch (error) {
        searchError(error);
    }

    if (resident) {
        app.hold();
        const control = new Gio.DataInputStream({
            base_stream: new GioUnix.InputStream({fd: 0, close_fd: false}),
        });
        function readCommand() {
            control.read_line_async(GLib.PRIORITY_DEFAULT, null, (stream, result) => {
                let line;
                try {
                    [line] = stream.read_line_finish_utf8(result);
                } catch {
                    line = null;
                }
                if (line === null) {
                    shutdown();
                    return;
                }
                const [mode, id, reason] = line.split('\t');
                if (validMode(mode) && id)
                    open(mode, id, reason);
                readCommand();
            });
        }
        readCommand();
    } else {
        open(standaloneMode, null, '');
    }
});

app.run([]);
