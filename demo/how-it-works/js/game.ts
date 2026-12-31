import { formatAddress, formatTakenOver } from "./address";
import type { Address } from "./address";
import { Player } from "./player";
import type { Action } from "./simulation";
import { FREE_PLAY, STORIES, WEBRTC_STORIES } from "./stories";
import type { Beat, Story } from "./stories";

/** The simulator moves by steps of 50 ms. */
const TICK = 50;

const DONE_KEY = "how-it-works-done";
const LEVEL_KEY = "how-it-works-level";
const FOUND_KEY = "how-it-works-found";

/** How long to leave a caption before the next one, in ms: 200 words a minute. */
export function readingTime(
  { title, text, inside, lesson = "" }: Beat,
  underTheHood: boolean,
): number {
  const shown = underTheHood
    ? inside.map(([layer, line]) => `${layer} ${line}`)
    : [text];
  const words = [title, ...shown, lesson]
    .join(" ")
    .split(/\s+/)
    .filter(Boolean);
  return 1000 + words.length * 300;
}

/** The least time between the end of a beat, which lights its caption up, and the next one, in ms. */
const BREATH = 2500;

/** The events of the api, on both sides, `data` aside. */
export const EVENT_COUNT = 9;

/**
 * What the visitor is looking at and what they did so far, without any
 * rendering: `subscribe` tells when to draw again.
 */
export class Game {
  /** What is on the stage, or `null` while the menu is shown. */
  player: Player | null = null;
  /** Whether the page tells what happens under the hood. */
  inside: boolean;
  /** Changes each time the visitor arrives somewhere else. */
  visit = 0;
  /** Whether the beats follow each other without the visitor. */
  auto = false;
  /** Whether the scene is stopped in the middle of a beat. */
  paused = false;
  /** Whether the visitor has pressed +1 by themselves. */
  pressed = false;
  /** The story, and its beat, that the visitor left to take over. */
  origin: { story: Story; index: number } | null = null;
  readonly done: Set<string>;
  readonly found: Set<string>;

  readonly #storage: Pick<Storage, "getItem" | "setItem">;
  readonly #listeners = new Set<() => void>();
  /** The level the visitor chose, for the stories that do not set their own. */
  #chosenInside: boolean;
  #version = 0;
  /** Simulated time not played yet, less than a tick. */
  #owed = 0;
  /** Real time since the beat started, then since it ended. */
  #shownFor = 0;
  #endedFor = 0;

  constructor(storage: Pick<Storage, "getItem" | "setItem">) {
    const readList = (key: string) =>
      new Set((storage.getItem(key) ?? "").split(" ").filter(Boolean));
    this.#storage = storage;
    this.#chosenInside = storage.getItem(LEVEL_KEY) === "inside";
    this.inside = this.#chosenInside;
    this.done = readList(DONE_KEY);
    this.found = readList(FOUND_KEY);
  }

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Changes each time there is something new to draw. */
  readonly getVersion = () => this.#version;

  /** Simulated time between the last tick and what must be drawn. */
  get ahead(): number {
    return this.#owed;
  }

  /** Whether the story is over, and the visitor has to choose what comes next. */
  get ended(): boolean {
    const { player } = this;
    return player !== null && !player.free && player.isLast && player.done;
  }

  /** The hash that leads back here, or `null` for the menu. */
  get address(): string | null {
    const { player, origin } = this;
    if (!player) {
      return null;
    }
    return origin
      ? formatTakenOver(origin.story.id)
      : formatAddress(player.story.id, player.index);
  }

  /** The story to watch after this one. Those about WebRTC lead to the menu. */
  get nextStory(): Story | undefined {
    const index = STORIES.findIndex(({ id }) => id === this.player?.story.id);
    return index < 0 ? undefined : STORIES[index + 1];
  }

  /**
   * Opens the story with this id at a beat, or the menu when there is none. A
   * story left to take over opens where it was left, already played, unless
   * another beat is asked for. With `takenOver`, the visitor gets the command
   * of its last scene.
   */
  open(id: string, { index, takenOver }: Omit<Address, "id"> = {}) {
    const story = [FREE_PLAY, ...STORIES, ...WEBRTC_STORIES].find(
      (candidate) => candidate.id === id,
    );
    const { origin } = this;
    this.origin = null;
    this.visit += 1;
    if (!story || origin?.story !== story) {
      this.inside = story?.inside ?? this.#chosenInside;
    }
    if (!story) {
      this.player = null;
      this.auto = false;
      this.#changed();
    } else if (takenOver && story !== FREE_PLAY) {
      this.#playFrom(story, story.beats.length - 1);
    } else if (
      origin?.story === story &&
      (index ?? origin.index) === origin.index
    ) {
      this.show(story, origin.index);
      this.player!.advance(Infinity);
      this.#changed();
    } else {
      this.show(story, index);
    }
  }

