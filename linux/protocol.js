export const PATH = '/org/swashmoji/Prototype';
export const INTERFACE = 'org.swashmoji.Prototype';
export const XML = `
<node>
  <interface name="${INTERFACE}">
    <method name="Submit">
      <arg name="request" type="s" direction="in"/>
      <arg name="text" type="s" direction="in"/>
      <arg name="status" type="s" direction="out"/>
    </method>
  </interface>
</node>`;

export const choices = new Map([
    ['emoji', {text: '🚀', label: '🚀 Rocket'}],
    ['letters', {text: 'ü', label: 'ü'}],
]);
