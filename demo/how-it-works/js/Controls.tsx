import type { Game } from "./game";
import type { Player } from "./player";
import { PLAYERS } from "./scene";
import { REPLIES } from "./simulation";
import type { Action, Network } from "./simulation";
import StartOver from "./StartOver";

type Choices = [action: Action, icon: string, label: string][];

/** The network the phone goes to next, from the one it is on. */
const NEXT_NETWORK: Record<Network, Choices> = {
  wifi: [["network.mobile", "📡", "Go to 5G"]],
  mobile: [["network.blocked", "🏢", "Go to office"]],
  blocked: [["network.wifi", "🛜", "Back to Wi-Fi"]],
};

/** What the visitor can act on. Each button offers the first action that is possible. */
const GROUPS: { target: string; title: string; buttons: Choices[] }[] = [
  {
    target: "screen",
    title: "🖥️ Big screen",
    buttons: [
      [["screen.sendAll", REPLIES.sendAll, "sendAll()"]],
      [["screen.reload", "🔄", "Reload"]],
      [
        ["screen.open", "🖥️", "Open"],
        ["screen.close", "👋", "Close tab"],
      ],
    ],
  },
  {
    target: "server",
    title: "🔌 Server",
    buttons: [
      [
        ["server.on", "🟢", "Restart"],
        ["server.off", "🛑", "Stop"],
      ],
    ],
  },
  {
    target: "phone",
    title: "📱 Phone",
    buttons: [
      [
        ["phone.open", "📷", "Scan the code"],
        ["phone.close", "👋", "Close tab"],
      ],
      [["phone.reload", "🔄", "Reload"]],
      [
        ["phone.unlock", "🔓", "Unlock"],
        ["phone.lock", "🔒", "Lock"],
      ],
      [
        ["network.on", "📶", "Restore network"],
        ["network.off", "✈️", "Cut network"],
      ],
    ],
  },
];

export interface ControlsProps {
  game: Game;
  player: Player;
  onRestart: () => void;
}

/** The buttons of free play, grouped by the device they act on. */
export default function Controls({ game, player, onRestart }: ControlsProps) {
  const { avatar, name } = PLAYERS[player.seat]!;
  return (
    <footer className="controls">
      <StartOver onClick={onRestart} />
      {GROUPS.map(({ target, title, buttons }) => (
        <fieldset
          key={target}
          className="target"
          aria-labelledby={`target-${target}`}
          data-target={target}
        >
          <b id={`target-${target}`}>
            {player.isCrowd && target === "phone"
              ? `${avatar} ${name}'s phone`
              : title}
          </b>
          {[
            ...buttons,
            ...(target === "phone"
              ? [
                  NEXT_NETWORK[
                    player.simulations[player.seat]!.state.phone.network
                  ],
                ]
              : []),
          ].map((choices, index) => {
            const possible = choices.find(([action]) => player.can(action));
            const [action, icon, label] = possible ?? choices[0]!;
            return (
              <button
                key={index < buttons.length ? choices[0]![0] : "next-network"}
                type="button"
                disabled={!possible}
                data-invite={(possible && action === "phone.open") || undefined}
                onClick={() => game.act(action)}
              >
                <span aria-hidden="true">{icon}</span>
                <span>{label}</span>
              </button>
            );
          })}
        </fieldset>
      ))}
    </footer>
  );
}
