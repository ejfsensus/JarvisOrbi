# Orbi visual handoff

**[Read the macOS companion and GUI implementation plan](IMPLEMENTATION_PLAN.md)**

This directory contains the existing visual assets and their standalone test page. It has no connection to a running assistant. A fresh checkout can preview the animations without a model, API key, installer or network connection.

![Orbi Motion Studio in Idle, showing nine motion choices](Preview.png)

## Preview locally

Open [Studio/index.html](Studio/index.html) from disk in a browser that plays H.264. Select a card or use 1–9. Try **Play sequence** and use **Background → Light** to inspect the circular mask. The [Compact demo](Compact/index.html) tests the smaller media set. GitHub's file viewer shows the HTML source.

| Material | Intended use |
| --- | --- |
| [Compact player](Compact/orbi/) | 384 px, 24 fps. Proposed default for the floating orb and embedded chat status. |
| [Studio player](Studio/orbi/) | 512–896 px, 24 fps. Review on a large display or use for a larger GUI treatment. |
| [Original transparent stills](stills/) | One full-resolution PNG disc per state for design work. These retain the original framing, including the floor line in Searching. For matching playback crops use the masked WebP posters. |
| [Player controls and timing](Studio/README.md) | Existing embed API and example. Both editions share the same element name and script. Use one edition per document. |

The web component supplies the circular mask. The MP4 files are square, silent video. Keep the script next to its media directory. Only the preview page supplies the star field, dial and playback controls. Both editions contain a copy of the preview so either can be used independently.

## Source map

The still number refers to the original 1-based frame in the local archive. Several loops overlap their head and tail, so a source frame number is not a player timestamp.

| Frame | State | Source | Poster frame | Studio px |
| --- | --- | --- | ---: | ---: |
| <img src="stills/idle.png" width="56" alt=""> | Idle | Breath | 180 | 848 |
| <img src="stills/listening.png" width="56" alt=""> | Listening | Held magenta | 216 | 656 |
| <img src="stills/thinking.png" width="56" alt=""> | Thinking | Filaments | 97 | 652 |
| <img src="stills/searching.png" width="56" alt=""> | Searching | Iris | 99 | 512 |
| <img src="stills/composing.png" width="56" alt=""> | Composing | Rewrite | 61 | 648 |
| <img src="stills/working.png" width="56" alt=""> | Working | Plasma arc | 67 | 896 |
| <img src="stills/success.png" width="56" alt=""> | Success | Prismatic flare | 90 | 652 |
| <img src="stills/resting.png" width="56" alt=""> | Resting | Shrine | 60 | 848 |
| <img src="stills/dreaming.png" width="56" alt=""> | Dreaming | Kaleidoscope | 36 | 652 |

Compact also includes [Speaking, Transcribing and Waiting](VIDEO_PROMPTS.md). Use the cards or arrow keys to browse all twelve states. Studio retains the original nine. The application bundles the Compact player, twelve MP4s and twelve WebP posters. Demo thumbnails, full frame sequences, alternate takes and ZIPs stay outside the app bundle.
