import { describe, expect, it } from "vite-plus/test";

import { formatAddress, parseAddress } from "./address";

describe("addresses", () => {
  it.each([
    ["", { id: "" }],
    ["#", { id: "" }],
    ["#tunnel", { id: "tunnel" }],
    ["#tunnel/1", { id: "tunnel", index: 0 }],
    ["#tunnel/3", { id: "tunnel", index: 2 }],
    ["#tunnel/0", { id: "tunnel" }],
    ["#tunnel/-2", { id: "tunnel" }],
    ["#tunnel/light", { id: "tunnel" }],
    ["#tunnel/", { id: "tunnel" }],
  ])("reads %s", (hash, expected) => {
    expect(parseAddress(hash)).toEqual(expected);
  });

  it("numbers the steps as the page does, from 1", () => {
    expect(formatAddress("tunnel", 0)).toBe("#tunnel");
    expect(formatAddress("tunnel", 2)).toBe("#tunnel/3");
    expect(parseAddress(formatAddress("tunnel", 2)).index).toBe(2);
  });
});
