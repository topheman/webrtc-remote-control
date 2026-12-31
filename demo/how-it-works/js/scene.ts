import { PUBLIC_ADDRESSES } from "./envelopes";
import type { Bubble } from "./player";
import { failedWays, TIMING } from "./simulation";
import type {
  Network,
  Packet,
  Signal,
  SignalKind,
  Simulation,
  State,
  StunQuestion,
} from "./simulation";

/** A place on the stage, in % of its size. */
export type Point = readonly [x: number, y: number];

/** What is written on each signal: in plain words, then under the hood. */
export const SIGNAL_LABELS: Record<SignalKind, readonly [string, string]> = {
  register: ["👋 My id", "👋 Register"],
  open: ["👍 OK", "👍 OPEN"],
  offer: ["✉️ Invitation", "✉️ SDP offer"],
  answer: ["💌 Yes!", "💌 SDP answer"],
  candidate: ["📍 Address", "📍 ICE candidates"],
  expire: ["⌛ Nobody", "⌛ EXPIRE"],
};

type Lines = Record<"phone" | "screen", { page: Point; server: Point }>;

/** The visible part of each line to the server. */
const LINES: Lines = {
  phone: { page: [70, 50], server: [54, 20] },
  screen: { page: [35, 50], server: [46, 20] },
};

/** Where a message starts and ends: from the +1 button to inside the screen. */
const MESSAGE_PATH: { from: Point; to: Point } = {
  from: [81, 74],
  to: [46, 74],
};

/** Where the relay stands, between the two devices and under the server. */
export const RELAY: Point = [58.5, 46];

/** What a network looks like around the phone. */
export const NETWORKS: Record<Network, string> = {
  wifi: "🛜 Wi-Fi",
  mobile: "📡 5G",
  blocked: "🏢 Office",
};

/**
 * The ways a browser tries, from the one it prefers to its last resort: in
 * plain words, by the type of their candidates, and while it is tried.
 */
export const WAYS: readonly { label: string; type: string; trial: string }[] = [
  { label: "🏠 Same network", type: "🏠 host", trial: "🏠 Same network" },
  { label: "🌍 Internet", type: "🌍 srflx (STUN)", trial: "🌍 STUN address" },
  {
    label: "🔁 TURN relay",
    type: "🔁 relay (TURN)",
    trial: "🔁 TURN server",
  },
];

/** The way being tried `ahead` ms after the last tick, by its index in `WAYS`. */
export function currentTrial(
  { phone }: State,
  ahead = 0,
): { index: number; failed: boolean } | null {
  const checkingFor = phone.exchange?.checkingFor ?? null;
  if (checkingFor === null) {
    return null;
  }
  const tries = (checkingFor + ahead) / TIMING.wayFails;
  const last = failedWays(phone.network);
  const index = Math.min(last, Math.floor(tries));
  return { index, failed: index < last && tries - index > 0.6 };
}

/** What became of each way, in the order of `WAYS`. */
export function triedWays(
  state: State,
  ahead = 0,
): ("works" | "fails" | "trying" | "unknown")[] {
  const trial = currentTrial(state, ahead);
  const linked = linkState(state) === "connected";
  const current = linked
    ? failedWays(state.phone.conn!.network)
    : (trial?.index ?? -1);
  return WAYS.map((_, index) => {
    if (index !== current) {
      return index < current ? "fails" : "unknown";
    }
    return linked ? "works" : trial?.failed ? "fails" : "trying";
  });
}

const between = (start: Point, end: Point, ratio: number): Point => [
  start[0] + (end[0] - start[0]) * ratio,
  start[1] + (end[1] - start[1]) * ratio,
];

/** Where a signal is, `ahead` ms after the last tick. */
export function signalPosition(
  signal: Signal,
  ahead: number,
  lines = LINES,
): Point {
  const { from, to, duration, lostFor } = signal;
  const elapsed = signal.elapsed + (lostFor === null ? ahead : 0);
  const progress = Math.min(1, Math.max(0, elapsed / duration));
  if (from === "server") {
    const line = lines[to as "phone" | "screen"];
    return between(line.server, line.page, progress);
  }
  if (to === "server") {
    return between(lines[from].page, lines[from].server, progress);
  }
  return progress < 0.5
    ? between(lines[from].page, lines[from].server, progress * 2)
    : between(lines[to].server, lines[to].page, progress * 2 - 1);
}

/** The visible part of the way to the STUN server, from each side. */
const STUN_LINES: typeof LINES = {
  phone: { page: [81, 50], server: [82, 22] },
  screen: { page: [38, 58], server: [74, 22] },
};

/**
 * Where a question to the STUN server is, `ahead` ms after the last tick, and
 * what is written on it. The reply takes longer than the question, to be read.
 */
export function describeQuestion(
  { from, network, elapsed }: StunQuestion,
  ahead: number,
): { label: string; position: Point } {
  const progress = Math.min(1, (elapsed + ahead) / TIMING.stun);
  const { page, server } = STUN_LINES[from];
  return progress < 1 / 3
    ? { label: "❓ My address?", position: between(page, server, progress * 3) }
    : {
        label: `🌍 ${PUBLIC_ADDRESSES[network]}`,
        position: between(server, page, (progress * 3 - 1) / 2),
      };
}

