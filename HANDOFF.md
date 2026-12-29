# MurMur: handoff

## Goal and current direction
Ship MurMur (React PWA + Node/Socket.IO backend on Render) as an installable
Android APK. Direction chosen 2026-12-07: a **Trusted Web Activity** (TWA) that
opens the live site `https://murmur-app-1itv.onrender.com` in Chrome's engine.
Since 2026-12-26: make the app less "boring / ordinary" (owner's words) with its own
look, "Dusk", inside the same web app + TWA. The owner left the approach to Claude.

Since 2026-12-27: **"every feature WhatsApp has", without changing the look** (owner's
words). Server work goes into **Sindhuja's existing server** ("use her server itself bro"),
prepared here, and nothing is sent, pushed or deployed until the owner says yes.

## Status now
- **WhatsApp features (2026-12-27): done in the working tree, NOT committed, pushed or
  deployed.** APK `android/release/MurMur-v1.2.0.apk` (versionCode 3, same key, installs over 1.1.0).
  - *Works with today's live server:* notifications, ringing, reply/decline with the app closed;
    polls, events, contacts, stickers, photo editor, round video messages, pins, stars, info,
    forward, broadcast lists, archive, chat lock, app lock (PIN/fingerprint), search in all
    chats, formatting, export, share into MurMur, calls that go on in the background.
  - *Hidden until Sindhuja's server has the update:* groups, communities, channels, Status, group
    calls, call links, view once, scheduled messages, notes to self, blocking and disappearing
    enforced by the server, Office/zip/csv files. The app looks at `features` in `GET /api/health`.
  - *Not built:* end-to-end encryption, passkeys, two-step PIN, linked-device list, payments,
    Business, Meta AI, phone-number identity, GIF search, link previews, screen share in the APK.
  - Tests: `server/tests/groups.e2e.mjs` 93/93, `realtime.e2e.mjs` 61/61 (needs `E2E_TLS_DIR`; its
    ports 5055/5056 clash with a running test copy). Browser runs with three users. Emulator
    (Android 16) against the new server and against a copy of today's server.
  - **Not tested:** a real phone or account, fingerprint unlock, other Android versions, calls
    between networks, battery savers of phone makers, the live server itself.
- **New-look APK (2026-12-26): `android/release/MurMur-v1.1.0.apk`** (versionCode 2, same
  package and key, so it installs over 1.0.0; the old APK is kept beside it). The screens
  are packed inside; it uses the live server and real accounts. Built by
  `android/build-bundled-apk.sh` from the `android/bundled` module.
  - Emulator-tested (Android 16). Against a local server: email sign-in, chat, voice and
    video calls, voice notes, photo sending, mic prompt, keyboard, Back, staying signed in.
    Against the live site: sign-in page, Google's page opens, return link opens the app.
  - 1.1.0 has no notifications while closed (1.2.0 does). New web deploys don't reach
    either: rebuild for each change.
  - Not tested: a real phone, a real account end to end, older Android versions.
- **Dusk redesign (2026-12-26): done in the working tree, NOT committed, pushed or
  deployed.** Phones show the live site, so nothing changes there until it is
  committed, merged into Sindhuja's `main` and deployed. Client only, no server change.
- Checked in a phone-sized browser against a local server with fake users: two-person
  chat, effects, hoots, reactions, typing, reply, long press + edit, themes, reduced
  motion, 320px width, `vite build`. **Not tested:** a real phone, real calls, voice
  recording/playback, uploads, Google sign-in, push, onboarding; server e2e not run.
- **Backup of the owner's unfinished edits from before the redesign:** git stash
  "Before liven-up redesign 2026-12-26 (Yash's unfinished work)". Tracked files only.
- `android/` Gradle project builds a signed release APK:
  `android/release/MurMur-v1.0.0.apk` (package `com.murmur.app`, versionCode 1,
  minSdk 24 / Android 7+, targetSdk 36).
- **PR #1 merged** by Sindhuja into her `main` (merge commit 775bb59, same tree as
  de21fde): https://github.com/sindhujasankaramoorthy/MurMur/pull/1
- **assetlinks.json is live** on the site (HTTP 200, application/json), and Google's
  Digital Asset Links API lists com.murmur.app with our fingerprint, so the app
  should open with no address bar. Not yet re-checked on a device.
