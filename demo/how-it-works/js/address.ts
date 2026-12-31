/** What follows a story when the visitor has taken over its last scene. */
const TAKEN_OVER = "play";

export interface Address {
  id: string;
  /** The beat, counted from 0. */
  index?: number;
  /** Whether the visitor is in command of the last scene of the story. */
  takenOver?: boolean;
}

/** What the hash of an address names, such as `#tunnel/3` or `#tunnel/play`. */
export function parseAddress(hash: string): Address {
  const [id = "", step] = hash.replace(/^#/, "").split("/");
  if (step === TAKEN_OVER) {
    return { id, takenOver: true };
  }
  return step !== undefined && /^[1-9]\d{0,2}$/.test(step)
    ? { id, index: Number(step) - 1 }
    : { id };
}

/** The hash that leads to a beat, counted from 0. The first one goes without its number. */
export function formatAddress(id: string, index = 0): string {
  return index > 0 ? `#${id}/${index + 1}` : `#${id}`;
}

/** The hash that leads to the last scene of a story, with the visitor in command. */
export function formatTakenOver(id: string): string {
  return `#${id}/${TAKEN_OVER}`;
}
