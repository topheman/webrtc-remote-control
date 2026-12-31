import { useEffect, useState } from "react";

import LetterDialog from "./LetterDialog";
import Menu from "./Menu";
import PlayerPage from "./PlayerPage";
import type { Envelope } from "./simulation";
import { useGame } from "./useGame";

/** Closes the bubble or the dialog that is open, if any. */
function closeOnEscape(event: KeyboardEvent) {
  const open = document.querySelector<HTMLElement>(
    "[popover]:popover-open, dialog[open]",
  );
  if (event.key !== "Escape" || !open) {
    return;
  }
  // Left to the browser, the key also takes Safari out of full screen.
  event.preventDefault();
  if (open instanceof HTMLDialogElement) {
    open.close();
  } else {
    open.hidePopover();
  }
}

/** The menu, or the story named in the address. */
export default function App() {
  const [read, setRead] = useState<{
    letter: Envelope;
    letters: Envelope[];
  } | null>(null);
  const game = useGame(read !== null);

  useEffect(() => {
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  return (
    <>
      {game.player ? (
        <PlayerPage
          game={game}
          player={game.player}
          paused={read !== null}
          onRead={(letter, letters) => setRead({ letter, letters })}
        />
      ) : (
        <Menu game={game} />
      )}
      {read && game.player && (
        <LetterDialog {...read} onClose={() => setRead(null)} />
      )}
    </>
  );
}
