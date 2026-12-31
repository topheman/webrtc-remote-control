import type { CSSProperties } from "react";

import type { Game } from "./game";
import type { Player } from "./player";
import {
  isUnanswered,
  linkState,
  messageProgress,
  NETWORKS,
  phoneMessage,
  PLAYERS,
  seatLines,
  seatMessagePosition,
  seatY,
  SIGNAL_LABELS,
  signalPosition,
} from "./scene";
import type { Point } from "./scene";
import { REPLIES } from "./simulation";
import { BrowserBar, Bubbles, loadingOf, QR_CODE, Reply } from "./Stage";

/** How long before a +1 the scene announces it, then shows it pressed, in simulated ms. */
const CUE = 350;
const PRESS = 250;

const at = ([x, y]: Point) => ({ left: `${x}%`, top: `${y}%` });

/**
 * The score of each phone that has joined, next to the code for the next ones.
 * In free play, pressing a score sends a message to its phone alone.
 */
function Scores({ game, player }: { game: Game; player: Player }) {
  const { simulations, free } = player;
  const { page } = simulations[0]!.state.screen;
  if (page !== "open") {
    return page === "loading" ? "Loading…" : "Tab closed";
  }
  return (
    <div className="lobby">
      <svg viewBox="0 0 11 11" className="qr" aria-hidden="true">
        <path d={QR_CODE} />
      </svg>
      <ul className="scores" aria-label="Scores">
        {simulations.map(({ state: { screen, phone } }, seat) => {
          const { avatar, name } = PLAYERS[seat]!;
          const entry = screen.remotes.find(({ id }) => id === phone.id);
          const score = (
            <>
              {entry?.ice === "connected" ? avatar : "💤"}{" "}
              <b key={screen.count}>{screen.count}</b>
            </>
          );
          return (
            (screen.remotes.length > 0 || screen.count > 0) && (
              <li
                key={name}
                aria-label={`${name}: ${screen.count}`}
                data-silent={entry?.ice !== "connected" || undefined}
              >
                {free ? (
                  <button
                    type="button"
                    aria-label={`sendTo() ${name}: ${REPLIES.sendTo}`}
                    title={`sendTo() ${name}`}
                    disabled={!player.can("screen.sendTo", seat)}
                    onClick={() => game.act("screen.sendTo", seat)}
                  >
                    {score} <small aria-hidden="true">{REPLIES.sendTo}</small>
                  </button>
                ) : (
                  score
                )}
              </li>
            )
          );
        })}
      </ul>
    </div>
  );
}

interface SeatProps {
  game: Game;
  player: Player;
  seat: number;
}

/** One of the phones, held sideways. */
function Seat({ game, player, seat }: SeatProps) {
  const simulation = player.simulations[seat]!;
  const { phone, app, now } = simulation.state;
  const { avatar, name } = PLAYERS[seat]!;
  const canPress = player.canPress(seat) && !game.paused;
  const isPressed = app.pressedAt !== null && now - app.pressedAt < PRESS;
  const isPointed =
    !player.free && (isPressed || simulation.soon(CUE) === "message.send");
  const isChosen = player.free && player.seat === seat;
  const who = (
    <>
      <span aria-hidden="true">{avatar}</span>
      {phone.page !== "absent" && (
        <small data-network={phone.online ? phone.network : "none"}>
          {!phone.online
            ? "✈️ Offline"
            : phone.network === "wifi"
              ? phone.id
              : NETWORKS[phone.network]}
        </small>
      )}
    </>
  );
  return (
    <section
      className="phone seat"
      data-chosen={isChosen || undefined}
      aria-label={name}
      data-page={phone.page}
      style={{ "--y": `${seatY(seat)}%` } as CSSProperties}
    >
      <ul className="bubbles">
        <Bubbles
          bubbles={player.bubbles
            .filter(
              (bubble) => bubble.side === "remote" && bubble.seat === seat,
            )
            .slice(-1)}
          inside={player.inside}
        />
      </ul>
      <div className="glass">
        <BrowserBar loading={loadingOf(phone.page, phone.loadingFor)}>
          {phone.online ? "📶" : "✈️"}
        </BrowserBar>
        {player.free ? (
          <button
            type="button"
            className="who"
            aria-label={`Act on ${name}'s phone`}
            title={`Act on ${name}'s phone`}
            aria-pressed={isChosen}
            onClick={() => game.choosePhone(seat)}
          >
            {who}
          </button>
        ) : (
          phone.page !== "absent" && <span className="who">{who}</span>
        )}
        {phone.page === "visible" && phone.conn ? (
          <span className="press">
            <button
              type="button"
              className="plus"
              aria-label={`${name}: +1`}
              disabled={!canPress}
              data-invite={
                (game.ended && !game.pressed && canPress && !isPointed) ||
                undefined
              }
              data-away={app.away || undefined}
              data-pressed={isPressed || undefined}
              onClick={() => game.press(seat)}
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
        ) : (
          <span>{phoneMessage(simulation.state)}</span>
        )}
        <Reply {...simulation.state} />
      </div>
    </section>
  );
}

