import EventEmitter from "eventemitter3";
import type { DataConnection, Peer, PeerConnectOption } from "peerjs";
import type { Mock } from "vite-plus/test";
import { vi } from "vite-plus/test";

type ConsoleMethodName = "error" | "warn" | "log" | "info";

/* eslint-disable no-console */
export function disableConsole(
  mockFunction: (...args: unknown[]) => void = () => {},
  methodNames: ConsoleMethodName[] = ["error", "warn", "log", "info"],
) {
  const originalConsoleMethods = methodNames.map((methodName) => ({
    methodName,
    method: console[methodName],
  }));
  methodNames.forEach((methodName) => {
    console[methodName] = mockFunction;
  });
  return function restoreConsole() {
    originalConsoleMethods.forEach(({ methodName, method }) => {
      console[methodName] = method;
    });
  };
}
/* eslint-enable no-console */

/**
 * A fake connection is a `DataConnection` as far as the library is concerned,
 * plus the `emit*` handles a test drives it with.
 */
export type FakeConnection = DataConnection & {
  send: Mock;
  close: Mock;
  emitOpen: () => boolean;
  emitData: (data: unknown) => boolean;
  emitClose: () => boolean;
  emitError: (error: unknown) => boolean;
  emitIceState: (state: RTCIceConnectionState) => boolean;
  /** Changes `connectionState` alone, the way Chrome does on a dead connection. */
  emitConnectionState: (state: RTCPeerConnectionState) => boolean;
};

/** What the fake `peer.connect` is: peerjs's signature, narrowed to a fake connection. */
export type FakeConnectFn = (
  masterPeerId: string,
  options?: PeerConnectOption,
) => FakeConnection;

export type FakePeer = Peer & {
  connect: Mock<FakeConnectFn>;
  connections: FakeConnection[];
  /**
   * Typed as always returning a connection rather than `FakeConnection |
   * undefined`. Every caller here has just caused one to be created, and an
   * honest union would put a non-null assertion on roughly thirty call sites
   * to buy nothing - if the list is empty the test fails on the spot anyway.
   */
  lastConnection: () => FakeConnection;
  reconnect: Mock<() => void>;
  emitOpen: (peerId?: string) => boolean;
  /** Takes the peer off the signaling server, the way a lost socket does. */
  emitDisconnected: () => boolean;
  emitConnection: (conn: FakeConnection) => boolean;
  emitError: (error: unknown) => boolean;
  /**
   * The signaling server refusing the id, handled the way peerjs does: the
   * error, then the peer destroyed if it never opened, or only disconnected.
   */
  emitIdTaken: () => void;
};

/**
 * Minimal stand-in for a peerjs `DataConnection`.
 *
 * The `emit*` methods are the test-facing side: they let a test play the role of
 * the remote end of the data channel. Everything else mirrors the peerjs surface
 * the library actually touches.
 */
export function makeFakeConnection(
  options: { peer?: string; metadata?: unknown } = {},
): FakeConnection {
  const { peer = "remote-peer-id" } = options;
  // `metadata` is deliberately not a destructuring default: a connection the user
  // opened themselves has `metadata === undefined`, and a test must be able to say so.
  const metadata = Object.prototype.hasOwnProperty.call(options, "metadata")
    ? options.metadata
    : "from-webrtc-remote-control";
  const ee = new EventEmitter();
  let open = false;
  const peerConnection = Object.assign(new EventTarget(), {
    connectionState: "connected" as RTCPeerConnectionState,
  });
  const conn = {
    peer,
    metadata,
    peerConnection,
    on: ee.on.bind(ee),
    off: ee.off.bind(ee),
    send: vi.fn<DataConnection["send"]>(),
    // Like peerjs, `close()` clears `peerConnection`, then emits "close"
    // synchronously, and only on an open connection.
    close: vi.fn<DataConnection["close"]>(() => {
      Object.assign(conn, { peerConnection: null });
      if (!open) {
        return;
      }
      open = false;
      ee.emit("close");
    }),
    emitOpen: () => {
      open = true;
      return ee.emit("open");
    },
    emitData: (data: unknown) => ee.emit("data", data),
    emitClose: () => {
      open = false;
      return ee.emit("close");
    },
    emitError: (error: unknown) => ee.emit("error", error),
    // In peerjs's order: the connection is closed before the state is relayed.
    emitIceState: (state: RTCIceConnectionState) => {
      if (state === "failed" || state === "closed") {
        conn.close();
      }
      return ee.emit("iceStateChanged", state);
    },
    emitConnectionState: (state: RTCPeerConnectionState) => {
      peerConnection.connectionState = state;
      return peerConnection.dispatchEvent(new Event("connectionstatechange"));
    },
  } as unknown as FakeConnection;
  return conn;
}

