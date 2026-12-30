import { SCREEN_ID } from "./simulation";
import type { Envelope, Network } from "./simulation";

export interface OpenedEnvelope {
  title: string;
  /** What the message is for, in one or two sentences. */
  text: string;
  /** Each line of the message, with what it means when it is worth telling. */
  lines: [code: string, note?: string][];
  /** The same message as it travels, in one or more blocks. */
  raw: { title: string; code: string }[];
}

/** Letters and digits made from `seed`, always the same ones for the same seed. */
function scramble(seed: string, length: number, alphabet: string): string {
  let hash = 7;
  let result = "";
  for (let index = 0; index < length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index % seed.length) + index) % 99_991;
    result += alphabet[hash % alphabet.length];
  }
  return result;
}

const LETTERS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";

const HEX = "0123456789ABCDEF";

/** What makes a connection unique, new for each one like the real ones. */
const secretsOf = (seed: string) => ({
  ufrag: scramble(seed, 4, LETTERS),
  pwd: scramble(`${seed}pwd`, 24, LETTERS),
  fingerprint: scramble(seed, 64, HEX).match(/../g)!.join(":"),
});

/** A whole session description, line for line what Chrome writes for a data channel. */
function sessionDescription(kind: "offer" | "answer", seed: string): string {
  const { ufrag, pwd, fingerprint } = secretsOf(seed);
  return [
    "v=0",
    `o=- 4${scramble(seed, 18, "0123456789")} 2 IN IP4 127.0.0.1`,
    "s=-",
    "t=0 0",
    "a=group:BUNDLE 0",
    "a=extmap-allow-mixed",
    "a=msid-semantic: WMS",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "c=IN IP4 0.0.0.0",
    `a=ice-ufrag:${ufrag}`,
    `a=ice-pwd:${pwd}`,
    "a=ice-options:trickle",
    `a=fingerprint:sha-256 ${fingerprint}`,
    `a=setup:${kind === "offer" ? "actpass" : "active"}`,
    "a=mid:0",
    "a=sctp-port:5000",
    "a=max-message-size:262144",
    "",
  ].join("\r\n");
}

/** A shortened session description, new for each connection like a real one. */
function describe(
  kind: "offer" | "answer",
  seed: string,
): OpenedEnvelope["lines"] {
  const { ufrag, pwd, fingerprint } = secretsOf(seed);
  const isOffer = kind === "offer";
  return [
    [`type: "${kind}"`, isOffer ? "Shall we talk?" : "Yes, and here is how."],
    [
      "m=application … webrtc-datachannel",
      "What for: exchanging data. No sound, no video.",
    ],
    [
      `a=ice-ufrag:${ufrag}`,
      "A name made up for this connection only: a new connection gets a new one.",
    ],
    [
      `a=ice-pwd:${pwd.slice(0, 10)}…`,
      "The password that goes with it, so nobody else can answer.",
    ],
    [
      `a=fingerprint:sha-256 ${fingerprint.slice(0, 17)}…`,
      "What to recognise the other side by: the direct link is encrypted.",
    ],
    [
      `a=setup:${isOffer ? "actpass" : "active"}`,
      isOffer
        ? "Who starts the encryption: you choose."
        : "Who starts the encryption: I do.",
    ],
  ];
}

/** The public address of each network, shared by all its devices. */
export const PUBLIC_ADDRESSES: Record<Network, string> = {
  wifi: "203.0.113.7",
  mobile: "192.0.2.24",
  blocked: "192.0.2.180",
};

/** What tells the candidates of the two sides apart. */
const PORTS = {
  phone: { local: 54321, public: 61002, relay: 50124 },
  screen: { local: 49876, public: 61017, relay: 50107 },
};

const SERVER_MESSAGE = "WebSocket message";

const block = (message: object, title = SERVER_MESSAGE) => ({
  title,
  code: JSON.stringify(message, null, 2),
});

