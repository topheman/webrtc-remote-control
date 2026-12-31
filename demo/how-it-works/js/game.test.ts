import { describe, expect, it } from "vite-plus/test";

import { Game, readingTime } from "./game";
import type { Action } from "./simulation";

const memory = (): Pick<Storage, "getItem" | "setItem"> => {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
};

const opened = (id: string, storage = memory()) => {
  const game = new Game(storage);
  game.open(id);
  return game;
};

describe("Game", () => {
  it("opens the menu for an unknown address", () => {
    expect(opened("meet").player?.story.id).toBe("meet");
    expect(opened("nowhere").player).toBeNull();
  });

  it("returns to the beat the visitor left to take over", () => {
    const game = opened("server");
    game.goForward();
    game.takeOver();
    expect(game.player!.free).toBe(true);
    expect(game.origin?.story.id).toBe("server");

    game.act("screen.reload");
    game.open("server");
    const { story, index, done, simulation } = game.player!;
    expect([story.id, index, done]).toEqual(["server", 1, true]);
    expect(simulation.state.screen.count).toBe(3);
    expect(game.origin).toBeNull();
  });

  it("opens a story at a step, the last one when there are fewer", () => {
    const at = (id: string, index?: number) => {
      const game = new Game(memory());
      game.open(id, { index });
      return [game.player!.index, game.player!.done];
    };
    expect(at("tunnel")).toEqual([0, false]);
    expect(at("tunnel", 2)).toEqual([2, false]);
    expect(at("tunnel", 98)).toEqual([3, false]);
  });

  it("plays another step than the one left to take over, when asked to", () => {
    const game = opened("server");
    game.goForward();
    game.takeOver();
    game.open("server", { index: 0 });
    expect([game.player!.index, game.player!.done]).toEqual([0, false]);
  });

  it("gives each story taken over an address that leads back to its scene", () => {
    const game = opened("crowd");
    while (game.goForward());
    game.takeOver();
    expect(game.address).toBe("#crowd/play");

    const later = new Game(memory());
    later.open("crowd", { takenOver: true });
    const { free, simulations } = later.player!;
    expect(free).toBe(true);
    expect(simulations.map(({ state }) => state.phone.conn !== null)).toEqual([
      true,
      true,
      true,
    ]);
    expect(later.origin?.story.id).toBe("crowd");
    expect(later.address).toBe("#crowd/play");
    expect(opened("play").address).toBe("#play");
  });

  it("starts over from the scene taken over, or from nothing", () => {
    const game = new Game(memory());
    game.open("crowd", { takenOver: true });
    game.act("phone.close");
    game.startOver();
    expect(game.player!.free).toBe(true);
    expect(game.player!.simulations).toHaveLength(3);
    expect(game.player!.simulation.state.phone.conn).not.toBeNull();

    const alone = opened("play");
    alone.act("phone.open");
    alone.startOver();
    expect(alone.player!.simulation.state.phone.page).toBe("absent");
  });

  it("starts another story from its beginning", () => {
    const game = opened("server");
    game.goForward();
    game.takeOver();
    game.open("");
    game.open("server");
    expect([game.player!.index, game.player!.done]).toEqual([0, false]);
  });

  it("plays real time at the pace of the beat", () => {
    const game = opened("tunnel");
    expect(game.player!.pace).toBe(2);
    game.advance(60);
    expect(game.player!.elapsed).toBe(100);
    expect(game.ahead).toBe(20);
  });

  it("remembers the stories seen, the level and the events found", () => {
    const storage = memory();
    const game = opened("blip", storage);
    game.chooseLevel(true);
    while (game.goForward());
    expect(game.done).toEqual(new Set(["blip"]));

    game.open("play");
    const act = (action: Action) => game.act(action);
    act("phone.open");
    for (let elapsed = 0; elapsed < 30_000; elapsed += 50) {
      game.advance(50);
    }
    act("phone.close");
    const later = new Game(storage);
    expect(later.inside).toBe(true);
    expect(later.done).toEqual(new Set(["blip"]));
    expect(later.found).toEqual(
      new Set(["master:remote.connect", "master:remote.disconnect"]),
    );
  });

  it("does not count the events of the stories as found", () => {
    const game = opened("pocket");
    while (game.goForward());
    expect(game.found.size).toBe(0);
  });

  const wait = (game: Game, ms: number) => {
    for (let elapsed = 0; elapsed < ms; elapsed += 50) {
      game.advance(50);
    }
  };

  it("stops after each beat, unless asked to play them all", () => {
    const game = opened("pocket");
    wait(game, 60_000);
    expect(game.player!.index).toBe(0);
    game.togglePlay();
    wait(game, 100);
    expect(game.player!.index).toBe(1);
    wait(game, 60_000);
    expect([game.player!.index, game.ended]).toEqual([2, true]);
    expect(game.done).toEqual(new Set(["pocket"]));
  });

  it("leaves the time to read before the next beat", () => {
    const game = opened("meet");
    game.togglePlay();
    game.show(game.player!.story);
    const { beat } = game.player!;
    wait(game, readingTime(beat, false) - 100);
    expect(game.player!.index).toBe(0);
    wait(game, 200);
    expect(game.player!.index).toBe(1);
    expect(readingTime(beat, true)).toBeGreaterThan(readingTime(beat, false));
    for (const inside of [false, true]) {
      expect(readingTime({ ...beat, lesson: "One more line." }, inside)).toBe(
        readingTime(beat, inside) + 900,
      );
    }
  });

  it("freezes in the middle of a beat, then goes on from there", () => {
    const game = opened("server");
    game.togglePlay();
    wait(game, 300);
    game.togglePlay();
    wait(game, 5000);
    expect([game.player!.elapsed, game.paused]).toEqual([300, true]);
    game.press();
    expect(game.player!.simulation.state.packets).toEqual([]);
    game.togglePlay();
    wait(game, 300);
    expect(game.player!.elapsed).toBe(600);
  });

  it("delivers what the visitor presses once a beat is over", () => {
    const game = opened("meet");
    while (game.goForward());
    const { state } = game.player!.simulation;
    const { now } = state;
    wait(game, 1000);
    const count = state.screen.count;
    game.press();
    wait(game, 1000);
    expect(state.screen.count).toBe(count + 1);
    expect(state.now).toBe(now);
  });

  it("has no +1 to press in a story while the link is down", () => {
    const game = opened("tunnel");
    expect(game.player!.canPress()).toBe(true);
    game.goForward();
    expect(game.player!.canPress()).toBe(false);
    game.press();
    expect(game.player!.simulation.state.packets).toEqual([]);
  });

  it("lets the visitor cut the server once, and still press +1", () => {
    const game = opened("meet");
    expect(game.player!.canUnplug).toBe(false);
    while (game.goForward());
    game.player!.advance(Infinity);
    const { simulation } = game.player!;
    const { count } = simulation.state.screen;
    game.unplug();
    expect(simulation.state.server.up).toBe(false);
    expect(game.player!.canUnplug).toBe(false);
    game.player!.press();
    simulation.deliver(1000);
    expect(simulation.state.screen.count).toBe(count + 1);
  });

  it("leads to the next story, but from one about WebRTC to the menu", () => {
    expect(opened("meet").nextStory?.id).toBe("blip");
    const aside = opened("ways");
    expect(aside.player!.story.id).toBe("ways");
    expect(aside.nextStory).toBeUndefined();
  });

  it("opens the networks under the hood, without changing the level elsewhere", () => {
    const storage = memory();
    const game = opened("ways", storage);
    expect([game.inside, game.player!.inside]).toEqual([true, true]);
    game.open("");
    expect(game.inside).toBe(false);
    game.open("ways");
    game.open("meet");
    expect(game.player!.inside).toBe(false);
    expect(new Game(storage).inside).toBe(false);
  });

  it("keeps the level chosen in the networks on the way back from free play", () => {
    const game = opened("ways");
    game.chooseLevel(false);
    game.takeOver();
    game.open("ways");
    expect([game.inside, game.player!.inside]).toEqual([false, false]);
  });
});
