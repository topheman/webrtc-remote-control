import { describe, expect, it } from "vite-plus/test";

import { Simulation, TIMING } from "./simulation";
import type { Step } from "./simulation";

/** What happens to a phone already connected, timed in ms. */
const SCENARIOS = {
  blip: [
    { at: 1000, action: "network.off" },
    { at: 4000, action: "network.on" },
  ],
  pocket: [
    { at: 1000, action: "phone.lock" },
    { at: 13_000, action: "phone.unlock" },
  ],
  coffee: [
    { at: 1000, action: "phone.lock" },
    { at: 41_000, action: "phone.unlock" },
  ],
  tunnel: [
    { at: 1000, action: "network.off" },
    { at: 28_000, action: "network.on" },
  ],
  reload: [{ at: 1000, action: "screen.reload" }],
  bye: [{ at: 1000, action: "phone.close" }],
  server: [
    { at: 1000, action: "server.off" },
    { at: 2500, action: "message.send" },
    { at: 3000, action: "message.send" },
    { at: 3500, action: "message.send" },
  ],
  messages: [
    { at: 500, action: "message.send" },
    { at: 1500, action: "network.off" },
    { at: 8500, action: "message.send" },
    { at: 9500, action: "message.send" },
    { at: 18_500, action: "message.send" },
    { at: 19_500, action: "message.send" },
    { at: 22_000, action: "network.on" },
  ],
} satisfies Record<string, Step[]>;

const events = ({ state }: Simulation, side: "master" | "remote") =>
  state.log
    .filter((entry) => entry.side === side && entry.kind === "event")
    .map(({ name, detail }) =>
      name === "remote.reconnecting"
        ? `reconnecting ${detail!.match(/attempt: (\d+)/)![1]}`
        : name.replace("remote.", ""),
    );

const play = (id: keyof typeof SCENARIOS, ms = 60_000) => {
  const simulation = Simulation.connected();
  simulation.play(SCENARIOS[id]);
  simulation.advance(ms);
  return simulation;
};

