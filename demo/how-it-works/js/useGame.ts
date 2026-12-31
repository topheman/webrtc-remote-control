import { useEffect, useState, useSyncExternalStore } from "react";

import { parseAddress } from "./address";
import { Game } from "./game";
import { isBubbleOpen } from "./WithCode";

/** Opens the story and the step in the address of the page, or the menu. */
function followAddress(game: Game) {
  const { id, ...place } = parseAddress(location.hash);
  game.open(id, place);
}

/** The game of this page: it follows the address, and its clock runs unless `paused` or a bubble is open. */
export function useGame(paused: boolean): Game {
  const [game] = useState(() => {
    const created = new Game(sessionStorage);
    followAddress(created);
    return created;
  });
  useSyncExternalStore(game.subscribe, game.getVersion);

  useEffect(() => {
    const follow = () => {
      followAddress(game);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [game]);

  // Only when the step changes: a link just clicked must not be overwritten.
  const { address } = game;
  useEffect(() => {
    if (address && location.hash !== address) {
      history.replaceState(null, "", address);
    }
  }, [address]);

  useEffect(() => {
    if (paused) {
      return undefined;
    }
    let last = performance.now();
    let request = requestAnimationFrame(function frame(now) {
      // A hidden tab gets no frames: what it missed is dropped, not replayed.
      if (!isBubbleOpen()) {
        game.advance(Math.min(Math.max(now - last, 0), 100));
      }
      last = now;
      request = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(request);
  }, [game, paused]);

  return game;
}
