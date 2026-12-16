# Score Practice V1

The Android score module starts from the published 1.7.2 tree at `88612ca8351c469def626525fb32c3a41969fa0b`. The desktop branches contain useful tests and designs for per-part cursors, ties, separate attacks, sample mapping and voice release. Their Electron file bridge, private pieces, reporting, coaching, and practice data stores are outside this module.

## Import and playback model

Android's document chooser hands off short-lived read access. The app copies the original to a bounded staging directory and computes its SHA-256. The score is parsed before the staging directory is promoted to the local library. MXL handling reads the MusicXML root declared by the container, bounds decompression and rejects unsafe paths, duplicates and invalid container markup. Original bytes remain available for export. Work data is contained in the package-specific private directory `score-library-v1`. Metadata updates use an atomic file. The library is separate from the bundled piano, built-in exercises and History.

MIDI type 0/1 supports PPQ, running status, velocity-zero releases, multi-track ordering, tempo and meter maps, channel-specific CC64 and note termination. Same-channel releases prefer their own track. Overlapping identical attacks are paired in order. Percussion is omitted, other instruments use the piano voice, and unsupported controls are flagged. Type 2 and SMPTE divisions are rejected.

MusicXML uses a strict streaming XML tokenizer with bounded depth, element count and source bytes. The standard MusicXML declaration is removed. Other DTDs, entity declarations and document resource references are rejected. The partwise parser keeps one cursor per part with backup and forward events, actual triplet and dotted durations, explicit note spelling, two staves, voices, keys and meter. Ties extend the performed note and retain links to the written continuations. Graph expansion maps each performed measure occurrence to its written measure. Common repeats with numbered endings, D.C. al Fine and named, bar-boundary D.S. and Coda markers are recognized. Conditional, mid-measure, combined repeat/jump and text-only jumps are rejected with an import diagnosis. Grace/cue notes, transposing and unpitched parts, composite meters and complex measure styles are outside the supported profile. Expressive marks such as wedges and swing produce a compatibility notice.

The engine uses immutable note attacks and releases in musical units, with a piecewise tempo map for conversion to elapsed seconds. MIDI stores source ticks and PPQ. MusicXML stores quarter-note units, with separate written and performed locations. Missing tempo and velocity default to 120 beats per minute and velocity 72 for MusicXML. MIDI uses the Standard MIDI File default 120 BPM.

Phase 1 checks are run with `node scripts/score-practice-test.cjs` and the Android TypeScript and QA Kotlin builds. The hand-authored fixtures compare actual pitch, channel, duration, onset, staff, voice, tempo, pedal and repeat order.

## PDF sheet library and reader

The shelf keeps one entry per original file digest. Titles, even when identical, do not link arrangements. Reimporting identical bytes offers to open the existing entry. List and cover views share search, favorites, recent use and user collections. Removing a collection leaves its works in the library.

PDF is a reading format only. It does not create a timeline, generate MIDI, match a recording or enter practice History. Android checks that the document opens and its first page has valid dimensions. The current limits are 128 MiB and 3,000 pages per PDF. Locked files are unsupported. Only rendered page images and metadata cross into the reader. Android PdfRenderer opens the private copy read-only and the rendered images are disposable.

The shelf and the PDF reader share one request to follow Android's system rotation preference. Opening or closing a PDF keeps that request active, so switching books never forces landscape. The shelf keeps the same categories, search and view choice in both orientations. List rows put format and progress below the title. The cover grid adjusts its column count to the available width.

The app does not change system rotation settings. Portrait defaults to one page and landscape to a two-page spread for multi-page documents. A manual page layout is remembered on the same axis. When the tablet turns, paged reading switches to the new default while retaining the selected page, including a right-hand page. Continuous mode keeps the page and fractional scroll position. Leaving the library or opening the MIDI or MusicXML player restores the app's landscape lock. Returning from playback resumes rotation in the library.

Tap either outer edge or swipe to turn at fit size. Tap the center for single-page or continuous reading, zoom, bookmarks, jump, ink and margin controls. Smart cropping preserves a safety margin and falls back to the original bounds on sparse pages. Facing sheets with matching proportions use the union of both content boxes to keep staff sizes consistent. Disable cropping to inspect the original margins.

