import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';

// Interactive fixture. Ctrl+J replaces the current clipboard with a sentinel.
const app = new Gtk.Application({
    application_id: 'org.swashmoji.Test',
    flags: Gio.ApplicationFlags.NON_UNIQUE,
});

app.connect('activate', () => {
    const window = new Gtk.ApplicationWindow({
        application: app, title: 'SwashMoji test target', default_width: 450,
    });
    const entry = new Gtk.Entry({placeholder_text: 'SwashMoji insertion target'});
    const layout = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
    layout.append(entry);
    layout.append(new Gtk.Button({label: 'Noneditable focus target'}));
    window.set_child(layout);
    entry.connect('changed', () => print(`ENTRY=${entry.get_text()}`));
    window.connect('notify::is-active', () => print(`ACTIVE=${window.is_active}`));

    const keys = new Gtk.EventControllerKey();
    keys.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
    keys.connect('key-pressed', (_controller, key, _code, modifiers) => {
        if (!(modifiers & Gdk.ModifierType.CONTROL_MASK))
            return false;
        const clipboard = window.get_clipboard();
        if (key === Gdk.KEY_j) {
            const ok = clipboard.set_content(Gdk.ContentProvider.new_for_value('sentinel'));
            print(`SEEDED=${ok}`);
            return true;
        }
        if (key === Gdk.KEY_b) {
            clipboard.read_text_async(null, (source, result) => {
                try {
                    print(`CLIP=${source.read_text_finish(result)}`);
                } catch (error) {
                    logError(error);
                }
            });
            return true;
        }
        return false;
    });

    window.add_controller(keys);
    window.present();
    entry.grab_focus();
});

app.run([]);