describe("simulation", () => {
  it("connects a phone that scans the code", () => {
    const simulation = new Simulation();
    simulation.perform("phone.open");
    simulation.advance(2000);
    expect(events(simulation, "master")).toEqual(["connect"]);
    expect(events(simulation, "remote")).toEqual([]);
  });

  it("emits nothing for a cut too short to be noticed", () => {
    const simulation = play("blip");
    expect(events(simulation, "master")).toEqual([]);
    expect(events(simulation, "remote")).toEqual([]);
  });

  it("resumes the same connection after a short lock", () => {
    const simulation = play("pocket");
    expect(events(simulation, "master")).toEqual(["interrupted", "resumed"]);
    expect(events(simulation, "remote")).toEqual([]);
  });

  it("replaces a connection a long lock has killed", () => {
    const simulation = play("coffee");
    expect(events(simulation, "master")).toEqual([
      "interrupted",
      "disconnect",
      "connect",
    ]);
    expect(events(simulation, "remote")).toEqual([
      "interrupted",
      "disconnect",
      "reconnecting 1",
      "reconnect",
    ]);
  });

  it("starts over from the first attempt when the network comes back", () => {
    const simulation = play("tunnel");
    expect(events(simulation, "remote")).toEqual([
      "interrupted",
      "disconnect",
      "reconnecting 1",
      "reconnecting 2",
      "reconnecting 3",
      "reconnecting 4",
      "reconnecting 1",
      "reconnect",
    ]);
    expect(events(simulation, "master")).toEqual([
      "interrupted",
      "disconnect",
      "connect",
    ]);
  });

  it("finds a reloaded screen again", () => {
    const simulation = play("reload");
    expect(events(simulation, "remote").at(0)).toBe("disconnect");
    expect(events(simulation, "remote").at(-1)).toBe("reconnect");
    expect(events(simulation, "master")).toEqual(["connect"]);
  });

  it("tells the screen at once when the tab is closed", () => {
    expect(events(play("bye", 1100), "master")).toEqual(["disconnect"]);
  });

  it("leaves the screen waiting when the tab is closed without a network", () => {
    const simulation = Simulation.connected();
    simulation.perform("network.off");
    simulation.perform("phone.close");
    simulation.advance(60_000);
    expect(events(simulation, "master")).toEqual(["interrupted"]);
  });

  it("still delivers messages without the signaling server", () => {
    const simulation = play("server");
    expect(simulation.state.screen.count).toBe(3);
    expect(events(simulation, "remote")).toEqual([]);
    simulation.perform("phone.close");
    simulation.perform("phone.open");
    simulation.advance(5000);
    expect(simulation.state.phone.signaling).toBe("dead");
  });

  it("delivers a message sent during a cut only if the connection resumes", () => {
    const simulation = Simulation.connected();
    simulation.perform("network.off");
    simulation.perform("message.send");
    simulation.advance(8000);
    expect(simulation.state.screen.count).toBe(0);
    simulation.perform("network.on");
    simulation.advance(2000);
    expect(simulation.state.screen.count).toBe(1);

    simulation.perform("network.off");
    simulation.perform("message.send");
    simulation.advance(20_000);
    simulation.perform("network.on");
    simulation.advance(5000);
    expect(simulation.state.phone.conn).not.toBeNull();
    expect(simulation.state.screen.count).toBe(1);
  });

  it("loses what the app ignores during a cut", () => {
    const simulation = play("messages");
    expect(events(simulation, "remote").at(-1)).toBe("reconnect");
    expect(simulation.state.screen.count).toBe(1);
  });

  it("delivers what the app kept during a cut", () => {
    const simulation = Simulation.connected();
    simulation.choose("keep");
    simulation.play(SCENARIOS.messages);
    simulation.advance(20_000);
    expect(simulation.state.app.kept).toBe(4);
    expect(simulation.state.screen.count).toBe(1);
    simulation.advance(20_000);
    expect(simulation.state.app.kept).toBe(0);
    expect(simulation.state.screen.count).toBe(5);
  });

  it("drops what the app kept once it stops keeping", () => {
    const simulation = Simulation.connected();
    simulation.choose("keep");
    simulation.perform("network.off");
    simulation.advance(6000);
    simulation.perform("message.send");
    expect(simulation.state.app.kept).toBe(1);
    simulation.choose("send");
    expect(simulation.state.app.kept).toBe(0);
  });

  it("loses what the app sends into a link that then closes", () => {
    const simulation = Simulation.connected();
    simulation.choose("send");
    const press = () => {
      simulation.perform("message.send");
      return simulation.state.log.at(-1)!.name;
    };
    simulation.perform("network.off");
    simulation.advance(6000);
    expect(press()).toBe("sends a +1, without any error");
    simulation.advance(12_000);
    expect(events(simulation, "remote")).toContain("disconnect");
    expect(press()).toBe("loses a +1: send() throws, or drops it");
    simulation.perform("network.on");
    simulation.advance(5000);
    expect(events(simulation, "remote").at(-1)).toBe("reconnect");
    expect(simulation.state.screen.count).toBe(0);
  });

  it("delivers what the app sends into a link that resumes", () => {
    const simulation = Simulation.connected();
    simulation.choose("send");
    simulation.perform("network.off");
    simulation.advance(6000);
    simulation.perform("message.send");
    simulation.perform("network.on");
    simulation.advance(5000);
    expect(simulation.state.screen.count).toBe(1);
  });

  it("joins again with the same id when the phone is reloaded", () => {
    const simulation = Simulation.connected();
    const { id } = simulation.state.phone;
    simulation.perform("phone.reload");
    simulation.advance(5000);
    expect(events(simulation, "master")).toEqual(["disconnect", "connect"]);
    expect(events(simulation, "remote")).toEqual([]);
    expect(simulation.state.screen.remotes.map((entry) => entry.id)).toEqual([
      id,
    ]);
  });

  const sent = ({ state }: Simulation) =>
    state.log.flatMap(({ envelope }) =>
      envelope ? [`${envelope.from} ${envelope.kind}`] : [],
    );

  it("introduces the two pages through the server, then leaves it alone", () => {
    const simulation = new Simulation();
    simulation.perform("phone.open");
    simulation.advance(60_000);
    expect(sent(simulation)).toEqual([
      "phone register",
      "server open",
      "phone offer",
      "phone candidate",
      "screen answer",
      "screen candidate",
    ]);
    expect(simulation.state.signals).toEqual([]);
    expect(simulation.signaling).toBe(false);
  });

  it("sends no new offer when the same connection resumes", () => {
    const simulation = play("pocket");
    expect(events(simulation, "master").at(-1)).toBe("resumed");
    expect(sent(simulation)).toEqual([]);
  });

  it("negotiates a new connection with the same id after a disconnection", () => {
    const simulation = play("coffee");
    const offers = simulation.state.log.flatMap(({ envelope }) =>
      envelope?.kind === "offer" ? [envelope] : [],
    );
    expect(offers).toHaveLength(1);
    expect(offers[0]!.phoneId).toBe(simulation.state.phone.id);
    expect(offers[0]!.exchange).toBeGreaterThan(1);
  });

  it("keeps an offer for a screen that is reloading", () => {
    const simulation = play("reload", 4000);
    expect(events(simulation, "remote")).toEqual([
      "disconnect",
      "reconnecting 1",
      "reconnecting 2",
      "reconnect",
    ]);
    const names = simulation.state.log.map(({ name }) => name);
    expect(names).toContain("keeps the OFFER");
    expect(names).toContain("answers an older OFFER too");
    expect(names).not.toContain("peer-unavailable");
  });

  it("tells the phone after 5 s that the screen does not show up", () => {
    const simulation = Simulation.connected();
    simulation.perform("screen.close");
    simulation.advance(4900);
    const errors = () =>
      simulation.state.log.filter(({ kind }) => kind === "error");
    expect(errors()).toEqual([]);
    simulation.advance(1000);
    expect(errors().map(({ name, detail }) => [name, detail])).toEqual([
      ["peer-unavailable", "isIgnorableError: true"],
    ]);
  });

  it("stops a first connection to a screen that is not registered", () => {
    const simulation = new Simulation();
    simulation.perform("server.off");
    simulation.advance(100);
    simulation.perform("server.on");
    simulation.perform("phone.open");
    simulation.advance(60_000);
    expect(simulation.state.phone.unavailable).toBe(true);
    expect(simulation.state.phone.loop).toBeNull();
  });

  /** What the browser fired before each event, as `event ← native`. */
  const causes = ({ state }: Simulation, side: "master" | "remote") =>
    state.log
      .filter((entry) => entry.side === side && entry.kind === "event")
      .map(({ name, native }) => `${name.replace("remote.", "")} ← ${native}`);

  it("tells what the browser fired before each event", () => {
    expect(causes(play("pocket"), "master")).toEqual([
      "interrupted ← ICE disconnected",
      "resumed ← ICE connected",
    ]);
    const tunnel = causes(play("tunnel"), "remote");
    expect(tunnel.slice(0, 4)).toEqual([
      "interrupted ← ICE disconnected",
      "disconnect ← connection failed",
      "reconnecting ← library only",
      "reconnecting ← library only",
    ]);
    expect(tunnel.slice(-2)).toEqual([
      "reconnecting ← window online",
      "reconnect ← RTCDataChannel open",
    ]);
  });

  it("tells a link closed by the other page from one the library closes", () => {
    expect(causes(play("bye"), "master")).toEqual([
      "disconnect ← RTCDataChannel close",
    ]);
    expect(causes(play("reload"), "remote")[0]).toBe(
      "disconnect ← RTCDataChannel close",
    );
    const coffee = play("coffee");
    expect(causes(coffee, "remote")[1]).toBe("disconnect ← library only");
    expect(causes(coffee, "master")[1]).toBe("disconnect ← library only");
  });

  it("announces the next action shortly before it happens", () => {
    const simulation = Simulation.connected();
    simulation.play([{ at: 1000, action: "screen.reload" }]);
    simulation.advance(500);
    expect(simulation.soon(400)).toBeUndefined();
    simulation.advance(100);
    expect(simulation.soon(400)).toBe("screen.reload");
    simulation.advance(400);
    expect(simulation.soon(400)).toBeUndefined();
  });

  it("replaces the link of a phone that changes network, under the same id", () => {
    const simulation = Simulation.connected();
    const { id } = simulation.state.phone;
    simulation.perform("network.mobile");
    simulation.advance(30_000);
    expect(events(simulation, "remote")).toEqual([
      "interrupted",
      "disconnect",
      "reconnecting 1",
      "reconnect",
    ]);
    expect(simulation.state.phone.conn?.network).toBe("mobile");
    expect(simulation.state.screen.remotes.map((entry) => entry.id)).toEqual([
      id,
    ]);
  });

  it("keeps the link of a phone that comes back to its network in time", () => {
    const simulation = Simulation.connected();
    const { connId } = simulation.state.phone.conn!;
    simulation.perform("network.mobile");
    simulation.advance(8000);
    simulation.perform("network.wifi");
    simulation.advance(5000);
    expect(events(simulation, "remote")).toEqual(["interrupted", "resumed"]);
    expect(simulation.state.phone.conn?.connId).toBe(connId);
  });

  it("delivers through the relay while the signaling server is down", () => {
    const simulation = Simulation.connected();
    simulation.perform("network.blocked");
    simulation.advance(30_000);
    simulation.perform("server.off");
    simulation.advance(1000);
    simulation.send();
    simulation.advance(1000);
    expect(simulation.state.screen.count).toBe(1);
  });
});

