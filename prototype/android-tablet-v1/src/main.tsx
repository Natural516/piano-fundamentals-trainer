import { Component, StrictMode, Suspense, createContext, lazy, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ErrorInfo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { MusicStaffRenderer as BaseMusicStaffRenderer } from '../../../src/shared/musicNotation/MusicStaffRenderer'
import { getMajorKeySignature, MAJOR_KEY_DISPLAY_SIGNATURES, type MajorKeyId } from '../../../src/sightReading/musicKeySignatures'
import { spellMidiPitch } from '../../../src/sightReading/musicPitchSpelling'
import type { MusicNotationFeedback, MusicNotationPitch } from '../../../src/sightReading/musicNotationTypes'
import { STAFF_MODE_LABELS, type SightReadingStaffMode } from '../../../src/sightReading/sightReadingNotes'
import type { SightReadingSessionReport } from '../../../src/sightReading/report'
import { getSightReadingAnswerTimeoutMs, type SightReadingNoteMode, type SightReadingNotePoolMode, type SightReadingQuestionCount, type SightReadingSettings } from '../../../src/sightReading/sightReadingSettings'
import {
  AndroidSightReadingRuntime,
  createBrowserAndroidSightReadingRuntime,
  formatReactionTime
} from './sightReadingIntegration'
import type { AndroidBluetoothMidiConnectionState, MidiTransport } from './androidBluetoothMidi'
import {
  formatHistoryDuration,
  formatHistoryPercentage,
  formatHistoryTimestamp,
  projectSightReadingHistory
} from './historyProjection'
import { createAndroidUpdaterController } from './androidUpdater'
import { openSourceRepository } from './externalLinks'
import { UpdaterController, type UpdaterSnapshot, type UpdaterStatus } from './updaterCore'
import { getSightReadingPrompt } from './sightReadingPresentation'
import { presentSightReadingFeedback } from './sightReadingFeedbackPresentation'
import { ChordGrandStaff } from './ChordGrandStaff'
import {
  presentChordPractice,
  type ChordPracticePresentation
} from './chordPractice/presentation'
import {
  CHORD_MOCK_CASES,
  CHORD_MOCK_STATES,
  DEFAULT_CHORD_MOCK_CASE_ID,
  getChordMockCase,
  getChordMockState,
  type ChordWrittenPitch,
  type ChordMockStateId
} from './chordPracticeMocks'
import { ChordPracticeRuntime, type ChordRuntimeSnapshot } from './chordPractice/runtime'
import type { ChordPracticeMode } from './chordPractice/runtime'
import {
  CHORD_SEQUENTIAL_MAJOR_KEY_IDS,
  formatWrittenPitchClass,
  getChordSequentialKeyTonic,
  type ChordPracticeQuestion,
  type ChordQuestionCount,
  type ChordSequentialMajorKeyId
} from './musicTheory/chords'
import {
  ChordSettingsRepository,
  DEFAULT_CHORD_SETTINGS,
  type ChordSettings
} from './chordPractice/settings'
import { CapacitorPreferencesBackend } from './androidPersistence'
import { pianoAudioPreferences } from './score/audioPreferences'
import { useTranslation } from 'react-i18next'
import { AppPreferencesRepository } from './localization/appPreferences'
import { LocalizationService } from './localization/localizationService'
import { LocaleProvider } from './localization/LocaleProvider'
import { LanguageSetting } from './localization/LanguageSetting'
import { PracticeEarlyExitDialog, usePracticeEarlyExit } from './PracticeEarlyExitDialog'
import { IntervalDisplayName, SightNoteValue } from './localization/LegacyDisplayValues'
import { presentSightKey, presentSightPrompt, presentSightReaction, presentSightHistory, presentSightDuration } from './localization/sightReadingPresentation'
import { presentChordKey, presentChordQuestion, presentChordHistorySummary, presentLocalizedChordPractice, presentLocalizedChordReport } from './localization/chordPracticePresentation'
import { getSettingsThemeDisplayName, presentLocalizedMidiStatus } from './localization/midiPresentation'
import { presentHomeRecentPractice } from './localization/homePresentation'
import { useAppLocale } from './localization/LocaleProvider'
import { presentThemeError, formatThemeInstalledAt, presentUpdaterError } from './localization/remainingPresentation'
import { presentLocalizedIntervalPractice, formatIntervalReportAccuracy, formatIntervalHistoryTimestamp } from './localization/intervalPracticePresentation'
import { presentChordTypeOption, presentIntervalName, presentIntervalQuery, presentQueryAccidental } from './localization/theoryQueryPresentation'
import {
  DEFAULT_INTERVAL_PRACTICE_SETTINGS,
  INTERVAL_QUESTION_COUNT_OPTIONS,
  IntervalPracticeSessionRuntime,
  IntervalPracticeSettingsRepository,
  IntervalReportPersistenceCoordinator,
  IntervalReportRepository,
  getDifficultIntervals,
  presentIntervalPractice,
  projectIntervalHistory,
  resolveIntervalReportById,
  type IntervalPersistenceSnapshot,
  type IntervalPracticeReportDraft,
  type IntervalPracticeReportV1,
  type IntervalPracticeSettings,
  type IntervalQuestionCount,
  type IntervalSessionSnapshot
} from './intervalPractice'
import { ActivePracticeSessionHost } from './activePracticeSession'
import {
  ChordReportPersistenceCoordinator,
  ChordReportRepository,
  type ChordPersistenceSnapshot
} from './chordPractice/persistence'
import { projectChordHistory } from './chordPractice/historyProjection'
import { projectMixedPracticeHistory, type MixedPracticeHistoryItem } from './mixedHistoryProjection'
import {
  projectHistoryDashboard,
  type HistoryDailyBucket,
  type HistoryDashboardFilter,
  type HistoryDashboardRange
} from './historyDashboardProjection'
import {
  projectChordReportDetail,
  resolveChordReportById
} from './chordPractice/reportDetailProjection'
import {
  AVAILABLE_SCALE_TYPE_OPTIONS,
  NATURAL_MAJOR_TOOL_ROOT_IDS,
  formatScaleToolNoteName,
  getNaturalMajorToolResult,
  type ScaleTypeId
} from './scaleKeySignatureTool'
import {
  CHORD_QUERY_INPUT_ACCIDENTALS,
  CHORD_QUERY_NOTE_LETTERS,
  CHORD_QUERY_TYPE_GROUPS,
  getChordQueryResult,
  type ChordQueryInputAccidental,
  type ChordQueryNoteLetter,
  type ChordQueryTypeId
} from './chordQueryTool'
import {
  INTERVAL_QUERY_LETTERS,
  INTERVAL_QUERY_OCTAVES,
  INTERVAL_QUERY_VISIBLE_ACCIDENTALS,
  formatIntervalAccidental,
  getIntervalQueryResult,
  type IntervalQueryLetter,
  type IntervalQueryOctave,
  type IntervalQueryVisibleAccidental,
  type IntervalQueryWrittenPitch
} from './intervalQueryTool'
import {
  createPracticeKeepAwakeController,
  shouldKeepPracticeAwake
} from './practiceKeepAwake'
import {
  applyThemeDefinition,
  resolveInitialThemeId,
  resolveTheme,
  type ThemeDefinition,
  type ThemeId
} from './theme/themeRegistry'
import { ThemeRuntimeManager, type InstalledThemeRecord, type ThemeRuntimeSnapshot } from './theme/themePackageRuntime'
import './styles.css'
import { SightHistoryAnalysis, SightSessionNoteAnalysis, sightSessionFromHistory, presentSightHistoryAverage } from './SightReadingAnalysis'

declare const __QA_BUILD__: boolean
declare const __SCORE_PRACTICE__: boolean
const SCORE_PRACTICE_ENABLED = typeof __SCORE_PRACTICE__ !== 'undefined' && __SCORE_PRACTICE__
const ScorePractice = lazy(() => import('./score/ScorePractice').then(module => ({ default: module.ScorePractice })))
declare const __ANDROID_VERSION_CODE__: number
declare const __ANDROID_VERSION_NAME__: string

type ScreenId =
  | 'home'
  | 'practice'
  | 'score-practice'
  | 'tools'
  | 'chord-query-tool'
  | 'scale-key-signature-tool'
  | 'interval-query-tool'
  | 'sight-ready'
  | 'sight-active'
  | 'sight-correct'
  | 'sight-wrong'
  | 'sight-timeout'
  | 'sight-early-end'
  | 'sight-result'
  | 'sight-report-detail'
  | 'sight-analysis'
  | 'chord-mode-select'
  | 'chord-practice'
  | 'interval-practice'
  | 'interval-active'
  | 'interval-result'
  | 'interval-report-detail'
  | 'chord-report-detail'
  | 'history'
  | 'settings'
  | 'midi'
  | 'update'

type IconName =
  | 'music'
  | 'arrow-left'
  | 'bluetooth'
  | 'usb'
  | 'keyboard'
  | 'sight'
  | 'chord'
  | 'interval'
  | 'book'
  | 'chart'
  | 'check'
  | 'chevron'
  | 'chevron-down'
  | 'clock'
  | 'close'
  | 'history'
  | 'home'
  | 'info'
  | 'grid'
  | 'moon'
  | 'pause'
  | 'play'
  | 'refresh'
  | 'settings'
  | 'stop'
  | 'sun'
  | 'tools'

interface ScreenOption {
  id: ScreenId
  label: string
  shortLabel: string
}

interface ViewportMetrics {
  dpr: number
  innerHeight: number
  innerWidth: number
  safeArea: { top: number; right: number; bottom: number; left: number }
  screenHeight: number
  screenWidth: number
  usableHeight: number
  usableWidth: number
  visualHeight: number
  visualWidth: number
}

const screens: ScreenOption[] = [
  { id: 'home', label: '首页', shortLabel: '首页' },
  { id: 'practice', label: '练习', shortLabel: '练习' },
  { id: 'tools', label: '乐理工具', shortLabel: '工具' },
  { id: 'chord-query-tool', label: '和弦查询', shortLabel: '和弦查询' },
  { id: 'scale-key-signature-tool', label: '音阶与调号', shortLabel: '音阶与调号' },
  { id: 'interval-query-tool', label: '音程查询', shortLabel: '音程查询' },
  { id: 'sight-ready', label: '识谱 · 准备', shortLabel: 'READY' },
  { id: 'sight-active', label: '识谱 · 进行中', shortLabel: 'ACTIVE' },
  { id: 'sight-correct', label: '识谱 · 正确反馈', shortLabel: 'CORRECT' },
  { id: 'sight-wrong', label: '识谱 · 错误反馈', shortLabel: 'WRONG' },
  { id: 'sight-timeout', label: '识谱 · 超时反馈', shortLabel: 'TIMEOUT' },
  { id: 'sight-early-end', label: '识谱 · 提前结束确认', shortLabel: 'EARLY END' },
  { id: 'sight-result', label: '识谱 · 结果', shortLabel: 'RESULT' },
  { id: 'sight-report-detail', label: '识谱 · 练习报告', shortLabel: 'SIGHT REPORT' },
  { id: 'sight-analysis', label: '识谱分析', shortLabel: 'SIGHT ANALYSIS' },
  { id: 'chord-mode-select', label: '和弦 · 方式选择', shortLabel: 'CHORD MODE' },
  { id: 'chord-practice', label: '和弦 · 静态练习', shortLabel: 'CHORD V1' },
  { id: 'interval-practice', label: '音程 · 静态练习', shortLabel: 'INTERVAL V1' },
  { id: 'interval-active', label: '音程 · 进行中', shortLabel: 'INTERVAL ACTIVE' },
  { id: 'interval-result', label: '音程 · 结果', shortLabel: 'INTERVAL RESULT' },
  { id: 'interval-report-detail', label: '音程 · 练习报告', shortLabel: 'INTERVAL REPORT' },
  { id: 'chord-report-detail', label: '和弦 · 练习报告', shortLabel: 'CHORD REPORT' },
  { id: 'history', label: '练习记录', shortLabel: '记录' },
  { id: 'settings', label: '设置', shortLabel: '设置' },
  { id: 'midi', label: 'MIDI 连接状态', shortLabel: 'MIDI' },
  { id: 'update', label: '检查更新', shortLabel: '更新' }
]

const productNavigation = [
  { id: 'home' as const, label: '首页', icon: 'home' as const },
  { id: 'practice' as const, label: '练习', icon: 'book' as const },
  { id: 'tools' as const, label: '工具', icon: 'tools' as const },
  { id: 'history' as const, label: '记录', icon: 'history' as const },
  { id: 'settings' as const, label: '设置', icon: 'settings' as const }
]

const SHOW_DEVELOPMENT_TOOLS = import.meta.env.DEV || import.meta.env.MODE === 'android-debug' || __QA_BUILD__

type ChordPreviewStateId = 'live' | ChordMockStateId

function formatChordKeyName(keyId: ChordSequentialMajorKeyId): string {
  return `${formatWrittenPitchClass(getChordSequentialKeyTonic(keyId))} 大调`
}

type SightRuntimeSnapshot = AndroidSightReadingRuntime['snapshot']

interface MidiUiContextValue {
  runtime: AndroidSightReadingRuntime
}

const MidiUiContext = createContext<MidiUiContextValue | null>(null)

interface UpdaterUiContextValue {
  controller: UpdaterController
  snapshot: UpdaterSnapshot
}

const UpdaterUiContext = createContext<UpdaterUiContextValue | null>(null)

interface AppNavigationContextValue {
  openAuxiliary: (screen: 'midi' | 'update' | 'score-practice') => void
  returnFromAuxiliary: (fallback: ScreenId) => void
}

const AppNavigationContext = createContext<AppNavigationContextValue | null>(null)

function useMidiUi(): MidiUiContextValue {
  const value = useContext(MidiUiContext)
  if (!value) throw new Error('MIDI UI must be rendered inside MidiUiContext')
  return value
}

function useUpdaterUi(): UpdaterUiContextValue {
  const value = useContext(UpdaterUiContext)
  if (!value) throw new Error('Updater UI must be rendered inside UpdaterUiContext')
  return value
}

function useAppNavigation(): AppNavigationContextValue {
  const value = useContext(AppNavigationContext)
  if (!value) throw new Error('App navigation must be rendered inside AppNavigationContext')
  return value
}

function useUpdaterSnapshot(controller: UpdaterController): UpdaterSnapshot {
  const [snapshot, setSnapshot] = useState<UpdaterSnapshot>(() => controller.snapshot)
  useEffect(() => controller.subscribe(() => setSnapshot(controller.snapshot)), [controller])
  return snapshot
}

interface MidiStatusPresentation {
  label: string
  detail: string
  tone: 'connected' | 'busy' | 'idle' | 'error'
}

function presentMidiStatus(runtime: AndroidSightReadingRuntime): MidiStatusPresentation {
  if (runtime.midiSource === 'development') {
    return { label: 'MIDI 输入就绪', detail: '可以开始练习', tone: 'connected' }
  }
  const midi = runtime.bluetoothSnapshot
  const name = midi.connectedDeviceName ?? 'MIDI 设备'
  const transport = midi.activeInput?.transport === 'usb' ? 'USB MIDI' : 'Bluetooth MIDI'
  const reasons: Record<string, string> = {
    NO_OUTPUT_PORT: '此设备没有可用的 MIDI 输入，请选择其他设备',
    PORT_SELECTION_REQUIRED: '请选择设备的 MIDI 输入端口',
    INVALID_PORT: '该端口已不可用，请重新选择',
    DEVICE_REMOVED: '设备已断开，请重新连接',
    OPEN_FAILED: '无法连接，请检查设备后重试',
    SCAN_FAILED: '扫描未完成，请检查蓝牙后重试',
    BLUETOOTH_OFF: '蓝牙已关闭；也可以连接 USB MIDI 设备'
  }
  if (midi.reasonCode && midi.connectionState !== 'CONNECTED') {
    return { label: midi.reasonCode === 'PORT_SELECTION_REQUIRED' ? '请选择输入端口' : 'MIDI 未就绪', detail: reasons[midi.reasonCode] ?? '请重新选择 MIDI 设备', tone: 'idle' }
  }
  const states: Record<AndroidBluetoothMidiConnectionState, MidiStatusPresentation> = {
    UNSUPPORTED: { label: '不支持 MIDI', detail: '此设备无法接收 MIDI 输入', tone: 'error' },
    PERMISSION_REQUIRED: { label: '需要权限', detail: '允许附近设备后扫描', tone: 'idle' },
    PERMISSION_DENIED: { label: '权限被拒绝', detail: '请重新授权附近设备', tone: 'error' },
    BLUETOOTH_OFF: { label: '蓝牙已关闭', detail: '请先打开系统蓝牙', tone: 'error' },
    IDLE: { label: 'MIDI 未连接', detail: '连接 USB MIDI 或扫描 Bluetooth MIDI', tone: 'idle' },
    SCANNING: { label: '正在扫描', detail: '查找 Bluetooth MIDI 设备', tone: 'busy' },
    DEVICE_FOUND: { label: '已发现设备', detail: '请选择 MIDI 设备连接', tone: 'busy' },
    CONNECTING: { label: '正在连接', detail: name, tone: 'busy' },
    CONNECTED: { label: `${name} 已连接`, detail: `${transport} · ${runtime.midiReady ? '可以开始练习' : '输入已暂停'}`, tone: runtime.midiReady ? 'connected' : 'idle' },
    DISCONNECTED: { label: 'MIDI 已断开', detail: '可重新扫描并连接', tone: 'error' },
    ERROR: { label: 'MIDI 连接错误', detail: '请检查设备连接后重试', tone: 'error' }
  }
  return states[midi.connectionState]
}

const NOTE_POOL_LABELS: Record<SightReadingNotePoolMode, string> = {
  diatonic: '调内音',
  chromatic: '含临时变音'
}

function useSightReadingRuntime(runtime: AndroidSightReadingRuntime): SightRuntimeSnapshot {
  const [, render] = useState(0)
  useEffect(() => runtime.subscribe(() => render((version) => version + 1)), [runtime])
  return runtime.snapshot
}

function useChordPracticeRuntime(runtime: ChordPracticeRuntime): ChordRuntimeSnapshot {
  const [snapshot, setSnapshot] = useState<ChordRuntimeSnapshot>(() => runtime.snapshot)
  useEffect(() => runtime.subscribe(() => setSnapshot(runtime.snapshot)), [runtime])
  return snapshot
}

function useIntervalPracticeRuntime(runtime: IntervalPracticeSessionRuntime): IntervalSessionSnapshot {
  const [snapshot, setSnapshot] = useState<IntervalSessionSnapshot>(() => runtime.snapshot)
  useEffect(() => runtime.subscribe(() => setSnapshot(runtime.snapshot)), [runtime])
  return snapshot
}

function useChordPersistence(coordinator: ChordReportPersistenceCoordinator): ChordPersistenceSnapshot {
  const [snapshot, setSnapshot] = useState<ChordPersistenceSnapshot>(() => coordinator.snapshot)
  useEffect(() => coordinator.subscribe(() => setSnapshot(coordinator.snapshot)), [coordinator])
  return snapshot
}

function useIntervalPersistence(coordinator: IntervalReportPersistenceCoordinator): IntervalPersistenceSnapshot {
  const [snapshot, setSnapshot] = useState<IntervalPersistenceSnapshot>(() => coordinator.snapshot)
  useEffect(() => coordinator.subscribe(() => setSnapshot(coordinator.snapshot)), [coordinator])
  return snapshot
}

function getPracticeScreen(runtime: AndroidSightReadingRuntime): ScreenId {
  switch (runtime.uiState) {
    case 'correct': return 'sight-correct'
    case 'wrong': return 'sight-wrong'
    case 'timeout': return 'sight-timeout'
    case 'result': return 'sight-result'
    case 'ready': return 'sight-ready'
    default: return 'sight-active'
  }
}

function Icon({ name, size = 24 }: { name: IconName; size?: number }): JSX.Element {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeWidth: 1.8
  }

  const body = (() => {
    switch (name) {
      case 'home':
        return <><path {...common} d="M3.5 10.6 12 3.8l8.5 6.8" /><path {...common} d="M5.7 9.2v10h12.6v-10M9.5 19.2v-5.7h5v5.7" /></>
      case 'book':
        return <><path {...common} d="M4 5.2c3.2-.8 5.8-.2 8 1.8v13c-2.2-2-4.8-2.6-8-1.8zM20 5.2c-3.2-.8-5.8-.2-8 1.8v13c2.2-2 4.8-2.6 8-1.8z" /><path {...common} d="M12 7v13" /></>
      case 'history':
        return <><path {...common} d="M4.2 8.2A8.8 8.8 0 1 1 3.4 14" /><path {...common} d="M4.2 3.8v4.7h4.7M12 7.4v5l3.2 1.9" /></>
      case 'settings':
        return <><circle {...common} cx="12" cy="12" r="3" /><path {...common} d="M19.2 13.8c.1-.6.1-1.2 0-1.8l2-1.5-2-3.4-2.4 1a8 8 0 0 0-1.6-.9L14.9 4h-4l-.4 3.2c-.6.2-1.1.5-1.6.9l-2.4-1-2 3.4 2 1.5a7 7 0 0 0 0 1.8l-2 1.5 2 3.4 2.4-1c.5.4 1 .7 1.6.9l.4 3.2h4l.4-3.2c.6-.2 1.1-.5 1.6-.9l2.4 1 2-3.4z" /></>
      case 'bluetooth':
        return <path {...common} d="M5.5 6.5 17 17.2 11.5 22V2L17 6.8 5.5 17.5" />
      case 'usb':
        return <><path {...common} d="M12 20V4M12 16l-6-5V8m6 5 6-4V6" /><path fill="currentColor" d="M9 5l3-5 3 5zM16 3h4v4h-4z" /><circle fill="currentColor" cx="6" cy="8" r="2" /><circle fill="currentColor" cx="12" cy="20" r="2.7" /></>
      case 'keyboard':
        return <><rect {...common} x="2" y="5" width="20" height="14" rx="2" /><path {...common} d="M7 13v6m5-6v6m5-6v6" /><path fill="currentColor" d="M5.4 5h3.2v8H5.4zm5 0h3.2v8h-3.2z" /></>
      case 'sight':
        return <><path {...common} d="M15.5 16V3" /><ellipse fill="currentColor" cx="11.5" cy="17" rx="5" ry="3.4" transform="rotate(-24 11.5 17)" /></>
      case 'chord':
        return <><path {...common} d="M15.5 18V2.5" />{[7, 13, 19].map(y => <ellipse key={y} fill="currentColor" cx="12" cy={y} rx="4.5" ry="2.6" transform={`rotate(-20 12 ${y})`} />)}</>
      case 'interval':
        return <><path {...common} d="M9.5 17V6m5 1v11" /><g fill="currentColor"><ellipse cx="6.5" cy="18" rx="4" ry="2.8" transform="rotate(-20 6.5 18)" /><ellipse cx="17.5" cy="6" rx="4" ry="2.8" transform="rotate(-20 17.5 6)" /></g></>
      case 'play':
        return <path {...common} d="m9 6 9 6-9 6z" />
      case 'pause':
        return <><path {...common} d="M8.5 6v12M15.5 6v12" /></>
      case 'stop':
        return <rect {...common} x="7" y="7" width="10" height="10" rx="1.5" />
      case 'check':
        return <path {...common} d="m5 12.5 4.2 4.1L19.5 6.8" />
      case 'close':
        return <><path {...common} d="m6.5 6.5 11 11M17.5 6.5l-11 11" /></>
      case 'arrow-left':
        return <><path {...common} d="m14.5 5-7 7 7 7" /><path {...common} d="M8 12h12" /></>
      case 'refresh':
        return <><path {...common} d="M19.4 8.2A8 8 0 1 0 20 14" /><path {...common} d="M19.5 3.8v4.7h-4.7" /></>
      case 'chevron':
        return <path {...common} d="m9 5 7 7-7 7" />
      case 'chevron-down':
        return <path {...common} d="m5 9 7 7 7-7" />
      case 'sun':
        return <><circle {...common} cx="12" cy="12" r="4" /><path {...common} d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
      case 'moon':
        return <path {...common} d="M20 15.2A8.5 8.5 0 0 1 8.8 4a8.5 8.5 0 1 0 11.2 11.2z" />
      case 'music':
        return <><path {...common} d="M9 17V5l11-2v12M9 9l11-2" /><ellipse {...common} cx="6" cy="17.5" rx="3" ry="2.5" /><ellipse {...common} cx="17" cy="15.5" rx="3" ry="2.5" /></>
      case 'clock':
        return <><circle {...common} cx="12" cy="12" r="8.5" /><path {...common} d="M12 7v5.5l3.5 2" /></>
      case 'chart':
        return <><path {...common} d="M5 20V9M12 20V4M19 20v-7" /><path {...common} d="M3 20h18" /></>
      case 'info':
        return <><circle {...common} cx="12" cy="12" r="9" /><path {...common} d="M12 10.8V17M12 7.2h.01" /></>
      case 'grid':
        return <><rect {...common} x="4" y="4" width="6" height="6" rx="1.2" /><rect {...common} x="14" y="4" width="6" height="6" rx="1.2" /><rect {...common} x="4" y="14" width="6" height="6" rx="1.2" /><rect {...common} x="14" y="14" width="6" height="6" rx="1.2" /></>
      case 'tools':
        return <><path {...common} d="M14.6 6.2a4 4 0 0 0-5.2 5.2L4 16.8 7.2 20l5.4-5.4a4 4 0 0 0 5.2-5.2l-2.5 2.5-3.2-3.2z" /><path {...common} d="m5.5 18.5 1-1" /></>
    }
  })()

  return <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>{body}</svg>
}

function navigate(screen: ScreenId): void {
  window.location.hash = screen
}

