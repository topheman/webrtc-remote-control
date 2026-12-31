# @webrtc-remote-control/core

[![npm](https://img.shields.io/npm/v/@webrtc-remote-control/core?color=blue)](https://www.npmjs.com/package/@webrtc-remote-control/core)
[![ci](https://github.com/topheman/webrtc-remote-control/actions/workflows/ci.yml/badge.svg)](https://github.com/topheman/webrtc-remote-control/actions/workflows/ci.yml)
[![Demo](https://img.shields.io/badge/demo-online-blue.svg)](http://webrtc-remote-control.vercel.app/)

Imagine you could simply control a web page opened in a browser (master) from an other page in an other browser (remote), just like you would with a TV and a remote.

webrtc-remote-control lets you do that (based on [PeerJS](https://peerjs.com)) and handles the disconnections / reconnections, providing a simple API.

[How it works](https://webrtc-remote-control.vercel.app/how-it-works/index.html) shows it in short animated stories you can play with: how the pages connect, lose each other and meet again.

## Installation

```sh
npm install peerjs @webrtc-remote-control/core
```

This package is the core one. Implementations for popular frameworks such as react or vue are available [here](https://github.com/topheman/webrtc-remote-control/tree/master/packages).

## Usage

peerjs is a peer dependency, so install it alongside this package and import it:

```js
import { Peer } from "peerjs";
```

<details>
<summary>In TypeScript, <code>new Peer(getPeerId())</code> needs one cast</summary>

`getPeerId()` returns `string | undefined` - `undefined` on a first visit, which
peerjs reads as "allocate me an id from the brokering server". Its declarations do
not describe that: it declares `()`, `(options)` and `(id: string, options?)`, and
none of them admits an absent id alongside options. The gap is in the types only,
so fix it in the types - declare the missing overload once, rather than branching
at runtime or asserting at every call site:

```ts
import { Peer as PeerJs } from "peerjs";
import type { PeerOptions } from "peerjs";

export const Peer = PeerJs as typeof PeerJs & {
  new (id: string | undefined, options?: PeerOptions): PeerJs;
};
```

The examples below assume that `Peer`.

</details>

Direct link to the [demo](https://webrtc-remote-control.vercel.app/counter-vanilla/master.html) source code: [master.ts](https://github.com/topheman/webrtc-remote-control/blob/master/demo/counter-vanilla/js/master.ts) / [remote.ts](https://github.com/topheman/webrtc-remote-control/blob/master/demo/counter-vanilla/js/remote.ts)

### master

```js
import prepare, { prepareUtils } from "@webrtc-remote-control/core/master";

async function init() {
  const { bindConnection, getPeerId, humanizeError } = prepare(prepareUtils());
  const peer = new Peer(getPeerId());
  peer.on("open", (peerId) => {
    // do something with this master peerId - create some url to open the browser based on it
  });

  const api = await bindConnection(peer);
  api.on("remote.connect", ({ id }) => {
    console.log(`Yay, remote ${id} just connected to master!`);
  });
  api.on("remote.disconnect", ({ id }) => {
    console.log(`Boo, remote ${id} just disconnected from master!`);
  });
  api.on("data", ({ id }, data) => {
    console.log(`Remote ${id} just sent the message`, data);
  });

  // send some data to the remotes
  api.sendAll({ msg: "Hello world to all remotes" });
  // api.sendTo(remoteId, { msg: "Hello world to a specific remote" });
}
```

### remote

```js
import prepare, { prepareUtils } from "@webrtc-remote-control/core/remote";

async function init() {
  const { bindConnection, getPeerId, humanizeError } = prepare(prepareUtils());
  const peer = new Peer(getPeerId());

  // connect to master with `masterPeerId` (passed via QRCode, url, email ...)
  const api = await bindConnection(peer, masterPeerId);
  api.on("remote.disconnect", ({ id }) => {
    console.log(`Boo, remote ${id} just disconnected from master!`);
  });
  api.on("remote.reconnect", ({ id }) => {
    console.log(`Yay, remote ${id} just reconnected to master!`);
  });
  api.on("data", (_, data) => {
    console.log("Master just sent this message", data);
  });

  // send some data
  api.send({ msg: "Hello master page" });
}
```

### Messages sent before you listen

On both the master and the remote, `data` received before the first
`api.on("data", ...)` is not lost: it is queued and delivered to that first
listener, in order, at most 100 messages (the oldest are dropped past that).
Every listener added in the same synchronous run gets them; one added later, or
after all listeners were removed, does not.

Only `data` is queued. A master that subscribes late can receive `data` from a
remote whose `remote.connect` it never saw, so do not assume every `id` is
already known.

### When the other side stops answering

A phone that loses its network, or whose browser is killed, does not close its
connection. Two events, emitted on the master and on the remote, tell you about
it. Both carry `id`, the remote's id:

- `remote.interrupted`: the other side stopped answering. The browser takes a few
  seconds to notice, so a shorter cut emits nothing.
- `remote.resumed`: the same connection answers again.

An interruption is not a disconnection:

|                              | `remote.interrupted`                              | `remote.disconnect`                                    |
| ---------------------------- | ------------------------------------------------- | ------------------------------------------------------ |
| The connection               | still exists, and may recover by itself           | is closed                                              |
| On the master                | the remote is still connected, `sendAll` included | the remote is gone                                     |
| On the remote                | nothing is retried yet                            | it starts reconnecting, see the next section           |
| What comes next, if anything | `remote.resumed` or `remote.disconnect`           | `remote.connect` (master), `remote.reconnect` (remote) |

Messages sent during an interruption may be lost.

A remote does not wait forever: it closes a connection that does not come back
and reconnects, see
[When a remote replaces its connection](#when-a-remote-replaces-its-connection).

On a master, do not count on a `remote.disconnect` to follow: in Chrome it may
never get one, even when the remote is gone for good. To free the place of a
remote that does not come back, start your own timer on `remote.interrupted`, and
cancel it on `remote.resumed` and on `remote.disconnect`:

```js
const timers = new Map();

function cancelTimer(id) {
  clearTimeout(timers.get(id));
  timers.delete(id);
}

api.on("remote.connect", ({ id }) => {
  addPlayer(id);
});
api.on("remote.interrupted", ({ id }) => {
  timers.set(
    id,
    setTimeout(() => removePlayer(id), 30_000),
  );
});
api.on("remote.resumed", ({ id }) => {
  cancelTimer(id);
  // the timer may have removed it, and no `remote.connect` is emitted here
  addPlayer(id);
});
api.on("remote.disconnect", ({ id }) => {
  cancelTimer(id);
  removePlayer(id);
});
```

`addPlayer` and `removePlayer` are yours, and must accept an id that is already
added or already removed.

### When a remote replaces its connection

A phone that spends a while in another app, or loses its network, can come back
with a connection that is dead but never closes. The remote closes it and
reconnects by itself, with the same events as any other reconnection, when:

- the browser reports the connection as failed while the page is visible, which
  Chrome does about 10 seconds after `remote.interrupted`;
- the page is shown again and the connection is not back after 2 seconds. It
  gets those 2 seconds even when it is already reported as failed, since an
  iPhone's can still recover.

While the page is hidden, a silent connection is left alone. A master never
replaces one: remotes reconnect to their master, not the other way round.

### Telling the user about a reconnection

A remote that loses its master retries on a backoff - 1s, 2s, 4s, then 8s
repeatedly - and emits `remote.reconnecting` before each attempt, then
`remote.reconnect` once it is back. The payload carries `id`, the `attempt`
number, and `nextDelayMs`, the wait before the next try.

When the page is shown again or the network comes back (the window's `online`
event) during a reconnection, the remote does not wait for the end of the current
delay: it starts a new attempt at once, and the backoff starts over. `attempt`
goes back to 1, without another `remote.disconnect`. An attempt still on its
first delay, 1 second, is left to finish.

A first connection that stalls is retried on the same backoff, silently, since
`bindConnection` has not resolved yet. A `peer-unavailable` ends those retries:
the master id is wrong or the master is gone.

Deciding what to tell the user means knowing when "reconnecting" stops being a
plausible thing to say, and that means comparing `nextDelayMs` against the
backoff ceiling. That comparison is the library's job, so `prepareUtils` hands
out a `reconnectNotice` that makes it for you:

```js
import prepare, { prepareUtils } from "@webrtc-remote-control/core/remote";

const utils = prepareUtils();
const { bindConnection, getPeerId, humanizeError, reconnectNotice } =
  prepare(utils);

const api = await bindConnection(new Peer(getPeerId()), masterPeerId);

api.on("remote.reconnecting", (payload) => {
  setStatus(reconnectNotice(payload));
});
api.on("remote.reconnect", () => {
  setStatus(null);
});
```

Both messages are overridable, and either may be a value or a function of the
payload:

```js
const utils = prepareUtils({
  reconnectNotice: {
    reconnecting: ({ attempt }) => `Reconnecting (attempt ${attempt})...`,
    stalled: "The other screen seems gone. Try reloading.",
  },
});
```

Only the remote side is handed one - the `prepare` exported from
`@webrtc-remote-control/core/master` has no `reconnectNotice`, because a master
does not "reconnect", the remotes reconnect to their master. The react and vue
bindings take the same option and hand the notice out of `useRemote`; see their
READMEs for the one thing that differs there, which is that a context cannot
carry the inference described below.

`makeReconnectNotice` is the same factory on its own, for when you are not
building the rest of the utilities:

```js
import { makeReconnectNotice } from "@webrtc-remote-control/core";

const reconnectNotice = makeReconnectNotice();
```

Its two messages are independently typed and inferred from what you pass, so
returning something richer than a string - a React node, say - needs no
annotation and no cast.

### Skipping the errors the retry loop provokes

While the retry loop runs, peerjs emits `peer-unavailable` for every attempt
that loses its race to the master re-registering its stored id. Passing those
through `humanizeError` talks over the notice with advice to reload - the one
thing the user should not do mid-recovery. Rewording the message is not a fix
either: on a first connection, where `peer-unavailable` means the master id is wrong or gone and stops any retry, that advice is correct.

What separates the two cases is whether the retry loop is running, and that is
state only this library holds. `isIgnorableError` answers it, so you do not have
to track it yourself:

```js
const peer = new Peer(getPeerId());
const { bindConnection, humanizeError, isIgnorableError } = prepare(utils);

peer.on("error", (error) => {
  // your own logging still sees every error
  console.error(error);
  if (isIgnorableError(error)) {
    return;
  }
  setErrors([humanizeError(error)]);
});
```

Nothing is intercepted. You subscribe to your own `Peer` exactly as before and
receive every event it emits; the predicate only answers a question, and you
still write the `return`. It answers `true` for an error you can leave off the
screen, in two cases:

- a reconnection is in flight and the error is `peer-unavailable` or
  `unavailable-id` - the second when the signaling server still holds the
  remote's id from before the outage;
- the connection to the master is open and the error is `network`, or
  `socket-closed`, which peerjs declares but 1.5.5 never emits - see
  [When a remote only loses the signaling server](#when-a-remote-only-loses-the-signaling-server).

What it cannot do is tell which peer an error is about, since
peerjs carries that id only inside the message text, so a page whose `Peer` also
connects to ids this library does not manage should not call it. Call
`prepare` once per `Peer` too: the predicate answers for all the connections
bound through it together.

Like `reconnectNotice`, it is handed out by the remote side alone.

### When a remote only loses the signaling server

The signaling server is only needed to connect. When iOS suspends a page, the
socket to it can drop while the data channel to the master survives. The remote's
`Peer` then emits a `network` error ("Lost connection to server.") although
messages still reach the master, and since the connection never closed, no
`remote.reconnect` follows to take an error message back.

So `isIgnorableError` is `true` for it while the connection to the master is
open, an interruption included. It is `false` before the first connection opens
and during a reconnection, where the signaling server is needed and the error is
worth showing.

Do not disable your controls on that error, nor on peerjs's `disconnected`
event: `remote.disconnect` and `remote.reconnect` tell when messages stop and
start reaching the master. If the connection closes later, the remote rejoins the
signaling server before reconnecting.

An application that still wants to report the loss can read `error.type` before
calling the predicate. A master should show it: it keeps its remotes, but no new
one can join.

### Retrying an id the signaling server still holds

A page that reloads under the id `getPeerId` kept for it can reach the
signaling server before the old page's socket is gone. The server then refuses
the id with `unavailable-id`, and peerjs destroys a `Peer` that has never
opened, so `bindConnection` waits for an `open` that never comes. Recovering
means building another `Peer`. The react and vue providers do it for you; with
core alone, the pieces are exported:

```js
import {
  ID_TAKEN_MAX_ATTEMPTS,
  onIdTakenBeforeOpen,
  reconnectDelay,
} from "@webrtc-remote-control/core";

let attempt = 0;
function start() {
  // After five refusals, take a fresh id - on a master, only while someone can
  // see its new link.
  const fresh =
    attempt >= ID_TAKEN_MAX_ATTEMPTS && document.visibilityState === "visible";
  const peer = new Peer(fresh ? undefined : getPeerId());
  // No other socket can hold a fresh id, so it is tried once.
  if (!fresh) {
    const stop = onIdTakenBeforeOpen(peer, () => {
      stop();
      setTimeout(start, reconnectDelay(attempt));
      attempt += 1;
    });
  }
  bindConnection(peer /* , masterPeerId on the remote side */);
}
start();
```

The listener only fires before the peer's first `open`: afterwards peerjs
merely disconnects on `unavailable-id`, the remote's reconnection loop already
handles that, and `isIgnorableError` says so. A master that ends up on a fresh id is no longer the one
its remotes were pointed at, so they need its new link.

## TypeScript

TypeScript types are shipped with the package.

## Module format

The package ships as ES modules only. There is no CommonJS or UMD build, so it
needs a bundler or a browser that loads `<script type="module">`.
