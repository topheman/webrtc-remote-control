import { expect, it } from "vite-plus/test";

import { Player } from "./player";
import { STORIES, WEBRTC_STORIES } from "./stories";

const ALL = [...STORIES, ...WEBRTC_STORIES];
import { VANILLA } from "./vanilla";

it.each(ALL)("$id: the table knows what is behind each event", (story) => {
  const player = new Player(story);
  do {
    player.advance(Infinity);
    const unknown = player.log.filter(
      ({ kind, name, native }) =>
        (kind === "event" || kind === "call") &&
        !VANILLA.some(
          (row) => row.name === name && row.natives.includes(native!),
        ),
    );
    expect(unknown).toEqual([]);
  } while (player.next());
});
