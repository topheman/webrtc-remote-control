import { useEffect, useState, useSyncExternalStore } from "react";

import { Game } from "./game";

/** The id of the story in the address, empty for the menu. */
const readAddress = () => location.hash.slice(1);

/** The game of this page: it follows the address, and its clock runs unless `paused`. */
export function useGame(paused: boolean): Game {
  const [game] = useState(() => {
    const created = new Game(sessionStorage);
    created.open(readAddress());
    return created;
  });
  useSyncExternalStore(game.subscribe, game.getVersion);

  useEffect(() => {
    const follow = () => {
      game.open(readAddress());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [game]);

  useEffect(() => {
    if (paused) {
      return undefined;
    }
    let last = performance.now();
    let request = requestAnimationFrame(function frame(now) {
      // A hidden tab gets no frames: what it missed is dropped, not replayed.
      game.advance(Math.min(Math.max(now - last, 0), 100));
      last = now;
      request = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(request);
  }, [game, paused]);

  return game;
}
