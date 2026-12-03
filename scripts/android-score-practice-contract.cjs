const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const base = '88612ca8351c469def626525fb32c3a41969fa0b'
const native = 'android/app/src/main/java/com/pianofundamentals/trainer/'
const web = 'prototype/android-tablet-v1/src/'
const activity = native + 'MainActivity.java'
const edits = {
  [activity]: '9f6bb9b4816fd93b135bcfa3ccf0ed35d8c30a0ed7fff5694af928749e9796de',
  [web+'main.tsx']: '5346c71d3d8c416c64f48311fdee3e48e6b0bc6bb2d3f766eb8fd14266d2a62c',
  [web+'styles.css']: '3442c8b1dccb26f19a2ffbe9cea44fc1fccea1c88e4d1ea07c63b950f58d2eea',
  [native+'AndroidBluetoothMidiPlugin.kt']: '0f6476ed1993fa04fac06d7d1a83f461c664bd2d74626e3d6ffdee547725ddf7',
  [web+'androidBluetoothMidiCore.ts']: '09f023240d3939600e220ef5cf423b3963da1bc678718eae11ee447d9e6008e4',
  [web+'localization/localizationService.ts']: '2aa424ff3cee797df9ee7c6031b1584b7bedfa4a99f6796027fc2da9f4fd2264',
  [web+'localization/resources.ts']: '02983099be85f173b4d03b4c71c761ac10bd5a817be4fefdd1f515a90a29f9f5',
  'vite.android-prototype.config.ts': 'bb42b6811346f4b2930bbdfd3db3226972b40c1acda3a4d348eabc353906a42e',
  'package.json': '6ac10b33d657e31d739a2e88c0193cb3d5c9063bbd77a4fab37d60a3d2efd7db',
  'package-lock.json': '1c4ebaa78507669c5f717912c7129f33076a565335db19980d26e9b7a6c18323'
}
const nativeAdditions = {
  [native+'ScoreLibraryPlugin.kt']: '73f514496da07fa96974667972f390a6b8604e188ff0e839e65ec86cad3fc35c',
  [native+'ScoreSoundbankPlugin.kt']: '14fbbaaca988ac54657898da6f3a9944dbc14e0623878085ccc96b6b1e97db81'
}
const webAdditions = ['ScorePractice.tsx', 'PianoSounds.tsx', 'chrome.tsx', 'coach.ts', 'follow.ts', 'library.ts', 'midi.ts',
  'model.ts', 'musicxml.ts', 'resources.ts', 'score.css', 'soundbank.ts', 'transport.ts', 'visuals.tsx'
].map(file => web+'score/'+file)
const exclusions = [...Object.keys(edits), ...Object.keys(nativeAdditions), ...webAdditions].map(file => ':(exclude)' + file)
const clean = source => source.replaceAll('\r\n', '\n')
const digest = source => createHash('sha256').update(clean(source)).digest('hex')
const current = file => clean(fs.readFileSync(path.join(root, file), 'utf8'))
const baseline = new Map()
function released(file) {
  if (!baseline.has(file)) {
    baseline.set(file, clean(execFileSync('git', ['show', base + ':' + file], {
      cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024
    })))
  }
  return baseline.get(file)
}
function normalize(file, source) {
  // Only the exact reviewed integration bytes project back to the released source.
  // Keep any historical source or unauthorized edit visible to its original comparator.
  return Object.hasOwn(edits, file) && digest(source) === edits[file] ? released(file) : source
}
function assertDelta() {
  for (const [file, expected] of Object.entries({ ...edits, ...nativeAdditions })) {
    assert.equal(digest(current(file)), expected, file + ': reviewed Score Practice delta')
  }
  for (const file of Object.keys(edits)) {
    assert.equal(normalize(file, current(file)), released(file))
    assert.notEqual(normalize(file, current(file) + '\n// unauthorized mutation\n'), released(file))
  }
  const pkg = JSON.parse(released('package.json'))
  Object.assign(pkg.dependencies, { opensheetmusicdisplay: '1.9.7', saxes: '6.0.0' })
  assert.deepEqual(JSON.parse(current('package.json')), pkg, 'only score parser and renderer dependencies added')
  for (const file of webAdditions) assert.ok(fs.statSync(path.join(root, file)).isFile())
}

module.exports = { activity, nativeAdditions, webAdditions, exclusions, normalize, assertDelta }
