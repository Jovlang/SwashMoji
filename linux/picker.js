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
    unknown: 'Check the destination before pasting. The insertion outcome is unknown.',
};

const app = new Adw.Application({
    application_id: 'org.swashmoji.Picker',
    flags: Gio.ApplicationFlags.NON_UNIQUE,
});

app.connect('activate', () => {
    const content = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL, spacing: 12,
        margin_top: 16, margin_bottom: 16, margin_start: 16, margin_end: 16,
    });
    const window = new Adw.ApplicationWindow({
        application: app, title: 'SwashMoji', resizable: false, default_width: 420,
    });
    const layout = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
    layout.append(new Adw.HeaderBar());
    layout.append(content);
    window.set_content(layout);

    const entry = new Gtk.Entry();
    const model = Gtk.StringList.new([]);
    const selection = new Gtk.SingleSelection({model});
    const factory = new Gtk.SignalListItemFactory();
    factory.connect('setup', (_factory, item) => item.set_child(new Gtk.Label({
        xalign: 0, ellipsize: Pango.EllipsizeMode.END,
        margin_start: 8, margin_end: 8, margin_top: 5, margin_bottom: 5,
    })));
    factory.connect('bind', (_factory, item) => item.get_child().set_label(item.get_item().get_string()));
    const list = new Gtk.ListView({model: selection, factory});
    const scroll = new Gtk.ScrolledWindow({
        child: list, min_content_height: 192, max_content_height: 192, propagate_natural_height: true,
        hscrollbar_policy: Gtk.PolicyType.NEVER,
    });
    content.append(entry);
    content.append(scroll);
    const empty = new Gtk.Label({label: 'No results', xalign: 0, visible: false});
    content.append(empty);
    const message = new Gtk.Label({wrap: true, xalign: 0, visible: false});
    content.append(message);
    const copy = new Gtk.Button({
        label: service ? 'Copy instead' : 'Copy',
        sensitive: false,
    });
    content.append(copy);

    const modes = resident ? ['emoji', 'letters'] : [standaloneMode];
    const defaults = new Map();
    const noResults = [];
    let session = null;
    let shown = noResults;
    let pending = false;
    let insertionError;
    let running = false;
    let wanted = null;
    let process;
    let output;
    let searchFailure;
    const cancellable = new Gio.Cancellable();
    const encoder = new TextEncoder();

    function showError(status) {
        insertionError = status;
        message.set_label(errors[status] ?? errors.unknown);
        message.set_visible(true);
        copy.set_visible(true);
    }

    function setResults(results, complete) {
        if (shown !== results) {
            shown = results;
            model.splice(0, model.get_n_items(), results.map(result => result.label));
        }
        if (results.length > 0) {
            selection.set_selected(0);
            list.scroll_to(0, 0, null);
        }
        scroll.set_visible(results.length > 0 || !complete);
        empty.set_visible(complete && results.length === 0 && session.mode === 'emoji');
        copy.set_sensitive(results.length > 0 && !pending);
    }

    function showSearchError() {
        if (!session)
            return;
        setResults(noResults, true);
        empty.set_visible(false);
        message.set_label(searchFailure);
        message.set_visible(true);
    }

    function searchError(error, description = 'Could not load the SwashMoji catalog.') {
        if (cancellable.is_cancelled())
            return;
        console.error(error);
        process?.force_exit();
        process = null;
        searchFailure = description;
        showSearchError();
    }

    function pumpSearch() {
        if (running || !process)
            return;
        const warmMode = modes.find(mode => !defaults.has(mode));
        const job = wanted ?? (warmMode && {mode: warmMode, query: ''});
        if (!job)
            return;
        wanted = null;
        running = true;
        const {mode, query} = job;
        const input = process.get_stdin_pipe();
        const line = `${mode}\t${query.replace(/[\r\n]/g, ' ')}\n`;
        input.write_all_async(encoder.encode(line), GLib.PRIORITY_DEFAULT, cancellable, (stream, result) => {
            try {
                stream.write_all_finish(result);
            } catch (error) {
                searchError(error);
                return;
            }
            output.read_line_async(GLib.PRIORITY_DEFAULT, cancellable, (reader, readResult) => {
                running = false;
                try {
                    const [response] = reader.read_line_finish_utf8(readResult);
                    if (response === null)
                        throw new Error('Catalog helper exited');
                    const fields = response ? response.split('\t') : [];
                    const results = [];
                    for (let index = 0; index + 1 < fields.length; index += 2) {
                        const [text, name] = [fields[index], fields[index + 1]];
                        if (validPayload(mode, text))
                            results.push({text, label: mode === 'emoji' && name ? `${text}  ${name}` : text});
                    }
                    if (!query)
                        defaults.set(mode, results);
                    if (session?.mode === mode && entry.get_text() === query) {
                        if (wanted?.mode === mode && wanted.query === query)
                            wanted = null;
                        setResults(results, true);
                    }
                    pumpSearch();
                } catch (error) {
                    searchError(error);
                }
            });
        });
    }

    function search() {
        if (!session)
            return;
        if (searchFailure) {
            showSearchError();
            return;
        }
        const {mode} = session;
        const query = entry.get_text();
        const cached = !query ? defaults.get(mode) : undefined;
        wanted = cached ? null : {mode, query};
        setResults(cached ?? noResults, Boolean(cached));
        pumpSearch();
    }

    entry.connect('changed', search);

    function dismiss() {
        session = null;
        wanted = null;
        if (resident)
            window.set_visible(false);
        else
            window.close();
    }

    function shutdown() {
        session = null;
        cancellable.cancel();
        process?.force_exit();
        process = null;
        window.destroy();
        if (resident)
            app.release();
    }

    function open(mode, id, copyOnly) {
        session = {mode, id};
        pending = false;
        insertionError = undefined;
        entry.set_sensitive(true);
        list.set_sensitive(true);
        copy.set_visible(mode === 'emoji' || !resident || Boolean(copyOnly));
        message.set_visible(false);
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
        const text = shown[selection.get_selected()]?.text;
        if (pending || !text)
            return;
        const clipboard = window.get_clipboard();
        const provider = Gdk.ContentProvider.new_for_value(text);
        if (!clipboard.set_content(provider)) {
            message.set_label('Could not copy the selection.');
            message.set_visible(true);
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
        dismiss();
    }

    function activateSelection() {
        const text = shown[selection.get_selected()]?.text;
        if (!session || pending || !text || insertionError)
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
            new GLib.Variant('(ss)', [requested.id, text]), new GLib.VariantType('(s)'),
            Gio.DBusCallFlags.NO_AUTO_START, 3000, null, (bus, result) => {
                let status;
                try {
                    [status] = bus.call_finish(result).deepUnpack();
                } catch {
                    status = 'unknown';
                }
                if (requested !== session)
                    return;
                pending = false;
                if (status === 'submitted') {
                    dismiss();
                } else {
                    entry.set_sensitive(true);
                    list.set_sensitive(true);
                    copy.set_sensitive(true);
                    showError(status);
                    entry.grab_focus();
                }
            });
    }
    list.connect('activate', (_list, position) => {
        if (position >= shown.length)
            return;
        selection.set_selected(position);
        if (service)
            activateSelection();
    });
    copy.connect('clicked', copySelection);
    window.connect('close-request', () => {
        if (pending)
            return true;
        if (resident) {
            dismiss();
            return true;
        }
        cancellable.cancel();
        process?.force_exit();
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
        if (key === Gdk.KEY_Return || key === Gdk.KEY_KP_Enter) {
            if (state & Gdk.ModifierType.SHIFT_MASK)
                copySelection();
            else if (service)
                activateSelection();
            return true;
        }
        const focused = window.get_focus();
        const editing = focused === entry || focused?.is_ancestor(entry);
        if (editing && shown.length && (key === Gdk.KEY_Up || key === Gdk.KEY_Down)) {
            const index = Math.max(0, Math.min(shown.length - 1,
                selection.get_selected() + (key === Gdk.KEY_Up ? -1 : 1)));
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
            process = Gio.Subprocess.new([directory.get_child(files[0]).get_path(), directory.get_path()],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
            output = new Gio.DataInputStream({base_stream: process.get_stdout_pipe()});
            pumpSearch();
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
            control.read_line_async(GLib.PRIORITY_DEFAULT, cancellable, (stream, result) => {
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
