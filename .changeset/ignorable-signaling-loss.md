---
"@webrtc-remote-control/core": minor
"@webrtc-remote-control/react": minor
"@webrtc-remote-control/vue": minor
---

On a remote, `isIgnorableError` is now also `true` for a `network` or `socket-closed` error received while the connection to the master is open. The remote only lost the signaling server, as happens when iOS suspends the page, and messages still reach the master. **An application that already filters its errors with `isIgnorableError` stops showing these while the remote is connected**; to keep reporting them, read `error.type` before calling it. It stays `false` for them before the first connection and during a reconnection, and on a master, which no new remote can join without the signaling server.
