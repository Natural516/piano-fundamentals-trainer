export interface Measure {
  index: number
  label: string
  start: number
  end: number
  written: number
  beats: number
  beatType: number
  fifths: number
}

export interface WrittenNote {
  measure: number
  part: number
  staff: number
  voice: string
  offset: number
  step: string
  alter: number
  octave: number
}

export interface Note {
  id: number
  pitch: number
  start: number
  end: number
  velocity: number
  track: number
  channel: number
  measure: number
  written?: WrittenNote
  tied?: WrittenNote[]
}

export interface Tempo { at: number; microseconds: number }
export interface Pedal { at: number; channel: number; value: number }
export interface Meter { at: number; beats: number; beatType: number }
export interface Score {
  format: 'midi' | 'musicxml'
  title: string
  composer: string
  unitsPerQuarter: number
  duration: number
  notes: Note[]
  tempos: Tempo[]
  pedals: Pedal[]
  meters: Meter[]
  measures: Measure[]
  tracks: string[]
  warnings: string[]
}

export const MAX_NOTES = 150_000
export const MAX_FILE_BYTES = 12 * 1024 * 1024

export class ScoreInputError extends Error {
  constructor(readonly code: string, detail?: string) {
    super(detail ?? code)
    this.name = 'ScoreInputError'
  }
}

export function requireScore(condition: unknown, code: string, detail?: string): asserts condition {
  if (!condition) throw new ScoreInputError(code, detail)
}

export function floorIndex<T>(values: readonly T[], key: (value: T) => number, at: number): number {
  let lo = 0
  let hi = values.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (key(values[mid]) <= at) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}

export function buildClock(score: Pick<Score, 'tempos' | 'unitsPerQuarter'>) {
  let seconds = 0
  const segments = score.tempos.map((tempo, index) => {
    if (index > 0) {
      const previous = score.tempos[index - 1]
      seconds += (tempo.at - previous.at) * previous.microseconds / (score.unitsPerQuarter * 1e6)
    }
    return { at: tempo.at, seconds, slope: tempo.microseconds / (score.unitsPerQuarter * 1e6) }
  })
  return {
    secondsAt(at: number) {
      const point = segments[Math.max(0, floorIndex(segments, p => p.at, at))]
      return point.seconds + (at - point.at) * point.slope
    },
    positionAt(time: number) {
      const point = segments[Math.max(0, floorIndex(segments, p => p.seconds, time))]
      return point.at + (time - point.seconds) / point.slope
    }
  }
}

export function orderedPoints<T extends { at: number }>(initial: T, events: T[]): T[] {
  const result: T[] = []
  for (const point of [initial, ...events].sort((a, b) => a.at - b.at)) {
    if (result[result.length - 1]?.at === point.at) result[result.length - 1] = point
    else result.push(point)
  }
  return result
}