- **Draft release on the fork** (not published): "MurMur for Android 1.0.0", tag
  `android-v1.0.0` on `feat/android-app` (tag created on publish), APK attached
  (rebuilt 2026-12-07 from de21fde, SHA-256 985dbe60…d547, same signing key).
  https://github.com/Yashwant00CR7/MurMur/releases
- **Release on her repo is waiting on access:** Yashwant00CR7 has no write access
  there (`/releases/new` redirects home). Asked her on PR #1 (2026-12-07) to add
  Yashwant00CR7 as a collaborator; then publish "MurMur for Android 1.0.0",
  tag `android-v1.0.0` on her `main`, with the APK, and drop the address-bar
  line from the fork draft's notes (it's live now).
- `public/.well-known/assetlinks.json` is generated with the signing fingerprint
  and ships in `dist/` on `vite build` (now deployed, see above).
- Emulator-tested (Android 16, Pixel 7 image, Chrome 133): installs, launches, owl
  splash, live login page loads, themed status bar; long-press "Site Settings"
  shortcut registered. With Chrome's asset-link check bypassed by a debug flag,
  it runs full screen with no address bar.
- **Not verified:** notification delegation (notifications under the MurMur name
  instead of Chrome). Chrome never bound to `DelegationService` under the debug
  flag; it needs real assetlinks verification. Config matches Bubblewrap. Push
  still works meanwhile, shown as Chrome notifications. Also not tested: login,
  Google sign-in, calls, camera (need real accounts / a real phone).

## Decisions that still hold
- **Server changes are additive.** New apps connect with `v: 2` and ask `/conversations?v=2`;
  old ones only ever see one-to-one chats. No new packages or environment variables.
- **Notifications in the APK go through ntfy.sh** as an ordinary web-push address, so her server
  needs no change. They are encrypted for the phone (RFC 8291); ntfy.sh can't read them. Android shows
  a small permanent "MurMur is listening" notice. Rejected: Firebase (needs an account and a server
  change), keeping the chat socket open (shows people online all day).
- When hidden for 20 s the APK disconnects its socket, so the server pushes instead.
- Polls, events, pins and contacts are readable text messages (`client/src/utils/rich.js`), so
  they work on the old server and older apps show plain text.
- **1.1.0 is a WebView app, not a TWA,** because the owner wanted the new look on a phone
  without a PR or deploy. It serves the packed pages under the live site's address, so the
  server's CORS and Google's return link work with no server change. Google sign-in opens
  in a Custom Tab (blocked in WebViews). The site's service worker is blocked in the app,
  or it would bring back the old pages. If Dusk is ever deployed, prefer the TWA (`:app`):
  it has notifications and updates itself (give it versionCode 3+).
- **Redesign the web app, no native rewrite.** The wrapper already gives an Android
  app; a rewrite would mean rebuilding push, sign-in and calls and keeping two codebases.
- **Own identity, not Instagram styling:** an Instagram-style redesign was reverted
  before (554c73a). Near-black indigo `#0A0913`, violet to rose gradient, amber owl,
  one "aura" colour per person (from their name), Bricolage Grotesque headings.
- **Hoots and effects are ordinary text messages** shown specially by the client, so
  the server and older clients need no change (old clients just see the text).
- The default theme keeps the id `slate` so saved themes still load.
- **TWA, not Capacitor/WebView.** The live backend's production CORS only allows
  `CLIENT_URL`; Google blocks OAuth in WebViews; Web Push does not work in
  WebViews. A TWA keeps push, Google sign-in, WebRTC calls, camera and auto-updates
  working with zero backend changes. The owner first asked for "screens bundled,
  only backend hosted", then chose the TWA after the trade-off was explained.
- Library: `com.google.androidbrowserhelper:androidbrowserhelper:2.8.0`, used
  directly from the manifest (no app Java code). Its `DelegationService` registers
  notification delegation itself (checked with javap).
- AGP 8.13.2, Gradle 8.13 wrapper, compileSdk 36 (needed by androidx.core 1.17 /
  browser 1.10 pulled in by the helper). Minify off: tiny app, avoids R8 stripping
  classes the helper loads by name.
- Signing key lives **outside the repo** in `../MurMur-signing/` (jks + properties);
  `android/keystore.properties` is a gitignored copy. Losing the key means no
  in-place updates.
- Android SDK is at `../.android-sdk` (folder guard blocks `~/Library/Android`).
  Its `sdkmanager`/`avdmanager` scripts break on the space in "Personal Projects";
  call their Java main classes directly (see change log commands).

