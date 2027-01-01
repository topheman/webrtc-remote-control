# @webrtc-remote-control/vue

[![npm](https://img.shields.io/npm/v/@webrtc-remote-control/vue?color=blue)](https://www.npmjs.com/package/@webrtc-remote-control/vue)
[![ci](https://github.com/topheman/webrtc-remote-control/actions/workflows/ci.yml/badge.svg)](https://github.com/topheman/webrtc-remote-control/actions/workflows/ci.yml)
[![Demo](https://img.shields.io/badge/demo-online-blue.svg)](http://webrtc-remote-control.vercel.app/)

Imagine you could simply control a web page opened in a browser (master) from an other page in an other browser (remote), just like you would with a TV and a remote.

webrtc-remote-control lets you do that (based on [PeerJS](https://peerjs.com)) and handles the disconnections / reconnections, providing a simple API.

## Installation

```sh
npm install peerjs @webrtc-remote-control/vue
```

This package relies on [@webrtc-remote-control/core](https://github.com/topheman/webrtc-remote-control/tree/master/packages/core#readme) (the implementation in vanillaJS). Other implementations for popular frameworks are available [here](https://github.com/topheman/webrtc-remote-control/tree/master/packages).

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

Direct link to the [demo](https://webrtc-remote-control.vercel.app/counter-vue/index.html) source code: [App.vue](https://github.com/topheman/webrtc-remote-control/blob/master/demo/counter-vue/js/App.vue) / [Master.vue](https://github.com/topheman/webrtc-remote-control/blob/master/demo/counter-vue/js/Master.vue) / [Remote.vue](https://github.com/topheman/webrtc-remote-control/blob/master/demo/counter-vue/js/Remote.vue)

## Building with an LLM

[`demo/counter-vue/llm.md`](https://github.com/topheman/webrtc-remote-control/blob/master/demo/counter-vue/llm.md)
is a guide written for coding assistants. It states the parts of the contract the types cannot:
that the mode comes from the URL hash, what `sessionStorageKey` buys you on reload, how `state`
narrows `api` and `peer`, and which responsibilities sit with this package rather than with your
application. Paste it into your assistant's context, or point the assistant at the URL.

## Unmounting

When the component that called `provideMaster` or `provideRemote` unmounts, its
`Peer` is destroyed: the connections close, and nothing reconnects. So call them
in a component that lives as long as the connection should, and have `init`
create a new `Peer` on each call:

```js
provideMaster(({ getPeerId }) => new Peer(getPeerId()));
```

An `init` that returns the same `Peer` every time would hand back a destroyed
one after the first unmount.

On a master, listeners still attached when the peer is destroyed get a
`remote.disconnect` for each remote.

## Interruptions

When the other side stops answering without closing the connection - a phone that
loses its network, say - `api` emits `remote.interrupted`, then `remote.resumed`
if that same connection answers again. Both exist on the master and on the
remote:

```js
const { api } = state.value; // once `ready` is true, `state` being from useRemote()

api.on("remote.interrupted", () => {
  errors.value = ["The other screen is not answering..."];
});
api.on("remote.resumed", () => {
  errors.value = null;
});
```

This is not `remote.disconnect`: the connection still exists, so a master keeps
the remote and a remote does not start reconnecting yet. Messages sent meanwhile
may be lost. If the connection does not come back, the remote
[replaces it](https://github.com/topheman/webrtc-remote-control/tree/master/packages/core#when-a-remote-replaces-its-connection)
by itself. On a master, a `remote.disconnect` does not necessarily follow, so
freeing the remote's place needs your own timer: see
[the core README](https://github.com/topheman/webrtc-remote-control/tree/master/packages/core#when-the-other-side-stops-answering)
for the example.

## Reconnection

A remote that loses its master retries on a backoff and emits `remote.reconnecting`
before each attempt, then `remote.reconnect` once it is back. When the page
is shown again or the network comes back meanwhile, it retries at once and the backoff
starts over. `useRemote` hands out a `reconnectNotice` that turns that payload into something to show:

```js
const { reconnectNotice } = useRemote();

api.on("remote.reconnecting", (payload) => {
  errors.value = [reconnectNotice(payload)];
});
api.on("remote.reconnect", () => {
  errors.value = null;
});
```

The wording is overridable on `provideRemote`, and either half may be a value or
a function of the payload:

```js
provideRemote((utils) => new Peer(utils.getPeerId()), {
  masterPeerId,
  reconnectNotice: {
    reconnecting: ({ attempt }) => `Reconnecting (attempt ${attempt})...`,
    stalled: "The other screen seems gone. Try reloading.",
  },
});
```

A notice does not have to be a string, and core types each half of it
independently. TypeScript infers those types from what you pass to
`provideRemote`, but the injection key is created once, at module scope, so it
cannot carry that inference to the composable. Name it there instead:

```ts
const { reconnectNotice } = useRemote<VNode>();
```

`reconnectNotice` has no counterpart on `useMaster`: reconnecting is something a
remote does to its master, not the other way round.

See [the core README](https://github.com/topheman/webrtc-remote-control/tree/master/packages/core#telling-the-user-about-a-reconnection)
for what the notice decides.

## Errors

Errors come from your own `Peer`, and both `useMaster` and `useRemote` hand out
two helpers for them: `humanizeError` turns one into a message, and
`isIgnorableError` tells the errors you can leave off the screen from the ones
worth showing. Your subscription to your peer is untouched - the
predicate answers a question, and you still write the `return`:

```js
const { state, humanizeError, isIgnorableError } = useMaster(); // same for useRemote()

watch(
  () => state.value.peer,
  (peer, _, onCleanup) => {
    if (!peer) {
      return;
    }
    const onPeerError = (error) => {
      if (isIgnorableError(error)) {
        return;
      }
      errors.value = [humanizeError(error)];
    };
    peer.on("error", onPeerError);
    onCleanup(() => {
      peer.off("error", onPeerError);
    });
  },
  { immediate: true },
);
```

Subscribe in a `watch` on `state.value.peer`, not once `ready` is true. A page
that reloads under its stored id can reach the signaling server before the old
page's socket is gone, and is refused with `unavailable-id`. The provider then
builds a new `Peer` under the same id, waiting a little longer each time, and
takes a fresh id after five refusals - once, and on a master only while the page
is visible, since its link changes. Each attempt is a new `Peer`, so
`state.value.peer` can change before `ready`, and `isIgnorableError` is `true`
for those errors while they are being retried.

On a remote, the predicate also covers the `peer-unavailable` errors the
reconnection loop provokes, which `humanizeError` would otherwise turn into
advice to reload, talking over the notice, and the `network` error of a remote
that lost the signaling server while its connection to the master is still open,
as happens when iOS suspends the page. Messages still go through then, so follow
`remote.disconnect` and `remote.reconnect` to disable your controls, not the
errors. To report that loss anyway, read `error.type` before calling the
predicate. On a master it is `false` for that error, since no new remote can
join. See
[the core README](https://github.com/topheman/webrtc-remote-control/tree/master/packages/core#skipping-the-errors-the-retry-loop-provokes)
for what the predicate does and does not claim.

## TypeScript

TypeScript types are shipped with the package.

## Module format

The package ships as ES modules only. There is no CommonJS or UMD build, so it
needs a bundler or a browser that loads `<script type="module">`.
