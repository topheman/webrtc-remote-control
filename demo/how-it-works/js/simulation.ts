import { reconnectDelay } from "@webrtc-remote-control/core";
import type { WrcMasterEvents } from "@webrtc-remote-control/core/master";
import type { WrcRemoteEvents } from "@webrtc-remote-control/core/remote";

/** An event of the master's api, `data` aside: typed so a renamed one breaks here. */
export type MasterEvent = Exclude<keyof WrcMasterEvents, "data">;

/** An event of the remote's api, `data` aside. */
export type RemoteEvent = Exclude<keyof WrcRemoteEvents, "data">;

export type Action =
  | "phone.open"
  | "phone.close"
  | "phone.reload"
  | "phone.lock"
  | "phone.unlock"
  | "network.off"
  | "network.on"
  | "network.wifi"
  | "network.mobile"
  | "network.blocked"
  | "screen.reload"
  | "screen.close"
  | "screen.open"
  | "server.off"
  | "server.on"
  | "message.send"
  | "screen.sendAll"
  | "screen.sendTo";

/**
 * Where the phone is, which decides the way its messages take: the Wi-Fi of the
 * screen, a mobile network, or a network that only lets a relay through.
 */
export type Network = "wifi" | "mobile" | "blocked";

/** What the simulated application does with a message while the screen is away. */
export type AppChoice = "send" | "ignore" | "keep";

/** An action to perform by itself, `at` ms after the scenario starts. */
export interface Step {
  at: number;
  action: Action;
  /** The seat of the phone it is about, when there are several: 0 by default. */
  phone?: number;
}

/** Who does the work: the browser's WebRTC, PeerJS on top of it, then the library. */
export type Layer = "browser" | "peerjs" | "library";

/**
 * What the browser fires, without any library, just before an event of the api.
 * `library only` stands for what no browser event announces.
 */
export type Native =
  | "RTCDataChannel open"
  | "RTCDataChannel close"
  | "ICE disconnected"
  | "ICE connected"
  | "connection failed"
  | "WebSocket close"
  | "WebSocket message"
  | "window online"
  | "visibilitychange"
  | "library only";

/** The messages PeerJS exchanges through the signaling server, by their type. */
export type SignalKind =
  | "register"
  | "open"
  | "offer"
  | "answer"
  | "candidate"
  | "expire";

/** What identifies the content of a signal, all of it derived from these. */
export interface Envelope {
  kind: SignalKind;
  from: "phone" | "screen" | "server";
  to: "phone" | "screen" | "server";
  phoneId: string;
  /** The connection being negotiated: a new one for each attempt. */
  exchange: number;
  /** The network it was sent from. */
  network: Network;
}

export interface Signal extends Envelope {
  id: number;
  /** Time since it left, negative while it waits for its turn. */
  elapsed: number;
  duration: number;
  /** Whether the server keeps it until the screen registers. */
  held: boolean;
  lostFor: number | null;
}

export interface LogEntry {
  id: number;
  at: number;
  side: "master" | "remote" | "server" | "world";
  /** `inside` is what the application never hears about, `send` what it asks for. */
  kind: "event" | "error" | "call" | "send" | "action" | "app" | "inside";
  name: string;
  detail?: string;
  layer?: Layer;
  envelope?: Envelope;
  native?: Native;
}

/** What the simulated world takes to do things. Only the first two come from core. */
export const TIMING = {
  /** `SHOWN_AGAIN_GRACE_MS` in core's `remote.ts`, which does not export it. */
  shownAgainGrace: 2000,
  retryDelay: reconnectDelay,
  /** Silence before a browser reports an interruption. */
  noticeSilence: 5000,
  /** From the interruption to Chrome's `failed`. */
  fail: 10_000,
  /** For a connection to answer again once nothing is in the way. */
  recover: 400,
  /** Locked this long, the phone comes back with a dead connection. */
  lockKillsConnection: 30_000,
  /** Locked this long, the phone comes back without its signaling socket. */
  lockKillsSocket: 10_000,
  join: 300,
  /** From one page to the other, through the signaling server. */
  signal: 200,
  /** Between the last signal and the open link. */
  iceCheck: 150,
  /** For a way that leads nowhere to be given up, before the next one. */
  wayFails: 50,
  /** For a STUN server to say which address it sees. */
  stun: 150,
  /** How long its reply stays to be read, before the addresses leave. */
  stunRead: 50,
  /** For the screen's browser to write its answer, when it asks one too. */
  prepareAnswer: 250,
  /** `expire_timeout` in PeerServer, for a message whose recipient is absent. */
  offerExpires: 5000,
  pageLoad: 1800,
  message: 700,
} as const;

const TICK = 50;

