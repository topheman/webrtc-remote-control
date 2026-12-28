---
"@webrtc-remote-control/core": minor
---

Emit `remote.interrupted` when the other side stops answering, and `remote.resumed` when the same connection answers again, on both the master and the remote. The connection stays open in between, and a `remote.disconnect` does not necessarily follow: a master running in Chrome may never get one, so an application that wants to free the remote's place has to use its own timer.
