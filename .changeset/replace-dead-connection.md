---
"@webrtc-remote-control/core": patch
---

A remote now replaces a connection that died without closing, instead of staying stuck until the page is reloaded. In Chrome, 40 seconds in another app on an Android phone was enough. The remote reconnects when `connectionState` becomes `failed` while its page is visible, or when its page is shown again and the connection is not back after 2 seconds. It emits the same `remote.disconnect`, `remote.reconnecting` and `remote.reconnect` as any other reconnection.
