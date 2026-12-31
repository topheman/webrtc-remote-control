import type { AppChoice, Layer, SignalKind, Step } from "./simulation";

/** One step of a story: something happens, one caption says what it means. */
export interface Beat {
  title: string;
  /** `backticks` mark code. */
  text: string;
  /** The same moment under the hood: who does the work, and what it does. */
  inside: [layer: Layer, text: string][];
  /** What to remember, on the last beat of a story. */
  lesson?: string;
  /** Actions, timed from the start of the beat. */
  steps?: Step[];
  /** How long the beat lasts on the simulated clock, in ms. */
  duration: number;
  /** Simulated time per real time: over 1 to skip a wait, under 1 for slow motion. */
  pace?: number;
  /** Whether to show the signaling messages. Under the hood, they always are. */
  signals?: boolean;
  /** Whether to show the errors of the `Peer`, along with the events. */
  errors?: boolean;
  /** The kind of message to open under the hood, the last one sent by default. */
  letter?: SignalKind;
  /** Changes what the simulated application does with the messages of a cut. */
  choose?: AppChoice;
  /** Whether to point out that the messages do not go through the server. */
  direct?: boolean;
  /** Whether to show the STUN server, and what the browsers ask it. */
  stun?: boolean;
  /** Whether the visitor may cut the signaling server. */
  unplug?: boolean;
  /** Whether the beat is about the application rather than the library. */
  app?: boolean;
}

export interface Story {
  id: string;
  icon: string;
  title: string;
  question: string;
  /** Whether the phone has already joined when the story starts. */
  connected: boolean;
  /** How many phones there are around the screen, one by default. */
  phones?: number;
  /** Whether to show the networks, and the ways between them. */
  ways?: boolean;
  /** Whether to open under the hood, whatever the visitor chose elsewhere. */
  inside?: boolean;
  beats: Beat[];
}

