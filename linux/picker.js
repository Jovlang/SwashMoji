import Adw from 'gi://Adw?version=1';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Gtk from 'gi://Gtk?version=4.0';
import {validMode, validPayload, INTERFACE, PATH} from './protocol.js';

const [mode = 'emoji', service, request, copyOnly] = ARGV;
if (!validMode(mode) || ARGV.length === 2 || ARGV.length > 4 ||
    (copyOnly !== undefined && copyOnly !== 'xwayland' && copyOnly !== 'unavailable'))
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

    const entry = new Gtk.Entry({max_length: mode === 'letters' ? 1 : 256});
    entry.update_property([Gtk.AccessibleProperty.LABEL], [mode === 'letters' ? 'Base letter or currency symbol' : 'Search emoji']);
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
        visible: mode === 'emoji' || !service || Boolean(copyOnly), sensitive: false,
    });
    content.append(copy);

    let payloads = [];
    let pending = false;
    let insertionError = copyOnly;
    let running = false;
    let process;
    const cancellable = new Gio.Cancellable();

    function showError(status) {
        insertionError = status;
        message.set_label(errors[status] ?? errors.unknown);
        message.set_visible(true);
        copy.set_visible(true);
    }

    function setResults(results, complete) {
        payloads = results.map(([text]) => text);
        model.splice(0, model.get_n_items(), results.map(([text, label]) =>
            mode === 'emoji' && label ? `${text}  ${label}` : text));
        if (results.length > 0) {
            selection.set_selected(0);
            list.scroll_to(0, 0, null);
        }
        scroll.set_visible(results.length > 0 || !complete);
        empty.set_visible(complete && results.length === 0 && mode === 'emoji');
        copy.set_sensitive(results.length > 0 && !pending);
    }

    function searchError() {
        if (cancellable.is_cancelled())
            return;
        process?.force_exit();
        process = null;
        setResults([], true);
        empty.set_visible(false);
        message.set_label('Could not load the SwashMoji catalog.');
        message.set_visible(true);
    }

    const encoder = new TextEncoder();
    let output;
    function search() {
        if (running || !process)
            return;
        running = true;
        const query = entry.get_text();
        const input = process.get_stdin_pipe();
        input.write_all_async(encoder.encode(query.replace(/[\r\n]/g, ' ') + '\n'),
            GLib.PRIORITY_DEFAULT, cancellable, (stream, result) => {
                try {
                    stream.write_all_finish(result);
                } catch {
                    searchError();
                    return;
                }
                output.read_line_async(GLib.PRIORITY_DEFAULT, cancellable, (reader, readResult) => {
                    running = false;
                    try {
                        const [line] = reader.read_line_finish_utf8(readResult);
                        if (line === null)
                            throw new Error('Catalog helper exited');
                        if (query !== entry.get_text()) {
                            search();
                            return;
                        }
                        const fields = line ? line.split('\t') : [];
                        const results = [];
                        for (let index = 0; index + 1 < fields.length; index += 2)
                            if (validPayload(mode, fields[index]))
                                results.push([fields[index], fields[index + 1]]);
                        setResults(results, true);
                    } catch {
                        searchError();
                    }
                });
            });
    }

    entry.connect('changed', () => {
        setResults([], false);
        search();
    });

    function copySelection() {
        const text = payloads[selection.get_selected()];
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
        window.close();
    }

    function activateSelection() {
        const text = payloads[selection.get_selected()];
        if (pending || !text || insertionError)
            return;
        if (!service) {
            copySelection();
            return;
        }
        pending = true;
        entry.set_sensitive(false);
        list.set_sensitive(false);
        copy.set_sensitive(false);
        Gio.DBus.session.call(service, PATH, INTERFACE, 'Submit',
            new GLib.Variant('(ss)', [request, text]), new GLib.VariantType('(s)'),
            Gio.DBusCallFlags.NO_AUTO_START, 3000, null, (bus, result) => {
                pending = false;
                let status;
                try {
                    [status] = bus.call_finish(result).deepUnpack();
                } catch {
                    status = 'unknown';
                }
                if (status === 'submitted') {
                    window.close();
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
        if (position >= payloads.length)
            return;
        selection.set_selected(position);
        if (service)
            activateSelection();
    });
    copy.connect('clicked', copySelection);
    window.connect('close-request', () => {
        if (pending)
            return true;
        cancellable.cancel();
        process?.force_exit();
        return false;
    });

    const keys = new Gtk.EventControllerKey();
    keys.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
    keys.connect('key-pressed', (_controller, key, _code, state) => {
        if (key === Gdk.KEY_Escape) {
            window.close();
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
        if (editing && payloads.length && (key === Gdk.KEY_Up || key === Gdk.KEY_Down)) {
            const index = Math.max(0, Math.min(payloads.length - 1,
                selection.get_selected() + (key === Gdk.KEY_Up ? -1 : 1)));
            selection.set_selected(index);
            list.scroll_to(index, 0, null);
            return true;
        }
        if (editing && mode === 'letters' && !(state & (Gdk.ModifierType.CONTROL_MASK |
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
    if (copyOnly)
        showError(copyOnly);
    window.present();
    entry.grab_focus();

    try {
        const directory = Gio.File.new_for_uri(import.meta.url).get_parent();
        process = Gio.Subprocess.new([directory.get_child('swashmoji-catalog').get_path(), mode, directory.get_path()],
            Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
        output = new Gio.DataInputStream({base_stream: process.get_stdout_pipe()});
        search();
    } catch {
        searchError();
    }
});

app.run([]);
