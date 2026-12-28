# Orbi Motion Studio

Open **index.html** in a browser with H.264 playback. The page works locally and has no external dependencies.

Select a motion or press **1–9**. Select the active motion to replay it. **Play sequence** runs every state once in order, then returns to Idle. Selecting any card during the sequence takes over immediately. Try **Background → Checkerboard** or **Light** to inspect the edge without the cosmic backdrop. Use **F** for focus mode, **R** to restart, and the arrow keys to move between states. Drag the timeline while paused to inspect a frame.

## Use the orb in another project

Copy the entire `orbi/` folder beside your page. Set the width to size the orb. Its height follows automatically. The player applies a circular mask, so the surrounding page shows through. The silent MP4 files on their own are square. All background graphics, dial markings and controls belong to the demo.

```html
<script defer src="./orbi/orbi.js"></script>
<orbi-player state="idle" id="assistant" role="img"
  aria-label="Animated orb" style="width: 240px"></orbi-player>
```

Drive the player from application events after the element has loaded. For instance, this makes an input switch the orb to Listening while focused, then back to Idle.

```html
<input id="message" aria-label="Message">
<script>
  customElements.whenDefined('orbi-player').then(() => {
    const orb = document.querySelector('#assistant');
    const field = document.querySelector('#message');
    field.addEventListener('focus', () => { orb.state = 'listening' });
    field.addEventListener('blur', () => { orb.state = 'idle' });
  });
</script>
```

## Playback

| State | Visual | Seconds at 1× | What happens next |
| --- | --- | ---: | --- |
| idle | Slow blue breath | 14.67 | Loops |
| listening | Magenta gathers in the wings | 14.25 | Loops |
| thinking | Filaments brighten | 6.00 | Moves to composing |
| searching | Sigil opens into an iris | 15.00 | Repeats from 1.58 s, skipping the opening |
| composing | The pattern keeps changing | 7.38 | Loops |
| working | Plasma arc crosses the glass | 5.13 | Returns to idle |
| success | Prismatic flare | 2.54 | Returns to idle |
| resting | Gold and green drift | 5.96 | Loops |
| dreaming | Kaleidoscopic blue forms | 5.33 | Loops |

- Assign `orb.state` or set the `state` attribute. Call `orb.restart()` to retrigger the current state.
- Use `orb.pause()`, `orb.play()`, `orb.currentTime` in seconds, and `orb.playbackRate` from 0.25 to 4. Read `orb.paused` and `orb.duration`.
- Add `paused` to begin on the first frame. Add `once` to disable automatic loops and handoffs and hold the last frame. Remove it with `orb.removeAttribute('once')`.
- Set the CSS property `--orbi-lift: 0%` on the element to disable vertical movement while the light inside keeps moving.
- Listen for `orbchange`, `orbplayback`, `orberror`, or `orbend`. Each event carries `event.detail.state`. For a reliable end event on every state, set `once` before playing. Native loops never reach the ended state.
- Reduced-motion mode starts on a representative still. Calling `play()` starts the internal animation. The vertical float stays off.
- The player requests media as states are selected. Serve MP4 files with byte-range support for efficient seeking online. If autoplay is restricted, call `play()` after user input.
