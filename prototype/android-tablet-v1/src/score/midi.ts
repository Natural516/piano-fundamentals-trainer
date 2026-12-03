import { floorIndex, MAX_FILE_BYTES, MAX_NOTES, orderedPoints, requireScore } from './model'
import type { Measure, Meter, Note, Pedal, Score, Tempo } from './model'

class Reader {
  private cursor = 0
  constructor(private readonly data: Uint8Array) {}
  get remaining() { return this.data.length - this.cursor }
  bytes(size: number) {
    requireScore(size >= 0 && size <= this.remaining, 'badMidi')
    const value = this.data.subarray(this.cursor, this.cursor + size)
    this.cursor += size
    return value
  }
  u8() { return this.bytes(1)[0] }
  unsigned(size: number) { return this.bytes(size).reduce((sum, value) => sum * 256 + value, 0) }
  string(size: number) { return new TextDecoder().decode(this.bytes(size)) }
  vlq() {
    let value = 0
    for (let i = 0; i < 4; i++) {
      const byte = this.u8()
      value = value * 128 + (byte & 127)
      if (byte < 128) return value
    }
    requireScore(false, 'badMidi')
  }
}

interface MidiEvent {
  tick: number
  track: number
  channel: number
  type: 'on' | 'off' | 'pedal' | 'allOff'
  a: number
  b: number
}

