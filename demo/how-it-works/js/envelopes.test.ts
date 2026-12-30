import { describe, expect, it } from "vite-plus/test";

import { openEnvelope } from "./envelopes";
import type { Envelope } from "./simulation";

const envelope = (
  kind: Envelope["kind"],
  exchange = 1,
  rest: Partial<Envelope> = {},
): Envelope => ({
  kind,
  from: "phone",
  to: "screen",
  phoneId: "7f3a",
  exchange,
  network: "wifi",
  ...rest,
});

/** The part of each explained line that must be found as it is in the raw one. */
const shortened = (kind: Envelope["kind"]) =>
  openEnvelope(envelope(kind))
    .lines.map(([code]) => code)
    .filter((code) => code.startsWith("a="))
    .map((code) => code.replace("…", ""));

describe("openEnvelope", () => {
  it("explains lines that are in the raw SDP", () => {
    const [sdp] = openEnvelope(envelope("offer")).raw;
    expect(shortened("offer")).toHaveLength(4);
    shortened("offer").forEach((code) => expect(sdp!.code).toContain(code));
  });

  it("gives the whole message around the SDP", () => {
    const [sdp, message] = openEnvelope(envelope("offer")).raw;
    const { type, src, dst, payload } = JSON.parse(message!.code);
    expect([type, src, dst]).toEqual(["OFFER", "7f3a", "5c7e"]);
    expect(payload.sdp.sdp.trimEnd().split("\r\n")).toEqual(
      sdp!.code.split("\n"),
    );
    expect(payload.label).toBe(payload.connectionId);
  });

  it("makes a new description for each connection, the same when reopened", () => {
    const read = (exchange: number) =>
      openEnvelope(envelope("offer", exchange)).raw[0]!.code;
    expect(read(1)).toBe(read(1));
    expect(read(1)).not.toBe(read(2));
  });

  it.each([
    "register",
    "open",
    "offer",
    "answer",
    "candidate",
    "expire",
  ] as const)("has something raw to show for %s", (kind) => {
    const { raw } = openEnvelope(envelope(kind));
    expect(raw.map(({ code }) => code).join("")).not.toBe("");
  });

  it("shares the public address of a network, not the port", () => {
    const publicAddress = (rest: Partial<Envelope>) =>
      openEnvelope(envelope("candidate", 1, rest)).raw[1]!.code.match(
        /([\d.]+) (\d+) typ srflx/,
      )!;
    const [, phone, phonePort] = publicAddress({});
    const [, screen, screenPort] = publicAddress({
      from: "screen",
      to: "phone",
    });
    const [, mobile] = publicAddress({ network: "mobile" });
    expect(screen).toBe(phone);
    expect(screenPort).not.toBe(phonePort);
    expect(mobile).not.toBe(phone);
  });

  it("sends each address in a message of its own", () => {
    const { raw } = openEnvelope(envelope("candidate"));
    expect(raw.map(({ code }) => JSON.parse(code).type)).toEqual([
      "CANDIDATE",
      "CANDIDATE",
      "CANDIDATE",
    ]);
  });
});
