import { describe, expect, it } from "vite-plus/test";

import { TERMS } from "./terms";
import { VANILLA } from "./vanilla";

describe("terms", () => {
  it("should explain every code word of the table of the home page", () => {
    const words = VANILLA.flatMap(({ name, text }) => [
      name,
      ...text.split("`").filter((_, index) => index % 2 === 1),
    ]);
    expect(words.filter((word) => !TERMS[word])).toEqual([]);
  });
});