/** Where something is on a way with one stop, at its middle. */
function through(stop: Point, progress: number): Point {
  const { from, to } = MESSAGE_PATH;
  const ratio = Math.min(1, Math.max(0, progress));
  return ratio < 0.5
    ? between(from, stop, ratio * 2)
    : between(stop, to, ratio * 2 - 1);
}

/** How far a message is, `ahead` ms after the last tick. One that waits stays still. */
export function messageProgress(
  { carries }: Simulation,
  { progress, lostFor }: Packet,
  ahead: number,
): number {
  const moves = carries && lostFor === null;
  return progress + (moves ? ahead / TIMING.message : 0);
}

/** Where a message is, on the way that the network of its connection allows. */
export function messagePosition(
  progress: number,
  network: Network,
  isReply = false,
): Point {
  return through(
    network === "blocked" ? RELAY : [63.5, 74],
    isReply ? 1 - progress : progress,
  );
}

/** Who holds each phone, when several share the screen. */
export const PLAYERS = [
  { avatar: "🦊", name: "Fox" },
  { avatar: "🐼", name: "Panda" },
  { avatar: "🐸", name: "Frog" },
] as const;

/** The middle of each phone, from top to bottom, when there are several. */
export const seatY = (seat: number): number => 18 + seat * 32;

/** The lines to the server, for one phone among several. */
export const seatLines = (seat: number): Lines => ({
  phone: { page: [66, seatY(seat)], server: [48, 14] },
  screen: { page: [25, 50], server: [36, 20] },
});

/** Where a message is, between one phone among several and the screen. */
export function seatMessagePosition(
  seat: number,
  progress: number,
  isReply: boolean,
): Point {
  const phone: Point = [80, seatY(seat)];
  const screen: Point = [38, 74];
  const ratio = Math.min(1, Math.max(0, progress));
  return isReply
    ? between(screen, phone, ratio)
    : between(phone, screen, ratio);
}

/** What the direct link looks like, which neither side knows as a whole. */
export function linkState({ phone, screen }: State): string {
  const { conn } = phone;
  if (conn) {
    const entry = screen.remotes.find(({ id }) => id === phone.id);
    if (conn.ice !== "connected" || (entry && entry.ice !== "connected")) {
      return "interrupted";
    }
    return phone.online &&
      phone.page === "visible" &&
      !conn.dead &&
      conn.network === phone.network
      ? "connected"
      : "silent";
  }
  return phone.page === "visible" && phone.loop ? "searching" : "none";
}

/** Whether the direct link is still there, with nothing getting through. */
export function isUnanswered(state: State): boolean {
  return ["silent", "interrupted"].includes(linkState(state));
}

/** What is written on the phone when there is no button to press. */
export function phoneMessage({ phone }: State): string {
  switch (phone.page) {
    case "absent":
      return "📷";
    case "loading":
      return "Loading…";
    case "locked":
      return "🔒 zzz";
    case "visible":
      if (phone.conn) {
        return "";
      }
      if (phone.unavailable) {
        return "Not found";
      }
      return phone.everConnected && phone.loop
        ? `Retry ${phone.loop.attempt + 1}`
        : "Connecting…";
  }
}

const TONES: Record<string, string> = {
  "remote.connect": "good",
  "remote.reconnect": "good",
  "remote.resumed": "good",
  "bindConnection()": "good",
  "sendAll()": "good",
  "sendTo()": "good",
  "remote.interrupted": "warn",
  "remote.reconnecting": "warn",
};

/** The words and the colour of a bubble. */
export function describeBubble({ kind, name, times, side, seat }: Bubble) {
  // The phones show who they are, the screen says whom it is about.
  const who =
    side === "master" && seat !== undefined ? ` ${PLAYERS[seat]!.avatar}` : "";
  const label =
    (kind === "error"
      ? `error: ${name}`
      : kind === "call"
        ? `${name} ✓`
        : name) + who;
  return {
    label: times > 1 ? `${label} ×${times}` : label,
    tone: TONES[name] ?? "bad",
  };
}

/** The path of a made-up QR code: the three corners of a real one, and noise. */
export function qrCodePath(): string {
  let squares = "";
  for (let y = 0; y < 11; y += 1) {
    for (let x = 0; x < 11; x += 1) {
      const cornerX = x < 3 ? x : x > 7 ? x - 8 : null;
      const cornerY = y < 3 ? y : y > 7 ? y - 8 : null;
      const inCorner =
        cornerX !== null && cornerY !== null && !(x > 7 && y > 7);
      const filled = inCorner
        ? !(cornerX === 1 && cornerY === 1)
        : (x * 7 + y * 5 + x * y) % 3 === 0;
      squares += filled ? `M${x} ${y}h1v1h-1z` : "";
    }
  }
  return squares;
}
