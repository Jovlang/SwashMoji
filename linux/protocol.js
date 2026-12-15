export const PATH = '/org/swashmoji/Prototype';
export const INTERFACE = 'org.swashmoji.Prototype';
export const XML = `
<node>
  <interface name="${INTERFACE}">
    <method name="Submit">
      <arg name="request" type="s" direction="in"/>
      <arg name="sequence" type="u" direction="in"/>
      <arg name="text" type="s" direction="in"/>
      <arg name="keepOpen" type="b" direction="in"/>
      <arg name="status" type="s" direction="out"/>
    </method>
  </interface>
</node>`;

export function validMode(mode) {
    return mode === 'emoji' || mode === 'letters';
}

export function validPayload(mode, text) {
    // JS length counts UTF-16 units. A combination has up to eight 64-unit entries.
    return text.length > 0 && text.length <= 512 &&
        !Array.from(text).some(character => {
            const code = character.codePointAt(0);
            return code < 0x20 || (code >= 0x7f && code <= 0x9f);
        }) &&
        (mode === 'emoji' || (mode === 'letters' && Array.from(text).length === 1));
}

export function canSubmit(request, id, sequence, text) {
    return Boolean(request && request.id === id && request.sequence === sequence &&
        !request.checking && !request.invocation && validPayload(request.mode, text));
}
