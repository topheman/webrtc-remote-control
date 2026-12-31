import { describe, expect, it } from "vite-plus/test";

import { explain } from "./explain";
import { Player } from "./player";
import { FREE_PLAY, STORIES, WEBRTC_STORIES } from "./stories";

const ALL = [...STORIES, ...WEBRTC_STORIES];

const story = (id: string) => ALL.find((candidate) => candidate.id === id)!;

/** What each side is told in each beat, as `side name`, with `×n` when repeated. */
function told(id: string): string[][] {
  const player = new Player(story(id));
  const beats: string[][] = [];
  do {
    player.advance(Infinity);
    beats.push(
      player.bubbles.map(
        ({ side, name, times }) =>
          `${side} ${name}${times > 1 ? ` ×${times}` : ""}`,
      ),
    );
  } while (player.next());
  return beats;
}

describe("stories", () => {
  it.each(ALL)("$id: a beat only quotes events already seen", (played) => {
    const player = new Player(played);
    const seen = new Set<string>();
    do {
      player.advance(Infinity);
      player.bubbles.forEach(({ name }) => seen.add(name));
      const { title, text, lesson = "", inside } = player.beat;
      const quoted =
        `${title} ${text} ${lesson} ${inside.flat().join(" ")}`.match(
          /remote\.\w+/g,
        ) ?? [];
      quoted.forEach((name) => expect([...seen]).toContain(name));
    } while (player.next());
  });

  it.each(ALL)("$id: a letter to read has been sent by then", (played) => {
    const player = new Player(played);
    do {
      player.advance(Infinity);
      const { letter } = player.beat;
      const sent = player.log.map(({ envelope }) => envelope?.kind);
      expect(!letter || sent.includes(letter)).toBe(true);
    } while (player.next());
  });

  it.each(ALL)("$id: offers each kind of letter once", (played) => {
    const player = new Player(played);
    do {
      player.advance(Infinity);
      const kinds = player.letters.map(({ kind }) => kind);
      expect(kinds).toEqual([...new Set(kinds)]);
      expect(player.letters.length > 0).toBe(player.letter !== undefined);
    } while (player.next());
  });

  it.each(ALL)("$id: every beat has a view under the hood", (played) => {
    played.beats.forEach(({ inside }) => {
      expect(inside.length).toBeGreaterThan(0);
      expect(inside.length).toBeLessThanOrEqual(3);
    });
  });

  it("opens the link on the Wi-Fi once both sides sent their addresses", () => {
    const player = new Player(story("ways"));
    const senders: (string | undefined)[] = [];
    while (player.beat.title !== "In the same room") {
      player.advance(Infinity);
      senders.push(player.letter?.from);
      expect(player.canPress()).toBe(false);
      player.next();
    }
    expect(senders).toEqual(["server", "phone", "phone", "screen"]);
    player.advance(Infinity);
    expect(player.simulation.state.phone.conn?.network).toBe("wifi");
    expect(player.simulation.state.screen.count).toBe(2);
  });

  it("shows both sides asking the STUN server", () => {
    const player = new Player(story("ways"));
    const asked = new Set<string>();
    while (player.beat.title !== "In the same room") {
      for (; !player.done; player.advance(50)) {
        const shown = player.beat.stun ? "shown" : "hidden";
        player.simulation.state.questions
          .filter(({ elapsed }) => elapsed >= 0)
          .forEach(({ from }) => asked.add(`${from} ${shown}`));
      }
      player.next();
    }
    expect([...asked]).toEqual(["phone shown", "screen shown"]);
  });

  it("shows the fallback to the TURN server in a step of its own", () => {
    const player = new Player(story("ways"));
    const steps = new Set<string>();
    do {
      for (; !player.done; player.advance(50)) {
        const { phone } = player.simulation.state;
        if (phone.network === "blocked" && phone.exchange?.checkingFor) {
          steps.add(player.beat.title);
        }
      }
    } while (player.next());
    expect([...steps]).toEqual(["Plan B: the TURN server"]);
  });

  it("opens a description and its addresses together", () => {
    const player = new Player(story("ways"));
    const read = () => {
      player.advance(Infinity);
      const { letters } = player;
      player.next();
      return letters.map(({ kind, from, network }) => [kind, from, network]);
    };
    read();
    expect(read()).toEqual([["offer", "phone", "wifi"]]);
    expect(read()).toEqual([
      ["offer", "phone", "wifi"],
      ["candidate", "phone", "wifi"],
    ]);
    expect(read()).toEqual([
      ["answer", "screen", "wifi"],
      ["candidate", "screen", "wifi"],
    ]);
    read();
    expect(read()).toEqual([
      ["offer", "phone", "mobile"],
      ["candidate", "phone", "mobile"],
    ]);
  });

  it("opens a registration alone, even after another one", () => {
    const player = new Player(story("ways"));
    const registrations = () =>
      player.log.filter(({ envelope }) => envelope?.kind === "register");
    player.advance(100);
    player.simulation.perform("phone.reload");
    while (registrations().length < 2) {
      player.simulation.advance(50);
    }
    expect(player.letters).toEqual([player.letter]);
  });

  it("tells nothing about a very short cut", () => {
    expect(told("blip")).toEqual([[], []]);
  });

  it("only interrupts a phone locked for a short while", () => {
    expect(told("pocket")).toEqual([
      [],
      ["master remote.interrupted"],
      ["master remote.resumed"],
    ]);
  });

  it("counts the retries in the tunnel", () => {
    expect(told("tunnel")[2]).toEqual(["remote remote.reconnecting ×3"]);
  });

  it("never says goodbye for a phone that left without a network", () => {
    expect(told("bye").slice(2)).toEqual([[], ["master remote.interrupted"]]);
  });

  it("finds the same phone and its count after a reload of the screen", () => {
    const player = new Player(story("reload"));
    player.advance(3000);
    expect(player.simulation.state.screen.count).toBe(2);
    while (player.next());
    expect(player.simulation.state.screen.count).toBe(2);
    expect(player.simulation.state.phone.conn?.ice).toBe("connected");
  });

  it("only lets a new phone in once the screen is reloaded", () => {
    expect(told("server")).toEqual([
      ["master network", "remote network"],
      [],
      [],
      ["master remote.disconnect", "remote peer-unavailable"],
      ["master remote.connect", "remote bindConnection()"],
    ]);
  });

  it("only delivers the messages of the app that keeps them", () => {
    const counts: number[] = [];
    const player = new Player(story("messages"));
    do {
      player.advance(Infinity);
      counts.push(player.simulation.state.screen.count);
    } while (player.next());
    expect(counts).toEqual([0, 0, 0, 0, 1, 1, 3]);
  });
});

