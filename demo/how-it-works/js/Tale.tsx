import type { RefObject } from "react";

import { explain, explainApp, explainInside } from "./explain";
import type { Player } from "./player";
import { rowsOf } from "./rows";
import type { Row } from "./rows";
import WithCode, { LAYER_NAMES } from "./WithCode";

interface Caption {
  title: string;
  text?: string;
  rows: Row[];
  lesson?: string;
  /** Whether it is about the application rather than the library. */
  app: boolean;
}

/** What the current beat says, at the level the visitor chose. */
function captionOfBeat({ beat, inside }: Player): Caption {
  const { title, text, lesson, app = false } = beat;
  return inside
    ? {
        title,
        rows: beat.inside.map(([layer, line]) => ({
          key: `${layer} ${line}`,
          layer,
          text: line,
        })),
        lesson,
        app,
      }
    : { title, text, rows: [], lesson, app };
}

/** What the scene says by itself, when the visitor is in command. */
function captionOfScene(player: Player): Caption {
  const { inside, isCrowd, seat } = player;
  const { state } = player.simulations[seat]!;
  const who = isCrowd ? seat : undefined;
  const { mood, title, text } = explain(state, who);
  if (!inside && state.app.away && state.app.pressed > 0) {
    const words = `This app ${explainApp(state)}`;
    return { title, text: words, rows: [], app: true };
  }
  const rows = inside ? rowsOf(player) : [];
  // When something is broken, how to repair it matters more than the details.
  if (mood === "bad") {
    return { title, text, rows: rows.slice(-1), app: false };
  }
  return {
    title,
    text:
      rows.length > 0
        ? undefined
        : (inside && explainInside(state, who)) || text,
    rows: rows.slice(-3),
    app: false,
  };
}

export interface TaleProps {
  player: Player;
  titleRef: RefObject<HTMLHeadingElement | null>;
}

/** Says what is going on, under the scene. */
export default function Tale({ player, titleRef }: TaleProps) {
  const { free } = player;
  const { title, text, rows, lesson, app } = free
    ? captionOfScene(player)
    : captionOfBeat(player);
  return (
    // In free play the caption moves with the clock: only its title is read out.
    <section
      className="tale"
      data-testid="tale"
      aria-live={free ? "off" : "polite"}
    >
      <div>
        {app && <b className="app-tag">Your app, not the library</b>}
        <h2
          ref={titleRef}
          tabIndex={-1}
          aria-live={free ? "polite" : undefined}
        >
          {title}
        </h2>
        {text && (
          <p>
            <WithCode text={text} />
          </p>
        )}
        {rows.length > 0 && (
          <ul className="rows">
            {rows.map(({ key, layer, text: line }, index) => (
              <li key={key} data-layer={layer}>
                <b>{LAYER_NAMES[layer]}</b>
                <span>
                  <WithCode
                    text={line}
                    explained
                    before={rows
                      .slice(0, index)
                      .map((row) => row.text)
                      .join(" ")}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
        {lesson && (
          <p className="lesson">
            <WithCode text={lesson} />
          </p>
        )}
      </div>
    </section>
  );
}
