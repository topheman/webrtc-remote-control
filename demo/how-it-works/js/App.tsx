import { useState } from "react";

import LetterDialog from "./LetterDialog";
import Menu from "./Menu";
import PlayerPage from "./PlayerPage";
import type { Envelope } from "./simulation";
import { useGame } from "./useGame";

/** The menu, or the story named in the address. */
export default function App() {
  const [read, setRead] = useState<{
    letter: Envelope;
    letters: Envelope[];
  } | null>(null);
  const game = useGame(read !== null);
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
