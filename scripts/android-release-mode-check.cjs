const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const repositoryRoot = path.resolve(__dirname, '..')
const args = process.argv.slice(2)
assert.ok(args.length === 0 || (args.length === 1 && /^--apk=.+$/.test(args[0])), 'usage: android-release-mode-check.cjs [--apk=<explicit-apk-path>]')
const explicitApk = args.length === 1
const apkPath = explicitApk ? path.resolve(repositoryRoot, args[0].slice('--apk='.length)) : path.join(repositoryRoot, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk')
if (explicitApk) assert.ok(fs.existsSync(apkPath) && fs.statSync(apkPath).isFile(), 'explicit APK must exist; do not fall back to a web rebuild')
const releaseWebAssets = path.join(repositoryRoot, 'dist', 'android-tablet-prototype')
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'piano-release-audit-'))

const readTree = (directory) => {
  const contents = []
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = path.join(directory, entry.name)
    if (entry.isDirectory()) contents.push(readTree(absolutePath))
    else if (/\.(?:html|js|css)$/i.test(entry.name)) contents.push(fs.readFileSync(absolutePath, 'utf8'))
  }
  return contents.join('\n')
}

try {
  let publicAssets = releaseWebAssets
  if (fs.existsSync(apkPath) && fs.statSync(apkPath).isFile()) {
    process.stdout.write(`RELEASE_MODE_APK_INPUT=${apkPath}\n`)
    const jarName = process.platform === 'win32' ? 'jar.exe' : 'jar'
    const jarPath = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', jarName) : jarName
    const extraction = spawnSync(jarPath, ['xf', apkPath], { cwd: tempRoot, encoding: 'utf8', windowsHide: true })
    assert.equal(extraction.status, 0, `Unable to inspect Release APK assets: ${extraction.stderr || extraction.error || 'jar failed'}`)
    publicAssets = path.join(tempRoot, 'assets', 'public')
  } else {
    const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
    const releaseBuild = spawnSync(npmCommand, ['run', 'build:android:release'], {
      cwd: repositoryRoot,
      encoding: 'utf8',
      windowsHide: true,
      shell: process.platform === 'win32'
    })
    assert.equal(releaseBuild.status, 0, `Unable to build release web assets: ${releaseBuild.stderr || releaseBuild.stdout || releaseBuild.error || 'build failed'}`)
  }
  assert.equal(fs.existsSync(publicAssets) && fs.statSync(publicAssets).isDirectory(), true, 'Release web assets are missing; run npm.cmd run build:android:release first')
  const bundle = readTree(publicAssets)
  const productionManifestUrl = 'https://github.com/Natural516/piano-fundamentals-trainer/releases/latest/download/latest.json'

  require('./android-score-practice-contract.cjs').assertPianoAssets(publicAssets)
  for (const token of ['ScoreLibrary', 'ScoreAudioFocus', 'score-practice', './piano/', '我的乐谱', 'paper-reader', 'book-room', 'setLibraryBrowsing']) {
    assert.ok(bundle.includes(token), 'Missing Score Practice in release assets: ' + token)
  }
  const forbiddenDevelopmentTokens = [
    'pft-score-qa-bank-catalog', 'ScoreSoundbank', 'score-soundbank', '.psoundbank', 'pickBank', '导入音源', 'Import soundbank', 'bankMissing',
    'A3.1 · DEBUG',
    'A3.1 · DEV',
    'Human UI Review',
    '开发模拟 MIDI',
    'DEVICE-001-APP viewport',
    'DEVICE-001 viewport',
    '发送 NOTE_ON',
    '重新开始开发会话'
  ]
  for (const token of forbiddenDevelopmentTokens) {
    assert.equal(bundle.includes(token), false, `Release APK exposes development-only UI: ${token}`)
  }

  for (const token of ['今天 09:42 · 已完成', '共 18 条记录', '你已经完成 6 次练习']) {
    assert.equal(bundle.includes(token), false, `Release APK retains a former History Mock claim: ${token}`)
  }
  assert.equal(bundle.includes('暂无练习记录'), true, 'Release APK is missing the durable History empty state')
  assert.equal(bundle.includes('提前结束'), true, 'Release APK is missing the STOPPED History presentation')

  assert.equal(bundle.includes('AndroidBluetoothMidi'), true, 'Release APK is missing the real native MIDI bridge')
  assert.equal(bundle.includes('Bluetooth MIDI'), true, 'Release APK is missing Bluetooth MIDI presentation')
  assert.equal(bundle.includes('USB MIDI'), true, 'Release APK is missing USB MIDI presentation')
  for (const token of ['连接 MIDI 设备', '扫描蓝牙设备', 'Connect MIDI device', 'Scan for Bluetooth devices']) {
    assert.equal(bundle.includes(token), true, `Release APK is missing normal MIDI connection UI: ${token}`)
  }

  for (const token of ['更新服务尚未配置', '安装始终由 Android 系统确认', '检查更新']) {
    assert.equal(bundle.includes(token), true, `Release APK is missing real updater UI: ${token}`)
  }
  assert.equal(bundle.includes(productionManifestUrl), true, 'Release APK is missing the production updater Manifest endpoint')
  assert.equal(bundle.includes('debug-override.invalid'), false, 'Release APK contains a development updater endpoint override')
  for (const token of ['跳过签名', '跳过哈希', '接受任意 APK', 'Development updater']) {
    assert.equal(bundle.includes(token), false, `Release APK exposes an updater bypass/control: ${token}`)
  }

  process.stdout.write('PASS Release build excludes development-only controls and diagnostics\n')
  process.stdout.write('PASS Release build retains real Bluetooth MIDI connection UI and score library with 90 bundled samples and no soundbank manager\n')
  process.stdout.write(`PASS Release build binds production updater Manifest endpoint: ${productionManifestUrl}\n`)
  process.stdout.write('\n3/3 Android release-mode checks PASS\n')
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true })
}