describe("Player", () => {
  it("stops the clock at the end of a beat", () => {
    const player = new Player(story("blip"));
    player.advance(60_000);
    expect(player.done).toBe(true);
    expect(player.simulation.state.now).toBe(player.beat.duration);
  });

  it("shows the same scene whether a beat is reached or jumped to", () => {
    const reached = new Player(story("tunnel"));
    for (let index = 0; index < 2; index += 1) {
      while (!reached.done) {
        reached.advance(50);
      }
      reached.next();
    }
    const jumped = new Player(story("tunnel"), 2);
    expect(jumped.index).toBe(2);
    expect(jumped.simulation.state).toEqual(reached.simulation.state);
  });

  it("slows down only under the hood, while messages cross the server", () => {
    const player = new Player(story("tunnel"), 3);
    expect(player.pace).toBe(0.6);
    player.advance(550);
    expect(player.simulation.signaling).toBe(true);
    expect(player.pace).toBe(0.6);
    player.inside = true;
    expect(player.pace).toBe(0.1);
    player.advance(1400);
    expect(player.pace).toBe(0.6);
  });

  it("hands over the scene as it is, without what was left to play", () => {
    const player = new Player(story("server"), 1);
    player.advance(700);
    const { state } = player.simulation;
    const before = structuredClone(state);
    player.takeOver();
    expect(player.free).toBe(true);
    expect(player.simulation.state).toBe(state);
    expect(state).toEqual(before);
    player.advance(5000);
    expect(state.screen.count).toBe(1);
    expect(player.done).toBe(false);
    expect(player.next()).toBe(false);
  });

  it("tells what follows the last action of the visitor", () => {
    const player = new Player(story("pocket"), 2);
    player.advance(Infinity);
    player.takeOver();
    expect(player.bubbles).toEqual([]);
    player.act("phone.close");
    expect(player.bubbles.map(({ name }) => name)).toEqual([
      "remote.disconnect",
    ]);
    player.act("phone.open");
    player.advance(1000);
    const joined = ["remote.connect", "bindConnection()"];
    expect(player.bubbles.map(({ name }) => name)).toEqual(joined);
    player.act("message.send");
    expect(player.bubbles.map(({ name }) => name)).toEqual(joined);
  });

  it("shows the errors of the peer under the hood", () => {
    const player = new Player(story("tunnel"), 2);
    player.advance(Infinity);
    const errors = () => player.bubbles.filter(({ kind }) => kind === "error");
    expect(errors()).toEqual([]);
    player.inside = true;
    expect(errors()).not.toEqual([]);
  });

  it("keeps the latest three bubbles of the phone in free play", () => {
    const player = new Player(story("pocket"), 2);
    player.advance(Infinity);
    player.takeOver();
    player.act("network.off");
    const names = new Set<string>();
    for (let elapsed = 0; elapsed < 60_000; elapsed += 50) {
      player.advance(50);
      const told = player.log
        .filter(
          ({ side, kind }) => side === "remote" && /event|error/.test(kind),
        )
        .map(({ name }) => name);
      told.forEach((name) => names.add(name));
      const latest = [...new Set(told.reverse())].slice(0, 3).reverse();
      expect(
        player.bubbles
          .filter(({ side }) => side === "remote")
          .map(({ name }) => name),
      ).toEqual(latest);
    }
    expect(names.size).toBeGreaterThan(3);
  });
});

