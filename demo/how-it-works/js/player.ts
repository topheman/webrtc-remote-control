import { linkState } from "./scene";
import { Simulation } from "./simulation";
import type { Action, Envelope, LogEntry, Native } from "./simulation";

import { FREE_PLAY } from "./stories";
import type { Beat, Story } from "./stories";

/** Simulated time per real time while messages cross the server, under the hood. */
const SIGNALING_PACE = 0.1;

/** What a side of the scene is told during a beat, repeats counted. */
export interface Bubble {
  side: "master" | "remote";
  kind: "event" | "error" | "call";
  name: string;
  times: number;
  /** What the browser fired just before, the last time. */
  native?: Native;
}

/**
 * Plays a story beat by beat. Each beat stops the clock when it ends. Going
 * back replays the story from its start, which always gives the same scene.
 */
export class Player {
  story: Story;
  readonly simulation: Simulation;
  /** Whether to tell what happens under the hood. The scene stays the same. */
  inside: boolean;
  index = 0;
  elapsed = 0;
  #logStart = 0;

  constructor(story: Story, index = 0, inside = false) {
    this.story = story;
    this.inside = inside;
    this.simulation = story.connected
      ? Simulation.connected()
      : new Simulation(story.ways);
    this.#enter(0);
    const target = Math.min(index, story.beats.length - 1);
    while (this.index < target && this.next());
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
    return this.inside && this.simulation.signaling
      ? Math.min(pace, SIGNALING_PACE)
      : pace;
  }

  /** What has been logged since the beat started, or since the last action. */
  get log(): LogEntry[] {
    return this.simulation.state.log.slice(this.#logStart);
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
    return this.simulation.state.log
      .flatMap(({ envelope }) => envelope ?? [])
      .filter(
        (sent) =>
          sent === letter ||
          (sent.exchange > 0 &&
            sent.from === letter?.from &&
            sent.exchange === letter.exchange),
      );
  }

  /** Whether something is about to happen without the visitor doing anything. */
  get isWaiting(): boolean {
    const { phone, screen } = this.simulation.state;
    return (
      phone.page === "locked" ||
      (phone.conn !== null &&
        (!phone.online || phone.conn.network !== phone.network)) ||
      phone.conn?.ice === "disconnected" ||
      (phone.page === "visible" &&
        phone.everConnected &&
        phone.loop !== null) ||
      screen.remotes.some(
        ({ id, ice }) => id !== phone.id && ice === "connected",
      )
    );
  }

  /** What the code of each page has been told since the beat started. */
  get bubbles(): Bubble[] {
    const bubbles: Bubble[] = [];
    for (const { side, kind, name, native } of this.log) {
      const shown =
        kind === "event" ||
        kind === "call" ||
        (kind === "error" && (this.beat.errors || this.inside));
      if (!shown || (side !== "master" && side !== "remote")) {
        continue;
      }
      const same = bubbles.find(
        (bubble) => bubble.side === side && bubble.name === name,
      );
      if (same) {
        same.times += 1;
        same.native = native;
        if (this.free) {
          bubbles.push(...bubbles.splice(bubbles.indexOf(same), 1));
        }
      } else {
        bubbles.push({ side, kind, name, times: 1, native });
      }
    }
    // Nothing ends a turn of free play, so only the latest bubbles stay.
    return this.free
      ? (["master", "remote"] as const).flatMap((side) =>
          bubbles.filter((bubble) => bubble.side === side).slice(-3),
        )
      : bubbles;
  }

  /** Whether the +1 of the phone answers: in a story, only while linked. */
  get canPress(): boolean {
    const { simulation } = this;
    return this.free
      ? simulation.can("message.send")
      : linkState(simulation.state) === "connected";
  }

  /** Presses +1 for the visitor. In a story, nothing else changes. */
  press() {
    if (this.free) {
      this.act("message.send");
    } else if (this.canPress) {
      this.simulation.send();
    }
  }

  /** Whether the visitor may cut the signaling server in this beat. */
  get canUnplug(): boolean {
    return this.beat.unplug === true && this.simulation.can("server.off");
  }

  /** Cuts the signaling server for the visitor, and lets both sides notice. */
  unplug() {
    if (this.canUnplug) {
      this.simulation.perform("server.off");
      this.simulation.advance(50);
    }
  }

  /**
   * Moves the simulated clock, never past the end of the beat. After it, only
   * the messages on their way still move.
   */
  advance(ms: number) {
    if (this.done && Number.isFinite(ms)) {
      this.simulation.deliver(ms);
      return;
    }
    const due = Math.min(ms, this.beat.duration - this.elapsed);
    if (due > 0) {
      this.simulation.advance(due);
      this.elapsed += due;
    }
  }

  /** Gives the command of the current scene to the visitor. */
  takeOver() {
    this.story = FREE_PLAY;
    this.#enter(0);
  }

  /** Performs an action of the visitor. What follows is told from there. */
  act(action: Action) {
    // A message is not a turn of events: what was told stays.
    if (action !== "message.send") {
      this.#logStart = this.simulation.state.log.length;
    }
    this.simulation.perform(action);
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
    this.#logStart = this.simulation.state.log.length;
    if (this.beat.choose) {
      this.simulation.choose(this.beat.choose);
    }
    this.simulation.play(this.beat.steps ?? []);
  }
}
