import type EventEmitter from "eventemitter3";
import type { DataConnection, Peer } from "peerjs";

import {
  DataQueueEmitter,
  makeConnectionFilterUtilities,
  makeReconnectNotice,
  reconnectDelay,
  relayInterruptions,
} from "./common.js";
import type {
  GetPeerIdType,
  HumanizableError,
  HumanizeErrorType,
  ReconnectingPayload,
  SetPeerIdToSessionStorageType,
} from "./common.js";

/**
 * The type of the predicate `prepare` hands out. Declared here rather than in
 * `common.ts` because it is the remote side's alone: a master does not
 * reconnect, and one that lost the signaling server can no longer be joined.
 */
export type IsIgnorableErrorType = (error: HumanizableError) => boolean;

export { makeReconnectNotice, prepareUtils } from "./common.js";

/**
 * The events a remote emits. See the note on `WrcMasterEvents`.
 */
export interface WrcRemoteEvents {
  /**
   * The connection to the master closed and a reconnection is starting. Not
   * fired when the application destroyed the peer itself.
   */
  "remote.disconnect": (payload: { id: string }) => void;
  /**
   * A reconnection attempt is starting. Fired once per attempt, including the
   * immediate one, and never for the first connection: its retries happen
   * before `bindConnection` resolves, so there is no one to tell.
   *
   * This is what lets an application tell "coming back" from "gone". Without
   * it the only signal is `peer-unavailable` on the `Peer`, which says nothing
   * about whether anyone is still trying. `attempt` counts from 1 and
   * `nextDelayMs` is how long this attempt is given before it is abandoned, so
   * an application can show a quiet notice at first and escalate to "try
   * reloading" once the delay has reached its ceiling. Both start over when
   * the page is shown again, or the network comes back, before the connection
   * does.
   */
  "remote.reconnecting": (payload: ReconnectingPayload) => void;
  "remote.reconnect": (payload: { id: string }) => void;
  /** The other side stopped answering. The connection is still open and may recover. */
  "remote.interrupted": (payload: { id: string }) => void;
  /** The same connection answers again. */
  "remote.resumed": (payload: { id: string }) => void;
  data: (payload: { from: "master" }, data: unknown) => void;
}

export interface WrcRemote {
  send(payload: unknown): void;
  on: EventEmitter<WrcRemoteEvents>["on"];
  off: EventEmitter<WrcRemoteEvents>["off"];
}

export interface PrepareRemoteUtils<TReconnecting = string, TStalled = string> {
  humanizeError: HumanizeErrorType;
  getPeerId: GetPeerIdType;
  setPeerIdToSessionStorage: SetPeerIdToSessionStorageType;
  /**
   * Optional, because `prepare` is public and a caller may hand in a
   * hand-rolled bundle rather than the one `prepareUtils` builds. When it is
   * absent the default factory fills it in, so what `prepare` returns always
   * has one - a consumer of the remote side should never have to check.
   */
  reconnectNotice?: (payload: ReconnectingPayload) => TReconnecting | TStalled;
}

function makePeerConnection(
  peer: Peer,
  masterPeerId: string,
  ee: DataQueueEmitter<WrcRemoteEvents>,
  onConnectionOpened?: () => void,
): DataConnection {
  const { connMetadata } = makeConnectionFilterUtilities();
  // to ensure connections with iOs, must use json serialization
  const conn = peer.connect(masterPeerId, {
    serialization: "json",
    metadata: connMetadata, // will let us identify which connections are managed by the package / by the user
  });
  conn.on("open", () => {
    if (typeof onConnectionOpened === "function") {
      onConnectionOpened();
    }
  });
  conn.on("data", (data) => {
    ee.relayData({ from: "master" }, data);
  });
  return conn;
}

/**
 * How long a connection has to come back by itself once the page is shown
 * again. An iPhone's took up to 0.4 s, even one already reported as `failed`.
 */
const SHOWN_AGAIN_GRACE_MS = 2000;

