# Additional Orbi motion studies

**Make Speaking first.** It currently shares Composing with Writing, even though the user has switched from reading to listening. Next, Transcribing can distinguish a closed microphone from live capture. The third study is optional and needs a reliable new signal before integration.

Use image-to-video with the [original Idle disc](stills/idle.png) as the identity and framing reference. Use the same source, seed if available, and colour treatment across takes. The prompts are independent. Keep the surrounding interface, wave lines and stars out of the reference. Orbi adds those in the app.

## 1. Speaking · 4 seconds · 96 frames

**Cue** — Audio for a message in the current conversation is actually playing. Stop on pause, interruption, playback error or end. The loop is an abstract cadence and needs no access to audio or text.

> Animate the supplied Orbi image as a seamless four-second silent loop, square, 24 fps. Preserve the exact centred circular silhouette, scale, glass thickness, deep indigo shadows, liquid violet core, cyan edge lights and mirrored wing-shaped reflections of the source. Lock the camera and the outer lens. Give the glass an expressive, conversational rhythm through internal refraction. From 0 to 1.25 seconds send a pair of soft, unequal lavender pressure waves from the central seam out through both wings. Let the first travel farther than the second. Each crest bends the existing reflections gently and dissolves just inside the rim. From 1.25 to 1.75 seconds let the glass settle. From 1.75 to 3.35 seconds send a longer violet swell followed by one quiet cyan echo, again moving outwards. From 3.35 to 4 seconds release to the exact initial lighting, position and velocity. Preserve dark space between the pulses. No mouth, face, equalizer, sound waves outside the sphere, symbols, lettering, sparkles, cuts, camera motion, strobe, bloom bursts or bouncing outline.

Choose a poster near frame 14 with a crest halfway along the wings. At 40 px, the outward travel should read even without the tiny specular highlights.

## 2. Transcribing · 3 seconds · 72 frames

**Cue** — Recording has stopped and the captured utterance is being transcribed. End immediately on transcript, cancellation or failure. Keep the existing Listening clip exclusively for an open microphone. If transcription finishes too quickly to see, skip the extra motion.

> Animate the supplied Orbi image as a seamless three-second silent loop, square, 24 fps. Keep the camera fixed and match the exact circular crop, diameter, glossy cobalt rim, purple liquid depth and symmetrical wing-like interior reflections. The outer rim is absolutely still. All movement is inside the middle two thirds of the sphere. From 0 to 0.85 seconds draw three soft, already-present lavender filaments on each side inwards along the curved glass toward the vertical seam. From 0.85 to 1.9 seconds the filaments gently align into two closely spaced silver-violet folds, as if scattered detail is resolving into order. From 1.9 to 2.4 seconds hold the alignment with a slight pearlescent shimmer. Through 3 seconds dissolve the folds into the original reflection pattern, matching the starting pose and velocity without reversing the sweep. Keep illumination restrained and contrast readable at small scale. No light entering from outside, reactive microphone pulses, outward ripples, spinning iris, text, letters, waveform, icons, lens movement, silhouette deformation, flashes or particles.

Choose a poster near frame 45 with the folds aligned. Check the cut from the [Listening reference](stills/listening.png). The magenta capture pulse should stop as soon as recording ends.

## 3. Waiting for a decision · optional · 6 seconds · 144 frames

**Cue** — Reserve this for a confirmed pause in the active turn that requires the user's decision. The approval bell currently covers multiple agents. A pending count alone cannot identify this state. Always show the action and choices in the approval UI. The animation conveys neither consent nor success.

> Animate the supplied Orbi image as a seamless six-second silent loop, square, 24 fps. Match the fixed, centred, circular glass sphere exactly. Retain the original inky blue depth, violet wings, cyan rim and studio reflections. Convey patient stillness. In the first 1.5 seconds two broad lilac highlights on the inner wings rise by a few pixels together and settle, facing one another across a narrow dark gap at the centre. Keep that gap open. From 1.5 to 4.5 seconds suspend the highlights, with one faint change in glass depth and a thin warm pearl reflection confined to their tips. From 4.5 to 6 seconds ease the light back to its original angle and intensity. Return precisely to the original pose and motion. No countdown, spinning, repeated alert pulse, red or green signalling, checkmark, lock, exclamation mark, glyphs, text, extra objects, camera movement or change to the sphere's diameter.

Choose a poster near frame 72. A held poster may be sufficient for a long wait.

## Circular PNG handoff

1. Export a square master at 1024 × 1024 or higher and 24 fps, with the same centre and diameter in every frame. Use a fixed antialiased circular alpha mask, transparent outside, opaque inside. Preserve the narrow glass rim. Use sRGB RGBA PNGs with straight alpha and no black or white matte.
2. Use one directory per take, for example `speaking/v01/speaking_0000.png` through `speaking_0095.png`. End Transcribing at `0071` and Waiting at `0143`. Exclude the duplicate closing frame. Place a selected `poster.png` and a note with fps, crop and poster index alongside each sequence.
3. Check three consecutive loops on dark navy and near-white at 224 px and 40 px. Reject edge crawl, visible jumps at the seam, flicker, changing diameter or a washed-out centre. Compare adjacent frames around the loop boundary.
4. Keep masters outside the application bundle. Integration will require silent square H.264 MP4s at 384 × 384 and matching WebP posters for Compact, plus state registration and fallback tests. The player applies its own circular mask. Until then the [nine existing clips](README.md) and text labels continue to work.
