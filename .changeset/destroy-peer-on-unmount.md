---
"@webrtc-remote-control/react": minor
"@webrtc-remote-control/vue": minor
---

Destroy the peer when a provider unmounts, instead of only disconnecting it from the signaling server. Connections no longer survive the unmount, and a remote no longer reconnects after it. On a master, listeners still attached at that moment get a `remote.disconnect` for each remote. In React's StrictMode, a remote no longer connects twice or throws "Cannot read properties of undefined (reading 'on')".

`init` must create a new `Peer` on each call: one that returns the same `Peer` every time gets a destroyed one after the first unmount, StrictMode's included.
