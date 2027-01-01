# End-to-end tests

Paths and commands below are relative to the repo root.

End-to-end tests are Playwright, in `demo/e2e`, configured by `demo/playwright.config.ts`.
`demo/e2e/fixtures.ts` holds the `demo` fixture, which opens the master page and connects
three remotes, and the assertion helpers; `demo/e2e/counter.spec.ts` holds the eleven
scenarios. The four that cut a connection use the `freezable` fixture: a second Chromium
whose processes get `SIGSTOP`, then `SIGCONT`, so its peers go silent without closing
anything. CDP's network emulation (`offline`, `packetLoss`) was tried first and does not
cut an open data channel. Each cut costs the six to eight seconds Chromium takes to report
ICE `disconnected`, plus about ten more for `connectionState` to reach `failed` in the
scenario that waits for the remote to replace its connection. The signals do not exist on
Windows.

Both suites also cut the signaling server alone, with `routeSignaling`: it routes the
signaling WebSocket of every page opened after it through Playwright, and closing that route
leaves the data channels open. The remote must stay usable and show no error.
`routeSignaling` can also keep a socket connecting, which is how one scenario checks that a
remote waits for a slow signaling server instead of sending it an offer PeerJS drops.

Every Playwright page reports itself visible, so `setVisibility` fakes `visibilityState` and
its event for the scenario of a page shown again during a reconnection. It suspends nothing,
unlike a phone. An open connection found dead on return is covered by core's unit tests alone.
The same scenario runs a second time for a network that comes back, with Playwright's
`setOffline`, which does fire `offline` and `online` and refuses new signaling sockets.

`demo/e2e/id-taken.spec.ts` reloads a peer while Node holds its id on the signaling server,
so the page gets `ID-TAKEN` the way it does when the server has not yet seen the old socket
close. It runs in the react and vue modes and skips vanilla, which has no provider to retry.

`demo/e2e/qrcode.spec.ts` has its own project, `qrcode`. It opens every page that shows a QR
code as an emulated Android phone and reads the pixels of the image: a library that misread the
Android user agent once left that image empty, on Android only.

The accelerometer demo has a suite of its own, `demo/e2e/accelerometer.spec.ts`, on
`demo/e2e/accelerometer.fixtures.ts`. It needs a separate fixture because that page shares
nothing with the counter demos on the surface the tests read: it has no
`<console-display>` and no `<remotes-list>`, it logs its events to the console, and it
renders its remotes as a plain list. Two things about it are load-bearing in the same way
as the list below. Headless Chromium exposes `requestPermission` on
`DeviceOrientationEvent` and `DeviceMotionEvent` but never settles the promise, so the
fixture stubs both from an init script - without that the demo's permission gate hangs and
the remote never starts listening. And the remotes are driven by synthetic
`deviceorientation` events fired on an interval, because a phone fires them continuously
and the page only sends when the angles change; a single dispatch would race the master's
listener after a reconnection.

That suite's fourth scenario connects seventeen remotes rather than the fixture's two, which
is why `connectAccelerometerDemo` is exported next to the fixture that wraps it. Seventeen
is not a round number chosen for effect: Chrome caps a page at sixteen active WebGL
contexts, so it is the first count the master's shared canvas has to survive. It costs about
twenty-four seconds, roughly doubling the suite - worth it, because the bug it covers
reached production invisible to every other assertion here, all of which read text.

`demo/e2e/screen-notice.spec.ts` has a project of its own, `screen-notice`. It opens the four
master pages as an emulated phone, which has no fine pointer, and checks the dialog that says
the page is the screen. The other suites run as a computer, so they never see it.

`demo/e2e/unmount.spec.ts` has a project of its own, `unmount`. It mounts and unmounts the
react and vue providers with a real `Peer`, which no page of the demo does, so it has two
pages of its own in `demo/e2e/unmount`. A dev server serves them, on the preview's port plus
one: StrictMode only remounts in React's development build, and the pages stay out of the
deployed demo. They still load the three packages from their `dist`. Their scripts are not
named `react.tsx` and `vue.ts`, which Vite would find when it looks for those packages.

`testMatch` on each project is what keeps the suites apart. The counter demo is the one
that exists in three modes, so only its specs are parameterised that way; without a
`testMatch` every project runs every spec and the accelerometer suite, which has a single
implementation, would run three times.

A few things are load-bearing:

- **Chromium needs `--disable-features=WebRtcHideLocalIpsWithMdns`.** It otherwise hides
  local IPs in ICE candidates behind `.local` mDNS names, which a browser launched from
  `node_modules` cannot resolve on macOS 15. Signaling succeeds and the data channel never
  opens, so every scenario fails with no events at all. Do not remove the flag to "clean up"
  the launch options.
- **There are no fixed sleeps and no retries.** Every wait goes through `expect.poll` against
  `<console-display>`'s or `<remotes-list>`'s `data` property, so a scenario costs what the
  connection costs instead of a tuned budget. The Jest suite needed `jest.retryTimes(3)` and
  a 30 second timeout, and that retry is what hid the reconnection race for a year - if a
  scenario only passes on a second attempt, that is a bug to chase, not noise to retry away.
- **The three demo modes are Playwright projects**, not a `describe.each` over a `MODE` env
  var, so `pnpm run test:e2e --project=vue` runs one of them - and `--project=accelerometer`
  runs the other demo's suite. Write it without the `--`:
  pnpm stopped treating a `--` after the script name as a separator in v7 - everything
  after the name goes to the script verbatim - and `vp run` follows the same convention,
  so a `--` written anywhere after the script name reaches the final command in its argv.
  What that costs depends on the subcommand - `test` ignores the flag and runs the whole
  suite, `install` rejects `--` as an installation target and fails outright. Putting the
  separator before the script name instead does work, because that is the position pnpm
  still consumes, but the shorter form without it is the one to write.
- **Each peer is its own tab of one browser context**, except the one a scenario freezes.
  Chromium keeps sessionStorage per tab, so every peer gets its own stored id while still
  sharing a context.
- **The suite runs on one worker, serially.** Every peer signals through the same local
  server, so parallel workers would add contention to a run that is already short.
- **Vitest's default `include` matches `*.spec.ts`.** The demo's Vitest project excludes
  `e2e/**` for that reason - without it, `vp test` collects the Playwright suite and fails.
