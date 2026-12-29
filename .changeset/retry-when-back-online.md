---
"@webrtc-remote-control/core": patch
---

A remote whose network comes back during a reconnection now starts a new attempt at once, instead of waiting for the end of a delay that may have grown to 8 seconds. It listens to the window's `online` event, which also covers a page that stayed visible, such as when airplane mode is turned off from the iOS Control Center. As when the page is shown again, the delays start over from 1 second and `remote.reconnecting` is emitted again with `attempt: 1`. In both cases, an attempt still on its first delay is left to finish.
