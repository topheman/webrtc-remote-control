/** The story and the beat, from 0, that the hash of an address names, such as `#tunnel/3`. */
export function parseAddress(hash: string): { id: string; index?: number } {
  const [id = "", step] = hash.replace(/^#/, "").split("/");
  return step !== undefined && /^[1-9]\d{0,2}$/.test(step)
    ? { id, index: Number(step) - 1 }
    : { id };
}

/** The hash that leads to a beat, counted from 0. The first one goes without its number. */
export function formatAddress(id: string, index = 0): string {
  return index > 0 ? `#${id}/${index + 1}` : `#${id}`;
}
