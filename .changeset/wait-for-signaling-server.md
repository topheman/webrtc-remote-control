---
"@webrtc-remote-control/core": patch
---

A remote that has to rejoin the signaling server before reconnecting now waits until the server has answered. When that took longer than an attempt, the next attempt called the master too early: PeerJS dropped the offer without an error, and the remote stayed disconnected for one more delay, up to 8 seconds.