/** The stories about the library, in the order to watch them. */
export const STORIES: Story[] = [
  {
    id: "meet",
    icon: "🤝",
    title: "How they meet",
    question: "A phone scans a QR code. Then what?",
    connected: false,
    beats: [
      {
        title: "A screen waits for a phone",
        text: "It is registered on a signaling server, under an id. A phone needs that id to find it.",
        inside: [
          [
            "peerjs",
            "Holds a WebSocket open to the signaling server, which knows the page as `5c7e`.",
          ],
          [
            "library",
            "Keeps that id in `sessionStorage`, so the QR code survives a reload.",
          ],
        ],
        duration: 300,
      },
      {
        title: "What is in the QR code?",
        text: "Just a link to your phone page, with the id of the screen: `your.app/remote#5c7e`. Send it by e-mail, it works as well.",
        inside: [
          [
            "peerjs",
            "Gives your app the id `5c7e`. To call the screen it only needs that id, however it got to the phone: QR code, e-mail, chat…",
          ],
          ["library", "Draws nothing: the link and its QR code are up to you."],
        ],
        app: true,
        duration: 300,
      },
      {
        title: "The phone scans the code",
        text: "It registers on the same server, with an id of its own. Now both can be found.",
        inside: [
          [
            "peerjs",
            "`new Peer()` opens a WebSocket with the id `7f3a`. The server answers `OPEN`: it can be found.",
          ],
          ["library", "Waits for that answer before it calls the screen."],
        ],
        steps: [{ at: 0, action: "phone.open" }],
        duration: 250,
        pace: 0.08,
        signals: true,
      },
      {
        title: "It sends an invitation",
        text: "It says who is calling, and how it wants to talk. Its addresses follow. The server only passes them on.",
        inside: [
          [
            "library",
            "Stores `7f3a` in `sessionStorage`: a reload is the same phone, another tab a new one.",
          ],
          [
            "browser",
            "Writes an SDP offer, and lists its addresses: the ICE candidates.",
          ],
          ["peerjs", "Sends them to `5c7e`, through the server."],
        ],
        duration: 150,
        pace: 0.05,
        signals: true,
        letter: "offer",
      },
      {
        title: "The screen accepts",
        text: "Its answer goes back the same way, with its own address.",
        inside: [
          [
            "browser",
            "On the screen, reads the offer, writes an SDP answer, and lists its own candidates.",
          ],
          ["peerjs", "Sends them back to `7f3a`, the same way."],
        ],
        duration: 300,
        pace: 0.06,
        signals: true,
        letter: "answer",
      },
      {
        title: "The direct link opens",
        text: "The two browsers now talk to each other. The bubbles are what your code gets: `remote.connect` on the screen.",
        inside: [
          [
            "browser",
            "Tries the addresses in pairs until one works. The encrypted `RTCDataChannel` then fires `open` on both sides.",
          ],
          [
            "library",
            "Turns `open` into `remote.connect` on the screen, and `bindConnection()` resolves on the phone.",
          ],
        ],
        duration: 500,
        pace: 0.25,
      },
      {
        title: "The middleman steps aside",
        text: "Messages go straight to the screen. Unplug the server and press +1: it still arrives.",
        inside: [
          [
            "browser",
            "Carries the messages from page to page. Unplug the server and press +1: it still arrives.",
          ],
          ["peerjs", "Keeps its WebSocket open, for a next call."],
        ],
        lesson: "The server introduces them. It never sees your messages.",
        direct: true,
        unplug: true,
        steps: [
          { at: 600, action: "message.send" },
          { at: 1500, action: "message.send" },
          { at: 2400, action: "message.send" },
        ],
        duration: 3300,
      },
    ],
  },
  {
    id: "blip",
    icon: "🛗",
    title: "A 3-second lift ride",
    question: "Does a tiny cut break anything?",
    connected: true,
    beats: [
      {
        title: "The lift doors close",
        text: "No more network. Neither side knows yet: a browser waits a few seconds before it worries.",
        inside: [
          [
            "browser",
            'Nothing gets through, but still `connectionState: "connected"` for a few seconds.',
          ],
          [
            "peerjs",
            'May lose its WebSocket, only used for signaling: `error.type: "network"`.',
          ],
          [
            "library",
            "`isIgnorableError` says true: the direct link does not need that WebSocket.",
          ],
        ],
        steps: [{ at: 500, action: "network.off" }],
        duration: 3000,
      },
      {
        title: "The doors open again",
        text: "The network is back before anyone noticed, and the same link carries on.",
        inside: [
          [
            "browser",
            "The checks get answers again, before it had reported anything.",
          ],
          ["library", "Saw no change on the link, so it emits nothing."],
        ],
        lesson: "A very short cut emits no event. Nothing to handle.",
        steps: [
          { at: 400, action: "network.on" },
          { at: 1100, action: "message.send" },
        ],
        duration: 2000,
      },
    ],
  },
  {
    id: "pocket",
    icon: "👖",
    title: "Phone in the pocket",
    question: "Locked for a few seconds. Is it gone?",
    connected: true,
    beats: [
      {
        title: "The phone falls asleep",
        text: "Its page is frozen and stops answering. The screen has not noticed yet.",
        inside: [
          [
            "browser",
            "The frozen phone no longer answers the checks of the screen's browser.",
          ],
        ],
        steps: [{ at: 500, action: "phone.lock" }],
        duration: 2000,
      },
      {
        title: "The screen hears silence",
        text: "It gets `remote.interrupted`: something is wrong, but the link still exists. Keep the player's place.",
        inside: [
          [
            "browser",
            'On the screen, fires `iceconnectionstatechange`, with `iceConnectionState: "disconnected"`.',
          ],
          [
            "library",
            "Turns that into `remote.interrupted`, and closes nothing.",
          ],
        ],
        duration: 7000,
        pace: 2.5,
      },
      {
        title: "Out of the pocket",
        text: "The same link answers again: `remote.resumed`. The phone never knew.",
        inside: [
          [
            "browser",
            'The checks get answers: `iceConnectionState: "connected"`, with no new offer.',
          ],
          [
            "library",
            "`remote.resumed` on the screen. The phone gives the link 2 s to answer.",
          ],
        ],
        lesson: "Interrupted is not disconnected. Wait before you say goodbye.",
        steps: [{ at: 500, action: "phone.unlock" }],
        duration: 1500,
      },
    ],
  },
  {
    id: "coffee",
    icon: "☕",
    title: "Coffee break",
    question: "And if it sleeps for much longer?",
    connected: true,
    beats: [
      {
        title: "Locked, and left on the table",
        text: "As before, the screen ends up with `remote.interrupted`.",
        inside: [
          [
            "browser",
            '`iceConnectionState: "disconnected"` on the screen. On the phone, the page runs no code at all.',
          ],
          ["library", "`remote.interrupted` on the screen."],
        ],
        steps: [{ at: 500, action: "phone.lock" }],
        duration: 6500,
        pace: 2.5,
      },
      {
        title: "Half a minute goes by",
        text: "The link dies, and nobody knows: the phone is frozen, the screen only hears silence.",
        inside: [
          [
            "browser",
            "The link dies while the page is frozen, so no code can hear about it.",
          ],
          ["library", "Has to wait for the page to wake up."],
        ],
        duration: 30_000,
        pace: 10,
      },
      {
        title: "Anybody there?",
        text: "The phone wakes up. The library gives the old link 2 seconds to answer.",
        inside: [
          ["peerjs", 'Finds its WebSocket closed: `error.type: "network"`.'],
          [
            "browser",
            'On the phone too, `iceConnectionState: "disconnected"`.',
          ],
          ["library", "Hears `visibilitychange`, and gives the link 2 s."],
        ],
        steps: [{ at: 400, action: "phone.unlock" }],
        duration: 2300,
      },
      {
        title: "No answer: it starts again",
        text: "The phone gets `remote.disconnect`, then sends a new invitation, with the same id as before.",
        inside: [
          [
            "library",
            "Closes the dead link: `remote.disconnect`, then `remote.reconnecting`.",
          ],
          ["peerjs", "Registers again, with the same id."],
          ["browser", "Writes a new offer: a closed link cannot be reopened."],
        ],
        duration: 450,
        pace: 0.1,
        signals: true,
        letter: "offer",
      },
      {
        title: "New link, same player",
        text: "The screen sees that id leave, then come back. The phone gets `remote.reconnect`.",
        inside: [
          [
            "library",
            "The screen knows this id: `remote.disconnect` for the old link, `remote.connect` for the new one.",
          ],
          ["browser", "New offer, new keys. Only the id is the same."],
        ],
        lesson: "Store the score under the id, and the player finds it again.",
        steps: [{ at: 600, action: "message.send" }],
        duration: 1600,
      },
    ],
  },
  {
    id: "tunnel",
    icon: "🚇",
    title: "Through the tunnel",
    question: "How does the phone find its way back?",
    connected: true,
    beats: [
      {
        title: "Into the tunnel",
        text: "After a few seconds of silence, both sides get `remote.interrupted`.",
        inside: [
          ["peerjs", 'The WebSocket is lost: `error.type: "network"`.'],
          [
            "browser",
            'A few seconds later, `iceConnectionState: "disconnected"` on both sides.',
          ],
          [
            "library",
            "`remote.interrupted`. No retry yet: the link may come back.",
          ],
        ],
        steps: [{ at: 500, action: "network.off" }],
        duration: 6000,
        pace: 2,
      },
      {
        title: "The phone gives up on the link",
        text: "It gets `remote.disconnect`, and the library starts to look for the screen again. The screen closes nothing: it keeps the place.",
        inside: [
          ["browser", 'Soon after, on the phone: `connectionState: "failed"`.'],
          [
            "library",
            "Closes the link itself, as Chrome may never tell PeerJS: `remote.disconnect`, then the first `remote.reconnecting`.",
          ],
          ["peerjs", 'Cannot reach the server: `error.type: "network"`.'],
        ],
        duration: 10_000,
        pace: 3.5,
      },
      {
        title: "It tries, and tries again",
        text: "Each `remote.reconnecting` comes with its number and its delay: 1, 2, 4, then 8 seconds.",
        inside: [
          [
            "library",
            "Tries after 1, 2, 4, then every 8 seconds, for as long as it takes.",
          ],
          [
            "peerjs",
            'Each try starts with the signaling server, and stops there: `error.type: "network"`.',
          ],
        ],
        duration: 10_000,
        pace: 2.5,
      },
      {
        title: "Light!",
        text: "The network is back, so the phone does not wait for its next turn: it tries at once.",
        inside: [
          ["library", "Hears `online`, and starts over from the first delay."],
          ["peerjs", "Registers again, then sends an offer."],
          ["browser", "Opens a new direct link."],
        ],
        lesson: "The library does the retries. Your code only shows them.",
        steps: [{ at: 500, action: "network.on" }],
        duration: 2000,
        pace: 0.6,
      },
    ],
  },
  {
    id: "reload",
    icon: "🔄",
    title: "Oops, F5",
    question: "Someone reloads the big screen.",
    connected: true,
    beats: [
      {
        title: "Someone presses F5",
        text: "The links of the screen close along with its page, so the phone gets `remote.disconnect` at once.",
        inside: [
          [
            "browser",
            "Closes the link along with the page: on the phone, the `RTCDataChannel` fires `close`.",
          ],
          [
            "library",
            "On the phone: `remote.disconnect`, and a first try at once.",
          ],
        ],
        steps: [
          { at: 600, action: "message.send" },
          { at: 1400, action: "message.send" },
          { at: 3400, action: "screen.reload" },
        ],
        duration: 3600,
      },
      {
        title: "The phone knocks on the door",
        text: "It is always the phone that looks for the screen. The server keeps its invitation for a few seconds.",
        inside: [
          [
            "peerjs",
            "Sends an offer to `5c7e`. The server keeps it about 5 s for an absent page.",
          ],
          [
            "library",
            "Does not wait for the verdict: its next try sends a newer offer.",
          ],
        ],
        duration: 1300,
        pace: 0.4,
        signals: true,
      },
      {
        title: "Same id, same QR code",
        text: "The new page takes back the id of the old one, so the invitation finds it. They are linked again.",
        inside: [
          ["library", "Reads `5c7e` back from `sessionStorage`."],
          ["peerjs", "Registers with it, gets the kept offers."],
          ["browser", "Answers the newest: a new link opens."],
        ],
        lesson:
          "The library repairs the link. The count is still there because this app saved it.",
        duration: 1200,
        pace: 0.25,
        signals: true,
      },
    ],
  },
  {
    id: "bye",
    icon: "👋",
    title: "Closing the tab",
    question: "How soon does the screen know?",
    connected: true,
    beats: [
      {
        title: "A polite goodbye",
        text: "The page closes its link as it leaves. The screen gets `remote.disconnect` at once.",
        inside: [
          ["library", "Hears `pagehide` on the phone, and closes the link."],
          [
            "browser",
            "Carries the news: on the screen, the `RTCDataChannel` fires `close`.",
          ],
        ],
        steps: [{ at: 700, action: "phone.close" }],
        duration: 1500,
      },
      {
        title: "Another player joins",
        text: "A new phone, a new id, a new `remote.connect`.",
        inside: [
          [
            "peerjs",
            "A new tab has no id stored, so it gets a new one: `c21e`.",
          ],
          ["library", "For the screen, a new id is somebody new."],
        ],
        lesson:
          "To know a player again in a new tab, your app needs its own id, in `localStorage`.",
        steps: [{ at: 400, action: "phone.open" }],
        duration: 1500,
      },
      {
        title: "This one leaves without a word",
        text: "Its network is cut, then its tab is closed. The goodbye never reaches the screen.",
        inside: [
          ["library", "Hears `pagehide` and closes the link, as before."],
          ["browser", "Has no network left to carry the news."],
        ],
        steps: [
          { at: 500, action: "network.off" },
          { at: 1500, action: "phone.close" },
        ],
        duration: 2500,
      },
      {
        title: "The screen waits for a ghost",
        text: "It gets `remote.interrupted`, and maybe nothing after that.",
        inside: [
          [
            "browser",
            '`iceConnectionState: "disconnected"` on the screen. What comes next depends on the browser.',
          ],
          ["library", "`remote.interrupted`. It closes nothing by itself."],
        ],
        lesson: "Start a timer on `remote.interrupted` to free the place.",
        duration: 6000,
        pace: 2,
      },
    ],
  },
  {
    id: "crowd",
    icon: "👥",
    title: "Several phones",
    question: "Three friends, one screen. How does it cope?",
    connected: false,
    phones: 3,
    beats: [
      {
        title: "Three friends scan the same code",
        text: "One link for everybody: the QR code only holds the id of the screen. Each phone gets its own id, and the screen one `remote.connect` for each.",
        inside: [
          [
            "peerjs",
            "Each phone registers under its own id, then sends its own offer to `5c7e`.",
          ],
          [
            "browser",
            "Opens one `RTCPeerConnection` per phone: the screen now holds three.",
          ],
        ],
        steps: [
          { at: 100, action: "phone.open" },
          { at: 400, action: "phone.open", phone: 1 },
          { at: 700, action: "phone.open", phone: 2 },
        ],
        duration: 2200,
        pace: 0.5,
        signals: true,
      },
      {
        title: "One link per phone",
        text: "Every message comes with the id of its sender, so your app can keep a score for each.",
        inside: [
          [
            "browser",
            "Three links that know nothing of each other. None goes from phone to phone.",
          ],
          ["library", "Emits `data` with the `id` of the phone that sent it."],
        ],
        steps: [
          { at: 500, action: "message.send", phone: 1 },
          { at: 1000, action: "message.send" },
          { at: 1500, action: "message.send", phone: 2 },
          { at: 2000, action: "message.send", phone: 1 },
        ],
        duration: 3000,
      },
      {
        title: "The screen answers: all, or just one",
        text: "`sendAll()` reaches every phone, `sendTo(id)` a single one. Phones only talk to each other through the screen.",
        inside: [
          [
            "library",
            "`sendAll()` sends the message on each link in turn. `sendTo(id)` picks the link of that id.",
          ],
          ["browser", "Carries both ways on the same data channel."],
        ],
        steps: [
          { at: 600, action: "screen.sendAll" },
          { at: 2600, action: "screen.sendTo", phone: 1 },
        ],
        duration: 4000,
      },
      {
        title: "One goes into a tunnel",
        text: "The screen gets `remote.interrupted` with the id of 🐼. The two others play on, as if nothing had happened.",
        inside: [
          [
            "browser",
            '`iceConnectionState: "disconnected"` on one connection out of three.',
          ],
          [
            "library",
            "Emits `remote.interrupted` with one id. The others get no event at all.",
          ],
        ],
        steps: [
          { at: 300, action: "network.off", phone: 1 },
          { at: 2000, action: "message.send" },
          { at: 3500, action: "message.send", phone: 2 },
          { at: 6000, action: "message.send" },
        ],
        duration: 7200,
        pace: 1.8,
      },
      {
        title: "Back, with its score",
        text: "The old link is dead, so 🐼 opens a new one, under the same id. That is how your app finds its score again.",
        inside: [
          [
            "library",
            "Closes the dead link and tries again. On the screen: `remote.disconnect`, then `remote.connect`, both with the id `b90d`.",
          ],
          ["browser", "Opens a new link for that phone only."],
        ],
        lesson:
          "One screen, one link per phone: what breaks for one does not touch the others.",
        steps: [
          { at: 10_000, action: "network.on", phone: 1 },
          { at: 12_800, action: "message.send", phone: 1 },
        ],
        duration: 14_000,
        pace: 3.5,
      },
    ],
  },
  {
    id: "server",
    icon: "🔌",
    title: "Signaling server down",
    question: "The middleman is gone. Can they still talk?",
    connected: true,
    beats: [
      {
        title: "Someone trips over the cable",
        text: "Both sides get a `network` error. On the phone, `isIgnorableError` says it can be ignored: it is still linked.",
        inside: [
          [
            "peerjs",
            'Both WebSockets close: `error.type: "network"` on each side.',
          ],
          [
            "library",
            "`isIgnorableError` says true on a linked phone. On the screen the error matters: nobody new can join.",
          ],
        ],
        steps: [{ at: 600, action: "server.off" }],
        duration: 1600,
        errors: true,
      },
      {
        title: "Still talking",
        text: "The direct link does not go through the server, so every +1 still arrives.",
        inside: [
          [
            "browser",
            "The data channel goes from page to page. The signaling server was never on its path.",
          ],
          ["peerjs", "Needs that server only to send an offer or an answer."],
        ],
        direct: true,
        steps: [
          { at: 600, action: "message.send" },
          { at: 1500, action: "message.send" },
          { at: 2400, action: "message.send" },
        ],
        duration: 3300,
      },
      {
        title: "The server is back",
        text: "It knows nobody any more, and the screen does not register again by itself. The linked phone sees no difference.",
        inside: [
          [
            "peerjs",
            "Does not open a closed WebSocket again by itself: the server does not know `5c7e`.",
          ],
          [
            "library",
            "Has the phone register again, but only when it must reconnect. On the screen, it does nothing.",
          ],
        ],
        steps: [
          { at: 600, action: "server.on" },
          { at: 1600, action: "message.send" },
        ],
        duration: 2500,
      },
      {
        title: "A new phone finds nobody",
        text: "Another phone scans the code, but the server does not know the screen: `peer-unavailable`. On a first connection, the phone then stops trying.",
        inside: [
          [
            "peerjs",
            'Sends an offer to `5c7e`. The server keeps it about 5 s, then answers `EXPIRE`: `error.type: "peer-unavailable"`.',
          ],
          [
            "library",
            "Tries again while no answer comes, but this error ends a first connection: the id is wrong, or the screen is gone.",
          ],
        ],
        steps: [
          { at: 500, action: "phone.close" },
          { at: 1300, action: "phone.open" },
        ],
        duration: 8000,
        pace: 2,
        errors: true,
      },
      {
        title: "Reload the screen",
        text: "Its page registers with the same id, so the same QR code works again. The phone scans it once more, and joins.",
        inside: [
          ["library", "Reads `5c7e` back from `sessionStorage`."],
          ["peerjs", "Registers with it: phones can find the screen again."],
        ],
        lesson:
          "Once the server is back, reload the screen to let new players in.",
        steps: [
          { at: 500, action: "screen.reload" },
          { at: 2600, action: "phone.close" },
          { at: 3300, action: "phone.open" },
          { at: 5000, action: "message.send" },
        ],
        duration: 6000,
      },
    ],
  },
  {
    id: "messages",
    icon: "💌",
    title: "And my messages?",
    question: "+1 pressed during a cut: lost or not?",
    connected: true,
    beats: [
      {
        title: "The link is cut",
        text: "The library tells your app with `remote.interrupted`. It never keeps a message for you.",
        inside: [
          ["browser", '`iceConnectionState: "disconnected"` on both sides.'],
          [
            "library",
            "`remote.interrupted`. It has no queue for what you send meanwhile.",
          ],
        ],
        steps: [{ at: 500, action: "network.off" }],
        duration: 6000,
        pace: 2,
      },
      {
        title: "An app that does nothing special",
        text: "It calls `send()` as usual. No error, but no promise either: the message may never arrive.",
        inside: [
          [
            "library",
            "The link still exists, so `send()` hands it the message. No error, and nothing says that it did not arrive.",
          ],
          ["browser", "Holds the message: nobody answers at the other end."],
        ],
        choose: "send",
        app: true,
        steps: [
          { at: 400, action: "message.send" },
          { at: 1000, action: "message.send" },
        ],
        duration: 2200,
      },
      {
        title: "Then the link closes",
        text: "`remote.disconnect`: what was waiting is lost. From here, `send()` throws, or drops the message without a word.",
        inside: [
          ["browser", "Drops the messages it held, along with the link."],
          [
            "library",
            "`remote.disconnect`. Until there is a new link, `send()` throws or silently drops: this app must not call it.",
          ],
        ],
        app: true,
        steps: [{ at: 8300, action: "message.send" }],
        duration: 9500,
        pace: 2.5,
      },
      {
        title: "Another app ignores them",
        text: "For a joystick, a late move is a wrong move: what is pressed now is dropped.",
        inside: [
          [
            "library",
            "Has nothing to do here: as long as it is cut, this app does not call `send()`.",
          ],
        ],
        choose: "ignore",
        app: true,
        steps: [
          { at: 400, action: "message.send" },
          { at: 1000, action: "message.send" },
        ],
        duration: 2200,
      },
      {
        title: "Back, and the count has not moved",
        text: "The app gets `remote.reconnect`, and new messages go through again.",
        inside: [
          ["browser", "Opens a new link."],
          ["library", "`remote.reconnect` on the phone: `send()` works again."],
        ],
        steps: [
          { at: 400, action: "network.on" },
          { at: 2000, action: "message.send" },
        ],
        duration: 3000,
      },
      {
        title: "A third app keeps them",
        text: "For a vote, late is better than never: at the next cut, this app puts them aside.",
        inside: [
          [
            "library",
            "Emits the same event as before. The list of kept messages is in the app's own code.",
          ],
        ],
        choose: "keep",
        app: true,
        steps: [
          { at: 300, action: "network.off" },
          { at: 6000, action: "message.send" },
          { at: 6900, action: "message.send" },
        ],
        duration: 7800,
        pace: 1.8,
      },
      {
        title: "Back, and it sends them",
        text: "On `remote.resumed`, the app sends what it had kept. After a longer cut: on `remote.reconnect`.",
        inside: [
          ["library", "Emits `remote.resumed`, nothing more."],
          ["browser", "Carries what the app sends, as usual."],
        ],
        lesson: "The library says when. Keep or ignore: your app decides.",
        app: true,
        steps: [{ at: 400, action: "network.on" }],
        duration: 2200,
      },
    ],
  },
];

