import type { ReactNode } from "react";

import type { Bubble, Player } from "./player";
import {
  currentTrial,
  describeBubble,
  describeQuestion,
  isUnanswered,
  linkState,
  messagePosition,
  messageProgress,
  NETWORKS,
  phoneMessage,
  qrCodePath,
  SIGNAL_LABELS,
  RELAY,
  signalPosition,
  triedWays,
  WAYS,
} from "./scene";
import { TIMING } from "./simulation";
import type { State } from "./simulation";

/** The path of the QR code of the screen. */
export const QR_CODE = qrCodePath();

/** How long before a planned action the scene announces it, in simulated ms. */
const CUE = { "message.send": 350, "screen.reload": 1100 };

/** How long the +1 looks pressed, in simulated ms. */
const PRESS = 250;

/** What the code of a page is told, and by which browser event under the hood. */
export function Bubbles({
  bubbles,
  inside,
}: {
  bubbles: Bubble[];
  inside: boolean;
}) {
  return bubbles.map((bubble) => {
    const { label, tone } = describeBubble(bubble);
    return (
      <li key={`${bubble.seat} ${bubble.name}`} data-tone={tone}>
        {label}
        {inside && bubble.native && <small>← {bubble.native}</small>}
      </li>
    );
  });
}

interface BrowserBarProps {
  /** From 0 to 1 while the page loads, `null` once it is there. */
  loading: number | null;
  children?: ReactNode;
}

/** The top of a browser window, where a reload shows. */
export function BrowserBar({ loading, children }: BrowserBarProps) {
  return (
    <span className="bar" aria-hidden="true">
      <span className="reload">↻</span>
      <span className="address" />
      {children}
      {loading !== null && (
        <i className="load" style={{ transform: `scaleX(${loading})` }} />
      )}
    </span>
  );
}

/** How far a page is in its loading, from 0 to 1, or `null` once it is there. */
export const loadingOf = (page: string, loadingFor: number) =>
  page === "loading" ? loadingFor / TIMING.pageLoad : null;

function ScreenPage({ screen }: State) {
  const [entry] = screen.remotes;
  if (screen.page !== "open") {
    return screen.page === "loading" ? "Loading…" : "Tab closed";
  }
  if (!entry) {
    return (
      <svg viewBox="0 0 11 11" className="qr" aria-hidden="true">
        <path d={QR_CODE} />
      </svg>
    );
  }
  const isConnected = entry.ice === "connected";
  return (
    <>
      {/* Keyed, so that each new count pops. */}
      <span key={screen.count} className="count" data-testid="count">
        {screen.count}
      </span>
      <span className="player-id" data-silent={!isConnected || undefined}>
        {isConnected ? `📱 ${entry.id}` : `💤 ${entry.id}?`}
      </span>
    </>
  );
}

interface PhonePageProps {
  player: Player;
  canPress: boolean;
  /** Whether to show that the +1 can be pressed. */
  invites: boolean;
  onPress: () => void;
}

function PhonePage({ player, canPress, invites, onPress }: PhonePageProps) {
  const { simulation, free } = player;
  const { phone, app, now } = simulation.state;
  const isPressed = app.pressedAt !== null && now - app.pressedAt < PRESS;
  const isPointed =
    !free &&
    (isPressed || simulation.soon(CUE["message.send"]) === "message.send");
  const retry = phone.everConnected && !phone.conn ? phone.loop : null;
  return (
    <>
      {phone.page === "visible" && phone.conn && (
        <span className="press">
          <button
            type="button"
            className="plus"
            disabled={!canPress}
            data-invite={(invites && canPress && !isPointed) || undefined}
            data-away={app.away || undefined}
            data-pressed={isPressed || undefined}
            onClick={onPress}
          >
            +1
          </button>
          {isPointed && (
            <span
              className="finger"
              data-pressed={isPressed || undefined}
              aria-hidden="true"
            >
              👆
            </span>
          )}
        </span>
      )}
      {app.kept > 0 && <span className="kept">🧩 {app.kept} kept</span>}
      <span>{phoneMessage(simulation.state)}</span>
      {retry && (
        <span className="gauge">
          <i
            style={{ transform: `scaleX(${retry.remaining / retry.total})` }}
          />
        </span>
      )}
    </>
  );
}

/** How long a phone shows what the screen told it, in simulated ms. */
const SHOW_REPLY = 1200;