describe("several phones", () => {
  /** The bubbles of the screen at the end of a step, with the seat they name. */
  const onScreen = (player: Player) =>
    player.bubbles
      .filter(({ side }) => side === "master")
      .map(({ name, seat }) => `${name} ${seat}`);
  const scores = (player: Player) =>
    player.simulations.map(({ state }) => state.screen.count);
  /** The story, at the end of a step. */
  const crowdAt = (step: number) => {
    const player = new Player(story("crowd"), step - 1);
    player.advance(Infinity);
    return player;
  };

  it("gives each phone an id and a link of its own", () => {
    const { simulations } = crowdAt(1);
    const ids = simulations.map(({ state }) => state.phone.id);
    expect(new Set(ids).size).toBe(3);
    simulations.forEach(({ state }) =>
      expect(state.screen.remotes).toMatchObject([
        { id: state.phone.id, ice: "connected" },
      ]),
    );
  });

  it("tells the screen which phone each event is about", () => {
    expect(onScreen(crowdAt(1))).toEqual([
      "remote.connect 0",
      "remote.connect 1",
      "remote.connect 2",
    ]);
  });

  it("tells once what the screen does for all phones", () => {
    const player = new Player(story("crowd"), 2);
    player.advance(1000);
    expect(player.log.map(({ name }) => name)).toEqual(["sendAll()"]);
  });

  it("answers every phone, or a single one", () => {
    const player = new Player(story("crowd"), 2);
    const received = () =>
      player.simulations.map(({ state }) => state.app.received?.text);
    player.advance(2500);
    expect(received()).toEqual(["🎉", "🎉", "🎉"]);
    player.advance(Infinity);
    expect(received()).toEqual(["🎉", "🏆", "🎉"]);
    expect(onScreen(player)).toEqual(["sendAll() undefined", "sendTo() 1"]);
  });

  it("only cuts one phone, and gives it back its score", () => {
    const player = crowdAt(3);
    const [fox, panda, frog] = scores(player);
    const { id } = player.simulations[1]!.state.phone;
    player.next();
    player.advance(Infinity);
    expect(onScreen(player)).toEqual(["remote.interrupted 1"]);
    expect(scores(player)).toEqual([fox! + 2, panda, frog! + 1]);
    player.next();
    player.advance(Infinity);
    expect(onScreen(player)).toEqual([
      "remote.disconnect 1",
      "remote.connect 1",
    ]);
    expect(player.simulations[1]!.state.phone.id).toBe(id);
    expect(scores(player)[1]).toBe(panda! + 1);
  });

  it("only commands the first phone, but the screen for all", () => {
    const player = crowdAt(5);
    player.takeOver();
    player.act("phone.close");
    player.advance(5000);
    const pages = player.simulations.map(({ state }) => state.phone.page);
    expect(pages).toEqual(["absent", "visible", "visible"]);
    player.act("screen.reload");
    const screens = player.simulations.map(({ state }) => state.screen.page);
    expect(screens).toEqual(["loading", "loading", "loading"]);
  });

  it("lets the visitor answer a single phone, a silent one later", () => {
    const player = crowdAt(5);
    const received = () =>
      player.simulations.map(({ state }) => state.app.received?.text);
    player.takeOver();
    player.act("network.off");
    player.act("screen.sendTo", 0);
    player.act("screen.sendTo", 2);
    player.advance(1000);
    expect(received()).toEqual(["🎉", "🏆", "🏆"]);
    player.act("network.on");
    player.advance(1000);
    expect(received()).toEqual(["🏆", "🏆", "🏆"]);
  });

  it("keeps what was told when the screen sends a message", () => {
    const player = crowdAt(5);
    player.takeOver();
    player.act("phone.close");
    player.advance(1000);
    player.act("screen.sendAll");
    expect(onScreen(player)).toEqual([
      "remote.disconnect 0",
      "sendAll() undefined",
    ]);
  });

  it("still sends to all once the first phone has left", () => {
    const player = crowdAt(5);
    player.takeOver();
    player.act("phone.close");
    player.advance(1000);
    expect(player.can("screen.sendTo", 0)).toBe(false);
    expect(player.can("screen.sendTo", 1)).toBe(true);
    expect(player.can("screen.sendAll")).toBe(true);
  });

  it("keeps the score and the id of a phone that reloads", () => {
    const player = crowdAt(5);
    const before = scores(player);
    const { id } = player.simulation.state.phone;
    player.takeOver();
    player.act("phone.reload");
    player.advance(9000);
    expect(player.simulation.state.phone).toMatchObject({
      id,
      everConnected: true,
    });
    expect(scores(player)).toEqual(before);
  });

  it("starts the score of a new tab from nothing, as its id is new", () => {
    const player = crowdAt(5);
    const [fox, panda, frog] = scores(player);
    const { state } = player.simulation;
    const { id } = state.phone;
    const title = () => explain(state, 0).title;
    player.takeOver();
    player.act("phone.close");
    player.advance(5000);
    player.act("phone.open");
    player.advance(9000);
    expect(fox).toBeGreaterThan(0);
    expect(state.phone.id).not.toBe(id);
    expect(scores(player)).toEqual([0, panda, frog]);
    expect(title()).toBe("A new tab, so a new player");
    player.press();
    expect(title()).toBe("🦊 has its own link to the screen");
  });

  it("tells every message as it is sent in code", () => {
    const player = crowdAt(5);
    player.takeOver();
    const sent = () =>
      player.told.map(({ seat, entry }) => [seat, entry.name, entry.detail]);
    player.press(2);
    expect(sent()).toEqual([[2, "send()", '{ type: "increment" }']]);
    player.advance(50);
    player.act("screen.sendTo", 1);
    expect(sent().at(-1)).toEqual([1, "sendTo()", '"b90d", { emoji: "🏆" }']);
  });

  it("skips to what the application hears, or to every step inside", () => {
    const skipped = (inside: boolean) => {
      const player = new Player(FREE_PLAY, 0, inside);
      player.act("phone.open");
      player.skip();
      return player.log.at(-1)!.kind;
    };
    expect(skipped(true)).toBe("inside");
    expect(skipped(false)).not.toBe("inside");
  });
});