/** What the application on the screen sends, as it is written in its code. */
const payloadOf = (emoji: string) => `{ emoji: "${emoji}" }`;

/** How many better ways fail before the one that a network allows. */
export const failedWays = (network: Network): number =>
  ["wifi", "mobile", "blocked"].indexOf(network);

type Signaling = "off" | "joining" | "on" | "dead";

interface Side {
  connId: number;
  ice: "connected" | "disconnected" | "failed";
  silentFor: number;
  interruptedFor: number;
  recoveringFor: number;
}

export interface RemoteEntry extends Side {
  id: string;
}

export interface Packet {
  id: number;
  connId: number;
  progress: number;
  lostFor: number | null;
  /** What the screen says to the phone. Without it, a +1 for the screen. */
  reply?: string;
}

/** A side asking a STUN server which address the Internet sees. */
export interface StunQuestion {
  id: number;
  from: "phone" | "screen";
  network: Network;
  elapsed: number;
}

export interface State {
  now: number;
  /** `heldFor` is the age of the oldest message kept for an absent screen. */
  server: { up: boolean; heldFor: number };
  screen: {
    page: "open" | "loading" | "closed";
    loadingFor: number;
    signaling: Signaling;
    joiningFor: number;
    remotes: RemoteEntry[];
    count: number;
    /** The id the application keeps that count under. */
    countOf: string | null;
  };
  phone: {
    page: "absent" | "loading" | "visible" | "locked";
    loadingFor: number;
    id: string;
    online: boolean;
    network: Network;
    lockedFor: number;
    signaling: Signaling;
    joiningFor: number;
    /** Whether `bindConnection` has resolved in this page. */
    everConnected: boolean;
    conn: (Side & { dead: boolean; network: Network }) | null;
    /** The attempt in progress, `attempt` counting from 0 as core does. */
    loop: { attempt: number; remaining: number; total: number } | null;
    /** The connection being negotiated, `checkingFor` once all signals are in. */
    exchange: { id: number; checkingFor: number | null } | null;
    grace: number | null;
    unavailable: boolean;
  };
  /** The application on the phone. None of this exists in the library. */
  app: {
    choice: AppChoice;
    /** From `remote.interrupted` or `remote.disconnect` until the phone is back. */
    away: boolean;
    /** Messages pressed during the current or last absence. */
    pressed: number;
    kept: number;
    /** Whether this tab replaces a closed one, and has not sent anything yet. */
    isNewTab: boolean;
    /** When the +1 was last pressed. */
    pressedAt: number | null;
    /** The last message of the screen. */
    received: { text: string; at: number } | null;
  };
  packets: Packet[];
  signals: Signal[];
  questions: StunQuestion[];
  log: LogEntry[];
}

const newSide = (connId: number): Side => ({
  connId,
  ice: "connected",
  silentFor: 0,
  interruptedFor: 0,
  recoveringFor: 0,
});

const absentPhone = (online: boolean, network: Network): State["phone"] => ({
  page: "absent",
  loadingFor: 0,
  id: "",
  online,
  network,
  lockedFor: 0,
  signaling: "off",
  joiningFor: 0,
  everConnected: false,
  conn: null,
  loop: null,
  exchange: null,
  grace: null,
  unavailable: false,
});

/** The id the QR code holds. */
export const SCREEN_ID = "5c7e";

/** The layer each kind of entry comes from, when the kind is enough to tell. */
const LAYERS: Partial<Record<LogEntry["kind"], Layer>> = {
  event: "library",
  call: "library",
  send: "library",
  error: "peerjs",
};

/** What the browser reports before each of the two events about silence. */
const ICE_STATES = {
  "remote.interrupted": "ICE disconnected",
  "remote.resumed": "ICE connected",
} as const;

/** The ids a phone takes one after the other, for each seat around the screen. */
const PHONE_IDS = [
  ["7f3a", "c21e", "94bd", "e06f", "1d58"],
  ["b90d", "27ce", "f461"],
  ["3ea8", "8d15", "a72b"],
];

/** What the screen says: to everybody, then to a single phone. */
export const REPLIES = { sendAll: "🎉", sendTo: "🏆" };

/**
 * A screen, a phone and a signaling server on a virtual clock, which only moves
 * when `advance` is called. It follows the rules of core's `master.ts` and
 * `remote.ts`, and invents only what the browsers and the network do.
 */
export class Simulation {
  readonly state: State = {
    now: 0,
    server: { up: true, heldFor: 0 },
    screen: {
      page: "open",
      loadingFor: 0,
      signaling: "on",
      joiningFor: 0,
      remotes: [],
      count: 0,
      countOf: null,
    },
    phone: absentPhone(true, "wifi"),
    app: {
      choice: "ignore",
      away: false,
      pressed: 0,
      kept: 0,
      isNewTab: false,
      pressedAt: null,
      received: null,
    },
    packets: [],
    signals: [],
    questions: [],
    log: [],
  };