/** What the screen has just told the phone. */
export function Reply({ phone, app, now }: State) {
  const { received } = app;
  return phone.page === "visible" &&
    received &&
    now - received.at < SHOW_REPLY ? (
    <span key={received.at} className="reply" data-testid="reply">
      {received.text}
    </span>
  ) : null;
}

const WAY_MARKS = { works: "✓", fails: "✗", trying: "…", unknown: "" };

/** Whether a TURN server is there, and whether it is on the way. */
type Turn = "none" | "idle" | "used";

/** The networks around the devices, and what stands between them. */
function Networks({ state, turn }: { state: State; turn: Turn }) {
  const { network } = state.phone;
  return (
    <>
      <div className="zone" data-network={network} data-side="screen" />
      {network !== "wifi" && (
        <>
          <div className="zone" data-network={network} data-side="phone" />
          <span className="between" aria-hidden="true">
            {network === "mobile" ? "🌍" : "🚧"}
          </span>
        </>
      )}
      {turn !== "none" && (
        <div
          className="relay"
          data-idle={turn === "idle" || undefined}
          style={{ left: `${RELAY[0]}%`, top: `${RELAY[1]}%` }}
        >
          <span className="relay-box" aria-hidden="true">
            🔁
          </span>
          <span className="caption">
            TURN<span> server</span>
          </span>
        </div>
      )}
    </>
  );
}

/** The ways the browsers try, in order, and which one works. */
function Ways({
  state,
  inside,
  ahead,
}: {
  state: State;
  inside: boolean;
  ahead: number;
}) {
  const results = triedWays(state, ahead);
  return (
    <ol
      className="ways"
      aria-label="Ways to try, best first"
      data-trying={currentTrial(state, ahead) !== null || undefined}
    >
      {WAYS.map(({ label, type }, index) => (
        <li key={type} data-result={results[index]}>
          {inside ? type : label} {WAY_MARKS[results[index]!]}
        </li>
      ))}
    </ol>
  );
}

export interface StageProps {
  player: Player;
  /** Simulated ms between the last tick and what must be drawn. */
  ahead: number;
  canPress: boolean;
  invites: boolean;
  onPress: () => void;
  onUnplug: () => void;
}

