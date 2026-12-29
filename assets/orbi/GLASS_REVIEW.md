# Orbi glass workspace review

Enable **Settings → Appearance → Orbi in chat**. A single local player anchors the welcome screen and stays mounted as the 40 px conversation indicator. The larger treatment layers a violet and cyan light field behind the original disc. During voice input and transcription three small glints orbit the disc. In conversation the surrounding artwork falls away so the reply, tool activity and decisions have space.

The glass effect uses CSS backdrop blur, translucent colour, edge highlights, shadows and a decorative SVG. The original footage supplies the liquid refraction. The page never needs to render chat text, tool payloads or the microphone into a second canvas. Pause Orbi motion and system Reduce Motion select still posters and disable the new motion effects.

## affectUI free catalogue

The cloud proxy denied access to [affectui.com](https://www.affectui.com/). The review used the project's [official catalogue of 75 free items](https://github.com/flohoeller/affectui/tree/d822aaa098fdfc8d7406e5a753c3cc5449de6154) and the linked React source. Only the formatting helpers in [tool-format.tsx](../../frontend/src/components/Orbi/tool-format.tsx) adapt upstream code. The [MIT notice](../../frontend/public/affectui-LICENSE.txt) ships with the app. The other controls use local code and the existing application state. No Pro components, illustrations or registry downloads are required.

| Free reference | Orbi treatment |
| --- | --- |
| [Tool Call Card](https://github.com/flohoeller/affectui/blob/d822aaa098fdfc8d7406e5a753c3cc5449de6154/components/tool-call-card-clean.tsx) | Expand individual calls to inspect and copy arguments and results. Group related calls per message. Surface failures, mark interrupted calls incomplete, and report durations only when supplied. No automatic retries. |
| [Thinking Loader](https://github.com/flohoeller/affectui/blob/d822aaa098fdfc8d7406e5a753c3cc5449de6154/components/thinking-loader-clean.tsx) | Pair the orb with a phase label, elapsed seconds and concurrent search or tool counts. Only real events advance the phase. |
| [Progress Tracker](https://github.com/flohoeller/affectui/blob/d822aaa098fdfc8d7406e5a753c3cc5449de6154/components/progress-tracker-clean.tsx) | Show completed searches alongside the number attempted and hits returned. Collapse the trace when synthesis begins. The final search count is unknown during execution, so a percentage would mislead. |
| [Segmented Control](https://github.com/flohoeller/affectui/blob/d822aaa098fdfc8d7406e5a753c3cc5449de6154/components/segmented-control-clean.tsx) | A small glass selection moves between Chat and Deep Research in the composer. Switching modes never submits a message. |
| [Message Actions](https://github.com/flohoeller/affectui/blob/d822aaa098fdfc8d7406e5a753c3cc5449de6154/components/message-actions-clean.tsx) | Keep copy and available read-aloud controls visible on touchscreens. Preserve voice settings and existing playback ownership. |
| [Decision Inbox](https://github.com/flohoeller/affectui/blob/d822aaa098fdfc8d7406e5a753c3cc5449de6154/components/decision-inbox-clean.tsx) | Keep explicit approval and denial in the existing bell with risk tier and expandable payload. Escape dismisses the panel and restores focus. Global pending actions do not imply a pause in this conversation. |

Agent Tree, Trace Waterfall, Context Map, Agent Handoff and Agent Inbox are Pro items. The free Agent Team illustration depicts scripted activity and could imply that other agents are running. The workspace omits these items.

## Glass renderer comparison

This comparison uses the projects' documentation and licensing. No runtime performance comparison was conducted.

| Project | Useful property | Fit for this chat |
| --- | --- | --- |
| [naughtyduk/liquidGL](https://github.com/naughtyduk/liquidGL) | WebGPU with WebGL and CSS fallbacks, shared rendering, controllable snapshots. | An option for a small fixed lens over isolated artwork. Snapshot management and the documented Safari warning for large panes argue against applying it across the workspace. Its [MIT grant](https://github.com/naughtyduk/liquidGL/blob/HEAD/LICENSE) excludes demo assets. |
| [ybouane/liquidglass](https://github.com/ybouane/liquidglass) | WebGL 1, direct video sampling and explicit invalidation. | The capture root requires direct children. Dynamic regions are captured each frame and each instance uses a WebGL context. Reconsider for a standalone motion study with one root. |
| [Glass-HQ/liquid-glass](https://github.com/Glass-HQ/liquid-glass/tree/HEAD/packages/liquid-glass) | Tiled capture with real HTML controls and reduced-motion support. | Its documented WebGL 2, OffscreenCanvas, popover and light-dark() requirements start at Safari 17.5, Chrome 123 and Firefox 128. The [frontend targets](../../frontend/vite.config.ts) include Safari 14, Chrome 87 and Firefox 78. |
| [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass) | React 19 and Tailwind 4 fit this stack. GlassTabs makes the selected mode easy to follow. | The moving selection translates well to CSS. The WebGL 2 renderer and UI SDK dependencies for GlassTabs would add a second interaction system for a two-option control. |

If true optical refraction is needed later, first trial a single small lens over decorative artwork only. Compare text contrast, input latency, memory, power and frame pacing with the CSS version on the oldest supported Mac. Preserve the current fallback and keep conversation content out of snapshots.

See [motion prompts and PNG handoff](VIDEO_PROMPTS.md) for the two states with current signals and an optional decision hold. See [development checks](../../frontend/ORBI.md) for build and browser commands.
