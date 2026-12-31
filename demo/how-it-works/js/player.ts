import { linkState } from "./scene";
import { Simulation } from "./simulation";
import type { Action, Envelope, LogEntry, Native, State } from "./simulation";

import { FREE_PLAY } from "./stories";
import type { Beat, Story } from "./stories";

/** Simulated time per real time while messages cross the server, under the hood. */
const SIGNALING_PACE = 0.1;

/** What a side of the scene is told during a beat, repeats counted. */
export interface Bubble {
  side: "master" | "remote";
  kind: "event" | "error" | "call" | "send";
  name: string;
  times: number;
  /** What the browser fired just before, the last time. */
  native?: Native;
  /** The phone it is about, when there are several. */
  seat?: number;
}

/** A log entry, and the simulation it comes from. */
export interface Told {
  seat: number;
  entry: LogEntry;
}

/** Puts the logs of all phones in order, what they share told only once. */
function mergeLogs(logs: LogEntry[][]): Told[] {
  const told: Told[] = [];
  const shared = new Set<string>();
  logs.forEach((log, seat) => {
    const seen = new Set<string>();
    for (const entry of log) {
      const { at, side, name, detail, envelope } = entry;
      const key = [at, side, name, detail].join();
      if (side !== "remote" && !envelope?.exchange) {
        if (shared.has(key)) {
          continue;
        }
        seen.add(key);
      }
      told.push({ seat, entry });
    }
    seen.forEach((key) => shared.add(key));
  });
  return logs.length === 1
    ? told
    : told.sort((one, other) => one.entry.at - other.entry.at);
}

/** Whether a phone, or the screen because of it, is about to do something. */
function isWaiting({ phone, screen }: State): boolean {
  return (
    phone.page === "locked" ||
    (phone.conn !== null &&
      (!phone.online || phone.conn.network !== phone.network)) ||
    phone.conn?.ice === "disconnected" ||
    (phone.page === "visible" && phone.everConnected && phone.loop !== null) ||
    screen.remotes.some(({ id, ice }) => id !== phone.id && ice === "connected")
  );
}

/** Whether every phone is concerned by an action, rather than a single one. */
const isShared = (action: Action): boolean =>
  /^(screen|server)\./.test(action) && action !== "screen.sendTo";

/**
 * Plays a story beat by beat. Each beat stops the clock when it ends. Going
 * back replays the story from its start, which always gives the same scene.
 */
export class Player {
  story: Story;
  /** One per phone, by seat: each has its own link to the screen they share. */
  readonly simulations: Simulation[];
  /** Whether to tell what happens under the hood. The scene stays the same. */
  inside: boolean;
  index = 0;
  /** The phone that the visitor commands in free play. */
  seat = 0;
  elapsed = 0;
  /** Where the current turn starts in the log of each simulation. */
  #logStarts: number[] = [];

  constructor(story: Story, index = 0, inside = false) {
    this.story = story;
    this.inside = inside;
    this.simulations = [
      story.connected ? Simulation.connected() : new Simulation(story.ways),
    ];
    while (this.simulations.length < (story.phones ?? 1)) {
      this.simulations.push(new Simulation(false, this.simulations.length));
    }
    this.#enter(0);
    const target = Math.min(index, story.beats.length - 1);
    while (this.index < target && this.next());
  }

  /** The simulation of the first phone, the only one in most stories. */
  get simulation(): Simulation {
    return this.simulations[0]!;
  }

  /** Whether several phones share the screen. */
  get isCrowd(): boolean {
    return this.simulations.length > 1;
  }

  get beat(): Beat {
    return this.story.beats[this.index]!;
  }

  get done(): boolean {
    return this.elapsed >= this.beat.duration;
  }

  get isLast(): boolean {
    return this.index === this.story.beats.length - 1;
  }

  /** Whether the visitor is in command, rather than a story. */
  get free(): boolean {
    return this.story === FREE_PLAY;
  }

  /** Simulated time per real time, right now. */
  get pace(): number {
    const { pace = 1 } = this.beat;
    return this.inside && this.simulations.some(({ signaling }) => signaling)
      ? Math.min(pace, SIGNALING_PACE)
      : pace;
  }

  /** What has been logged since the beat started, or since the last action. */
  get log(): LogEntry[] {
    return this.told.map(({ entry }) => entry);
  }

