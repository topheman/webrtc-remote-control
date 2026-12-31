/** URL of a demo's remote page, from the address its master is opened at, with or without `index.html`. */
export function makeRemotePageUrl(
  peerId: string,
  { origin, pathname }: Pick<Location, "origin" | "pathname"> = window.location,
) {
  const folder = pathname.replace(/\/(index\.html)?$/, "");
  return `${origin}${folder}/index.html#${peerId}`;
}
