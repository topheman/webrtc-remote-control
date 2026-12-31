import { describe, expect, it } from "vite-plus/test";

import { STORIES, WEBRTC_STORIES } from "./stories";
import { findTerm, TERMS } from "./terms";
import { VANILLA } from "./vanilla";

const codeWords = (text: string) =>
  text.split("`").filter((_, index) => index % 2 === 1);

describe("terms", () => {
  it("should explain every code word of the table of the home page", () => {
    const words = VANILLA.flatMap(({ name, text }) => [
      name,
      ...codeWords(text),
    ]);
    expect(words.filter((word) => !TERMS[word])).toEqual([]);
  });

  it("should explain the code words of the stories, but ids and plain values", () => {
    const words = [...STORIES, ...WEBRTC_STORIES].flatMap(({ beats }) =>
      beats.flatMap(({ inside }) =>
        inside.flatMap(([, line]) => codeWords(line)),
      ),
    );
    const unexplained = new Set(words.filter((word) => !TERMS[word]));
    expect([...unexplained].sort()).toEqual([
      "203.0.113.7",
      "5c7e",
      "7f3a",
      "EXPIRE",
      "OPEN",
      "b90d",
      "c21e",
      "data",
      "id",
      "….local",
    ]);
  });

  it("should know a call by its name, whatever it is given", () => {
    expect(findTerm('sendTo("b90d", { emoji: "🏆" })')).toBe(
      TERMS["sendTo(id)"],
    );
    expect(findTerm('send({ type: "increment" })')).toBe(TERMS["send()"]);
    expect(findTerm('sendAll({ emoji: "🎉" })')).toBe(TERMS["sendAll()"]);
    expect(findTerm("your.app/remote#5c7e")).toBeUndefined();
    expect(findTerm("open")).toBe(TERMS.open);
  });
});