describe("a simulation that asks a STUN server", () => {
  it("lets the reply be read before the addresses of that side leave", () => {
    const simulation = new Simulation(true);
    const { state } = simulation;
    simulation.perform("phone.open");
    const early = new Set<string>();
    const answered = new Set<string>();
    while (!state.phone.conn) {
      simulation.advance(50);
      state.questions.forEach(({ from, elapsed }) => {
        if (elapsed === TIMING.stun) {
          answered.add(from);
        }
        // A signal is drawn as soon as it stands at 0.
        state.signals
          .filter((signal) => signal.kind === "candidate")
          .filter((signal) => signal.from === from && signal.elapsed >= 0)
          .forEach(() => early.add(from));
      });
    }
    expect([...answered]).toEqual(["phone", "screen"]);
    expect([...early]).toEqual([]);
  });

  it("only sends the addresses of a side once it has its reply", () => {
    const simulation = new Simulation(true);
    const { state } = simulation;
    simulation.perform("phone.open");
    const order: string[] = [];
    let asking: string[] = [];
    while (!state.phone.conn) {
      const logged = state.log.length;
      simulation.advance(50);
      const still = state.questions.map(({ from }) => from as string);
      const answered = asking.filter((from) => !still.includes(from));
      const listed = state.log
        .slice(logged)
        .flatMap(({ envelope }) => envelope ?? [])
        .filter(({ kind }) => kind === "candidate");
      order.push(...answered.map((from) => `${from} has its reply`));
      order.push(...listed.map(({ from }) => `${from} lists its addresses`));
      asking = still;
    }
    expect(order).toEqual([
      "phone has its reply",
      "phone lists its addresses",
      "screen has its reply",
      "screen lists its addresses",
    ]);
  });

  it("loses what the screen sends to a phone it does not know is gone", () => {
    const simulation = Simulation.connected();
    simulation.perform("network.off");
    simulation.advance(1000);
    simulation.perform("phone.close");
    simulation.perform("screen.sendAll");
    simulation.advance(50);
    expect(simulation.state.packets).toMatchObject([
      { reply: "🎉", lostFor: expect.any(Number) },
    ]);
    simulation.advance(2000);
    expect(simulation.state.packets).toEqual([]);
    expect(simulation.state.app.received).toBeNull();
  });
});
