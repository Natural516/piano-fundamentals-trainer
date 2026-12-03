import { buildClock, floorIndex, type Note, type Score } from './model'

export type Mode = 'playback' | 'wait' | 'performance'
export type Hand = 'left' | 'right' | 'both'
export interface Attack extends Note { onset: number; release: number; audibleEnd: number }

export interface ScoreAudio {
  now(): number
  prepare(notes: readonly Attack[]): Promise<void>
  note(event: Attack, at: number, end: number, offset: number): boolean
  click(at: number, accented: boolean): void
  clear(): void
}

export function timeline(score: Score): Attack[] {
  const clock = buildClock(score)
  const pedals = Array.from({ length: 16 }, (_, channel) => score.pedals.filter(p => p.channel === channel))
  const nextRelease = pedals.map(channel => {
    let next = score.duration
    const releases = new Array<number>(channel.length)
    for (let i=channel.length-1;i>=0;i--) {
      releases[i] = next
      if (channel[i].value < 64) next = channel[i].at
    }
    return releases
  })
  return score.notes.map(note => {
    const event = floorIndex(pedals[note.channel], p => p.at, note.end)
    const end = event >= 0 && pedals[note.channel][event].value >= 64 ? nextRelease[note.channel][event] : note.end
    return { ...note, onset:clock.secondsAt(note.start), release:clock.secondsAt(note.end), audibleEnd:clock.secondsAt(end) }
  })
}

// Start-time index with prefix maximum end, so a sustained note remains visible
// even when it started before the current viewport or seek point.
export class NoteWindow {
  private readonly maxEnd: number[]
  constructor(readonly notes: readonly Attack[], private readonly audible = true) {
    let last = 0
    this.maxEnd = notes.map(n => last = Math.max(last, audible ? n.audibleEnd : n.release))
  }
  between(from: number, to: number) {
    const first = floorIndex(this.maxEnd, n=>n, from) + 1
    const last = floorIndex(this.notes, n=>n.onset, to) + 1
    return this.notes.slice(first,last).filter(note => (this.audible ? note.audibleEnd : note.release) > from)
  }
}

export interface TransportOptions {
  speed: number
  start: number
  end: number
  loop: boolean
  metronome: boolean
  countIn: 0 | 1 | 2
}

export class Transport {
  readonly attacks: Attack[]
  readonly keys: NoteWindow
  readonly seconds: number
  private readonly clickTimes: Array<{ at: number; accent: boolean }>
  private scheduled = 0
  private clicksScheduled = 0
  private timer: ReturnType<typeof setInterval> | undefined
  private basePosition = 0
  private baseTime = 0
  private playing = false
  private generation = 0
  private preparing = false
  private preparedThrough = 0
  private boundary: (position: number) => number = () => Infinity
  private boundaryReached: () => void = () => undefined
  options: TransportOptions
  audible: (event: Attack) => boolean = () => true
  visualChange: () => void = () => undefined
  audioError: () => void = () => undefined
  completed: (loop: boolean) => void = () => undefined

  constructor(readonly score: Score, private readonly audio: ScoreAudio) {
    this.attacks = timeline(score)
    this.keys = new NoteWindow(this.attacks)
    const clock = buildClock(score)
    this.seconds = clock.secondsAt(score.duration)
    this.options = { speed:1, start:0, end:this.seconds, loop:false, metronome:false, countIn:0 }
    const clicks = []
    for (const measure of score.measures) {
      const beat = score.unitsPerQuarter * 4 / measure.beatType
      for (let i = 0; i < measure.beats && measure.start+i*beat < measure.end-1e-8; i++)
        clicks.push({at:clock.secondsAt(measure.start+i*beat),accent:i===0})
    }
    this.clickTimes = clicks
  }
  get running() { return this.playing }
  get countingIn() { return this.playing && this.audio.now() < this.baseTime }
  get position() { return this.positionAt(this.audio.now()) }
  positionAt(clock: number) {
    if (!this.playing) return this.basePosition
    return Math.min(this.options.end, this.boundary(this.basePosition),
      this.basePosition + Math.max(0,clock-this.baseTime) * this.options.speed)
  }
  setBoundary(when: (position: number) => number, reached: () => void) {
    this.boundary = when
    this.boundaryReached = reached
  }
  private scheduleTime(seconds: number) {
    return this.baseTime + (seconds-this.basePosition)/this.options.speed
  }
  private silence() {
    clearInterval(this.timer)
    this.timer = undefined
    this.audio.clear()
  }
  pause(position = this.position) {
    this.generation++
    this.playing = false
    this.preparing = false
    this.basePosition = position
    this.silence()
    this.visualChange()
  }
  stop() { this.pause(this.options.start) }
  seek(position: number) { this.pause(Math.max(this.options.start,Math.min(this.options.end,position))) }
  setPracticePosition(position: number) {
    if (this.playing) return
    this.basePosition = Math.max(this.options.start, Math.min(this.options.end, position))
    this.visualChange()
  }

