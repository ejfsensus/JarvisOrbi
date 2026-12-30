# Orbi development and release checks

The [implementation plan](../assets/orbi/IMPLEMENTATION_PLAN.md) covers the release checks. The chat visuals and Mac floating panel have independent switches. Both default to off.

## Start on Mac

From a checkout with the desktop prerequisites and npm dependencies installed, run `npm --prefix frontend run dev:orbi`. This stages the media, uses this checkout for the Python backend and disables upstream update checks for the development session.

1. In setup or **Settings → Inference source**, choose local Ollama or an OpenAI-compatible provider or server. Remote choices include OpenAI, OpenRouter, Groq and custom HTTPS gateways. Leave **OpenJarvis API URL** blank for the desktop server.
2. For a provider, enter its key and use **Check connection and list models**. Pick a chat model or type its exact deployment ID. The gateway needs to support `GET /v1/models` and `POST /v1/chat/completions`. Save and restart if you changed an existing source. Keys saved here are scoped to the normalized endpoint in the OS credential store.
3. Use **⌘K** in the main window to switch models. A voice turn takes the current chat model and conversation when you click. A remote model receives the transcript and conversation history.
4. Open **Settings → Speech**, select an installed Mac voice, adjust the speed and choose **Preview voice**. The system voice is the default. Voice and speed are saved on this device. For additional voices use macOS System Settings → Accessibility → Spoken Content or Read & Speak. Check **Voice input** for the active transcription backend. The desktop server tries local Faster Whisper first in automatic mode. A configured cloud transcription service can receive audio if selected or if local setup fails.
5. Turn on **Settings → Appearance → Floating Orbi on Mac**. Click once, allow microphone access when prompted and speak. Pause for about 1.3 seconds or click again to send. Recording stops after 10 seconds without speech or 60 seconds total. Click during transcription, generation or speech to stop. To discard a recording, right-click and choose **Cancel voice** or press Escape in the main window.

The floating orb never opens a text composer. Right-click **Open Jarvis** to type or review the conversation. With the panel enabled, the global shortcut starts voice too. While hidden, the shortcut opens the main app. The legacy quick chat shortcut remains available when the panel is disabled. The full-window dictation and automatic read-aloud settings are independent of floating voice.

### Voice and motion

| Signal | Orbi state |
| --- | --- |
| macOS is asking for microphone permission | Waiting |
| Microphone is recording | Listening |
| Recording closed and transcription pending | Transcribing |
| Model preparing a reply, calling a tool, or producing text | Thinking, Searching, Working, Writing |
| Native speech has started | Speaking |
| Cancelled or finished | Idle |
| Permission, transcription, model or playback error | Failed with details in the main app |

Changing model or conversation, hiding Orbi or disabling the panel cancels the current voice turn. Only a completed reply goes to speech. The panel receives state labels. Audio capture and Mac voice playback run in the native app. Temporary recordings are removed when recording ends. Transcription uses the local OpenJarvis server. No API key or transcript is sent to the panel.

## Chat

See the [glass workspace review](../assets/orbi/GLASS_REVIEW.md) and [video prompts and PNG handoff](../assets/orbi/VIDEO_PROMPTS.md).

After setup, open Settings → Appearance → Orbi in chat. The chat orb triggers voice when the Mac panel is enabled and visible. Otherwise it focuses the composer. Pause Orbi motion and system Reduce Motion each select still images. Only completed foreground research with actual output can trigger Success. Dreaming remains disabled pending a reliable background activity signal.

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

Vite stages the classic script, twelve posters and twelve MP4s under `public/orbi/v1`. This generated directory is ignored. Rebuild after replacing clips. The same 25 files appear in the web and Tauri frontend outputs. The Mac panel adds two shell files. Workbox skips this directory.

## Mac proof only

A normal build omits the native shell resources and the floating panel controls. On a Mac, with the desktop prerequisites installed, run the following from `frontend/` for a local proof. Stage the media first so Tauri can resolve its resource inputs. The extra config copies the shell and the staged runtime into the bundle for the restricted file-based WKWebView. The main window uses Tauri's embedded web assets. Budget one extra raw media set in the proof and measure the installed size before choosing a production renderer.

```sh
npm run dev:orbi
# After quitting dev, build only a local app bundle.
VITE_OPENJARVIS_NO_UPDATER=1 npm run tauri build -- --config src-tauri/orbi.conf.json --bundles app
```

Finish setup, then enable Floating Orbi on Mac in Appearance. Exercise the first journey in the plan. Use the tray to show a hidden orb or reset placement. Disable the panel to remove its view. Disable chat visuals separately to restore the original chat indicators. No database migration is required.

## Evidence and open gates

- On this branch, a Mac WebKit probe decoded the eleven active states from the local app bundle and confirmed the paused poster. A generated Mac voice sample passed through the local Whisper transcription endpoint. The microphone permission prompt, actual microphone levels and live provider billing credentials still need a user session. The following earlier checks predate the voice additions.

- Baseline at `61d70865` passed 165 frontend tests. The existing shortcut, overlay import interval and owned-backend shutdown were inspected in source. Native behavior was not baselined on a Mac.
- Linux passed 169 frontend tests and 60 desktop Rust tests. Both frontend builds passed. The desktop suite used Rust stable and locally extracted Debian development libraries for GTK, WebKit, app indicators and D-Bus.
- Headless Chromium passed the chat and overlay checks on a custom-port `jarvis gui --no-server` and the served build. A separate run against an API-key-protected mock engine verified one completion request, no Authorization header on Orbi media, and successful byte ranges with video/mp4 on both servers. All nine clips decoded over HTTP. After 100 rapid clip switches the player retained one video element. This does not measure decoder memory or energy.
- The AppKit module passed an Apple-silicon Rust type check. The complete cross-check stopped at Cocoa headers required by the existing notification plugin. An isolated copy of the desktop library also type-checked with that plugin omitted. No plugin was removed from the repository.
- **Mac release gate remains open.** Confirm packaged file playback away from Vite and the checkout, native transparency, corner pass-through, focus restoration, keyboard and VoiceOver, Spaces, display changes, wake, user switching, backend recovery, quit and relaunch. Compare 1× and 2× visuals, WebKit versions, actual startup latency, decoder lifetime, and ten-minute idle energy with the panel disabled. Test Windows separately. Chromium's managed policy blocked local file navigation, so the HTTP checks cannot establish native file playback.
- Keep the native proof opt-in. Confirm fork signing, bundle identifier and updater destinations before distribution. No release was published.
