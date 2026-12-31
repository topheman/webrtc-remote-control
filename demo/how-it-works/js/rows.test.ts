import { describe, expect, it } from "vite-plus/test";

import { explain, explainInside } from "./explain";
import { Player } from "./player";
import { rowsOf } from "./rows";
import { STORIES } from "./stories";

/** Three phones linked to the screen, under the command of the visitor. */
function freeCrowd(): Player {
  const story = STORIES.find(({ id }) => id === "crowd")!;
  const player = new Player(story, story.beats.length - 1, true);
  player.advance(Infinity);
  player.takeOver();
  return player;
}

const linesOf = (player: Player) => rowsOf(player).map(({ text }) => text);

describe("rows", () => {
  it("should name the phone that a signal goes to, among several", () => {
    const player = freeCrowd();
    player.seat = 1;
    player.act("phone.reload");
    player.advance(20_000);
    const lines = linesOf(player);
    expect(lines).toContain("🖥️ sends ANSWER to 🐼");
    expect(lines.join()).not.toContain("the phone");
  });

  it("should count what is repeated in a row", () => {
    const player = freeCrowd();
    player.act("phone.reload");
    player.advance(20_000);
    player.act("network.off");
    player.act("network.on");
    player.act("message.send");
    player.act("message.send");
    expect(linesOf(player)).toEqual(['🦊 `send({ type: "increment" })` ×2']);
  });
});

describe("the phone the visitor commands", () => {
  it("should be the one they choose, while the others do not move", () => {
    const player = freeCrowd();
    player.seat = 1;
    player.act("phone.close");
    expect(player.simulations.map(({ state }) => state.phone.page)).toEqual([
      "visible",
      "absent",
      "visible",
    ]);
    expect(player.can("phone.open")).toBe(true);
    player.seat = 2;
    expect(player.can("phone.open")).toBe(false);
  });

  it("should go by its player in the explanations", () => {
    const player = freeCrowd();
    player.seat = 1;
    player.act("phone.lock");
    const { state } = player.simulations[1]!;
    expect(explain(state, 1).title).toBe("Zzz… 🐼 is asleep");
    expect(explain(state).title).toBe("Zzz… the phone is asleep");
  });

  it("should go by its player under the hood", () => {
    const player = freeCrowd();
    player.seat = 1;
    player.act("phone.reload");
    const told: string[] = [];
    for (let time = 0; time < 5000; time += 50) {
      player.advance(50);
      told.push(explainInside(player.simulations[1]!.state, 1));
    }
    expect(told.join()).toContain("🐼 sends an SDP offer");
    expect(told.join()).not.toMatch(/the phone sends/i);
  });
});
