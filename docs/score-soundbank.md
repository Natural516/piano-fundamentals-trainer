# Built-in piano

The Android app includes the piano in the APK. After importing a MIDI, MusicXML or MXL score, tap Play to hear it offline. No audio download, file picker, catalog, installation or external resource is required. PDF scores are for reading. The optional MIDI input sound switch affects monitoring during practice only.

## Recordings and playback

[Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The APK includes the credit and change notice in `third-party-licenses/Salamander-Grand-Piano-V3.txt`.

We use 30 stereo recording positions from A0 through C8 in minor thirds, selecting the original attack samples at layers 5, 10 and 14. Each of the 88 keys plays within one semitone of a recording. The player selects a layer at velocities 1–60, 61–92 or 93–127. It interpolates gain in decibels based on attack levels measured over the first 450 ms of each source. The samples retain the recorded decay. The player schedules independent voices and handles release and sustain. Separate hammer, resonance and pedal noise recordings are omitted.

Vite copies `prototype/android-tablet-v1/public/piano` into the package. Web Audio decodes samples as needed with a bounded cache. Fetches are same-origin only and reject redirects. Android manages audio focus through `ScoreAudioFocus`. Old experimental installs and their files are neither consulted nor removed.

## Reproducing the assets

Normal builds use the bundled files directly. Only when regenerating the assets, use Python 3.11+ and FFmpeg with libopus.

```sh
python scripts/build-builtin-piano.py /path/to/SalamanderGrandPianoV3_48khz24bit.tar.bz2
node scripts/score-practice-test.cjs
```

The generator checks the original 48 kHz / 24-bit archive against SHA-1 `90dfa11fa1f812a1cd956f38e66bc82820c918aa`. It encodes 90 stereo Ogg Opus files at 64 kbps VBR and writes the relative levels in `src/score/pianoLevels.ts` within the Android web project. Review regenerated audio and the level table before changing the pinned asset digests. Encoded bytes can vary between FFmpeg or libopus builds.