  /** Plays a beat from its start. */
  show(story: Story, index = 0) {
    this.player = new Player(story, index, this.inside);
    this.#startBeat();
    this.#changed();
  }

  /** Lets the beats follow each other, or stops everything where it is. */
  togglePlay() {
    const isPlaying = this.auto && !this.paused;
    this.auto = !isPlaying;
    this.paused = isPlaying;
    // No need to read again what was already on screen.
    this.#shownFor = Infinity;
    this.#endedFor = Infinity;
    this.#changed();
  }

  /** Ends the current beat, goes to the next one, and says whether there was one. */
  goForward(): boolean {
    if (!this.player || this.player.free) {
      return false;
    }
    const moved = this.player.next();
    this.#startBeat();
    this.#changed();
    return moved;
  }

  goBack() {
    if (this.player && this.player.index > 0) {
      this.show(this.player.story, this.player.index - 1);
    }
  }

  /** Gives the command of the current scene to the visitor. */
  takeOver() {
    if (!this.player || this.player.free) {
      return;
    }
    const { story } = this.player;
    this.#remember(DONE_KEY, this.done, story.id);
    this.visit += 1;
    this.#handOver();
  }

  /** Starts free play over, from the scene the visitor took over if there is one. */
  startOver() {
    if (this.origin) {
      this.#playFrom(this.origin.story, this.origin.index);
    } else {
      this.show(FREE_PLAY);
    }
  }

  /** Performs an action of free play, on the phone of a seat or on what all share. */
  act(action: Action, seat?: number) {
    if (this.player?.free) {
      this.player.act(action, seat);
      this.#changed();
    }
  }

  /** Gives the command of another phone to the visitor, in free play. */
  choosePhone(seat: number) {
    if (this.player?.free) {
      this.player.seat = seat;
      this.#changed();
    }
  }

  /** Presses the +1 of a phone, in free play or during a story. */
  press(seat = 0) {
    if (this.player && !this.paused) {
      this.pressed = true;
      this.player.press(seat);
      this.#changed();
    }
  }

  /** Cuts the signaling server, then invites to press +1 again. */
  unplug() {
    if (this.player && !this.paused) {
      this.pressed = false;
      this.player.unplug();
      this.#changed();
    }
  }

  /** Jumps to the next thing that happens, when the visitor is in command. */
  skip() {
    this.player?.skip();
    this.#changed();
  }

  /** Changes the level, and remembers it. The scene stays where it is. */
  chooseLevel(inside: boolean) {
    this.inside = inside;
    this.#chosenInside = inside;
    this.#storage.setItem(LEVEL_KEY, inside ? "inside" : "simple");
    if (this.player) {
      this.player.inside = inside;
    }
    this.#changed();
  }

  /** Moves the clock by `elapsed` ms of real time. */
  advance(elapsed: number) {
    const { player } = this;
    if (!player || this.paused) {
      return;
    }
    this.#shownFor += elapsed;
    if (player.done) {
      this.#endedFor += elapsed;
      if (
        this.auto &&
        this.#endedFor >= BREATH &&
        this.#shownFor >= readingTime(player.beat, this.inside)
      ) {
        this.goForward();
        return;
      }
      if (!player.isDelivering) {
        this.#owed = 0;
        return;
      }
    }
    this.#owed += elapsed * (player.done ? 1 : player.pace);
    const due = this.#owed - (this.#owed % TICK);
    this.#owed -= due;
    player.advance(due);
    this.#changed();
  }

  /** Puts the visitor in command of a scene as it is at the end of a beat. */
  #playFrom(story: Story, index: number) {
    this.player = new Player(story, index, this.inside);
    this.player.advance(Infinity);
    this.#handOver();
  }

  #handOver() {
    const player = this.player!;
    this.origin = { story: player.story, index: player.index };
    player.takeOver();
    this.auto = false;
    this.#startBeat();
    this.#changed();
  }

  #startBeat() {
    this.#owed = 0;
    this.#shownFor = 0;
    this.#endedFor = 0;
    this.paused = false;
  }

  #changed() {
    if (this.ended) {
      this.#remember(DONE_KEY, this.done, this.player!.story.id);
    }
    if (this.player?.free) {
      for (const { kind, side, name } of this.player.log) {
        if (kind === "event") {
          this.#remember(FOUND_KEY, this.found, `${side}:${name}`);
        }
      }
    }
    this.#version += 1;
    this.#listeners.forEach((listener) => listener());
  }

  #remember(key: string, list: Set<string>, item: string) {
    if (!list.has(item)) {
      list.add(item);
      this.#storage.setItem(key, [...list].join(" "));
    }
  }
}
