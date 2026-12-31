import { describe, expect, it } from "vite-plus/test";

import { makeRemotePageUrl } from "./remote-page-url";

describe("makeRemotePageUrl", () => {
  it.each(["/counter-react", "/counter-react/", "/counter-react/index.html"])(
    "stays in the demo's folder when the master is opened at %s",
    (pathname) => {
      expect(
        makeRemotePageUrl("abc", { origin: "https://example.com", pathname }),
      ).toBe("https://example.com/counter-react/index.html#abc");
    },
  );
});
