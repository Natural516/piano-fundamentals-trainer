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
  [activity]: '189f2b9965a93a5ce73577edfac67247da2e13a1ee666c98dc1b75ad8b40b16e',
  // Tablet UI integration. Only these exact presentation files can project to the
  // published 1.7.2 source. The live component harness exercises the working tree.
  // Settings no longer mounts the package importer or its empty-state prompt.
  [web+'main.tsx']: 'da9f88ed6d91eb9a17e7f8aff870b98ee8e2cb387874d8ad7dc246ed2fb1f776',
  [web+'styles.css']: '11656dedaa712d1d64b20be9b1e0a63a68e21dec54a746b2430a823a98072433',
  [web+'PracticeEarlyExitDialog.tsx']: '44d93c1121b4c15ea2c402d019eae2ee54f45ae2477fb419498de9cf0718f6fe',
  [web+'localization/practiceExitResources.ts']: 'cf6faa0874efad3354cfc1107c0814fe047516bcece43544743f6630623e6b82',
  [web+'localization/shellResources.ts']: '5cb7d7eeacd7564d3a662f9b3e588567e245f0cc42f5d29415f55d614cd67fd6',
  [web+'localization/sightReadingResources.ts']: '53610aade95109fd9d10f480fe4f0d117c4bd53afc001fb390876fa9c48ddc9e',
  [web+'localization/intervalPreparationResources.ts']: '38db18b9b0a0fcb4059ea16201c5f781f0435e4f5a0567be311af341d5c1a912',
  [native+'AndroidBluetoothMidiPlugin.kt']: '0f6476ed1993fa04fac06d7d1a83f461c664bd2d74626e3d6ffdee547725ddf7',
  [web+'androidBluetoothMidiCore.ts']: '09f023240d3939600e220ef5cf423b3963da1bc678718eae11ee447d9e6008e4',
  [web+'localization/localizationService.ts']: '2aa424ff3cee797df9ee7c6031b1584b7bedfa4a99f6796027fc2da9f4fd2264',
  [web+'localization/resources.ts']: '02983099be85f173b4d03b4c71c761ac10bd5a817be4fefdd1f515a90a29f9f5',
  'vite.android-prototype.config.ts': '51ac6e3ce30b366fe841a21a83b6b0d91c1b9929ea819d7f3c2ff6354aa70b98',
  'package.json': '6ac10b33d657e31d739a2e88c0193cb3d5c9063bbd77a4fab37d60a3d2efd7db',
  'package-lock.json': '1c4ebaa78507669c5f717912c7129f33076a565335db19980d26e9b7a6c18323'
}
const nativeAdditions = {
  [native+'ScoreLibraryPlugin.kt']: '56eb3e57325e3f08745fd8a5b76ba7a9b20718f4ec5e08d65f891ed4b8628e8e',
  [native+'ScorePdfPages.kt']: 'b58fa993dd3d6a4bcb0574f7bb429fbca1f1e7ac8bd1f75c94f9acb493a98163',
  'android/app/src/test/java/com/pianofundamentals/trainer/ScorePdfPagesTest.kt': '99c6538ecc698427323cb57250fffa2bea88284ccf9361f950898701992965fc',
  [native+'ScoreAudioFocusPlugin.kt']: '8816b1fabd4d4d199825fafedae1b2beacabf7579390e7acd9812073c8c2c6f9'
}
const webAdditions = ['ScorePractice.tsx', 'pianoLevels.ts', 'audioPreferences.ts', 'chrome.tsx', 'coach.ts', 'follow.ts', 'library.ts', 'midi.ts',
  'model.ts', 'musicxml.ts', 'resources.ts', 'score.css', 'ScoreShelf.tsx', 'PdfReader.tsx', 'paper.ts', 'paper.css', 'shelf.css', 'soundbank.ts', 'transport.ts', 'visuals.tsx'
].map(file => web+'score/'+file)
const pianoFiles = Array.from({length:30}, (_,i) => [5,10,14].map(layer => 'piano/'+(21+i*3)+'-'+layer+'.ogg')).flat()
const credit = 'third-party-licenses/Salamander-Grand-Piano-V3.txt'
const assets = [...pianoFiles,credit].map(name => 'prototype/android-tablet-v1/public/'+name)
function assertPianoAssets(assetRoot) {
  const files = fs.readdirSync(path.join(assetRoot,'piano')).map(f => 'piano/'+f)
  assert.deepEqual(files.sort(), [...pianoFiles].sort())
  const audio = createHash('sha256')
  for(const f of pianoFiles){
    const bytes = fs.readFileSync(path.join(assetRoot,f))
    assert.equal(bytes.toString('ascii',0,4),'OggS')
    assert.ok(bytes.subarray(0,100).includes('OpusHead'))
    audio.update(bytes)
  }
  assert.equal(audio.digest('hex'),'a7cc80444add543dfd19a621c993fca98d1135bd7bba512fece3ea0574a9d3b7')
  assert.equal(digest(fs.readFileSync(path.join(assetRoot,credit),'utf8')),'3265174003e29da667ce5b166023b6932c73a969e0122aee9e898885a0830cfd')
}
const exclusions = [...Object.keys(edits), ...Object.keys(nativeAdditions), ...webAdditions, ...assets].map(file => ':(exclude)' + file)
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
  assertPianoAssets(path.join(root,'prototype/android-tablet-v1/public'))
  assert.equal(digest(current(web+'score/pianoLevels.ts')), '253f4b8bc7f56046a4c0ee2b5549c63c3849d6ec39d4b9f12d4ce67b3ed44898')
  for (const file of webAdditions) assert.ok(fs.statSync(path.join(root, file)).isFile())
}

module.exports = { assertPianoAssets, assets, activity, nativeAdditions, webAdditions, exclusions, normalize, assertDelta }