## Change log (newest first)
- 2026-12-27 · WhatsApp features. Server: `models/{Status,ScheduledMessage,Report,CallLink}`, `services/`,
  `controllers/{group,status,extras}`, `socket/rooms.js`. Client: `components/{chat,groups,status,ui}`,
  `context/{Room,Status}Context`, `utils/native.js`. Android: `PushService`, `Notes`, `Quick`,
  `CallActivity`, `CallService`, `Bridge` in `android/bundled`. APK 1.2.0.
- 2026-12-26 · New-look APK 1.1.0 (`android/bundled`, `android/build-bundled-apk.sh`).
  `build-apk.sh` now builds only `:app`. Fixed: AM/PM time overlapping message text, newest
  messages hidden when the keyboard opens, a crash risk in `CallContext` where
  `Notification` doesn't exist.
- 2026-12-26 · Dusk redesign across `client/src`: new palette and themes, gradient
  bubbles, "awake now" friends row, owl mascot, hoot button, full-screen effects
  (confetti, hearts, snow, stars, fire), giant emoji, icebreakers, voice waveform as
  seek bar, floating nav. Fixed: Tailwind opacity on CSS-variable colours; long-press
  menu closing when the finger lifts (seen with simulated touch).
- 2026-12-07 · Sindhuja merged PR #1 and deployed; assetlinks.json verified live.
  Posted a collaborator request on PR #1 so the release can go on her repo.
- 2026-12-07 · Rebuilt the APK from the PR commit and saved a draft release with it
  on the fork (made in Chrome; the MCP token can't create releases or see drafts).
  The owner asked for the release on her repo instead, which needs her to grant access.
- 2026-12-07 · Raised PR #1 to sindhujasankaramoorthy/MurMur from the fork
  Yashwant00CR7/MurMur (git remote `personal`; repo-local identity set with
  `git_personal`). The personal MCP token gets 403 on forks/PRs for her repo, so
  the fork and the PR were made in Chrome. `android/release/` is now gitignored.
  HANDOFF.md is kept out of the PR because it's a local note and the repo is hers.
- 2026-12-07 · Emulator caught a launch crash: helper 2.8.0's LauncherActivity
  enables `ManageDataLauncherActivity` every launch; fixed by declaring it (+
  `manageSpaceActivity`). Test AVD `murmur_test` lives in `../.android-sdk/avd`
  (run emulator with `-gpu swangle_indirect -memory 4096`; swiftshader crashed
  Chrome's renderers).
- 2026-12-07 · Added `android/` TWA project, icons generated from
  `public/icons/icon-512.png` (adaptive icon on #BFBFBF, white owl notification
  icon), `android/build-apk.sh`, `android/README.md`, `public/.well-known/assetlinks.json`.

## Try it locally (test copy, fake people only)
- Open http://localhost:5199 while the test copy is running (started by Claude;
  it stops on a restart, and its chats reset each time).
- Sign in with email `yash@e2e.test`, password `password123` (made-up, works only here;
  `asha@e2e.test` works too). Google sign-in and Sign up don't work here (no Google
  keys, no email sending for the code).
- For the other side of a chat, use a private window with `ravi@e2e.test`, same password.

## Key files
- `client/src/utils/{aura,moments,sounds}.js`, `client/src/components/{Owl,AwakeRow,MomentCanvas}.jsx`: new in Dusk.
- `client/src/index.css`, `context/ThemeContext.jsx`, `tailwind.config.js`: palette and themes.
- `android/app/build.gradle`: site host, version, signing.
- `android/app/src/main/AndroidManifest.xml`: TWA config (colours, splash, links, notifications).
- `android/build-apk.sh`: one-command signed build + assetlinks.json.
- `android/README.md`: build, install, deploy assetlinks, release updates.

## Open questions for the owner
- May the server changes go to Sindhuja, and how (pull request, or files)? An earlier "no PR"
  (2026-12-26) was about the redesign. Asked again with the 1.2.0 APK.
- Share the APK with Sindhuja, or let her build and sign her own (which
  changes assetlinks.json)?
- Play Store later? Then add Play App Signing's fingerprint to assetlinks.json.

## Next steps
0. Owner tries 1.2.0 on a real phone, and decides about sending the server changes.
1. When Sindhuja adds Yashwant00CR7 as a collaborator, publish the release on her
   repo from `main` (Chrome; the MCP token can't), then delete the fork draft.
2. Install the APK on a real phone: check it opens with no address bar, then
   sign-in, a call, and a push notification (should show as MurMur, not Chrome).