function readScreen(): ScreenId {
  const value = window.location.hash.replace(/^#\/?/, '') as ScreenId
  if (__QA_BUILD__ && value === 'update') return 'settings'
  if (value === 'score-practice' && SCORE_PRACTICE_ENABLED) return value
  return screens.some((screen) => screen.id === value) ? value : 'home'
}

function measureViewport(): ViewportMetrics {
  const probe = document.createElement('div')
  probe.style.cssText = [
    'position:fixed',
    'visibility:hidden',
    'pointer-events:none',
    'padding-top:env(safe-area-inset-top, 0px)',
    'padding-right:env(safe-area-inset-right, 0px)',
    'padding-bottom:env(safe-area-inset-bottom, 0px)',
    'padding-left:env(safe-area-inset-left, 0px)'
  ].join(';')
  document.body.appendChild(probe)
  const style = getComputedStyle(probe)
  const safeArea = {
    top: Number.parseFloat(style.paddingTop) || 0,
    right: Number.parseFloat(style.paddingRight) || 0,
    bottom: Number.parseFloat(style.paddingBottom) || 0,
    left: Number.parseFloat(style.paddingLeft) || 0
  }
  probe.remove()

  const visualWidth = window.visualViewport?.width ?? document.documentElement.clientWidth
  const visualHeight = window.visualViewport?.height ?? document.documentElement.clientHeight
  return {
    dpr: window.devicePixelRatio,
    innerHeight: window.innerHeight,
    innerWidth: window.innerWidth,
    safeArea,
    screenHeight: window.screen.height,
    screenWidth: window.screen.width,
    usableHeight: Math.max(0, visualHeight - safeArea.top - safeArea.bottom),
    usableWidth: Math.max(0, visualWidth - safeArea.left - safeArea.right),
    visualHeight,
    visualWidth
  }
}

function useViewportMetrics(): ViewportMetrics | null {
  const [metrics, setMetrics] = useState<ViewportMetrics | null>(() => (
    typeof window === 'undefined' ? null : measureViewport()
  ))

  useEffect(() => {
    const update = (): void => setMetrics(measureViewport())
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    window.visualViewport?.addEventListener('resize', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
      window.visualViewport?.removeEventListener('resize', update)
    }
  }, [])

  return metrics
}

function midiIcon(transport?: MidiTransport): IconName {
  return transport === 'usb' ? 'usb' : transport === 'bluetooth' ? 'bluetooth' : 'keyboard'
}

/** Only describe a disconnection if this exercise has actually had an input. */
function useHadMidiInput(ready: boolean): boolean {
  const [hadInput, setHadInput] = useState(ready)
  useEffect(() => { if (ready) setHadInput(true) }, [ready])
  return hadInput
}

function MidiConnectAction({ wide = false }: { wide?: boolean }): JSX.Element {
  const { t } = useTranslation('midi')
  const { openAuxiliary } = useAppNavigation()
  return (
    <button className={wide ? 'primary-action is-wide' : 'secondary-action midi-reconnect'} type="button" onClick={() => openAuxiliary('midi')}>
      <Icon name="keyboard" size={22} />{t('connectMidi')}
    </button>
  )
}

function MidiStatusButton({ compact = false, interactive = true }: { compact?: boolean; interactive?: boolean }): JSX.Element {
  const { t } = useTranslation('midi')
  const { runtime } = useMidiUi()
  const { openAuxiliary } = useAppNavigation()
  const status = presentLocalizedMidiStatus(runtime, t)
  const content = (
    <>
      <span className="midi-status__signal"><Icon name={midiIcon(runtime.bluetoothSnapshot.activeInput?.transport)} size={20} /></span>
      {!compact ? <span><strong>{status.label}</strong><small>{status.detail}</small></span> : null}
      <i aria-hidden="true" />
    </>
  )
  if (!interactive) {
    return (
      <div aria-label={status.label} className={`midi-status is-${status.tone} is-display-only ${compact ? 'is-compact' : ''}`} role="status">
        {content}
      </div>
    )
  }
  return (
    <button aria-label={compact ? t('openMidi', { ns: 'navigation' }) : undefined} className={`midi-status is-${status.tone} ${compact ? 'is-compact' : ''}`} type="button" onClick={() => openAuxiliary('midi')}>
      {content}
    </button>
  )
}

function ProductHeader({ midiStatusInteractive = true, title, onBack }: { midiStatusInteractive?: boolean; title: string; onBack?: () => void }): JSX.Element {
  const { t } = useTranslation('navigation')
  return (
    <header className="product-header">
      <div className="product-header__left">
        {onBack ? (
          <button className="icon-button" aria-label={t('back')} type="button" onClick={onBack}>
            <Icon name="arrow-left" />
          </button>
        ) : (
          <div className="brand-mark" aria-hidden="true"><span>♩</span><i /></div>
        )}
        <div>
          <small>PIANO FUNDAMENTALS</small>
          <strong>{title}</strong>
        </div>
      </div>
      <MidiStatusButton interactive={midiStatusInteractive} />
    </header>
  )
}

type ProductNavigationId = 'home' | 'practice' | 'tools' | 'history' | 'settings'

function BottomNavigation({ active }: { active: ProductNavigationId }): JSX.Element {
  const { t } = useTranslation('navigation')
  return (
    <nav className="bottom-navigation" aria-label={t('primary')}>
      {productNavigation.map((item) => {
        const itemActive = item.id === active
        return (
          <button className={itemActive ? 'is-active' : ''} key={item.id} type="button" onClick={() => navigate(item.id)}>
            <Icon name={item.icon} />
            <span>{t(item.id)}</span>
          </button>
        )
      })}
    </nav>
  )
}

function ProductFrame({
  active,
  children,
  className,
  onBack,
  title
}: {
  active: ProductNavigationId
  children: ReactNode
  className?: string
  onBack?: () => void
  title: string
}): JSX.Element {
  const { t } = useTranslation('navigation')
  return (
    <div className={`product-frame${className ? ` ${className}` : ''}`}>
      <ProductHeader onBack={onBack} title={onBack ? title : t(active === 'home' ? 'homeTitle' : active === 'history' ? 'historyTitle' : active)} />
      <main className="product-content">{children}</main>
      <BottomNavigation active={active} />
    </div>
  )
}

function NotationPaper({
  feedback = null,
  note = null,
  notes: suppliedNotes = null,
  noteFeedback = feedback,
  empty = false,
  keySignature,
  staffMode,
  label = '识谱题目'
}: {
  feedback?: MusicNotationFeedback
  note?: MusicNotationPitch | null
  notes?: readonly MusicNotationPitch[] | null
  noteFeedback?: MusicNotationFeedback
  empty?: boolean
  keySignature: MajorKeyId
  staffMode: SightReadingStaffMode
  label?: string
}): JSX.Element {
  const notes = useMemo(
    () => empty ? [] : suppliedNotes ?? [note ?? spellMidiPitch(71, keySignature, staffMode)],
    [empty, keySignature, note, staffMode, suppliedNotes]
  )

  return (
    <div className={`notation-paper ${feedback ? `has-${feedback}` : ''}`}>
      <MusicStaffRenderer
        ariaLabel={label}
        feedback={noteFeedback}
        keySignature={keySignature}
        notes={notes}
        staffMode={staffMode}
      />
    </div>
  )
}

function HomeScreen({
  chordHistory,
  chordPersistence,
  intervalSettingsReady,
  settings,
  theme,
  scorePracticeEnabled = false
}: {
  chordHistory: ChordPersistenceSnapshot
  chordPersistence: ChordReportPersistenceCoordinator
  intervalSettingsReady: boolean
  settings: SightReadingSettings
  theme: ThemeDefinition
  scorePracticeEnabled?: boolean
}): JSX.Element {
  const { t } = useTranslation('home')
  const { t: chordT } = useTranslation('chordPractice')
  const { t: practiceT } = useTranslation('practice')
  const { t: midiT } = useTranslation('midi')
  const { runtime } = useMidiUi()
  const { openAuxiliary } = useAppNavigation()
  const midiStatus = presentLocalizedMidiStatus(runtime, midiT)
  const history = runtime.historySnapshot
  const recentPractice = projectMixedPracticeHistory(history.records, chordHistory.records)[0] ?? null
  useEffect(() => {
    void runtime.refreshHistory()
    void chordPersistence.refresh()
  }, [chordPersistence, runtime])
  const recentChordDisplay = recentPractice?.module === 'chord'
    ? presentChordHistorySummary(chordHistory.records.find(record => record.recordId === recentPractice.recordId), recentPractice.modeSummary, chordT)
    : undefined
  const recentDisplay = presentHomeRecentPractice(recentPractice, t, recentChordDisplay)
  const homeVisual = theme.capabilities.homeVisual
  const composedHome = homeVisual.kind === 'single-image-hero' ? homeVisual : null
  return (
    <ProductFrame active="home" className={composedHome?.frameClassName} title={t('title')}>
      <section className={`home-hero${composedHome ? ` ${composedHome.heroClassName}` : ''}`}>
        {composedHome ? <img className="themed-home-hero__art" src={composedHome.assets.hero} alt="" aria-hidden="true" /> : null}
        <div className="home-hero__copy">
          <span className="eyebrow">{t('today')}</span>
          {composedHome ? (
            <h1 className="themed-home-hero__headline">
              <span className="themed-sr-only">{t('headline')}</span>
              <img src={composedHome.assets.headline} alt="" aria-hidden="true" />
            </h1>
          ) : <h1>{t('headlineFirst')}<br />{t('headlineSecond')}</h1>}
          <div className={`home-practice-actions${scorePracticeEnabled ? ' has-score-practice' : ''}`}>
            <button className="primary-action" type="button" onClick={() => navigate('sight-ready')}>
              <Icon name="sight" />
              {practiceT('sightTitle')}
            </button>
            <button className="primary-action" type="button" onClick={() => navigate('chord-mode-select')}>
              <Icon name="chord" />
              {practiceT('chordTitle')}
            </button>
            <button className="primary-action" disabled={!intervalSettingsReady} type="button" onClick={() => navigate('interval-practice')}>
              <Icon name="interval" />
              {practiceT('intervalTitle')}
            </button>
            {scorePracticeEnabled && <button className="primary-action" type="button" onClick={() => openAuxiliary('score-practice')}>
              <Icon name="music" />
              {practiceT('scorePractice:title')}
            </button>}
          </div>
          {composedHome ? <small className="themed-home-hero__memo">{composedHome.memo}</small> : null}
        </div>
        {!composedHome ? (
          <div className="home-hero__notation" aria-hidden="true">
            <span className="floating-note note-one">♪</span>
            <span className="floating-note note-two">♩</span>
            <NotationPaper
              keySignature={settings.keySignature}
              label={t('preview')}
              note={spellMidiPitch(67, settings.keySignature, settings.staffMode)}
              staffMode={settings.staffMode}
            />
          </div>
        ) : null}
      </section>

      <section className={`home-glance${composedHome ? ' themed-home-glance' : ''}`} aria-label={t('overview')}>
        <button className={`glance-item${composedHome ? ' is-history' : ''}`} type="button" onClick={() => navigate('history')}>
          <span className="glance-icon"><Icon name="chart" /></span>
          <span>
            <small>{t('lastPractice')}</small>
            <strong>{history.status === 'loading' || chordHistory.status === 'loading' ? t('loading') : recentDisplay.title}</strong>
            <em>{recentDisplay.detail}</em>
          </span>
          {composedHome ? (
            <>
              <span className="themed-glance-art is-history" aria-hidden="true">
                <img src={composedHome.assets.recentPractice} alt="" />
              </span>
              <span className="themed-glance-chevron" aria-hidden="true"><Icon name="chevron" size={20} /></span>
            </>
          ) : <Icon name="chevron" size={20} />}
        </button>
        <button className={`glance-item${composedHome ? ' is-midi' : ''}`} type="button" onClick={() => openAuxiliary('midi')}>
          <span className="glance-icon is-blue"><Icon name={midiIcon(runtime.bluetoothSnapshot.activeInput?.transport)} /></span>
          <span><small>{t('midiInput')}</small><strong>{midiStatus.label}</strong><em>{midiStatus.detail}</em></span>
          {composedHome ? (
            <span className="themed-glance-art is-midi" aria-hidden="true">
              <img src={composedHome.assets.midi} alt="" />
              <i className={`status-dot is-${midiStatus.tone}`} />
            </span>
          ) : <span className={`status-dot is-${midiStatus.tone}`} />}
        </button>
        <button className={`glance-item${composedHome ? ' is-tools' : ''}`} type="button" onClick={() => navigate('tools')}>
          <span className="glance-icon is-amber"><Icon name="tools" /></span>
          <span><small>{t('theory')}</small><strong>{t('theoryTitle')}</strong><em>{t('theoryDetail')}</em></span>
          {composedHome ? (
            <>
              <span className="themed-glance-art is-tools" aria-hidden="true">
                <img src={composedHome.assets.tools} alt="" />
              </span>
              <span className="themed-glance-chevron" aria-hidden="true"><Icon name="chevron" size={20} /></span>
            </>
          ) : <Icon name="chevron" size={20} />}
        </button>
      </section>
    </ProductFrame>
  )
}

function PracticeHubScreen({
  chordPersistence,
  intervalSettingsReady,
  settings,
  theme,
  scorePracticeEnabled = false,
  onOpenScore
}: {
  chordHistory: ChordPersistenceSnapshot
  chordPersistence: ChordReportPersistenceCoordinator
  intervalSettingsReady: boolean
  settings: SightReadingSettings
  theme: ThemeDefinition
  scorePracticeEnabled?: boolean
  onOpenScore?: () => void
}): JSX.Element {
  const { t } = useTranslation('practice')
  const { runtime } = useMidiUi()
  const practiceVisual = theme.capabilities.practiceVisual
  const composedPractice = practiceVisual.kind === 'hero-cards' ? practiceVisual : null
  const intervalVisual = theme.capabilities.intervalPracticeVisual
  const intervalCollage = intervalVisual?.kind === 'blue-notebook' ? intervalVisual.assets.hubCardCollage : undefined

  useEffect(() => {
    void runtime.refreshHistory()
    void chordPersistence.refresh()
  }, [chordPersistence, runtime])

  return (
    <ProductFrame active="practice" className={composedPractice?.frameClassName} title={t('title')}>
      <section className={`hub-layout${composedPractice ? ' themed-practice-hub' : ''}`} aria-labelledby="practice-hub-title">
        {composedPractice ? (
          <div className={`themed-practice-hero ${composedPractice.heroClassName}`}>
            <img className="themed-practice-hero__art" src={composedPractice.assets.hero} alt="" aria-hidden="true" />
            <div className="themed-practice-hero__copy">
              <span className="eyebrow">{t('hubLabel')}</span>
              <h1 id="practice-hub-title">每天一点练习，<br />让喜欢的音乐离你更近。</h1>
              <p>{t('hubDescription')}</p>
              <small>今天，也弹一点。</small>
            </div>
          </div>
        ) : (
          <div className="hub-heading">
            <span className="eyebrow">PRACTICE</span>
            <h1 id="practice-hub-title">{t('heading')}</h1>
            <p>{t(scorePracticeEnabled ? 'scorePractice:hubIntro' : 'description')}</p>
          </div>
        )}
        <div className={`practice-module-grid has-interval${scorePracticeEnabled ? ' has-score-practice' : ''}${composedPractice ? ' themed-practice-module-grid' : ''}`}>
          <button className={`module-card${composedPractice ? ' themed-practice-card is-sight' : ''}`} type="button" onClick={() => navigate('sight-ready')}>
            <span className="module-card__icon"><Icon name="sight" size={30} /></span>
            <span className="module-card__copy">
              {composedPractice && <small>{t('sightCategory')}</small>}
              <strong>{t('sightTitle')}</strong>
              <em>{t('sightDescription')}</em>
            </span>
            {composedPractice ? (
              <>
                <span className="themed-practice-card__art" aria-hidden="true"><img src={composedPractice.assets.sight} alt="" /></span>
                <span className="themed-practice-card__action"><Icon name="play" size={19} />{t('start')}</span>
              </>
            ) : <Icon name="chevron" />}
          </button>
          <button className={`module-card${composedPractice ? ' themed-practice-card is-chord' : ''}`} type="button" onClick={() => navigate('chord-mode-select')}>
            <span className="module-card__icon is-amber"><Icon name="chord" size={30} /></span>
            <span className="module-card__copy">
              {composedPractice && <small>{t('chordCategory')}</small>}
              <strong>{t('chordTitle')}</strong>
              <em>{t('chordDescription')}</em>
            </span>
            {composedPractice ? (
              <>
                <span className="themed-practice-card__art" aria-hidden="true"><img src={composedPractice.assets.chord} alt="" /></span>
                <span className="themed-practice-card__action"><Icon name="play" size={19} />{t('start')}</span>
              </>
            ) : <Icon name="chevron" />}
          </button>
          <button className={`module-card interval-practice-card${intervalCollage ? ' interval-notebook-card' : ''}`} disabled={!intervalSettingsReady} type="button" onClick={() => navigate('interval-practice')}>
            <span className="module-card__icon is-blue"><Icon name="interval" size={30} /></span>
            <span className="module-card__copy">
              {composedPractice && <small>{t('intervalCategory')}</small>}
              <strong>{t('intervalTitle')}</strong>
              <em>{t('intervalDescription')}</em>
            </span>
            {intervalCollage ? <>
              <span aria-hidden="true" className="interval-notebook-card__art"><img alt="" src={intervalCollage} /></span>
              <span className="interval-notebook-card__action"><Icon name="play" size={18} />{t('start')}</span>
            </> : <Icon name="chevron" />}
          </button>
          {scorePracticeEnabled && <button className="module-card score-practice-card" type="button" onClick={onOpenScore}>
            <span className="module-card__icon is-emerald"><Icon name="music" size={30} /></span>
            <span className="module-card__copy">
              {composedPractice && <small>{t('scorePractice:hubCategory')}</small>}
              <strong>{t('scorePractice:title')}</strong>
              <em>{t('scorePractice:hubDescription')}</em>
            </span>
            <Icon name="chevron" />
          </button>}
        </div>
      </section>
    </ProductFrame>
  )
}

type IntervalPracticeSettingChanges = Partial<Omit<IntervalPracticeSettings, 'schemaVersion'>>

function IntervalPracticeSetupScreen({
  onSettingsChange,
  onStart,
  settings
}: {
  onSettingsChange: (changes: IntervalPracticeSettingChanges) => void
  onStart: () => void
  settings: IntervalPracticeSettings
}): JSX.Element {
  const { t } = useTranslation('intervalPractice')
  const { runtime } = useMidiUi()
  const questionCountOptions = INTERVAL_QUESTION_COUNT_OPTIONS.map((value) => ({
    label: value === 'endless' ? t('unlimited') : t('questions', { count: value }),
    value
  }))
  return (
    <ProductFrame active="practice" onBack={() => navigate('practice')} title={t('title')}>
      <section className="interval-ready-layout" aria-labelledby="interval-ready-title">
        <div className="interval-ready-heading">
          <span className="eyebrow">{t('preparation')}</span>
          <h1 id="interval-ready-title">{t('heading')}</h1>
          <p>{t('description')}</p>
        </div>
        <div className="module-settings-rows settings-group--interval interval-ready-settings">
          <SettingRow
            action={<button aria-checked={settings.answerHint} aria-label={t('switchLabel', { setting: t('answerHint'), state: t(settings.answerHint ? 'enabled' : 'disabled') })} role="switch" className={`mock-switch ${settings.answerHint ? 'is-on' : ''}`} type="button" onClick={() => onSettingsChange({ answerHint: !settings.answerHint })}><small>{t(settings.answerHint ? 'on' : 'off')}</small><i /></button>}
            description={t('answerHintDescription')}
            icon="info"
            title={t('answerHint')}
          />
          <SettingRow
            action={<button aria-checked={settings.includeAccidentalRoots} aria-label={t('switchLabel', { setting: t('bassAccidentals'), state: t(settings.includeAccidentalRoots ? 'enabled' : 'disabled') })} role="switch" className={`mock-switch ${settings.includeAccidentalRoots ? 'is-on' : ''}`} type="button" onClick={() => onSettingsChange({ includeAccidentalRoots: !settings.includeAccidentalRoots })}><small>{t(settings.includeAccidentalRoots ? 'on' : 'off')}</small><i /></button>}
            description={t('bassAccidentalsDescription')}
            icon="chart"
            title={t('bassAccidentals')}
          />
          <SettingRow
            action={<SettingSelect<IntervalQuestionCount> ariaLabel={t('questionCountLabel')} value={settings.questionCount} options={questionCountOptions} onChange={(questionCount) => onSettingsChange({ questionCount })} />}
            description={t('questionCountDescription')}
            icon="grid"
            title={t('questionCount')}
          />
        </div>
        <div className="interval-ready-actions" data-ready={runtime.midiReady}>
          {!runtime.midiReady && <MidiConnectAction />}
          <button className="primary-action is-wide interval-start-button" type="button" onClick={onStart}><Icon name="play" />{t('start')}</button>
        </div>
      </section>
    </ProductFrame>
  )
}

function IntervalPracticeActiveScreen({
  midiRuntime,
  onRequestEnd,
  onSessionComplete,
  runtime,
  snapshot,
  theme
}: {
  midiRuntime: AndroidSightReadingRuntime
  onRequestEnd: (saveReport?: boolean) => void
  onSessionComplete: () => void
  runtime: IntervalPracticeSessionRuntime
  snapshot: IntervalSessionSnapshot
  theme: ThemeDefinition
}): JSX.Element {
  const { t } = useTranslation('intervalPractice')
  const { t: music } = useTranslation('music')
  const intervalVisual = theme.capabilities.intervalPracticeVisual
  const activeBorder = intervalVisual?.kind === 'blue-notebook' ? intervalVisual.assets.activeBorder : undefined
  const frameRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLElement>(null)
  const [borderClip, setBorderClip] = useState('inset(50%)')
  const [foregroundLayout, setForegroundLayout] = useState({ textClip: 'inset(50%)', dockClip: 'inset(50%)', anchorStyle: {} as CSSProperties })
  const [showEarlyEnd, setShowEarlyEnd] = useState(false)
  const transportReady = midiRuntime.midiReady
  const hasHadInput = useHadMidiInput(transportReady)
  const inputBoundary = `${midiRuntime.midiSource}:${midiRuntime.midiInput.boundary}:${midiRuntime.midiBoundaryVersion}`
  const inputBoundaryRef = useRef(inputBoundary)
  const practiceState = snapshot.practiceState

  // App-owned exclusion geometry; theme data cannot move or shrink the paper.
  // Hide artwork until measured, and exclude the entire stage plus a safety gap.
  useLayoutEffect(() => {
    if (!activeBorder || !frameRef.current || !stageRef.current) return
    const frame = frameRef.current
    const stage = stageRef.current
    const textNodes = [...frame.querySelectorAll<HTMLElement>('.interval-focus-prompt__identity, .interval-focus-prompt > strong, .interval-focus-feedback')]
    const dock = document.querySelector<HTMLElement>('.review-dock')
    const updateClip = (): void => {
      const outer = frame.getBoundingClientRect()
      const paper = stage.getBoundingClientRect()
      const left = paper.left - outer.left - 8
      const top = paper.top - outer.top - 8
      const right = paper.right - outer.left + 8
      const bottom = paper.bottom - outer.top + 8
      setBorderClip(`polygon(evenodd, 0px 0px, ${outer.width}px 0px, ${outer.width}px ${outer.height}px, 0px ${outer.height}px, 0px 0px, ${left}px ${top}px, ${right}px ${top}px, ${right}px ${bottom}px, ${left}px ${bottom}px, ${left}px ${top}px)`)
      const exclude = (rect: { left: number; top: number; right: number; bottom: number }, gap: number): string => {
        const l = rect.left - outer.left - gap, t = rect.top - outer.top - gap
        const r = rect.right - outer.left + gap, b = rect.bottom - outer.top + gap
        return `polygon(evenodd, 0px 0px, ${outer.width}px 0px, ${outer.width}px ${outer.height}px, 0px ${outer.height}px, 0px 0px, ${l}px ${t}px, ${r}px ${t}px, ${r}px ${b}px, ${l}px ${b}px, ${l}px ${t}px)`
      }
      const textRects = textNodes.map((node) => node.getBoundingClientRect())
      const textRect = {
        left: Math.min(...textRects.map((rect) => rect.left)), top: Math.min(...textRects.map((rect) => rect.top)),
        right: Math.max(...textRects.map((rect) => rect.right)), bottom: Math.max(...textRects.map((rect) => rect.bottom))
      }
      const dockRect = dock?.getBoundingClientRect()
      // Separate nested masks intersect safely even when exclusion rectangles
      // overlap. Multiple holes in one evenodd polygon would cancel each other.
      setForegroundLayout({
        textClip: exclude(textRect, 10),
        dockClip: dockRect ? exclude(dockRect, 12) : 'inset(0)',
        anchorStyle: {
          '--interval-stage-left': `${paper.left - outer.left}px`,
          '--interval-stage-right': `${paper.right - outer.left}px`,
          '--interval-stage-top': `${paper.top - outer.top}px`,
          '--interval-stage-bottom': `${paper.bottom - outer.top}px`,
          '--interval-anchor-right-inset': `${Math.max(outer.right - paper.right, dockRect ? outer.right - dockRect.left + 24 : 0)}px`
        } as CSSProperties
      })
    }
    updateClip()
    const observer = new ResizeObserver(updateClip)
    observer.observe(frame)
    observer.observe(stage)
    textNodes.forEach((node) => observer.observe(node))
    if (dock) observer.observe(dock)
    return () => observer.disconnect()
  }, [activeBorder, Boolean(practiceState)])

  useEffect(() => {
    runtime.setTransportReady(transportReady)
    const unsubscribe = midiRuntime.midiRouter.subscribe((event) => runtime.handleMidi(event))
    return unsubscribe
  }, [midiRuntime, runtime])

  useEffect(() => {
    runtime.setTransportReady(transportReady)
  }, [runtime, transportReady])

  useEffect(() => {
    if (inputBoundaryRef.current === inputBoundary) return
    inputBoundaryRef.current = inputBoundary
    runtime.resetInputState()
    runtime.setTransportReady(false)
    runtime.setTransportReady(transportReady)
  }, [inputBoundary, runtime, transportReady])

  useEffect(() => {
    if (snapshot.status === 'SESSION_COMPLETE') onSessionComplete()
  }, [onSessionComplete, snapshot.status])

  const earlyExit = usePracticeEarlyExit({
    open: showEarlyEnd,
    isPaused: () => runtime.snapshot.status === 'SUSPENDED',
    pause: () => runtime.pause(),
    resume: () => runtime.resume(),
    show: () => setShowEarlyEnd(true),
    hide: () => setShowEarlyEnd(false)
  })

  if (!practiceState) return <main className="persistence-loading"><h1>{t('preparing')}</h1></main>
  const page = presentLocalizedIntervalPractice(practiceState, t, music)
  const judgementState = snapshot.judgement?.state ?? { phase: 'READY' as const }
  const judgementPhase = judgementState.phase
  const paused = snapshot.status === 'SUSPENDED'
  const notationFeedback: MusicNotationFeedback = judgementPhase === 'SUCCESS'
    ? 'correct'
    : judgementPhase === 'WRONG_WAIT_RELEASE' ? 'wrong_note' : null
  const judgementMessage = paused
    ? !transportReady ? t(hasHadInput ? 'midiPaused' : 'midi:notReady') : t('paused')
    : judgementPhase === 'COLLECTING'
      ? t('receiving')
      : judgementPhase === 'WRONG_WAIT_RELEASE'
        ? t('wrongRelease')
        : judgementPhase === 'SUCCESS'
          ? judgementState.feedbackElapsed ? t('correctRelease') : t('correct')
          : ''
  const progressLabel = snapshot.questionCount === 'endless'
    ? t('progressEndless', { completed: snapshot.completedQuestions })
    : t('progressFixed', { completed: snapshot.completedQuestions, total: snapshot.questionCount })
  const requestEnd = earlyExit.request

  return (
    <div
      className={`interval-focus-frame ${paused ? 'is-paused' : ''}${activeBorder ? ' interval-blue-notebook' : ''}`}
      ref={frameRef}
      data-answer-hint={practiceState.settings.answerHint ? 'on' : 'off'}
    >
      {activeBorder ? <div aria-hidden="true" className="interval-notebook-border-clip" style={{ clipPath: borderClip }}><img alt="" className="interval-notebook-border" src={activeBorder} /></div> : null}
      {activeBorder ? (
        <div aria-hidden="true" className="interval-notebook-foreground-clip" style={{ ...foregroundLayout.anchorStyle, clipPath: borderClip }}>
          <div className="interval-notebook-text-safe" style={{ clipPath: foregroundLayout.textClip }}>
            <div className="interval-notebook-dock-safe" style={{ clipPath: foregroundLayout.dockClip }}>
              {(['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const).map((corner) => (
                <span className={`interval-notebook-anchor is-${corner}`} key={corner}><img alt="" src={activeBorder} /></span>
              ))}
            </div>
          </div>
        </div>
      ) : null}
      <header className="chord-focus-header interval-focus-header">
        <div className="chord-focus-header__left">
          <button aria-label={t('backPractice')} className="icon-button subtle" type="button" onClick={requestEnd}><Icon name="arrow-left" /></button>
          <div><small>PIANO FUNDAMENTALS</small><strong>{t('title')}</strong></div>
        </div>
        <div className="focus-actions">
          <MidiStatusButton compact />
          <button className="outline-action" disabled={paused && !transportReady} type="button" onClick={() => paused ? runtime.resume() : runtime.pause()}><Icon name={paused ? 'play' : 'pause'} /><span>{t(paused ? 'resume' : 'pause')}</span></button>
          <button className="outline-action" type="button" onClick={requestEnd}><Icon name="stop" /><span>{t('endEarly')}</span></button>
        </div>
      </header>
      <main className="interval-focus-content">
        <div className="interval-question-copy interval-focus-prompt">
          <div className="interval-focus-prompt__identity"><span>{page.intervalName}</span><small>{progressLabel}</small></div>
          <strong>{page.prompt}</strong>
          <span className={`interval-focus-feedback is-${paused ? 'paused' : judgementPhase === 'SUCCESS' ? 'success' : judgementPhase === 'WRONG_WAIT_RELEASE' ? 'danger' : 'neutral'}`} role="status" aria-live="polite">{paused ? null : judgementMessage}</span>
        </div>
        <section ref={stageRef} className={`interval-focus-stage has-${notationFeedback ?? 'neutral'}`} aria-label={t('notation')}>
          <NotationPaper keySignature="C" label={page.notation.ariaLabel} notes={page.notation.notes} staffMode="grand" feedback={notationFeedback} />
          <div className="interval-answer-caption">
            <span>{page.notation.answerLabel ?? page.rootLabel}</span>
          </div>
          {paused ? <div className="chord-pause-overlay interval-pause-overlay" role="status">
            <Icon name="pause" size={32} />
            <strong>{judgementMessage}</strong>
            {!transportReady && <MidiConnectAction />}
          </div> : null}
        </section>
      </main>
      {showEarlyEnd ? (
        <PracticeEarlyExitDialog moduleTitle={t('title')} completed={snapshot.completedQuestions} total={snapshot.questionCount ?? practiceState.settings.questionCount} icon={<Icon name="stop" />} onCancel={earlyExit.cancel} onSave={() => onRequestEnd()} onDiscard={() => onRequestEnd(false)} />
      ) : null}
    </div>
  )
}

function ChordModeSelectScreen({ onSelectMode, settingsReady }: { onSelectMode: (mode: ChordPracticeMode) => void; settingsReady: boolean }): JSX.Element {
  const { t } = useTranslation('chordPractice')
  const [helpOpen, setHelpOpen] = useState(false)
  return (
    <ProductFrame active="practice" onBack={() => navigate('practice')} title={t('title')}>
      <section className="hub-layout chord-mode-layout" aria-labelledby="chord-mode-title">
        <div className="hub-heading chord-mode-heading">
          <div>
            <span className="eyebrow">CHORD PRACTICE</span>
            <h1 id="chord-mode-title">{t('selectTitle')}</h1>
            <p>{t('selectHelp')}</p>
          </div>
          <button aria-label={t('helpOpen')} className="chord-help-button" type="button" onClick={() => setHelpOpen(true)}>?</button>
        </div>
        <div className="practice-module-grid chord-mode-grid">
          <button className="module-card chord-mode-card" disabled={!settingsReady} type="button" onClick={() => onSelectMode('sequential')}>
            <span className="module-card__icon"><Icon name="book" size={30} /></span>
            <span className="module-card__copy">
              <small><b>{t('recommended')}</b> {t('learning')}</small>
              <strong>{t('modes.sequential')}</strong>
              <em>{t('sequentialDescription')}</em>
              <i>{t('sequentialSuitable')}</i>
              <span>{t('sequentialPath')}</span>
            </span>
            <Icon name="chevron" />
          </button>
          <button className="module-card chord-mode-card" disabled={!settingsReady} type="button" onClick={() => onSelectMode('comprehensive')}>
            <span className="module-card__icon is-amber"><Icon name="grid" size={30} /></span>
            <span className="module-card__copy">
              <small>{t('review')}</small>
              <strong>{t('modes.comprehensive')}</strong>
              <em>{t('mixedDescription')}</em>
              <i>{t('mixedSuitable')}</i>
              <span>{t('mixedPath')}</span>
            </span>
            <Icon name="chevron" />
          </button>
        </div>
      </section>
      {helpOpen ? (
        <div className="chord-mode-help-backdrop" onClick={() => setHelpOpen(false)}>
          <section aria-labelledby="chord-mode-help-title" aria-modal="true" className="chord-mode-help" role="dialog" onClick={(event) => event.stopPropagation()}>
            <header><h2 id="chord-mode-help-title">{t('helpTitle')}</h2><button aria-label={t('helpClose')} className="icon-button subtle" type="button" onClick={() => setHelpOpen(false)}><Icon name="close" /></button></header>
            <div className="chord-mode-help__content">
              <article>
                <h3>{t('modes.sequential')}</h3>
                <p>{t('sequentialHelp')}</p>
                <dl>
                  <div><dt>{t('questionRange', { from: 10, to: 20 })}</dt><dd>{t('scope10')}</dd></div>
                  <div><dt>{t('questions', { count: 50 })}</dt><dd>{t('scope50')}</dd></div>
                  <div><dt>{t('questions', { count: 100 })}</dt><dd>{t('scope100')}</dd></div>
                  <div><dt>{t('endless')}</dt><dd>{t('scopeEndless')}</dd></div>
                </dl>
                <p>{t('balancedHelp')}</p>
              </article>
              <article>
                <h3>{t('modes.comprehensive')}</h3>
                <p>{t('mixedHelp')}</p>
                <p>{t('mixedHelpMore')}</p>
              </article>
            </div>
            <button className="primary-action" type="button" onClick={() => setHelpOpen(false)}>{t('understood')}</button>
          </section>
        </div>
      ) : null}
    </ProductFrame>
  )
}

const THEORY_TOOLS = [
  { id: 'chord', title: '和弦查询', detail: '查看规范和弦名称与完整理论构成音', screen: 'chord-query-tool' },
  { id: 'interval', title: '音程查询', detail: '识别两个音之间的音程', screen: 'interval-query-tool' },
  { id: 'scale', title: '自然大调音阶与调号', detail: '查看自然大调音阶与五线谱调号', screen: 'scale-key-signature-tool' }
] as const

/** Decorative staff fragments, independent of the interactive notation renderer. */
function ToolMotif({ kind }: { kind: typeof THEORY_TOOLS[number]['id'] }): JSX.Element {
  const positions = kind === 'chord' ? [[80, 49], [80, 39], [80, 29]] : [[56, 44], [106, 24]]
  return (
    <svg className="tool-motif" aria-hidden="true" viewBox="0 -7 160 82" fill="currentColor">
      <path d="M3 14h154M3 24h154M3 34h154M3 44h154M3 54h154" stroke="currentColor" opacity=".35" />
      {kind === 'scale' ? (
        <g transform="translate(58 14)">
          {[0, 15, -5].map((dy, n) => (
            <g key={dy} transform={`translate(${n * 22} ${dy})`}>
              <path d="M-3.5-11V13M3.5-13V11" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <path d="M-7-3l14-5v4L-7 1zm0 8 14-5v4l-14 5z" />
            </g>
          ))}
        </g>
      ) : positions.map(([x, y]) => <ellipse key={y} transform={`rotate(-19 ${x} ${y})`} cx={x} cy={y} rx="7.3" ry="4.45" />)}
    </svg>
  )
}

function ToolsHubScreen({ theme }: { theme: ThemeDefinition }): JSX.Element {
  const { t } = useTranslation('tools')
  const toolsVisual = theme.capabilities.toolsVisual
  const composedTools = toolsVisual.kind === 'hero-cards' ? toolsVisual : null
  const toolCards = THEORY_TOOLS.map((tool) => (
    <button
      className={`tool-card is-interactive${composedTools ? ` themed-tool-card is-${tool.id}` : ''}`}
      key={tool.id}
      type="button"
      onClick={() => navigate(tool.screen)}
    >
      {composedTools
        ? <span className="tool-card__icon"><Icon name="tools" size={27} /></span>
        : <span className={`tool-card__staff is-${tool.id}`}><ToolMotif kind={tool.id} /></span>}
      <span className="tool-card__copy"><strong>{t(`${tool.id}Title`)}</strong><small>{t(`${tool.id}Detail`)}</small></span>
      {composedTools ? (
        <span className="themed-tool-card__art" aria-hidden="true">
          <img src={composedTools.assets[tool.id]} alt="" />
        </span>
      ) : null}
      {composedTools ? <em>{t('openTool')} <Icon name="chevron" size={15} /></em> : <Icon name="chevron" size={22} />}
    </button>
  ))

  return (
    <ProductFrame active="tools" className={composedTools?.frameClassName} title={t('title')}>
      <section className={`hub-layout tools-hub${composedTools ? ' themed-tools-hub' : ''}`} aria-labelledby="tools-hub-title">
        {composedTools ? (
          <>
            <div className="themed-tools-hero" aria-hidden="true">
              <img src={composedTools.assets.hero} alt="" />
              <span>低音，也能让音乐更有重量。</span>
            </div>
            <div className="themed-tools-panel">
              <div className="themed-tools-heading">
                <span className="eyebrow">THEORY REFERENCE</span>
                <h1 id="tools-hub-title">{t('shortHeading')}</h1>
                <p>{t('panelDescription')}</p>
              </div>
              <div className="tool-card-grid themed-tool-card-grid">{toolCards}</div>
            </div>
          </>
        ) : (
          <>
            <div className="hub-heading">
              <span className="eyebrow">THEORY REFERENCE</span>
              <h1 id="tools-hub-title">{t('heading')}</h1>
              <p>{t('description')}</p>
            </div>
            <div className="tool-card-grid">{toolCards}</div>
          </>
        )}
      </section>
    </ProductFrame>
  )
}

function ScaleNoteToken({ value }: { value: string }): JSX.Element {
  const letter = value.slice(0, 1)
  const accidental = value.slice(1)
  return (
    <span className="scale-note-token">
      <span>{letter}</span>
      {accidental ? <span className="scale-note-token__accidental">{accidental}</span> : null}
    </span>
  )
}

type ChordAccidentalGlyphName = 'natural' | 'flat' | 'sharp' | 'double-flat' | 'double-sharp'

function parseChordAccidentalGroup(value: string): ChordAccidentalGlyphName[] {
  const glyphs: ChordAccidentalGlyphName[] = []
  for (const symbol of Array.from(value)) {
    if (symbol === '♮') glyphs.push('natural')
    if (symbol === '♭') glyphs.push('flat')
    if (symbol === '♯') glyphs.push('sharp')
    if (symbol === '𝄫') glyphs.push('double-flat')
    if (symbol === '𝄪') glyphs.push('double-sharp')
  }
  return glyphs
}

function ChordAccidentalGlyph({ name }: { name: ChordAccidentalGlyphName }): JSX.Element {
  if (name === 'flat') {
    return (
      <svg className="chord-accidental-glyph" data-accidental="flat" viewBox="0 0 12 28">
        <path d="M3.1 1.5v22.7c1.9-5.9 7.2-7.2 7.2-3.3 0 3-3 5.2-7.2 6" />
      </svg>
    )
  }
  if (name === 'sharp') {
    return (
      <svg className="chord-accidental-glyph" data-accidental="sharp" viewBox="0 0 15 28">
        <path d="M5.1 2.2v23.6M10.2.9v23.6M1.5 10.1l12-2.4M1.5 19.1l12-2.4" />
      </svg>
    )
  }
  if (name === 'natural') {
    return (
      <svg className="chord-accidental-glyph" data-accidental="natural" viewBox="0 0 14 28">
        <path d="M3.5 2.1v20.7M10.5 5.2v20.7M3.5 11l7-2.4M3.5 19.5l7-2.4" />
      </svg>
    )
  }
  if (name === 'double-flat') {
    return (
      <svg className="chord-accidental-glyph" data-accidental="double-flat" viewBox="0 0 21 28">
        <path d="M3 1.5v22.7c1.9-5.9 7.1-7.2 7.1-3.3 0 3-3 5.2-7.1 6M11.2 1.5v22.7c1.9-5.9 7.1-7.2 7.1-3.3 0 3-3 5.2-7.1 6" />
      </svg>
    )
  }
  return (
    <svg className="chord-accidental-glyph" data-accidental="double-sharp" viewBox="0 0 18 20">
      <path className="chord-accidental-glyph__fill" d="M1.7 2.4h4L9 6.2l3.3-3.8h4v4L12.4 10l3.9 3.6v4h-4L9 13.8l-3.3 3.8h-4v-4L5.6 10 1.7 6.4z" />
    </svg>
  )
}

function ChordAccidentalGroup({ value, className = '' }: { value: string; className?: string }): JSX.Element | null {
  const glyphs = parseChordAccidentalGroup(value)
  if (glyphs.length === 0) return null
  return (
    <span aria-hidden="true" className={`chord-accidental-group ${className}`.trim()} data-accidental-group={value}>
      {glyphs.map((name, index) => <ChordAccidentalGlyph key={`${name}-${index}`} name={name} />)}
    </span>
  )
}

function ChordSymbol({ letter, accidental, suffix, label }: { letter: string; accidental: string; suffix: string; label: string }): JSX.Element {
  return (
    <span aria-label={label} className="chord-symbol" role="text">
      <span aria-hidden="true" className="chord-symbol__letter">{letter}</span>
      <ChordAccidentalGroup className="chord-symbol__accidental" value={accidental} />
      {suffix ? <span aria-hidden="true" className="chord-symbol__suffix">{suffix}</span> : null}
    </span>
  )
}

function ChordTheoreticalNoteToken({ letter, accidental, label }: { letter: string; accidental: string; label: string }): JSX.Element {
  return (
    <span aria-label={label} className="chord-theoretical-note-token" role="text">
      <span aria-hidden="true" className="chord-theoretical-note-token__letter">{letter}</span>
      <ChordAccidentalGroup className="chord-theoretical-note-token__accidental" value={accidental} />
    </span>
  )
}

function ToolDetailShell({
  ariaLabelledby,
  className,
  details,
  heading,
  headingClassName,
  heroArtwork,
  heroKind = 'chord-query',
  notation,
  primaryResult,
  query,
  visual
}: {
  ariaLabelledby: string
  className?: string
  details?: ReactNode
  heading: ReactNode
  headingClassName?: string
  heroArtwork?: string
  heroKind?: 'chord-query' | 'complete-ryo'
  notation?: ReactNode
  primaryResult: ReactNode
  query: ReactNode
  visual: ThemeDefinition['capabilities']['toolDetailVisual']
}): JSX.Element {
  const decoratedReference = visual.kind === 'decorated-reference' ? visual : null
  const decorationStyle = decoratedReference
    ? { backgroundImage: `url("${decoratedReference.assets.decorations}")` }
    : undefined
  const environmentStyle = decoratedReference
    ? { backgroundImage: `url("${decoratedReference.assets.background}")` }
    : undefined

  return (
    <section
      aria-labelledby={ariaLabelledby}
      className={`tool-detail-shell is-${visual.kind}${className ? ` ${className}` : ''}`}
      data-tool-detail-visual={visual.kind}
    >
      {decoratedReference ? (
        <>
          <div
            aria-hidden="true"
            className="tool-detail-environment"
            data-tool-detail-asset="background"
            style={environmentStyle}
          />
          <div aria-hidden="true" className="tool-detail-artwork">
            {heroArtwork ? (
              heroKind === 'complete-ryo' ? (
                <img
                  alt=""
                  className="tool-detail-artwork__complete-ryo"
                  data-tool-detail-asset="complete-ryo"
                  src={heroArtwork}
                />
              ) : (
                <img
                  alt=""
                  className="tool-detail-artwork__chord-query-hero"
                  data-tool-detail-asset="chord-query-hero"
                  src={heroArtwork}
                />
              )
            ) : null}
            <span className="tool-detail-decoration is-tape" data-tool-detail-asset="decoration" style={decorationStyle} />
            <span className="tool-detail-decoration is-stars" data-tool-detail-asset="decoration" style={decorationStyle} />
            <span className="tool-detail-decoration is-note" data-tool-detail-asset="decoration" style={decorationStyle} />
            <span className="tool-detail-decoration is-bass" data-tool-detail-asset="decoration" style={decorationStyle} />
            <span className="tool-detail-decoration is-cat" data-tool-detail-asset="decoration" style={decorationStyle} />
            <span className="tool-detail-decoration is-arrow" data-tool-detail-asset="decoration" style={decorationStyle} />
            <span className="tool-detail-decoration is-result-tape" data-tool-detail-asset="decoration" style={decorationStyle} />
          </div>
        </>
      ) : null}
      <div className={`tool-detail-top${headingClassName ? ` ${headingClassName}` : ''}`}>
        <header className="tool-detail-heading-band">
          <div className="tool-detail-heading">{heading}</div>
        </header>
        <div className="tool-detail-query-panel">
          <div className="tool-detail-query">{query}</div>
        </div>
      </div>
      <div className="tool-detail-primary-result">{primaryResult}</div>
      {notation ? <div className="tool-detail-notation">{notation}</div> : null}
      {details ? <div className="tool-detail-details">{details}</div> : null}
    </section>
  )
}

function ChordQueryToolScreen({ theme }: { theme: ThemeDefinition }): JSX.Element {
  const { t } = useTranslation('theoryQuery')
  const [noteLetter, setNoteLetter] = useState<ChordQueryNoteLetter>('C')
  const [accidental, setAccidental] = useState<ChordQueryInputAccidental>(0)
  const [chordType, setChordType] = useState<ChordQueryTypeId>('major')
  const root = useMemo(() => ({ letter: noteLetter, accidental }), [noteLetter, accidental])
  const result = useMemo(() => getChordQueryResult(root, chordType), [root, chordType])
  const toolDetailVisual = theme.capabilities.toolDetailVisual
  const decoratedReference = toolDetailVisual.kind === 'decorated-reference' ? toolDetailVisual : null

  return (
    <ProductFrame active="tools" className={decoratedReference?.frameClassName} onBack={() => navigate('tools')} title={t('chord.title')}>
      <ToolDetailShell
        ariaLabelledby="chord-query-title"
        className="chord-query-layout"
        headingClassName="chord-query-header"
        heroArtwork={decoratedReference?.artwork.chordQueryHero}
        visual={toolDetailVisual}
        heading={(
          <div>
            <span className="eyebrow">{t('chord.reference')}</span>
            <h1 id="chord-query-title">{t('chord.title')}</h1>
            <p>{t('chord.description')}</p>
          </div>
        )}
        query={(
          <div className="chord-query-selectors" aria-label={t('chord.conditions')}>
            <label>
              <span>{t('noteName')}</span>
              <span className="setting-select-wrap">
                <select className="setting-select" value={noteLetter} onChange={(event) => setNoteLetter(event.target.value as ChordQueryNoteLetter)}>
                  {CHORD_QUERY_NOTE_LETTERS.map((letter) => <option key={letter} value={letter}>{letter}</option>)}
                </select>
                <Icon name="chevron-down" size={17} />
              </span>
            </label>
            <label>
              <span>{t('accidental')}</span>
              <span className="setting-select-wrap">
                <select className="setting-select" value={accidental} onChange={(event) => setAccidental(Number(event.target.value) as ChordQueryInputAccidental)}>
                  {CHORD_QUERY_INPUT_ACCIDENTALS.map((option) => <option aria-label={presentQueryAccidental(option.value, t)} key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                <Icon name="chevron-down" size={17} />
              </span>
            </label>
            <label>
              <span>{t('chord.type')}</span>
              <span className="setting-select-wrap">
                <select className="setting-select" value={chordType} onChange={(event) => setChordType(event.target.value as ChordQueryTypeId)}>
                  {CHORD_QUERY_TYPE_GROUPS.map((group) => (
                    <optgroup key={group.id} label={t(`chord.groups.${group.id}`)}>
                      {group.types.map((option) => <option key={option.id} value={option.id}>{presentChordTypeOption(option, t)}</option>)}
                    </optgroup>
                  ))}
                </select>
                <Icon name="chevron-down" size={17} />
              </span>
            </label>
          </div>
        )}
        primaryResult={(
          <article className="chord-query-card chord-query-answer" aria-label={t('chord.result', { chordName: result.symbol })}>
          <div className="chord-query-identity">
            <span className="eyebrow">{t('chord.symbol')}</span>
            <h2>
              <ChordSymbol
                accidental={result.rootLabel.slice(1)}
                label={result.symbol}
                letter={result.root.letter}
                suffix={result.type.suffix}
              />
            </h2>
            <p>
              <ChordTheoreticalNoteToken accidental={result.rootLabel.slice(1)} label={result.rootLabel} letter={result.root.letter} />
              <span>{t(`chord.types.${result.type.id}`)}</span>
            </p>
          </div>
          <div className="chord-query-composition">
            <span className="eyebrow">{t('chord.tones')}</span>
            <p aria-label={t('chord.composition', { root: result.rootLabel, chordName: t(`chord.types.${result.type.id}`) })}>
              {result.pitches.map((pitch, index) => (
                <span className="chord-query-note-item" key={`${pitch.label}-${pitch.degree}`}>
                  {index > 0 ? <span aria-hidden="true" className="chord-query-note-separator">·</span> : null}
                  <ChordTheoreticalNoteToken accidental={pitch.accidental} label={pitch.label} letter={pitch.letter} />
                </span>
              ))}
            </p>
          </div>
          </article>
        )}
      />
    </ProductFrame>
  )
}

function ScaleKeySignatureToolScreen({ theme }: { theme: ThemeDefinition }): JSX.Element {
  const { t } = useTranslation('theoryQuery')
  const [root, setRoot] = useState<MajorKeyId>('C')
  const [scaleType, setScaleType] = useState<ScaleTypeId>('naturalMajor')
  const result = useMemo(() => getNaturalMajorToolResult(root), [root])
  const keyName = t('scale.scaleTitle', { tonic: result.tonicLabel })
  const toolDetailVisual = theme.capabilities.toolDetailVisual
  const decoratedReference = toolDetailVisual.kind === 'decorated-reference' ? toolDetailVisual : null

  return (
    <ProductFrame active="tools" className={decoratedReference?.frameClassName} onBack={() => navigate('tools')} title={t('scale.title')}>
      <ToolDetailShell
        ariaLabelledby="scale-tool-title"
        className="scale-tool-layout"
        headingClassName="scale-tool-header"
        heroArtwork={decoratedReference?.artwork.sharedCompleteRyo}
        heroKind="complete-ryo"
        visual={toolDetailVisual}
        heading={(
          <div>
            <span className="eyebrow">{t('scale.reference')}</span>
            <h1 id="scale-tool-title">{t('scale.title')}</h1>
            <p>{t('scale.description')}</p>
          </div>
        )}
        query={(
          <div className="scale-tool-selectors" aria-label={t('scale.conditions')}>
            <label>
              <span>{t('scale.tonic')}</span>
              <span className="setting-select-wrap">
                <select className="setting-select" value={root} onChange={(event) => setRoot(event.target.value as MajorKeyId)}>
                  {NATURAL_MAJOR_TOOL_ROOT_IDS.map((keyId) => (
                    <option key={keyId} value={keyId}>{formatScaleToolNoteName(keyId)}</option>
                  ))}
                </select>
                <Icon name="chevron-down" size={17} />
              </span>
            </label>
            <label>
              <span>{t('scale.type')}</span>
              <span className="setting-select-wrap">
                <select className="setting-select" value={scaleType} onChange={(event) => setScaleType(event.target.value as ScaleTypeId)}>
                  {AVAILABLE_SCALE_TYPE_OPTIONS.map((option) => (
                    <option key={option.id} value={option.id}>{t('scale.major')}</option>
                  ))}
                </select>
                <Icon name="chevron-down" size={17} />
              </span>
            </label>
          </div>
        )}
        primaryResult={(
          <div className="scale-tool-results">
          <article className="scale-tool-card scale-tool-scale-card">
            <div className="scale-tool-scale-content">
              <h2><ScaleNoteToken value={result.tonicLabel} /> <span>{t('scale.major')}</span></h2>
              <span className="eyebrow scale-tool-section-label">{t('scale.composition')}</span>
              <p className="scale-tool-note-sequence" aria-label={t('scale.compositionLabel', { keyName })}>
                {result.notes.ascending.map((note, index) => (
                  <span className="scale-tool-sequence-item" key={`${note}-${index}`}>
                    {index > 0 ? <span aria-hidden="true" className="scale-tool-note-separator">·</span> : null}
                    <ScaleNoteToken value={note} />
                  </span>
                ))}
              </p>
            </div>
            <div className="scale-tool-relative-section">
              <span className="eyebrow scale-tool-section-label">{t('scale.relatedKeys')}</span>
              <small>{t('scale.relativeMinor')}</small>
              <strong><ScaleNoteToken value={result.relativeMinorTonicLabel} /> <span>{t('scale.minor')}</span></strong>
            </div>
          </article>

          <article className="scale-tool-card scale-tool-signature-card">
            <div className="scale-tool-card-heading">
              <span className="eyebrow">{t('scale.signatureEyebrow')}</span>
              <h2>{t('scale.signature')}</h2>
            </div>
            <div className="scale-key-signature-paper">
              <MusicStaffRenderer
                ariaLabel={t('scale.signatureLabel', { keyName })}
                feedback={null}
                keySignature={result.keySignatureId}
                notes={[]}
                staffMode="grand"
              />
            </div>
          </article>
          </div>
        )}
      />
    </ProductFrame>
  )
}

function IntervalPitchToken({ pitch }: { pitch: IntervalQueryWrittenPitch }): JSX.Element {
  const accidental = formatIntervalAccidental(pitch.accidental)
  const label = `${pitch.letter}${accidental}${pitch.octave}`
  return (
    <span aria-label={label} className="interval-query-pitch-token" role="text">
      <span aria-hidden="true" className="interval-query-pitch-token__letter">{pitch.letter}</span>
      <ChordAccidentalGroup className="interval-query-pitch-token__accidental" value={accidental} />
      <span aria-hidden="true" className="interval-query-pitch-token__octave">{pitch.octave}</span>
    </span>
  )
}

function IntervalPitchSelector({
  label,
  pitch,
  onLetterChange,
  onAccidentalChange,
  onOctaveChange
}: {
  label: string
  pitch: IntervalQueryWrittenPitch
  onLetterChange: (value: IntervalQueryLetter) => void
  onAccidentalChange: (value: IntervalQueryVisibleAccidental) => void
  onOctaveChange: (value: IntervalQueryOctave) => void
}): JSX.Element {
  const { t } = useTranslation('theoryQuery')
  return (
    <fieldset className="interval-query-selector-group">
      <legend>{label}</legend>
      <label>
        <span>{t('noteName')}</span>
        <span className="setting-select-wrap">
          <select className="setting-select" value={pitch.letter} onChange={(event) => onLetterChange(event.target.value as IntervalQueryLetter)}>
            {INTERVAL_QUERY_LETTERS.map((letter) => <option key={letter} value={letter}>{letter}</option>)}
          </select>
          <Icon name="chevron-down" size={17} />
        </span>
      </label>
      <label>
        <span>{t('accidental')}</span>
        <span className="setting-select-wrap">
          <select aria-label={t('interval.pitchAccidental', { pitch: label })} className="setting-select" value={pitch.accidental} onChange={(event) => onAccidentalChange(Number(event.target.value) as IntervalQueryVisibleAccidental)}>
            {INTERVAL_QUERY_VISIBLE_ACCIDENTALS.map((option) => <option aria-label={presentQueryAccidental(option.value, t)} key={option.value} value={option.value}>{option.selectorLabel}</option>)}
          </select>
          <Icon name="chevron-down" size={17} />
        </span>
      </label>
      <label>
        <span>{t('octave')}</span>
        <span className="setting-select-wrap">
          <select className="setting-select" value={pitch.octave} onChange={(event) => onOctaveChange(Number(event.target.value) as IntervalQueryOctave)}>
            {INTERVAL_QUERY_OCTAVES.map((octave) => <option key={octave} value={octave}>{octave}</option>)}
          </select>
          <Icon name="chevron-down" size={17} />
        </span>
      </label>
    </fieldset>
  )
}

function IntervalQueryToolScreen({ theme }: { theme: ThemeDefinition }): JSX.Element {
  const { t, i18n } = useTranslation('theoryQuery')
  const [startLetter, setStartLetter] = useState<IntervalQueryLetter>('C')
  const [startAccidental, setStartAccidental] = useState<IntervalQueryVisibleAccidental>(0)
  const [startOctave, setStartOctave] = useState<IntervalQueryOctave>(4)
  const [targetLetter, setTargetLetter] = useState<IntervalQueryLetter>('G')
  const [targetAccidental, setTargetAccidental] = useState<IntervalQueryVisibleAccidental>(0)
  const [targetOctave, setTargetOctave] = useState<IntervalQueryOctave>(4)
  const start = useMemo(() => ({ letter: startLetter, accidental: startAccidental, octave: startOctave }), [startAccidental, startLetter, startOctave])
  const target = useMemo(() => ({ letter: targetLetter, accidental: targetAccidental, octave: targetOctave }), [targetAccidental, targetLetter, targetOctave])
  const result = useMemo(() => getIntervalQueryResult(start, target), [start, target])
  const display = presentIntervalQuery(result, t, i18n.language)
  const toolDetailVisual = theme.capabilities.toolDetailVisual
  const decoratedReference = toolDetailVisual.kind === 'decorated-reference' ? toolDetailVisual : null

  return (
    <ProductFrame active="tools" className={decoratedReference?.frameClassName} onBack={() => navigate('tools')} title={t('interval.title')}>
      <ToolDetailShell
        ariaLabelledby="interval-query-title"
        className="interval-query-layout"
        headingClassName="interval-query-header"
        heroArtwork={decoratedReference?.artwork.sharedCompleteRyo}
        heroKind="complete-ryo"
        visual={toolDetailVisual}
        heading={(
          <div className="interval-query-heading">
            <span className="eyebrow">{t('interval.reference')}</span>
            <h1 id="interval-query-title">{t('interval.title')}</h1>
            <p>{t('interval.description')}</p>
          </div>
        )}
        query={(
          <div className="interval-query-selectors" aria-label={t('interval.conditions')}>
            <IntervalPitchSelector
              label={t('interval.start')}
              onAccidentalChange={setStartAccidental}
              onLetterChange={setStartLetter}
              onOctaveChange={setStartOctave}
              pitch={start}
            />
            <span aria-hidden="true" className="interval-query-selector-arrow">→</span>
            <IntervalPitchSelector
              label={t('interval.target')}
              onAccidentalChange={setTargetAccidental}
              onLetterChange={setTargetLetter}
              onOctaveChange={setTargetOctave}
              pitch={target}
            />
          </div>
        )}
        primaryResult={(
          <div className="interval-query-results">
            <article className="interval-query-card interval-query-answer" aria-label={t('interval.result', { intervalName: display.displayName })}>
              <div className="interval-query-identity">
                <span className="eyebrow">{t('interval.resultEyebrow')}</span>
                <h2>{display.displayName}</h2>
                <div className="interval-query-pitch-pair">
                  <IntervalPitchToken pitch={result.start} />
                  <span aria-hidden="true" className="interval-query-pitch-arrow">→</span>
                  <IntervalPitchToken pitch={result.target} />
                  {display.relationship ? <em>{display.relationship}</em> : null}
                </div>
              </div>
              <div className="interval-query-facts">
                <span className="eyebrow">{t('interval.facts')}</span>
                <dl>
                  <div><dt>{t('interval.direction')}</dt><dd>{display.direction}</dd></div>
                  <div><dt>{t('interval.degree')}</dt><dd>{display.degree}</dd></div>
                  <div><dt>{t('interval.quality')}</dt><dd>{display.quality}</dd></div>
                  <div><dt>{t('interval.semitones')}</dt><dd>{result.semitoneDistance}</dd></div>
                </dl>
              </div>
            </article>

            <article className="interval-query-card interval-query-references">
              <header>
                <div>
                  <span className="eyebrow">{t('interval.referenceEyebrow')}</span>
                  <h2>{t('interval.references')}</h2>
                </div>
                <p>{t('interval.referenceHelp', { count: result.semitoneDistance })}</p>
              </header>
              <div className="interval-query-reference-list">
                {result.enharmonicReferences.map((reference) => (
                  <div className={reference.isCurrent ? 'is-current' : ''} key={reference.intervalNumber}>
                    <span>{presentIntervalName(reference.intervalNumber, reference.semitoneDistance, t, i18n.language).name}</span>
                    <small>{t('interval.semitoneCount', { count: reference.semitoneDistance })}</small>
                    {reference.isCurrent ? <em>{t('interval.current')}</em> : <i aria-hidden="true" />}
                  </div>
                ))}
              </div>
            </article>
          </div>
        )}
      />
    </ProductFrame>
  )
}

function ChordGroupBadge({
  label,
  state
}: {
  label: string
  state: 'active' | 'completed' | 'wrong' | 'secondary'
}): JSX.Element {
  const { t } = useTranslation('chordPractice')
  const stateLabel = t(`group.${state}`)
  return (
    <div className={`chord-group-badge is-${state}`}>
      <span>{label}</span>
      <strong>
        {state === 'completed' ? <Icon name="check" size={16} /> : null}
        {state === 'wrong' ? <Icon name="close" size={16} /> : null}
        {stateLabel}
      </strong>
    </div>
  )
}

function ChordSettingsDrawer({
  chordSettings,
  mode,
  onClose,
  onChordSettingsChange,
  onQuestionCountChange,
  questionCount
}: {
  chordSettings: ChordSettings
  mode: ChordPracticeMode
  onClose: () => void
  onChordSettingsChange: (changes: Partial<Pick<ChordSettings, 'sequentialKey' | 'showChordTones'>>) => void
  onQuestionCountChange: (value: ChordQuestionCount) => void
  questionCount: ChordQuestionCount
}): JSX.Element {
  const { t } = useTranslation('chordPractice')
  const options: readonly { label: string; value: ChordQuestionCount }[] = [
    { label: '10', value: 10 },
    { label: '20', value: 20 },
    { label: '50', value: 50 },
    { label: '100', value: 100 },
    { label: t('endless'), value: 'endless' }
  ]
  const keyIndex = CHORD_SEQUENTIAL_MAJOR_KEY_IDS.indexOf(chordSettings.sequentialKey)
  const selectAdjacentKey = (offset: -1 | 1): void => {
    const nextIndex = (keyIndex + offset + CHORD_SEQUENTIAL_MAJOR_KEY_IDS.length) % CHORD_SEQUENTIAL_MAJOR_KEY_IDS.length
    onChordSettingsChange({ sequentialKey: CHORD_SEQUENTIAL_MAJOR_KEY_IDS[nextIndex] })
  }
  return (
    <div className="chord-drawer-backdrop" onClick={onClose}>
      <aside
        aria-labelledby="chord-settings-title"
        aria-modal="true"
        className="chord-settings-drawer"
        role="dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="chord-settings-drawer__header">
          <div><span className="eyebrow">{t('settings')}</span><h2 id="chord-settings-title">{t('title')}</h2></div>
          <button aria-label={t('closeSettings')} className="icon-button subtle" type="button" onClick={onClose}><Icon name="close" /></button>
        </div>
        {mode === 'sequential' ? (
          <section className="chord-settings-section">
            <div className="group-title"><span>{t('currentKey')}</span><small>{t('nextSession')}</small></div>
            <div className="chord-key-stepper">
              <button aria-label={t('previousKey')} type="button" onClick={() => selectAdjacentKey(-1)}>‹</button>
              <select
                aria-label={t('selectKey')}
                value={chordSettings.sequentialKey}
                onChange={(event) => onChordSettingsChange({ sequentialKey: event.target.value as ChordSequentialMajorKeyId })}
              >
                {CHORD_SEQUENTIAL_MAJOR_KEY_IDS.map((keyId) => <option key={keyId} value={keyId}>{presentChordKey(keyId, t)}</option>)}
              </select>
              <button aria-label={t('nextKey')} type="button" onClick={() => selectAdjacentKey(1)}>›</button>
            </div>
          </section>
        ) : null}
        <section className="chord-settings-section">
          <div className="group-title"><span>{t('questionCount')}</span><small>{t('countHelp')}</small></div>
          <div className="chord-question-count" role="group" aria-label={t('countAria')}>
            {options.map((option) => (
              <button
                className={questionCount === option.value ? 'is-active' : ''}
                key={option.value}
                type="button"
                onClick={() => onQuestionCountChange(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </section>
        <section className="chord-settings-section chord-tone-setting">
          <div className="group-title"><span>{t('showTones')}</span><small>{t('tonesHelp')}</small></div>
          <button
            aria-label={t(chordSettings.showChordTones ? 'tonesOn' : 'tonesOff')}
            className={`mock-switch ${chordSettings.showChordTones ? 'is-on' : ''}`}
            type="button"
            onClick={() => onChordSettingsChange({ showChordTones: !chordSettings.showChordTones })}
          >
            <small>{chordSettings.showChordTones ? 'On' : 'Off'}</small><i />
          </button>
        </section>
        <section className="chord-settings-section chord-settings-summary">
          <div className="group-title"><span>{t('training')}</span><small>{mode === 'sequential' ? presentChordKey(chordSettings.sequentialKey, t) : t('fullRange')}</small></div>
          <div><Icon name="check" size={18} /><span>{t(mode === 'sequential' ? 'countScope' : 'triadsSevenths')}</span></div>
          <div><Icon name="check" size={18} /><span>{t(mode === 'sequential' ? 'balanced' : 'allInversions')}</span></div>
          <div><Icon name="check" size={18} /><span>{t('randomRegister')}</span></div>
          <div><Icon name="check" size={18} /><span>{t('phaseOrder')}</span></div>
        </section>
        <small className="chord-settings-note">{t('settingsNote')}</small>
      </aside>
    </div>
  )
}

function SightSettingsRows({
  onSettingsChange,
  settings
}: {
  onSettingsChange: (changes: Partial<SightReadingSettings>) => void
  settings: SightReadingSettings
}): JSX.Element {
  const { t } = useTranslation('sightReading')
  const answerTimeLimitSeconds = getSightReadingAnswerTimeoutMs(settings) / 1000
  return (
    <>
      <SettingRow
        description={t('staffHelp')}
        icon="book"
        title={t('defaultStaff')}
        action={<SettingSelect
          ariaLabel={t('defaultStaff')}
          value={settings.staffMode}
          onChange={(staffMode: SightReadingStaffMode) => onSettingsChange({ staffMode })}
          options={[
            { value: 'treble', label: t('staffs.treble') },
            { value: 'bass', label: t('staffs.bass') },
            { value: 'grand', label: t('staffs.grand') }
          ]}
        />}
      />
      <SettingRow
        description={t('keyHelp')}
        icon="book"
        title={t('key')}
        action={<SettingSelect
          ariaLabel={t('key')}
          value={settings.keySignature}
          onChange={(keySignature: MajorKeyId) => onSettingsChange({ keySignature })}
          options={MAJOR_KEY_DISPLAY_SIGNATURES.map((key) => ({ value: key.id, label: presentSightKey(key.id, t) }))}
        />}
      />
      <SettingRow
        description={t('noteCountHelp')}
        icon="book"
        title={t('noteCount')}
        action={<SettingSelect
          ariaLabel={t('noteCount')}
          value={settings.noteMode}
          onChange={(noteMode: SightReadingNoteMode) => onSettingsChange({ noteMode })}
          options={[
            { value: 'single', label: t('modes.single') },
            { value: 'double', label: t('modes.double') }
          ]}
        />}
      />
      <SettingRow
        description={t('notePoolHelp')}
        icon="chart"
        title={t('notePool')}
        action={settings.noteMode === 'double'
          ? <strong>{t('doublePool')}</strong>
          : <SettingSelect
              ariaLabel={t('notePool')}
              value={settings.notePoolMode}
              onChange={(notePoolMode: SightReadingNotePoolMode) => onSettingsChange({ notePoolMode })}
              options={[
                { value: 'diatonic', label: t('pools.diatonic') },
                { value: 'chromatic', label: t('pools.chromatic') }
              ]}
            />}
      />
      <SettingRow
        description={t('questionCountHelp')}
        icon="chart"
        title={t('defaultQuestionCount')}
        action={<SettingSelect
          ariaLabel={t('defaultQuestionCount')}
          value={String(settings.questionCount)}
          onChange={(value: string) => onSettingsChange({ questionCount: Number(value) as SightReadingQuestionCount })}
          options={[10, 20, 50, 100].map((value) => ({ value: String(value), label: String(value) }))}
        />}
      />
      <SettingRow description={t('timeHelp', { count: answerTimeLimitSeconds })} icon="clock" title={t('timeLimit')} action={<strong>{t('seconds', { count: answerTimeLimitSeconds })}</strong>} />
      <SettingRow
        description={t(settings.noteNameVisible ? 'namesVisibleHelp' : 'namesHiddenHelp')}
        icon="info"
        title={t('noteNames')}
        action={(
          <button
            aria-label={t(settings.noteNameVisible ? 'namesVisible' : 'namesHidden')}
            className={`mock-switch ${settings.noteNameVisible ? 'is-on' : ''}`}
            type="button"
            onClick={() => onSettingsChange({ noteNameVisible: !settings.noteNameVisible })}
          >
            <small>{settings.noteNameVisible ? 'On' : 'Off'}</small><i />
          </button>
        )}
      />
    </>
  )
}

function SightSettingsDrawer({
  onClose,
  onSettingsChange,
  settings
}: {
  onClose: () => void
  onSettingsChange: (changes: Partial<SightReadingSettings>) => void
  settings: SightReadingSettings
}): JSX.Element {
  const { t } = useTranslation('sightReading')
  return (
    <div className="module-settings-backdrop" onClick={onClose}>
      <aside aria-labelledby="sight-settings-title" aria-modal="true" className="module-settings-drawer" role="dialog" onClick={(event) => event.stopPropagation()}>
        <div className="module-settings-drawer__header">
          <div><span className="eyebrow">{t('nextSession')}</span><h2 id="sight-settings-title">{t('settings')}</h2></div>
          <button aria-label={t('closeSettings')} className="icon-button subtle" type="button" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="module-settings-rows settings-group--sight">
          <SightSettingsRows onSettingsChange={onSettingsChange} settings={settings} />
        </div>
      </aside>
    </div>
  )
}

function toChordWrittenPitches(question: ChordPracticeQuestion): readonly ChordWrittenPitch[] {
  const accidental = (value: number): ChordWrittenPitch['accidental'] => {
    if (value === -2) return 'bb'
    if (value === -1) return 'b'
    if (value === 1) return '#'
    if (value === 2) return '##'
    return null
  }
  const displayAccidental = (value: number): string => value === -2
    ? '♭♭'
    : value === -1 ? '♭' : value === 1 ? '♯' : value === 2 ? '♯♯' : ''
  return question.blockNotes.map((pitch) => {
    const vexAccidental = accidental(pitch.accidental)
    return Object.freeze({
      accidental: vexAccidental,
      clef: pitch.soundingMidi < 60 ? 'bass' : 'treble',
      letter: pitch.letter,
      octave: pitch.octave,
      soundingMidiNumber: pitch.soundingMidi,
      spelling: `${pitch.letter}${displayAccidental(pitch.accidental)}${pitch.octave}`,
      vexFlowKey: `${pitch.letter.toLowerCase()}${vexAccidental ?? ''}/${pitch.octave}`
    })
  })
}

function ChordPracticeScreen({
  caseId,
  chordSettings,
  mode,
  previewStateId,
  runtime,
  midiRuntime,
  onExplicitEnd,
  onChordSettingsChange,
  onQuestionCountChange,
  questionCount,
  theme
}: {
  caseId: string
  chordSettings: ChordSettings
  mode: ChordPracticeMode
  previewStateId: ChordPreviewStateId
  runtime: ChordPracticeRuntime
  midiRuntime: AndroidSightReadingRuntime
  onExplicitEnd: (saveReport?: boolean) => void
  onChordSettingsChange: (changes: Partial<Pick<ChordSettings, 'sequentialKey' | 'showChordTones'>>) => void
  onQuestionCountChange: (value: ChordQuestionCount) => void
  questionCount: ChordQuestionCount
  theme: ThemeDefinition
}): JSX.Element {
  const { t } = useTranslation('chordPractice')
  const { t: theoryT } = useTranslation('theoryQuery')
  const snapshot = useChordPracticeRuntime(runtime)
  const initialSessionConfig = useRef({ mode, questionCount, sequentialKey: chordSettings.sequentialKey })
  const preview = previewStateId === 'live' ? null : getChordMockState(previewStateId)
  const mockChord = getChordMockCase(caseId)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [showEarlyEnd, setShowEarlyEnd] = useState(false)
  const livePresentation = presentLocalizedChordPractice(snapshot, t)
  const presentation: ReturnType<typeof presentLocalizedChordPractice> = preview
    ? {
        arpeggio: preview.arpeggio,
        block: preview.block,
        prompt: preview.prompt,
        semantic: previewStateId === 'question-correct'
          ? 'success'
          : previewStateId.includes('wrong') ? 'danger' : previewStateId.startsWith('wait-release') ? 'warning' : 'neutral',
        stageLabel: previewStateId.startsWith('arpeggio')
          ? '分解'
          : previewStateId.startsWith('wait-release') ? '过渡' : previewStateId === 'question-correct' ? '完成' : '柱式'
      }
    : livePresentation
  const liveQuestion = snapshot.question
  const chord = preview
    ? {
        symbol: mockChord.symbol,
        inversion: mockChord.inversion,
        writtenPitches: mockChord.writtenPitches
      }
    : liveQuestion
      ? {
          symbol: liveQuestion.chordSymbol,
          inversion: t(`inversions.${liveQuestion.inversionIndex}`),
          writtenPitches: toChordWrittenPitches(liveQuestion)
        }
      : { symbol: '—', inversion: t('preparing'), writtenPitches: [] }
  const chordToneText = preview
    ? mockChord.writtenPitches.map((pitch) => pitch.spelling.replace(/\d+$/, '')).join(' · ')
    : liveQuestion?.blockNotes.map(formatWrittenPitchClass).join(' · ') ?? ''
  const hasHadInput = useHadMidiInput(midiRuntime.midiReady)
  const paused = !preview && snapshot.status === 'SUSPENDED'
  const resumeWaitingForRelease = snapshot.judgement?.state.phase === 'RESUME_WAIT_ALL_KEYS_UP'
  const activeQuestionCount = snapshot.questionCount
  const progressLabel = activeQuestionCount === 'endless'
    ? t('completedCount', { count: snapshot.counters.completedQuestions })
    : `${String(Math.min(snapshot.questionIndex, activeQuestionCount)).padStart(2, '0')} / ${activeQuestionCount}`
  const pauseBlocked = snapshot.status === 'SESSION_COMPLETE'
    || snapshot.status === 'STOPPED'
    || resumeWaitingForRelease
    || (paused && !snapshot.transportReady)
  const endActionLabel = snapshot.status === 'SESSION_COMPLETE'
    ? t('done')
    : t('end')
  const practiceActiveVisual = theme.capabilities.practiceActiveVisual
  const chordArtwork = practiceActiveVisual.kind === 'decorated-focus'
    ? practiceActiveVisual.chordArtwork ?? null
    : null

  useEffect(() => {
    const status = runtime.snapshot.status
    if (status === 'IDLE' || status === 'STOPPED') runtime.start(initialSessionConfig.current)
    if (!midiRuntime.midiReady) {
      runtime.handleTransportLost()
    }
  }, [midiRuntime, runtime])

  const earlyExit = usePracticeEarlyExit({
    open: showEarlyEnd,
    isPaused: () => runtime.snapshot.status === 'SUSPENDED',
    pause: () => runtime.pause(),
    resume: () => runtime.resume(),
    show: () => setShowEarlyEnd(true),
    hide: () => setShowEarlyEnd(false)
  })
  const leavePractice = (): void => {
    if (runtime.snapshot.status === 'SESSION_COMPLETE') onExplicitEnd()
    else earlyExit.request()
  }

  return (
    <div
      className={`chord-focus-frame is-${practiceActiveVisual.kind} ${chordArtwork?.frameClassName ?? ''} ${paused ? 'is-paused' : ''}`}
      data-active-visual={practiceActiveVisual.kind}
      data-chord-artwork={chordArtwork ? 'enabled' : 'none'}
      data-color-scheme={theme.colorScheme}
    >
      <header className="chord-focus-header">
        <div className="chord-focus-header__left">
          <button aria-label={t('backPractice')} className="icon-button subtle" type="button" onClick={leavePractice}><Icon name="arrow-left" /></button>
          <div><small>PIANO FUNDAMENTALS</small><strong>{t(`modes.${mode}`)}</strong></div>
        </div>
        <div className="focus-actions">
          <MidiStatusButton compact />
          <button aria-label={t('settings')} className="icon-button subtle" type="button" onClick={() => setSettingsOpen(true)}><Icon name="settings" /></button>
          <button className="outline-action" disabled={pauseBlocked} type="button" onClick={() => paused ? runtime.resume() : runtime.pause()}>
            <Icon name={paused ? 'play' : 'pause'} /><span>{t(paused ? 'resume' : 'pause')}</span>
          </button>
          <button className="outline-action" type="button" onClick={leavePractice}>
            <Icon name="stop" /><span>{endActionLabel}</span>
          </button>
        </div>
      </header>

      <main className="chord-focus-content">
        {chordArtwork ? (
          <div className="chord-theme-artwork" aria-hidden="true">
            <img className="chord-theme-character" data-chord-theme-asset="character" src={chordArtwork.cornerCharacter} alt="" />
            <img className="chord-theme-polaroid" data-chord-theme-asset="polaroid" src={chordArtwork.polaroid} alt="" />
            <span className="chord-theme-decoration chord-theme-decoration--identity" data-chord-theme-asset="decoration" style={{ backgroundImage: `url("${chordArtwork.decorations}")` }} />
            <span className="chord-theme-decoration chord-theme-decoration--prompt" data-chord-theme-asset="decoration" style={{ backgroundImage: `url("${chordArtwork.decorations}")` }} />
            <span className="chord-theme-decoration chord-theme-decoration--footer" data-chord-theme-asset="decoration" style={{ backgroundImage: `url("${chordArtwork.decorations}")` }} />
            {presentation.semantic === 'success' ? (
              <span className="chord-theme-reward" data-chord-theme-reward="success">
                <i style={{ backgroundImage: `url("${chordArtwork.decorations}")` }} />
                <i style={{ backgroundImage: `url("${chordArtwork.decorations}")` }} />
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="chord-identity">
          <span>{t('currentChord')}</span>
          <h1>{chord.symbol}</h1>
          <strong>{chord.inversion}{chordSettings.showChordTones && chordToneText ? <span>{t('tones', { notes: chordToneText })}</span> : null}</strong>
        </div>

        <section className={`chord-notation-card has-${presentation.semantic}`} data-feedback-semantic={presentation.semantic} aria-label={liveQuestion && !preview ? presentChordQuestion(liveQuestion, t, theoryT) : `${chord.symbol} ${chord.inversion}`}>
          <div className="chord-group-labels" aria-hidden="true">
            <ChordGroupBadge label={t('arpeggio')} state={presentation.arpeggio} />
            <ChordGroupBadge label={t('block')} state={presentation.block} />
          </div>
          <span className="chord-group-divider" aria-hidden="true" />
          <ChordGrandStaff
            arpeggioState={presentation.arpeggio}
            blockState={presentation.block}
            pitches={chord.writtenPitches}
            symbol={chord.symbol}
            ariaLabel={t('staffLabel', { symbol: chord.symbol })}
            fontErrorLabel={t('fontFailed')}
          />
          {paused ? (
            <div className="chord-pause-overlay" role="status">
              <Icon name="pause" size={32} />
              <strong>{!snapshot.transportReady
                ? t(hasHadInput ? 'disconnected' : 'midi:notReady')
                : t(resumeWaitingForRelease ? 'releaseResume' : 'paused')}</strong>
              {!snapshot.transportReady && <MidiConnectAction />}
            </div>
          ) : null}
        </section>

        <section className={`chord-stage-prompt is-${presentation.semantic}`} aria-live="polite">
          <span className="chord-stage-prompt__icon">
            <Icon name={paused ? 'pause' : presentation.semantic === 'success' ? 'check' : presentation.semantic === 'danger' ? 'close' : presentation.semantic === 'warning' ? 'clock' : 'play'} />
          </span>
          <div><small>{t('currentStage', { stage: presentation.stageLabel })}</small><strong>{paused ? t('paused') : presentation.prompt}</strong></div>
        </section>

        <footer className="chord-progress-footer">
          <span><small>{t(activeQuestionCount === 'endless' ? 'progress' : 'currentQuestion')}</small><strong>{progressLabel}</strong></span>
          <i />
          <span><small>{t('sessionStatus')}</small><strong>{t('streak', { count: snapshot.counters.currentFirstPassStreak })}</strong></span>
        </footer>
      </main>

      {showEarlyEnd ? (
        <PracticeEarlyExitDialog moduleTitle={t(`modes.${mode}`)} completed={snapshot.counters.completedQuestions} canSave={snapshot.counters.completedQuestions > 0} total={snapshot.questionCount} icon={<Icon name="stop" />} onCancel={earlyExit.cancel} onSave={() => onExplicitEnd()} onDiscard={() => onExplicitEnd(false)} />
      ) : null}
      {settingsOpen ? (
        <ChordSettingsDrawer
          chordSettings={chordSettings}
          mode={mode}
          onClose={() => setSettingsOpen(false)}
          onChordSettingsChange={onChordSettingsChange}
          onQuestionCountChange={onQuestionCountChange}
          questionCount={questionCount}
        />
      ) : null}
    </div>
  )
}

function SightReadyScreen({
  onStart,
  onSettingsChange,
  settings
}: {
  onStart: () => void
  onSettingsChange: (changes: Partial<SightReadingSettings>) => void
  settings: SightReadingSettings
}): JSX.Element {
  const { t } = useTranslation('sightReading')
  const { t: midiT } = useTranslation('midi')
  const { runtime } = useMidiUi()
  const { openAuxiliary } = useAppNavigation()
  const midiStatus = presentLocalizedMidiStatus(runtime, midiT)
  const answerTimeLimitSeconds = getSightReadingAnswerTimeoutMs(settings) / 1000
  const [settingsOpen, setSettingsOpen] = useState(false)
  return (
    <ProductFrame active="practice" onBack={() => navigate('practice')} title={t('title')}>
      <section className="ready-layout sight-ready-layout">
        <div className="ready-stage">
          <div className="section-heading">
            <div><span className="eyebrow">{t('preview')}</span><h1>{t('previewTitle', { staff: t(`staffs.${settings.staffMode}`) })}</h1></div>
            <div className="ready-heading-actions">
              {runtime.midiReady && <span className="ready-badge">{t('ready')}</span>}
              <button aria-label={t('settings')} className="icon-button" type="button" onClick={() => setSettingsOpen(true)}><Icon name="settings" /></button>
            </div>
          </div>
          <NotationPaper
            empty
            keySignature={settings.keySignature}
            label={t('previewNotation', { staff: t(`staffs.${settings.staffMode}`) })}
            staffMode={settings.staffMode}
          />
        </div>

        <aside className="ready-controls">
          <div>
            <span className="eyebrow">{t('sessionSettings')}</span>
            <h2>{t(settings.noteMode === 'double' ? 'pairQuestions' : 'singleQuestions', { count: settings.questionCount })}</h2>
            <p>{runtime.midiReady
              ? t('connectedHelp', { device: midiStatus.label })
              : t('connectHelp')}</p>
          </div>
          <div className="setting-summary">
            <div><small>{t('staff')}</small><strong>{t(`staffs.${settings.staffMode}`)}</strong></div>
            <div><small>{t('key')}</small><strong>{presentSightKey(settings.keySignature, t)}</strong></div>
            <div><small>{t('questionCount')}</small><strong>{settings.questionCount}</strong></div>
            <div><small>{t('timeLimit')}</small><strong>{t('fixedSeconds', { count: answerTimeLimitSeconds })}</strong></div>
          </div>
          <div className="ready-input">
            {runtime.midiReady && <button className="ready-device" type="button" onClick={() => openAuxiliary('midi')}>
              <span><Icon name={midiIcon(runtime.bluetoothSnapshot.activeInput?.transport)} /></span><div><strong>{midiStatus.label}</strong><small>{midiStatus.detail}</small></div><i className={`is-${midiStatus.tone}`} />
            </button>}
            {runtime.midiReady ? (
              <button className="primary-action is-wide" type="button" onClick={onStart}>
                <Icon name="play" />{t('start')}
              </button>
            ) : <MidiConnectAction wide />}
          </div>
        </aside>
      </section>
      {settingsOpen ? <SightSettingsDrawer onClose={() => setSettingsOpen(false)} onSettingsChange={onSettingsChange} settings={settings} /> : null}
    </ProductFrame>
  )
}

function useRemainingTime(
  runtime: AndroidSightReadingRuntime,
  snapshot: SightRuntimeSnapshot
): number {
  const [remaining, setRemaining] = useState(() => runtime.getRemainingTimeMs())
  useEffect(() => {
    setRemaining(runtime.getRemainingTimeMs())
    if (snapshot.status !== 'running' || snapshot.phase !== 'answering' || snapshot.isPaused) return
    const timer = window.setInterval(() => setRemaining(runtime.getRemainingTimeMs()), 100)
    return () => window.clearInterval(timer)
  }, [runtime, snapshot.currentTargetNotes.map((note) => note.midiNumber).join(':'), snapshot.isPaused, snapshot.phase, snapshot.status])
  return remaining
}

function PracticeFocusHeader({
  onPauseToggle,
  onRequestEnd,
  remainingTimeMs,
  resumeBlocked,
  screen,
  settings,
  snapshot
}: {
  onPauseToggle: () => void
  onRequestEnd: () => void
  remainingTimeMs: number
  resumeBlocked: boolean
  screen: ScreenId
  settings: SightReadingSettings
  snapshot: SightRuntimeSnapshot
}): JSX.Element {
  const { t } = useTranslation('sightReading')
  const questionIndex = snapshot.phase === 'feedback'
    ? snapshot.completedQuestions
    : Math.min(settings.questionCount, snapshot.completedQuestions + 1)
  const answerTimeoutMs = getSightReadingAnswerTimeoutMs(settings)
  const progress = Math.max(0, Math.min(100, remainingTimeMs / answerTimeoutMs * 100))

  return (
    <header className="focus-header">
      <div className="chord-focus-header__left">
        <button className="focus-back" type="button" aria-label={t('end')} onClick={onRequestEnd}><Icon name="arrow-left" /></button>
        <div><small>PIANO FUNDAMENTALS</small><strong>{t('title')}</strong></div>
      </div>
      <div className="focus-progress">
        <strong>{t('question', { index: questionIndex })} <em>/ {settings.questionCount}</em></strong>
      </div>
      <div className="focus-actions">
        <MidiStatusButton compact />
        <button className="outline-action" disabled={resumeBlocked} type="button" onClick={onPauseToggle}>
          <Icon name={snapshot.isPaused ? 'play' : 'pause'} />
          <span>{t(snapshot.isPaused ? resumeBlocked ? 'waitingMidi' : 'resume' : 'pause')}</span>
        </button>
        <button className="outline-action focus-end" type="button" onClick={onRequestEnd}>
          <Icon name="stop" /><span>{t('end')}</span>
        </button>
      </div>
      <div className="focus-time-track" aria-label={t('remainingTime')}>
        <span
          className={screen === 'sight-wrong' || screen === 'sight-timeout' ? 'is-warning' : ''}
          style={{ width: `${progress}%` }}
        />
      </div>
    </header>
  )
}

function PracticeMetric({ label, value, tone }: { label: string; value: string; tone?: 'success' | 'danger' | 'warning' }): JSX.Element {
  return <div className={`focus-metric ${tone ? `is-${tone}` : ''}`}><span>{label}</span><strong>{value}</strong></div>
}

function SightFocusScreen({
  onStopAndSave,
  runtime,
  screen,
  settings,
  snapshot,
  theme
}: {
  onStopAndSave: (saveReport?: boolean) => void
  runtime: AndroidSightReadingRuntime
  screen: ScreenId
  settings: SightReadingSettings
  snapshot: SightRuntimeSnapshot
  theme: ThemeDefinition
}): JSX.Element {
  const { t } = useTranslation('sightReading')
  const { t: music } = useTranslation('music')
  const { t: midiT } = useTranslation('midi')
  const practiceActiveVisual = theme.capabilities.practiceActiveVisual
  const decoratedFocus = practiceActiveVisual.kind === 'decorated-focus' ? practiceActiveVisual : null
  const showEarlyEndConfirm = screen === 'sight-early-end'
  const feedbackPresentation = presentSightReadingFeedback(snapshot.phase === 'feedback', snapshot.result)
  const isCorrect = feedbackPresentation.semantic === 'success'
  const isWrong = feedbackPresentation.semantic === 'danger'
  const isTimeout = feedbackPresentation.semantic === 'warning'
  const feedback = feedbackPresentation.noteFeedback
  const targetName = snapshot.currentTargetNotes.map((note) => note.noteName).join(' + ') || '—'
  const midiStatus = presentLocalizedMidiStatus(runtime, midiT)
  const transportPause = runtime.midiSource !== 'development' && runtime.midiResumeRequired
  const resumeBlocked = transportPause && !runtime.midiReady
  const pausedPrompt = transportPause
    ? t(resumeBlocked ? 'disconnectedPrompt' : 'recoveredPrompt')
    : t('pausedPrompt')
  const remainingTimeMs = useRemainingTime(runtime, snapshot)
  const earlyExit = usePracticeEarlyExit({
    open: showEarlyEndConfirm,
    isPaused: () => runtime.snapshot.isPaused,
    pause: () => runtime.pause(),
    resume: () => runtime.resume(),
    show: () => navigate('sight-early-end'),
    hide: () => navigate(getPracticeScreen(runtime))
  })
  const requestEnd = earlyExit.request

  return (
    <div
      className={`focus-frame sight-focus-frame ${isCorrect ? 'is-correct' : ''} ${isWrong ? 'is-wrong' : ''} ${isTimeout ? 'is-timeout' : ''} ${snapshot.isPaused ? 'is-paused' : ''} ${decoratedFocus?.frameClassName ?? ''}`}
      data-active-visual={practiceActiveVisual.kind}
      data-feedback-semantic={feedbackPresentation.semantic}
    >
      <PracticeFocusHeader
        onPauseToggle={() => snapshot.isPaused ? runtime.resume() : runtime.pause()}
        onRequestEnd={requestEnd}
        remainingTimeMs={remainingTimeMs}
        resumeBlocked={resumeBlocked}
        screen={screen}
        settings={settings}
        snapshot={snapshot}
      />
      <main className="focus-content">
        <div className="focus-prompt">
          <span>{presentSightPrompt({
            notes: snapshot.currentTargetNotes,
            noteMode: settings.noteMode,
            outcome: snapshot.result,
            paused: snapshot.isPaused,
            pausedPrompt
          }, t, music)}</span>
          {!snapshot.isPaused && !isCorrect && !isWrong && !isTimeout && settings.noteNameVisible
            ? <strong>{targetName}</strong>
            : null}
          {!snapshot.isPaused && isCorrect ? <strong><Icon name="check" /> {targetName}</strong> : null}
          {!snapshot.isPaused && isWrong ? <strong><Icon name="close" /> {t('wrongNotes', { target: targetName, input: snapshot.currentInput || '—' })}</strong> : null}
          {!snapshot.isPaused && isTimeout ? <strong><Icon name="clock" /> {t('timeoutNotes', { target: targetName })}</strong> : null}
        </div>
        <section className="focus-stage">
          <NotationPaper
            feedback={feedback}
            keySignature={settings.keySignature}
            label={settings.noteNameVisible || isCorrect || isWrong || isTimeout ? t('questionNotes', { target: targetName }) : t('currentQuestion')}
            note={snapshot.currentNote?.notation}
            notes={snapshot.currentTargetNotes.map((note) => note.notation)}
            noteFeedback={feedback}
            staffMode={settings.staffMode}
          />
          {decoratedFocus ? (
            <>
              <span aria-hidden="true" className="focus-active-decoration focus-active-decoration--tape">
                <img alt="" draggable="false" src={decoratedFocus.assets.decorations} />
              </span>
              <span aria-hidden="true" className="focus-active-decoration focus-active-decoration--sparkles">
                <img alt="" draggable="false" src={decoratedFocus.assets.decorations} />
              </span>
              <img
                alt=""
                aria-hidden="true"
                className="focus-active-character"
                draggable="false"
                src={decoratedFocus.assets.cornerCharacter}
              />
            </>
          ) : null}
          {snapshot.isPaused ? (
            <div className="focus-paused-state" role="status">
              <Icon name="pause" size={32} />
              <strong>{transportPause ? midiStatus.label : t('paused')}</strong>
              {resumeBlocked ? <MidiConnectAction /> : transportPause ? <small>{t('recoveredHelp')}</small> : null}
            </div>
          ) : null}
        </section>
        <div className="focus-footer">
          <PracticeMetric label={t('completed')} value={String(snapshot.completedQuestions)} />
          <PracticeMetric label={t('correct')} value={String(snapshot.correctCount)} tone="success" />
          <PracticeMetric label={t('wrong')} value={String(snapshot.wrongCount)} tone={isWrong ? 'danger' : undefined} />
          <PracticeMetric label={t('timeout')} value={String(snapshot.timeoutCount)} tone={isTimeout ? 'warning' : undefined} />
          <PracticeMetric label={t('currentStreak')} value={String(snapshot.currentStreak)} />
          <PracticeMetric label={t('accuracy')} value={`${snapshot.accuracy}%`} />
        </div>
      </main>
      {showEarlyEndConfirm ? (
        <PracticeEarlyExitDialog moduleTitle={t('title')} completed={snapshot.completedQuestions} total={settings.questionCount} icon={<Icon name="stop" />} onCancel={earlyExit.cancel} onSave={() => onStopAndSave()} onDiscard={() => onStopAndSave(false)} />
      ) : null}
    </div>
  )
}

function SightResultScreen({
  report,
  onBack
}: {
  report: SightReadingSessionReport
  onBack?: () => void
}): JSX.Element {
  const { t } = useTranslation('sightReading')
  const { t: analysisT } = useTranslation('sightAnalysis')

  return (
    <ProductFrame active={onBack ? 'history' : 'practice'} onBack={onBack ?? (() => navigate('practice'))} title={t('resultTitle')}>
      <section className="sight-report-dashboard">
        <header className="sight-report-identity">
          <div><strong>{t('title')}</strong><p>{t('resultSummary', { staff: t(`staffs.${report.staffMode}`), key: presentSightKey(report.keySignature, t), count: report.totalQuestions, seconds: report.answerTimeLimitSeconds })}</p></div>
          <div className="sight-report-actions">
            {onBack ? <button className="secondary-action" type="button" onClick={onBack}>{t('sightAnalysis:back')}</button> : <>
            <button className="secondary-action" type="button" onClick={() => navigate('sight-ready')}>{t('again')}</button>
            <button className="primary-action" type="button" onClick={() => navigate('practice')}><Icon name="check" />{t('done')}</button>
            </>}
          </div>
        </header>
        <dl className="sight-report-metrics">
          <div className="is-accuracy"><dt>{t('accuracy')}</dt><dd>{report.accuracy}%</dd></div>
          <div><dt>{t('completed')}</dt><dd>{report.completedQuestions}/{report.totalQuestions}</dd></div>
          <div><dt>{t('correct')}</dt><dd className="success-text">{report.correct}</dd></div>
          <div><dt>{t('wrong')}</dt><dd className="danger-text">{report.wrong}</dd></div>
          <div><dt>{t('timeout')}</dt><dd>{report.timeout}</dd></div>
          <div><dt>{analysisT('averageLabel')}</dt><dd>{presentSightReaction(report.averageReactionMs, t)}</dd></div>
          <div><dt>{t('bestStreak')}</dt><dd>{report.bestStreak}</dd></div>
        </dl>
        <SightSessionNoteAnalysis stats={report.noteStats} />
      </section>
    </ProductFrame>
  )
}

function formatIntervalAccuracy(value: number | null): string {
  return value === null ? '—' : `${formatHistoryPercentage(value)}%`
}

function IntervalReportFacts({ report }: { report: IntervalPracticeReportDraft }): JSX.Element {
  const { t } = useTranslation('intervalPractice')
  const { resolvedLocale } = useAppLocale()
  const difficult = getDifficultIntervals(report)
  const settingCount = report.settings.questionCountMode === 'infinite'
    ? t('unlimited')
    : t('fixedQuestions', { count: report.settings.configuredQuestionCount ?? 0 })
  return (
    <div className="interval-report-sections">
      <section className="chord-report-card chord-report-overview" aria-labelledby="interval-report-overview-title">
        <div className="chord-report-card__heading"><div><span className="eyebrow">{t('overview')}</span><h2 id="interval-report-overview-title">{t('result')}</h2></div></div>
        <dl className="chord-report-metrics interval-report-metrics">
          <div><dt>{t('completedQuestions')}</dt><dd>{report.completedQuestions}</dd></div>
          <div className="is-primary"><dt>{t('firstTryAccuracy')}</dt><dd>{formatIntervalReportAccuracy(report.firstTryAccuracy, resolvedLocale)}</dd></div>
          <div><dt>{t('retriedCorrect')}</dt><dd>{report.retriedCorrectCount}</dd></div>
          <div><dt>{t('wrongAttempts')}</dt><dd>{report.totalWrongAttempts}</dd></div>
        </dl>
        <p className="chord-report-explanation">{t('accuracyExplanation')}</p>
      </section>
      <section className="chord-report-card" aria-labelledby="interval-report-difficult-title">
        <div className="chord-report-card__heading"><div><span className="eyebrow">{t('learningFocus')}</span><h2 id="interval-report-difficult-title">{t('difficultIntervals')}</h2></div></div>
        {report.completedQuestions === 0 ? <p className="interval-report-empty">{t('noData')}</p>
          : difficult.length === 0 ? <p className="interval-report-empty">{t('noDifficult')}</p>
            : <ol className="interval-difficult-list">{difficult.map((entry) => (
              <li key={entry.intervalId}><strong><IntervalDisplayName intervalId={entry.intervalId} /></strong><span>{t('difficultSummary', { misses: entry.presentedCount - entry.firstTryCorrectCount, attempts: entry.wrongAttemptCount })}</span></li>
            ))}</ol>}
      </section>
      <section className="chord-report-card interval-performance-card" aria-labelledby="interval-performance-title">
        <div className="chord-report-card__heading"><div><span className="eyebrow">{t('categoryStats')}</span><h2 id="interval-performance-title">{t('performance')}</h2></div><small>{t('presentedOnly')}</small></div>
        {report.perIntervalStats.length === 0 ? <p className="interval-report-empty">{t('noData')}</p> : (
          <div className="interval-performance-list">
            {report.perIntervalStats.map((entry) => (
              <article key={entry.intervalId}>
                <strong><IntervalDisplayName intervalId={entry.intervalId} /></strong>
                <span>{t('presented', { count: entry.presentedCount })}</span>
                <span>{t('firstTryCorrect', { count: entry.firstTryCorrectCount })}</span>
                <span>{t('retriedStat', { count: entry.retriedCorrectCount })}</span>
                <span>{t('wrongStat', { count: entry.wrongAttemptCount })}</span>
                <em>{formatIntervalReportAccuracy(entry.firstTryAccuracy, resolvedLocale)}</em>
              </article>
            ))}
          </div>
        )}
      </section>
      <section className="chord-report-card" aria-labelledby="interval-report-settings-title">
        <div className="chord-report-card__heading"><div><span className="eyebrow">{t('snapshot')}</span><h2 id="interval-report-settings-title">{t('sessionSettings')}</h2></div></div>
        <dl className="chord-report-rows chord-report-session">
          <div><dt>{t('answerHint')}</dt><dd>{t(report.settings.answerHint ? 'enabled' : 'disabled')}</dd></div>
          <div><dt>{t('bassAccidentals')}</dt><dd>{t(report.settings.includeAccidentalRoots ? 'enabled' : 'disabled')}</dd></div>
          <div><dt>{t('questionCount')}</dt><dd>{settingCount}</dd></div>
        </dl>
      </section>
    </div>
  )
}

function IntervalResultScreen({ report }: { report: IntervalPracticeReportDraft }): JSX.Element {
  const { t } = useTranslation('intervalPractice')
  const completed = report.completionStatus === 'COMPLETED'
  return (
    <ProductFrame active="practice" onBack={() => navigate('interval-practice')} title={t(completed ? 'practiceCompleted' : 'sessionEnded')}>
      <section className="chord-report-detail interval-result-page">
        <div className="chord-report-detail__body">
          <header className="chord-report-identity">
            <div><span className="eyebrow">{t('resultTitle')}</span><h1>{t(completed ? 'practiceCompleted' : 'sessionEnded')}</h1><p>{t(completed ? 'completedDescription' : 'stoppedDescription')}</p></div>
            <span className={`chord-report-status is-${completed ? 'completed' : 'stopped'}`}>{t(completed ? 'completed' : 'endEarly')}</span>
          </header>
          <IntervalReportFacts report={report} />
          <div className="result-actions interval-result-actions">
            <button className="secondary-action" type="button" onClick={() => navigate('interval-practice')}>{t('again')}</button>
            <button className="primary-action" type="button" onClick={() => navigate('history')}><Icon name="history" />{t('viewHistory')}</button>
          </div>
        </div>
      </section>
    </ProductFrame>
  )
}

function IntervalReportDetailScreen({ onBack, report }: { onBack: () => void; report: IntervalPracticeReportV1 | null }): JSX.Element {
  const { t } = useTranslation('intervalPractice')
  if (!report) return (
    <ProductFrame active="history" onBack={onBack} title={t('reportTitle')}>
      <section className="chord-report-detail is-unavailable"><div className="chord-report-unavailable" role="status"><span className="history-row__mark"><Icon name="info" /></span><div><h1>{t('unavailable')}</h1><p>{t('unavailableDescription')}</p></div><button className="primary-action" type="button" onClick={onBack}>{t('backHistory')}</button></div></section>
    </ProductFrame>
  )
  return (
    <ProductFrame active="history" onBack={onBack} title={t('reportTitle')}>
      <section className="chord-report-detail">
        <div className="chord-report-detail__body">
          <header className="chord-report-identity"><div><span className="eyebrow">{t('historyTitle')}</span><h1>{t('title')}</h1><p>{t('savedFacts')}</p></div><span className={`chord-report-status is-${report.completionStatus === 'COMPLETED' ? 'completed' : 'stopped'}`}>{t(report.completionStatus === 'COMPLETED' ? 'completed' : 'endEarly')}</span></header>
          <IntervalReportFacts report={report} />
        </div>
      </section>
    </ProductFrame>
  )
}

type HistoryFilter = HistoryDashboardFilter

function HistoryTrendChart({ buckets }: { buckets: readonly HistoryDailyBucket[] }): JSX.Element {
  const { t } = useTranslation('intervalPractice')
  const width = 560
  const height = 152
  const plotLeft = 30
  const plotRight = 544
  const plotTop = 12
  const plotBottom = 118
  const plotWidth = plotRight - plotLeft
  const plotHeight = plotBottom - plotTop
  const divisor = Math.max(1, buckets.length - 1)
  const maxQuestions = Math.max(1, ...buckets.map((bucket) => bucket.completedQuestions))
  const maxSessions = Math.max(1, ...buckets.map((bucket) => bucket.sessions))
  const points = buckets.map((bucket, index) => ({
    ...bucket,
    x: plotLeft + index / divisor * plotWidth,
    y: plotBottom - bucket.completedQuestions / maxQuestions * plotHeight
  }))
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ')
  const barWidth = Math.max(3, Math.min(18, plotWidth / Math.max(1, buckets.length) * 0.48))
  const hasActivity = buckets.some((bucket) => bucket.sessions > 0 || bucket.completedQuestions > 0)
  const labelStep = buckets.length <= 8 ? 1 : Math.ceil(buckets.length / 6)

  return (
    <div className="history-trend-chart" aria-label={t('trendAria')} role="img">
      <svg viewBox={`0 0 ${width} ${height}`}>
        {[0, 0.5, 1].map((ratio) => {
          const y = plotTop + ratio * plotHeight
          return <line className="history-trend-chart__grid" key={ratio} x1={plotLeft} x2={plotRight} y1={y} y2={y} />
        })}
        {points.map((point) => {
          const barHeight = point.sessions / maxSessions * (plotHeight * 0.66)
          return <rect className="history-trend-chart__bar" height={barHeight} key={`bar-${point.dateKey}`} rx="3" width={barWidth} x={point.x - barWidth / 2} y={plotBottom - barHeight} />
        })}
        {hasActivity ? <path className="history-trend-chart__line" d={path} /> : null}
        {hasActivity ? points.map((point) => (
          <circle className="history-trend-chart__point" cx={point.x} cy={point.y} key={`point-${point.dateKey}`} r="3.5" />
        )) : null}
        {points.map((point, index) => (
          index % labelStep === 0 || index === points.length - 1
            ? <text className="history-trend-chart__label" key={`label-${point.dateKey}`} textAnchor="middle" x={point.x} y={143}>{point.label}</text>
            : null
        ))}
      </svg>
      {!hasActivity ? <span className="history-trend-chart__empty">{t('trendEmpty')}</span> : null}
    </div>
  )
}

function HistoryRecord({
  item,
  chordReport,
  onOpenChordReport,
  onOpenIntervalReport,
  onOpenSightReport
}: {
  item: MixedPracticeHistoryItem
  chordReport?: ChordPersistenceSnapshot['records'][number]
  onOpenChordReport: (recordId: string) => void
  onOpenIntervalReport: (recordId: string) => void
  onOpenSightReport?: (recordId: string) => void
}): JSX.Element {
  const { t } = useTranslation('intervalPractice')
  const { t: chordT } = useTranslation('chordPractice')
  const { t: sightT } = useTranslation('sightReading')
  const { t: analysisT } = useTranslation('sightAnalysis')
  const { runtime } = useMidiUi()
  const { resolvedLocale } = useAppLocale()
  if (item.module === 'chord') {
    const modeSummary = presentChordHistorySummary(chordReport, item.modeSummary, chordT)
    const completed = item.plannedQuestionCount === null
      ? chordT('recordEndless', { count: item.completedQuestions })
      : chordT('recordCompleted', { completed: item.completedQuestions, total: item.plannedQuestionCount })
    return (
      <button
        aria-label={chordT('openReport', { summary: modeSummary })}
        className={`history-row is-${item.completionReason} is-interactive`}
        type="button"
        onClick={() => onOpenChordReport(item.recordId)}
      >
        <span className="history-row__mark"><Icon name="book" /></span>
        <span className="history-row__copy">
          <small><b className="history-module-badge is-chord">{chordT('badge')}</b>{formatIntervalHistoryTimestamp(item.endedAt, resolvedLocale)} · {chordT(`status.${item.completionReason}`)}</small>
          <strong>{modeSummary}</strong>
          <em>{chordT('recordFacts', { completed, errors: item.totalErrors, duration: presentSightDuration(item.practiceDurationMs, sightT) })}</em>
        </span>
        <span className="history-row__score"><strong>{formatHistoryPercentage(item.firstPassCompletionRate)}%</strong><small>{chordT('metrics.firstPassRate')} <Icon name="chevron" size={13} /></small></span>
      </button>
    )
  }
  if (item.module === 'interval') {
    const completed = item.configuredQuestionCount === null
      ? t('recordCompletedEndless', { count: item.completedQuestions })
      : t('recordCompletedFixed', { completed: item.completedQuestions, total: item.configuredQuestionCount })
    return (
      <button aria-label={t('openReport', { module: t('title') })} className={`history-row is-${item.completionStatus.toLowerCase()} is-interactive`} type="button" onClick={() => onOpenIntervalReport(item.recordId)}>
        <span className="history-row__mark"><Icon name="grid" /></span>
        <span className="history-row__copy"><small><b className="history-module-badge is-interval">{t('intervalBadge')}</b>{formatIntervalHistoryTimestamp(item.endedAt, resolvedLocale)} · {t(item.completionStatus === 'COMPLETED' ? 'completed' : 'endEarly')}</small><strong>{t('title')}</strong><em>{t('recordSummary', { progress: completed, retried: item.retriedCorrectCount, wrong: item.totalWrongAttempts })}</em></span>
        <span className="history-row__score"><strong>{formatIntervalReportAccuracy(item.firstTryAccuracy, resolvedLocale)}</strong><small>{t('firstTryAccuracy')} <Icon name="chevron" size={13} /></small></span>
      </button>
    )
  }
  const sightPresentation = presentSightHistory(runtime.historySnapshot.records.find(record => record.recordId === item.recordId), sightT)
  return (
    <button className={`history-row is-${item.completionState} is-interactive`} type="button" aria-label={sightT('sightAnalysis:reportTitle')} onClick={() => onOpenSightReport?.(item.recordId)}>
      <span className="history-row__mark"><Icon name="book" /></span>
      <span className="history-row__copy">
        <small><b className="history-module-badge">{sightT('historyModule')}</b>{formatIntervalHistoryTimestamp(item.endedAt, resolvedLocale)} · {sightT(item.completionState === 'completed' ? 'completedStatus' : 'stoppedStatus')}</small>
        <strong>{sightPresentation.title}</strong>
        <em>{analysisT('historyFacts', { settings: sightPresentation.settings, completed: item.completed, total: item.plannedQuestionCount, correct: item.correct, wrong: item.wrong, timeout: item.timeout, average: presentSightHistoryAverage(runtime.historySnapshot.records.find(record => record.recordId === item.recordId)?.averageReactionMs, analysisT) })}</em>
      </span>
      <span className="history-row__score"><strong>{formatHistoryPercentage(item.accuracy)}%</strong><small>{sightT('accuracy')}</small></span>
    </button>
  )
}

function HistoryScreen({
  chordHistory,
  chordPersistence,
  filter,
  intervalHistory,
  intervalPersistence,
  onFilterChange,
  onOpenChordReport,
  onOpenIntervalReport,
  onOpenSightReport,
  runtime,
  theme
}: {
  chordHistory: ChordPersistenceSnapshot
  chordPersistence: ChordReportPersistenceCoordinator
  filter: HistoryFilter
  intervalHistory: IntervalPersistenceSnapshot
  intervalPersistence: IntervalReportPersistenceCoordinator
  onFilterChange: (filter: HistoryFilter) => void
  onOpenChordReport: (recordId: string, filter: HistoryFilter) => void
  onOpenIntervalReport: (recordId: string, filter: HistoryFilter) => void
  onOpenSightReport?: (recordId: string, filter: HistoryFilter) => void
  runtime: AndroidSightReadingRuntime
  theme: ThemeDefinition
}): JSX.Element {
  const { t } = useTranslation('intervalPractice')
  const history = runtime.historySnapshot
  const sightProjection = projectSightReadingHistory(history.records)
  const chordItems = projectChordHistory(chordHistory.records)
  const intervalItems = projectIntervalHistory(intervalHistory.records)
  const mixedItems = projectMixedPracticeHistory(history.records, chordHistory.records, intervalHistory.records)
  const [trendRange, setTrendRange] = useState<HistoryDashboardRange>('7d')
  const dashboard = projectHistoryDashboard(history.records, chordHistory.records, intervalHistory.records, { filter, range: trendRange })
  const historyVisual = theme.capabilities.historyVisual
  const composedHistory = historyVisual.kind === 'dashboard' ? historyVisual : null
  useEffect(() => {
    void runtime.refreshHistory()
    void chordPersistence.refresh()
    void intervalPersistence.refresh()
  }, [chordPersistence, intervalPersistence, runtime])

  const nonSightItems: readonly MixedPracticeHistoryItem[] = filter === 'chord' ? chordItems : mixedItems
  const visibleItems: readonly MixedPracticeHistoryItem[] = filter === 'sight'
    ? sightProjection.items.map((item) => ({ module: 'sight' as const, ...item }))
    : filter === 'interval' ? intervalItems : nonSightItems
  const anyLoading = history.status === 'loading' || chordHistory.status === 'loading' || intervalHistory.status === 'loading'
  const anyError = history.status === 'error' || chordHistory.status === 'error' || intervalHistory.status === 'error'
  const anyWarning = Boolean(history.warning || chordHistory.warning || intervalHistory.warning)
  const listStatus = anyLoading
    ? t('syncing')
    : anyError
      ? t('recordsError', { count: visibleItems.length })
      : anyWarning
        ? t('recordsWarning', { count: visibleItems.length })
        : t('recordsCount', { count: visibleItems.length })
  const emptyTitle = t(filter === 'interval' ? 'emptyInterval' : filter === 'chord' ? 'emptyChord' : filter === 'sight' ? 'emptySight' : 'emptyAll')
  const emptyDetail = t(filter === 'interval' ? 'emptyIntervalDetail' : filter === 'chord' ? 'emptyChordDetail' : filter === 'sight' ? 'emptySightDetail' : 'emptyAllDetail')
  return (
    <ProductFrame active="history" className={composedHistory?.frameClassName} title={t('historyTitle')}>
      <section data-has-records={dashboard.summary.totalSessions > 0} className={`history-screen history-dashboard${composedHistory ? ' themed-history-dashboard' : ''}`}>
        <section className="history-dashboard__hero" aria-labelledby="history-dashboard-title">
          {composedHistory ? <img className="history-dashboard__hero-art" src={composedHistory.assets.hero} alt="" aria-hidden="true" /> : null}
          <div className="history-dashboard__hero-copy">
            <span className="eyebrow">PRACTICE JOURNAL</span>
            <h1 id="history-dashboard-title">{t('journalHeadlineFirst')}{!composedHistory && dashboard.summary.totalSessions > 0 ? ' ' : <br />}{t('journalHeadlineSecond')}</h1>
            <p>{dashboard.summary.totalSessions > 0 ? t('savedSessions', { count: dashboard.summary.totalSessions }) : t('journalEmpty')}</p>
          </div>
          {composedHistory ? <img className="history-dashboard__hero-memo" src={composedHistory.assets.memo} alt="" aria-hidden="true" /> : null}
        </section>

        <section className="history-dashboard__summary" aria-label={t('summary')}>
          <article className="history-stat-card is-sessions"><span><Icon name="chart" /></span><div><small>{t('savedPractice')}</small><strong>{dashboard.summary.totalSessions}<b>{t('sessionsUnit', { count: dashboard.summary.totalSessions })}</b></strong><p>{t('modulesCaption')}</p></div></article>
          <article className="history-stat-card is-streak"><span><Icon name="grid" /></span><div><small>{t('streak')}</small><strong>{dashboard.summary.currentStreakDays}<b>{t('daysUnit', { count: dashboard.summary.currentStreakDays })}</b></strong><p>{t('localDates')}</p></div></article>
          <article className="history-stat-card is-questions"><span><Icon name="book" /></span><div><small>{t('totalQuestions')}</small><strong>{dashboard.summary.totalCompletedQuestions}<b>{t('questionsUnit', { count: dashboard.summary.totalCompletedQuestions })}</b></strong><p>{t('savedCaption')}</p></div></article>
        </section>

        <div className="history-dashboard__workspace">
          <section className="history-list history-dashboard__recent">
            <div className="history-dashboard__section-heading">
              <div><span className="eyebrow">RECENT PRACTICE</span><h2>{t('recent')}</h2></div>
              <div className="history-dashboard__heading-actions">
                {filter === 'sight' ? <button className="sight-analysis-entry" type="button" onClick={() => navigate('sight-analysis')}>{t('sightAnalysis:title')} <span aria-hidden="true">→</span></button> : null}
                <span>{listStatus}</span>
              </div>
            </div>
            <div className="history-filter" aria-label={t('filterLabel')} role="group">
              {([['all', 'all'], ['sight', 'sightBadge'], ['chord', 'chordBadge'], ['interval', 'intervalBadge']] as const).map(([value, label]) => (
                <button className={filter === value ? 'is-active' : ''} key={value} type="button" onClick={() => onFilterChange(value)}>{t(label)}</button>
              ))}
            </div>
            <div className="history-list__rows">
              {visibleItems.length > 0
                ? visibleItems.map((item) => <HistoryRecord chordReport={chordHistory.records.find(record => record.recordId === item.recordId)} item={item} key={`${item.module}-${item.recordId}`} onOpenChordReport={(recordId) => onOpenChordReport(recordId, filter)} onOpenIntervalReport={(recordId) => onOpenIntervalReport(recordId, filter)} onOpenSightReport={(recordId) => onOpenSightReport?.(recordId, filter)} />)
                : (
                  <div className="history-empty" role={anyError ? 'alert' : 'status'}>
                    <span className="history-row__mark"><Icon name={anyError ? 'info' : 'history'} /></span>
                    <div><strong>{anyLoading ? t('reading') : anyError ? t('historyReadFailed') : emptyTitle}</strong><p>{anyError ? t('preservedData') : emptyDetail}</p></div>
                  </div>
                )}
            </div>
            {composedHistory ? <img className="history-dashboard__lower-decor" src={composedHistory.assets.lower} alt="" aria-hidden="true" /> : null}
          </section>

          <section className="history-dashboard__trend">
            <div className="history-dashboard__section-heading">
              <div><span className="eyebrow">PRACTICE TREND</span><h2>{t('trend')}</h2></div>
              <div className="history-range-filter" aria-label={t('rangeLabel')} role="group">
                {([['7d', 'last7'], ['30d', 'last30'], ['all', 'all']] as const).map(([value, label]) => (
                  <button className={trendRange === value ? 'is-active' : ''} key={value} type="button" onClick={() => setTrendRange(value)}>{t(label)}</button>
                ))}
              </div>
            </div>
            <HistoryTrendChart buckets={dashboard.trend} />
            <div className="history-trend-legend"><span className="is-line"><i />{t('trendQuestions')}</span><span className="is-bar"><i />{t('trendSessions')}</span></div>
            <p className="history-trend-note">{t(filter === 'all' ? 'trendAll' : filter === 'sight' ? 'trendSight' : filter === 'chord' ? 'trendChord' : 'trendInterval')}</p>
            {composedHistory ? <img className="history-dashboard__trend-decor" src={composedHistory.assets.trend} alt="" aria-hidden="true" /> : null}
          </section>
        </div>
      </section>
    </ProductFrame>
  )
}

function ChordReportDetailScreen({
  onBack,
  report
}: {
  onBack: () => void
  report: ChordPersistenceSnapshot['records'][number] | null
}): JSX.Element {
  const { t } = useTranslation('chordPractice')
  const { resolvedLocale } = useAppLocale()
  if (!report) {
    return (
      <ProductFrame active="history" onBack={onBack} title={t('reportTitle')}>
        <section className="chord-report-detail is-unavailable">
          <div className="chord-report-unavailable" role="status">
            <span className="history-row__mark"><Icon name="info" /></span>
            <div><h1>{t('unavailable')}</h1><p>{t('unavailableHelp')}</p></div>
            <button className="primary-action" type="button" onClick={onBack}>{t('backHistory')}</button>
          </div>
        </section>
      </ProductFrame>
    )
  }

  const detail = presentLocalizedChordReport(report, t, resolvedLocale)
  return (
    <ProductFrame active="history" onBack={onBack} title={t('reportTitle')}>
      <section className="chord-report-detail">
        <div className="chord-report-detail__body">
          <header className="chord-report-identity">
            <div><span className="eyebrow">{t('journal')}</span><h1>{detail.modeIdentity}</h1><p>{t('savedFacts')}</p></div>
            <span className={`chord-report-status is-${report.completionReason}`}>{detail.statusLabel}</span>
          </header>
          <div className="chord-report-columns">
            <div className="chord-report-column">
              <section className="chord-report-card chord-report-overview" aria-labelledby="chord-report-overview-title">
                <div className="chord-report-card__heading"><div><span className="eyebrow">{t('overview')}</span><h2 id="chord-report-overview-title">{t('result')}</h2></div></div>
                <dl className="chord-report-metrics">
                  {detail.overviewMetrics.map((metric) => (
                    <div className={metric.primary ? 'is-primary' : ''} key={metric.id}>
                      <dt>{metric.label}</dt><dd>{metric.value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="chord-report-explanation">{t('firstPassHelp')}</p>
              </section>
              <section className="chord-report-card" aria-labelledby="chord-report-errors-title">
                <div className="chord-report-card__heading"><div><span className="eyebrow">{t('factCounts')}</span><h2 id="chord-report-errors-title">{t('errors')}</h2></div></div>
                <dl className="chord-report-error-grid">
                  {detail.errorRows.map((row) => <div key={row.id}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
                </dl>
              </section>
            </div>
            <div className="chord-report-column">
              <section className="chord-report-card" aria-labelledby="chord-report-timing-title">
                <div className="chord-report-card__heading"><div><span className="eyebrow">{t('median')}</span><h2 id="chord-report-timing-title">{t('timing')}</h2></div><small>{t('completedSamples')}</small></div>
                <dl className="chord-report-rows chord-report-timing">
                  {detail.timingRows.map((row) => (
                    <div key={row.id}><dt>{row.label}</dt><dd><strong>{row.value}</strong><small>{row.sampleLabel}</small></dd></div>
                  ))}
                </dl>
              </section>
              <section className="chord-report-card" aria-labelledby="chord-report-session-title">
                <div className="chord-report-card__heading"><div><span className="eyebrow">{t('snapshot')}</span><h2 id="chord-report-session-title">{t('sessionInfo')}</h2></div></div>
                <dl className="chord-report-rows chord-report-session">
                  {detail.sessionRows.map((row) => <div key={row.id}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
                </dl>
              </section>
            </div>
          </div>
        </div>
      </section>
    </ProductFrame>
  )
}

function SettingRow({
  action,
  description,
  icon,
  onClick,
  title
}: {
  action?: ReactNode
  description: string
  icon: IconName
  onClick?: () => void
  title: string
}): JSX.Element {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className="setting-row" {...(onClick ? { type: 'button' as const, onClick } : {})}>
      <span className="setting-row__icon"><Icon name={icon} /></span>
      <span className="setting-row__copy"><strong>{title}</strong><small>{description}</small></span>
      <span className="setting-row__action">{action ?? (onClick ? <Icon name="chevron" size={20} /> : null)}</span>
    </Tag>
  )
}

function SettingSelect<Value extends string | number>({
  ariaLabel,
  onChange,
  options,
  value
}: {
  ariaLabel: string
  onChange: (value: Value) => void
  options: readonly { label: string; value: Value }[]
  value: Value
}): JSX.Element {
  return (
    <span className="setting-select-wrap">
      <select
        aria-label={ariaLabel}
        className="setting-select"
        value={value}
        onChange={(event) => {
          const selected = options.find((option) => String(option.value) === event.target.value)
          if (selected) onChange(selected.value)
        }}
      >
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <Icon name="chevron-down" size={17} />
    </span>
  )
}

const SETTINGS_THEME_OPTIONS: readonly {
  id: ThemeId
  label: string
  description: string
  icon: IconName
}[] = [
  { id: 'light', label: '浅色', description: '明亮清晰', icon: 'sun' },
  { id: 'dark', label: '深色', description: '低光舒适', icon: 'moon' }
]

function SettingsThemeOption({
  active,
  description,
  icon,
  label,
  onSelect,
  preview
}: {
  active: boolean
  description: string
  icon: IconName
  label: string
  onSelect: () => void
  preview: ThemeId
}): JSX.Element {
  return (
    <button
      aria-pressed={active}
      className={`settings-theme-option is-${preview}${active ? ' is-active' : ''}`}
      type="button"
      onClick={onSelect}
    >
      <span className="settings-theme-option__preview" aria-hidden="true">
        <i /><i /><i />
        <Icon name={icon} size={18} />
      </span>
      <span><strong>{label}</strong><small>{description}</small></span>
      {active ? <span className="settings-theme-option__check"><Icon name="check" size={16} /></span> : null}
    </button>
  )
}

const THEME_PACKAGE_STAGE_LABELS: Readonly<Record<string, string>> = {
  READING: 'stages.READING', VALIDATING: 'stages.VALIDATING', CHECKING_SIGNATURE: 'stages.CHECKING_SIGNATURE',
  CHECKING_ASSETS: 'stages.CHECKING_ASSETS', READY_TO_INSTALL: 'stages.READY_TO_INSTALL', INSTALLING: 'stages.INSTALLING', INSTALLED: 'stages.INSTALLED'
}

function useThemeRuntime(manager: ThemeRuntimeManager): ThemeRuntimeSnapshot {
  return useSyncExternalStore(manager.subscribe, () => manager.snapshot, () => manager.snapshot)
}

function ExternalThemeCard({ active, record, onActivate, onInfo }: {
  active: boolean
  record: InstalledThemeRecord
  onActivate: () => void
  onInfo: () => void
}): JSX.Element {
  const { t } = useTranslation('settings')
  return (
    <article className={`settings-external-theme${active ? ' is-active' : ''}`}>
      <button className="settings-external-theme__main" type="button" onClick={onActivate}>
        <span className="settings-external-theme__mark" aria-hidden="true"><Icon name="grid" size={20} /></span>
        <span><strong>{record.name}</strong><small>{t('externalSummary', { subtitle: record.subtitle, version: record.version })}</small></span>
        {active ? <span className="settings-theme-option__check"><Icon name="check" size={16} /></span> : null}
      </button>
      <button className="settings-external-theme__info" type="button" onClick={onInfo}>{t('themeInfo')}</button>
    </article>
  )
}

function ThemePackageDialog({ manager, onClose }: { manager: ThemeRuntimeManager; onClose: () => void }): JSX.Element {
  const { t } = useTranslation('themeManagement')
  const snapshot = useThemeRuntime(manager)
  const inspection = snapshot.inspection
  const stageLabel = snapshot.progressStage ? t(THEME_PACKAGE_STAGE_LABELS[snapshot.progressStage] ?? 'processing') : null
  return (
    <div className="theme-manager-modal" role="dialog" aria-modal="true" aria-label={t('importTitle')}>
      <div className="theme-manager-modal__card">
        <header><span><strong>{t(inspection ? 'installTitle' : 'importTitle')}</strong><small>{stageLabel ?? t('pickerHelp')}</small></span><button type="button" onClick={onClose} aria-label={t('close')}>×</button></header>
        {snapshot.errorCode ? <p className="theme-manager-error" role="alert">{presentThemeError(snapshot.errorCode, t)}</p> : null}
        {inspection ? (
          <section className="theme-package-inspection">
            <div className="theme-package-inspection__preview"><Icon name="grid" size={34} /></div>
            <dl>
              <div><dt>{t('theme')}</dt><dd>{inspection.name}</dd></div><div><dt>{t('subtitle')}</dt><dd>{inspection.subtitle}</dd></div>
              <div><dt>{t('version')}</dt><dd>{inspection.version}</dd></div><div><dt>{t('signature')}</dt><dd>{inspection.signatureStatus === 'VERIFIED' ? t('verified') : inspection.signatureStatus}</dd></div>
              <div><dt>{t('compatibility')}</dt><dd>{inspection.minAppVersion} – &lt; {inspection.maxAppVersionExclusive}</dd></div>
            </dl>
            <button className="primary-action" type="button" disabled={snapshot.progressStage === 'INSTALLING'} onClick={() => { void manager.installInspected() }}>{t(snapshot.installed.some((item) => item.themeId === inspection.themeId) ? 'update' : 'install')}</button>
          </section>
        ) : (
          <button className="primary-action" type="button" onClick={() => { void manager.inspectPackage().catch(() => {}) }}>{t('choose')}</button>
        )}
      </div>
    </div>
  )
}

function ThemeInfoDialog({ active, manager, record, onClose }: { active: boolean; manager: ThemeRuntimeManager; record: InstalledThemeRecord; onClose: () => void }): JSX.Element {
  const { t } = useTranslation('themeManagement')
  const { resolvedLocale } = useAppLocale()
  const [status, setStatus] = useState<{ kind: 'verifying' | 'intact' | 'failed'; code?: string } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  return (
    <div className="theme-manager-modal" role="dialog" aria-modal="true" aria-label={t('info')}>
      <div className="theme-manager-modal__card theme-manager-modal__card--info">
        <header><span><strong>{t('info')}</strong><small>{record.name}</small></span><button type="button" onClick={onClose} aria-label={t('close')}>×</button></header>
        <dl className="theme-info-list">
          <div><dt>{t('name')}</dt><dd>{record.name}</dd></div><div><dt>{t('version')}</dt><dd>{record.version}</dd></div>
          <div><dt>{t('themeId')}</dt><dd>{record.themeId}</dd></div><div><dt>{t('api')}</dt><dd>{record.themeApiVersion}</dd></div>
          <div><dt>{t('signatureState')}</dt><dd>{t('verified')}</dd></div><div><dt>{t('keyId')}</dt><dd>{record.trustKeyId ?? t('unsignedDebug')}</dd></div>
          <div><dt>{t('installedAt')}</dt><dd>{formatThemeInstalledAt(record.installedAt, resolvedLocale)}</dd></div><div><dt>{t('compatibility')}</dt><dd>{record.minAppVersion} – &lt; {record.maxAppVersionExclusive}</dd></div>
        </dl>
        {status ? <p className="theme-manager-status" aria-live="polite">{status.kind === 'failed' ? presentThemeError(status.code ?? '', t, 'verifyFailed') : t(status.kind)}</p> : null}
        <footer>
          <button type="button" onClick={() => { setStatus({ kind: 'verifying' }); void manager.verify(record).then(() => setStatus({ kind: 'intact' })).catch((error) => { setStatus({ kind: 'failed', code: String((error as Error).message) }); if (active) void manager.recoverExternal('VERIFY_FAILED') }) }}>{t('verify')}</button>
          {confirmDelete
            ? <><span>{t(active ? 'confirmActive' : 'confirmInactive')}</span><button className="danger-action" type="button" onClick={() => { void manager.remove(record).then(onClose) }}>{t('confirmRemove')}</button></>
            : <button className="danger-action" type="button" onClick={() => setConfirmDelete(true)}>{t('remove')}</button>}
        </footer>
      </div>
    </div>
  )
}

function SettingsScreen({
  theme,
  themeManager,
  scorePracticeEnabled = false
}: {
  theme: ThemeDefinition
  themeManager: ThemeRuntimeManager
  scorePracticeEnabled?: boolean
}): JSX.Element {
  const { t } = useTranslation('settings')
  const { t: midiT } = useTranslation('midi')
  const { t: scoreT } = useTranslation('scorePractice')
  const [midiPiano, setMidiPiano] = useState<boolean | null>(null)
  const [savingPiano, setSavingPiano] = useState(false)
  const [pianoError, setPianoError] = useState(false)
  useEffect(() => {
    if (!scorePracticeEnabled) return
    let active = true
    void pianoAudioPreferences.readMidiSound().then(value => {
      if (active) setMidiPiano(value)
    }).catch(() => { if (active) setPianoError(true) })
    return () => { active = false }
  }, [scorePracticeEnabled])
  const toggleMidiPiano = async () => {
    if (savingPiano || midiPiano === null) return
    setSavingPiano(true)
    try {
      await pianoAudioPreferences.writeMidiSound(!midiPiano)
      setMidiPiano(!midiPiano)
      setPianoError(false)
    } catch { setPianoError(true) }
    finally { setSavingPiano(false) }
  }
  const { runtime } = useMidiUi()
  const { snapshot: updater } = useUpdaterUi()
  const { openAuxiliary } = useAppNavigation()
  const settingsVisual = theme.capabilities.settingsVisual
  const themeRuntime = useThemeRuntime(themeManager)
  const [infoRecord, setInfoRecord] = useState<InstalledThemeRecord | null>(null)
  const composedSettings = settingsVisual.kind === 'hero-cards' ? settingsVisual : null
  const visibleThemeOptions = SETTINGS_THEME_OPTIONS
  const midiStatus = presentLocalizedMidiStatus(runtime, midiT)
  const updaterLabel = updater.status === 'updateAvailable'
    ? t('updateAvailable')
    : updater.status === 'readyToInstall'
      ? t('updateVerified')
      : updater.status === 'checking' || updater.status === 'downloading' || updater.status === 'verifying'
        ? t('updateProcessing')
        : updater.status === 'error' ? t('updateNeedsAttention') : t('checkUpdates')
  const installedVersionAction = updater.installed ? `V${updater.installed.versionName}` : `V${__ANDROID_VERSION_NAME__}`
  const installedVersionDescription = updater.installed
    ? t('versionCode', { code: updater.installed.versionCode })
    : t('versionCode', { code: __ANDROID_VERSION_CODE__ })
  return (
    <ProductFrame
      active="settings"
      className={[composedSettings?.frameClassName, Capacitor.isNativePlatform() ? 'has-external-theme-manager' : ''].filter(Boolean).join(' ')}
      title={t('title')}
    >
      <section className={`settings-dashboard${composedSettings ? ' has-settings-visual' : ''}`}>
        {composedSettings ? (
          <aside className="settings-hero" aria-label={t('heroLabel')}>
            <img alt={t('heroAlt')} src={composedSettings.assets.hero} />
            <div className="settings-hero__caption">
              <span>MY FAVORITE SETUP</span>
              <h1>让喜欢的声音，<br />一直陪着练习。</h1>
              <p>连接设备、选择主题，也别忘了保持应用更新。</p>
            </div>
          </aside>
        ) : null}
        <div className="settings-panels">
          <section className="settings-group settings-card settings-card--midi">
            <div className="group-title"><span>{t('device')}</span><small>{t('deviceDescription')}</small></div>
            <SettingRow
              description={midiStatus.detail}
              icon={midiIcon(runtime.bluetoothSnapshot.activeInput?.transport)}
              onClick={() => openAuxiliary('midi')}
              title={runtime.bluetoothSnapshot.connectedDeviceName ?? midiT('device')}
              action={<span className={`connected-label is-${midiStatus.tone}`}><i />{midiStatus.label}</span>}
            />
            {scorePracticeEnabled && <SettingRow icon="music" title={scoreT('inputSound')}
              description={pianoError ? scoreT('errors.audioPreference') : scoreT('inputSoundHelp')}
              action={<button role="switch" aria-checked={!!midiPiano} aria-label={scoreT('inputSound')}
                className={midiPiano ? 'mock-switch is-on' : 'mock-switch'} type="button"
                disabled={midiPiano === null || savingPiano} onClick={() => void toggleMidiPiano()}>
                <small>{midiPiano === null ? '…' : scoreT(midiPiano ? 'audioOn' : 'audioOff')}</small><i />
              </button>} />}
            {composedSettings ? <img alt="" aria-hidden="true" className="settings-card__decoration" src={composedSettings.assets.midi} /> : null}
          </section>
          <section className="settings-group settings-card settings-card--theme">
            <div className="group-title"><span>{t('appearance')}</span><small>{t('appearanceDescription')}</small></div>
            <LanguageSetting />
            <div className="settings-theme-content">
              <div className="settings-theme-heading">
                <span className="setting-row__icon"><Icon name="grid" /></span>
                <span className="setting-row__copy"><strong>{t('theme')}</strong><small>{t('currentTheme', { name: getSettingsThemeDisplayName(theme, t) })}</small></span>
              </div>
              <div className="settings-theme-options" role="group" aria-label={t('theme')}>
                {visibleThemeOptions.map((option) => (
                  <SettingsThemeOption
                    active={theme.id === option.id}
                    description={t(`${option.id}Description`)}
                    icon={option.icon}
                    key={option.id}
                    label={t(option.id)}
                    onSelect={() => { void themeManager.selectThemeId(String(option.id)) }}
                    preview={option.id}
                  />
                ))}
              </div>
              {themeRuntime.installed.length ? <div className="settings-external-themes">{themeRuntime.installed.map((record) => (
                <ExternalThemeCard
                  active={theme.source === 'external' && String(theme.id) === record.themeId && theme.version === record.version}
                  key={`${record.themeId}@${record.version}`}
                  onActivate={() => { void themeManager.activateExternal(record).catch(() => {}) }}
                  onInfo={() => setInfoRecord(record)}
                  record={record}
                />
              ))}</div> : null}
            </div>
            {composedSettings ? <img alt="" aria-hidden="true" className="settings-card__decoration" src={composedSettings.assets.theme} /> : null}
          </section>
          <section className="settings-group settings-card settings-card--about">
            <div className="group-title"><span>{t('about')}</span><small>{t('edition')}</small></div>
            <SettingRow description={t('personalEdition')} icon="info" title={t('appTitle', { ns: 'common' })} action={<strong>Android</strong>} />
            <SettingRow description={installedVersionDescription} icon="info" title={t('currentVersion')} action={<strong>{installedVersionAction}</strong>} />
            {__QA_BUILD__ ? (
              <SettingRow description={t('qaUpdateDescription')} icon="refresh" title={t('appUpdates')} action={<strong>{t('unavailable')}</strong>} />
            ) : (
              <SettingRow description={t('updateDescription')} icon="refresh" onClick={() => openAuxiliary('update')} title={t('checkUpdates')} action={<strong>{updaterLabel}</strong>} />
            )}
            <SettingRow
              description="Natural516 / Apache-2.0"
              icon="book"
              onClick={() => { void openSourceRepository() }}
              title={t('openSource')}
              action={<><strong>GitHub</strong><Icon name="chevron" size={18} /></>}
            />
            {composedSettings ? <img alt="" aria-hidden="true" className="settings-card__decoration" src={composedSettings.assets.about} /> : null}
          </section>
        </div>
      </section>
      {infoRecord ? <ThemeInfoDialog active={theme.source === 'external' && String(theme.id) === infoRecord.themeId && theme.version === infoRecord.version} manager={themeManager} onClose={() => setInfoRecord(null)} record={infoRecord} /> : null}
    </ProductFrame>
  )
}

function MidiScreen(): JSX.Element {
  const { t } = useTranslation('midi')
  const { runtime } = useMidiUi()
  const { returnFromAuxiliary } = useAppNavigation()
  const midi = runtime.bluetoothSnapshot
  const status = presentLocalizedMidiStatus(runtime, t)
  const scanActive = midi.scanning ?? (midi.connectionState === 'SCANNING' || midi.connectionState === 'DEVICE_FOUND')
  const [selectedPorts, setSelectedPorts] = useState<Record<string, number>>({})
  const bluetoothAvailable = midi.capabilities?.bluetooth.available
    ?? (midi.bluetoothState === 'ON' && midi.permissionState === 'GRANTED')
  const bluetoothReason = midi.capabilities?.bluetooth.reason
    ?? (midi.permissionState === 'GRANTED' ? 'BLUETOOTH_OFF' : 'PERMISSION_REQUIRED')
  const action = (() => {
    if (midi.connectionState === 'UNSUPPORTED') {
      return { label: t('unsupportedAction'), disabled: true, run: () => {} }
    }
    if (midi.connectionState === 'CONNECTED') {
      return { label: t('disconnect'), disabled: false, run: () => { void runtime.bluetooth.disconnect() } }
    }
    if (scanActive) {
      return { label: t('stopScan'), disabled: false, run: () => { void runtime.bluetooth.stopScan() } }
    }
    return { label: t('refresh'), disabled: false, run: () => { void runtime.midiInput.refresh() } }
  })()

  return (
    <div className="standalone-frame">
      <ProductHeader midiStatusInteractive={false} title={t('title')} onBack={() => returnFromAuxiliary('settings')} />
      <main className="standalone-content" data-midi-devices={midi.discoveredDevices.length > 0}>
        <section className="device-hero">
          <div className="device-orbit"><span><Icon name={midiIcon(midi.activeInput?.transport)} size={42} /></span><i /><i /><i /></div>
          <span className={`connected-label large is-${status.tone}`}><i />{status.label}</span>
          <h1>{midi.connectedDeviceName ?? t('device')}</h1>
          <p>{t('heroDescription', { detail: status.detail })}</p>
          <button className="secondary-action midi-primary-action" disabled={action.disabled} type="button" onClick={action.run}>
            <Icon name={midi.connectionState === 'CONNECTED' ? 'close' : scanActive ? 'stop' : 'refresh'} />{action.label}
          </button>
        </section>
        <section className="device-details">
          <div><small>{t('connectionMethod')}</small><strong>{midi.activeInput ? midi.activeInput.transport === 'usb' ? 'USB MIDI' : 'Bluetooth MIDI' : t('notSelected')}</strong></div>
          <div><small>{t('input')}</small><strong>{midi.activeInput ? t('inputWithPort', { readiness: t(runtime.midiReady ? 'ready' : 'pending'), port: midi.activeInput.portNumber + 1 }) : t(runtime.midiReady ? 'ready' : 'pending')}</strong></div>
          <div><small>{t('practiceState')}</small><strong>{t(runtime.midiReady ? 'canPractice' : 'connectFirst')}</strong></div>
        </section>
        {midi.discoveredDevices.length > 0 ? (
          <section className="midi-device-list" aria-label={t('devices')}>
            <div className="list-heading"><h2>{t('devices')}</h2><span>{t('devicesFound', { count: midi.discoveredDevices.length })}</span></div>
            <div>
              {midi.discoveredDevices.map((device) => {
                const connected = midi.connectionState === 'CONNECTED' && midi.connectedDeviceId === device.id
                const ports = device.outputPorts ?? []
                const needsPort = ports.length > 1 && selectedPorts[device.id] === undefined
                const unavailable = device.transport !== 'usb' && !bluetoothAvailable
                return (
                  <div className="midi-candidate" key={device.id}>
                  {ports.length > 1 ? <label className="midi-port-selector">{t('inputPort')}
                    <select aria-label={t('deviceInputPort', { deviceName: device.name })} value={selectedPorts[device.id] ?? ''} onChange={(event) => setSelectedPorts((previous) => ({ ...previous, [device.id]: Number(event.target.value) }))}>
                      <option value="" disabled>{t('selectPort')}</option>
                      {ports.map((port) => <option key={port.portNumber} value={port.portNumber}>{port.name}</option>)}
                    </select>
                  </label> : null}
                  <button
                    className={connected ? 'is-connected' : ''}
                    disabled={midi.connectionState === 'CONNECTING' || connected || needsPort || unavailable || (device.source === 'midiManager' && ports.length === 0)}
                    type="button"
                    onClick={() => { void runtime.midiInput.connect(device.id, selectedPorts[device.id] ?? ports[0]?.portNumber) }}
                  >
                    <span><Icon name={midiIcon(device.transport)} /></span>
                    <span><strong>{device.name}</strong><small>{device.manufacturer || device.product ? t('candidateDetail', { transport: device.transport === 'usb' ? 'USB MIDI' : 'Bluetooth MIDI', manufacturer: device.manufacturer ?? device.product! }) : device.transport === 'usb' ? 'USB MIDI' : 'Bluetooth MIDI'}</small></span>
                    <em>{t(connected ? 'connected' : needsPort ? 'selectPort' : device.source === 'midiManager' && !ports.length ? 'noInputPort' : 'connect')}</em>
                  </button>
                  </div>
                )
              })}
            </div>
          </section>
        ) : null}
        <section className="device-help">
          <span><Icon name="info" /></span>
          <div>
            <strong>{t('helpTitle')}</strong>
            <p>{t('help')}</p>
            {!bluetoothAvailable ? <p>{t(bluetoothReason === 'PERMISSION_REQUIRED' || bluetoothReason === 'PERMISSION_DENIED' ? 'bluetoothPermission' : bluetoothReason === 'BLUETOOTH_OFF' ? 'bluetoothOffAvailableUsb' : 'bluetoothUnsupported')}</p> : null}
          </div>
          <button className="secondary-action" disabled={!bluetoothAvailable && !['PERMISSION_REQUIRED', 'PERMISSION_DENIED'].includes(bluetoothReason)} type="button" onClick={() => { void (bluetoothAvailable ? runtime.midiInput.scan() : runtime.midiInput.requestPermissions()) }}>
            <Icon name="bluetooth" />{t(bluetoothAvailable ? 'scan' : 'allowDevices')}
          </button>
        </section>
      </main>
    </div>
  )
}

function updaterStatusCopy(status: UpdaterStatus, t: (key: string) => string): { eyebrow: string; title: string; detail: string } {
  return { eyebrow: t(`states.${status}.eyebrow`), title: t(`states.${status}.title`), detail: t(`states.${status}.detail`) }
}

function UpdateScreen(): JSX.Element {
  const { t } = useTranslation('updater')
  const { controller, snapshot } = useUpdaterUi()
  const { returnFromAuxiliary } = useAppNavigation()
  const copy = updaterStatusCopy(snapshot.status, t)
  const currentVersion = snapshot.installed ? `V${snapshot.installed.versionName} · ${snapshot.installed.versionCode}` : t('reading')
  const targetVersion = snapshot.manifest ? `V${snapshot.manifest.versionName} · ${snapshot.manifest.versionCode}` : '—'
  const action: { label: string; disabled: boolean; run: () => void; secondary?: boolean } = (() => {
    if (snapshot.status === 'checking' || snapshot.status === 'verifying') {
      return { label: t('processing'), disabled: true, run: () => {} }
    }
    if (snapshot.status === 'downloading') {
      return { label: t('cancel'), disabled: false, run: () => { void controller.cancelDownload() }, secondary: true }
    }
    if (snapshot.status === 'updateAvailable') {
      return { label: t('download'), disabled: false, run: () => { void controller.download() } }
    }
    if (snapshot.status === 'readyToInstall') {
      return { label: t('install'), disabled: false, run: () => { void controller.install() } }
    }
    if (snapshot.status === 'installPermissionRequired') {
      return { label: t('settings'), disabled: false, run: () => { void controller.openInstallSettings() } }
    }
    if (snapshot.status === 'installerLaunched') {
      return { label: t('waiting'), disabled: true, run: () => {} }
    }
    if (snapshot.status === 'error') {
      if (!snapshot.retryAction) return { label: t('cannotContinue'), disabled: true, run: () => {} }
      return { label: t(snapshot.retryAction === 'download' ? 'retryDownload' : snapshot.retryAction === 'install' ? 'retryInstall' : 'retryCheck'), disabled: false, run: () => { void controller.retry() } }
    }
    return { label: t(snapshot.status === 'upToDate' ? 'checkAgain' : 'check'), disabled: false, run: () => { void controller.check() } }
  })()
  const icon: IconName = snapshot.status === 'error'
    ? 'close'
    : snapshot.status === 'upToDate' || snapshot.status === 'readyToInstall'
      ? 'check'
      : 'refresh'

  return (
    <div className="standalone-frame">
      <ProductHeader title={t('title')} onBack={() => returnFromAuxiliary('settings')} />
      <main className="update-content">
        <section className={`update-card is-${snapshot.status}`} aria-live="polite">
          <div className="update-illustration"><Icon name={icon} size={52} /><span /></div>
          <span className="eyebrow">{copy.eyebrow}</span>
          <h1>{copy.title}</h1>
          <p>{snapshot.errorCode ? presentUpdaterError(snapshot.errorCode, t) : snapshot.errorMessage ?? copy.detail}</p>
          <div className="version-line"><span>{t('current')}</span><strong>{currentVersion}</strong></div>
          <div className="version-line"><span>{t('target')}</span><strong>{targetVersion}</strong></div>
          {snapshot.manifest && snapshot.status === 'updateAvailable' ? (
            <div className="update-release-notes" aria-label={t('notesLabel')}>
              <strong>{t('notesTitle')}</strong>
              {snapshot.manifest.releaseNotes.length > 0
                ? <ul>{snapshot.manifest.releaseNotes.map((note, index) => <li key={`${index}-${note}`}>{note}</li>)}</ul>
                : <p>{t('noNotes')}</p>}
            </div>
          ) : null}
          {snapshot.status === 'downloading' && snapshot.progress ? (
            <div className="update-progress" aria-label={t('progress', { percent: Math.round(snapshot.progress.percent) })}>
              <div><span style={{ width: `${snapshot.progress.percent}%` }} /></div>
              <small>{Math.round(snapshot.progress.percent)}% · {Math.round(snapshot.progress.receivedBytes / 1024)} / {Math.round(snapshot.progress.totalBytes / 1024)} KiB</small>
            </div>
          ) : null}
          <button className={`${action.secondary ? 'secondary-action' : 'primary-action'} is-wide`} disabled={action.disabled} type="button" onClick={action.run}>
            <Icon name={snapshot.status === 'readyToInstall' ? 'chevron' : 'refresh'} />{action.label}
          </button>
          {snapshot.status === 'installPermissionRequired' ? (
            <button className="update-inline-action" type="button" onClick={() => { void controller.refreshInstallPermission() }}>{t('permissionRecheck')}</button>
          ) : null}
          <small className="update-security-note">{t('securityNote')}</small>
        </section>
      </main>
    </div>
  )
}

function ReviewDock({
  active,
  chordCaseId,
  chordMockStateId,
  onChordCaseChange,
  onChordMockStateChange,
  runtime,
  snapshot
}: {
  active: ScreenId
  chordCaseId: string
  chordMockStateId: ChordPreviewStateId
  onChordCaseChange: (value: string) => void
  onChordMockStateChange: (value: ChordPreviewStateId) => void
  runtime: AndroidSightReadingRuntime
  snapshot: SightRuntimeSnapshot
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const [midiNumber, setMidiNumber] = useState('60')
  const metrics = useViewportMetrics()
  const reviewScreens = __QA_BUILD__ ? screens.filter((screen) => screen.id !== 'update') : screens
  const activeLabel = reviewScreens.find((screen) => screen.id === active)?.shortLabel ?? '首页'
  const canAnswer = snapshot.status === 'running' && snapshot.phase === 'answering' && !snapshot.isPaused
  const reports = runtime.reports.list()
  const latestReport = runtime.reports.latest()
  const nativeDebug = Capacitor.isNativePlatform()
  const midi = runtime.bluetoothSnapshot
  const midiStatus = presentMidiStatus(runtime)
  const developmentInputActive = runtime.midiSource === 'development'

  const selectScreen = (target: ScreenId): void => {
    if (target === 'sight-active' && snapshot.status !== 'running') runtime.start()
    navigate(target)
    setOpen(false)
  }

  return (
    <div className={`review-dock ${open ? 'is-open' : ''}`}>
      <button className="review-dock__trigger" type="button" onClick={() => setOpen((value) => !value)}>
        <span>{nativeDebug ? 'A3.1 · DEBUG' : 'A3.1 · DEV'}</span><strong>{activeLabel}</strong><Icon name="chevron" size={16} />
      </button>
      {open ? (
        <div className="review-dock__menu">
          <div><strong>Human UI Review</strong><button aria-label="关闭状态列表" type="button" onClick={() => setOpen(false)}><Icon name="close" size={18} /></button></div>
          {reviewScreens.map((screen) => (
            <button
              className={screen.id === active ? 'is-active' : ''}
              key={screen.id}
              type="button"
              onClick={() => selectScreen(screen.id)}
            >
              <span>{screen.label}</span>{screen.id === active ? <Icon name="check" size={18} /> : null}
            </button>
          ))}
          {active === 'chord-practice' ? (
            <section className="developer-chord" aria-label="和弦静态界面检查控制">
              <div className="developer-midi__heading">
                <span>DEVELOPMENT ONLY</span>
                <strong>Chord V1 运行 / 静态状态</strong>
              </div>
              <label>
                <span>UI STATE</span>
                <select value={chordMockStateId} onChange={(event) => onChordMockStateChange(event.target.value as ChordPreviewStateId)}>
                  <option value="live">LIVE · REAL RUNTIME</option>
                  {CHORD_MOCK_STATES.map((state) => <option key={state.id} value={state.id}>{state.label}</option>)}
                </select>
              </label>
              <label>
                <span>QA CASE</span>
                <select value={chordCaseId} onChange={(event) => onChordCaseChange(event.target.value)}>
                  {CHORD_MOCK_CASES.map((item) => <option key={item.id} value={item.id}>{item.qaLabel}</option>)}
                </select>
              </label>
              <small>LIVE 使用真实 Runtime；其余选项仅覆盖静态画面，不改变判题或保存记录。</small>
            </section>
          ) : null}
          {SHOW_DEVELOPMENT_TOOLS ? (
            <section className="developer-midi" aria-label="开发模拟 MIDI 控制">
              <div className="developer-midi__heading">
                <span>DEVELOPMENT ONLY</span>
                <strong>MIDI 输入源</strong>
              </div>
              <div className="developer-midi__source" role="group" aria-label="DEBUG MIDI 输入源">
                <button className={!developmentInputActive ? 'is-active' : ''} type="button" onClick={() => runtime.setMidiInputSource(midi.activeInput?.transport ?? 'bluetooth')}>真实 MIDI 输入</button>
                <button className={developmentInputActive ? 'is-active' : ''} type="button" onClick={() => runtime.setMidiInputSource('development')}>开发模拟 MIDI</button>
              </div>
              <div className="developer-midi__status">
                <span>目标 <strong>{snapshot.currentTargetNotes.map((note) => note.noteName).join(' + ') || '—'}</strong></span>
                <span>阶段 <strong>{snapshot.phase}</strong></span>
                <span>来源 <strong>{developmentInputActive ? 'DEVELOPMENT' : midi.activeInput?.transport === 'usb' ? 'REAL USB' : 'REAL BLUETOOTH'}</strong></span>
              </div>
              <div className="developer-midi__actions">
                <button disabled={!canAnswer || !developmentInputActive} type="button" onClick={() => runtime.sendCorrect()}>答对</button>
                <button disabled={!canAnswer || !developmentInputActive} type="button" onClick={() => runtime.sendWrong()}>答错</button>
              </div>
              <div className="developer-midi__exact">
                <input
                  aria-label="指定 MIDI note number"
                  inputMode="numeric"
                  max="127"
                  min="0"
                  type="number"
                  value={midiNumber}
                  onChange={(event) => setMidiNumber(event.target.value)}
                />
                <button disabled={!canAnswer || !developmentInputActive} type="button" onClick={() => runtime.sendMidi(Number(midiNumber))}>发送 NOTE_ON</button>
              </div>
              <button className="developer-midi__restart" type="button" onClick={() => { runtime.restart(); navigate('sight-active') }}>
                重新开始开发会话
              </button>
              <small>normalized NOTE_ON → shared controller；真实 {getSightReadingAnswerTimeoutMs(runtime.settings) / 1000} 秒 timeout 没有快捷按钮。</small>
              <small>内存报告 {reports.length} 份{latestReport ? ` · 最近：${latestReport.completionState} / ${latestReport.completedQuestions} 题` : ''}</small>
              <div className="bluetooth-midi-diagnostic">
                <strong>MIDI INPUT DIAGNOSTICS</strong>
                <span><b>transport</b>{midi.activeInput?.transport ?? '—'}</span>
                <span><b>generation</b>{midi.activeInput?.connectionGeneration ?? midi.connectionGeneration ?? '—'}</span>
                <span><b>delivery epoch</b>{midi.deliveryEpoch ?? '—'}</span>
                <span><b>reason</b>{midi.reasonCode ?? '—'}</span>
                <span><b>native error</b>{midi.lastError ?? '—'}</span>
                <span><b>permission</b>{midi.permissionState}</span>
                <span><b>Android API</b>{midi.androidApiLevel || 'browser'}</span>
                <span><b>Bluetooth</b>{midi.bluetoothState}</span>
                <span><b>connection</b>{midi.connectionState}</span>
                <span><b>device</b>{midi.connectedDeviceName ?? midi.discoveredDevices[0]?.name ?? '—'}</span>
                <span><b>identity</b>{midi.connectedDeviceId ?? midi.discoveredDevices[0]?.id ?? '—'}</span>
                <span><b>source</b>{midi.discoveredDevices[0]?.source ?? '—'}</span>
                <span><b>service</b>{midi.discoveredDevices[0]?.serviceUuids?.join(', ') ?? midi.scanServiceUuid}</span>
                <span><b>port</b>{midi.midiPortState}</span>
                <span><b>messages</b>{midi.diagnostics.receivedMessageCount}</span>
                <span><b>raw</b>{midi.diagnostics.lastRawMessage}</span>
                <span><b>normalized</b>{midi.diagnostics.lastNormalizedEvent
                  ? `${midi.diagnostics.lastNormalizedEvent.type} ${midi.diagnostics.lastNormalizedEvent.midiNumber ?? ''}`
                  : '—'}</span>
                <span><b>event id</b>{midi.diagnostics.lastNormalizedEvent?.id ?? '—'}</span>
                <span><b>timestamp</b>{midi.diagnostics.lastNormalizedEvent?.timestamp.toFixed(3) ?? '—'}</span>
                <span><b>native ns</b>{midi.diagnostics.lastNativeTimestampNanos ?? '—'}</span>
                <span><b>channel</b>{midi.diagnostics.lastChannel ?? '—'}</span>
                <span><b>controller</b>{midi.diagnostics.lastController}</span>
                <span><b>disconnect/reconnect</b>{midi.disconnectCount}/{midi.reconnectCount}</span>
                <span><b>status</b>{midiStatus.label}</span>
              </div>
            </section>
          ) : null}
          {SHOW_DEVELOPMENT_TOOLS && metrics ? (
            <div className="viewport-diagnostic">
              <strong>{nativeDebug ? 'DEVICE-001-APP viewport' : 'DEVICE-001 viewport'}</strong>
              <span><b>inner</b>{Math.round(metrics.innerWidth)} × {Math.round(metrics.innerHeight)}</span>
              <span><b>usable</b>{Math.round(metrics.usableWidth)} × {Math.round(metrics.usableHeight)}</span>
              <span><b>visual</b>{Math.round(metrics.visualWidth)} × {Math.round(metrics.visualHeight)}</span>
              <span><b>screen</b>{metrics.screenWidth} × {metrics.screenHeight}</span>
              <span><b>DPR</b>{metrics.dpr}</span>
              <span><b>insets</b>{metrics.safeArea.top}/{metrics.safeArea.right}/{metrics.safeArea.bottom}/{metrics.safeArea.left}</span>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function OrientationNotice(): JSX.Element {
  const { t } = useTranslation('navigation')
  return <div className="orientation-notice"><div className="rotate-device">↻</div><h1>{t('landscapeTitle')}</h1><p>{t('landscapeDescription')}</p></div>
}

function PersistenceErrorNotice({ runtime }: { runtime: AndroidSightReadingRuntime }): JSX.Element | null {
  const { t } = useTranslation('sightReading')
  const persistence = runtime.persistenceSnapshot
  if (persistence.settingsStatus !== 'error' && persistence.reportStatus !== 'error') return null
  const retry = async (): Promise<void> => {
    if (persistence.settingsStatus === 'error') await runtime.retrySettingsPersistence()
    if (persistence.reportStatus === 'error') await runtime.retryReportPersistence()
  }
  return (
    <aside className="persistence-error" role="alert">
      <span><strong>{t('saveFailed')}</strong><small>{t('saveFailedHelp')}</small></span>
      <button type="button" onClick={() => { void retry() }}>{t('retry')}</button>
    </aside>
  )
}

function ChordPersistenceErrorNotice({ persistence }: { persistence: ChordPersistenceSnapshot }): JSX.Element | null {
  const { t } = useTranslation('chordPractice')
  if (persistence.status !== 'error') return null
  return (
    <aside className="persistence-error" role="alert">
      {persistence.errorContext === 'save'
        ? <span><strong>{t('saveFailed')}</strong><small>{t('saveFailedHelp')}</small></span>
        : <span><strong>{t('readFailed')}</strong><small>{t('readFailedHelp')}</small></span>}
    </aside>
  )
}

function IntervalPersistenceErrorNotice({
  coordinator,
  persistence
}: {
  coordinator: IntervalReportPersistenceCoordinator
  persistence: IntervalPersistenceSnapshot
}): JSX.Element | null {
  const { t } = useTranslation('intervalPractice')
  if (persistence.status !== 'error') return null
  return (
    <aside className="persistence-error" role="alert">
      {persistence.errorContext === 'save'
        ? <span><strong>{t('saveFailed')}</strong><small>{t('saveFailedDetail')}</small></span>
        : <span><strong>{t('readFailed')}</strong><small>{t('readFailedDetail')}</small></span>}
      <button type="button" onClick={() => { void coordinator.retryPending() }}>{t('retry')}</button>
    </aside>
  )
}

function ThemeRecoveryMessage(): JSX.Element {
  const { t } = useTranslation('themeManagement')
  return <main className="persistence-loading" role="alert"><span className="eyebrow">{t('recoveryTitle')}</span><h1>{t('recoveryDetail')}</h1></main>
}

function MusicStaffRenderer(props: Parameters<typeof BaseMusicStaffRenderer>[0]): JSX.Element {
  const { t } = useTranslation('common')
  return <BaseMusicStaffRenderer {...props} fontErrorLabel={t('fontFailed')} />
}

class ThemeRecoveryBoundary extends Component<{ children: ReactNode; manager: ThemeRuntimeManager; theme: ThemeDefinition }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }
  static getDerivedStateFromError(error: Error): { error: Error } { return { error } }
  componentDidCatch(error: Error, _info: ErrorInfo): void {
    const isThemeFailure = this.props.theme.source === 'external' && /(THEME|ASSET|RECIPE|CAPABILITY|TOKEN|PARAMETER)/i.test(error.message)
    if (isThemeFailure) void this.props.manager.recoverExternal('THEME_RUNTIME_EXCEPTION', error.message)
  }
  render(): ReactNode {
    if (!this.state.error) return this.props.children
    const isThemeFailure = this.props.theme.source === 'external' && /(THEME|ASSET|RECIPE|CAPABILITY|TOKEN|PARAMETER)/i.test(this.state.error.message)
    if (!isThemeFailure) throw this.state.error
    return <ThemeRecoveryMessage />
  }
}

function App({ runtime, themeManager }: { runtime: AndroidSightReadingRuntime; themeManager: ThemeRuntimeManager }): JSX.Element {
  const { t: analysisT } = useTranslation('sightAnalysis')
  const themeRuntime = useThemeRuntime(themeManager)
  const snapshot = useSightReadingRuntime(runtime)
  const activeSessionHost = useMemo(() => new ActivePracticeSessionHost(), [])
  const chordRuntime = useMemo(() => new ChordPracticeRuntime({
    clock: { now: () => performance.now() },
    scheduler: {
      schedule: (callback, delayMs) => window.setTimeout(callback, delayMs),
      cancel: (id) => window.clearTimeout(id)
    },
    rng: () => Math.random()
  }), [])
  const chordKeepAwakeSnapshot = useChordPracticeRuntime(chordRuntime)
  const intervalRuntime = useMemo(() => new IntervalPracticeSessionRuntime({
    clock: { now: () => performance.now() },
    scheduler: {
      schedule: (callback, delayMs) => window.setTimeout(callback, delayMs),
      cancel: (id) => window.clearTimeout(id)
    },
    rng: () => Math.random()
  }), [])
  const intervalSnapshot = useIntervalPracticeRuntime(intervalRuntime)
  const practiceKeepAwake = useMemo(() => createPracticeKeepAwakeController(), [])
  const updater = useMemo(() => createAndroidUpdaterController(), [])
  const chordSettingsRepository = useMemo(() => new ChordSettingsRepository(CapacitorPreferencesBackend), [])
  const intervalSettingsRepository = useMemo(() => new IntervalPracticeSettingsRepository(CapacitorPreferencesBackend), [])
  const chordReportRepository = useMemo(() => new ChordReportRepository(CapacitorPreferencesBackend), [])
  const chordPersistence = useMemo(() => new ChordReportPersistenceCoordinator(chordReportRepository), [chordReportRepository])
  const chordPersistenceSnapshot = useChordPersistence(chordPersistence)
  const intervalReportRepository = useMemo(() => new IntervalReportRepository(CapacitorPreferencesBackend), [])
  const intervalPersistence = useMemo(() => new IntervalReportPersistenceCoordinator(intervalReportRepository), [intervalReportRepository])
  const intervalPersistenceSnapshot = useIntervalPersistence(intervalPersistence)
  const updaterSnapshot = useUpdaterSnapshot(updater)
  const settings = runtime.settings
  const [screen, setScreen] = useState<ScreenId>(() => readScreen())
  const [appForeground, setAppForeground] = useState(true)
  const screenRef = useRef<ScreenId>(screen)
  const scoreEntry = useRef<'home'|'practice'>('practice')
  const scoreAuxiliary = useRef<ScreenId|null>(null)
  const activeTheme = themeRuntime.activeTheme ?? resolveTheme('light')
  const [chordCaseId, setChordCaseId] = useState(DEFAULT_CHORD_MOCK_CASE_ID)
  const [chordMockStateId, setChordMockStateId] = useState<ChordPreviewStateId>('live')
  const [chordQuestionCount, setChordQuestionCount] = useState<ChordQuestionCount>(20)
  const [chordPracticeMode, setChordPracticeMode] = useState<ChordPracticeMode>('comprehensive')
  const [chordSettings, setChordSettings] = useState<ChordSettings>(DEFAULT_CHORD_SETTINGS)
  const [chordSettingsReady, setChordSettingsReady] = useState(false)
  const [intervalSettings, setIntervalSettings] = useState<IntervalPracticeSettings>(DEFAULT_INTERVAL_PRACTICE_SETTINGS)
  const [intervalSettingsReady, setIntervalSettingsReady] = useState(false)
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all')
  const [selectedChordRecordId, setSelectedChordRecordId] = useState<string | null>(null)
  const [selectedSightRecordId, setSelectedSightRecordId] = useState<string | null>(null)
  const [selectedIntervalRecordId, setSelectedIntervalRecordId] = useState<string | null>(null)

  useEffect(() => {
    void chordPersistence.initialize()
  }, [chordPersistence])

  useEffect(() => {
    void intervalPersistence.initialize()
  }, [intervalPersistence])

  useEffect(() => {
    let active = true
    void chordSettingsRepository.load().then((loaded) => {
      if (active) {
        setChordSettings(loaded)
        setChordSettingsReady(true)
      }
    }).catch(() => {
      if (active) {
        setChordSettings(DEFAULT_CHORD_SETTINGS)
        setChordSettingsReady(true)
      }
    })
    return () => { active = false }
  }, [chordSettingsRepository])

  useEffect(() => {
    let active = true
    void intervalSettingsRepository.load().then((loaded) => {
      if (active) {
        setIntervalSettings(loaded)
        setIntervalSettingsReady(true)
      }
    }).catch(() => {
      if (active) {
        setIntervalSettings(DEFAULT_INTERVAL_PRACTICE_SETTINGS)
        setIntervalSettingsReady(true)
      }
    })
    return () => { active = false }
  }, [intervalSettingsRepository])

  const updateChordSettings = (changes: Partial<Pick<ChordSettings, 'sequentialKey' | 'showChordTones'>>): void => {
    setChordSettings((current) => {
      const next: ChordSettings = Object.freeze({ ...current, ...changes })
      void chordSettingsRepository.save(next).catch(() => {})
      return next
    })
  }

  const updateIntervalSettings = (changes: IntervalPracticeSettingChanges): void => {
    setIntervalSettings((current) => {
      const next: IntervalPracticeSettings = Object.freeze({ ...current, ...changes })
      void intervalSettingsRepository.save(next).catch(() => {})
      return next
    })
  }

  useEffect(() => {
    void runtime.startMidi()
  }, [runtime])

  useEffect(() => {
    const unsubscribe = runtime.midiRouter.subscribe((event) => chordRuntime.handleMidi(event))
    return unsubscribe
  }, [chordRuntime, runtime])

  const chordTransportReady = runtime.midiReady
  const chordInputBoundary = `${runtime.midiSource}:${runtime.midiBoundaryVersion}`
  const previousChordTransportReady = useRef<{ ready: boolean; boundary: string } | null>(null)
  useEffect(() => {
    const previous = previousChordTransportReady.current
    if (previous?.ready === chordTransportReady && previous.boundary === chordInputBoundary) return
    previousChordTransportReady.current = { ready: chordTransportReady, boundary: chordInputBoundary }
    if (previous && previous.boundary !== chordInputBoundary && chordTransportReady) chordRuntime.handleTransportLost()
    if (chordTransportReady) chordRuntime.handleTransportReady()
    else chordRuntime.handleTransportLost()
  }, [chordRuntime, chordTransportReady, chordInputBoundary])

  useEffect(() => {
    if (!__QA_BUILD__) void updater.initialize()
    return () => { void updater.dispose() }
  }, [updater])

  useEffect(() => {
    const updateScreen = (): void => setScreen(readScreen())
    window.addEventListener('hashchange', updateScreen)
    if (!window.location.hash) navigate('home')
    return () => window.removeEventListener('hashchange', updateScreen)
  }, [])

  useEffect(() => {
    screenRef.current = screen
    if (screen !== scoreAuxiliary.current) scoreAuxiliary.current = null
  }, [screen])

  const keepPracticeAwake = shouldKeepPracticeAwake({
    appForeground,
    screen,
    sightStatus: snapshot.status,
    sightPaused: snapshot.isPaused,
    chordStatus: chordKeepAwakeSnapshot.status,
    intervalStatus: intervalSnapshot.status
  })

  useEffect(() => {
    void practiceKeepAwake.setEnabled(keepPracticeAwake)
  }, [keepPracticeAwake, practiceKeepAwake])

  useEffect(() => () => {
    void practiceKeepAwake.dispose()
  }, [practiceKeepAwake])

  const openAuxiliary = useCallback((destination: 'midi' | 'update' | 'score-practice'): void => {
    const origin = screenRef.current
    if (origin === destination) return
    if (destination === 'score-practice') {
      scoreEntry.current = origin === 'home' ? 'home' : 'practice'
      navigate(destination)
      return
    }
    if (origin === 'score-practice') scoreAuxiliary.current = destination
    activeSessionHost.rememberAuxiliaryReturn(origin, destination)

    const sightPracticeScreens: ScreenId[] = [
      'sight-active', 'sight-correct', 'sight-wrong', 'sight-timeout', 'sight-early-end'
    ]
    if (sightPracticeScreens.includes(origin) && runtime.snapshot.status === 'running' && !runtime.snapshot.isPaused) {
      runtime.pause()
    }
    if (origin === 'chord-practice') {
      const chordStatus = chordRuntime.snapshot.status
      if (chordStatus === 'RUNNING' || chordStatus === 'SUCCESS_FEEDBACK') {
        chordRuntime.pause('manual-pause')
      }
    }
    if (origin === 'interval-active') intervalRuntime.pause()
    navigate(destination)
  }, [activeSessionHost, chordRuntime, intervalRuntime, runtime])

  const returnFromAuxiliary = useCallback((fallback: ScreenId): void => {
    navigate(activeSessionHost.consumeAuxiliaryReturn(screenRef.current, fallback) as ScreenId)
  }, [activeSessionHost])
  const exitScoreLibrary = useCallback(() => navigate(scoreEntry.current), [])

  const openChordReportDetail = useCallback((recordId: string, filter: HistoryFilter): void => {
    setHistoryFilter(filter)
    setSelectedChordRecordId(recordId)
    navigate('chord-report-detail')
  }, [])

  const closeChordReportDetail = useCallback((): void => {
    setSelectedChordRecordId(null)
    navigate('history')
  }, [])

  const openIntervalReportDetail = useCallback((recordId: string, filter: HistoryFilter): void => {
    setHistoryFilter(filter)
    setSelectedIntervalRecordId(recordId)
    navigate('interval-report-detail')
  }, [])

  const closeIntervalReportDetail = useCallback((): void => {
    setSelectedIntervalRecordId(null)
    navigate('history')
  }, [])

  const endSightPractice = useCallback((saveReport = true): void => {
    const active = activeSessionHost.current
    runtime.stop(saveReport)
    if (active?.module === 'sight') activeSessionHost.end(active.id)
    navigate('sight-ready')
  }, [activeSessionHost, runtime])

  const endChordPractice = useCallback((saveReport = true): void => {
    const active = activeSessionHost.current
    chordRuntime.stop()
    if (active?.module === 'chord') {
      const finalizedNow = activeSessionHost.end(active.id)
      if (finalizedNow && saveReport) void chordPersistence.finalize(active.id, chordRuntime.snapshot, 'stopped')
    }
    navigate('chord-mode-select')
  }, [activeSessionHost, chordPersistence, chordRuntime])

  const finalizeIntervalPractice = useCallback((completionStatus: IntervalPracticeReportDraft['completionStatus']): void => {
    const active = activeSessionHost.current
    if (completionStatus === 'STOPPED') intervalRuntime.stop()
    if (active?.module === 'interval') {
      const snapshotAtFinish = intervalRuntime.snapshot
      const finalizedNow = activeSessionHost.end(active.id)
      if (!finalizedNow) return
      void intervalPersistence.finalize(active.id, snapshotAtFinish, completionStatus)
      navigate('interval-result')
    }
  }, [activeSessionHost, intervalPersistence, intervalRuntime])

  const endIntervalPractice = useCallback((saveReport = true): void => {
    if (saveReport) { finalizeIntervalPractice('STOPPED'); return }
    const active = activeSessionHost.current
    intervalRuntime.stop()
    if (active?.module === 'interval') activeSessionHost.end(active.id)
    navigate('interval-practice')
  }, [activeSessionHost, finalizeIntervalPractice, intervalRuntime])
  const completeIntervalPractice = useCallback((): void => finalizeIntervalPractice('COMPLETED'), [finalizeIntervalPractice])

  useEffect(() => {
    const active = activeSessionHost.current
    if (snapshot.status === 'finished' && active?.module === 'sight') {
      activeSessionHost.finalize(active.id)
    }
  }, [activeSessionHost, snapshot.status])

  useEffect(() => chordRuntime.subscribe(() => {
    const active = activeSessionHost.current
    const current = chordRuntime.snapshot
    if (active?.module === 'chord' && current.status !== 'IDLE' && current.status !== 'STOPPED') {
      chordPersistence.beginSession(active.id)
    }
    if (current.status === 'SESSION_COMPLETE' && active?.module === 'chord') {
      const finalizedNow = activeSessionHost.finalize(active.id)
      if (finalizedNow) void chordPersistence.finalize(active.id, current, 'completed')
    }
  }), [activeSessionHost, chordPersistence, chordRuntime])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    let disposed = false
    const removeListeners: Array<() => Promise<void>> = []

    void CapacitorApp.addListener('backButton', () => {
      const currentScreen = screenRef.current
      const currentSnapshot = runtime.snapshot
      const practiceScreens: ScreenId[] = [
        'sight-active', 'sight-correct', 'sight-wrong', 'sight-timeout'
      ]

      if (currentScreen === 'midi' || currentScreen === 'update') {
        returnFromAuxiliary('settings')
        return
      }
      if (currentScreen === 'score-practice') {
        window.dispatchEvent(new Event('score-request-back'))
        return
      }

      if (currentScreen === 'chord-report-detail') {
        closeChordReportDetail()
        return
      }

      if (currentScreen === 'interval-report-detail') {
        closeIntervalReportDetail()
        return
      }

      if ((currentScreen === 'sight-early-end' || practiceScreens.includes(currentScreen)) && currentSnapshot.status === 'running') {
        window.dispatchEvent(new CustomEvent('practice-request-end'))
        return
      }

      if (currentSnapshot.status === 'running') {
        navigate(getPracticeScreen(runtime))
        return
      }

      if (currentScreen === 'chord-practice') {
        window.dispatchEvent(new CustomEvent('practice-request-end'))
        return
      }

      if (currentScreen === 'interval-active') {
        window.dispatchEvent(new CustomEvent('practice-request-end'))
        return
      }

      const parentScreen: Partial<Record<ScreenId, ScreenId>> = {
        'sight-ready': 'practice',
        'sight-result': 'practice',
        'sight-report-detail': 'history',
        'sight-analysis': 'history',
        'chord-mode-select': 'practice',
        'chord-practice': 'chord-mode-select',
        'interval-practice': 'practice',
        'interval-active': 'interval-practice',
        'interval-result': 'interval-practice',
        'interval-report-detail': 'history',
        'chord-report-detail': 'history',
        'chord-query-tool': 'tools',
        'scale-key-signature-tool': 'tools',
        'interval-query-tool': 'tools',
        practice: 'home',
        tools: 'home',
        history: 'home',
        settings: 'home',
        midi: 'settings',
        update: 'settings'
      }
      const parent = parentScreen[currentScreen]
      if (parent) {
        navigate(parent)
        return
      }

      void CapacitorApp.minimizeApp()
    }).then((handle) => {
      if (disposed) {
        void handle.remove()
        return
      }
      removeListeners.push(() => handle.remove())
    })

    void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        setAppForeground(true)
        void runtime.resumeFromAppLifecycle()
        if (!__QA_BUILD__) void updater.refreshInstallPermission()
      } else {
        setAppForeground(false)
        void practiceKeepAwake.setEnabled(false)
        chordRuntime.pause('background')
        intervalRuntime.pause()
        void runtime.suspendForAppLifecycle()
      }
    }).then((handle) => {
      if (disposed) {
        void handle.remove()
        return
      }
      removeListeners.push(() => handle.remove())
    })

    return () => {
      disposed = true
      for (const remove of removeListeners) void remove()
    }
  }, [chordRuntime, closeChordReportDetail, closeIntervalReportDetail, endChordPractice, intervalRuntime, practiceKeepAwake, returnFromAuxiliary, runtime, updater])

  useLayoutEffect(() => {
    applyThemeDefinition(document.documentElement, activeTheme)
  }, [activeTheme])

  useEffect(() => {
    if (activeTheme.source !== 'external') return
    const handleAssetError = (event: Event): void => {
      const target = event.target
      if (target instanceof HTMLImageElement && target.src.includes('_capacitor_file_')) void themeManager.recoverExternal('ASSET_RUNTIME_LOAD_FAILED', target.src)
    }
    document.addEventListener('error', handleAssetError, true)
    return () => document.removeEventListener('error', handleAssetError, true)
  }, [activeTheme, themeManager])

  useEffect(() => {
    const dynamicScreens: ScreenId[] = [
      'sight-active', 'sight-correct', 'sight-wrong',
      'sight-timeout', 'sight-early-end', 'sight-result'
    ]
    if (!dynamicScreens.includes(screen) || screen === 'sight-early-end') return
    const expected = getPracticeScreen(runtime)
    if (screen !== expected) navigate(expected)
  }, [runtime, screen, snapshot.phase, snapshot.result, snapshot.status])

  const startPractice = (): void => {
    activeSessionHost.begin('sight', 'sight-active')
    runtime.start()
    navigate('sight-active')
  }

  const startIntervalPractice = (): void => {
    const active = activeSessionHost.begin('interval', 'interval-active')
    intervalPersistence.beginSession(active.id)
    intervalRuntime.start(intervalSettings)
    navigate('interval-active')
  }

  const content = (() => {
    switch (screen) {
      case 'score-practice': return null
      case 'home': return <HomeScreen chordHistory={chordPersistenceSnapshot} chordPersistence={chordPersistence} intervalSettingsReady={intervalSettingsReady} settings={settings} theme={activeTheme} scorePracticeEnabled={SCORE_PRACTICE_ENABLED} />
      case 'practice': return <PracticeHubScreen chordHistory={chordPersistenceSnapshot} chordPersistence={chordPersistence} intervalSettingsReady={intervalSettingsReady} settings={settings} theme={activeTheme} scorePracticeEnabled={SCORE_PRACTICE_ENABLED} onOpenScore={() => openAuxiliary('score-practice')} />
      case 'tools': return <ToolsHubScreen theme={activeTheme} />
      case 'chord-query-tool': return <ChordQueryToolScreen theme={activeTheme} />
      case 'scale-key-signature-tool': return <ScaleKeySignatureToolScreen theme={activeTheme} />
      case 'interval-query-tool': return <IntervalQueryToolScreen theme={activeTheme} />
      case 'interval-practice': return <IntervalPracticeSetupScreen onSettingsChange={updateIntervalSettings} onStart={startIntervalPractice} settings={intervalSettings} />
      case 'interval-active': return <IntervalPracticeActiveScreen midiRuntime={runtime} onRequestEnd={endIntervalPractice} onSessionComplete={completeIntervalPractice} runtime={intervalRuntime} snapshot={intervalSnapshot} theme={activeTheme} />
      case 'interval-result': return intervalPersistenceSnapshot.latestReport
        ? <IntervalResultScreen report={intervalPersistenceSnapshot.latestReport} />
        : <IntervalPracticeSetupScreen onSettingsChange={updateIntervalSettings} onStart={startIntervalPractice} settings={intervalSettings} />
      case 'chord-mode-select': return <ChordModeSelectScreen settingsReady={chordSettingsReady} onSelectMode={(mode) => { activeSessionHost.begin('chord', 'chord-practice'); setChordPracticeMode(mode); navigate('chord-practice') }} />
      case 'sight-ready': return <SightReadyScreen onSettingsChange={(changes) => { void runtime.updateSettings(changes) }} onStart={startPractice} settings={settings} />
      case 'sight-active':
      case 'sight-correct':
      case 'sight-wrong':
      case 'sight-timeout':
      case 'sight-early-end':
        return <SightFocusScreen onStopAndSave={endSightPractice} runtime={runtime} screen={screen} settings={settings} snapshot={snapshot} theme={activeTheme} />
      case 'sight-result':
        return snapshot.report
          ? <SightResultScreen report={snapshot.report} />
          : <SightReadyScreen onSettingsChange={(changes) => { void runtime.updateSettings(changes) }} onStart={startPractice} settings={settings} />
      case 'chord-practice': return (
        <ChordPracticeScreen
          caseId={chordCaseId}
          chordSettings={chordSettings}
          mode={chordPracticeMode}
          previewStateId={chordMockStateId}
          runtime={chordRuntime}
          midiRuntime={runtime}
          onExplicitEnd={endChordPractice}
          onChordSettingsChange={updateChordSettings}
          onQuestionCountChange={setChordQuestionCount}
          questionCount={chordQuestionCount}
          theme={activeTheme}
        />
      )
      case 'history': return (
        <HistoryScreen
          chordHistory={chordPersistenceSnapshot}
          chordPersistence={chordPersistence}
          filter={historyFilter}
          intervalHistory={intervalPersistenceSnapshot}
          intervalPersistence={intervalPersistence}
          onFilterChange={setHistoryFilter}
          onOpenChordReport={openChordReportDetail}
          onOpenIntervalReport={openIntervalReportDetail}
          onOpenSightReport={(recordId, filter) => { setHistoryFilter(filter); setSelectedSightRecordId(recordId); navigate('sight-report-detail') }}
          runtime={runtime}
          theme={activeTheme}
        />
      )
      case 'chord-report-detail': return (
        <ChordReportDetailScreen
          onBack={closeChordReportDetail}
          report={resolveChordReportById(chordPersistenceSnapshot.records, selectedChordRecordId)}
        />
      )
      case 'sight-analysis': return (
        <ProductFrame active="history" title={analysisT('title')} onBack={() => navigate('history')}>
          <SightHistoryAnalysis records={runtime.historySnapshot.records} status={runtime.historySnapshot.status} warning={runtime.historySnapshot.warning} />
        </ProductFrame>
      )
      case 'sight-report-detail': {
        const record = runtime.historySnapshot.records.find(value => value.recordId === selectedSightRecordId)
        return record ? <SightResultScreen report={sightSessionFromHistory(record)} onBack={() => navigate('history')} /> : (
          <ProductFrame active="history" title={analysisT('reportTitle')} onBack={() => navigate('history')}><p>{analysisT('missing')}</p></ProductFrame>
        )
      }
      case 'interval-report-detail': return (
        <IntervalReportDetailScreen
          onBack={closeIntervalReportDetail}
          report={resolveIntervalReportById(intervalPersistenceSnapshot.records, selectedIntervalRecordId)}
        />
      )
      case 'settings': return (
        <SettingsScreen
          theme={activeTheme}
          themeManager={themeManager}
          scorePracticeEnabled={SCORE_PRACTICE_ENABLED}
        />
      )
      case 'midi': return <MidiScreen />
      case 'update': return <UpdateScreen />
    }
  })()

  return (
    <UpdaterUiContext.Provider value={{ controller: updater, snapshot: updaterSnapshot }}>
      <MidiUiContext.Provider value={{ runtime }}>
        <AppNavigationContext.Provider value={{ openAuxiliary, returnFromAuxiliary }}>
          <ThemeRecoveryBoundary key={`${activeTheme.id}@${activeTheme.version}`} manager={themeManager} theme={activeTheme}>
            <div className="tablet-app" data-runtime-theme-source={activeTheme.source} data-runtime-theme-version={activeTheme.version}>
              {content}
              {SCORE_PRACTICE_ENABLED && (screen === 'score-practice' || screen === scoreAuxiliary.current) && <div hidden={screen !== 'score-practice'}>
                <Suspense fallback={null}><ScorePractice onBack={exitScoreLibrary} midi={runtime}
                  suspended={screen !== 'score-practice'} onMidiSetup={() => openAuxiliary('midi')} /></Suspense>
              </div>}
            </div>
          </ThemeRecoveryBoundary>
          <PersistenceErrorNotice runtime={runtime} />
          <ChordPersistenceErrorNotice persistence={chordPersistenceSnapshot} />
          <IntervalPersistenceErrorNotice coordinator={intervalPersistence} persistence={intervalPersistenceSnapshot} />
          {SHOW_DEVELOPMENT_TOOLS && screen !== 'score-practice' ? (
            <ReviewDock
              active={screen}
              chordCaseId={chordCaseId}
              chordMockStateId={chordMockStateId}
              onChordCaseChange={setChordCaseId}
              onChordMockStateChange={setChordMockStateId}
              runtime={runtime}
              snapshot={snapshot}
            />
          ) : null}
          <OrientationNotice />
        </AppNavigationContext.Provider>
      </MidiUiContext.Provider>
    </UpdaterUiContext.Provider>
  )
}

function AndroidAppBootstrap(): JSX.Element {
  const { t } = useTranslation('common')
  const [runtime, setRuntime] = useState<AndroidSightReadingRuntime | null>(null)
  const [themeManager] = useState(() => {
    const initialId = resolveInitialThemeId(window.location.search, SHOW_DEVELOPMENT_TOOLS)
    return new ThemeRuntimeManager(resolveTheme(Capacitor.isNativePlatform() ? 'light' : initialId), (id) => resolveTheme(id as ThemeId))
  })
  const themeRuntime = useThemeRuntime(themeManager)
  const [initializationError, setInitializationError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void themeManager.initialize()
    void createBrowserAndroidSightReadingRuntime({
      nativeBluetooth: Capacitor.isNativePlatform()
    }).then((createdRuntime) => {
      if (active) setRuntime(createdRuntime)
      else void createdRuntime.dispose()
    }).catch((error) => {
      if (active) setInitializationError(String(error))
    })
    return () => { active = false; void themeManager.dispose() }
  }, [themeManager])

  if (initializationError) {
    return (
      <main className="persistence-loading" role="alert">
        <span className="eyebrow">{t('localData')}</span>
        <h1>{t('initFailed')}</h1>
        <p>{t('initHelp')}</p>
        <button className="primary-action" type="button" onClick={() => window.location.reload()}>{t('retry')}</button>
      </main>
    )
  }
  if (!runtime || !themeRuntime.ready) {
    return <main className="persistence-loading" aria-live="polite"><span className="eyebrow">{t('localData')}</span><h1>{t('loading')}</h1></main>
  }
  return <App runtime={runtime} themeManager={themeManager} />
}

const localizationService = new LocalizationService(
  new AppPreferencesRepository(CapacitorPreferencesBackend),
  () => navigator.languages.length ? navigator.languages : navigator.language
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocaleProvider service={localizationService}>
      <AndroidAppBootstrap />
    </LocaleProvider>
  </StrictMode>
)
