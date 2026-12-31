import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";

import { formatAddress, formatTakenOver } from "./address";
import Controls from "./Controls";
import Crowd from "./Crowd";
import { openEnvelope } from "./envelopes";
import { EVENT_COUNT } from "./game";
import type { Game } from "./game";
import LevelChoice from "./LevelChoice";
import type { Player } from "./player";
import type { Envelope } from "./simulation";
import Stage from "./Stage";
import StartOver from "./StartOver";
import Tale from "./Tale";
import { isBubbleOpen } from "./WithCode";

function Progress({ game, player }: { game: Game; player: Player }) {
  const { story, index, elapsed, beat } = player;
  return (
    <ol
      className="progress"
      aria-label="Steps"
      style={{ "--elapsed": elapsed / beat.duration } as CSSProperties}
    >
      {story.beats.map(({ title }, step) => (
        <li key={title}>
          <button
            type="button"
            aria-label={`Step ${step + 1}: ${title}`}
            aria-current={step === index ? "step" : undefined}
            data-state={
              step < index ? "past" : step === index ? "current" : "future"
            }
            onClick={() => game.show(story, step)}
          />
        </li>
      ))}
    </ol>
  );
}

interface EndOfStoryProps {
  game: Game;
  onTakeOver: () => void;
}

/** What to do once a story is over, in place of playing its steps. */
function EndOfStory({ game, onTakeOver }: EndOfStoryProps) {
  const { nextStory } = game;
  return (
    <>
      <button type="button" onClick={onTakeOver}>
        🎮 Your turn
      </button>
      <a className="next-story" href={`#${nextStory?.id ?? ""}`}>
        {nextStory ? (
          <>
            <small>Next story</small>
            <b>
              {nextStory.icon} {nextStory.title}
            </b>
          </>
        ) : (
          <b>All stories</b>
        )}
      </a>
    </>
  );
}

export interface PlayerPageProps {
  game: Game;
  player: Player;
  /** Whether a dialog is open: the keyboard is not for the story then. */
  paused: boolean;
  onRead: (letter: Envelope, letters: Envelope[]) => void;
}

/** A story, or free play. It fills the window exactly: nothing to scroll. */
export default function PlayerPage({
  game,
  player,
  paused,
  onRead,
}: PlayerPageProps) {
  const { story, free, done, isLast, index } = player;
  const { inside, origin, visit, ended } = game;
  const title = useRef<HTMLHeadingElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const exit = origin ? formatAddress(origin.story.id, origin.index) : "#";
  const { letter, letters } = player;
  const ready = done && !game.auto;

  const takeOver = () => {
    history.pushState(null, "", formatTakenOver(story.id));
    game.takeOver();
  };

  useEffect(() => {
    const menuTitle = document.title;
    document.title = `${story.title} - ${menuTitle}`;
    return () => {
      document.title = menuTitle;
    };
  }, [story]);

  useEffect(() => {
    (next.current ?? title.current)?.focus({ preventScroll: true });
  }, [visit]);

  // The step buttons and those of the end replace each other, focus included.
  useEffect(() => {
    if (document.activeElement === document.body) {
      (next.current ?? title.current)?.focus({ preventScroll: true });
    }
  }, [ended]);

  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (paused || isBubbleOpen() || event.defaultPrevented) {
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      if (event.key === "ArrowRight") {
        game.goForward();
      } else if (event.key === "ArrowLeft") {
        game.goBack();
      } else if (event.key === "Escape") {
        // Left to the browser, the key also takes Safari out of full screen.
        event.preventDefault();
        location.hash = exit;
      }
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  });

  return (
    <main
      className="player"
      data-testid="player"
      data-mode={free ? "free" : "story"}
      data-state={done ? "done" : "playing"}
    >
      <header>
        <a href={exit} className="back">
          &larr; {origin ? "Back to story" : "Stories"}
        </a>
        <h1>
          {story.icon} {story.title}
        </h1>
        <LevelChoice game={game} />
        {free ? (
          <p className="found">
            {game.found.size === EVENT_COUNT
              ? `🏆 All ${EVENT_COUNT} events!`
              : `🔎 ${game.found.size} of ${EVENT_COUNT} events`}
          </p>
        ) : (
          <Progress game={game} player={player} />
        )}
        <div className="tools">
          {free && player.isWaiting && (
            <button type="button" className="skip" onClick={() => game.skip()}>
              ⏭ Skip
            </button>
          )}
          {inside && letter && (
            <button type="button" onClick={() => onRead(letter, letters)}>
              🔍 {letters.map((sent) => openEnvelope(sent).title).join(" + ")}
            </button>
          )}
          {!inside && !free && isLast && done && (
            <button
              type="button"
              onClick={() => {
                game.chooseLevel(true);
                game.show(story);
              }}
            >
              🔬 Replay under the hood
            </button>
          )}
        </div>
      </header>

      {player.isCrowd ? (
        <Crowd game={game} player={player} />
      ) : (
        <Stage
          player={player}
          ahead={game.ahead}
          canPress={player.canPress() && !game.paused}
          invites={game.ended && !game.pressed}
          onPress={() => game.press()}
          onUnplug={() => game.unplug()}
        />
      )}
      <Tale player={player} titleRef={title} />

      {free ? (
        <Controls
          game={game}
          player={player}
          onRestart={() => game.startOver()}
        />
      ) : (
        <footer className="steps">
          <StartOver onClick={() => game.show(story)} />
          <button
            type="button"
            aria-label="Back"
            title="Previous step"
            disabled={index === 0}
            onClick={() => game.goBack()}
          >
            &larr; <span className="wide">Back</span>
          </button>
          {game.ended ? (
            <EndOfStory game={game} onTakeOver={takeOver} />
          ) : (
            <>
              <button type="button" onClick={() => game.togglePlay()}>
                {game.auto
                  ? "⏸ Pause"
                  : game.paused
                    ? "▶ Resume"
                    : "▶ Play all"}
              </button>
              <button
                type="button"
                className="main next"
                ref={next}
                data-ready={ready || undefined}
                style={
                  {
                    "--elapsed": player.elapsed / player.beat.duration,
                  } as CSSProperties
                }
                onClick={({ detail }) => {
                  // The rest of a double or triple click would skip steps unseen.
                  if (detail <= 1) {
                    game.goForward();
                  }
                }}
              >
                {isLast ? (
                  "⏭ Skip to end"
                ) : !ready ? (
                  "⏭ Skip step"
                ) : (
                  <>
                    Next step <span className="arrow">→</span>
                  </>
                )}
              </button>
            </>
          )}
        </footer>
      )}
    </main>
  );
}
