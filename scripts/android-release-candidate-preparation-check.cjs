const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')
const version = require('./android-release-candidate-version-contract.cjs')
const { loadLocalPublicSource, assertPublicReleaseFacts, assertNoLegacyRepositoryReferences, publicPathAudit } = require('./android-release-preflight.cjs')
const root = path.resolve(__dirname, '..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n')
const before = (file, ref = version.PREPARATION_BASE) => execFileSync('git', ['show', `${ref}:${file}`], { cwd: root, encoding: 'utf8' }).replaceAll('\r\n', '\n')
const arg = process.argv.slice(2)
assert.equal(arg.length, 1, 'explicit repo-external --public-root=<path> required')
assert.match(arg[0], /^--public-root=.+/)
const publicRoot = path.resolve(arg[0].slice('--public-root='.length))
const relative = path.relative(root, publicRoot)
assert.ok(relative.startsWith('..' + path.sep) || path.isAbsolute(relative), 'candidate projection must stay outside repository')
const tests = [], test = (name, run) => tests.push({ name, run })
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
test('CAND1 exact version delta rejects wrong names/codes, duplicate keys and unrelated bytes', () => {
  version.assertCandidateVersion()
  assert.equal(version.normalizeCandidateVersion(version.candidateVersion), version.beforeVersion)
  for (const source of [version.beforeVersion, version.previousVersion, version.candidateVersion.replace('versionCode=18','versionCode=17'), version.candidateVersion.replace('versionName=1.8.0','versionName=1.8.00'), version.candidateVersion + 'versionCode=18\n', version.candidateVersion + '# unrelated change\n']) assert.throws(() => version.normalizeCandidateVersion(source))
})
test('CAND2 committed verification retains exact equality and bounds the uncommitted preparation exception', () => {
  version.assertCommittedVersionOrPreparation(version.candidateVersion, version.candidateVersion, 'future-checkpoint', 'candidate-branch')
  version.assertCommittedVersionOrPreparation(version.previousVersion, version.candidateVersion, version.CURRENT_PREPARATION_BASE, 'codex/score-practice-v1')
  for (const [committed, current, head, branch] of [
    [version.previousVersion, version.candidateVersion, 'wrong-head', 'codex/score-practice-v1'],
    [version.previousVersion, version.candidateVersion, version.CURRENT_PREPARATION_BASE, 'main'],
    [version.previousVersion + '# extra\n', version.candidateVersion, version.CURRENT_PREPARATION_BASE, 'codex/score-practice-v1'],
    [version.candidateVersion, version.candidateVersion + 'extra=true\n', 'future-checkpoint', 'candidate-branch']
  ]) assert.throws(() => version.assertCommittedVersionOrPreparation(committed, current, head, branch))
})
test('CAND3 signing callbacks and preparation coverage permit only reviewed metadata edits', () => {
  const signing = 'scripts/android-signing-foundation-check.cjs'
  assert.equal(version.normalizeSigningContract(read(signing)), before(signing))
  assert.notEqual(version.normalizeSigningContract(read(signing).replace('permanent Android identity remains frozen', 'weakened')), before(signing))
  version.assertPreparationContractDelta()
  assert.throws(() => version.assertPreparationContractDelta(read('scripts/android-release-preparation-check.cjs').replace("assert.equal(manifest.minAppVersion, '1.6.0')", "assert.equal(manifest.minAppVersion, '1.7.0')")))
})
test('CAND4 exact approved released docs; package/theme and archived stable section stay frozen', () => {
  // Fixed hashes of the reviewed release-document delta, never inferred from current HEAD.
  // Historical README and changelog remain bound to their published commits.
  const stable172 = '88612ca8351c469def626525fb32c3a41969fa0b'
  assert.equal(digest(Buffer.from(before('README.md','a6a2cfc996ee9a03744c7fcd38cf553ebd07ff08'))), '17e9c965714413cb25e3aae9d30e8d658e2aab7fcac7aec3f49c4aa64dbdd06c')
  assert.equal(digest(Buffer.from(before('CHANGELOG.md','a6a2cfc996ee9a03744c7fcd38cf553ebd07ff08'))), '79bebb858186c120af6b1445d6ee646808ff24dfaf33279ed65448963d706ba2')
  assert.equal(digest(Buffer.from(before('README.md',stable172))), '52bbcea5b1c3a51e2ace8f70072af95d63037cbed365657b77494dd2a6a1adbd')
  assert.equal(digest(Buffer.from(before('CHANGELOG.md',stable172))), '5b5291732bc5f176fe2832800757b4e30ad7e2994a43b0f6fec51cc635cadbfc')
  for (const file of ['package.json','package-lock.json','theme-packages/bocchi/manifest.json']) assert.equal(read(file), before(file, version.CURRENT_PREPARATION_BASE), file)
  assert.ok(before('README.md',stable172).includes('\nAndroid 1.7.2\n'))
  const stable180 = '292656db9a2e07ec264dd867630ad59a57e1d3a5'
  assert.equal(digest(Buffer.from(before('README.md', stable180))), '4b15a211fa8703787c123ef4ca8d4327c591d942cb73f3b9e5c2858199f818db')
  assert.equal(digest(Buffer.from(read('README.md'))), 'dad8169801b8eb9b6d0e8934aec1c78a61e7888770b5cdd17e2684b6ef073b3c')
  const captures = {
    'home': '4771b59334083cd7d8aa9d078f08f1a5939db91e477bd682993f956c1705429a',
    'library': 'cc105693906b522c99c1f3f38f9fa4a90022a78bf1090528c85e4591797f86ef',
    'en-home': '510cf05cf26e1428848fa9adbe97518dfe64a3bea96c660d03f880ebc8a6472a',
    'en-library': 'ab2908c201034408e16e304aeab29768dc82c0e569ec6201e3226e2b08ca52ab'
  }
  for (const [page, hash] of Object.entries(captures)) {
    const file = 'docs/screenshots/android-v1.8.0-' + page + '.png'
    assert.equal(digest(fs.readFileSync(path.join(root, file))), hash, file)
    assert.ok(read('README.md').includes('](' + file + ')'))
    assert.ok(read('docs/screenshots/README.md').includes(hash))
  }
  assert.equal(digest(Buffer.from(read('CHANGELOG.md'))), 'c2d27616f8f158d128460f95ece92232e5a8e35f09329ba92ff2a17fc33ff31a')
  assert.ok(read('README.md').includes('\nAndroid 1.8.0\n'))
  assert.match(read('CHANGELOG.md'), /^## 1\.8\.0 — 2026-12-16 — versionCode 18$/m)
  assert.doesNotMatch(read('README.md') + read('CHANGELOG.md'), /CANDIDATE \/ UNRELEASED|本地候选|Import soundbank/)
  assert.match(read('CHANGELOG.md'), /^## 1\.7\.2 — 2026-10-12 — versionCode 17$/m)
  assert.match(read('CHANGELOG.md'), /^## 1\.7\.1 — 2026-10-07 — versionCode 16$/m)
  assert.match(read('CHANGELOG.md'), /^## 1\.7\.0 — 2026-10-05 — versionCode 15$/m)
  assert.equal(read('CHANGELOG.md').slice(read('CHANGELOG.md').indexOf('## 1.7.2 —')), before('CHANGELOG.md',stable172).slice(before('CHANGELOG.md',stable172).indexOf('## 1.7.2 —')))
  assert.equal(read('CHANGELOG.md').slice(read('CHANGELOG.md').indexOf('## 1.6.0 —')), before('CHANGELOG.md','37fb125f0192e351a86b350d85569704ec050c40').slice(before('CHANGELOG.md','37fb125f0192e351a86b350d85569704ec050c40').indexOf('## 1.6.0 —')))
  const theme = JSON.parse(read('theme-packages/bocchi/manifest.json'))
  assert.deepEqual([theme.version, theme.minAppVersion, theme.maxAppVersionExclusive], ['1.1.0','1.6.0','2.0.0'])
})
test('CAND5 normal preflight loader reads untracked candidate files with exact new facts', () => {
  assert.equal(fs.existsSync(path.join(publicRoot, '.git')), false)
  const candidate = loadLocalPublicSource(publicRoot)
  assert.equal(assertPublicReleaseFacts(candidate, '18','1.8.0'), 12)
  publicPathAudit(candidate.paths); assertNoLegacyRepositoryReferences(candidate.documents, 'candidate projection')
  assert.match(candidate.documents.get('README.md'), /CANDIDATE \/ UNRELEASED DOCUMENT PROJECTION/)
  assert.match(candidate.documents.get('CHANGELOG.md'), /^## 1\.8\.0 — Candidate \/ Unreleased — versionCode 18$/m)
  const existing = candidate.documents.get('CHANGELOG.md').slice(candidate.documents.get('CHANGELOG.md').indexOf('## 1.7.2 —'))
  assert.equal(existing.replaceAll('\r\n', '\n'), read('CHANGELOG.md').slice(read('CHANGELOG.md').indexOf('## 1.7.2 —')))
})
test('CAND6 wrong future facts/prefixes and missing screenshots still fail', () => {
  const candidate = loadLocalPublicSource(publicRoot), original = candidate.documents.get('README.md').replaceAll('\r\n', '\n')
  const withReadme = text => ({ ...candidate, documents: new Map(candidate.documents).set('README.md', text) })
  assert.ok(original.includes('\nAndroid 1.8.0\n'), 'negative fixtures must mutate the actual candidate fact')
  for (const wrong of ['Android 1.8.00','Android 1.7.2','Android','']) assert.throws(() => assertPublicReleaseFacts(withReadme(original.replace('\nAndroid 1.8.0\n', '\n'+wrong+'\n')), '18','1.8.0'))
  for (const wrong of ['17','180','']) assert.throws(() => assertPublicReleaseFacts({ ...candidate, documents: new Map(candidate.documents).set('CHANGELOG.md', candidate.documents.get('CHANGELOG.md').replace('versionCode 18', 'versionCode '+wrong)) },'18','1.8.0'))
  assert.throws(() => assertPublicReleaseFacts({ ...candidate, paths: candidate.paths.filter(p => p !== 'docs/screenshots/android-v1.7.2-en-sight-analysis.png') }, '18','1.8.0'))
})
test('CAND7 all twelve original candidate screenshots preserve source bytes/names', () => {
  const candidate = loadLocalPublicSource(publicRoot)
  const screenshots = [...new Set(candidate.documents.get('README.md').match(/docs\/screenshots\/[^)\s"'<>]+\.png/g) || [])]
  assert.equal(screenshots.length, 12)
  for (const file of screenshots) assert.equal(digest(fs.readFileSync(path.join(publicRoot,file))), digest(fs.readFileSync(path.join(root,file))), file)
})
test('CAND8 non-Git candidate audits do not ignore private paths or follow directory links', () => {
  const fixture = path.join(publicRoot, '..', 'candidate-loader-negative-fixtures')
  fs.mkdirSync(path.join(fixture, 'private'), { recursive: true })
  fs.writeFileSync(path.join(fixture, 'private', 'keystore.properties'), 'fixture only, no credentials\n')
  assert.throws(() => publicPathAudit(loadLocalPublicSource(fixture).paths))
  const linked = path.join(publicRoot, '..', 'candidate-loader-link-fixture')
  fs.mkdirSync(linked, { recursive: true })
  const junction = path.join(linked, 'outside')
  if (!fs.existsSync(junction)) fs.symlinkSync(fixture, junction, 'junction')
  assert.throws(() => loadLocalPublicSource(linked), /must not contain links/)
})
let passed = 0
for (const { name, run } of tests) try { run(); passed++; console.log('PASS ' + name) } catch (e) { process.exitCode = 1; console.error('FAIL ' + name + '\n' + e.stack) }
console.log(`${passed}/${tests.length} Android candidate version/docs contracts PASS (no APK build or full preflight executed)`)