  #nextId: number;
  #phonesOpened = 0;
  #exchanges = 0;
  #steps: Step[] = [];

  readonly #asksStun: boolean;
  readonly #seat: number;

  /**
   * `asksStun`: whether the first meeting takes the time to ask a STUN server.
   * `seat`: which phone this is, when several share a screen. Each has its own
   * link, so each gets a simulation, and no id is the same in two of them.
   */
  constructor(asksStun = false, seat = 0) {
    this.#asksStun = asksStun;
    this.#seat = seat;
    this.#nextId = 1 + seat * 1_000_000;
  }

  /** A simulation whose phone has already joined, with an empty log. */
  static connected(): Simulation {
    const simulation = new Simulation();
    simulation.perform("phone.open");
    simulation.advance(1000);
    simulation.state.now = 0;
    simulation.state.log.length = 0;
    return simulation;
  }

  /** Performs `steps` as the clock reaches them, replacing any still waiting. */
  play(steps: Step[]) {
    this.#steps = steps.map(({ at, action }) => ({
      at: this.state.now + at,
      action,
    }));
  }

  /** The next action of `play`, once it is less than `ms` away. */
  soon(ms: number): Action | undefined {
    const [step] = this.#steps;
    return step && step.at - this.state.now <= ms ? step.action : undefined;
  }

  /** Whether the two pages are being introduced to each other right now. */
  get signaling(): boolean {
    const { phone, signals } = this.state;
    return (
      signals.some(({ held, lostFor }) => !held && lostFor === null) ||
      (phone.page === "visible" &&
        (phone.exchange?.checkingFor ?? null) !== null)
    );
  }

  /** Whether messages move right now, rather than wait for the link. */
  get carries(): boolean {
    return this.state.phone.page === "visible" && this.#linked();
  }

  can(action: Action): boolean {
    const { phone, screen, server } = this.state;
    switch (action) {
      case "phone.open":
        return phone.page === "absent" && screen.page === "open";
      case "phone.close":
      case "phone.lock":
        return phone.page === "visible";
      case "phone.reload":
        // Without a network the browser has no page to show.
        return phone.page === "visible" && phone.online;
      case "phone.unlock":
        return phone.page === "locked";
      case "network.off":
        return phone.online;
      case "network.on":
        return !phone.online;
      case "network.wifi":
      case "network.mobile":
      case "network.blocked":
        return (
          phone.online &&
          (phone.page === "visible" || phone.page === "absent") &&
          action !== `network.${phone.network}`
        );
      case "screen.reload":
      case "screen.close":
        return screen.page === "open";
      case "screen.open":
        return screen.page === "closed";
      case "server.off":
        return server.up;
      case "server.on":
        return !server.up;
      case "message.send":
        return phone.page === "visible" && phone.everConnected;
      case "screen.sendAll":
      case "screen.sendTo":
        return screen.remotes.length > 0;
    }
  }

  perform(action: Action) {
    if (!this.can(action)) {
      return;
    }
    const { phone, screen, server } = this.state;
    if (action !== "message.send" && !action.startsWith("screen.send")) {
      this.#log("world", "action", action);
    }
    switch (action) {
      case "phone.open":
        this.state.phone = {
          ...absentPhone(phone.online, phone.network),
          page: "visible",
          id: this.#newPhoneId(),
        };
        this.#join("phone");
        this.#resetApp();
        this.state.app.isNewTab = this.#phonesOpened > 0;
        this.#phonesOpened += 1;
        break;
      case "phone.close":
        this.#leavePhone();
        break;
      case "phone.reload":
        this.#leavePhone();
        // Core keeps the id in `sessionStorage`, which a reload does not clear.
        this.state.phone.page = "loading";
        this.state.phone.id = phone.id;
        break;
      case "phone.lock":
        phone.page = "locked";
        phone.lockedFor = 0;
        phone.grace = null;
        break;
      case "phone.unlock":
        this.#unlock();
        break;
      case "network.off":
        phone.online = false;
        break;
      case "network.on":
        phone.online = true;
        this.#startOver("window online");
        break;
      case "network.wifi":
        this.#changeNetwork("wifi");
        break;
      case "network.mobile":
        this.#changeNetwork("mobile");
        break;
      case "network.blocked":
        this.#changeNetwork("blocked");
        break;
      case "screen.reload":
        this.#leaveScreen();
        screen.page = "loading";
        break;
      case "screen.close":
        this.#leaveScreen();
        screen.page = "closed";
        break;
      case "screen.open":
        screen.page = "loading";
        break;
      case "server.off":
        server.up = false;
        break;
      case "server.on":
        server.up = true;
        break;
      case "message.send":
        this.#press();
        break;
      case "screen.sendAll":
        this.#log("master", "send", "sendAll()", payloadOf(REPLIES.sendAll));
        screen.remotes.forEach(({ connId }) =>
          this.#send(0, REPLIES.sendAll, connId),
        );
        break;
      case "screen.sendTo": {
        // The phone may have left without the screen knowing it yet.
        const { id, connId } =
          screen.remotes.find((entry) => entry.id === phone.id) ??
          screen.remotes[0]!;
        this.#log(
          "master",
          "send",
          "sendTo()",
          `"${id}", ${payloadOf(REPLIES.sendTo)}`,
        );
        this.#send(0, REPLIES.sendTo, connId);
        break;
      }
    }
  }

  /** Changes what the application does; only keeping leaves what it had kept. */
  choose(choice: AppChoice) {
    const { app } = this.state;
    app.choice = choice;
    if (choice !== "keep") {
      app.kept = 0;
    }
  }

  advance(ms: number) {
    for (let elapsed = 0; elapsed < ms; elapsed += TICK) {
      this.#tick();
    }
  }

  /** Sends one more message than planned. */
  send() {
    this.#send();
  }

  /** Moves the messages on their way, while the clock is stopped. */
  deliver(ms: number) {
    for (let elapsed = 0; elapsed < ms; elapsed += TICK) {
      this.#tickPackets();
    }
  }

  #tick() {
    this.state.now += TICK;
    while (this.#steps[0] && this.#steps[0].at <= this.state.now) {
      this.perform(this.#steps.shift()!.action);
    }
    this.#tickScreen();
    if (this.state.phone.page === "locked") {
      this.state.phone.lockedFor += TICK;
    } else if (this.state.phone.page === "loading") {
      this.#tickPhoneLoading();
    } else if (this.state.phone.page === "visible") {
      this.#tickPhoneSignaling();
      this.#tickPhoneConnection();
      this.#tickAttempt();
    }
    this.#tickSignals();
    this.#tickQuestions();
    this.#tickRemotesOfScreen();
    this.#tickPackets();
  }

  #tickScreen() {
    const { screen, server } = this.state;
    if (screen.page === "loading") {
      screen.loadingFor += TICK;
      if (screen.loadingFor >= TIMING.pageLoad) {
        screen.page = "open";
        screen.loadingFor = 0;
        this.#join("screen");
      }
    } else if (screen.signaling === "joining") {
      screen.joiningFor += TICK;
      if (screen.joiningFor >= TIMING.join) {
        screen.signaling = server.up ? "on" : "dead";
        if (server.up) {
          this.#handOver();
        } else {
          this.#screenError();
        }
      }
    } else if (screen.signaling === "on" && !server.up) {
      screen.signaling = "off";
      this.#screenError();
    }
  }

  #tickPhoneLoading() {
    const { phone } = this.state;
    if (!phone.online) {
      return;
    }
    phone.loadingFor += TICK;
    if (phone.loadingFor >= TIMING.pageLoad) {
      phone.page = "visible";
      this.#inside("remote", "library", "finds its id again", {
        detail: `"${phone.id}", kept in sessionStorage across the reload`,
      });
      this.#join("phone");
    }
  }

  #tickPhoneSignaling() {
    const { phone, server } = this.state;
    const reachable = phone.online && server.up;
    if (phone.signaling === "on" && !reachable) {
      phone.signaling = "off";
      this.#phoneError("network");
    } else if (phone.signaling === "joining") {
      phone.joiningFor += TICK;
      if (phone.joiningFor < TIMING.join) {
        return;
      }
      phone.joiningFor = 0;
      if (reachable) {
        phone.signaling = "on";
        if (phone.loop) {
          this.#offer();
        } else {
          this.#inside("remote", "library", "stores its id", {
            detail: `"${phone.id}" in sessionStorage, to survive a reload`,
          });
          this.#attempt(0);
        }
      } else {
        // peerjs destroys a peer that never opened, and only disconnects others.
        phone.signaling = phone.loop ? "off" : "dead";
        this.#phoneError("network");
      }
    }
  }

  #tickPhoneConnection() {
    const { phone } = this.state;
    const { conn } = phone;
    if (!conn) {
      return;
    }
    const change = this.#tickSide(conn, this.#linked());
    if (change) {
      this.#iceState("remote", change);
      this.#remoteEvent(change, ICE_STATES[change]);
    }
    if (conn.ice === "disconnected") {
      conn.interruptedFor += TICK;
      if (conn.interruptedFor >= TIMING.fail) {
        conn.ice = "failed";
        this.#inside("remote", "browser", "connectionState: failed", {
          detail: "it gives up on this connection",
        });
      }
    }
    if (phone.grace !== null) {
      phone.grace -= TICK;
      if (conn.ice === "connected" && this.#linked()) {
        phone.grace = null;
      } else if (phone.grace <= 0) {
        phone.grace = null;
        if (conn.ice !== "connected") {
          this.#inside("remote", "library", "closes the dead connection", {
            detail: "no answer within 2 s of the page being shown again",
          });
          this.#connectionClosed("library only");
        }
      }
    } else if (conn.ice === "failed") {
      this.#inside("remote", "library", "closes the dead connection", {
        detail: "peerjs only watches ICE, which may never say `failed`",
      });
      this.#connectionClosed("connection failed");
    }
  }

  #tickAttempt() {
    const { phone } = this.state;
    if (phone.exchange && phone.exchange.checkingFor !== null) {
      phone.exchange.checkingFor += TICK;
      if (!phone.online) {
        phone.exchange.checkingFor = null;
      } else if (
        phone.exchange.checkingFor >=
        TIMING.iceCheck + failedWays(phone.network) * TIMING.wayFails
      ) {
        this.#connectionOpened();
      }
    }
    if (phone.loop) {
      phone.loop.remaining -= TICK;
      if (phone.loop.remaining <= 0) {
        this.#attempt(phone.loop.attempt + 1);
      }
    }
  }

  #tickQuestions() {
    for (const question of this.state.questions) {
      question.elapsed += TICK;
    }
    this.state.questions = this.state.questions.filter(
      ({ elapsed }) => elapsed < TIMING.stun + TIMING.stunRead,
    );
  }

  #tickSignals() {
    const { server } = this.state;
    for (const signal of this.state.signals) {
      if (signal.lostFor !== null) {
        signal.lostFor += TICK;
      } else if (!signal.held) {
        this.#moveSignal(signal);
      }
    }
    this.state.signals = this.state.signals.filter(
      ({ elapsed, duration, lostFor }) =>
        elapsed < duration && (lostFor ?? 0) < 900,
    );
    const held = this.state.signals.filter((signal) => signal.held);
    server.heldFor = held.length > 0 ? server.heldFor + TICK : 0;
    if (server.heldFor >= TIMING.offerExpires) {
      this.state.signals = this.state.signals.filter((signal) => !signal.held);
      this.#post({ ...held[0]!, kind: "expire", from: "server", to: "phone" });
    }
  }

  #moveSignal(signal: Signal) {
    const { phone, screen, server } = this.state;
    const { from, to, duration } = signal;
    const throughServer = from !== "server" && to !== "server";
    const half = duration / 2;
    const leaves = signal.elapsed <= 0 && signal.elapsed + TICK > 0;
    const secondHalf = throughServer && signal.elapsed >= half;
    const end = secondHalf || from === "server" ? to : from;
    const reachable =
      end === "phone"
        ? phone.id === signal.phoneId &&
          phone.page === "visible" &&
          phone.online
        : screen.page === "open";
    if (!server.up || !reachable) {
      signal.lostFor = 0;
      return;
    }
    if (leaves) {
      this.#logSignal(signal);
    }
    signal.elapsed += TICK;
    if (throughServer && signal.elapsed === half && to === "screen") {
      if (screen.signaling !== "on") {
        signal.held = true;
        if (signal.kind === "offer") {
          this.#inside("server", "peerjs", "keeps the OFFER", {
            detail: "the screen is not registered: up to 5 s to show up",
          });
        }
      }
    } else if (signal.elapsed >= duration) {
      this.#receive(signal);
    }
  }

  #receive({ kind, from, to, phoneId, exchange }: Signal) {
    const { phone } = this.state;
    const current = phone.exchange?.id === exchange ? phone.exchange : null;
    if (kind === "register") {
      this.#post({ kind: "open", from: "server", to: from, phoneId, exchange });
    } else if (kind === "offer") {
      // The same phone is back: the master closes what it still held for it.
      if (this.state.screen.remotes.some(({ id }) => id === phoneId)) {
        this.#inside("master", "library", "closes the old connection", {
          detail: `a new one arrives with the same id, "${phoneId}"`,
        });
        this.#dropFromScreen(phoneId, "library only");
      }
      if (!current) {
        this.#inside("master", "peerjs", "answers an older OFFER too", {
          detail: "the phone has dropped that attempt, so nothing comes of it",
        });
        return;
      }
      const reply = { from: "screen", to: "phone", phoneId, exchange } as const;
      this.#describe("answer", reply);
    } else if (kind === "candidate" && to === "phone" && current) {
      current.checkingFor = 0;
    } else if (kind === "expire") {
      this.#phoneError("peer-unavailable");
      if (!phone.everConnected) {
        phone.loop = null;
        phone.exchange = null;
        phone.unavailable = true;
      }
    }
  }

  /** Sends a signal, `delay` ms from now. */
  #post(envelope: Omit<Envelope, "network">, delay = 0) {
    const { kind, from, to, phoneId, exchange } = envelope;
    const throughServer = from !== "server" && to !== "server";
    this.state.signals.push({
      id: this.#id(),
      kind,
      from,
      to,
      phoneId,
      exchange,
      network: from === "phone" ? this.state.phone.network : "wifi",
      elapsed: -delay,
      duration: throughServer ? TIMING.signal : TIMING.join / 2,
      held: false,
      lostFor: null,
    });
  }

  /** Gives a screen that has just registered what the server kept for it. */
  #handOver() {
    this.#inside("master", "library", "stores its id", {
      detail: "in sessionStorage: the same QR code works after a reload",
    });
    for (const signal of this.state.signals) {
      signal.held = false;
    }
  }

  /** Opens the line to the signaling server. */
  #join(from: "phone" | "screen") {
    const side = this.state[from];
    side.signaling = "joining";
    side.joiningFor = 0;
    this.#post({
      kind: "register",
      from,
      to: "server",
      phoneId: this.state.phone.id,
      exchange: 0,
    });
  }

  /** Starts to negotiate a new connection, whatever happened to the previous one. */
  #offer() {
    const { phone } = this.state;
    this.#exchanges += 1;
    const exchange = this.#exchanges;
    phone.exchange = { id: exchange, checkingFor: null };
    this.#inside("remote", "browser", "prepares a new connection", {
      detail: "new RTCPeerConnection(), then createOffer()",
    });
    const envelope = {
      from: "phone",
      to: "screen",
      phoneId: phone.id,
      exchange,
    } as const;
    this.#describe("offer", envelope);
  }

  /** Sends a description, then the addresses once the browser knows them. */
  #describe(
    kind: "offer" | "answer",
    envelope: Omit<Envelope, "network" | "kind"> & { from: "phone" | "screen" },
  ) {
    const { from } = envelope;
    if (!this.#asksStun || this.state.phone.everConnected) {
      this.#post({ kind, ...envelope });
      this.#post({ kind: "candidate", ...envelope }, TICK);
      return;
    }
    const delay = kind === "answer" ? TIMING.prepareAnswer : 0;
    this.#post({ kind, ...envelope }, delay);
    this.state.questions.push({
      id: this.#id(),
      from,
      network: from === "phone" ? this.state.phone.network : "wifi",
      elapsed: -delay - TICK,
    });
    this.#post(
      { kind: "candidate", ...envelope },
      delay + TIMING.stun + TIMING.stunRead + TICK,
    );
  }

  #tickRemotesOfScreen() {
    const { phone, screen } = this.state;
    for (const entry of screen.remotes) {
      const linked =
        phone.conn?.connId === entry.connId &&
        phone.page === "visible" &&
        this.#linked();
      const change = this.#tickSide(entry, linked);
      if (change) {
        this.#iceState("master", change);
        this.#masterEvent(change, entry.id, ICE_STATES[change]);
      }
    }
  }

  #tickPackets() {
    const { app, now, phone, screen } = this.state;
    for (const packet of this.state.packets) {
      if (packet.lostFor !== null) {
        packet.lostFor += TICK;
      } else if (phone.conn?.connId !== packet.connId) {
        packet.lostFor = 0;
      } else if (this.carries) {
        packet.progress += TICK / TIMING.message;
        if (packet.progress >= 1 && packet.reply) {
          app.received = { text: packet.reply, at: now };
        } else if (packet.progress >= 1) {
          screen.count += 1;
        }
      }
    }
    const travels = ({ progress, lostFor }: Packet) =>
      progress < 1 && (lostFor ?? 0) < 900;
    this.state.packets = this.state.packets.filter(travels);
  }

  /** Moves one end of a connection, and returns the event it emits, if any. */
  #tickSide(
    side: Side,
    linked: boolean,
  ): "remote.interrupted" | "remote.resumed" | null {
    if (!linked) {
      side.recoveringFor = 0;
      side.silentFor += TICK;
      if (side.ice === "connected" && side.silentFor >= TIMING.noticeSilence) {
        side.ice = "disconnected";
        return "remote.interrupted";
      }
      return null;
    }
    side.silentFor = 0;
    if (side.ice === "connected") {
      return null;
    }
    side.recoveringFor += TICK;
    if (side.recoveringFor < TIMING.recover) {
      return null;
    }
    side.ice = "connected";
    side.interruptedFor = 0;
    side.recoveringFor = 0;
    return "remote.resumed";
  }

  /** Whether the network and both pages still carry the phone's connection. */
  #linked(): boolean {
    const { phone, screen } = this.state;
    return (
      phone.online &&
      phone.conn !== null &&
      !phone.conn.dead &&
      phone.conn.network === phone.network &&
      screen.remotes.some(({ connId }) => connId === phone.conn!.connId)
    );
  }

  /** Gives the phone a new address: neither its socket nor its link follows. */
  #changeNetwork(network: Network) {
    const { phone } = this.state;
    phone.network = network;
    if (phone.exchange) {
      phone.exchange.checkingFor = null;
    }
    if (phone.signaling === "on") {
      phone.signaling = "off";
      this.#phoneError("network");
    }
  }

  #unlock() {
    const { phone } = this.state;
    phone.page = "visible";
    if (phone.lockedFor >= TIMING.lockKillsSocket && phone.signaling === "on") {
      phone.signaling = "off";
      this.#phoneError("network");
    }
    if (phone.conn) {
      if (phone.lockedFor >= TIMING.lockKillsConnection) {
        phone.conn.dead = true;
      }
      if (!this.#linked()) {
        phone.conn.silentFor += phone.lockedFor;
      }
      phone.grace = TIMING.shownAgainGrace;
    }
    this.#startOver("visibilitychange");
  }

  /** Restarts a reconnection from the first delay, unless it is still on it. */
  #startOver(native: Native) {
    const { phone } = this.state;
    if (
      phone.page === "visible" &&
      phone.everConnected &&
      phone.loop &&
      phone.loop.attempt > 0
    ) {
      this.#inside("remote", "library", "stops waiting, tries again now", {
        detail: "the network is back, or the page is shown again",
      });
      this.#attempt(0, native);
    }
  }

  /** The remote closes its connection on `pagehide`, which the screen only hears through a working network. */
  #leavePhone() {
    const { phone } = this.state;
    if (this.#linked()) {
      this.#dropFromScreen(phone.id, "RTCDataChannel close");
    }
    this.state.phone = absentPhone(phone.online, phone.network);
    this.#resetApp();
  }

  #leaveScreen() {
    const { phone, screen } = this.state;
    const heard = phone.page === "visible" && this.#linked();
    screen.remotes = [];
    screen.signaling = "off";
    screen.loadingFor = 0;
    if (phone.exchange) {
      phone.exchange.checkingFor = null;
    }
    if (heard) {
      this.#connectionClosed("RTCDataChannel close");
    }
  }

  #connectionOpened() {
    const { phone, screen } = this.state;
    const connId = this.#id();
    phone.conn = { ...newSide(connId), dead: false, network: phone.network };
    phone.loop = null;
    phone.exchange = null;
    this.#inside("remote", "browser", "opens the direct link", {
      detail: "the data channel is open, the server is no longer needed",
    });
    screen.remotes.push({ ...newSide(connId), id: phone.id });
    if (screen.countOf !== phone.id) {
      screen.countOf = phone.id;
      screen.count = 0;
    }
    const native = "RTCDataChannel open";
    this.#masterEvent("remote.connect", phone.id, native);
    if (phone.everConnected) {
      this.#remoteEvent("remote.reconnect", native);
    } else {
      phone.everConnected = true;
      this.#log("remote", "call", "bindConnection()", "resolves", native);
    }
  }

  #connectionClosed(native: Native) {
    const { phone } = this.state;
    phone.conn = null;
    phone.grace = null;
    this.#remoteEvent("remote.disconnect", native);
    this.#attempt(0);
  }

  #attempt(attempt: number, native: Native = "library only") {
    const { phone } = this.state;
    const total = TIMING.retryDelay(attempt);
    phone.loop = { attempt, remaining: total, total };
    phone.exchange = null;
    if (phone.everConnected) {
      this.#remoteEvent(
        "remote.reconnecting",
        native,
        `attempt: ${attempt + 1}, nextDelayMs: ${total}`,
      );
    }
    if (phone.signaling === "on") {
      this.#offer();
    } else if (phone.signaling === "off") {
      this.#join("phone");
    }
  }

  #dropFromScreen(id: string, native: Native) {
    const { screen } = this.state;
    if (screen.remotes.some((entry) => entry.id === id)) {
      screen.remotes = screen.remotes.filter((entry) => entry.id !== id);
      this.#masterEvent("remote.disconnect", id, native);
    }
  }

  #masterEvent(name: MasterEvent, id: string, native: Native) {
    this.#log("master", "event", name, `id: "${id}"`, native);
  }

  #remoteEvent(name: RemoteEvent, native: Native, detail?: string) {
    this.#log("remote", "event", name, detail, native);
    this.#tellApp(name);
  }

  #newPhoneId(): string {
    const ids = PHONE_IDS[this.#seat]!;
    return ids[this.#phonesOpened % ids.length]!;
  }

  #resetApp() {
    Object.assign(this.state.app, {
      away: false,
      pressed: 0,
      kept: 0,
      isNewTab: false,
      pressedAt: null,
      received: null,
    });
  }

  /** The application's handlers for the remote's events. */
  #tellApp(name: RemoteEvent) {
    const { app } = this.state;
    if (name === "remote.interrupted" || name === "remote.disconnect") {
      if (!app.away) {
        app.away = true;
        app.pressed = 0;
      }
    } else if (name === "remote.resumed" || name === "remote.reconnect") {
      app.away = false;
      if (app.kept > 0) {
        this.#log("remote", "app", `sends the ${app.kept} it had kept`);
        for (let index = 0; index < app.kept; index += 1) {
          this.#sendPress(index * -0.25);
        }
        app.kept = 0;
      }
    }
  }

  /** The application's handler for its +1 button. */
  #press() {
    const { app, now } = this.state;
    app.pressedAt = now;
    app.isNewTab = false;
    if (!app.away) {
      this.#sendPress();
      return;
    }
    app.pressed += 1;
    if (app.choice === "keep") {
      app.kept += 1;
      this.#log("remote", "app", "keeps a +1 for later");
    } else if (app.choice === "send" && this.state.phone.conn) {
      this.#sendPress();
      this.#log("remote", "app", "sends a +1, without any error");
    } else {
      this.#log(
        "remote",
        "app",
        app.choice === "send"
          ? "loses a +1: send() throws, or drops it"
          : "ignores a +1",
      );
      this.state.packets.push({
        id: this.#id(),
        connId: 0,
        progress: 0,
        lostFor: 0,
      });
    }
  }

  /** Sends a +1 the way the application does, with the `send()` of the library. */
  #sendPress(progress = 0) {
    this.#inside("remote", "library", "send()", {
      detail: '{ type: "increment" }',
    });
    this.#send(progress);
  }

  /** Hands a message to the connection. A negative `progress` delays it. */
  #send(progress = 0, reply?: string, connId = this.state.phone.conn!.connId) {
    this.state.packets.push({
      id: this.#id(),
      connId,
      progress,
      lostFor: null,
      reply,
    });
  }

  #screenError() {
    this.#log(
      "master",
      "error",
      "network",
      "show it: no new phone can join",
      "WebSocket close",
    );
  }

  /** Logs a `Peer` error with the answer core's `isIgnorableError` gives to it. */
  #phoneError(type: "network" | "peer-unavailable") {
    const { conn, everConnected } = this.state.phone;
    const ignorable =
      type === "network" ? conn !== null : everConnected && conn === null;
    this.#log(
      "remote",
      "error",
      type,
      `isIgnorableError: ${ignorable}`,
      type === "network" ? "WebSocket close" : "WebSocket message",
    );
  }

  #iceState(
    side: "master" | "remote",
    change: "remote.interrupted" | "remote.resumed",
  ) {
    if (change === "remote.interrupted") {
      this.#inside(side, "browser", "iceConnectionState: disconnected", {
        detail: "its checks on the direct link get no answer",
      });
    } else {
      this.#inside(side, "browser", "iceConnectionState: connected", {
        detail: "the same connection, no new offer needed",
      });
    }
  }

  #logSignal(signal: Signal) {
    const { kind, from, to, phoneId, exchange, network } = signal;
    const id = from === "phone" ? phoneId : SCREEN_ID;
    this.#inside(
      ({ phone: "remote", screen: "master", server: "server" } as const)[from],
      "peerjs",
      kind === "register"
        ? "registers"
        : `sends ${kind.toUpperCase()} to the ${to}`,
      {
        detail: kind === "register" ? `with its id, "${id}"` : undefined,
        envelope: { kind, from, to, phoneId, exchange, network },
      },
    );
  }

  /** Logs what happens below the api. */
  #inside(
    side: LogEntry["side"],
    layer: Layer,
    name: string,
    { detail, envelope }: Pick<LogEntry, "detail" | "envelope">,
  ) {
    this.#log(side, "inside", name, detail);
    Object.assign(this.state.log.at(-1)!, { layer, envelope });
  }

  #log(
    side: LogEntry["side"],
    kind: LogEntry["kind"],
    name: string,
    detail?: string,
    native?: Native,
  ) {
    this.state.log.push({
      id: this.#id(),
      at: this.state.now,
      side,
      kind,
      name,
      detail,
      layer: LAYERS[kind],
      native,
    });
  }

  #id(): number {
    const id = this.#nextId;
    this.#nextId += 1;
    return id;
  }
}
