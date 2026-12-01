import Adw from 'gi://Adw?version=1';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import {choices, INTERFACE, PATH} from './protocol.js';

const [mode = 'emoji', service, request, copyOnly] = ARGV;
const choice = choices.get(mode);
if (!choice || ARGV.length === 2 || ARGV.length > 4 ||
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
        application: app, title: 'SwashMoji', resizable: false, default_width: 300,
    });
    const layout = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
    layout.append(new Adw.HeaderBar());
    layout.append(content);
    window.set_content(layout);

    const select = new Gtk.Button({label: choice.label});
    select.add_css_class('suggested-action');
    content.append(select);
    const message = new Gtk.Label({wrap: true, xalign: 0, visible: false, focusable: true});
    content.append(message);
    const copy = new Gtk.Button({label: service ? 'Copy instead' : 'Copy'});
    content.append(copy);
    let pending = false;

    function showError(status) {
        message.set_label(errors[status] ?? errors.unknown);
        message.set_visible(true);
        select.set_sensitive(false);
        window.set_default_widget(null);
        message.grab_focus();
    }

    function copySelection() {
        if (pending)
            return;
        const clipboard = window.get_clipboard();
        const provider = Gdk.ContentProvider.new_for_value(choice.text);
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

    select.connect('clicked', () => {
        if (!service) {
            copySelection();
            return;
        }
        if (pending || !select.get_sensitive())
            return;
        pending = true;
        select.set_sensitive(false);
        copy.set_sensitive(false);
        Gio.DBus.session.call(service, PATH, INTERFACE, 'Submit',
            new GLib.Variant('(ss)', [request, choice.text]), new GLib.VariantType('(s)'),
            Gio.DBusCallFlags.NO_AUTO_START, 3000, null, (bus, result) => {
                pending = false;
                let status;
                try {
                    [status] = bus.call_finish(result).deepUnpack();
                } catch {
                    status = 'unknown';
                }
                copy.set_sensitive(true);
                if (status === 'submitted')
                    window.close();
                else
                    showError(status);
            });
    });
    copy.connect('clicked', copySelection);
    window.connect('close-request', () => pending);

    const keys = new Gtk.EventControllerKey();
    keys.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
    keys.connect('key-pressed', (_controller, key, _code, state) => {
        if (key === Gdk.KEY_Escape) {
            window.close();
            return true;
        }
        if (key === Gdk.KEY_Return || key === Gdk.KEY_KP_Enter) {
            if (state & Gdk.ModifierType.SHIFT_MASK) {
                copySelection();
                return true;
            }
            // Repeated Enter after a rejected insertion must leave the clipboard alone.
            return !select.get_sensitive();
        }
        return false;
    });
    window.add_controller(keys);
    window.set_default_widget(select);
    if (copyOnly)
        showError(copyOnly);
    window.present();
    (copyOnly ? message : select).grab_focus();
});

app.run([]);