Reading progress is per file and includes the page, layout, screen axis, relative position, zoom, margin preference and bookmarks. Existing entries without an axis came from landscape. If displaying the same zoomed area would move outside the page, the viewport stops at the edge and keeps the original horizontal position for the return rotation. Per-page drawing data uses uncropped page coordinates. Export copies the original document only. To keep annotations, retain the local library copy.

## Presentation and practice

Home and Practice Hub open the score library directly. Selecting or importing one playable work opens its player without starting playback. Selecting or importing one PDF opens it directly in the reader. Each player session defaults to Playback at 100%. The saved position, per-score volume, display choice and meaningful practice preferences remain available. Speed is a session control and old stored speed values are ignored.

The waterfall always spans all 88 keys from A0 to C8. The 52 white keys divide the available width evenly. Black keys, falling notes and live MIDI feedback share that geometry across works, hand selections and practice modes. The preview window adapts to the viewport and playing speed. Wait keeps target-driven timing. Measure guides use the performed clock, including tempo changes and repeats.

MusicXML renders as interactive SVG through OpenSheetMusicDisplay. For the displayed piano system, cursor time uses events from both staves and cursor height uses the engraved staff bounds. A played note takes precedence over a simultaneous measure rest when selecting the horizontal anchor. Repeats resolve through the performed clock to the corresponding written bar.

Playback uses the sampler regardless of MIDI connection. Wait and Performance subscribe to the existing routed MIDI stream. Wait activates one target immediately and advances synchronously on its correct attack. The view may ease to that target over 100 ms. Grouping uses identical MusicXML onsets or MIDI attacks within 32 ms. A chord accepts distinct attacks within 145 ms, regardless of release. Repeated notes require new attacks. Performance keeps a fixed clock and speed-scaled, disjoint time windows for repeated notes.

In Wait, accompaniment starts at an accepted target and plays opposite-hand attacks through the next target, for up to one real-time second. Advancing, pausing, seeking or looping cuts older accompaniment. The metronome gives cues at accepted beats, and count-in precedes input. MIDI files without clear hands support manual source assignments. Follow modes have no exercise History writes. Software input sound defaults off. Background or focus loss pauses playback, and MIDI device changes pause active follow modes.

The library, sheet music controls and MIDI settings inherit the app's semantic theme tokens. The roll uses a continuous dark surface including its player dialogs. The header holds practice mode, view selection and feedback outside the music. Playback, speed, position, metronome and loop remain directly available below the score. Hand selection appears in follow modes, the accompaniment control appears for a selected hand, and explicit MIDI track assignments appear for scores with multiple possible sources. Volume, count-in and real-time input compensation use one contextual player panel. Opening MIDI settings pauses and preserves the player session. Playback and accompaniment use the [built-in piano](score-soundbank.md) immediately. The MIDI input sound switch in Settings defaults off to avoid doubling the sound of a connected instrument. It controls live input independently of playback.

## QA verification

- Run `node scripts/score-pdf-library-test.cjs` for shelf identity, presentation and reader state. Run `./gradlew :app:testQaUnitTest` from `android/` for native coverage including paper bounds. On a QA tablet check two spreads with unequal white space, the crop toggle, reimport, annotations, and position after reopening the app. Rotate from the right side of a spread to portrait and back. Check enlarged and continuous views, then leave portrait using each of the toolbar and Android back controls. Confirm the shelf stays in portrait and retains the search or collection. Open a second PDF, then check that the player and the originating Home or Practice Hub return to landscape.

- Run `node scripts/score-practice-test.cjs` for parsing, exact note facts, scheduling and matcher tests.
- Run `node scripts/score-practice-ui-test.cjs` for automated view, resizing and bundled Ogg Opus decoding validation with a mocked Android bridge.
- Build with `npm run android:apk:qa` and verify with `npm run android:verify:qa`. Install only the verified QA app. Import a playable score, tap Play, and verify that all piano samples load from the app origin. Use a real controller for follow validation.
- Vite enables Score Practice for QA and Android release builds. Native score plugins are registered for the debuggable QA identity and the non-debuggable production identity. Both variants include the same 90 piano samples and attribution.
- The [standalone MIDI QA companion](../tools/score-midi-qa/README.md) exercises the Android MIDI input path and measures the tablet's layout.
