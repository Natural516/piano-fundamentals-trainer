# Score MIDI QA

The independent debug companion publishes a byte-stream port through Android `MidiDeviceService`. Trainer QA opens it through `MidiManager` and its existing receiver, Capacitor bridge and MIDI router. The Trainer adapter admits the companion in the exact debuggable QA package. The virtual device uses the wired input path and does not measure physical USB or Bluetooth transport.

## Build and connect

Run `tools/score-midi-qa/build.ps1 -Sdk <android-sdk> -Jdk <jdk> -Output <external-build-directory>`. Install the Android debug-signed `score-midi-qa.apk` as `com.pianofundamentals.scoremiditest`. Open its launcher activity first so Lenovo permits the system MIDI bind. Open Trainer QA and select «Score MIDI QA» on the MIDI page.

The service requires the Android system MIDI bind permission. Automation transfers a plan using ADB `run-as` and the debug companion's private storage. The launcher accepts no performance payload.

## Independent reference inputs

`python tools/score-midi-qa/feeder.py <piece.mid|piece.musicxml|reference.json> --out <performance.take>` builds a timed plan. `--adb <adb>` additionally sends it to the connected companion. Options include speed, lead time, seeded jitter, chord stagger, pauses, correction and misses. JSON references use rows `[milliseconds, status, data1, data2]` of decimal MIDI values. An empty plan releases held notes.

The feeder independently reads SMF 0/1 and written-order MusicXML. Use explicit reference JSON for repeats and structural jumps. The authored `counterpoint-reference.json` follows the score fixture's repeat, first ending, second ending and tempo changes.

## Native verification

```text
node tools/score-midi-qa/verify.cjs <adb> <evidence-directory> <library-title> <wait|performance|playback> <waterfall|sheets> <take-or-dash> <expected-end-seconds> [serial]
```

Use a previously imported QA score. The runner measures the specific debuggable Trainer QA WebView and starts the player through Android input. MIDI enters through the companion.

| Option | Effect |
|---|---|
| `SCORE_QA_TRACE_MIDI=1` | Capture a passive bridge trace |
| `SCORE_QA_VIDEO_SECONDS` | Record the Android display for the specified duration |
| `SCORE_QA_EXPECT_RESULTS` | Assert comma-separated score feedback values |
| `SCORE_QA_SPEED` | Select a playback preset such as `150%` |
| `SCORE_QA_VOLUME` | Set the player's volume to an exact fraction from `0` to `1` for an audio comparison |
| `SCORE_QA_CAPTURE_AUDIO=1` | Record the final Web Audio mix before Android volume and speaker output, measure compressor reduction and record the context latency estimates |
| `SCORE_QA_SAMPLE_MEMORY=1` | Sample the QA app's Android memory counters |
| `SCORE_QA_LEFT_ACCOMPANIMENT=1` | Select left-hand practice with right-hand accompaniment |
| `SCORE_QA_TRANSPORT=1` | Verify the playback controls using a fixture longer than six seconds |

Layout evidence covers the stage, control deck, content, keyboard baseline and frame time. Keep private scores and captures outside Git.
