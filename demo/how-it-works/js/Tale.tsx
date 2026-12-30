import type { RefObject } from "react";

import { explain, explainApp, explainInside } from "./explain";
import type { Player } from "./player";
import type { Layer, LogEntry } from "./simulation";
import WithCode from "./WithCode";

const LAYER_NAMES: Record<Layer, string> = {
  browser: "Browser",
  peerjs: "PeerJS",
  library: "Library",
};

const SIDES: Partial<Record<LogEntry["side"], string>> = {
  master: "🖥️",
  remote: "📱",
  server: "🔌",
};

interface Caption {
  title: string;
  text?: string;
  rows: { key: string | number; layer: Layer; text: string }[];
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

function describeEntry({ side, kind, name, detail, native }: LogEntry): string {
  return [
    SIDES[side],
    kind === "error" ? `${name} error` : name,
    native && `← ${native}`,
    detail && `(${detail})`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** What the scene says by itself, when the visitor is in command. */
function captionOfScene({ simulation, log, inside, isCrowd }: Player): Caption {
  const { state } = simulation;
  const { mood, title, text } = explain(state, isCrowd);
  if (!inside && state.app.away && state.app.pressed > 0) {
    const words = `This app ${explainApp(state)}`;
    return { title, text: words, rows: [], app: true };
  }
  const rows = inside
    ? log.flatMap((entry) =>
        entry.layer
          ? [{ key: entry.id, layer: entry.layer, text: describeEntry(entry) }]
          : [],
      )
    : [];
  // When something is broken, how to repair it matters more than the details.
  if (mood === "bad") {
    return { title, text, rows: rows.slice(-1), app: false };
  }
  return {
    title,
    text:
      rows.length > 0 ? undefined : (inside && explainInside(state)) || text,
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
            {rows.map(({ key, layer, text: line }) => (
              <li key={key}>
                <b data-layer={layer}>{LAYER_NAMES[layer]}</b>
                <span>
                  <WithCode text={line} />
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
