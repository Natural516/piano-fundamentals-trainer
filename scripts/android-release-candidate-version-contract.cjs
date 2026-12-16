const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const root = path.resolve(__dirname, '..')
// Specific approved metadata delta, not a new baseline for product/native files.
const PREPARATION_BASE = '40996117a570986da169ed37ec2abb7f0173c883'
const CURRENT_PREPARATION_BASE = '6681a2d900d8d4cc31eae165f1836a06c35a25b7'
const VERSION_PATH = 'android/version.properties'
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).replaceAll('\r\n', '\n').trimEnd()
const beforeVersion = git('show', `${PREPARATION_BASE}:${VERSION_PATH}`) + '\n'
assert.equal((beforeVersion.match(/^versionCode=14$/gm) || []).length, 1)
assert.equal((beforeVersion.match(/^versionName=1\.6\.0$/gm) || []).length, 1)
const previousVersion = git('show', '88612ca8351c469def626525fb32c3a41969fa0b:android/version.properties') + '\n'
assert.equal(previousVersion, beforeVersion.replace('versionCode=14\n', 'versionCode=17\n').replace('versionName=1.6.0\n', 'versionName=1.7.2\n'))
const candidateVersion = beforeVersion.replace('versionCode=14\n', 'versionCode=18\n').replace('versionName=1.6.0\n', 'versionName=1.8.0\n')
function normalizeCandidateVersion(source) {
  assert.equal(source.replaceAll('\r\n', '\n'), candidateVersion, 'ONLY the exact approved 1.8.0/18 metadata is authorized; historical normalization remains 1.6.0/14')
  return beforeVersion
}
function assertCandidateVersion() { normalizeCandidateVersion(read(VERSION_PATH)) }
function assertCommittedVersionOrPreparation(committed, current, head, branch) {
  normalizeCandidateVersion(current)
  committed = committed.replaceAll('\r\n', '\n')
  if (committed === candidateVersion) return assert.equal(current.replaceAll('\r\n', '\n'), committed)
  // The explicitly authorized, uncommitted preparation phase is not a released/committed candidate.
  assert.equal(head.trim(), CURRENT_PREPARATION_BASE)
  assert.equal(branch.trim(), 'codex/score-practice-v1')
  assert.equal(committed, previousVersion)
}
const signingEdits = [
  ["// Frozen V1.6.0 production release contract, not values inferred from an APK.", "// Exact V1.8.0 candidate metadata contract; published V1.7.2 artifacts remain frozen."],
  ["const EXPECTED_VERSION_NAME = '1.6.0'", "const EXPECTED_VERSION_NAME = '1.8.0'"],
  ['const EXPECTED_VERSION_CODE = 14', 'const EXPECTED_VERSION_CODE = 18'],
  ["const { assertExactReleaseSigner } = require('./android-apk-verification-core.cjs')", "const { assertExactReleaseSigner } = require('./android-apk-verification-core.cjs')\nconst { assertCommittedVersionOrPreparation } = require('./android-release-candidate-version-contract.cjs')"],
  ["  assert.equal(version.replaceAll('\\r\\n', '\\n'), committed.replaceAll('\\r\\n', '\\n'))", "  assertCommittedVersionOrPreparation(committed, version,\n    execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repositoryRoot, encoding: 'utf8' }),\n    execFileSync('git', ['branch', '--show-current'], { cwd: repositoryRoot, encoding: 'utf8' }))"]
]
// The published 1.8.0 landing page was refreshed after the release tag.
const screenshotEdits = [
  ["'18', '1.8.0'), 12)","'18', '1.8.0'), 14)",2],
  ["  'docs/screenshots/android-v1.7.1-home.png',","  'docs/screenshots/android-v1.8.0-home.png',\n  'docs/screenshots/android-v1.8.0-library.png',"],
  ["/android-(v1\\.7\\.[12])-/","/android-(v1\\.(?:7\\.[12]|8\\.0))-/"],
  ["includes(file)).length, 6)","includes(file)).length, 7)",2],
  ["assert.ok(readme.includes('**Android 1.7.2 production app**'))","assert.ok(readme.includes('**Android 1.7.2 production app**'))\nassert.ok(readme.includes('**Android 1.8.0 正式应用**'))\nassert.ok(readme.includes('**Android 1.8.0 production app**'))"],
  ["6 Production Chinese + 6 Production English = 12, honest 1.7.1 Home and practice pages / 1.7.2 report and analysis attribution","7 Production Chinese + 7 Production English = 14, 1.8.0 Home and library / 1.7.1 exercises / 1.7.2 report and analysis attribution"]
]
const preparationEdits = [
  ["assert.deepEqual(properties, { versionCode: '17', versionName: '1.7.2' })","assert.deepEqual(properties, { versionCode: '18', versionName: '1.8.0' })"],
  ["Android release version source and public stable facts: 1.7.2 / code17","Android release version source and public stable facts: 1.8.0 / code18"],
  ["honest 1.7.1 unchanged pages","honest 1.7.1 Home and practice pages"],
  ["'17', '1.7.2'","'18', '1.8.0'",5],
  ["\\nAndroid 1.7.2\\n","\\nAndroid 1.8.0\\n"],
  ["Android `1.7.2`","Android `1.8.0`"],
  ["Android 1.7.1\\n',","Android 1.7.1\\n',\n  '\\nAndroid 1.7.2\\n',"],
  ["Android 1.7.20\\n","Android 1.8.00\\n"],
  ["['16', '170', '']","['16', '17', '180', '']"],
  ["## 1.7.2 — 2026-10-12 — versionCode 17', `## 1.7.2 — 2026-10-12 — versionCode ${invalidCode}","## 1.8.0 — 2026-12-16 — versionCode 18', `## 1.8.0 — 2026-12-16 — versionCode ${invalidCode}"],
  ["\\n**Android 1.7.2**\\n","\\n**Android 1.8.0**\\n"]
]
function normalizeExactEdits(source, edits) {
  source = source.replaceAll('\r\n', '\n')
  for (const [before, after, count = 1] of edits) {
    assert.equal(source.split(after).length - 1, count, 'exact approved metadata edit count: ' + after)
    source = source.replaceAll(after, () => before)
  }
  return source
}
function normalizeSigningContract(source) { return normalizeExactEdits(source, signingEdits) }
function assertPreparationContractDelta(source = read('scripts/android-release-preparation-check.cjs')) {
  // 5b5b0af's historical 1.7.1 contract remains SHA-pinned in Git:
  const publishedContract = git('show', '5b5b0afa4b17c1e2847b01f3ca13c879d55f5540:scripts/android-release-preparation-check.cjs') + '\n'
  assert.equal(createHash('sha256').update(publishedContract).digest('hex'), 'f41b63c2816ddc10aeb9562aa7f0258907fd9fc0e0b811c9b1359d793a09d0b5')
  // Reverse only the approved version and release-fact fixtures to the pinned 1.7.2 contract.
  const releaseContractSha256 = '137ae8d7e5d6cee5fac32f406f6dcf5cbf951ac045d3c3a81efc8e959f1de611'
  assert.equal(createHash('sha256').update(normalizeExactEdits(normalizeExactEdits(source, screenshotEdits), preparationEdits)).digest('hex'), releaseContractSha256,
    'release preparation retains the reviewed 1.7.2 public contract; theme/security/screenshot assertions stay frozen')
}
module.exports = { PREPARATION_BASE, CURRENT_PREPARATION_BASE, VERSION_PATH, beforeVersion, previousVersion, candidateVersion, normalizeCandidateVersion, assertCandidateVersion, assertCommittedVersionOrPreparation, normalizeSigningContract, assertPreparationContractDelta }