/** What is written in a message of the signaling server: explained, then raw. */
export function openEnvelope(envelope: Envelope): OpenedEnvelope {
  const { kind, from, to, phoneId, exchange, network } = envelope;
  const idOf = (side: Envelope["from"]) =>
    side === "phone" ? phoneId : SCREEN_ID;
  const seed = `${from}-${phoneId}-${exchange}`;
  const connectionId = `dc_${scramble(`${phoneId}-${exchange}`, 11, "0123456789abcdefghijklmnopqrstuvwxyz")}`;
  const route = { dst: idOf(to), src: idOf(from) };
  /** An offer or an answer: the description alone, then the message around it. */
  const describeRaw = (type: "offer" | "answer", rest = {}) => {
    const sdp = sessionDescription(type, seed);
    return [
      { title: "The SDP", code: sdp.trimEnd().replaceAll("\r\n", "\n") },
      block(
        {
          type: type.toUpperCase(),
          payload: { sdp: { type, sdp }, type: "data", connectionId, ...rest },
          ...route,
        },
        `The ${SERVER_MESSAGE} that carries it`,
      ),
    ];
  };
  const address: OpenedEnvelope["lines"] = [
    [`src: "${idOf(from)}"`, `The id of the ${from}, added by the server.`],
    [`dst: "${idOf(to)}"`, `The id of the ${to}: where the server takes it.`],
    [
      `connectionId: "${connectionId}"`,
      "Which connection this is about. A reconnection has a new one, but the ids above stay.",
    ],
  ];
  switch (kind) {
    case "register":
      return {
        title: "Registration",
        text: `The ${from} opens a WebSocket to the signaling server and says who it is.`,
        lines: [
          [
            `wss://…/peerjs?id=${idOf(from)}`,
            "The server hands it out on a first visit. After a reload, the library gives the same one again, so the others still know the page.",
          ],
        ],
        raw: [
          {
            title: "WebSocket address",
            code: `wss://0.peerjs.com/peerjs?key=peerjs&id=${idOf(from)}&token=${scramble(seed, 11, "0123456789abcdefghijklmnopqrstuvwxyz")}&version=1.5.5`,
          },
        ],
      };
    case "open":
      return {
        title: "OPEN",
        text: `The id is free, so the ${to} is registered. It can be found by its id from now on.`,
        lines: [[`type: "OPEN"`]],
        raw: [block({ type: "OPEN" })],
      };
    case "expire":
      return {
        title: "EXPIRE",
        text: "The server kept the offer for about 5 s, and the screen never showed up. PeerJS turns this into the error `peer-unavailable`.",
        lines: [
          [`type: "EXPIRE"`],
          [`src: "${SCREEN_ID}"`, "The id nobody answers to."],
        ],
        raw: [block({ type: "EXPIRE", src: SCREEN_ID, dst: phoneId })],
      };
    case "offer":
      return {
        title: "SDP offer",
        text: "An invitation. The browser writes down how it wants to talk, and PeerJS sends it to the screen's id. It holds no address yet: those are the candidates.",
        lines: [...address, ...describe("offer", seed)],
        raw: describeRaw("offer", {
          metadata: "from-webrtc-remote-control",
          label: connectionId,
          reliable: false,
          serialization: "json",
        }),
      };
    case "answer":
      return {
        title: "SDP answer",
        text: "The reply to the invitation: the same kind of description, written by the screen's browser.",
        lines: [...address, ...describe("answer", seed)],
        raw: describeRaw("answer"),
      };
    case "candidate": {
      const name = scramble(seed, 32, "0123456789abcdef").replace(
        /(.{8})(.{4})(.{4})(.{4})(.{12})/,
        "$1-$2-$3-$4-$5",
      );
      const { ufrag } = secretsOf(seed);
      const publicIp = PUBLIC_ADDRESSES[network];
      const ports = PORTS[from === "phone" ? "phone" : "screen"];
      const candidates = [
        `candidate:4182171937 1 udp 2113937151 ${name}.local ${ports.local} typ host generation 0 ufrag ${ufrag} network-cost 999`,
        `candidate:842163049 1 udp 1677729535 ${publicIp} ${ports.public} typ srflx raddr 0.0.0.0 rport 0 generation 0 ufrag ${ufrag} network-cost 999`,
        `candidate:2904717613 1 udp 41885439 198.51.100.4 ${ports.relay} typ relay raddr ${publicIp} rport ${ports.public} generation 0 ufrag ${ufrag} network-cost 999`,
      ];
      return {
        title: "ICE candidates",
        text: `Three ways to reach the same ${from}. The browsers try the pairs until one works. In real life, each address travels in a message of its own.`,
        lines: [
          ...address,
          [
            `candidate: udp ${name.slice(0, 8)}….local ${ports.local} typ host`,
            `The ${from} on its own network. The real address looks like \`192.168.1.24\`: browsers hide it behind a made-up name.`,
          ],
          [
            `candidate: udp ${publicIp} ${ports.public} typ srflx`,
            `The same ${from} seen from the Internet, as told by a STUN server. It is the address of the whole network: only the port tells its devices apart.`,
          ],
          [
            `candidate: udp 198.51.100.4 ${ports.relay} typ relay`,
            "On a TURN server, which passes everything along: the last resort.",
          ],
        ],
        raw: candidates.map((candidate, index) =>
          block(
            {
              type: "CANDIDATE",
              payload: {
                candidate: {
                  candidate,
                  sdpMid: "0",
                  sdpMLineIndex: 0,
                  usernameFragment: ufrag,
                },
                type: "data",
                connectionId,
              },
              ...route,
            },
            `${SERVER_MESSAGE}, address ${index + 1} of ${candidates.length}: ${["local", "public", "relayed"][index]}`,
          ),
        ),
      };
    }
  }
}