/**
 * Closes an open `conn` once it is dead, which the caller handles like any
 * other close, and returns a function that stops watching it.
 *
 * It is dead when `connectionState` becomes `failed` while the page is visible,
 * or when it is not connected `SHOWN_AGAIN_GRACE_MS` after the page is shown
 * again. peerjs only closes on ICE `failed`, which Chrome may never reach.
 */
function closeWhenDead(conn: DataConnection): () => void {
  // Kept, because peerjs clears `conn.peerConnection` when it closes.
  const { peerConnection } = conn;
  let graceTimer: ReturnType<typeof setTimeout> | null = null;

  const clearGraceTimer = () => {
    if (graceTimer !== null) {
      clearTimeout(graceTimer);
      graceTimer = null;
    }
  };
  const onConnectionStateChange = () => {
    if (peerConnection.connectionState === "connected") {
      clearGraceTimer();
    } else if (
      peerConnection.connectionState === "failed" &&
      document.visibilityState === "visible" &&
      graceTimer === null
    ) {
      conn.close();
    }
  };
  const onVisibilityChange = () => {
    clearGraceTimer();
    if (document.visibilityState !== "visible") {
      return;
    }
    graceTimer = setTimeout(() => {
      graceTimer = null;
      if (peerConnection.connectionState !== "connected") {
        conn.close();
      }
    }, SHOWN_AGAIN_GRACE_MS);
  };

  peerConnection.addEventListener(
    "connectionstatechange",
    onConnectionStateChange,
  );
  document.addEventListener("visibilitychange", onVisibilityChange);
  return () => {
    clearGraceTimer();
    peerConnection.removeEventListener(
      "connectionstatechange",
      onConnectionStateChange,
    );
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}

export default function prepare<TReconnecting = string, TStalled = string>({
  humanizeError,
  getPeerId,
  setPeerIdToSessionStorage,
  // Both parameters are inferred from the `reconnectNotice` that was passed,
  // so this fallback is only reached while they are still their `string`
  // default - the same reasoning the built-in messages carry in `common.ts`.
  reconnectNotice = makeReconnectNotice() as (
    payload: ReconnectingPayload,
  ) => TReconnecting | TStalled,
}: PrepareRemoteUtils<TReconnecting, TStalled>) {
  /**
   * Whether the reconnection loop below is in flight. It lives here, in
   * `prepare`'s closure rather than inside `bindConnection`, so
   * `isIgnorableError` exists before any peer does: a consumer registers
   * `peer.on("error", ...)` before awaiting `bindConnection`, and a
   * first-connection failure arrives in exactly that window. `false` there is
   * also the right answer, retries of a stalled first connection included.
   */
  let reconnecting = false;
  /** The open connection to the master, or `null`. Here for the same reason. */
  let openConn: DataConnection | null = null;
  return {
    humanizeError,
    getPeerId,
    /**
     * Passed straight through, the way `humanizeError` is. The remote side is
     * the one that reconnects to its master, not the other way round, so this
     * is where the notice belongs - `master.default` has no use for it.
     */
    reconnectNotice,
    /**
     * Whether an error the consumer just received from their `Peer` is safe not
     * to show anyone: either this library provoked it by retrying, or only the
     * signaling server is lost while the connection to the master is open.
     *
     * Every retry that loses its race to the master re-registering makes peerjs
     * emit `peer-unavailable`. `humanizeError` turns those into advice to
     * reload: wrong mid-recovery, right on a first connection, where it ends
     * the retries. Only this library knows which of the two is happening.
     *
     * Rejoining the signaling server can also be refused with `unavailable-id`
     * while it still holds the id from before the outage; peerjs only
     * disconnects, and the next attempt tries again.
     *
     * `network` and `socket-closed` say the signaling server is lost. It only
     * serves to connect, so they change nothing while the connection to the
     * master is open, an interruption included; if it closes later, the
     * reconnection rejoins the server first. Without an open connection, they
     * mean the master cannot be reached.
     *
     * Nothing is intercepted; the consumer still gets every event and still
     * writes the `return`. It is `true` for those four types alone, and it
     * cannot tell which peer an error is about, since peerjs carries that id
     * only in the message text - so a page whose `Peer` also connects to ids
     * this library does not manage should not call it. Both flags are shared by
     * every `bindConnection` of one `prepare`, so call `prepare` once per peer.
     */
    isIgnorableError(error: HumanizableError): boolean {
      switch (error.type) {
        case "peer-unavailable":
        case "unavailable-id":
          return reconnecting;
        case "network":
        case "socket-closed":
          return openConn !== null;
        default:
          return false;
      }
    },
    bindConnection(peer: Peer, masterPeerId: string): Promise<WrcRemote> {
      return new Promise((res) => {
        let conn: DataConnection | null = null;
        const ee = new DataQueueEmitter<WrcRemoteEvents>();
        const wrcRemote: WrcRemote = {
          send(payload) {
            if (!conn) {
              // Before TypeScript this branch called `console.warning`, which
              // does not exist, so it threw an unhelpful TypeError. Sending
              // with no connection is a caller mistake, so it still throws -
              // with a message, and without writing to the console of an app
              // that did not ask for logs.
              throw new Error(
                "webrtc-remote-control: `send` was called before a connection was established",
              );
            }
            conn.send(payload);
          },
          on: ee.on.bind(ee),
          off: ee.off.bind(ee),
        };
        let retryTimer: ReturnType<typeof setTimeout> | null = null;
        let attempt = 0;
        // Bumped whenever an attempt is superseded. An abandoned attempt still
        // holds listeners on a connection peerjs may yet fire "open" or
        // "close" on, and neither must be mistaken for the current one.
        let generation = 0;

        const clearRetryTimer = () => {
          if (retryTimer !== null) {
            clearTimeout(retryTimer);
            retryTimer = null;
          }
        };

        // peerjs clears `peer.id` while the peer is off the signaling server,
        // so the events carry the id it first opened with.
        let remoteId = "";

        // `retry` gives the attempt a deadline, and is what runs when it
        // passes without the connection opening.
        const createPeerConnectionWithReconnectOnClose = (
          onConnectionOpened?: () => void,
          retry?: () => void,
        ) => {
          const myGeneration = (generation += 1);
          const isCurrent = () => myGeneration === generation;
          conn = null;
          let attemptConn: DataConnection | null = null;
          const connectToMaster = () => {
            let opened = false;
            let stopWatching: (() => void) | null = null;
            const newConn = makePeerConnection(peer, masterPeerId, ee, () => {
              if (!isCurrent()) {
                return;
              }
              opened = true;
              openConn = newConn;
              stopWatching = closeWhenDead(newConn);
              // Connected: the outage is over, so the loop stops and the next
              // one starts from the first delay again.
              clearRetryTimer();
              attempt = 0;
              reconnecting = false;
              if (typeof onConnectionOpened === "function") {
                onConnectionOpened();
              }
            });
            attemptConn = newConn;
            conn = newConn;
            relayInterruptions(
              newConn,
              () => opened && isCurrent(),
              (event) => ee.emit(event, { id: remoteId }),
            );
            newConn.on("close", () => {
              opened = false;
              if (openConn === newConn) {
                openConn = null;
              }
              stopWatching?.();
              if (!isCurrent()) {
                return;
              }
              clearRetryTimer();
              attempt = 0;
              // peerjs's `destroy()` closes each connection before it sets
              // `destroyed`, so this waits a microtask to tell. Reconnecting
              // from inside it would open a signaling socket that holds the id
              // until the page unloads.
              queueMicrotask(() => {
                if (peer.destroyed) {
                  conn = null;
                  return;
                }
                ee.emit("remote.disconnect", { id: remoteId });
                reconnect();
              });
            });
          };
          if (peer.open) {
            connectToMaster();
          } else {
            // Off the signaling server, which is where a lost socket or a
            // bfcache freeze leaves the peer, peerjs refuses to connect. While
            // it rejoins, it no longer says `disconnected` but silently drops
            // the offer. The attempt's deadline below covers this wait too.
            peer.once("open", () => {
              if (isCurrent()) {
                connectToMaster();
              }
            });
            // Not `disconnected`: an earlier attempt is already rejoining.
            if (peer.disconnected) {
              peer.reconnect();
            }
          }
          if (retry) {
            retryTimer = setTimeout(() => {
              retryTimer = null;
              // This attempt never opened. Retiring its generation first means
              // the "close" that `close()` triggers is read as the abandonment
              // it is, rather than as a fresh disconnection.
              generation += 1;
              attempt += 1;
              attemptConn?.close();
              retry();
            }, reconnectDelay(attempt));
          }
        };

        const reconnect = () => {
          // A destroyed peer cannot come back, and `peer.reconnect()` throws.
          if (peer.destroyed) {
            reconnecting = false;
            return;
          }
          // Set before the event is emitted rather than after, so a handler
          // that reacts synchronously already sees the loop as running.
          reconnecting = true;
          ee.emit("remote.reconnecting", {
            id: remoteId,
            attempt: attempt + 1,
            nextDelayMs: reconnectDelay(attempt),
          });
          createPeerConnectionWithReconnectOnClose(() => {
            ee.emit("remote.reconnect", { id: remoteId });
          }, reconnect);
        };
        // Closes the connection, or the attempt in progress, without it being
        // read as an outage: the generation is retired before `close()`
        // triggers a "close".
        const abandonConnection = () => {
          generation += 1;
          clearRetryTimer();
          conn?.close();
        };
        // Replaces the attempt in progress with a new one, from the first
        // delay. The timer only runs during an attempt, which leaves out an open
        // connection and a page that `pagehide` disconnected. An attempt on its
        // first delay is left alone, so two events arriving together start one.
        const startOver = () => {
          if (retryTimer === null || attempt === 0) {
            return;
          }
          abandonConnection();
          attempt = 0;
          reconnect();
        };
        // Closes the connection when the page goes away, and reconnects if the
        // back/forward cache restores it.
        //
        // `pagehide` rather than `beforeunload`: iOS Safari puts the page in
        // the bfcache without firing `beforeunload`, and a frozen page keeps
        // its connection open, so the master would list it indefinitely.
        //
        // A reconnection starts over at once when the page is shown again or the
        // network comes back: the delay may have grown to 8 s by then. Both are
        // needed, since iOS opens Control Center without hiding the page.
        const listenToPageLifecycle = () => {
          window.addEventListener("pagehide", abandonConnection);
          window.addEventListener("pageshow", (event) => {
            if (!event.persisted) {
              return;
            }
            attempt = 0;
            ee.emit("remote.disconnect", { id: remoteId });
            reconnect();
          });
          document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") {
              startOver();
            }
          });
          window.addEventListener("online", startOver);
        };
        // `once`, because `peer.reconnect()` makes peerjs emit "open" again,
        // and that one is handled by the attempt that requested it.
        // A first connection that stalls with the master up - ICE never
        // completing - is retried like a reconnection, but quietly: nobody can
        // subscribe to `wrcRemote` before it resolves, and `isIgnorableError`
        // stays false. A `peer-unavailable` before the first open means the
        // master id is wrong or gone, which no retry fixes, so it ends them.
        const stopOnUnavailableMaster = (error: HumanizableError) => {
          if (error.type === "peer-unavailable") {
            clearRetryTimer();
          }
        };
        const connectFirst = () => {
          // As in `reconnect`. Destroying a peer emits no "close" on a
          // connection that never opened, so its retry still comes here.
          if (peer.destroyed) {
            return;
          }
          createPeerConnectionWithReconnectOnClose(() => {
            peer.off("error", stopOnUnavailableMaster);
            listenToPageLifecycle();
            res(wrcRemote);
          }, connectFirst);
        };
        peer.once("open", (peerId) => {
          remoteId = peerId;
          setPeerIdToSessionStorage(peerId);
          peer.on("error", stopOnUnavailableMaster);
          connectFirst();
          conn?.on("error", () => {
            // todo emit some error ? same on master ?
          });
        });
      });
    },
  };
}
