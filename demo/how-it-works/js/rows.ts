import { namePhone } from "./explain";
import type { Player, Told } from "./player";
import { PLAYERS } from "./scene";
import type { Layer, LogEntry } from "./simulation";

/** A line under the scene, and the layer that does what it says. */
export interface Row {
  key: string | number;
  layer: Layer;
  text: string;
}

const SIDES: Partial<Record<LogEntry["side"], string>> = {
  master: "🖥️",
  remote: "📱",
  server: "🔌",
};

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
  const words = [
    describeName(entry),
    native && `← ${native}`,
    detail && `(${detail})`,
  ]
    .filter(Boolean)
    .join(" ");
  return `${icon} ${isCrowd ? namePhone(words, seat) : words}`;
}

/** The log as rows, with a count for what is repeated in a row. */
export function rowsOf({ told, isCrowd }: Player): Row[] {
  const rows: (Row & { times: number })[] = [];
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
