# Score Practice V1

The Android score module starts from the published 1.7.2 tree at `88612ca8351c469def626525fb32c3a41969fa0b`. The desktop branches contain useful tests and designs for per-part cursors, ties, separate attacks, sample mapping and voice release. Their Electron file bridge, private pieces, reporting, coaching, and practice data stores are outside this module.

## Import and playback model

Android's document chooser hands off short-lived read access. The app copies the original to a bounded staging directory and computes its SHA-256. The score is parsed before the staging directory is promoted to the local library. MXL handling reads the MusicXML root declared by the container, bounds decompression and rejects unsafe paths, duplicates and invalid container markup. Original bytes remain available for export. Work data is contained in the package-specific private directory `score-library-v1`. Metadata updates use an atomic file. The library is separate from soundbanks, built-in exercises and History.

MIDI type 0/1 supports PPQ, running status, velocity-zero releases, multi-track ordering, tempo and meter maps, channel-specific CC64 and note termination. Same-channel releases prefer their own track. Overlapping identical attacks are paired in order. Percussion is omitted, other instruments use the piano voice, and unsupported controls are flagged. Type 2 and SMPTE divisions are rejected.

MusicXML uses a strict streaming XML tokenizer with bounded depth, element count and source bytes. The standard MusicXML declaration is removed. Other DTDs, entity declarations and document resource references are rejected. The partwise parser keeps one cursor per part with backup and forward events, actual triplet and dotted durations, explicit note spelling, two staves, voices, keys and meter. Ties extend the performed note and retain links to the written continuations. Graph expansion maps each performed measure occurrence to its written measure. Common repeats with numbered endings, D.C. al Fine and named, bar-boundary D.S. and Coda markers are recognized. Conditional, mid-measure, combined repeat/jump and text-only jumps are rejected with an import diagnosis. Grace/cue notes, transposing and unpitched parts, composite meters and complex measure styles are outside the supported profile. Expressive marks such as wedges and swing produce a compatibility notice.

The engine uses immutable note attacks and releases in musical units, with a piecewise tempo map for conversion to elapsed seconds. MIDI stores source ticks and PPQ. MusicXML stores quarter-note units, with separate written and performed locations. Missing tempo and velocity default to 120 beats per minute and velocity 72 for MusicXML. MIDI uses the Standard MIDI File default 120 BPM.

Phase 1 checks are run with `node scripts/score-practice-test.cjs` and the Android TypeScript and QA Kotlin builds. The hand-authored fixtures compare actual pitch, channel, duration, onset, staff, voice, tempo, pedal and repeat order.

## Presentation and practice

Home and Practice Hub open the score library directly when QA Score Practice is available. Selecting a work or successfully importing a single file opens its player without starting playback. Each entry defaults to Playback at 100%. The saved position, per-score volume, display choice and meaningful practice preferences remain available. Speed is a session control and old stored speed values are ignored.

The Canvas waterfall computes keyboard geometry and time preview from the score, viewport and playing speed. Wait keeps target-driven timing. MusicXML renders as interactive SVG through OpenSheetMusicDisplay. For the displayed piano system, cursor time uses events from both staves and cursor height uses the engraved staff bounds. A played note takes precedence over a simultaneous measure rest when selecting the horizontal anchor. Repeats resolve through the performed clock to the corresponding written bar.

Playback uses the sampler regardless of MIDI connection. Wait and Performance subscribe to the existing routed MIDI stream. Wait activates one target immediately and advances synchronously on its correct attack. The view may ease to that target over 100 ms. Grouping uses identical MusicXML onsets or MIDI attacks within 32 ms. A chord accepts distinct attacks within 145 ms, regardless of release. Repeated notes require new attacks. Performance keeps a fixed clock and speed-scaled, disjoint time windows for repeated notes.

In Wait, accompaniment starts at an accepted target and plays opposite-hand attacks through the next target, for up to one real-time second. Advancing, pausing, seeking or looping cuts older accompaniment. The metronome gives cues at accepted beats, and count-in precedes input. MIDI files without clear hands support manual source assignments. Follow modes have no exercise History writes. Software input sound defaults off. Background or focus loss pauses playback, and MIDI device changes pause active follow modes.

The library, player and the Settings → Piano soundbank panel inherit the app's semantic theme tokens. The transport keeps play, mode, speed, position, metronome and loop available in the player. Hand selection appears in follow modes, the accompaniment control appears for a selected hand, and explicit MIDI track assignments appear for scores with multiple possible sources. Volume, count-in and real-time input compensation use one contextual player panel. Opening MIDI or piano sound settings pauses and preserves the player session. The installed bank is still app-wide. The global built-in MIDI sound preference defaults off.

## QA verification

- Run `node scripts/score-practice-test.cjs` for parsing, exact note facts, scheduling and matcher tests.
- Run `node scripts/score-practice-ui-test.cjs <unpacked-QA-soundbank-directory>` for automated view, resizing and real FLAC decoding validation with a mocked Android bridge.
- Build with `npm run android:apk:qa` and verify with `npm run android:verify:qa`. Install only the verified QA app. Import an authored score and the signed QA soundbank through Android Downloads. Use a real controller for follow validation.
- Native bridge registration requires the debuggable `.qa` package. Vite production mode disables the Score Practice route.
- The [standalone MIDI QA companion](../tools/score-midi-qa/README.md) exercises the Android MIDI input path and measures the tablet's layout.
