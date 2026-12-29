# Orbi development and release checks

The [implementation plan](../assets/orbi/IMPLEMENTATION_PLAN.md) covers the full release gate. The chat UI and the Mac proof have independent switches. Both default to off. The Compact and Studio demos remain unchanged.

## Chat

See the [glass workspace review](../assets/orbi/GLASS_REVIEW.md) and [video prompts and PNG handoff](../assets/orbi/VIDEO_PROMPTS.md).

After setup, open Settings → Appearance → Orbi in chat. The orb focuses the composer. Pause Orbi motion and system Reduce Motion each select still images. The existing mic button owns recording and the existing player owns speech. Only completed foreground research with actual output can trigger Success. A normal completion can carry an error in ordinary text, so chat returns quietly to Idle. Dreaming remains disabled pending a reliable background activity signal.

From `frontend/`, use the Node and npm versions in package.json.

```sh
npm ci
npm test
npm run build
npm run build:tauri
npm run dev
```

In another terminal with Python Playwright and Chromium, run the following from the repository root against the running dev server. Pass a different port for a served build. The script uses a fresh browser context with mock chat, research, speech, health and WebKit endpoints. It does not request microphone access.

```sh
python frontend/scripts/check_orbi.py --port 5173
cargo +stable test --locked --manifest-path frontend/src-tauri/Cargo.toml
```

Vite stages the classic script, nine posters and nine MP4s under `public/orbi/v1`. This generated directory is ignored. Rebuild after replacing clips. The same 19 files appear in the web and Tauri frontend outputs. They total 16,467,541 bytes before packaging. Workbox skips this directory. A missing player or media file leaves the status and composer button available.

## Mac proof only

A normal build omits the native shell resources and the floating panel controls. On a Mac, with the desktop prerequisites installed, run the following from `frontend/` for a local proof. Stage the media first so Tauri can resolve its resource inputs. The extra config copies the shell and the staged runtime into the bundle for the restricted file-based WKWebView. The main window uses Tauri's embedded web assets. Budget one extra raw media set in the proof and measure the installed size before choosing a production renderer.

```sh
npm run build:tauri
npm run tauri dev -- --config src-tauri/orbi.conf.json
# After quitting dev, build only a local app bundle.
npm run tauri build -- --config src-tauri/orbi.conf.json --bundles app
```

Finish setup, then enable Floating Orbi on Mac in Appearance. Exercise the first journey in the plan. Use the tray to show a hidden orb or reset placement. Disable the panel to remove its view. Disable chat visuals separately to restore the original chat indicators. No database migration is required.

## Evidence and open gates

- Baseline at `61d70865` passed 165 frontend tests. The existing shortcut, overlay import interval and owned-backend shutdown were inspected in source. Native behavior was not baselined on a Mac.
- Linux passed 169 frontend tests and 60 desktop Rust tests. Both frontend builds passed. The desktop suite used Rust stable and locally extracted Debian development libraries for GTK, WebKit, app indicators and D-Bus.
- Headless Chromium passed the chat and overlay checks on a custom-port `jarvis gui --no-server` and the served build. A separate run against an API-key-protected mock engine verified one completion request, no Authorization header on Orbi media, and successful byte ranges with video/mp4 on both servers. All nine clips decoded over HTTP. After 100 rapid clip switches the player retained one video element. This does not measure decoder memory or energy.
- The AppKit module passed an Apple-silicon Rust type check. The complete cross-check stopped at Cocoa headers required by the existing notification plugin. An isolated copy of the desktop library also type-checked with that plugin omitted. No plugin was removed from the repository.
- **Mac release gate remains open.** Confirm packaged file playback away from Vite and the checkout, native transparency, corner pass-through, focus restoration, keyboard and VoiceOver, Spaces, display changes, wake, user switching, backend recovery, quit and relaunch. Compare 1× and 2× visuals, WebKit versions, actual startup latency, decoder lifetime, and ten-minute idle energy with the panel disabled. Test Windows separately. Chromium's managed policy blocked local file navigation, so the HTTP checks cannot establish native file playback.
- Keep the native proof opt-in. Confirm fork signing, bundle identifier and updater destinations before distribution. No release was published.
