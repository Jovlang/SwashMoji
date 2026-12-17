#!/bin/bash
# Run under Xvfb only. Exercise the packaged GTK window without a Shell session.
set -euo pipefail
profile=$(mktemp -d)
trap 'rm -rf "$profile"' EXIT
export XDG_DATA_HOME="$profile" GDK_BACKEND=x11 GTK_A11Y=none GIO_USE_VFS=local GSK_RENDERER=cairo
for mode in emoji letters; do
    gjs -m "${1:-build-linux}/gnome-extension/picker.js" "$mode" &
    pid=$!
    id=$(timeout 8 xdotool search --sync --onlyvisible --pid "$pid" --name '^SwashMoji$' | head -1)
    xdotool windowfocus "$id"
    sleep 0.7
    geometry=$(xdotool getwindowgeometry "$id")
    for key in r a z z o x x x BackSpace BackSpace BackSpace Right BackSpace; do
        xdotool key "$key"
        sleep 0.1
        if [[ $(xdotool getwindowfocus) != "$id" || $(xdotool getwindowgeometry "$id") != "$geometry" ]]; then
            echo "$mode picker moved, resized or lost focus after $key" >&2
            exit 1
        fi
    done
    xdotool key Escape
    wait "$pid"
    echo "$mode typing passed"
done
