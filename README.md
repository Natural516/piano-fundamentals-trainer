# Piano Fundamentals Trainer

**钢琴基本功训练器** · 在 Android 平板上看谱、听曲，连接 MIDI 键盘跟弹或练习基本功。<br>
Read sheet music and listen offline on your Android tablet. Connect a MIDI keyboard to play along or practice notes, chords and intervals.

Android 1.8.0

[下载 APK · Download APK (17.3 MB)](https://github.com/Natural516/piano-fundamentals-trainer/releases/download/v1.8.0/piano-fundamentals-trainer-1.8.0-vc18-production.apk) · [中文](#zh) · [English](#en) · [发布说明 · Release notes](https://github.com/Natural516/piano-fundamentals-trainer/releases/tag/v1.8.0)

<a id="zh"></a>

## 中文

**只用平板就能开始。** 打开 **乐曲练习 → 我的乐谱 → 导入乐谱**，选一份 PDF 看谱，或用 MIDI、MusicXML 文件听钢琴示范。安装包已内置钢琴音源，可以离线播放。

![Android 1.8.0 首页，提供识谱、和弦、音程和乐曲练习四个入口](docs/screenshots/android-v1.8.0-home.png)

### 我的乐谱

| 手上的文件 | 可以怎样使用 |
| --- | --- |
| MusicXML / MXL（`.musicxml`、`.xml`、`.mxl`） | 在五线谱和 88 键瀑布流之间切换，听曲或跟弹 |
| MIDI（`.mid`、`.midi`） | 看 88 键瀑布流，听曲或跟弹 |
| PDF（`.pdf`） | 阅读、批注和添加书签。PDF 仅供阅谱，不自动识谱或播放 |

<details>
<summary>第一次导入乐谱</summary>

![空白乐谱库，右上角和页面中央都有导入乐谱按钮](docs/screenshots/android-v1.8.0-library.png)

点击 **导入乐谱**，在 Android 文件选择器中选择文件。只选一份乐谱时，导入后会直接打开。点击 **播放** 才会发声。

在乐谱库里可以按曲名或作曲者搜索，也可以收藏、创建曲集。同一首曲子的不同编配各自保存，应用不会仅凭曲名把 PDF 和 MIDI 配对。

</details>

**读 PDF 时**，竖屏默认单页，横屏默认双页。点页面边缘翻页，点中央可切换连续滚动、调整智能裁边或写批注。旋转平板、退出再打开时会保留阅读位置。批注保存在本机，导出原文件不包含批注。

### 把难弹的几小节单独练熟

1. **先听一遍**　用自动播放熟悉旋律，打开 **A–B 循环**，在进度条上选好起点和终点。可以放慢速度，重新打开作品时速度回到 100%。
2. **按自己的节奏弹**　连接 MIDI 键盘，选择 **等待式跟弹**。弹对当前音符或和弦后，乐谱才会继续。可以单练一只手，让应用播放另一只手的声部。
3. **跟上节拍**　切换到 **实时跟弹**。时间轴按选定速度前进，遇到错音也不会停下来。需要时可打开节拍器。

### 连接 MIDI 键盘

跟弹和下面三项基本功练习需要 MIDI 键盘。打开 **设置 → MIDI 设备**，选择一种连接方式。

| 连接方式 | 操作 |
| --- | --- |
| Bluetooth MIDI | 打开钢琴和平板蓝牙，允许附近设备权限，点击 **扫描蓝牙设备**，再选择设备连接 |
| USB MIDI | 用数据线连接键盘和支持 USB 主机模式的平板，必要时使用 OTG 转接器。点击 **刷新 MIDI 设备**，再选择设备连接 |

一次连接一个输入设备。应用通过 MIDI 接收音符，普通蓝牙音频和麦克风不能用于判题。反馈只针对音符和练习任务，不评价手型、触键或表现力。已实测 Lenovo TB375FC 搭配 Roland FP-30X，其他兼容键盘也可使用。

> **跟弹时琴声重叠？** 如果电钢琴已经发声，在设置里关闭 **跟弹时播放内置钢琴声**。这不会关闭自动播放或另一只手的伴奏。

### 基本功练习与复盘

| 练习 | 练什么 |
| --- | --- |
| 识谱练习 | 在高音谱表、低音谱表或大谱表上认读单音与双音，找到对应琴键 |
| 和弦练习 | 先分解弹奏，再同时按下构成音。循序练习围绕一个大调的七个调内和弦展开，综合随机混合根音、类型和转位 |
| 音程练习 | 从指定低音出发，构建八度内的 26 种音程，可按题数或无限练习 |
| 乐理工具 | 随时查询和弦、音程、大调音阶与调号 |

<details>
<summary>查看识谱、和弦和音程练习画面</summary>

![识谱练习的五线谱题目与本轮统计](docs/screenshots/android-v1.7.1-sight-reading.png)

![和弦练习的分解和弦与柱式和弦](docs/screenshots/android-v1.7.1-chord-practice.png)

![音程练习的指定低音与答案提示](docs/screenshots/android-v1.7.1-interval-practice.png)

</details>

三项基本功练习可暂停，提前结束时可选择是否保存。乐曲跟弹不会写入练习记录。打开 **记录** 查看已有报告与练习趋势。想决定下一轮先练哪些音，可以分别看两列。

- **易错音** 按目标音统计按错和超时次数。长期分析只列出至少出现 5 次的音。
- **长思考音** 按答对时的反应时间中位数排序，帮你找到认得准、但还需要多想一下的音。

![长期识谱分析，按谱号分别展示易错音和长思考音](docs/screenshots/android-v1.7.2-sight-analysis.png)

<details>
<summary>单次报告和长期分析有什么区别？</summary>

单次识谱报告每列最多列出 5 个音。打开 **记录 → 识谱 → 识谱分析** 可查看最近最多 10 次完整练习中的有效单音数据。长期长思考音只统计至少有 5 次正确作答的音，最多显示 10 个。高低音谱号、谱面拼写和八度分别统计。

![单次识谱报告的本次易错音与本次长思考音](docs/screenshots/android-v1.7.2-sight-report.png)

</details>

### 安装与更新

- 支持 **Android 7.0 及以上**，主要为平板设计。乐谱库和 PDF 阅谱支持横竖屏，演奏页面使用横屏。
- 在 **设置 → 检查更新** 中升级。如果应用内下载中断，可从 [最新正式版](https://github.com/Natural516/piano-fundamentals-trainer/releases/latest) 下载 APK 覆盖安装。**请保留原应用和数据**，以免丢失本机记录、乐谱和设置。
- 设置里可选择中文或 English，以及浅色、深色和已安装的兼容主题。1.8.0 移除了主题包导入入口，已安装的孤独摇滚 1.1.0 仍可使用。

截图均来自 Lenovo TB375FC，使用内置浅色主题。首页与乐谱库来自 **Android 1.8.0 正式应用**，报告与分析来自 **Android 1.7.2 正式应用**，三项基本功练习画面来自 **Android 1.7.1 正式应用**。[截图来源](docs/screenshots/README.md)

[构建](BUILDING.md) · [开发](DEVELOPMENT.md) · [更新记录](CHANGELOG.md) · [安全说明](SECURITY.md) · [Apache 2.0](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md) · [返回顶部](#piano-fundamentals-trainer)

---

<a id="en"></a>

## English

**Start with just your tablet.** Open **Score Practice → Score library → Import scores**. Choose a PDF to read, or open a MIDI or MusicXML score and tap **Play**. The APK includes a piano that works offline, with no extra downloads.

![Android 1.8.0 Home with Sight Reading, Chord Practice, Interval Practice and Score Practice](docs/screenshots/android-v1.8.0-en-home.png)

### Score library

| File | What you can do |
| --- | --- |
| MusicXML / MXL (`.musicxml`, `.xml`, `.mxl`) | Listen or play along using sheet music or the 88-key waterfall |
| MIDI (`.mid`, `.midi`) | Listen or play along using the 88-key waterfall |
| PDF (`.pdf`) | Read, annotate and bookmark pages. The app does not convert PDFs into playable notes |

<details>
<summary>Import your first score</summary>

![Empty score library with Import scores at the top right and in the center](docs/screenshots/android-v1.8.0-en-library.png)

Tap **Import scores** and choose a file in the Android file picker. Importing one score opens it directly. Playback starts when you tap **Play**.

Search by title or composer, mark favorites and organize scores into collections. Different arrangements stay separate, even when a PDF and a MIDI file share a title.

</details>

**Reading a PDF?** The reader defaults to one page in portrait and two in landscape. Tap either edge to turn pages. Tap the center for continuous scrolling, automatic margin cropping and annotations. Your place is saved when you rotate the tablet or reopen the score. Annotations stay on your device and are excluded when you export the original file.

### Practice a difficult passage

1. **Listen first.** In **Playback**, choose **Loop A–B** and set both points on the progress bar. Slow the passage down as needed. Reopening the piece resets the speed to 100%.
2. **Take your time.** Connect a MIDI keyboard and choose **Wait mode**. The score advances when you play the right note or chord. Practice one hand and let the app play the other part.
3. **Keep time.** Switch to **Performance**. The piece continues at the selected tempo even if you miss a note. Turn on the metronome for a steady beat.

### Connect a MIDI keyboard

Play-along modes and the three exercises below require a MIDI keyboard. Open **Settings → MIDI device** and choose one connection method.

| Connection | Steps |
| --- | --- |
| Bluetooth MIDI | Enable Bluetooth on the instrument and tablet, allow nearby devices, tap **Scan for Bluetooth devices** and connect to your keyboard |
| USB MIDI | Connect a data cable to a tablet that supports USB host mode. Use an OTG adapter if needed. Tap **Refresh MIDI devices** and connect to your keyboard |

The app accepts one MIDI input at a time. Bluetooth audio and microphone input cannot supply MIDI notes. Feedback covers the notes you play, without judging posture, touch or expression. We tested a Lenovo TB375FC with a Roland FP-30X. Other compatible MIDI keyboards can also be used.

> **Hearing each note twice?** If your keyboard already produces sound, turn off **Built-in piano sound while playing along** in Settings. Playback and accompaniment for the other hand will still work.

### Fundamentals and practice history

| Activity | What to practice |
| --- | --- |
| Sight Reading | Find single notes or pairs on the keyboard from the treble, bass or grand staff |
| Chord Practice | Play the notes separately, then together. Progressive practice builds on seven diatonic chords in one major key. Mixed practice varies roots, chord types and inversions |
| Interval Practice | Build 26 interval types within an octave from a given bass note. Choose a question count or practice without a limit |
| Theory Tools | Look up chords, intervals, major scales and key signatures |

<details>
<summary>See the three exercises</summary>

![Staff and session progress in Sight Reading](docs/screenshots/android-v1.7.1-en-sight-reading.png)

![Arpeggios and block chords in Chord Practice](docs/screenshots/android-v1.7.1-en-chord-practice.png)

![Starting note and answer hints in Interval Practice](docs/screenshots/android-v1.7.1-en-interval-practice.png)

</details>

Pause any of the three exercises or finish early and choose whether to save the session. Playing along with a score does not add a session to History. Open **History** to review reports and trends. When deciding what to practice next, look for two kinds of notes.

- **Error-prone notes** include wrong answers and timeouts. The longer-term list considers notes that appeared at least five times.
- **Slow-response notes** show which notes took you longest to find, ranked by median time for correct answers.

![Sight Reading Analysis with separate rankings by clef for errors and slow responses](docs/screenshots/android-v1.7.2-en-sight-analysis.png)

<details>
<summary>How do the session report and longer-term analysis differ?</summary>

Each list in the session report shows up to five notes. Open **History → Sight reading → Sight Reading Analysis** to review available single-note data from up to ten recent completed sessions. The slow-response list includes up to ten notes with at least five correct answers each. Notes are grouped by clef, written spelling and octave.

![Sight Reading session report with errors and slow responses](docs/screenshots/android-v1.7.2-en-sight-report.png)

</details>

### Install and update

- Designed for tablets running **Android 7.0 or later**. The library and PDF reader rotate with the tablet. The player uses landscape.
- Open **Settings → Check for updates**. If a download stops, install the APK from the [latest release](https://github.com/Natural516/piano-fundamentals-trainer/releases/latest) over your existing app. **Keep the app installed and retain its data** to preserve your history, library and settings.
- Settings offers Chinese and English, Light and Dark, and compatible themes already installed. Version 1.8.0 removes the theme import control. An installed Bocchi 1.1.0 theme still works.

All screenshots were taken on a Lenovo TB375FC with the built-in Light theme. Home and the library show the **Android 1.8.0 production app**, reports and analysis the **Android 1.7.2 production app**, and the three exercises the **Android 1.7.1 production app**. [Screenshot sources](docs/screenshots/README.md)

[Building](BUILDING.md) · [Development](DEVELOPMENT.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [Apache 2.0](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Back to top](#piano-fundamentals-trainer)
