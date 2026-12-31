import { PLAYERS } from "./scene";
import { TIMING } from "./simulation";
import type { SignalKind, State } from "./simulation";

export interface Explanation {
  mood: "idle" | "good" | "warn" | "bad";
  title: string;
  text: string;
}

const seconds = (ms: number) => `${Math.max(0, ms / 1000).toFixed(1)} s`;

/** `text` about the phone of a seat, which goes by its player. What is true of any phone stays. */
export const namePhone = (text: string, seat: number): string =>
  text.replace(/(?<!always )\bthe phone\b/gi, PLAYERS[seat]!.avatar);

/**
 * Says in plain words what is going on, and what will happen next. In a crowd,
 * it is about the phone of `seat`.
 */
export function explain(state: State, seat?: number): Explanation {
  const { mood, title, text } = explainPhone(state, seat !== undefined);
  return seat === undefined
    ? { mood, title, text }
    : { mood, title: namePhone(title, seat), text: namePhone(text, seat) };
}

function explainPhone(
  { phone, screen, server, app }: State,
  isCrowd: boolean,
): Explanation {
  const ghost = screen.remotes.find(({ id }) => id !== phone.id);

  if (phone.page === "absent") {
    if (ghost) {
      return {
        mood: "warn",
        title: "The screen is waiting for a ghost",
        text: "The phone left without being able to say goodbye. The screen only sees silence, and may never get a `remote.disconnect`: start your own timer on `remote.interrupted` to free the place.",
      };
    }
    if (screen.page !== "open") {
      return {
        mood: "idle",
        title: "Nobody here",
        text: "Open the big screen first: it shows the QR code phones scan to join.",
      };
    }
    if (isCrowd) {
      return {
        mood: "idle",
        title: "One left, the others play on",
        text: "Each phone has its own link, so nothing changed for them. Scan the code again: a new id, so a new player for the screen.",
      };
    }
    return {
      mood: "idle",
      title: "Waiting for a phone",
      text: "The screen is registered on the signaling server, and its QR code holds its id. Scan it with the phone!",
    };
  }

  if (phone.page === "loading") {
    return {
      mood: "warn",
      title: "Same phone, brand new page",
      text: "The old page closed its connection as it left. The new one starts from scratch, but the tab remembers its id: for the screen, the same phone leaves with `remote.disconnect`, then joins with `remote.connect`.",
    };
  }

  if (phone.page === "locked") {
    const known = screen.remotes.some(
      ({ id, ice }) => id === phone.id && ice !== "connected",
    );
    if (!phone.conn) {
      return {
        mood: "warn",
        title: "Asleep in the middle of a reconnection",
        text: "The page is frozen, its retries too. They start over as soon as the phone is unlocked.",
      };
    }
    if (phone.lockedFor >= TIMING.lockKillsConnection) {
      return {
        mood: "bad",
        title: "Asleep for too long",
        text: "The connection did not survive, but nobody knows yet: the phone is frozen, and the screen only hears silence. Unlock it to see the repair.",
      };
    }
    return known
      ? {
          mood: "warn",
          title: "Interrupted, not disconnected",
          text: "The screen noticed the silence and got `remote.interrupted`. The connection still exists: unlock the phone now and it just resumes.",
        }
      : {
          mood: "idle",
          title: "Zzz… the phone is asleep",
          text: "Its page is frozen and stops answering. The screen has not noticed yet: a browser waits a few seconds before it worries.",
        };
  }

  if (phone.conn) {
    if (phone.grace !== null) {
      return {
        mood: "warn",
        title: "Good morning! Is the connection still alive?",
        text: `The page is shown again. The connection gets ${seconds(TIMING.shownAgainGrace)} to answer before the phone replaces it: ${seconds(phone.grace)} left.`,
      };
    }
    if (phone.conn.network !== phone.network) {
      return {
        mood: "warn",
        title: "Another network, another address",
        text: `The link was made for the old address, so nothing answers any more. ${phone.conn.ice === "disconnected" ? `The phone gives up on it in ${seconds(TIMING.fail - phone.conn.interruptedFor)}, then looks for the screen again.` : "The browsers take a few seconds to notice."}`,
      };
    }
    if (phone.conn.ice === "disconnected") {
      return {
        mood: "warn",
        title: "Interrupted: maybe it will come back",
        text: `Both sides hear silence. Nothing is retried yet, since the same connection may resume. The phone gives up on it in ${seconds(TIMING.fail - phone.conn.interruptedFor)}.`,
      };
    }
    if (!phone.online) {
      return {
        mood: "idle",
        title: "Cut, but nobody noticed yet",
        text: "Messages are stuck on the way. If the network comes back within a few seconds, no event is emitted at all.",
      };
    }
    if (!server.up || screen.signaling !== "on") {
      return {
        mood: "good",
        title: "Still talking, without the middleman",
        text: server.up
          ? `The server is back, but the screen does not register again by itself: ${isCrowd ? "the linked phones keep" : "this phone keeps"} playing, a new one can only join once the screen is reloaded.`
          : "The signaling server only introduces the two pages to each other. Their direct link does not go through it, so messages still arrive. Only new phones are stuck outside.",
      };
    }
    if (phone.signaling !== "on") {
      return {
        mood: "good",
        title: "Connected, and that is all that matters",
        text: "The phone lost its line to the signaling server, but not the direct link. The error is ignorable: it will join the server again if it ever has to reconnect.",
      };
    }
    if (phone.network === "blocked") {
      return {
        mood: "good",
        title: "Connected, through a TURN server",
        text: "This network blocks direct links, so a TURN server passes the messages along, if your app has one. It cannot read them, and it is not the signaling server: stop that one and see.",
      };
    }
    if (app.isNewTab) {
      return {
        mood: "good",
        title: "A new tab, so a new player",
        text: `The library keeps its id in \`sessionStorage\`, one per tab: this new tab is \`${phone.id}\`, and its score starts at 0. To know the player again, your app needs its own id, in \`localStorage\`.`,
      };
    }
    if (isCrowd) {
      return {
        mood: "good",
        title: "The phone has its own link to the screen",
        text: "Whatever breaks it does not touch the others. Pick another animal to act on its phone, or break something!",
      };
    }
    return {
      mood: "good",
      title: "Connected, phone to screen",
      text: "Messages go straight from one page to the other. Press +1 on the phone or 🎉 for the screen, then break something!",
    };
  }

  if (phone.unavailable) {
    return {
      mood: "bad",
      title: "Nobody by that name",
      text: "The signaling server does not know this screen. On a first connection no retry can fix that, so the phone stops there. Reload the screen, close the tab and scan again.",
    };
  }
  if (phone.signaling === "dead") {
    return {
      mood: "bad",
      title: "Cannot reach the signaling server",
      text: "Without it, the phone has no way to find the screen. Bring the network or the server back, close the tab and scan again.",
    };
  }
  if (!phone.everConnected) {
    return {
      mood: "idle",
      title: "Nice to meet you",
      text: "The phone asks the signaling server to introduce it to the screen, then the two open a direct link.",
    };
  }

  const attempt = (phone.loop?.attempt ?? 0) + 1;
  const wait = seconds(phone.loop?.remaining ?? 0);
  if (!phone.online) {
    return {
      mood: "bad",
      title: `Reconnecting, attempt ${attempt}`,
      text: `The phone keeps trying, waiting longer each time: 1, 2, 4, then 8 seconds. Next try in ${wait}, or at once if the network comes back.`,
    };
  }
  if (screen.page === "closed") {
    return {
      mood: "bad",
      title: `Reconnecting, attempt ${attempt}`,
      text: `The screen is gone, and the phone has no way to know whether it will return. It asks again in ${wait}.`,
    };
  }
  if (screen.page === "open" && ["off", "dead"].includes(screen.signaling)) {
    return {
      mood: "bad",
      title: `Reconnecting, attempt ${attempt}`,
      text: `The screen is there, but not registered on the signaling server, so the phone cannot find it. ${server.up ? "Reload the screen." : "Bring the server back, then reload the screen."}`,
    };
  }
  return {
    mood: "warn",
    title: `Reconnecting, attempt ${attempt}`,
    text: `It is always the phone that looks for the screen, never the other way round. If this try fails, the next one starts in ${wait}.`,
  };
}

