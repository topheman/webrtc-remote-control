import Choice from "./Choice";
import type { Game } from "./game";

/** Switches every story between plain words and what happens under the hood. */
export default function LevelChoice({ game }: { game: Game }) {
  return (
    <Choice
      label="Level of detail"
      options={[
        ["simple", "Simple"],
        ["inside", "🔬 Under the hood"],
      ]}
      value={game.inside ? "inside" : "simple"}
      onChange={(level) => game.chooseLevel(level === "inside")}
    />
  );
}
