# Change Log

## 0.8.4

### Patch Changes

- [#134](https://github.com/topheman/webrtc-remote-control/pull/134) [`7908f83`](https://github.com/topheman/webrtc-remote-control/commit/7908f838b04f2484a29b79542037ad63e581f352) Thanks [@topheman](https://github.com/topheman)! - Stop retrying a remote's first connection once its peer is destroyed. The next retry called `peer.reconnect()`, which throws on a destroyed peer.

## 0.8.3

### Patch Changes

- [#124](https://github.com/topheman/webrtc-remote-control/pull/124) [`ff2f07c`](https://github.com/topheman/webrtc-remote-control/commit/ff2f07cf630382c67959ecd8c0ded0540f02ec82) Thanks [@topheman](https://github.com/topheman)! - Link the README to the new "How it works" page, which shows how the pages connect, lose each other and meet again.

## 0.8.2

### Patch Changes

- [#121](https://github.com/topheman/webrtc-remote-control/pull/121) [`8f8c975`](https://github.com/topheman/webrtc-remote-control/commit/8f8c975616209ce4521c974617cb4834368cf05c) Thanks [@topheman](https://github.com/topheman)! - A remote whose network comes back during a reconnection now starts a new attempt at once, instead of waiting for the end of a delay that may have grown to 8 seconds. It listens to the window's `online` event, which also covers a page that stayed visible, such as when airplane mode is turned off from the iOS Control Center. As when the page is shown again, the delays start over from 1 second and `remote.reconnecting` is emitted again with `attempt: 1`. In both cases, an attempt still on its first delay is left to finish.

## 0.8.1

### Patch Changes

- [#120](https://github.com/topheman/webrtc-remote-control/pull/120) [`2c7a23a`](https://github.com/topheman/webrtc-remote-control/commit/2c7a23abe0289dd5b70abb5825119d4a5612db18) Thanks [@topheman](https://github.com/topheman)! - A remote whose page is shown again during a reconnection now starts a new attempt at once, instead of waiting for the end of a delay that may have grown to 8 seconds while the page was hidden. The delays start over from 1 second, so `remote.reconnecting` is emitted again with `attempt: 1`; `remote.disconnect` is still emitted once per outage.

- [#118](https://github.com/topheman/webrtc-remote-control/pull/118) [`326610e`](https://github.com/topheman/webrtc-remote-control/commit/326610eb3c102cbf80bda696bc4c4834177ef4ee) Thanks [@topheman](https://github.com/topheman)! - A remote that has to rejoin the signaling server before reconnecting now waits until the server has answered. When that took longer than an attempt, the next attempt called the master too early: PeerJS dropped the offer without an error, and the remote stayed disconnected for one more delay, up to 8 seconds.

## 0.8.0

### Minor Changes

- [#114](https://github.com/topheman/webrtc-remote-control/pull/114) [`1e6f6e6`](https://github.com/topheman/webrtc-remote-control/commit/1e6f6e6046765900a217c7e892c6347ec3f84e9c) Thanks [@topheman](https://github.com/topheman)! - On a remote, `isIgnorableError` is now also `true` for `network` errors received while the connection to the master is open. The remote only lost the signaling server, as happens when iOS suspends the page, and messages still reach the master. **An application that already filters its errors with `isIgnorableError` stops showing these while the remote is connected**; to keep reporting them, read `error.type` before calling it. It stays `false` for them before the first connection and during a reconnection, and on a master, which no new remote can join without the signaling server.

## 0.7.1

### Patch Changes

- [#111](https://github.com/topheman/webrtc-remote-control/pull/111) [`cfb495c`](https://github.com/topheman/webrtc-remote-control/commit/cfb495c672c5df48b3355d790978fb4f72d95067) Thanks [@topheman](https://github.com/topheman)! - A remote now replaces a connection that died without closing, instead of staying stuck until the page is reloaded. In Chrome, 40 seconds in another app on an Android phone was enough. The remote reconnects when `connectionState` becomes `failed` while its page is visible, or when its page is shown again and the connection is not back after 2 seconds. It emits the same `remote.disconnect`, `remote.reconnecting` and `remote.reconnect` as any other reconnection.

## 0.7.0

### Minor Changes

- [#106](https://github.com/topheman/webrtc-remote-control/pull/106) [`c4efd5f`](https://github.com/topheman/webrtc-remote-control/commit/c4efd5fd2518623f43d80dc48afdc4c002cf8395) Thanks [@topheman](https://github.com/topheman)! - Emit `remote.interrupted` when the other side stops answering, and `remote.resumed` when the same connection answers again, on both the master and the remote. The connection stays open in between, and a `remote.disconnect` does not necessarily follow: a master running in Chrome may never get one, so an application that wants to free the remote's place has to use its own timer.

## 0.6.0

### Minor Changes

- [#92](https://github.com/topheman/webrtc-remote-control/pull/92) [`dc82b70`](https://github.com/topheman/webrtc-remote-control/commit/dc82b70493d3cfb8460a9c086ad656fa21d0224e) Thanks [@topheman](https://github.com/topheman)! - Retry a page whose stored peer id the signaling server still holds. A reload could reach the server before the old page's socket was gone; peerjs then destroyed the unopened peer and the page never connected. The react and vue providers now build a new peer under the same id with a growing delay, and take a fresh id after five refusals - once, and on a master only while the page is visible. `isIgnorableError` is `true` for those `unavailable-id` errors and is now handed out by `useMaster` too. Core's remote `isIgnorableError` also covers an `unavailable-id` met while reconnecting. Core exports `onIdTakenBeforeOpen`, `reconnectDelay` and `ID_TAKEN_MAX_ATTEMPTS` for applications without a provider.

### Patch Changes

- [#91](https://github.com/topheman/webrtc-remote-control/pull/91) [`5609996`](https://github.com/topheman/webrtc-remote-control/commit/56099967312945c8e2ac192e37e84cd3157ea8ab) Thanks [@topheman](https://github.com/topheman)! - Stop a remote from reconnecting when the application destroys its peer. peerjs closes the connections before it marks the peer destroyed, so the remote used to reconnect from inside `peer.destroy()`, opening a signaling socket that kept the peer id taken until the page unloaded. `remote.disconnect` and `remote.reconnecting` are no longer emitted in that case.

## 0.5.3

### Patch Changes

- [#88](https://github.com/topheman/webrtc-remote-control/pull/88) [`5fd04c9`](https://github.com/topheman/webrtc-remote-control/commit/5fd04c9a8fd1ce8a13f36b083484a070739d1343) Thanks [@topheman](https://github.com/topheman)! - Deliver `data` received before the first `data` listener instead of dropping it, on both the master and the remote. Up to 100 messages are queued and handed to the listeners added in the same synchronous run as the first one. This fixes the React bindings losing a message sent right after the connection opened.

## 0.5.2

### Patch Changes

- [#84](https://github.com/topheman/webrtc-remote-control/pull/84) [`f6e61f8`](https://github.com/topheman/webrtc-remote-control/commit/f6e61f81d4a0bd4fe13ffd26b0136dddba9f532a) Thanks [@topheman](https://github.com/topheman)! - A remote now retries a first connection that never opens, on the same backoff as a reconnection, instead of leaving `bindConnection` pending forever when ICE stalls. A `peer-unavailable` before the first open still means the master id is wrong or gone, so it ends the retries and `isIgnorableError` keeps returning `false` for it.

## 0.5.1

### Patch Changes

- [#82](https://github.com/topheman/webrtc-remote-control/pull/82) [`25e6723`](https://github.com/topheman/webrtc-remote-control/commit/25e6723d6e7aecf3f8df2b132fdb8f6d89328224) Thanks [@topheman](https://github.com/topheman)! - A remote now closes its connection on `pagehide` instead of `beforeunload`, which iOS Safari skips when it puts the page in the back/forward cache, so the master no longer keeps listing a remote that navigated away. When the page is restored from that cache, the remote reconnects, rejoining the signaling server first if it lost it.

## 0.5.0

### Minor Changes

- [#69](https://github.com/topheman/webrtc-remote-control/pull/69) [`3a23f68`](https://github.com/topheman/webrtc-remote-control/commit/3a23f68286ac3a415b25d2efa56100c9024ff0ba) Thanks [@topheman](https://github.com/topheman)! - The `prepare` exported from `@webrtc-remote-control/core/remote` hands out an
  `isIgnorableError` predicate, next to `humanizeError` and `reconnectNotice`.
  
  While the retry loop runs, peerjs emits `peer-unavailable` for every attempt
  that loses its race to the master re-registering its stored id. Running those
  through `humanizeError` talks over the reconnection notice with advice to
  reload, which is the one thing a user should not do mid-recovery - and the
  message cannot simply be reworded, because on a first connection, which is never
  retried, that advice is correct. What separates the two cases is whether the
  retry loop is running, and until now every application had to shadow that with a
  flag of its own, maintained across the `remote.reconnecting` and
  `remote.reconnect` handlers.
  
  ```js
  const { bindConnection, humanizeError, isIgnorableError } = prepare(utils);
  
  peer.on("error", (error) => {
    console.error(error); // your logging still sees every error
    if (isIgnorableError(error)) {
      return;
    }
    setErrors([humanizeError(error)]);
  });
  ```
  
  Nothing is intercepted. The library does not subscribe to your `Peer`, wrap it
  or filter it: you receive every event exactly as before, and you still write the
  `return`. The predicate answers `true` only for `peer-unavailable`, and only
  while a reconnection is in flight. It cannot tell which peer an error is about -
  peerjs carries that id only inside the message text - so an application whose
  `Peer` also connects to ids this library does not manage should not call it.
  
  Only the remote side is handed one, for the same reason `reconnectNotice` is: a
  master does not reconnect, its remotes reconnect to it.

## 0.4.0

### Minor Changes

- [#67](https://github.com/topheman/webrtc-remote-control/pull/67) [`dd6f63d`](https://github.com/topheman/webrtc-remote-control/commit/dd6f63d78406a568ed7f03c0dff6a61b6ddb6088) Thanks [@topheman](https://github.com/topheman)! - `prepare` from `@webrtc-remote-control/core/remote` now hands back the
  `reconnectNotice` it was given, alongside `humanizeError` and `getPeerId`.
  
  `prepareUtils` has built one since 0.3.0, but the per-mode bundle dropped it, so
  the only way to reach it was to keep the `prepareUtils` result around. That is
  fine in a vanilla application and impossible in a binding, which hands the
  bundle out and keeps nothing - which is why the react and vue packages could not
  offer a notice at all.
  
  The remote side is the only one that gets it. `prepare` from
  `@webrtc-remote-control/core/master` is unchanged, because a master does not
  "reconnect" - the remotes reconnect to their master.
  
  `PrepareRemoteUtils` gains an optional `reconnectNotice`, and `prepare` fills in
  the default factory when it is absent, so what it returns always has one. A
  caller handing in a bundle of their own rather than the one `prepareUtils`
  builds keeps compiling, and still gets a notice.

## 0.3.1

### Patch Changes

- [#65](https://github.com/topheman/webrtc-remote-control/pull/65) [`ad94d46`](https://github.com/topheman/webrtc-remote-control/commit/ad94d468ccd13fe47d230f4babfcc789647fd4c2) Thanks [@topheman](https://github.com/topheman)! - Corrected the README of all three packages.
  
  The Usage section told you to load peerjs from a `<script>` tag, contradicting
  the Installation section three lines above it and the demo, which bundles peerjs
  as a normal import. It now shows the import, and explains the one cast
  TypeScript needs: `getPeerId()` returns `string | undefined`, peerjs declares no
  overload admitting an absent id alongside options, and the gap is in the types
  only - so it is closed in the types rather than by branching at runtime.
  
  The reconnection API added in 0.3.0 was documented nowhere. The core README now
  covers `remote.reconnecting`, `reconnectNotice` and `makeReconnectNotice`,
  including the `peer-unavailable` errors worth skipping while the retry loop is
  running. The react and vue READMEs point at it and state plainly that their
  bindings do not pass a `reconnectNotice` option through yet.

## 0.3.0

### Minor Changes

- [#54](https://github.com/topheman/webrtc-remote-control/pull/54) [`d953051`](https://github.com/topheman/webrtc-remote-control/commit/d95305190e1add0364aef6d2179ea21130c5be6d) Thanks [@topheman](https://github.com/topheman)! - Added a `remote.reconnecting` event and a `makeReconnectNotice` factory, so an
  application can tell "coming back" from "gone" without knowing how the backoff
  is tuned.
  
  Now that the remote retries a lost connection, `peer-unavailable` on the `Peer`
  became misleading on its own: it fires on an attempt that lost its race to the
  master re-registering, says nothing about whether anything is still trying, and
  the built-in message for it advises reloading the page - which is the one thing
  the user does not need to do while a retry is in flight.
  
  `remote.reconnecting` fires once per reconnection attempt, including the
  immediate one, and carries `{ id, attempt, nextDelayMs }`. It is deliberately
  **not** emitted for the first connection, which is not retried: a
  `peer-unavailable` there really does mean the master id is wrong or gone, and
  telling the user to reload is the honest answer - so the built-in message for
  that error is unchanged.
  
  `makeReconnectNotice` turns that payload into something to show, and owns the
  judgement of when "reconnecting" stops being plausible. It is built the same way
  as `makeHumanizeError` - optional overrides, built-in defaults - and
  `prepareUtils` now hands out a `reconnectNotice` alongside `humanizeError`:
  
  ```js
  const { reconnectNotice } = prepareUtils();
  wrcRemote.on("remote.reconnecting", (payload) => {
    setStatus(reconnectNotice(payload));
  });
  wrcRemote.on("remote.reconnect", () => setStatus(null));
  ```
  
  Either message can be overridden, as a value or as a function of the payload:
  
  ```js
  makeReconnectNotice({
    reconnecting: "Hold on...",
    stalled: ({ attempt }) => `No answer after ${attempt} tries.`,
  });
  ```
  
  The threshold it switches on is the backoff ceiling, and it stays core's to
  know. A consumer picks the wording, never the number - so retuning the backoff
  in a later release cannot silently make anyone's copied comparison wrong. The
  type parameters are inferred from the overrides, so returning something richer
  than a string - a React node, say - needs no annotation and no cast.
  
  Additive throughout: subscribing to an event name that did not exist was not
  possible before, and `prepareUtils` gained a key rather than changing one.

- [#59](https://github.com/topheman/webrtc-remote-control/pull/59) [`85141d3`](https://github.com/topheman/webrtc-remote-control/commit/85141d3a65dffdda92d93765826959476a7d32d7) Thanks [@topheman](https://github.com/topheman)! - `getPeerId` returns `string | undefined` instead of `string | null`
  
  `getPeerId` reads the peer id kept in session storage and returns the empty case
  on a first visit, which peerjs takes as "allocate me one". That empty case used
  to be `null`, straight from `sessionStorage.getItem`. peerjs's constructor is
  `(id?: string, options?)`, so `null` worked at runtime but not in the
  declaration, and every `new Peer(getPeerId(), ...)` call site in TypeScript had
  to assert the value back to `string` - asserting away exactly the case the type
  existed to describe.
  
  It now returns `undefined`, so `new Peer(getPeerId(), getPeerjsConfig())` type
  checks as written. Nothing changes at runtime: peerjs treats both as "generate
  one".
  
  If you test the result for emptiness (`if (!id)`, `id ?? fallback`) or pass it
  straight to `new Peer`, there is nothing to do. If you compare against `null`
  explicitly - `getPeerId() === null` - switch to `undefined` or to a falsy check.
  JavaScript consumers are unaffected.

### Patch Changes

- [#55](https://github.com/topheman/webrtc-remote-control/pull/55) [`3653ddd`](https://github.com/topheman/webrtc-remote-control/commit/3653ddd1e75caa0b4dbb37845ab31b3d26c48426) Thanks [@topheman](https://github.com/topheman)! - A remote now closes its data connection when its page goes away, so the master
  learns a remote has left as soon as it happens.
  
  The `beforeunload` handler called `conn.disconnect()` behind an `if` guard, and
  `disconnect` is a method of peerjs's `Peer`, not of `DataConnection` - so the
  guard has never been true and the handler has never done anything. A master was
  left waiting for the data channel to time out on its own before it saw
  `remote.disconnect`. The handler now calls `conn.close()`, and abandons the
  current connection generation first so the close it causes is read as the
  teardown it is rather than as an outage worth retrying from a page that is
  already unloading.

- [#58](https://github.com/topheman/webrtc-remote-control/pull/58) [`9ffcfdf`](https://github.com/topheman/webrtc-remote-control/commit/9ffcfdf03434dcf5adc5e76926219ac5558cac92) Thanks [@topheman](https://github.com/topheman)! - A master now closes a remote's previous connection itself as soon as a
  reconnect for the same peer id arrives, instead of waiting on peerjs's own
  failure detection to notice it went stale.
  
  The old connection's `close` handler deleted the tracked connection by peer id
  unconditionally, with no check that it was still the one the master was
  holding for that id. When a remote reconnected - most commonly after a page
  reload - and the stale connection's `close` arrived after the replacement had
  already taken its place in the map, that belated close evicted the live
  connection instead: `sendTo`/`sendAll` silently stopped reaching a remote the
  application still showed as connected, and a `remote.disconnect` fired for a
  peer that had not actually left. The master now closes a superseded connection
  the moment it learns of its replacement, and ignores a stale connection's own
  close if something has already taken its place in the map.
  
  The master also enforces its own event contract now: exactly one
  `remote.connect` per tracked connection, none for a connection it has already
  replaced, and a `remote.disconnect` only for a connection it actually
  announced. A master coming back after a reload was seen receiving a second
  connection from a remote that had made a single reconnect attempt, and opening
  it too, which showed up as a duplicate `remote.connect` and, in an application
  keeping a list per event, a remote listed twice. The master no longer lets
  that reach the application, whichever way peerjs produces it.

- [#51](https://github.com/topheman/webrtc-remote-control/pull/51) [`acc08e1`](https://github.com/topheman/webrtc-remote-control/commit/acc08e1f9661a6cd5395b96a7eb470569bd0c9e1) Thanks [@topheman](https://github.com/topheman)! - The remote now retries a lost connection with exponential backoff instead of
  exactly once.
  
  Reloading a master used to be decided by a race. The remote saw its connection
  close, rebuilt it immediately, and that single attempt landed while the master's
  peer id was still unregistered with the signaling server. PeerJS answers that
  with `peer-unavailable` on the `Peer`, so the connection it handed back never
  opened and never closed - and a retry loop driven by `close` alone has nothing
  left to react to. The remote stayed dead until the user reloaded it by hand.
  
  The first retry is still immediate, so the common case where the master is still
  there is unchanged. What is new is that an attempt which has not opened is now
  abandoned on a deadline and tried again, waiting 1s, 2s, 4s and then 8s between
  attempts. An outage emits one `remote.disconnect`, however many attempts it
  takes, and `remote.reconnect` when one of them opens; the delay resets so a
  later outage starts from 1s again.
  
  Two deliberate differences from how 0.2.0 announced this fix:
  
  - **The retry is not bounded.** Giving up after N attempts leaves the remote in
    the state the bug was reported for - dead until someone reloads the page. The
    cap is on the delay instead, so a remote left open on a phone costs one
    connection attempt every 8s and recovers on its own whenever the master comes
    back.
  - **The trigger is a deadline, not the `peer-unavailable` error.** That error
    arrives on the `Peer`, which the consuming application owns and the library is
    not otherwise a listener on, and it identifies the unreachable peer only in
    its message text. A deadline covers `peer-unavailable` and an attempt that
    stalls with no error at all, without the library reaching into an object it
    was only lent.

## 0.2.1

### Minor Changes

- [#27](https://github.com/topheman/webrtc-remote-control/pull/27) [`0d3bab0`](https://github.com/topheman/webrtc-remote-control/commit/0d3bab061fc1c1acdb04681ed1245579fa5a73f6) Thanks [@topheman](https://github.com/topheman)! - Replace microbundle with `vp pack` (tsdown) and ship ES modules only.
  
  The packages now build from a single entry list per package, with `publint` and
  `attw` gating the `exports` map at build time. `@webrtc-remote-control/core` is
  flat: `master/` and `remote/` no longer carry a `package.json` apiece, and the
  `exports` map alone serves the two subpaths.
  
  The public subpaths are unchanged, so both of these keep working exactly as
  before:
  
  ```js
  import { master, remote, prepareUtils } from "@webrtc-remote-control/core";
  import prepare, { prepareUtils } from "@webrtc-remote-control/core/remote";
  ```
  
  What changes for consumers:
  
  - **No CommonJS and no UMD build.** The `main`, `module` and `unpkg` fields are
    gone, along with the `webrtc-remote-control*.umd.*.js` files that used to be
    reachable over unpkg. An ESM-aware bundler, or a browser loading
    `<script type="module">`, is now required.
  - **Pre-`exports` resolvers can no longer reach the core subpaths.** webpack 4
    and TypeScript's `moduleResolution: "node"` ignore the `exports` map and used
    to resolve `@webrtc-remote-control/core/master` by walking into the shipped
    `master/` directory. That directory is gone. Anything that reads `exports` -
    Node, Vite, webpack 5, TypeScript `bundler`/`node16`/`nodenext` - is
    unaffected.
  - **`files` no longer ships `src`.** Only `dist` is published, so deep imports
    into source paths stop resolving. Declarations moved with it, from
    `src/*.d.ts` to `dist/*.d.ts`.
  - `eventemitter3` moves from 4 to 5 in `@webrtc-remote-control/core`.
  
  React's JSX is still compiled with the classic `React.createElement` transform,
  so the `react >=16.8.0` peer range continues to hold.

- [#28](https://github.com/topheman/webrtc-remote-control/pull/28) [`d88d683`](https://github.com/topheman/webrtc-remote-control/commit/d88d683d93918963495c1e7177e2cb62203541e7) Thanks [@topheman](https://github.com/topheman)! - Port `@webrtc-remote-control/core` to TypeScript and generate its declarations.
  
  The sources are now `.ts` and `vp pack` generates `dist/*.d.ts` from them, so
  the declarations can no longer drift from the implementation. The hand-written
  ones are frozen under `legacy-types/` in the repository, where a compile-time
  assignability test asserts the generated shapes still satisfy them. `peerjs`
  supplies the `Peer` and `DataConnection` types that `bindConnection` and the
  connection handling used to take as `any`.
  
  Two runtime changes:
  
  - **The library no longer writes to your console.** The `console.log` calls in
    the master and remote connection handlers are gone. A library has no business
    logging into the console of the application embedding it.
  - **`send` on the remote side throws a real error when there is no
    connection.** That branch previously called `console.warning`, which is not a
    method of `Console`, so it already threw - with an unhelpful `TypeError`
    about a missing function. It now throws an `Error` naming the package and
    saying what went wrong. A plain `try`/`catch` is unaffected; a handler that
    narrowed on `e instanceof TypeError` no longer matches.
  
  Four type-level changes, which can surface as new errors in TypeScript
  consumers even though nothing about the runtime behaviour changed:
  
  - `getPeerId` returns `string | null`, not `string`. It reads
    `sessionStorage.getItem`, which returns `null` when no peer id has been
    stored, so the old declaration was wrong and callers were not being told to
    handle the empty case. The one place this bites is the idiom from the README,
    `new Peer(getPeerId())`: peerjs's constructor takes `string | undefined`, so
    in TypeScript that becomes `new Peer(getPeerId() ?? undefined)`. JavaScript
    callers are unaffected - `null` was always what they were getting.
  - `on` and `off` are typed by the events each side actually emits, rather than
    exposing eventemitter3's untyped signatures. Correct calls are unaffected; a
    listener with the wrong argument types, or a subscription to an event the
    library never emits, is now an error.
  - `bindConnection` takes peerjs's `Peer` instead of `any`.
  - The root export no longer declares `makeStoreAccessor`,
    `makeConnectionFilterUtilities` and `makeHumanizeError`. The old `index.d.ts`
    re-exported everything in `common`, but `index.js` never did, so importing
    any of the three from `"@webrtc-remote-control/core"` type-checked and then
    failed at runtime. `common` is not a public subpath, so they were never
    importable and are not importable now - only the declaration claimed
    otherwise. `prepareUtils` is unaffected and is still exported from `.`,
    `./master` and `./remote`.
  
  The three public subpaths, the `exports` map and every runtime signature are
  otherwise unchanged.

### Patch Changes

- [`3c18036`](https://github.com/topheman/webrtc-remote-control/commit/3c180361ba110decee8ac0a20d9bc4f20aeefb91) Thanks [@topheman](https://github.com/topheman)! - Fix the release pipeline so published tarballs no longer carry literal pnpm protocol strings.

  `0.2.0` shipped with `vite` and `vite-plus` still pinned to `catalog:` in `devDependencies`, because the release script shelled out to `npm publish` on the raw package directory instead of `pnpm publish`, and npm's publish path never rewrites pnpm's `workspace:`/`catalog:` protocols. This is cosmetic for `@webrtc-remote-control/core` - `devDependencies` are never installed by a consumer - but it is wrong metadata on the published package. `pnpm publish` performs that rewrite natively, so this release restores it.

- [#36](https://github.com/topheman/webrtc-remote-control/pull/36) [`82f8d1c`](https://github.com/topheman/webrtc-remote-control/commit/82f8d1cce5a3e2ea382d3acbfc72c20e13f5afa6) Thanks [@topheman](https://github.com/topheman)! - Known issues carried over on purpose, to be fixed in 0.3.0.
  
  This release is the TypeScript port and the toolchain move, and it was held to a
  "no behaviour changes" line throughout: where the port found a bug, it typed it
  and left it running rather than fixing it in the same breath. That keeps this
  version comparable with 0.1.3 - if something behaves differently for you here,
  it is a regression worth reporting, not a fix you were not told about.
  
  The following are known, reproduced and deliberately unfixed. Each gets its own
  pull request, and they land together in **0.3.0**:
  
  - **The remote retries a failed connection exactly once, immediately, with no
    backoff** (`@webrtc-remote-control/core`). When a master reloads, whether the
    remote reconnects is decided by which side wins a race: the remote's single
    retry against the master re-registering its peer id. It usually works, and
    when it does not the remote stays disconnected with no further attempt. The
    fix is a bounded retry with exponential backoff on `peer-unavailable`.
  - **The remote's `beforeunload` handler does nothing**
    (`@webrtc-remote-control/core`). It calls `disconnect()` on the data
    connection if that method exists, but `disconnect` belongs to PeerJS's `Peer`,
    not to `DataConnection`, so the guard has never been true against real PeerJS.
    Making it work means calling `close()`, which really does change what a master
    observes when a remote's page goes away.
  - **The React provider re-runs its effect on every render**
    (`@webrtc-remote-control/react`). The effect depends on a `utils` object that
    is rebuilt each render, so the connection is torn down and `init` called again
    far more often than intended.
  - **`ready` does not narrow `api`.** `usePeer` returns them as independent
    fields, so every use of `api` behind an `if (ready)` guard needs a non-null
    assertion. A discriminated result would make the guard do that work, and
    delete the assertions from consuming code. Same runtime, wider inference.
  
  `getPeerId` returning `string | null` is in the same family and is described in
  the core entry for this release; the ergonomics of the `new Peer(getPeerId())`
  idiom are part of the same 0.3.0 pass.

- [#35](https://github.com/topheman/webrtc-remote-control/pull/35) [`da0bfd7`](https://github.com/topheman/webrtc-remote-control/commit/da0bfd78d485a91ed4fd7f54f320b64edecf1e85) Thanks [@topheman](https://github.com/topheman)! - Point the READMEs at the demo sources that exist, and at the React LLM guide.
  
  Documentation only - no code in either package changes.
  
  The "direct link to source code" line still pointed at `master.js` / `remote.js`
  in core and `App.jsx` / `Master.jsx` / `Remote.jsx` in react. The demo was
  ported to TypeScript, so all five of those links were 404s.
  
  `@webrtc-remote-control/react` also gains a short section pointing at
  `demo/counter-react/llm.md`, a guide written for coding assistants. It covers
  what the declarations cannot: that the mode is derived from the URL hash, what
  `sessionStorageKey` buys you on reload, and which responsibilities sit with the
  package rather than with the application embedding it.

- [#30](https://github.com/topheman/webrtc-remote-control/pull/30) [`421fa5a`](https://github.com/topheman/webrtc-remote-control/commit/421fa5aea8c848148e32523a542bb0aa8d72aa62) Thanks [@topheman](https://github.com/topheman)! - Re-export the types of the four utilities `prepareUtils` returns.
  
  `GetPeerIdType`, `HumanizeErrorType`, `IsConnectionFromRemoteType` and
  `SetPeerIdToSessionStorageType` are importable from
  `"@webrtc-remote-control/core"` again. The pre-TypeScript `index.d.ts` declared
  them because it re-exported all of `common`, and the react and vue bindings name
  them in their own public declarations, so dropping them during the TypeScript
  port would have broken those packages' types. They are type-only exports;
  nothing about the runtime module changes.

- [#29](https://github.com/topheman/webrtc-remote-control/pull/29) [`d2f998b`](https://github.com/topheman/webrtc-remote-control/commit/d2f998b33fc9784e49972c284fb57a141f4600c1) Thanks [@topheman](https://github.com/topheman)! - Point the peerjs `<script>` snippet in the README at 1.5.5 instead of 1.5.4.
  
  Documentation only - no code in any of the three packages changes. peerjs 1.5.5
  is a release-tooling fix with no runtime difference from 1.5.4, and the demo now
  loads that version, so the copy-pasteable snippet matches what the demo actually
  runs.

## 0.2.0

Published with a broken release pipeline and removed from the registry. The
release script shelled out to `npm publish` on the raw package directory
instead of `pnpm publish`, which never rewrites pnpm's `workspace:`/`catalog:`
protocols - so this version shipped with `vite` and `vite-plus` pinned to the
literal string `catalog:` in `devDependencies`. Cosmetic only, since
`devDependencies` are never installed by a consumer, but it was wrong metadata
on a published package. The real content of this release, and the pipeline
fix, are in **0.2.1** above.

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [0.1.3](https://github.com/topheman/webrtc-remote-control/compare/@webrtc-remote-control/core@0.1.2...@webrtc-remote-control/core@0.1.3) (2025-05-27)

**Note:** Version bump only for package @webrtc-remote-control/core





## [0.1.2](https://github.com/topheman/webrtc-remote-control/compare/@webrtc-remote-control/core@0.1.1...@webrtc-remote-control/core@0.1.2) (2025-05-21)


### Bug Fixes

* correct types for esm ([3e65e30](https://github.com/topheman/webrtc-remote-control/commit/3e65e3093988d1b8bb6523995d0ee96f9f705323))
* missing shared folder in packages.json#files of core - failing types ([1276866](https://github.com/topheman/webrtc-remote-control/commit/12768665885a0897e5a3e2d0a83d42514280e673))


### Features

* **peerjs:** upgrade peerjs on demos from 1.3.2 to 1.4.6 ([4b89d7a](https://github.com/topheman/webrtc-remote-control/commit/4b89d7ad7993a6b3bf7f31e034ed9b4ac19f3b74))





## [0.1.1](https://github.com/topheman/webrtc-remote-control/compare/@webrtc-remote-control/core@0.1.0...@webrtc-remote-control/core@0.1.1) (2022-06-13)


### Bug Fixes

* **core:** missing types for core/shared ([8a91135](https://github.com/topheman/webrtc-remote-control/commit/8a91135ef6965dcf754851fd8ddd08f6095b6397))





# [0.1.0](https://github.com/topheman/webrtc-remote-control/compare/@webrtc-remote-control/core@0.0.1...@webrtc-remote-control/core@0.1.0) (2022-04-16)


### Features

* update homepage in package.json ([4038fd5](https://github.com/topheman/webrtc-remote-control/commit/4038fd51ac19f7285808de4ac8ad21eb7a461ab7))
