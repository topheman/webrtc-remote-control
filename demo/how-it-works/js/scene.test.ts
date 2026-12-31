import { describe, expect, it } from "vite-plus/test";

import {
  isUnanswered,
  messagePosition,
  messageProgress,
  phoneMessage,
  RELAY,
  triedWays,
} from "./scene";
import { Simulation } from "./simulation";
import type { Network } from "./simulation";

const on = (network: Network) => {
  const simulation = Simulation.connected();
  simulation.perform(`network.${network}`);
  simulation.advance(30_000);
  return simulation.state;
};

describe("scene", () => {
  it("says the link has no answer from the cut until it is back or dead", () => {
    const simulation = Simulation.connected();
    const { state } = simulation;
    expect(isUnanswered(state)).toBe(false);
    simulation.perform("network.off");
    expect(isUnanswered(state)).toBe(true);
    simulation.advance(10_000);
    expect(state.phone.conn?.ice).toBe("disconnected");
    expect(isUnanswered(state)).toBe(true);
    simulation.advance(60_000);
    expect(state.phone.conn).toBeNull();
    expect(isUnanswered(state)).toBe(false);
  });

  it("tries the relay last", () => {
    expect(triedWays(on("wifi"))).toEqual(["works", "unknown", "unknown"]);
    expect(triedWays(on("mobile"))).toEqual(["fails", "works", "unknown"]);
    expect(triedWays(on("blocked"))).toEqual(["fails", "fails", "works"]);
  });

  it("tries each way in turn, and falls back to the relay", () => {
    const simulation = Simulation.connected();
    const { state } = simulation;
    simulation.perform("network.blocked");
    while (state.phone.conn || state.phone.exchange?.checkingFor == null) {
      simulation.advance(50);
    }
    const seen: string[] = [];
    while (!state.phone.conn) {
      [0, 40].forEach((ahead) => {
        const now = triedWays(state, ahead).join(" ");
        if (seen.at(-1) !== now) {
          seen.push(now);
        }
      });
      simulation.advance(50);
    }
    expect(seen).toEqual([
      "trying unknown unknown",
      "fails unknown unknown",
      "fails trying unknown",
      "fails fails unknown",
      "fails fails trying",
    ]);
    expect(triedWays(state)).toEqual(["fails", "fails", "works"]);
  });

  it("knows no way while the phone changes network", () => {
    const simulation = Simulation.connected();
    simulation.perform("network.mobile");
    expect(triedWays(simulation.state)).toEqual([
      "unknown",
      "unknown",
      "unknown",
    ]);
  });

  it("says so when the phone gives up on a screen that is not there", () => {
    const simulation = new Simulation();
    simulation.perform("phone.open");
    simulation.perform("screen.close");
    simulation.advance(20_000);
    expect(phoneMessage(simulation.state)).toBe("Not found");
  });

  it("passes by the relay only on a network that blocks the rest", () => {
    expect(messagePosition(0.5, "blocked")).toEqual(RELAY);
    expect(messagePosition(0.5, "mobile")).not.toEqual(RELAY);
  });

  it("moves what the screen says the other way", () => {
    expect(messagePosition(0, "wifi", true)).toEqual(
      messagePosition(1, "wifi"),
    );
    expect(messagePosition(0.25, "blocked", true)).toEqual(
      messagePosition(0.75, "blocked"),
    );
  });

  it("keeps a message still while it waits for the link", () => {
    const simulation = Simulation.connected();
    simulation.send();
    simulation.advance(200);
    const [packet] = simulation.state.packets;
    const progress = () => messageProgress(simulation, packet!, 40);
    expect(progress()).toBeGreaterThan(packet!.progress);
    simulation.perform("network.mobile");
    expect(progress()).toBe(packet!.progress);
  });
});
