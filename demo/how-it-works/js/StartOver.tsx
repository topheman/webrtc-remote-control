/** Plays the scene again from its start: the first button of every footer. */
export default function StartOver({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="again"
      aria-label="Start over"
      title="Start over"
      onClick={onClick}
    >
      ↺ <span className="wide">Start over</span>
    </button>
  );
}
