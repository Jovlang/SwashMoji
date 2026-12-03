import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {validPayload, PATH, XML} from './protocol.js';

const SHORTCUTS = [
    ['open-emoji', 'emoji'],
    ['open-letters', 'letters'],
];

export default class SwashMoji extends Extension {
    enable() {
        this._bindings = [];
        // GNOME Shell 50 only runs on Wayland and removed this check.
        if (Meta.is_wayland_compositor?.() === false) {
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
        this._cursorWindow = null;
        this._previousPrivateCursor = Main.inputMethod._cursorRect;
        Main.inputMethod.connectObject('cursor-location-changed', (_method, rect) => {
            const window = global.display.focus_window;
            if (window?.get_client_type() === Meta.WindowClientType.WAYLAND && Main.inputMethod.currentFocus) {
                this._cursorWindow = window;
                this._cursor = {x: rect.get_x(), y: rect.get_y(), width: rect.get_width(), height: rect.get_height()};
            }
        }, this);
        this._settings = this.getSettings();
        for (const [name, mode] of SHORTCUTS) {
            const action = Main.wm.addKeybinding(name, this._settings,
                Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, Shell.ActionMode.NORMAL, () => this._open(mode));
            if (action === Meta.KeyBindingAction.NONE)
                Main.notify('SwashMoji', `Could not register ${name}. Check GNOME keyboard shortcuts.`);
            else
                this._bindings.push(name);
        }
        this._startPicker();
    }

    disable() {
        for (const name of this._bindings)
            Main.wm.removeKeybinding(name);
        if (this._focusSignal)
            global.display.disconnect(this._focusSignal);
        if (this._stageSignal)
            global.stage.disconnect(this._stageSignal);
        this._finish(this._request, 'expired');
        if (this._service)
            Main.inputMethod.disconnectObject(this);
        this._stopPicker();
        this._service?.unexport();
        this._service = null;
        this._settings = null;
        this._focusSignal = 0;
        this._stageSignal = 0;
    }

    _startPicker() {
        if (this._process)
            return true;
        try {
            const launcher = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.STDIN_PIPE});
            launcher.setenv('GDK_BACKEND', 'wayland', true);
            const process = launcher.spawnv([
                'gjs', '-m', this.dir.get_child('picker.js').get_path(),
                '--resident', Gio.DBus.session.get_unique_name(),
            ]);
            this._process = process;
            this._pickerControl = new Gio.Cancellable();
            process.wait_async(null, (child, result) => {
                child.wait_finish(result);
                if (child !== this._process)
                    return;
                this._stopPicker();
                this._finish(this._request, 'expired');
                if (!child.get_successful())
                    console.error('SwashMoji picker exited unsuccessfully');
            });
            return true;
        } catch (error) {
            Main.notify('SwashMoji', 'Could not launch the GTK picker.');
            console.error(error);
            return false;
        }
    }

    _stopPicker() {
        const pipe = this._process?.get_stdin_pipe();
        this._process = null;
        this._opening = null;
        this._pickerControl?.cancel();
        this._pickerControl = null;
        if (pipe) {
            try {
                pipe.close(null);
            } catch (error) {
                // An outstanding write closes the pipe in its completion callback.
                if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.PENDING))
                    console.error(error);
            }
        }
    }

    _open(mode) {
        if (this._opening || (this._request?.picker &&
            global.display.focus_window === this._request.picker))
            return;
        this._finish(this._request, 'expired');
        if (!this._startPicker())
            return;

        const target = global.display.focus_window;
        const process = this._process;
        const pid = Number(process.get_identifier());
        if (target?.get_pid() === pid)
            return;
        const clientType = target?.get_client_type();
        const context = clientType === Meta.WindowClientType.WAYLAND &&
            !global.stage.key_focus && !Main.inputMethod.hasPreedit() ? Main.inputMethod.currentFocus : null;
        const copyOnly = context ? '' : clientType === Meta.WindowClientType.X11 ? 'xwayland' : 'unavailable';
        const id = GLib.uuid_string_random();
        const request = {
            id, mode, target, context, cursor: context ? this._cursorFor(target) : null,
            pid, picker: null, resize: 0,
            deadline: 0, restore: 0, invocation: null, checking: false, restoring: false,
            sequence: 1, submitted: false,
        };
        this._request = request;
        request.deadline = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 90, () => {
            request.deadline = 0;
            this._finish(request, 'expired');
            return GLib.SOURCE_REMOVE;
        });

        this._opening = process;
        const command = new TextEncoder().encode(`${mode}\t${id}\t${copyOnly}\n`);
        process.get_stdin_pipe().write_all_async(command, GLib.PRIORITY_DEFAULT, this._pickerControl,
            (pipe, result) => {
                try {
                    pipe.write_all_finish(result);
                } catch (error) {
                    if (process === this._process) {
                        this._stopPicker();
                        this._finish(request, 'expired');
                        Main.notify('SwashMoji', 'Could not open the picker.');
                        console.error(error);
                    }
                } finally {
                    if (this._opening === process)
                        this._opening = null;
                    if (process !== this._process && !pipe.is_closed())
                        pipe.close(null);
                }
            });
    }

    _clearCursor() {
        this._cursor = null;
        this._cursorWindow = null;
        this._previousPrivateCursor = Main.inputMethod._cursorRect;
    }

    _cursorFor(target) {
        // GNOME 46 also exposes a private IBus rectangle. It may be absent or
        // still describe the previous focus. Prefer the compositor signal.
        const privateCursor = Main.inputMethod._cursorRect;
        const cursor = this._cursorWindow === target ? this._cursor :
            privateCursor !== this._previousPrivateCursor ? privateCursor : null;
        if (!cursor || ![cursor.x, cursor.y, cursor.width, cursor.height].every(Number.isFinite) ||
            cursor.width < 0 || cursor.height < 0)
            return null;
        const {x, y, width, height} = target.get_frame_rect();
        if (cursor.x < x || cursor.y < y || cursor.x + cursor.width > x + width ||
            cursor.y + cursor.height > y + height)
            return null;
        return {...cursor};
    }

    _focusChanged() {
        if (this._cursorWindow !== global.display.focus_window)
            this._clearCursor();
        const request = this._request;
        if (!request)
            return;
        const window = global.display.focus_window;
        if (request.submitted && request.restore && window !== request.target) {
            this._finish(request, 'focus');
            return;
        }
        if (window === request.picker || (window === request.target && (!request.picker || request.restoring)))
            return;
        if (window && !request.picker && window.get_pid() === request.pid &&
            window.get_client_type() === Meta.WindowClientType.WAYLAND) {
            request.picker = window;
            request.resize = window.connect('size-changed', () => {
                if (this._request === request && !request.restoring)
                    this._place(request);
            });
            this._place(request);
        } else if (window || request.picker) {
            this._finish(request, 'focus');
        }
    }

    _place({picker, target, cursor}) {
        const monitor = target?.get_monitor() ?? -1;
        const area = Main.layoutManager.getWorkAreaForMonitor(
            monitor >= 0 ? monitor : global.display.get_current_monitor());
        const {width, height} = picker.get_frame_rect();
        const [pointerX, pointerY] = global.get_pointer();
        const x = cursor?.x ?? pointerX;
        const bottom = cursor ? cursor.y + cursor.height + 8 : pointerY + 12;
        const top = cursor && bottom + height > area.y + area.height &&
            cursor.y - height - 8 >= area.y ? cursor.y - height - 8 : bottom;
        picker.move_frame(false,
            Math.round(Math.max(area.x, Math.min(x, area.x + area.width - width))),
            Math.round(Math.max(area.y, Math.min(top, area.y + area.height - height))));
    }

    SubmitAsync([id, sequence, text, keepOpen], invocation) {
        const request = this._request;
        if (!request || request.id !== id || request.sequence !== sequence || !validPayload(request.mode, text) ||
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
                request.sequence++;
                request.invocation = invocation;
                this._restoreAndSubmit(request, text, keepOpen);
            });
    }

    _restoreAndSubmit(request, text, keepOpen) {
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
        // Wayland commits text directly, so Ctrl can stay held for repeated inserts.
        const blockedModifiers = Clutter.ModifierType.MOD1_MASK | Clutter.ModifierType.SUPER_MASK |
            (keepOpen ? 0 : Clutter.ModifierType.CONTROL_MASK);
        request.restore = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
            const ready = global.display.focus_window === target &&
                Main.inputMethod.currentFocus === context && !global.stage.key_focus &&
                Main.actionMode === Shell.ActionMode.NORMAL && !Main.inputMethod.hasPreedit() &&
                !(global.get_pointer()[2] & blockedModifiers);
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
            if (status === 'submitted' && keepOpen) {
                request.submitted = true;
                this._returnToPicker(request);
                return GLib.SOURCE_REMOVE;
            }
            this._finish(request, status);
            if (status !== 'submitted' && global.display.focus_window === target)
                Main.notify('SwashMoji', 'Return to the picker to copy the selection.');
            return GLib.SOURCE_REMOVE;
        });
    }

    _returnToPicker(request) {
        // Give the target time to process the Wayland commit before leaving it.
        request.restore = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 75, () => {
            request.restore = 0;
            const {target, picker} = request;
            if (global.display.focus_window === target && !global.stage.key_focus &&
                Main.actionMode === Shell.ActionMode.NORMAL && picker.get_compositor_private())
                picker.activate(global.get_current_time());

            if (request !== this._request)
                return GLib.SOURCE_REMOVE;
            if (global.display.focus_window === picker && !global.stage.key_focus) {
                const invocation = request.invocation;
                request.invocation = null;
                request.restoring = false;
                request.submitted = false;
                invocation.return_value(new GLib.Variant('(s)', ['submitted']));
            } else {
                this._finish(request, 'focus');
            }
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
        if (request.resize)
            request.picker.disconnect(request.resize);
        request.invocation?.return_value(new GLib.Variant('(s)',
            [request.submitted ? 'submitted-no-return' : status]));
    }
}