/** The screen, the phone, the server between them, and what travels. */
export default function Stage({
  player,
  ahead,
  onUnplug,
  ...press
}: StageProps) {
  const { simulation, beat, bubbles, inside, done, pace, free } = player;
  const { state } = simulation;
  const { now, phone, screen, server, signals, packets } = state;
  const { direct = false, stun = false } = beat;
  // Once the beat is over, only the messages of the visitor move.
  const signalAhead = done ? 0 : ahead;
  const questions = stun
    ? state.questions.filter(({ elapsed }) => elapsed + signalAhead > 0)
    : [];
  const link = linkState(state);
  const network = phone.conn?.network ?? phone.network;
  const trial = player.story.ways ? currentTrial(state, signalAhead) : null;
  const relayed =
    network === "blocked" && (phone.conn !== null || trial?.index === 2);
  const showsNetworks = free || player.story.ways === true;
  const at = ([x, y]: readonly [number, number]) => ({
    left: `${x}%`,
    top: `${y}%`,
  });
  const showsSignals = inside || beat.signals === true;
  const holdsOffer = signals.some(({ held, kind }) => held && kind === "offer");
  const isReloading =
    !free && simulation.soon(CUE["screen.reload"]) === "screen.reload";
  const told = (side: Bubble["side"]) => (
    <Bubbles
      bubbles={bubbles.filter((bubble) => bubble.side === side)}
      inside={inside}
    />
  );
  return (
    <div className="stage">
      {showsNetworks && (
        <Networks
          state={state}
          turn={network !== "blocked" ? "none" : relayed ? "used" : "idle"}
        />
      )}
      {player.story.ways && (
        <Ways state={state} inside={inside} ahead={signalAhead} />
      )}
      <svg
        className="links"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <line data-state={screen.signaling} x1="27" y1="70" x2="50" y2="12" />
        <line
          data-state={phone.page === "locked" ? "off" : phone.signaling}
          x1="81"
          y1="70"
          x2="50"
          y2="12"
        />
        {questions.map(({ id, from }) => (
          <line
            key={id}
            data-state="on"
            x1={from === "phone" ? 81 : 27}
            y1="70"
            x2="82"
            y2="12"
          />
        ))}
        {relayed && (
          <line className="refused" x1="27" y1="74" x2="81" y2="74" />
        )}
        <polyline
          className="direct"
          data-state={link}
          points={
            relayed ? `27,74 40,74 ${RELAY.join()} 77,74 81,74` : "27,74 81,74"
          }
        />
      </svg>
      {stun && (
        <div
          className="server stun"
          data-state="up"
          data-idle={questions.length === 0 || undefined}
        >
          <span className="server-box" aria-hidden="true">
            <i />
            <i />
          </span>
          <span className="caption">STUN server</span>
        </div>
      )}
      <span className="clock">
        {Math.floor(now / 1000)} s{" "}
        {!done && pace !== 1 && (
          <b>{pace > 1 ? "⏩ Fast forward" : "🐌 Slow motion"}</b>
        )}
      </span>

      {direct && link === "connected" && (
        <span className="link-label">peer to peer</span>
      )}
      {isUnanswered(state) && !relayed && !trial && (
        <span className="link-label" data-unanswered>
          💤&nbsp;not answering
        </span>
      )}

      <div
        className="server"
        data-state={server.up ? "up" : "down"}
        data-idle={direct || undefined}
      >
        <span className="server-box" aria-hidden="true">
          <i />
          <i />
        </span>
        <span className="caption">Signaling server</span>
        {showsSignals && holdsOffer && (
          <span className="held">✉️ kept for the screen</span>
        )}
        {player.canUnplug && (
          <button type="button" className="unplug" onClick={onUnplug}>
            ✂️ Unplug
          </button>
        )}
      </div>

      <div className="screen" data-page={screen.page}>
        <ul className="bubbles" data-testid="told-screen">
          {told("master")}
        </ul>
        <div className="glass">
          <BrowserBar loading={loadingOf(screen.page, screen.loadingFor)} />
          <ScreenPage {...state} />
          {isReloading && (
            <kbd className="key" aria-hidden="true">
              F5
            </kbd>
          )}
        </div>
        <span className="caption">
          Big screen
          {showsNetworks && <b data-network="wifi">{NETWORKS.wifi}</b>}
        </span>
      </div>

      <div className="phone" data-page={phone.page}>
        <ul className="bubbles" data-testid="told-phone">
          {told("remote")}
        </ul>
        <div className="glass">
          <BrowserBar loading={loadingOf(phone.page, phone.loadingFor)}>
            {phone.online ? "📶" : "✈️"}
          </BrowserBar>
          <PhonePage player={player} {...press} />
          <Reply {...state} />
        </div>
        <span className="caption">
          Phone
          {showsNetworks && (
            <b data-network={phone.network}>{NETWORKS[phone.network]}</b>
          )}
        </span>
      </div>

      {trial && (
        <span className="trial" data-failed={trial.failed || undefined}>
          {WAYS[trial.index]!.trial} {trial.failed ? "✗" : "…"}
        </span>
      )}
      <div aria-hidden="true">
        {packets.map(
          (packet) =>
            packet.progress >= 0 && (
              <span
                key={packet.id}
                className="packet"
                data-reply={packet.reply && true}
                data-lost={packet.lostFor !== null || undefined}
                data-waiting={
                  (packet.lostFor === null && !simulation.carries) || undefined
                }
                style={at(
                  messagePosition(
                    messageProgress(simulation, packet, ahead),
                    network,
                    packet.reply !== undefined,
                  ),
                )}
              >
                {packet.reply ?? "+1"}
              </span>
            ),
        )}
        {questions.map((question) => {
          const { label, position } = describeQuestion(question, signalAhead);
          return (
            <span
              key={question.id}
              className="signal"
              data-kind="stun"
              style={at(position)}
            >
              {label}
            </span>
          );
        })}
        {showsSignals &&
          signals.map((signal) => {
            if (signal.held || signal.elapsed + signalAhead <= 0) {
              return null;
            }
            return (
              <span
                key={signal.id}
                className="signal"
                data-lost={signal.lostFor !== null || undefined}
                style={at(signalPosition(signal, signalAhead))}
              >
                {SIGNAL_LABELS[signal.kind][inside ? 1 : 0]}
              </span>
            );
          })}
      </div>
    </div>
  );
}
