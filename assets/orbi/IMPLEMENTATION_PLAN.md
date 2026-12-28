# Orbi for OpenJarvis · implementation plan

**Status — proposed, for a separate implementation task.** Reviewed against [JarvisOrbi at 5e15339](https://github.com/ejfsensus/JarvisOrbi/tree/5e15339ef6ff509e560296f92c62a61881e71bf5). The [visual handoff](README.md) runs independently. This branch adds reference files only. It changes no application entry point, service, installer or default.

## 1. Experience to deliver

Orbi is the place to start a conversation and see what Jarvis is doing. A small glass orb floats above the macOS desktop. Click it to ask a question without losing the current workspace. The same orb anchors the full chat interface in the browser and the Tauri main window. The current assistant, chat history, approval controls and model setup remain in charge.

**First complete journey.** Enable Orbi in Settings after setup. Drag the orb near the right edge of the screen. Click to open quick chat beside it, submit a question, and see Thinking change to Composing when a reply starts. Press Escape to dismiss the finished conversation. Choose **Open Jarvis** from the orb menu to continue in the main app. Disconnect the backend and check that the orb visibly reports Offline and offers recovery. Reconnect without restarting the desktop.

| Surface | Proposed layout and interaction |
| --- | --- |
| Floating companion | Default 96 pt diameter, adjustable 64–160 pt. Circular glass, restrained halo, no rectangular chrome. Place 24 pt inside the lower-right visible display frame on first use. Suppress motion when hidden. |
| Quick chat | Reuse the existing 560 × 400 panel. Place it on the side with room, clamp to the visible frame, keep the orb unobscured. Preserve model picker, stop button, keyboard and conversation behavior. |
| Browser and Tauri GUI | In the empty chat, place a 176–224 CSS px orb over the greeting and existing input. On the first send, shrink it to a 36–44 px status button in the chat header. Keep one live player mounted through the transition. Show a short status label and retain transcript, citations, tools, system panel and approval bell. |
| Settings | Separate switches for chat visuals and the macOS floating panel, plus size, pause motion, hide, reset position and show on all Spaces. Default off during rollout. Browser settings omit Mac-only controls. |

**Gesture contract.** A primary click toggles quick chat. Movement over 5 pt starts a drag and cancels the click. Secondary click opens Open Jarvis, Quick chat, Pause/Resume motion, Hide orb and Settings. A tray item restores a hidden orb. Preserve ⌘⇧Space as the existing quick-chat shortcut. Escape stops an active quick-chat generation first, then dismisses the panel on a second press. The GUI orb focuses the existing composer. No gesture implicitly records audio or approves a pending action.

**Scope decision.** The Tauri main window is the desktop companion's full GUI. The same React UI also runs independently through `jarvis gui`. The desktop and its quick chat share live status. An independently launched browser tab reflects its own session. Live pairing across unrelated browser origins, background microphone access, wake words and new agent capabilities are outside the first release. The browser must remain usable with the desktop app closed.

## 2. Existing code to extend

All paths below are relative to the repository root. Check for upstream changes before starting.

| Current seam | Use in the next task |
| --- | --- |
| [Desktop runtime](../../frontend/src-tauri/src/lib.rs) · `native_overlay`, `run`, `on_main_thread` | Already creates a macOS NSPanel with a WKWebView, registers the shortcut, owns the tray and manages backend startup. Keep quick chat. Add a separate, non-key companion panel so showing a status indicator never calls the existing focus-taking `show()`. |
| [Quick chat](../../frontend/src-tauri/src/overlay.html) | Has its own fetch stream, abort handling and WebKit message handler. Publish lifecycle changes from it. The similarly named file under `desktop/src-tauri/` is outside this build path. |
| [App](../../frontend/src/App.tsx) · [store](../../frontend/src/lib/store.ts) | Setup gates the main UI. Desktop currently imports overlay history every five seconds using `get_overlay_conversation`. Preserve that path for history. It cannot provide live animation timing. |
| [Layout](../../frontend/src/components/Layout.tsx) · [SystemPulse](../../frontend/src/components/SystemPulse.tsx) · [ApprovalBell](../../frontend/src/components/ApprovalBell.tsx) | Reuse health, managed-agent and approval observations. Move shared observations above the indicators if necessary. Avoid extra polling and competing activity indicators. |
| [ChatArea](../../frontend/src/components/Chat/ChatArea.tsx) · [InputArea](../../frontend/src/components/Chat/InputArea.tsx) · [SSE reader](../../frontend/src/lib/sse.ts) | Reuse the existing stream owner and emit typed facts where send, tool, search, synthesis, delta, cancel and error outcomes are known. Preserve message updates and abort behavior. |
| [Speech input](../../frontend/src/hooks/useSpeech.ts) · [speech output](../../frontend/src/lib/tts.ts) | Observe the existing recorder and shared TTS store. Keep voice opt-in and playback ownership unchanged. |
| [Vite](../../frontend/vite.config.ts) · [Tauri config](../../frontend/src-tauri/tauri.conf.json) · [server static routing](../../src/openjarvis/server/app.py) | Account for Vite dev, web output in `src/openjarvis/server/static`, Tauri output in `frontend/dist`, and native bundle resources. The separate raw WKWebView needs its own local asset base. |

## 3. Architecture and data flow

```text
Existing request / microphone / speech / health owners
  └─ typed activity facts → session reducer → React status and Orbi player
                                  └─ Tauri main only → native status coordinator
Quick-chat stream → WebKit handler ──────────────────→ native status coordinator
                                                       ├─ floating player
                                                       └─ quick-chat status in main GUI
```

### One owner for each request

1. In a proposed `frontend/src/lib/orbi/`, define an activity type, a pure reducer, selectors and a small transient store. Capture a fresh turn ID on send, even for repeated sends within the same conversation. Associate the ID with the request controller. The original request code owns all network calls. Do not stream tokens into the visual store.
2. The React adapter publishes phase changes only. Use the current stream's conversation ID and the active chat ID to keep the chat header scoped correctly. Switching chats detaches the old header. A background turn can retain a separate activity badge. A late completion cannot animate the newly selected conversation. Preserve ownership checks through catch, finally, model change and route unmount.
3. For desktop, introduce a Mac-only Rust coordinator with a latest snapshot per producer. Main uses a narrow Tauri command restricted to the main window. Quick chat sends a dedicated, validated WebKit message from its trusted main frame. The floating document receives a snapshot after readiness and subsequent changes. If quick chat is active, main may display a **Quick chat active** badge without changing its selected thread. Never echo received events back to the coordinator.
4. Carry only protocol version, source, producer instance, monotonic sequence, opaque turn ID, phase and bounded flags or counts. Source comes from the receiving channel. Reject stale sequences, duplicate terminal events, invalid values and untrusted frames. Exclude message text, tool inputs, credentials, file paths, query strings, audio and transcripts. Reset snapshots on reload, shutdown or producer loss. Use an active-only lease with heartbeat and resync after wake to avoid a permanently busy orb.
5. For concurrent sources, keep terminal effects with the initiating turn. Recording status is always visible. Among live turns prefer the most recently interacted-with active owner, then another active owner, then background activity. When the chosen turn finishes, show any remaining work before a success effect. Do not infer completion from a panel becoming hidden or a socket closing.

### State and playback contract

Semantic state determines the text and controls. A clip may finish while its task continues. Use the [existing player](Compact/orbi/orbi.js) as a renderer. Change its state on meaningful transitions. Avoid recreating the video for each token, elapsed-time tick or React render.

| Observed condition | Visual | Exit and safeguards |
| --- | --- | --- |
| Setup incomplete, backend offline or operation failed | Held Resting poster plus explicit Setup, Offline or Failed label and distinct icon | Offer setup, retry or settings. Keep the current error banner. Never imply the assistant is ready. |
| Recording confirmed by `useSpeech` | Listening | Stop on recorder stop, denial, track loss or unmount. Keep a visible recording indicator and explicit stop action even with motion disabled. |
| Transcribing, request submitted, `agent_turn_start` or `inference_start` | Thinking | Before first output, stay semantically Thinking. After the six-second clip, hold a quiet frame until a new fact arrives. |
| Research `search_call` with pending work, or an explicitly classified retrieval tool | Searching | End when the last matching search resolves or the turn ends. Preserve the opening iris once, then use the player's 1.58 s loop restart. |
| Non-retrieval `tool_call_start` | Working once | Count running calls, including parallel calls. Hold the settled frame for a long tool. On `tool_call_end`, recompute remaining work. A tool result alone cannot finish a turn. |
| First nonempty text delta, research `synthesis`, or TTS speaking | Composing | Label as Writing or Speaking. Handle a later tool interruption. Reading an old message aloud must never trigger a new answer or completion flare. |
| Confirmed successful foreground task | Success once | Play once per turn, then recompute current status. A new request, recording or error immediately preempts the flare. |
| Ready without activity | Idle, then Resting after 90 seconds | Resume on engagement. Low-power mode may hold a poster instead. |
| Explicitly observed running background agent with no foreground turn | Dreaming | Show a background label. Clear on stop, loss of fresh status or foreground activity. Keep optional and off until reliable status is available. |

**Priority and timing.** Keep permission and approval indicators separate from motion. For the selected source, use failure or setup, recording, pending search, running tool, output, waiting, confirmed completion, background activity, then availability. A lost backend must not hide a live microphone indicator. Coalesce short noncritical phase changes over about 120 ms. Never delay recording, stop, failure or cancellation. Skip the flare on abort, timeout, unmount, empty output, incomplete stream and model switch. Cancel stale timers and animation callbacks by turn ID and transition generation.

**Two implementation traps.**

- The standalone demo advances Thinking to Composing and Working to Idle on media end. Set the player's `once` before starting controlled one-shots and use `orbend` only to settle the visual. Remove it for loops. A normal loop need not emit an end event. Under reduced motion, render the corresponding masked poster and update labels independently. Do not call `play()` automatically to override a user's preference.
- [Agent streaming](../../src/openjarvis/server/stream_bridge.py) and [other chat paths](../../src/openjarvis/server/routes.py) can encode errors as text followed by a normal stop. Quick chat also inserts fallback text on failure. Neither a nonempty answer nor a stop marker proves success. Initially reserve the flare for explicit positive outcomes, such as a completed research run with output and no prior error. Ordinary chat returns quietly to Idle. If ordinary chat needs the flare, specify and test a backwards-compatible typed outcome with server owners first. Never classify by matching generated prose.

## 4. Rendering and desktop lifecycle

### Shared web component

- Add a typed wrapper in `frontend/src/components/Orbi/`. Load one classic external script once per document and wait for element registration. The existing script resolves media from `document.currentScript.src`. Preserve that relationship when staging it. An inline bundle or an ES module import would require an explicit base URL adaptation. Both editions register the same element, so select one at build time.
- Stage only Compact's script, nine MP4s and nine matching WebP posters at a stable versioned path through the dev server and build pipeline. Keep generated copies out of source control. Validate output in both build directories. Exclude the full Studio demo, ZIPs, large stills and unused thumbnails. The existing Workbox glob skips MP4 and WebP. Cache only an idle poster for an offline shell if needed. Never require all videos before chat starts.
- Add a masked poster underneath initialization. On registration timeout, missing media, unsupported playback or blocked autoplay, keep a usable button, accessible text and poster. On failure of both assets show a simple static status symbol. Validate HTTP byte ranges, MIME types and actual decoded frames. The SPA fallback can return HTML for a missing resource.
- Preserve the repo's compatibility baseline. Vite targets Safari 14 and the Tauri config declares macOS 10.15. The raw player uses private class members, `Object.hasOwn`, optional chaining, CSS aspect ratio and Web Animations. Test packaged WebKit separately. Transpile the classic script and provide compatibility helpers or select the static fallback before registration. Do not silently raise the platform minimum.
- Let the wrapper own one player per visible surface. Unsubscribe on unmount and on React Strict Mode remount. Pause when hidden or asleep. Resume from the latest snapshot without replaying old effects. Allow at most two decoders per surface during a crossfade and one afterward. Respect OS Reduce Motion and a persistent manual pause. A visible text status and polite, debounced announcements convey changes without relying on color.

### Floating panel

1. Introduce `frontend/src-tauri/src/orbi_panel.rs` behind the macOS target guard, initialized only after setup and explicit enablement. Share the existing process, backend, tray and main-thread dispatcher. Keep independent panel state and lifetime. A disabled installation creates no orb view and makes no visual network requests.
2. Use an [AppKit nonactivating panel](https://developer.apple.com/documentation/appkit/nswindow/stylemask-swift.struct/nonactivatingpanel) and a minimal local WebKit document. Keep the content and native surface clear around the circle. Use a native circular clip or mask if WebKit paints a background. Avoid adding private WebKit selectors. Verify full transparency and click routing in a native spike before committing to the renderer. If WebKit cannot play local media reliably, retain the panel and use a native masked video layer with the same compact files and transition contract.
3. Package only the local shell and its media via [Tauri bundle resources](https://v2.tauri.app/develop/resources/). Resolve the installed path through the app resource resolver. Use [WKWebView file loading](https://developer.apple.com/documentation/webkit/wkwebview/loadfileurl%28_%3Aallowingreadaccessto%3A%29) with read access limited to that resource directory. Do not assume the existing quick-chat HTML's API-server base URL serves local files. Measure duplication between Tauri web assets and native resources and avoid a second media copy where the installed path can safely be shared.
4. Keep the floating view display-only. Handle click, drag, contextual menu and accessibility actions in the native host. Permit only the bundled document, reject external navigation and restrict the bridge to readiness and validated rendering status. Keep shell, process, keychain, microphone and filesystem permissions away from the companion. Do not widen the main Tauri capabilities or permit arbitrary JavaScript strings from a message.
5. Keep a tightly sized hit region. Verify clicks in transparent corners reach the underlying app. CSS clipping alone is not a desktop input policy. Test a native mouse pass-through approach without requesting global input monitoring. When moving, clamp to the destination display's visible frame. Persist the screen identifier and normalized location on drag end. Re-clamp on display loss, resolution change and wake. Default to the current Space, avoid covering full-screen presentations, and expose all-Spaces as opt-in.
6. Showing the orb must leave keyboard focus in the previous app. Only an explicit quick-chat gesture calls the existing overlay focus path. Dismissing it restores prior focus. **Open Jarvis** should show and focus the main window even if already visible, navigate to chat, and request a one-time overlay import if appropriate. Wait for a matching import before selecting the thread. Keep existing IDs and avoid duplicating messages. If a turn is active, show its owner instead of starting another send.
7. Add Show/Hide Orbi and Reset Position to the tray. Keep the shell alive when the main window closes while the companion is enabled. Distinguish hiding the window from quitting. A second launch restores the main window. On explicit quit, detach WebKit handlers and observers, release native objects on the main thread and preserve the existing owned-backend cleanup. Leave launch-at-login preferences unchanged.

## 5. Implementation order and release gates

| Stage | Work for the next task | Exit criterion |
| --- | --- | --- |
| 0 · Baseline and native proof | Record clean chat, research, shortcut, overlay import, startup and quit behavior. Prove local masked playback, corner input, focus and drag in a disposable Mac build. | A packaged app works away from the checkout, without Vite. Record WebKit or native renderer decision, supported OS and measured resource overhead. |
| 1 · Motion contract | Add typed reducer, lifecycle adapters and tests. Include split SSE reads, tool overlap, terminal classification, stale events and recording teardown. | Deterministic traces pass without a live model. No new request is made by the visuals. |
| 2 · Web GUI | Stage compact assets, implement the React wrapper, add Settings, empty and active chat treatments, fallbacks and accessibility. | Browser dev, served build and Tauri main window reflect real events. Disabled mode restores current behavior. |
| 3 · Mac companion | Add the panel and tray controls, saved placement and close/quit lifecycle. Reuse quick chat and its shortcut. | The orb can be summoned, moved, hidden and restored without stealing focus. Reconnect and display changes recover correctly. |
| 4 · Synchronization | Connect main and overlay publishers to native arbitration. Extend the quick-chat reader to retain named events across reads before claiming tool-level precision. | Concurrent and interrupted sessions never produce duplicate sends, spurious success or stuck animation. |
| 5 · Candidate build | Run the matrix below, profile, check signed resources and document rollout. | Enable only after sign-off. Keep independent feature switches and static fallback. |

### Verification checklist

- **Unit and event tests.** Start with [stream ownership](../../frontend/src/lib/store.stream-ownership.test.ts) and [TTS](../../frontend/src/lib/tts.test.ts) tests. Add fake-clock cases for a 30-second wait, search followed by synthesis, overlapping same-name tools, mic denial, partial answer plus abort, error chunk plus stop, turn B starting during A's flare, replayed history, and a producer restarting. Preserve SSE event names across chunk boundaries. Test validated source, sequence, priority and expired snapshots in Rust.
- **Web.** In `frontend/`, run the repo-pinned toolchain, `npm ci`, `npm test`, `npm run build` and `npm run build:tauri` in a clean checkout. Check `jarvis gui` with custom ports and the built server with a configured API key. Verify a single chat request per submit, one recording owner, no new auth headers on static media, no history flashes and no duplicated health or agent polling.
- **Mac.** Run `cargo test --manifest-path frontend/src-tauri/Cargo.toml` from the root and `npm run tauri dev` from `frontend/`. Test an installed local build on Apple silicon and the oldest supported WebKit available. Exercise multiple displays, Spaces, sleep, wake, app switching, shortcut conflicts, tray recovery, relaunch, backend loss, clean quit and a pre-existing server. Verify no new permission prompts from enabling the orb.
- **Visual and energy.** Compare all nine clips with the standalone demo at 1× and 2× display scales, against light and dark wallpapers. Check first-frame flash, the iris seam, wing detail, one-shot interruptions and the reduced-motion poster. Inspect 100 rapid state changes for leaked views, observers and decoders. Target a warm visual response within 250 ms, no extra inference requests, no video playback while hidden and no sustained growth in live players. Record a ten-minute idle CPU, memory and energy comparison against the disabled app on the same Mac. Switch to held idle if the budget fails.
- **Regression and rollback.** Preserve Windows and Linux builds with the native module excluded. Keep approval actions in the current approval UI. Test VoiceOver, keyboard-only use and reduced motion. If the panel fails, disable it and keep the existing shortcut and full UI usable. If the React player fails, hide it and retain text status. No conversation migration or backend replacement is needed. Confirm fork-specific signing, identifier and update targets before distributing builds. The current updater points upstream.

## 6. Handoff to the implementation task

Start from this assets branch or a revision containing it. Recheck the repository seams and begin at Stage 0. Preserve the reference demos as visual fixtures. Implement in independently reviewable stages, recording the Mac proof results before choosing a fallback. Keep the OpenJarvis setup, privacy choices, service ownership and approval model intact. Do not publish a build as part of development.
