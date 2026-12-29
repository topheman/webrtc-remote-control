---
"@webrtc-remote-control/core": patch
---

A remote whose page is shown again during a reconnection now starts a new attempt at once, instead of waiting for the end of a delay that may have grown to 8 seconds while the page was hidden. The delays start over from 1 second, so `remote.reconnecting` is emitted again with `attempt: 1`; `remote.disconnect` is still emitted once per outage.
