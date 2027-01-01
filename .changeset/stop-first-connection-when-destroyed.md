---
"@webrtc-remote-control/core": patch
---

Stop retrying a remote's first connection once its peer is destroyed. The next retry called `peer.reconnect()`, which throws on a destroyed peer.
