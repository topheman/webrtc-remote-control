import type { RefObject } from "react";

import { explain, explainApp, explainInside } from "./explain";
import type { Player, Told } from "./player";
import { PLAYERS } from "./scene";
import type { Layer, LogEntry } from "./simulation";
import WithCode, { LAYER_NAMES } from "./WithCode";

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

/** The name of an entry, as code when it is an event, an error or a state. */
function describeName({ kind, name }: LogEntry): string {
  if (kind === "error") {
    return `\`error.type: "${name}"\``;
  }
  const [property, state] = name.split(": ");
  if (state) {
    return `\`${property}: "${state}"\``;
  }
  return kind === "event" ? `\`${name}\`` : name;
}

/** One line about a log entry. A phone goes by its player in a crowd. */
function describeEntry({ seat, entry }: Told, isCrowd: boolean): string {
  const { side, name, detail, native } = entry;
  const icon =
    isCrowd && side === "remote" ? PLAYERS[seat]!.avatar : SIDES[side];
  if (/^send\w*\(\)$/.test(name)) {
    return `${icon} \`${name.slice(0, -1)}${detail})\``;
  }
  return [
    icon,
    describeName(entry),
    native && `← ${native}`,
    detail && `(${detail})`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** The log as rows, with a count for what is repeated in a row. */
function rowsOf({ told, isCrowd }: Player): Caption["rows"] {
  const rows: (Caption["rows"][number] & { times: number })[] = [];
  for (const { seat, entry } of told) {
    if (!entry.layer) {
      continue;
    }
    const text = describeEntry({ seat, entry }, isCrowd);
    const last = rows.at(-1);
    if (last?.text === text) {
      last.times += 1;
    } else {
      rows.push({ key: entry.id, layer: entry.layer, text, times: 1 });
    }
  }
  return rows.map(({ times, ...row }) =>
    times > 1 ? { ...row, text: `${row.text} ×${times}` } : row,
  );
}

/** What the scene says by itself, when the visitor is in command. */
function captionOfScene(player: Player): Caption {
  const { simulation, inside, isCrowd } = player;
  const { state } = simulation;
  const { mood, title, text } = explain(state, isCrowd);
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