  /** The same, with the phone each entry is about. */
  get told(): Told[] {
    return mergeLogs(
      this.simulations.map(({ state }, seat) =>
        state.log.slice(this.#logStarts[seat]),
      ),
    );
  }

  /** Whether a message is still on its way. */
  get isDelivering(): boolean {
    return this.simulations.some(({ state }) => state.packets.length > 0);
  }

  /** The last message sent, of the kind this beat is about if it names one. */
  get letter(): Envelope | undefined {
    const { letter } = this.beat;
    return this.log
      .flatMap(({ envelope }) => envelope ?? [])
      .filter(({ kind }) => !letter || kind === letter)
      .at(-1);
  }

  /** That message, among those its sender wrote for the same connection. */
  get letters(): Envelope[] {
    const { letter } = this;
    return this.simulations
      .flatMap(({ state }) => state.log)
      .flatMap(({ envelope }) => envelope ?? [])
      .filter(
        (sent) =>
          sent === letter ||
          (sent.exchange > 0 &&
            sent.from === letter?.from &&
            sent.phoneId === letter.phoneId &&
            sent.exchange === letter.exchange),
      );
  }

  /** Whether something is about to happen without the visitor doing anything. */
  get isWaiting(): boolean {
    return this.simulations.some(({ state }) => isWaiting(state));
  }

  /** What the code of each page has been told since the beat started. */
  get bubbles(): Bubble[] {
    const bubbles: Bubble[] = [];
    for (const { seat: from, entry } of this.told) {
      const { side, kind, name, native } = entry;
      const isAboutPhone =
        side === "remote" || kind === "event" || name === "sendTo()";
      const seat = this.isCrowd && isAboutPhone ? from : undefined;
      const shown =
        kind === "event" ||
        kind === "call" ||
        kind === "send" ||
        (kind === "error" && (this.beat.errors || this.inside));
      if (!shown || (side !== "master" && side !== "remote")) {
        continue;
      }
      const same = bubbles.find(
        (bubble) =>
          bubble.side === side && bubble.name === name && bubble.seat === seat,
      );
      if (same) {
        same.times += 1;
        same.native = native;
        if (this.free) {
          bubbles.push(...bubbles.splice(bubbles.indexOf(same), 1));
        }
      } else {
        bubbles.push({ side, kind, name, times: 1, native, seat });
      }
    }
    // Nothing ends a turn of free play, so only the latest bubbles stay.
    return this.free
      ? (["master", "remote"] as const).flatMap((side) =>
          bubbles.filter((bubble) => bubble.side === side).slice(-3),
        )
      : bubbles;
  }

  /** Whether the +1 of a phone answers: in a story, only while linked. */
  canPress(seat = 0): boolean {
    const simulation = this.simulations[seat]!;
    return this.free
      ? simulation.can("message.send")
      : linkState(simulation.state) === "connected";
  }

  /** Presses +1 for the visitor. In a story, nothing else changes. */
  press(seat = 0) {
    if (this.free) {
      this.simulations[seat]!.perform("message.send");
    } else if (this.canPress(seat)) {
      this.simulations[seat]!.send();
    }
  }

  /** Whether the visitor may cut the signaling server in this beat. */
  get canUnplug(): boolean {
    return this.beat.unplug === true && this.simulation.can("server.off");
  }

  /** Cuts the signaling server for the visitor, and lets both sides notice. */
  unplug() {
    if (this.canUnplug) {
      this.simulations.forEach((simulation) => {
        simulation.perform("server.off");
        simulation.advance(50);
      });
    }
  }

  /**
   * Moves the simulated clock, never past the end of the beat. After it, only
   * the messages on their way still move.
   */
  advance(ms: number) {
    if (this.done && Number.isFinite(ms)) {
      this.simulations.forEach((simulation) => simulation.deliver(ms));
      return;
    }
    const due = Math.min(ms, this.beat.duration - this.elapsed);
    if (due > 0) {
      this.simulations.forEach((simulation) => simulation.advance(due));
      this.elapsed += due;
    }
  }

  /**
   * Runs until something new is told, for at most a minute. What the
   * application never hears about only counts under the hood.
   */
  skip() {
    const before = this.simulations.map(({ state }) => state.log.length);
    const isTold = () =>
      this.simulations.some(({ state }, seat) =>
        state.log
          .slice(before[seat])
          .some(({ kind }) => this.inside || kind !== "inside"),
      );
    for (let elapsed = 0; elapsed < 60_000 && !isTold(); elapsed += 50) {
      this.simulations.forEach((simulation) => simulation.advance(50));
    }
  }

  /** Gives the command of the current scene to the visitor. */
  takeOver() {
    this.story = FREE_PLAY;
    this.#enter(0);
  }

  /** Whether the visitor may perform an action, on the phone of a seat or on what all share. */
  can(action: Action, seat = this.seat): boolean {
    return this.simulations.some(
      (simulation, index) =>
        (index === seat || isShared(action)) && simulation.can(action),
    );
  }

  /** Performs an action of the visitor. What follows is told from there. */
  act(action: Action, target = this.seat) {
    // A message is not a turn of events: what was told stays.
    if (action !== "message.send" && !action.startsWith("screen.send")) {
      this.#startTurn();
    }
    this.simulations.forEach((simulation, seat) => {
      if (seat === target || isShared(action)) {
        simulation.perform(action);
      }
    });
  }

  /** Ends the current beat, starts the next one, and says whether there was one. */
  next(): boolean {
    if (this.free) {
      return false;
    }
    this.advance(Infinity);
    if (this.isLast) {
      return false;
    }
    this.#enter(this.index + 1);
    return true;
  }

  #enter(index: number) {
    this.index = index;
    this.elapsed = 0;
    this.#startTurn();
    if (this.beat.choose) {
      this.simulation.choose(this.beat.choose);
    }
    const { steps = [] } = this.beat;
    this.simulations.forEach((simulation, seat) =>
      simulation.play(
        steps.filter(
          ({ action, phone = 0 }) => phone === seat || isShared(action),
        ),
      ),
    );
  }

  #startTurn() {
    this.#logStarts = this.simulations.map(({ state }) => state.log.length);
  }
}