  practiceClick(previous: number, next: number) {
    const index = floorIndex(this.clickTimes, beat => beat.at, next + 1e-7)
    const beat = this.clickTimes[index]
    if (beat && beat.at > previous + 1e-7) this.audio.click(this.audio.now(), beat.accent)
  }
  configure(options: TransportOptions) {
    const position = this.position
    this.pause()
    this.options = options
    this.seek(position)
  }
  async play(countIn = false) {
    if (this.playing || this.preparing) return
    if (this.basePosition >= this.options.end) this.basePosition = this.options.start
    const position = this.basePosition
    const generation = ++this.generation
    this.preparing = true
    this.preparedThrough = Math.min(this.options.end, position+2)
    try {
      await this.audio.prepare(this.keys.between(position-1e-6,this.preparedThrough).filter(n=>this.audible(n)))
    } catch (error) {
      if (this.generation===generation) { this.pause(); throw error }
      return
    }
    if (generation!==this.generation) return
    this.preparing = false
    const now = this.audio.now() + 0.055
    this.baseTime = now
    if (countIn && this.options.countIn > 0) {
      const index = floorIndex(this.clickTimes,p=>p.at,position)
      const next = this.clickTimes[index+1]?.at
      const beat = Math.min(2, Math.max(0.06, next !== undefined && index >= 0 ? next-this.clickTimes[index].at : 0.5)) / this.options.speed
      const meter = this.score.measures[Math.max(0,floorIndex(this.score.measures,x=>x.start,buildClock(this.score).positionAt(position)))].beats
      const count = meter * this.options.countIn
      for (let i=0;i<count;i++) this.audio.click(now+i*beat,i%meter===0)
      this.baseTime += count*beat
    }
    this.scheduled = floorIndex(this.attacks,n=>n.onset,position-1e-7)+1
    this.clicksScheduled = floorIndex(this.clickTimes,p=>p.at,position-1e-7)+1
    const limit = Math.min(this.options.end,this.boundary(position))
    for (const event of this.keys.between(position,position)) {
      if (event.onset < position-1e-7 && event.audibleEnd>position && this.audible(event) &&
        limit > position && !this.audio.note(event,this.baseTime,this.scheduleTime(Math.min(event.audibleEnd,limit)),(position-event.onset)/this.options.speed)) {
        this.pause()
        throw new Error('audioLoad')
      }
    }
    this.playing = true
    this.timer = setInterval(()=>this.tick(),25)
    this.tick()
    this.visualChange()
  }

  private tick() {
    if (!this.playing) return
    const position = this.position
    const boundary = this.boundary(this.basePosition)
    const limit = Math.min(boundary,this.options.end)
    const horizon = Math.min(limit, position + .18 * this.options.speed)
    const now = this.audio.now()
    while (this.scheduled < this.attacks.length) {
      const event = this.attacks[this.scheduled]
      if (event.onset > horizon || event.onset >= limit-1e-7) break
      this.scheduled++
      if (this.audible(event)) {
        const at = Math.max(now,this.scheduleTime(event.onset))
        const end = this.scheduleTime(Math.min(event.audibleEnd,limit))
        if (end > at && !this.audio.note(event,at,end,Math.max(0,position-event.onset)/this.options.speed)) {
          this.pause()
          this.audioError()
          return
        }
      }
    }
    if (this.options.metronome) {
      while (this.clicksScheduled<this.clickTimes.length) {
        const event = this.clickTimes[this.clicksScheduled]
        if (event.at>horizon || event.at>=limit-1e-7) break
        this.clicksScheduled++
        this.audio.click(Math.max(now,this.scheduleTime(event.at)),event.accent)
      }
    }
    if (!this.preparing && this.preparedThrough < limit && position+1 >= this.preparedThrough) {
      this.preparing = true
      const generation = this.generation
      const through = Math.min(limit,position+2.2)
      void this.audio.prepare(this.keys.between(position,through).filter(n=>this.audible(n)))
        .then(()=>{ if (generation===this.generation) this.preparedThrough=through })
        .catch(()=>{ if (generation===this.generation) { this.pause(); this.audioError() } })
        .finally(()=>{ if (generation===this.generation) this.preparing=false })
    }
    if (position+1e-7 >= limit && now>=this.baseTime) {
      const isTarget = boundary < this.options.end
      this.pause(limit)
      if (isTarget) this.boundaryReached()
      else {
        this.completed(this.options.loop)
        if (this.options.loop) {
          this.stop()
          void this.play().catch(()=>this.audioError())
        }
      }
    }
  }
}