export function parseMidi(bytes: Uint8Array): Score {
  requireScore(bytes.length <= MAX_FILE_BYTES, 'tooLarge')
  const file = new Reader(bytes)
  requireScore(file.string(4) === 'MThd', 'badMidi')
  const header = new Reader(file.bytes(file.unsigned(4)))
  const format = header.unsigned(2)
  const count = header.unsigned(2)
  const ppq = header.unsigned(2)
  requireScore(format === 0 || format === 1, 'midiFormat', 'Independent SMF patterns (type 2) are unsupported.')
  requireScore(ppq > 0 && ppq < 32768, 'midiFormat', 'SMPTE time divisions are unsupported.')
  requireScore(count > 0 && count <= 256 && (format !== 0 || count === 1), 'badMidi')
  const tracks: string[] = []
  const tempos: Tempo[] = []
  const meters: Meter[] = []
  const pedals: Pedal[] = []
  const events: MidiEvent[] = []
  const warnings = new Set<string>()
  let duration = 0
  let tempoOrder = 0
  const metaEvents: Array<{ tick: number; order: number; tempo?: number; meter?: Meter }> = []
  for (let track = 0; track < count; track++) {
    requireScore(file.string(4) === 'MTrk', 'badMidi')
    const reader = new Reader(file.bytes(file.unsigned(4)))
    let tick = 0
    let running = 0
    let ended = false
    tracks.push('')
    while (reader.remaining > 0) {
      tick += reader.vlq()
      requireScore(tick < 2 ** 40, 'tooComplex')
      const first = reader.u8()
      const status = first >= 128 ? first : running
      requireScore(status >= 128, 'badMidi')
      if (status === 255 && first === 255) {
        running = 0
        const meta = reader.u8()
        const size = reader.vlq()
        const payload = new Reader(reader.bytes(size))
        if (meta === 0x2f) {
          requireScore(size === 0 && reader.remaining === 0, 'badMidi')
          ended = true
        } else if (meta === 0x51) {
          requireScore(size === 3, 'badMidi')
          const tempo = payload.unsigned(3)
          requireScore(tempo > 0, 'badMidi')
          metaEvents.push({ tick, order: tempoOrder++, tempo })
        } else if (meta === 0x58) {
          requireScore(size === 4, 'badMidi')
          const beats = payload.u8(), power = payload.u8()
          requireScore(beats > 0 && power <= 7, 'badMidi')
          metaEvents.push({ tick, order: tempoOrder++, meter: { at: tick, beats, beatType: 2 ** power } })
        } else if (meta === 3 && !tracks[track]) {
          tracks[track] = payload.string(size).trim().slice(0, 180)
        }
      } else if ((status === 0xf0 || status === 0xf7) && first === status) {
        running = 0
        reader.bytes(reader.vlq())
        warnings.add('midiControllers')
      } else {
        requireScore(status < 240, 'badMidi')
        running = status
        const kind = status >> 4
        const channel = status & 15
        const a = first < 128 ? first : reader.u8()
        const b = kind === 12 || kind === 13 ? 0 : reader.u8()
        requireScore(a < 128 && b < 128, 'badMidi')
        if (channel === 9) warnings.add('midiPercussion')
        else {
          const type = kind === 9 && b > 0 ? 'on' : kind === 8 || kind === 9 ? 'off' :
            kind === 11 && a === 64 ? 'pedal' : kind === 11 && (a === 120 || a === 123) ? 'allOff' : null
          if (type) events.push({ tick, track, channel, type, a, b })
          else warnings.add('midiControllers')
        }
      }
      requireScore(events.length <= MAX_NOTES * 4 && metaEvents.length <= MAX_NOTES, 'tooComplex')
    }
    requireScore(ended, 'badMidi')
    duration = Math.max(duration, tick)
  }
  requireScore(file.remaining === 0, 'badMidi')
  for (const event of metaEvents.sort((a,b) => a.tick - b.tick || a.order - b.order)) {
    if (event.tempo) tempos.push({ at: event.tick, microseconds: event.tempo })
    if (event.meter) meters.push(event.meter)
  }
  const timeSignatures = orderedPoints({ at: 0, beats: 4, beatType: 4 }, meters)
  const measures: Measure[] = []
  for (let position = 0; position < duration;) {
    const i = floorIndex(timeSignatures, point => point.at, position)
    const { beats, beatType } = timeSignatures[i]
    const end = Math.min(duration, timeSignatures[i+1]?.at ?? Infinity, position + ppq * beats * 4 / beatType)
    requireScore(measures.length < 50_000 && end > position, 'tooComplex')
    measures.push({ index: measures.length, written: measures.length, label: String(measures.length + 1), start: position, end, beats, beatType, fifths: 0 })
    position = end
  }
  const active = new Map<string, { notes: Note[]; consumed: number }>()
  const notes: Note[] = []
  for (const event of events.sort((a,b) => a.tick - b.tick || a.track - b.track)) {
    const {tick, track, channel, a, b, type} = event
    if (type === 'pedal') { pedals.push({ at: tick, channel, value: b }); continue }
    if (type === 'allOff') {
      for (const [key,queue] of active) if (key.startsWith(channel + ':')) {
        for (let index = queue.consumed; index < queue.notes.length; index++) queue.notes[index].end = tick
        active.delete(key)
      }
      continue
    }
    // Note Off pairs first on its own track. Some exporters share a channel across tracks.
    const key = `${channel}:${a}:${track}`
    if (type === 'on') {
      const note = { id: notes.length, pitch: a, start: tick, end: duration, velocity: b, track, channel, measure: floorIndex(measures, m => m.start, tick) }
      const queue = active.get(key) ?? { notes: [], consumed: 0 }
      queue.notes.push(note)
      active.set(key, queue)
      notes.push(note)
      requireScore(notes.length <= MAX_NOTES, 'tooComplex')
    } else {
      let match = key
      if (!active.has(match)) {
        match = [...active.keys()].find(id => id.startsWith(`${channel}:${a}:`)) ?? key
      }
      const queue = active.get(match)
      if (queue) {
        queue.notes[queue.consumed++].end = tick
        if (queue.consumed === queue.notes.length) active.delete(match)
      } else warnings.add('midiUnpaired')
    }
  }
  if (active.size) warnings.add('midiUnpaired')
  const playable = notes.filter(note => note.end > note.start)
  requireScore(playable.length > 0 && duration > 0, 'emptyScore')
  return { format: 'midi', title: format === 1 ? tracks[0] : '', composer: '', unitsPerQuarter: ppq,
    duration, tracks, notes: playable, tempos: orderedPoints({ at: 0, microseconds: 500_000 }, tempos),
    meters: timeSignatures, measures, pedals, warnings: [...warnings] }
}