/** The screen and several phones: as many links, and none between the phones. */
export default function Crowd({
  game,
  player,
}: {
  game: Game;
  player: Player;
}) {
  const { simulations, inside, done, pace, bubbles, beat } = player;
  const { now, screen, server } = simulations[0]!.state;
  const signalAhead = done ? 0 : game.ahead;
  const showsSignals = inside || beat.signals === true;
  return (
    <div className="stage crowd">
      <svg
        className="links"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <line data-state={screen.signaling} x1="24" y1="70" x2="41" y2="12" />
        {simulations.map(({ state }, seat) => (
          <g key={PLAYERS[seat]!.name}>
            <line
              data-state={
                state.phone.page === "locked" ? "off" : state.phone.signaling
              }
              x1="41"
              y1="12"
              x2="70"
              y2={seatY(seat)}
            />
            <polyline
              className="direct"
              data-state={linkState(state)}
              points={`38,74 70,${seatY(seat)}`}
            />
          </g>
        ))}
      </svg>
      <span className="clock">
        {Math.floor(now / 1000)} s{" "}
        {!done && pace !== 1 && (
          <b>{pace > 1 ? "⏩ Fast forward" : "🐌 Slow motion"}</b>
        )}
      </span>

      <div className="server" data-state={server.up ? "up" : "down"}>
        <span className="server-box" aria-hidden="true">
          <i />
          <i />
        </span>
        <span className="caption">Signaling server</span>
      </div>

      <div className="screen" data-page={screen.page}>
        <ul className="bubbles" data-testid="told-screen">
          <Bubbles
            bubbles={bubbles.filter(({ side }) => side === "master")}
            inside={inside}
          />
        </ul>
        <div className="glass">
          <BrowserBar loading={loadingOf(screen.page, screen.loadingFor)} />
          <Scores game={game} player={player} />
        </div>
        <span className="caption">Big screen</span>
      </div>

      {simulations.map((simulation, seat) => (
        <Seat
          key={PLAYERS[seat]!.name}
          game={game}
          player={player}
          seat={seat}
        />
      ))}

      <div aria-hidden="true">
        {simulations.map(({ state }, seat) =>
          state.phone.conn?.network === "blocked" ? (
            <span
              key={PLAYERS[seat]!.name}
              className="detour"
              style={at(seatMessagePosition(seat, 0.62, false))}
            >
              <span>🔁 </span>TURN
            </span>
          ) : isUnanswered(state) ? (
            <span
              key={PLAYERS[seat]!.name}
              className="link-label"
              data-unanswered
              style={at(seatMessagePosition(seat, 0.6, false))}
            >
              💤&nbsp;not answering
            </span>
          ) : null,
        )}
        {simulations.flatMap((simulation, seat) =>
          simulation.state.packets
            .filter(({ progress }) => progress >= 0)
            .map((packet) => (
              <span
                key={packet.id}
                className="packet"
                data-reply={packet.reply && true}
                data-lost={packet.lostFor !== null || undefined}
                data-waiting={
                  (packet.lostFor === null && !simulation.carries) || undefined
                }
                style={at(
                  seatMessagePosition(
                    seat,
                    messageProgress(simulation, packet, game.ahead),
                    packet.reply !== undefined,
                  ),
                )}
              >
                {packet.reply ?? "+1"}
              </span>
            )),
        )}
        {showsSignals &&
          simulations.flatMap(({ state }, seat) =>
            state.signals
              .filter(({ held, elapsed }) => !held && elapsed + signalAhead > 0)
              .map((signal) => (
                <span
                  key={signal.id}
                  className="signal"
                  data-lost={signal.lostFor !== null || undefined}
                  style={at(
                    signalPosition(signal, signalAhead, seatLines(seat)),
                  )}
                >
                  {SIGNAL_LABELS[signal.kind][inside ? 1 : 0]}
                </span>
              )),
          )}
      </div>
    </div>
  );
}