/** Not a story: the visitor decides what happens, for as long as they want. */
export const FREE_PLAY: Story = {
  id: "play",
  icon: "🎮",
  title: "Your turn",
  question: "Cut, lock, reload: break it yourself.",
  connected: false,
  beats: [
    { title: "", text: "", inside: [], duration: Infinity, errors: true },
  ],
};

/** Stories about what WebRTC does by itself, apart from the others. */
export const WEBRTC_STORIES: Story[] = [
  {
    id: "ways",
    icon: "🧭",
    title: "Finding a way",
    question: "Which way do the messages really go?",
    connected: false,
    ways: true,
    inside: true,
    beats: [
      {
        title: "The phone scans the code",
        text: "Both are now known to the signaling server, but neither knows where the other one is.",
        inside: [
          [
            "peerjs",
            "Registers the phone as `7f3a`. From the QR code, it knows the id of the screen: `5c7e`.",
          ],
          [
            "browser",
            "Cannot call an id: it needs an address, and the server has none to give.",
          ],
        ],
        steps: [{ at: 0, action: "phone.open" }],
        duration: 250,
        pace: 0.08,
        signals: true,
      },
      {
        title: "What is my address?",
        text: "The phone only knows its address on the Wi-Fi. A STUN server tells it the one the Internet sees.",
        inside: [
          [
            "browser",
            "Writes the SDP offer. Behind a router (NAT), it only knows its private address: it asks the STUN server “which address do you see me at?”",
          ],
          [
            "peerjs",
            "Sends the offer without waiting. It also names the STUN server to ask: one of Google's, by default.",
          ],
        ],
        duration: 200,
        pace: 0.05,
        letter: "offer",
        stun: true,
      },
      {
        title: "It lists its addresses",
        text: "The phone sends every address where it may be reached. The signaling server only passes them on.",
        inside: [
          [
            "browser",
            "Gathers its ICE candidates: its address on the Wi-Fi (`host`, hidden as `….local`), and its public one, like `203.0.113.7`, seen by the STUN server (`srflx`, “server reflexive”: as in a mirror).",
          ],
          ["peerjs", "Sends them via the signaling server."],
        ],
        duration: 200,
        pace: 0.05,
        signals: true,
        letter: "candidate",
        stun: true,
      },
      {
        title: "The screen does the same",
        text: "It asks too, then answers. On the same Wi-Fi, both have the same public address: only the port differs.",
        inside: [
          [
            "browser",
            "On the screen, writes an SDP answer, asks the STUN server, and gathers its own candidates.",
          ],
          ["peerjs", "Sends them back to `7f3a`, the same way."],
        ],
        duration: 400,
        pace: 0.05,
        signals: true,
        letter: "candidate",
        stun: true,
      },
      {
        title: "In the same room",
        text: "They try the addresses, and the best way works: the Wi-Fi they share. Messages never go out to the Internet.",
        inside: [
          [
            "browser",
            "ICE tries the addresses in pairs. On one network, the two `host` ones reach each other: the best way there is.",
          ],
          ["library", "`send()` is the same, whatever the way."],
        ],
        steps: [
          { at: 900, action: "message.send" },
          { at: 1800, action: "message.send" },
        ],
        duration: 2700,
      },
      {
        title: "The phone walks out",
        text: "From Wi-Fi to 5G, its address changes and the old way leads nowhere. PeerJS alone would not call again: the library does, and finds the screen.",
        inside: [
          ["browser", 'The link is silent, then `connectionState: "failed"`.'],
          [
            "peerjs",
            "Only watches ICE, which may never fail in Chrome. Would not call again.",
          ],
          [
            "library",
            "Closes the dead link, has PeerJS call again. `remote.reconnect`: the same `7f3a`.",
          ],
        ],
        letter: "offer",
        steps: [{ at: 500, action: "network.mobile" }],
        duration: 17_000,
        pace: 5,
      },
      {
        title: "Across the Internet",
        text: "Each side knows the public address of the other, so messages still go straight, with no server on the way.",
        inside: [
          [
            "browser",
            "Asked a STUN server for its public address: the `srflx` candidate. That pair works.",
          ],
          [
            "peerjs",
            "Sets a STUN server by default. It gives an address, and never sees a message.",
          ],
        ],
        steps: [
          { at: 500, action: "message.send" },
          { at: 1400, action: "message.send" },
        ],
        duration: 2300,
        stun: true,
      },
      {
        title: "A network that says no",
        text: "Some networks, often in offices, block direct links: a firewall, or a strict router. The phone loses the screen, and looks for it again.",
        inside: [
          [
            "browser",
            "Gathers new candidates. A TURN server adds one more: the `relay` address.",
          ],
          [
            "peerjs",
            "Provides none that works: list a TURN server of your own in `iceServers`.",
          ],
          [
            "library",
            "Tries again: has PeerJS register as `7f3a` and call the screen. No link yet.",
          ],
        ],
        letter: "offer",
        steps: [{ at: 500, action: "network.blocked" }],
        duration: 16_050,
        pace: 5,
      },
      {
        title: "Plan B: the TURN server",
        text: "Direct ways first: both fail, even at the address STUN gave. So the browsers fall back to the TURN server, which passes everything along.",
        inside: [
          [
            "browser",
            "`host` ✗: not the same network. `srflx` ✗: this router (a “symmetric NAT”) opens a new port for each destination, so the one STUN saw is no use to the screen. Only `relay` answers.",
          ],
          [
            "peerjs",
            "Without a TURN server in `iceServers`, it would end here, with no link.",
          ],
        ],
        duration: 250,
        pace: 0.025,
        stun: true,
      },
      {
        title: "Now cut the signaling server",
        text: "Messages still arrive. The TURN server carries them, but only the two pages can read them.",
        inside: [
          [
            "browser",
            "Encrypts from page to page (DTLS): the TURN server cannot read it.",
          ],
          ["peerjs", "Loses its WebSocket: harmless while linked."],
        ],
        lesson:
          "Direct if possible, relayed if not. Never through the signaling server.",
        steps: [
          { at: 400, action: "message.send" },
          { at: 1300, action: "server.off" },
          { at: 2100, action: "message.send" },
          { at: 2900, action: "message.send" },
        ],
        duration: 3800,
      },
    ],
  },
];
