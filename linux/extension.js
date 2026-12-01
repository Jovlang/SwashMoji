import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {choices, PATH, XML} from './protocol.js';

const SHORTCUTS = [
    ['open-emoji', 'emoji'],
    ['open-letters', 'letters'],
];

export default class SwashMoji extends Extension {
    enable() {
        this._bindings = [];
        if (!Meta.is_wayland_compositor()) {
            Main.notify('SwashMoji', 'Global shortcuts require a GNOME Wayland session.');
            return;
        }

        this._service = Gio.DBusExportedObject.wrapJSObject(XML, this);
        this._service.export(Gio.DBus.session, PATH);
        this._focusSignal = global.display.connect('notify::focus-window', () => this._focusChanged());
        this._stageSignal = global.stage.connect('notify::key-focus', () => {
            if (global.stage.key_focus)
                this._finish(this._request, 'focus');
        });
        this._settings = this.getSettings();
        for (const [name, mode] of SHORTCUTS) {
            const action = Main.wm.addKeybinding(name, this._settings,
                Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, Shell.ActionMode.NORMAL, () => this._open(mode));
            if (action === Meta.KeyBindingAction.NONE)
                Main.notify('SwashMoji', `Could not register ${name}. Check GNOME keyboard shortcuts.`);
            else
                this._bindings.push(name);
        }
    }

    disable() {
        for (const name of this._bindings)
            Main.wm.removeKeybinding(name);
        if (this._focusSignal)
            global.display.disconnect(this._focusSignal);
        if (this._stageSignal)
            global.stage.disconnect(this._stageSignal);
        this._finish(this._request, 'expired');
        this._service?.unexport();
        this._service = null;
        this._settings = null;
        this._focusSignal = 0;
        this._stageSignal = 0;
    }

    _open(mode) {
        if (this._request) {
            // The existing picker remains available for copying after invalidation.
            if (this._request.picker && global.display.focus_window === this._request.picker)
                return;
            this._finish(this._request, 'expired');
        }

        const target = global.display.focus_window;
        const clientType = target?.get_client_type();
        const context = clientType === Meta.WindowClientType.WAYLAND &&
            !global.stage.key_focus && !Main.inputMethod.hasPreedit() ? Main.inputMethod.currentFocus : null;
        const copyOnly = context ? [] : [clientType === Meta.WindowClientType.X11 ? 'xwayland' : 'unavailable'];
        const id = GLib.uuid_string_random();
        try {
            const launcher = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.NONE});
            launcher.setenv('GDK_BACKEND', 'wayland', true);
            const process = launcher.spawnv([
                'gjs', '-m', this.dir.get_child('picker.js').get_path(),
                mode, Gio.DBus.session.get_unique_name(), id, ...copyOnly,
            ]);
            const request = {
                id, mode, target, context, pid: Number(process.get_identifier()), picker: null,
                deadline: 0, restore: 0, invocation: null, checking: false, restoring: false,
            };
            this._request = request;
            request.deadline = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 90, () => {
                request.deadline = 0;
                this._finish(request, 'expired');
                return GLib.SOURCE_REMOVE;
            });
            process.wait_async(null, (child, result) => {
                child.wait_finish(result);
                this._finish(request, 'expired');
                if (!child.get_successful())
                    console.error('SwashMoji picker exited unsuccessfully');
            });
        } catch (error) {
            Main.notify('SwashMoji', 'Could not launch the GTK picker.');
            console.error(error);
        }
    }

    _focusChanged() {
        const request = this._request;
        if (!request)
            return;
        const window = global.display.focus_window;
        if (window === request.picker || (window === request.target && (!request.picker || request.restoring)))
            return;
        if (window && !request.picker && window.get_pid() === request.pid &&
            window.get_client_type() === Meta.WindowClientType.WAYLAND) {
            request.picker = window;
            this._place(request);
        } else if (window || request.picker) {
            this._finish(request, 'focus');
        }
    }

    _place({picker, target}) {
        const monitor = target?.get_monitor() ?? -1;
        const area = Main.layoutManager.getWorkAreaForMonitor(
            monitor >= 0 ? monitor : global.display.get_current_monitor());
        const rect = picker.get_frame_rect();
        const [x, y] = global.get_pointer();
        picker.move_frame(false,
            Math.max(area.x, Math.min(x, area.x + area.width - rect.width)),
            Math.max(area.y, Math.min(y + 12, area.y + area.height - rect.height)));
    }

    SubmitAsync([id, text], invocation) {
        const request = this._request;
        if (!request || request.id !== id || choices.get(request.mode).text !== text ||
            request.checking || request.invocation) {
            invocation.return_value(new GLib.Variant('(s)', ['expired']));
            return;
        }
        request.checking = true;
        const sender = invocation.get_sender();
        const bus = invocation.get_connection();
        bus.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus',
            'GetConnectionUnixProcessID', new GLib.Variant('(s)', [sender]), new GLib.VariantType('(u)'),
            Gio.DBusCallFlags.NONE, 1000, null, (connection, result) => {
                let pid;
                try {
                    [pid] = connection.call_finish(result).deepUnpack();
                } catch (error) {
                    console.error(error);
                }
                request.checking = false;
                if (request !== this._request || pid !== request.pid) {
                    invocation.return_value(new GLib.Variant('(s)', ['expired']));
                    return;
                }
                request.invocation = invocation;
                this._restoreAndSubmit(request, text);
            });
    }

    _restoreAndSubmit(request, text) {
        const {target, context, picker} = request;
        if (!context || !target?.get_compositor_private()) {
            this._finish(request, 'unavailable');
            return;
        }
        if (!picker || global.display.focus_window !== picker || global.stage.key_focus) {
            this._finish(request, 'focus');
            return;
        }

        request.restoring = true;
        target.activate(global.get_current_time());
        if (request !== this._request)
            return;
        const until = GLib.get_monotonic_time() + 750_000;
        request.restore = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
            const ready = global.display.focus_window === target &&
                Main.inputMethod.currentFocus === context && !global.stage.key_focus &&
                Main.actionMode === Shell.ActionMode.NORMAL && !Main.inputMethod.hasPreedit() &&
                !(global.get_pointer()[2] & (Clutter.ModifierType.MOD1_MASK |
                    Clutter.ModifierType.CONTROL_MASK | Clutter.ModifierType.SUPER_MASK));
            if (!ready && GLib.get_monotonic_time() < until)
                return GLib.SOURCE_CONTINUE;

            request.restore = 0;
            let status = 'focus';
            if (ready) {
                try {
                    Main.inputMethod.commit(text);
                    status = 'submitted';
                } catch (error) {
                    console.error(error);
                    status = 'unknown';
                }
            }
            this._finish(request, status);
            if (status !== 'submitted' && global.display.focus_window === target)
                Main.notify('SwashMoji', 'Return to the picker to copy the selection.');
            return GLib.SOURCE_REMOVE;
        });
    }

    _finish(request, status) {
        if (!request || this._request !== request)
            return;
        this._request = null;
        if (request.deadline)
            GLib.source_remove(request.deadline);
        if (request.restore)
            GLib.source_remove(request.restore);
        request.invocation?.return_value(new GLib.Variant('(s)', [status]));
    }
}