/**
 * Minimal stand-in for a peerjs `Peer`.
 *
 * `connect` records its arguments and hands back a fake connection, so remote-side
 * tests can assert on what the library asked peerjs for. Pass `connect` to override
 * that (for instance to throw, the way peerjs does once the peer is disconnected).
 */
export function makeFakePeer({
  id = "local-peer-id",
  connect,
}: {
  id?: string;
  connect?: (
    masterPeerId: string,
    options?: PeerConnectOption,
  ) => FakeConnection;
} = {}): FakePeer {
  const ee = new EventEmitter();
  const connections: FakeConnection[] = [];
  let everOpened = false;
  const peer = {
    id,
    open: false,
    disconnected: false,
    destroyed: false,
    on: ee.on.bind(ee),
    once: ee.once.bind(ee),
    off: ee.off.bind(ee),
    // Like peerjs, the connections stay open.
    disconnect: vi.fn<() => void>(() => {
      if (!peer.disconnected) {
        peer.emitDisconnected();
      }
    }),
    // In peerjs's order: off the signaling server, then each connection
    // closed, emitting "close", and only then marked destroyed.
    destroy: vi.fn<() => void>(() => {
      if (peer.destroyed) {
        return;
      }
      if (!peer.disconnected) {
        peer.emitDisconnected();
      }
      connections.forEach((conn) => conn.close());
      peer.destroyed = true;
      ee.emit("close");
    }),
    // Like peerjs, no longer `disconnected` at once but not `open` until the
    // signaling server answers; a test does that part with `emitOpen`.
    reconnect: vi.fn<() => void>(() => {
      if (peer.destroyed) {
        throw new Error("This peer cannot reconnect to the server.");
      }
      peer.disconnected = false;
    }),
    connect:
      connect ||
      vi.fn<
        (masterPeerId: string, options?: PeerConnectOption) => FakeConnection
      >((masterPeerId, options) => {
        if (peer.disconnected) {
          // What peerjs does, though its declarations do not say so.
          ee.emit("error", { type: "disconnected" });
          return undefined as unknown as FakeConnection;
        }
        const conn = makeFakeConnection({
          peer: id,
          metadata: options?.metadata,
        });
        connections.push(conn);
        return conn;
      }),
    // test-facing
    connections,
    lastConnection: () => connections[connections.length - 1],
    // Like peerjs, a peer that left before its id arrived still opens, and
    // stays `disconnected`; a destroyed one no longer listens to the server.
    emitOpen: (peerId = id) => {
      if (peer.destroyed) {
        return false;
      }
      peer.open = true;
      everOpened = true;
      return ee.emit("open", peerId);
    },
    emitDisconnected: () => {
      peer.disconnected = true;
      peer.open = false;
      return ee.emit("disconnected", id);
    },
    emitConnection: (conn: FakeConnection) => {
      connections.push(conn);
      return ee.emit("connection", conn);
    },
    emitError: (error: unknown) => ee.emit("error", error),
    emitIdTaken: () => {
      ee.emit("error", {
        type: "unavailable-id",
        message: `ID "${id}" is taken`,
      });
      if (everOpened) {
        peer.emitDisconnected();
      } else {
        peer.destroy();
      }
    },
  };
  return peer as unknown as FakePeer;
}