/** Says what the browsers and PeerJS are doing, for the view under the hood. In a crowd, it is about the phone of `seat`. */
export function explainInside(state: State, seat?: number): string {
  const text = explainLayers(state);
  return seat === undefined ? text : namePhone(text, seat);
}

function explainLayers({ phone, screen, server, signals }: State): string {
  const travels = (kind: SignalKind) =>
    signals.some(
      (signal) =>
        signal.kind === kind &&
        !signal.held &&
        signal.lostFor === null &&
        signal.elapsed >= 0,
    );
  if (phone.page === "visible" && phone.exchange?.checkingFor != null) {
    return "Each browser now knows the addresses of the other, and tries them until one works.";
  }
  if (travels("expire")) {
    return "The server gives up on the offer it kept, and tells the phone.";
  }
  if (travels("answer")) {
    return "The screen accepts: its SDP answer goes back the same way, followed by the addresses where it can be reached, its ICE candidates.";
  }
  if (travels("offer")) {
    return "The phone sends an SDP offer, an invitation to connect, then the addresses where it can be reached, its ICE candidates. The server only passes them on.";
  }
  if (travels("register") || travels("open")) {
    return "A page registers on the signaling server with its id, so that messages can find it.";
  }
  if (server.heldFor > 0) {
    return `The server keeps the offer in case the screen shows up. ${seconds(TIMING.offerExpires - server.heldFor)} left before it answers \`peer-unavailable\`.`;
  }
  if (phone.page !== "visible") {
    return "";
  }
  if (!phone.conn) {
    return phone.everConnected
      ? `The old connection is closed for good, so a new one needs a new offer. The phone keeps its id, \`${phone.id}\`: that is how the screen will know it.`
      : "";
  }
  if (phone.conn.ice === "disconnected") {
    return `The browser's checks get no answer: \`iceConnectionState: "disconnected"\`. If they do again, it is the same connection, with no new offer.`;
  }
  if (phone.online && screen.signaling === "on" && phone.grace === null) {
    return "The signaling server carries nothing any more. The browsers check the direct link by themselves, every few seconds.";
  }
  return "";
}

/** Says what the application, not the library, does with the messages of a cut. */
export function explainApp({ app }: State): string {
  const { away, choice, pressed } = app;
  const count = `${pressed} ${pressed === 1 ? "message" : "messages"}`;
  if (choice === "send") {
    return `sends what you press, link or no link (${pressed} so far).`;
  }
  if (away) {
    return choice === "keep"
      ? `keeps what you press for later (${pressed} so far).`
      : `ignores what you press (${pressed} so far).`;
  }
  if (pressed === 0) {
    return "";
  }
  return choice === "keep"
    ? `sent the ${count} it had kept.`
    : `ignored ${count} during the cut, on purpose.`;
}
