import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { MAX_PENDING_DATA } from "./common.js";
import prepare, { prepareUtils } from "./remote.js";
import type { PrepareRemoteUtils } from "./remote.js";
import { disableConsole, makeFakePeer } from "../test.helpers.js";
import type { FakeConnection, FakePeer } from "../test.helpers.js";

/**
 * Behavioral baseline for the remote side of the connection.
 *
 * The remote is the side that owns reconnection, so most of what is pinned down here
 * is the close/reconnect cycle and the exact options handed to `peer.connect`.
 */
describe("remote", () => {
  let restoreConsole: () => void;
  // Core's page lifecycle listeners stay on `window` for the life of the page,
  // so every test's peer is destroyed afterwards to keep it out of later tests.
  const peers: FakePeer[] = [];
  const trackPeer = (peer: FakePeer) => {
    peers.push(peer);
    return peer;
  };

  beforeEach(() => {
    restoreConsole = disableConsole();
  });
  afterEach(() => {
    restoreConsole();
    peers.splice(0).forEach((peer) => peer.destroy());
    sessionStorage.clear();
    // Only the reconnection tests install fake timers, but leaving them on
    // would silently freeze every test that runs after one of them.
    vi.useRealTimers();
  });

  interface MakeWrcRemoteOptions {
    utilsOverrides?: Partial<PrepareRemoteUtils>;
    peerOverrides?: { id?: string };
  }

  function makeWrcRemote({
    utilsOverrides = {},
    peerOverrides = {},
  }: MakeWrcRemoteOptions = {}) {
    const utils = { ...prepareUtils(), ...utilsOverrides };
    const peer = trackPeer(
      makeFakePeer({ id: "remote-peer-id", ...peerOverrides }),
    );
    // The prepared bundle comes back as well as the api, because
    // `isIgnorableError` lives on it rather than on the resolved connection.
    const prepared = prepare(utils);
    const promise = prepared.bindConnection(peer, "master-peer-id");
    return { peer, promise, prepared };
  }

  /** Changes the page's visibility, the way switching apps does. */
  function setVisibility(state: DocumentVisibilityState) {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
    document.dispatchEvent(new Event("visibilitychange"));
  }

  /** Drives the handshake up to a resolved api: peer opens, then the connection opens. */
  async function connect(options?: MakeWrcRemoteOptions) {
    const { peer, promise, prepared } = makeWrcRemote(options);
    peer.emitOpen();
    peer.lastConnection().emitOpen();
    const wrc = await promise;
    return { peer, wrc, prepared };
  }

  it("should re-export prepareUtils", () => {
    expect(typeof prepareUtils).toBe("function");
  });

  describe("reconnectNotice", () => {
    it("should hand back the one it was given", () => {
      const { reconnectNotice } = prepare(
        prepareUtils({ reconnectNotice: { reconnecting: "hold on" } }),
      );

      expect(
        reconnectNotice({
          id: "master-peer-id",
          attempt: 1,
          nextDelayMs: 1000,
        }),
      ).toBe("hold on");
    });

    it("should build a default one when the bundle it was handed has none", () => {
      // `prepare` is public, so a caller may hand in a bundle of their own
      // rather than the one `prepareUtils` builds. The remote side is the one
      // that reconnects, so it always has a notice to offer.
      const { reconnectNotice } = prepare({
        humanizeError: () => "",
        getPeerId: () => undefined,
        setPeerIdToSessionStorage: () => undefined,
      });

      expect(
        reconnectNotice({
          id: "master-peer-id",
          attempt: 1,
          nextDelayMs: 1000,
        }),
      ).toBe("Lost connection to the peer, reconnecting...");
    });
  });

  describe("bindConnection", () => {
    it("should connect to the master with json serialization and the package metadata", async () => {
      const { peer } = await connect();

      expect(peer.connect).toHaveBeenCalledTimes(1);
      expect(peer.connect).toHaveBeenCalledWith("master-peer-id", {
        serialization: "json",
        metadata: "from-webrtc-remote-control",
      });
    });

    it("should not resolve until the connection opens", async () => {
      const { peer, promise } = makeWrcRemote();
      let resolved = false;
      promise.then(() => {
        resolved = true;
      });

      peer.emitOpen();
      await Promise.resolve();
      expect(resolved).toBe(false);

      peer.lastConnection().emitOpen();
      await promise;
      expect(resolved).toBe(true);
    });

    it("should write the peer id to sessionStorage when the peer opens", async () => {
      const setPeerIdToSessionStorage = vi.fn<(peerId: string) => void>();
      const { peer } = makeWrcRemote({
        utilsOverrides: { setPeerIdToSessionStorage },
      });

      peer.emitOpen("remote-peer-id");

      expect(setPeerIdToSessionStorage).toHaveBeenCalledWith("remote-peer-id");
      expect(peer.connect).toHaveBeenCalledTimes(1);
    });

    it("should resolve to an api exposing send, on and off", async () => {
      const { wrc } = await connect();

      expect(Object.keys(wrc).sort()).toEqual(["off", "on", "send"]);
    });
  });

  describe("data", () => {
    it("should emit `data` tagged as coming from the master", async () => {
      const { peer, wrc } = await connect();
      const onData =
        vi.fn<(payload: { from: "master" }, data: unknown) => void>();
      wrc.on("data", onData);

      peer.lastConnection().emitData({ type: "PING" });

      expect(onData).toHaveBeenCalledWith({ from: "master" }, { type: "PING" });
    });

    it("should stop notifying a listener removed with `off`", async () => {
      const { peer, wrc } = await connect();
      const onData =
        vi.fn<(payload: { from: "master" }, data: unknown) => void>();
      wrc.on("data", onData);
      wrc.off("data", onData);

      peer.lastConnection().emitData({ type: "PING" });

      expect(onData).not.toHaveBeenCalled();
    });

    describe("received before the first listener", () => {
      type OnData = (payload: { from: "master" }, data: unknown) => void;

      it("should deliver them in order, in a microtask after `on`", async () => {
        const { peer, wrc } = await connect();
        peer.lastConnection().emitData(1);
        peer.lastConnection().emitData(2);
        const onData = vi.fn<OnData>();

        wrc.on("data", onData);
        expect(onData).not.toHaveBeenCalled();
        await Promise.resolve();

        expect(onData.mock.calls).toEqual([
          [{ from: "master" }, 1],
          [{ from: "master" }, 2],
        ]);
      });

      it("should deliver them to every listener added in the same synchronous run, and only those", async () => {
        const { peer, wrc } = await connect();
        peer.lastConnection().emitData(1);
        const first = vi.fn<OnData>();
        const second = vi.fn<OnData>();
        const late = vi.fn<OnData>();

        wrc.on("data", first);
        wrc.on("data", second);
        await Promise.resolve();
        wrc.on("data", late);
        await Promise.resolve();

        expect(first).toHaveBeenCalledWith({ from: "master" }, 1);
        expect(second).toHaveBeenCalledWith({ from: "master" }, 1);
        expect(late).not.toHaveBeenCalled();
      });

      it("should keep a message arriving before the queue is emptied behind the queued ones", async () => {
        const { peer, wrc } = await connect();
        peer.lastConnection().emitData(1);
        const onData = vi.fn<OnData>();

        wrc.on("data", onData);
        peer.lastConnection().emitData(2);
        await Promise.resolve();
        peer.lastConnection().emitData(3);

        expect(onData.mock.calls.map(([, data]) => data)).toEqual([1, 2, 3]);
      });

      it("should keep only the last MAX_PENDING_DATA, dropping the oldest", async () => {
        const { peer, wrc } = await connect();
        const overflow = 5;
        for (let i = 0; i < MAX_PENDING_DATA + overflow; i += 1) {
          peer.lastConnection().emitData(i);
        }
        const onData = vi.fn<OnData>();

        wrc.on("data", onData);
        await Promise.resolve();

        const received = onData.mock.calls.map(([, data]) => data);
        expect(received).toHaveLength(MAX_PENDING_DATA);
        expect(received[0]).toBe(overflow);
        expect(received.at(-1)).toBe(MAX_PENDING_DATA + overflow - 1);
      });

      it("should count a `data` listener added through the emitter `on` returns", async () => {
        const { peer, wrc } = await connect();
        peer.lastConnection().emitData(1);
        const onData = vi.fn<OnData>();

        wrc.on("remote.disconnect", () => {}).on("data", onData);
        await Promise.resolve();
        peer.lastConnection().emitData(2);

        expect(onData.mock.calls.map(([, data]) => data)).toEqual([1, 2]);
      });

      it("should keep queuing while only other events are listened to", async () => {
        const { peer, wrc } = await connect();
        wrc.on("remote.disconnect", () => {});
        peer.lastConnection().emitData(1);
        const onData = vi.fn<OnData>();

        wrc.on("data", onData);
        await Promise.resolve();

        expect(onData).toHaveBeenCalledWith({ from: "master" }, 1);
      });

      it("should deliver the rest of the queue when a listener throws, and rethrow apart", async () => {
        const deferred: (() => void)[] = [];
        const setTimeoutSpy = vi
          .spyOn(globalThis, "setTimeout")
          .mockImplementation(((fn: () => void) => {
            deferred.push(fn);
            return 0;
          }) as typeof setTimeout);
        try {
          const { peer, wrc } = await connect();
          peer.lastConnection().emitData(1);
          peer.lastConnection().emitData(2);
          const received: unknown[] = [];

          wrc.on("data", (_, data) => {
            received.push(data);
            if (data === 1) {
              throw new Error("listener failed");
            }
          });
          await Promise.resolve();

          expect(received).toEqual([1, 2]);
          const rethrow = deferred.at(-1);
          expect(rethrow).toThrow("listener failed");
        } finally {
          setTimeoutSpy.mockRestore();
        }
      });

      it("should not queue anything once a listener has been added, even if it is removed", async () => {
        const { peer, wrc } = await connect();
        const first = vi.fn<OnData>();
        wrc.on("data", first);
        wrc.off("data", first);
        peer.lastConnection().emitData(1);
        const second = vi.fn<OnData>();

        wrc.on("data", second);
        await Promise.resolve();

        expect(second).not.toHaveBeenCalled();
      });

      it("should queue what a reconnected connection receives before the first listener", async () => {
        const { peer, wrc } = await connect();
        peer.lastConnection().emitClose();
        await Promise.resolve();
        peer.lastConnection().emitOpen();
        peer.lastConnection().emitData(1);
        const onData = vi.fn<OnData>();

        wrc.on("data", onData);
        await Promise.resolve();

        expect(onData).toHaveBeenCalledWith({ from: "master" }, 1);
      });
    });
  });

  describe("send", () => {
    it("should forward the payload to the current connection", async () => {
      const { peer, wrc } = await connect();

      wrc.send({ type: "MOVE" });

      expect(peer.lastConnection().send).toHaveBeenCalledWith({ type: "MOVE" });
    });

    it("should send through the new connection after a reconnect", async () => {
      const { peer, wrc } = await connect();
      const first = peer.lastConnection();
      first.emitClose();
      await Promise.resolve();
      const second = peer.lastConnection();
      second.emitOpen();

      wrc.send({ type: "MOVE" });

      expect(second).not.toBe(first);
      expect(first.send).not.toHaveBeenCalled();
      expect(second.send).toHaveBeenCalledWith({ type: "MOVE" });
    });

    it("should take the no-connection branch while rejoining the signaling server", async () => {
      const { peer, wrc } = await connect();
      peer.emitDisconnected();
      peer.lastConnection().emitClose();
      await Promise.resolve();

      // Sending with no connection is a caller mistake and throws. Before the
      // TypeScript port it threw by accident, from a call to the non-existent
      // `console.warning`; now it throws deliberately, with a message.
      expect(() => wrc.send({ type: "MOVE" })).toThrow(
        "webrtc-remote-control: `send` was called before a connection was established",
      );
    });
  });

  describe("reconnection", () => {
    it("should emit `remote.disconnect` then `remote.reconnect` across a close", async () => {
      const { peer, wrc } = await connect();
      const events: [string, { id: string }][] = [];
      wrc.on("remote.disconnect", (payload) =>
        events.push(["remote.disconnect", payload]),
      );
      wrc.on("remote.reconnect", (payload) =>
        events.push(["remote.reconnect", payload]),
      );

      peer.lastConnection().emitClose();
      await Promise.resolve();
      expect(events).toEqual([["remote.disconnect", { id: "remote-peer-id" }]]);
      expect(peer.connect).toHaveBeenCalledTimes(2);

      peer.lastConnection().emitOpen();
      expect(events).toEqual([
        ["remote.disconnect", { id: "remote-peer-id" }],
        ["remote.reconnect", { id: "remote-peer-id" }],
      ]);
    });

    it("should keep retrying while the master stays unreachable, waiting longer each time", async () => {
      // The production failure this pins: reload the master and its peer id is
      // unregistered for a moment. The remote's reconnection attempt lands in
      // that window, and peerjs answers `peer-unavailable` on the *peer* - the
      // connection it handed back never opens and never closes, so a retry
      // loop driven by "close" alone stops here and the remote stays dead until
      // the user reloads it. Attempts are therefore abandoned on a deadline.
      vi.useFakeTimers();
      const { peer, wrc } = await connect();
      const onReconnect = vi.fn<(payload: { id: string }) => void>();
      wrc.on("remote.reconnect", onReconnect);

      peer.lastConnection().emitClose();
      await Promise.resolve();

      // The first retry is immediate, which is what it has always been.
      expect(peer.connect).toHaveBeenCalledTimes(2);

      // None of these attempts open. Each is dropped once its deadline passes
      // and the next one waits twice as long: 1s, 2s, 4s, then the 8s cap.
      await vi.advanceTimersByTimeAsync(999);
      expect(peer.connect).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(peer.connect).toHaveBeenCalledTimes(3);

      await vi.advanceTimersByTimeAsync(2000);
      expect(peer.connect).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(4000);
      expect(peer.connect).toHaveBeenCalledTimes(5);
      await vi.advanceTimersByTimeAsync(8000);
      expect(peer.connect).toHaveBeenCalledTimes(6);
      await vi.advanceTimersByTimeAsync(8000);
      expect(peer.connect).toHaveBeenCalledTimes(7);

      // The whole outage is one disconnection, not one per attempt.
      expect(onReconnect).not.toHaveBeenCalled();

      // The master comes back and the attempt in flight opens.
      peer.lastConnection().emitOpen();
      expect(onReconnect).toHaveBeenCalledTimes(1);

      // Once connected, the loop is idle: no attempt is abandoned under it.
      await vi.advanceTimersByTimeAsync(60000);
      expect(peer.connect).toHaveBeenCalledTimes(7);
    });

    it("should emit `remote.disconnect` once for an outage, not once per attempt", async () => {
      vi.useFakeTimers();
      const { peer, wrc } = await connect();
      const onDisconnect = vi.fn<(payload: { id: string }) => void>();
      wrc.on("remote.disconnect", onDisconnect);

      peer.lastConnection().emitClose();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(30000);

      expect(peer.connect.mock.calls.length).toBeGreaterThan(2);
      expect(onDisconnect).toHaveBeenCalledTimes(1);
    });

    it("should start the backoff from the beginning at each new outage", async () => {
      vi.useFakeTimers();
      const { peer } = await connect();

      peer.lastConnection().emitClose();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(1000);
      expect(peer.connect).toHaveBeenCalledTimes(3);
      peer.lastConnection().emitOpen();

      // A later outage waits 1s again rather than resuming at the 2s step.
      peer.lastConnection().emitClose();
      await Promise.resolve();
      expect(peer.connect).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(1000);
      expect(peer.connect).toHaveBeenCalledTimes(5);
    });

    it("should send through the connection that finally opened", async () => {
      vi.useFakeTimers();
      const { peer, wrc } = await connect();

      peer.lastConnection().emitClose();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(3000);
      const opened = peer.lastConnection();
      opened.emitOpen();

      wrc.send({ type: "MOVE" });

      expect(opened.send).toHaveBeenCalledWith({ type: "MOVE" });
      peer.connections
        .filter((conn) => conn !== opened)
        .forEach((conn) => expect(conn.send).not.toHaveBeenCalled());
    });

    it("should announce every attempt, with a delay that grows then holds at the cap", async () => {
      vi.useFakeTimers();
      const { peer, wrc } = await connect();
      const attempts: { id: string; attempt: number; nextDelayMs: number }[] =
        [];
      wrc.on("remote.reconnecting", (payload) => attempts.push(payload));

      peer.lastConnection().emitClose();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(30000);

      // The first entry lands with the immediate retry, so an application has
      // something to show straight away rather than after the first second.
      expect(attempts.slice(0, 5)).toEqual([
        { id: "remote-peer-id", attempt: 1, nextDelayMs: 1000 },
        { id: "remote-peer-id", attempt: 2, nextDelayMs: 2000 },
        { id: "remote-peer-id", attempt: 3, nextDelayMs: 4000 },
        { id: "remote-peer-id", attempt: 4, nextDelayMs: 8000 },
        { id: "remote-peer-id", attempt: 5, nextDelayMs: 8000 },
      ]);
    });

    it("should retry a first connection that never opens", async () => {
      vi.useFakeTimers();
      const { peer, promise } = makeWrcRemote();
      peer.emitOpen();
      const stalled = peer.lastConnection();

      await vi.advanceTimersByTimeAsync(1000);

      expect(stalled.close).toHaveBeenCalled();
      expect(peer.connect).toHaveBeenCalledTimes(2);
      peer.lastConnection().emitOpen();
      await expect(promise).resolves.toBeDefined();
    });

    it("should back off between first connection attempts", async () => {
      vi.useFakeTimers();
      const { peer } = makeWrcRemote();
      peer.emitOpen();

      await vi.advanceTimersByTimeAsync(1000);
      await vi.advanceTimersByTimeAsync(1999);
      expect(peer.connect).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(peer.connect).toHaveBeenCalledTimes(3);
    });

    it("should stop retrying the first connection once the master is unavailable", async () => {
      // `peer-unavailable` before the first open means the master id is wrong
      // or gone, which no retry fixes.
      vi.useFakeTimers();
      const { peer } = makeWrcRemote();
      peer.emitOpen();

      peer.emitError({ type: "peer-unavailable" });
      await vi.advanceTimersByTimeAsync(10_000);

      expect(peer.connect).toHaveBeenCalledTimes(1);
    });

    it("should stop retrying the first connection once the peer is destroyed", async () => {
      vi.useFakeTimers();
      const { peer } = makeWrcRemote();
      peer.emitOpen();

      peer.destroy();
      await vi.advanceTimersByTimeAsync(10_000);

      expect(peer.reconnect).not.toHaveBeenCalled();
      expect(peer.connect).toHaveBeenCalledTimes(1);
    });

    it("should keep reconnecting through peer-unavailable once connected", async () => {
      vi.useFakeTimers();
      const { peer } = await connect();

      peer.lastConnection().emitClose();
      await Promise.resolve();
      peer.emitError({ type: "peer-unavailable" });
      await vi.advanceTimersByTimeAsync(1000);

      expect(peer.connect).toHaveBeenCalledTimes(3);
    });

    it("should not announce a reconnection for the first connection", async () => {
      // `bindConnection` resolves on the first open, so its retries happen
      // before anyone can subscribe, and are not a reconnection anyway.
      const { peer, promise } = makeWrcRemote();
      const onReconnecting =
        vi.fn<
          (payload: {
            id: string;
            attempt: number;
            nextDelayMs: number;
          }) => void
        >();
      peer.emitOpen();
      peer.lastConnection().emitOpen();
      const wrc = await promise;
      wrc.on("remote.reconnecting", onReconnecting);

      expect(onReconnecting).not.toHaveBeenCalled();
    });

    it("should count attempts from one again after a successful reconnection", async () => {
      vi.useFakeTimers();
      const { peer, wrc } = await connect();
      const attempts: number[] = [];
      wrc.on("remote.reconnecting", ({ attempt }) => attempts.push(attempt));

      peer.lastConnection().emitClose();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(1000);
      peer.lastConnection().emitOpen();
      peer.lastConnection().emitClose();
      await Promise.resolve();

      expect(attempts).toEqual([1, 2, 1]);
    });

    it("should keep reconnecting on every subsequent close", async () => {
      const { peer, wrc } = await connect();
      const onReconnect = vi.fn<(payload: { id: string }) => void>();
      wrc.on("remote.reconnect", onReconnect);

      peer.lastConnection().emitClose();
      await Promise.resolve();
      peer.lastConnection().emitOpen();
      peer.lastConnection().emitClose();
      await Promise.resolve();
      peer.lastConnection().emitOpen();

      expect(peer.connect).toHaveBeenCalledTimes(3);
      expect(onReconnect).toHaveBeenCalledTimes(2);
    });
  });

  /**
   * The predicate that lets a consumer skip the errors not worth showing,
   * without the library ever touching their `peer.on("error")` subscription.
   */
  describe("isIgnorableError", () => {
    it("should ignore nothing before the retry loop has ever run", () => {
      // A `peer-unavailable` before the first open really does mean the master
      // id is wrong or dead - and the consumer's error handler is registered in
      // exactly this window, before `bindConnection` has resolved.
      const { prepared } = makeWrcRemote();

      expect(prepared.isIgnorableError({ type: "peer-unavailable" })).toBe(
        false,
      );
    });

    it("should ignore nothing while retrying a stalled first connection", async () => {
      vi.useFakeTimers();
      const { peer, prepared } = makeWrcRemote();
      peer.emitOpen();

      await vi.advanceTimersByTimeAsync(1000);

      expect(prepared.isIgnorableError({ type: "peer-unavailable" })).toBe(
        false,
      );
    });

    it("should ignore a peer-unavailable while reconnecting", async () => {
      const { peer, prepared } = await connect();

      peer.lastConnection().emitClose();
      await Promise.resolve();

      expect(prepared.isIgnorableError({ type: "peer-unavailable" })).toBe(
        true,
      );
    });

    it("should ignore an unavailable-id while reconnecting", async () => {
      const { peer, prepared } = await connect();

      peer.lastConnection().emitClose();
      await Promise.resolve();

      expect(prepared.isIgnorableError({ type: "unavailable-id" })).toBe(true);
    });

    it("should already say so from inside a remote.reconnecting handler", async () => {
      // The flag is set before the event is emitted, so a handler reacting
      // synchronously to the notice sees the same answer the error handler
      // that follows it will.
      const { peer, wrc, prepared } = await connect();
      const answers: boolean[] = [];
      wrc.on("remote.reconnecting", () => {
        answers.push(prepared.isIgnorableError({ type: "peer-unavailable" }));
      });

      peer.lastConnection().emitClose();
      await Promise.resolve();

      expect(answers).toEqual([true]);
    });

    it("should stop ignoring once the connection is back", async () => {
      const { peer, prepared } = await connect();

      peer.lastConnection().emitClose();
      await Promise.resolve();
      peer.lastConnection().emitOpen();

      expect(prepared.isIgnorableError({ type: "peer-unavailable" })).toBe(
        false,
      );
    });

    it("should never ignore another error type", async () => {
      const { peer, prepared } = await connect();
      const others = [{ type: "server-error" }, { type: "socket-error" }, {}];

      expect(others.map(prepared.isIgnorableError)).toEqual([
        false,
        false,
        false,
      ]);

      peer.lastConnection().emitClose();
      await Promise.resolve();

      expect(others.map(prepared.isIgnorableError)).toEqual([
        false,
        false,
        false,
      ]);
    });

    describe.each(["network", "socket-closed"])(
      "when `%s` says the signaling server is lost",
      (type) => {
        it("should not ignore it until the first connection opens", async () => {
          const { peer, promise, prepared } = makeWrcRemote();
          expect(prepared.isIgnorableError({ type })).toBe(false);

          peer.emitOpen();
          expect(prepared.isIgnorableError({ type })).toBe(false);

          peer.lastConnection().emitOpen();
          await promise;
          expect(prepared.isIgnorableError({ type })).toBe(true);
        });

        it("should ignore it from inside the peer's error handler, the connection still usable", async () => {
          const { peer, wrc, prepared } = await connect();
          const answers: boolean[] = [];
          peer.on("error", (error) => {
            answers.push(prepared.isIgnorableError(error));
          });

          // In peerjs's order: the error, then off the signaling server.
          peer.emitError({ type });
          peer.emitDisconnected();

          expect(answers).toEqual([true]);
          wrc.send({ type: "MOVE" });
          expect(peer.lastConnection().send).toHaveBeenCalledWith({
            type: "MOVE",
          });
        });

        it("should ignore it while the connection is interrupted", async () => {
          const { peer, prepared } = await connect();

          peer.lastConnection().emitIceState("disconnected");

          expect(prepared.isIgnorableError({ type })).toBe(true);
        });

        it("should not ignore it from the close until the connection is back", async () => {
          const { peer, wrc, prepared } = await connect();
          const answers: Record<string, boolean> = {};
          (
            [
              "remote.disconnect",
              "remote.reconnecting",
              "remote.reconnect",
            ] as const
          ).forEach((name) => {
            wrc.on(name, () => {
              answers[name] = prepared.isIgnorableError({ type });
            });
          });

          peer.lastConnection().emitClose();
          expect(prepared.isIgnorableError({ type })).toBe(false);
          await Promise.resolve();
          peer.lastConnection().emitOpen();

          expect(answers).toEqual({
            "remote.disconnect": false,
            "remote.reconnecting": false,
            "remote.reconnect": true,
          });
        });

        it("should not ignore it once the page is hidden or the peer destroyed", async () => {
          const first = await connect();
          window.dispatchEvent(
            new window.PageTransitionEvent("pagehide", { persisted: true }),
          );
          expect(first.prepared.isIgnorableError({ type })).toBe(false);

          const second = await connect();
          second.peer.destroy();
          expect(second.prepared.isIgnorableError({ type })).toBe(false);
        });

        it("should not ignore it because an abandoned attempt opens late", async () => {
          vi.useFakeTimers();
          const { peer, prepared } = await connect();
          peer.lastConnection().emitClose();
          await Promise.resolve();
          const abandoned = peer.lastConnection();
          vi.advanceTimersByTime(1000);
          expect(peer.lastConnection()).not.toBe(abandoned);

          abandoned.emitOpen();

          expect(prepared.isIgnorableError({ type })).toBe(false);
        });

        it("should still ignore it when an abandoned attempt closes late", async () => {
          vi.useFakeTimers();
          const { peer, prepared } = await connect();
          peer.lastConnection().emitClose();
          await Promise.resolve();
          const abandoned = peer.lastConnection();
          vi.advanceTimersByTime(1000);
          expect(peer.lastConnection()).not.toBe(abandoned);
          peer.lastConnection().emitOpen();

          abandoned.emitClose();

          expect(prepared.isIgnorableError({ type })).toBe(true);
        });
      },
    );
  });

  describe("page lifecycle", () => {
    const pagehide = (persisted: boolean) =>
      window.dispatchEvent(
        new window.PageTransitionEvent("pagehide", { persisted }),
      );
    const pageshow = (persisted: boolean) =>
      window.dispatchEvent(
        new window.PageTransitionEvent("pageshow", { persisted }),
      );

    it("should close the connection when the page is hidden", async () => {
      const { peer } = await connect();
      const conn: FakeConnection = peer.lastConnection();

      pagehide(true);

      expect(conn.close).toHaveBeenCalledTimes(1);
    });

    // The close a page teardown causes is not an outage: reconnecting from it
    // would open a connection the master has to clean up again moments later,
    // on a page that is going away or about to be frozen.
    it("should not reconnect after closing on pagehide", async () => {
      const { peer, wrc } = await connect();
      const onReconnecting = vi.fn<() => void>();
      wrc.on("remote.reconnecting", onReconnecting);

      pagehide(false);

      expect(onReconnecting).not.toHaveBeenCalled();
      expect(peer.connect).toHaveBeenCalledTimes(1);
    });

    it("should cancel a pending retry when the page is hidden", async () => {
      vi.useFakeTimers();
      const { peer } = await connect();
      peer.lastConnection().emitClose();
      await Promise.resolve();
      expect(peer.connect).toHaveBeenCalledTimes(2);

      pagehide(true);
      vi.advanceTimersByTime(60_000);

      expect(peer.connect).toHaveBeenCalledTimes(2);
    });

    it("should reconnect when the back/forward cache restores the page", async () => {
      const { peer, wrc } = await connect();
      const events: string[] = [];
      wrc.on("remote.disconnect", () => events.push("remote.disconnect"));
      wrc.on("remote.reconnecting", ({ attempt }) =>
        events.push(`remote.reconnecting #${attempt}`),
      );
      wrc.on("remote.reconnect", () => events.push("remote.reconnect"));
      pagehide(true);

      pageshow(true);
      expect(peer.connect).toHaveBeenCalledTimes(2);
      peer.lastConnection().emitOpen();

      expect(events).toEqual([
        "remote.disconnect",
        "remote.reconnecting #1",
        "remote.reconnect",
      ]);
      wrc.send({ type: "MOVE" });
      expect(peer.lastConnection().send).toHaveBeenCalledWith({ type: "MOVE" });
    });

    it("should ignore a pageshow that is not a restore", async () => {
      const { peer, wrc } = await connect();
      const onReconnecting = vi.fn<() => void>();
      wrc.on("remote.reconnecting", onReconnecting);

      pageshow(false);

      expect(onReconnecting).not.toHaveBeenCalled();
      expect(peer.connect).toHaveBeenCalledTimes(1);
    });
  });

  describe("disconnected peer", () => {
    // A frozen page or a lost socket leaves the peer off the signaling server,
    // where peerjs refuses to connect.
    it("should rejoin the signaling server before connecting", async () => {
      const { peer, wrc } = await connect();
      const onReconnect = vi.fn<() => void>();
      wrc.on("remote.reconnect", onReconnect);
      peer.emitDisconnected();

      peer.lastConnection().emitClose();
      await Promise.resolve();
      expect(peer.reconnect).toHaveBeenCalledTimes(1);
      expect(peer.connect).toHaveBeenCalledTimes(1);

      peer.emitOpen();
      expect(peer.connect).toHaveBeenCalledTimes(2);
      peer.lastConnection().emitOpen();
      expect(onReconnect).toHaveBeenCalledTimes(1);
    });

    it("should rejoin on a later attempt when the socket drops mid-retry", async () => {
      vi.useFakeTimers();
      const { peer } = await connect();
      peer.lastConnection().emitClose();
      await Promise.resolve();
      expect(peer.connect).toHaveBeenCalledTimes(2);
      peer.emitDisconnected();

      vi.advanceTimersByTime(1000);

      expect(peer.reconnect).toHaveBeenCalledTimes(1);
    });

    // peerjs drops an offer made before its socket is open, without an error.
    it("should not connect until the server is rejoined, even when an attempt times out first", async () => {
      vi.useFakeTimers();
      const { peer, wrc } = await connect();
      const onReconnect = vi.fn<() => void>();
      wrc.on("remote.reconnect", onReconnect);
      peer.emitDisconnected();
      peer.lastConnection().emitClose();
      await Promise.resolve();

      vi.advanceTimersByTime(1000);
      expect(peer.disconnected).toBe(false);
      expect(peer.reconnect).toHaveBeenCalledTimes(1);
      expect(peer.connect).toHaveBeenCalledTimes(1);

      // Only the attempt in progress connects, not the one that timed out.
      peer.emitOpen();
      expect(peer.connect).toHaveBeenCalledTimes(2);
      peer.lastConnection().emitOpen();
      expect(onReconnect).toHaveBeenCalledTimes(1);
    });

    it("should rejoin again when rejoining fails", async () => {
      vi.useFakeTimers();
      const { peer } = await connect();
      peer.emitDisconnected();
      peer.lastConnection().emitClose();
      await Promise.resolve();
      peer.emitDisconnected();

      vi.advanceTimersByTime(1000);
      expect(peer.reconnect).toHaveBeenCalledTimes(2);

      peer.emitOpen();
      expect(peer.connect).toHaveBeenCalledTimes(2);
    });

    it("should keep the id it opened with while peerjs has cleared it", async () => {
      const { peer, wrc } = await connect();
      const onDisconnect = vi.fn<(payload: { id: string }) => void>();
      wrc.on("remote.disconnect", onDisconnect);
      (peer as { id: string | null }).id = null;

      peer.lastConnection().emitClose();
      await Promise.resolve();

      expect(onDisconnect).toHaveBeenCalledWith({ id: "remote-peer-id" });
    });

    it("should not reconnect when the peer is destroyed", async () => {
      const { peer, wrc } = await connect();
      const onDisconnect = vi.fn<() => void>();
      const onReconnecting = vi.fn<() => void>();
      wrc.on("remote.disconnect", onDisconnect);
      wrc.on("remote.reconnecting", onReconnecting);

      peer.destroy();
      await Promise.resolve();

      expect(onDisconnect).not.toHaveBeenCalled();
      expect(onReconnecting).not.toHaveBeenCalled();
      expect(peer.reconnect).not.toHaveBeenCalled();
      expect(peer.connect).toHaveBeenCalledTimes(1);
    });

    it("should throw on `send` once the peer is destroyed", async () => {
      const { peer, wrc } = await connect();

      peer.destroy();
      await Promise.resolve();

      expect(() => wrc.send({ type: "MOVE" })).toThrow(
        "webrtc-remote-control: `send` was called before a connection was established",
      );
    });
  });

  describe("interruption", () => {
    async function connectAndRecord() {
      const { peer, wrc } = await connect();
      const events: [string, { id: string }][] = [];
      (
        [
          "remote.disconnect",
          "remote.reconnecting",
          "remote.reconnect",
          "remote.interrupted",
          "remote.resumed",
        ] as const
      ).forEach((name) => {
        wrc.on(name, (payload: { id: string }) =>
          events.push([name, { id: payload.id }]),
        );
      });
      return { peer, wrc, events, conn: peer.lastConnection() };
    }

    it.each(["connected", "completed"] as const)(
      "should emit `remote.interrupted`, then `remote.resumed` once ICE is back to `%s`",
      async (state) => {
        const { peer, wrc, conn, events } = await connectAndRecord();

        conn.emitIceState("disconnected");
        await Promise.resolve();
        expect(events).toEqual([
          ["remote.interrupted", { id: "remote-peer-id" }],
        ]);
        expect(conn.close).not.toHaveBeenCalled();
        expect(peer.connect).toHaveBeenCalledTimes(1);
        wrc.send({ type: "MOVE" });
        expect(conn.send).toHaveBeenCalledWith({ type: "MOVE" });

        conn.emitIceState(state);
        expect(events).toEqual([
          ["remote.interrupted", { id: "remote-peer-id" }],
          ["remote.resumed", { id: "remote-peer-id" }],
        ]);
      },
    );

    it("should emit each event once per interruption", async () => {
      const { conn, events } = await connectAndRecord();

      conn.emitIceState("disconnected");
      conn.emitIceState("checking");
      conn.emitIceState("disconnected");
      conn.emitIceState("connected");
      conn.emitIceState("completed");
      conn.emitIceState("disconnected");

      expect(events.map(([name]) => name)).toEqual([
        "remote.interrupted",
        "remote.resumed",
        "remote.interrupted",
      ]);
    });

    it("should reconnect without a `remote.resumed` when the interrupted connection closes", async () => {
      const { peer, conn, events } = await connectAndRecord();

      conn.emitIceState("disconnected");
      conn.emitIceState("failed");
      // Before the microtask that starts the reconnection.
      conn.emitIceState("connected");
      await Promise.resolve();
      peer.lastConnection().emitOpen();

      expect(events.map(([name]) => name)).toEqual([
        "remote.interrupted",
        "remote.disconnect",
        "remote.reconnecting",
        "remote.reconnect",
      ]);
    });

    it("should emit nothing for an attempt that has not opened", async () => {
      const { peer, conn, events } = await connectAndRecord();
      conn.emitClose();
      await Promise.resolve();
      const second = peer.lastConnection();
      events.length = 0;

      second.emitIceState("disconnected");
      second.emitIceState("connected");
      expect(events).toEqual([]);

      second.emitOpen();
      second.emitIceState("completed");
      expect(events.map(([name]) => name)).toEqual(["remote.reconnect"]);
    });

    it("should emit nothing for a superseded connection", async () => {
      const { conn, events } = await connectAndRecord();
      conn.emitIceState("disconnected");
      events.length = 0;
      // Retires the attempt; the fake is kept from closing so that only the
      // generation can silence it.
      conn.close.mockImplementation(() => {});
      window.dispatchEvent(
        new window.PageTransitionEvent("pagehide", { persisted: true }),
      );

      conn.emitIceState("connected");
      conn.emitIceState("disconnected");

      expect(events).toEqual([]);
      // Ends what still watches the connection, which `close` no longer does.
      conn.emitClose();
    });
  });

  describe("dead connection", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    async function connectAndRecord() {
      const { peer, wrc, prepared } = await connect();
      const events: string[] = [];
      (
        [
          "remote.disconnect",
          "remote.reconnecting",
          "remote.reconnect",
        ] as const
      ).forEach((name) => {
        wrc.on(name, () => events.push(name));
      });
      return { peer, wrc, prepared, events, conn: peer.lastConnection() };
    }

    it("should replace a connection that fails while the page is visible", async () => {
      const { peer, wrc, prepared, conn, events } = await connectAndRecord();

      conn.emitConnectionState("disconnected");
      await vi.advanceTimersByTimeAsync(0);
      expect(events).toEqual([]);

      conn.emitConnectionState("failed");
      await vi.advanceTimersByTimeAsync(0);
      expect(conn.close).toHaveBeenCalledTimes(1);
      expect(events).toEqual(["remote.disconnect", "remote.reconnecting"]);
      expect(prepared.isIgnorableError({ type: "peer-unavailable" })).toBe(
        true,
      );

      peer.lastConnection().emitOpen();
      expect(events).toEqual([
        "remote.disconnect",
        "remote.reconnecting",
        "remote.reconnect",
      ]);
      expect(prepared.isIgnorableError({ type: "peer-unavailable" })).toBe(
        false,
      );
      wrc.send({ type: "MOVE" });
      expect(peer.lastConnection().send).toHaveBeenCalledWith({ type: "MOVE" });
    });

    it("should leave a connection that fails while the page is hidden", async () => {
      const { conn, events } = await connectAndRecord();
      setVisibility("hidden");

      conn.emitConnectionState("failed");
      await vi.advanceTimersByTimeAsync(60_000);

      expect(conn.close).not.toHaveBeenCalled();
      expect(events).toEqual([]);
    });

    it.each(["disconnected", "failed"] as const)(
      "should replace a connection still `%s` 2 s after the page is shown again",
      async (state) => {
        const { conn, events } = await connectAndRecord();
        setVisibility("hidden");
        conn.emitConnectionState(state);

        setVisibility("visible");
        await vi.advanceTimersByTimeAsync(1999);
        expect(events).toEqual([]);

        await vi.advanceTimersByTimeAsync(1);
        expect(events).toEqual(["remote.disconnect", "remote.reconnecting"]);
      },
    );

    it("should wait the 2 s when the connection fails just after the page is shown", async () => {
      const { conn, events } = await connectAndRecord();
      setVisibility("hidden");
      conn.emitConnectionState("disconnected");
      setVisibility("visible");

      conn.emitConnectionState("failed");
      await vi.advanceTimersByTimeAsync(1999);
      expect(events).toEqual([]);

      await vi.advanceTimersByTimeAsync(1);
      expect(events).toEqual(["remote.disconnect", "remote.reconnecting"]);
    });

    it("should keep a failed connection that comes back within the 2 s", async () => {
      const { peer, conn, events } = await connectAndRecord();
      setVisibility("hidden");
      conn.emitConnectionState("failed");
      setVisibility("visible");

      await vi.advanceTimersByTimeAsync(400);
      conn.emitConnectionState("connected");
      // Only a loss that lasts counts from here on, not the first 2 s.
      conn.emitConnectionState("disconnected");
      await vi.advanceTimersByTimeAsync(60_000);

      expect(events).toEqual([]);
      expect(peer.connect).toHaveBeenCalledTimes(1);
    });

    it("should keep a connection that never dropped while the page was hidden", async () => {
      const { peer, events } = await connectAndRecord();

      setVisibility("hidden");
      setVisibility("visible");
      await vi.advanceTimersByTimeAsync(60_000);

      expect(events).toEqual([]);
      expect(peer.connect).toHaveBeenCalledTimes(1);
    });

    it("should not reconnect when the page is hidden again within the 2 s", async () => {
      const { conn, events } = await connectAndRecord();
      setVisibility("hidden");
      conn.emitConnectionState("failed");
      setVisibility("visible");
      await vi.advanceTimersByTimeAsync(1000);

      setVisibility("hidden");
      await vi.advanceTimersByTimeAsync(60_000);
      expect(events).toEqual([]);

      // The 2 s start again at the next return.
      setVisibility("visible");
      await vi.advanceTimersByTimeAsync(1999);
      expect(events).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(events).toEqual(["remote.disconnect", "remote.reconnecting"]);
    });

    it("should emit a single `remote.disconnect` when peerjs closes the connection first", async () => {
      const { peer, conn, events } = await connectAndRecord();
      setVisibility("hidden");
      conn.emitConnectionState("disconnected");
      setVisibility("visible");

      conn.emitIceState("failed");
      conn.emitConnectionState("failed");
      await vi.advanceTimersByTimeAsync(0);
      peer.lastConnection().emitOpen();
      await vi.advanceTimersByTimeAsync(60_000);

      expect(events).toEqual([
        "remote.disconnect",
        "remote.reconnecting",
        "remote.reconnect",
      ]);
      expect(peer.connect).toHaveBeenCalledTimes(2);
    });

    it("should watch the connection that replaced a dead one", async () => {
      const { peer, conn } = await connectAndRecord();
      conn.emitConnectionState("failed");
      await vi.advanceTimersByTimeAsync(0);
      const second = peer.lastConnection();
      second.emitOpen();

      second.emitConnectionState("failed");
      await vi.advanceTimersByTimeAsync(0);

      expect(peer.connect).toHaveBeenCalledTimes(3);
    });

    it.each([
      [
        "pagehide",
        () =>
          window.dispatchEvent(
            new window.PageTransitionEvent("pagehide", { persisted: true }),
          ),
      ],
      ["the peer is destroyed", (peer: FakePeer) => peer.destroy()],
    ])("should not reconnect within the 2 s after %s", async (_, end) => {
      const { peer, conn, events } = await connectAndRecord();
      setVisibility("hidden");
      conn.emitConnectionState("failed");
      setVisibility("visible");

      end(peer);
      await vi.advanceTimersByTimeAsync(60_000);

      expect(events).toEqual([]);
      expect(peer.connect).toHaveBeenCalledTimes(1);
      expect(peer.reconnect).not.toHaveBeenCalled();
    });

    it("should leave no timer and no listener once the connection is closed", async () => {
      const { peer, conn: first } = await connectAndRecord();
      first.emitClose();
      await vi.advanceTimersByTimeAsync(0);
      // Spied on from the second connection, since the listeners that stay for
      // the life of the page are added when the first one opens.
      const conn = peer.lastConnection();
      const spies = [document, conn.peerConnection].map((target) => ({
        add: vi.spyOn(target, "addEventListener"),
        remove: vi.spyOn(target, "removeEventListener"),
      }));
      conn.emitOpen();
      setVisibility("visible");
      expect(vi.getTimerCount()).toBe(1);

      peer.destroy();
      await vi.advanceTimersByTimeAsync(0);

      expect(vi.getTimerCount()).toBe(0);
      spies.forEach(({ add, remove }) => {
        expect(add).toHaveBeenCalledTimes(1);
        expect(remove.mock.calls).toEqual(add.mock.calls);
      });
    });
  });

  describe("starting over during a reconnection", () => {
    const transition = (type: "pagehide" | "pageshow") =>
      window.dispatchEvent(
        new window.PageTransitionEvent(type, { persisted: true }),
      );
    const setNetwork = (type: "online" | "offline") =>
      window.dispatchEvent(new Event(type));

    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    async function connectAndRecord() {
      const { peer, wrc } = await connect();
      const events: string[] = [];
      wrc.on("remote.disconnect", () => events.push("disconnect"));
      wrc.on("remote.reconnecting", ({ attempt, nextDelayMs }) =>
        events.push(`reconnecting #${attempt}, ${nextDelayMs} ms`),
      );
      wrc.on("remote.reconnect", () => events.push("reconnect"));
      return { peer, events };
    }

    describe.each([
      {
        when: "the page is shown again",
        leave: () => setVisibility("hidden"),
        comeBack: () => setVisibility("visible"),
      },
      {
        when: "the network comes back",
        leave: () => setNetwork("offline"),
        comeBack: () => setNetwork("online"),
      },
    ])("when $when", ({ leave, comeBack }) => {
      /** Loses the connection after `leave`, up to the third attempt, given 4 s. */
      async function reachThirdAttempt() {
        const { peer, events } = await connectAndRecord();
        leave();
        peer.lastConnection().emitClose();
        await vi.advanceTimersByTimeAsync(3000);
        expect(events).toEqual([
          "disconnect",
          "reconnecting #1, 1000 ms",
          "reconnecting #2, 2000 ms",
          "reconnecting #3, 4000 ms",
        ]);
        events.length = 0;
        peer.connect.mockClear();
        return { peer, events };
      }

      it("should start a new attempt at once, from the first delay", async () => {
        const { peer, events } = await reachThirdAttempt();
        const abandoned = peer.lastConnection();

        comeBack();
        expect(abandoned.close).toHaveBeenCalledTimes(1);
        expect(peer.connect).toHaveBeenCalledTimes(1);
        expect(events).toEqual(["reconnecting #1, 1000 ms"]);

        await vi.advanceTimersByTimeAsync(1000);
        expect(events).toEqual([
          "reconnecting #1, 1000 ms",
          "reconnecting #2, 2000 ms",
        ]);

        peer.lastConnection().emitOpen();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(events.slice(2)).toEqual(["reconnect"]);
      });

      it("should ignore the abandoned attempt opening late", async () => {
        const { peer, events } = await reachThirdAttempt();
        const abandoned = peer.lastConnection();

        comeBack();
        abandoned.emitOpen();

        expect(events).toEqual(["reconnecting #1, 1000 ms"]);
      });

      it("should restart at each return", async () => {
        const { events } = await reachThirdAttempt();

        comeBack();
        await vi.advanceTimersByTimeAsync(1000);
        leave();
        comeBack();

        expect(events).toEqual([
          "reconnecting #1, 1000 ms",
          "reconnecting #2, 2000 ms",
          "reconnecting #1, 1000 ms",
        ]);
      });

      it("should keep waiting for a signaling server it is already rejoining", async () => {
        const { peer, events } = await connectAndRecord();
        leave();
        peer.emitDisconnected();
        peer.lastConnection().emitClose();
        await vi.advanceTimersByTimeAsync(3000);
        peer.connect.mockClear();

        comeBack();
        expect(peer.reconnect).toHaveBeenCalledTimes(1);
        expect(peer.connect).not.toHaveBeenCalled();

        peer.emitOpen();
        expect(peer.connect).toHaveBeenCalledTimes(1);
        peer.lastConnection().emitOpen();
        expect(events.slice(-2)).toEqual([
          "reconnecting #1, 1000 ms",
          "reconnect",
        ]);
      });

      it("should do nothing once reconnected", async () => {
        const { peer, events } = await reachThirdAttempt();
        peer.lastConnection().emitOpen();

        comeBack();
        await vi.advanceTimersByTimeAsync(60_000);

        expect(events).toEqual(["reconnect"]);
        expect(peer.connect).not.toHaveBeenCalled();
      });

      it("should leave the retries of a first connection alone", async () => {
        const { peer } = makeWrcRemote();
        peer.emitOpen();
        await vi.advanceTimersByTimeAsync(1000);
        expect(peer.connect).toHaveBeenCalledTimes(2);

        leave();
        comeBack();
        await vi.advanceTimersByTimeAsync(1999);

        expect(peer.connect).toHaveBeenCalledTimes(2);
      });

      it("should do nothing after pagehide", async () => {
        const { peer, events } = await reachThirdAttempt();
        transition("pagehide");

        comeBack();
        await vi.advanceTimersByTimeAsync(60_000);

        expect(events).toEqual([]);
        expect(peer.connect).not.toHaveBeenCalled();
      });

      it("should do nothing once the peer is destroyed", async () => {
        const { peer, events } = await reachThirdAttempt();
        peer.destroy();

        comeBack();
        await vi.advanceTimersByTimeAsync(60_000);

        expect(events).toEqual([]);
        expect(peer.connect).not.toHaveBeenCalled();
        expect(peer.reconnect).not.toHaveBeenCalled();
      });

      it("should leave an attempt on its first delay alone", async () => {
        const { peer, events } = await connectAndRecord();
        leave();
        peer.lastConnection().emitClose();
        await vi.advanceTimersByTimeAsync(999);
        const attempt = peer.lastConnection();

        comeBack();

        expect(attempt.close).not.toHaveBeenCalled();
        expect(events).toEqual(["disconnect", "reconnecting #1, 1000 ms"]);
      });
    });

    it("should leave the attempt alone when the page is hidden", async () => {
      const { peer, events } = await connectAndRecord();
      peer.lastConnection().emitClose();
      await vi.advanceTimersByTimeAsync(3000);
      const attempt = peer.lastConnection();
      events.length = 0;

      setVisibility("hidden");

      expect(attempt.close).not.toHaveBeenCalled();
      expect(events).toEqual([]);
    });

    it.each([
      [
        "the page then the network",
        [() => setVisibility("visible"), () => setNetwork("online")],
      ],
      [
        "the network then the page",
        [() => setNetwork("online"), () => setVisibility("visible")],
      ],
    ])(
      "should start a single attempt when both come back, %s",
      async (_, comeBack) => {
        const { peer, events } = await connectAndRecord();
        setVisibility("hidden");
        setNetwork("offline");
        peer.lastConnection().emitClose();
        await vi.advanceTimersByTimeAsync(3000);
        events.length = 0;
        peer.connect.mockClear();

        comeBack.forEach((send) => send());

        expect(events).toEqual(["reconnecting #1, 1000 ms"]);
        expect(peer.connect).toHaveBeenCalledTimes(1);
      },
    );

    // Both orders, so that nothing relies on the one a browser follows.
    it.each([
      [
        "visibilitychange then pageshow",
        [() => setVisibility("visible"), () => transition("pageshow")],
      ],
      [
        "pageshow then visibilitychange",
        [() => transition("pageshow"), () => setVisibility("visible")],
      ],
      [
        "pageshow then online",
        [() => transition("pageshow"), () => setNetwork("online")],
      ],
    ])(
      "should start a single attempt when the back/forward cache restores the page, %s",
      async (_, restore) => {
        const { peer, events } = await connectAndRecord();
        transition("pagehide");
        setVisibility("hidden");
        peer.connect.mockClear();

        restore.forEach((send) => send());

        expect(events).toEqual(["disconnect", "reconnecting #1, 1000 ms"]);
        expect(peer.connect).toHaveBeenCalledTimes(1);
      },
    );
  });
});
