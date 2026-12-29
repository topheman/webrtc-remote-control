import { describe, expect, it } from "vite-plus/test";
import * as core from "./index.js";

/**
 * The package's three public subpaths are `.`, `./master` and `./remote`. This pins the
 * shape of the root entry point, which is what re-exports the other two.
 */
describe("index", () => {
  it("should expose master, remote, the two factories and the retry helpers", () => {
    expect(Object.keys(core).sort()).toEqual([
      "ID_TAKEN_MAX_ATTEMPTS",
      "makeReconnectNotice",
      "master",
      "onIdTakenBeforeOpen",
      "prepareUtils",
      "reconnectDelay",
      "remote",
    ]);
  });

  it("should expose a default `prepare` factory on both sides", () => {
    expect(typeof core.master.default).toBe("function");
    expect(typeof core.remote.default).toBe("function");
  });

  it("should build a master api surface from prepareUtils", () => {
    const master = core.master.default(core.prepareUtils());
    expect(Object.keys(master).sort()).toEqual([
      "bindConnection",
      "getPeerId",
      "humanizeError",
      "isConnectionFromRemote",
    ]);
  });

  it("should build a remote api surface from prepareUtils", () => {
    const remote = core.remote.default(core.prepareUtils());
    expect(Object.keys(remote).sort()).toEqual([
      "bindConnection",
      "getPeerId",
      "humanizeError",
      // The master has no counterpart for either of these: reconnecting is
      // something a remote does to its master, not the other way round, and a
      // master without the signaling server can no longer be joined.
      "isIgnorableError",
      "reconnectNotice",
    ]);
  });
});
