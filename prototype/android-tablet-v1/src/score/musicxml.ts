import { SaxesParser } from 'saxes'
import { MAX_FILE_BYTES, MAX_NOTES, orderedPoints, requireScore, ScoreInputError } from './model'
import type { Measure, Meter, Note, Pedal, Score, Tempo } from './model'

interface Element {
  name: string
  attrs: Record<string, string>
  children: Element[]
  text: string
}

const children = (el: Element | undefined, name: string) => el?.children.filter(child => child.name === name) ?? []
const child = (el: Element | undefined, name: string) => el?.children.find(item => item.name === name)
const value = (el: Element | undefined, name: string) => child(el, name)?.text.trim() ?? ''
const stepOffsets: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

// A standard MusicXML declaration is accepted and removed. Saxes does not fetch
// external resources. Any other DTD or entity declaration is rejected.
export function safeMusicXml(source: string) {
  requireScore(source.length <= MAX_FILE_BYTES, 'tooLarge')
  const xml = source.replace(/<!DOCTYPE\s+score-partwise\s+PUBLIC\s+["']-\/\/Recordare\/\/DTD MusicXML [1-4]\.\d Partwise\/\/EN["']\s+["']https?:\/\/(?:www\.musicxml\.org|www\.musicxml\.com|www\.recordare\.com)\/dtds\/partwise\.dtd["']\s*>/i, '')
  requireScore(!/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet\b|<[^>]*\bxlink:href\s*=|<\s*(?:image|[^\s:>]+:include)\b/i.test(xml), 'unsafeXml')
  return xml
}

function parseTree(source: string): Element {
  const parser = new SaxesParser()
  const stack: Element[] = []
  let root: Element | undefined
  let count = 0
  parser.on('doctype', () => { throw new ScoreInputError('unsafeXml') })
  parser.on('error', () => { throw new ScoreInputError('badXml') })
  parser.on('opentag', tag => {
    requireScore(stack.length < 64 && ++count <= 1_000_000, 'tooComplex')
    const element: Element = { name: tag.name, attrs: tag.attributes, children: [], text: '' }
    if (stack.length) stack[stack.length - 1].children.push(element)
    else root = element
    stack.push(element)
  })
  const append = (text: string) => { if (stack.length) stack[stack.length - 1].text += text }
  parser.on('text', append)
  parser.on('cdata', append)
  parser.on('closetag', () => { stack.pop() })
  parser.write(safeMusicXml(source)).close()
  requireScore(root, 'badXml')
  return root
}

function number(raw: string | undefined, min: number, max: number, code = 'badXml') {
  requireScore(raw !== undefined && raw.trim() !== '' && Number.isFinite(Number(raw)) && Number(raw) >= min && Number(raw) <= max, code)
  return Number(raw)
}

interface Structure {
  forward: boolean
  backward: number
  ending: number[]
  startEnding: number[]
  endEnding: boolean
  sound: Record<string, string>
}
const jumpFields = ['dacapo', 'dalsegno', 'segno', 'coda', 'tocoda', 'fine']
const directionPattern = /\b(?:d\s*\.\s*[cs]\s*\.|(?:da capo|dal segno|to coda|fine)\b)/i

function structure(parts: Element[][]) {
  const result: Structure[] = []
  let activeEnding: number[] = []
  for (let index = 0; index < parts[0].length; index++) {
    const row: Structure = { forward: false, backward: 0, ending: [], startEnding: [], endEnding: false, sound: {} }
    for (const part of parts) {
      const measure = part[index]
      for (const line of children(measure, 'barline')) {
        const repeat = child(line, 'repeat')
        if (repeat?.attrs.direction === 'forward') {
          requireScore(!line.attrs.location || line.attrs.location === 'left', 'xmlStructure', 'Mid/end-bar forward repeat.')
          row.forward = true
        } else if (repeat?.attrs.direction === 'backward') {
          requireScore(!line.attrs.location || line.attrs.location === 'right', 'xmlStructure', 'Mid/start-bar backward repeat.')
          const count = number(repeat.attrs.times ?? '2', 2, 16, 'xmlStructure')
          requireScore(Number.isInteger(count) && (!row.backward || row.backward === count), 'xmlStructure')
          row.backward = count
        }
        const ending = child(line, 'ending')
        if (ending?.attrs.type === 'start') {
          requireScore(/^\d+(\s*,\s*\d+)*$/.test(ending.attrs.number ?? ''), 'xmlStructure', 'Unrecognized ending pass numbers.')
          const passes = ending.attrs.number.split(',').map(Number)
          requireScore(!row.startEnding.length || row.startEnding.join() === passes.join(), 'xmlStructure')
          row.startEnding = passes
        } else if (ending?.attrs.type === 'stop' || ending?.attrs.type === 'discontinue') row.endEnding = true
      }
      const directions = children(measure, 'direction')
      for (const sound of [...children(measure, 'sound'), ...directions.flatMap(d => children(d, 'sound'))]) {
        for (const key of jumpFields) if (sound.attrs[key]) {
          requireScore(!sound.attrs['time-only'] && !child(sound, 'offset'), 'xmlStructure', 'Conditional or offset jump.')
          requireScore(!row.sound[key] || row.sound[key] === sound.attrs[key], 'xmlStructure', 'Conflicting jump markers.')
          row.sound[key] = sound.attrs[key]
        }
      }
      for (const direction of directions) {
        const words = children(direction, 'direction-type').flatMap(d => children(d,'words')).map(w => w.text).join(' ')
        requireScore(!directionPattern.test(words) || jumpFields.some(key => child(direction,'sound')?.attrs[key]), 'xmlStructure', 'A text-only jump needs MusicXML playback markers.')
      }
    }
    if (row.startEnding.length) {
      requireScore(!activeEnding.length, 'xmlStructure', 'Overlapping endings.')
      activeEnding = row.startEnding
    }
    row.ending = activeEnding
    if (row.endEnding) activeEnding = []
    result.push(row)
  }
  requireScore(!activeEnding.length, 'xmlStructure', 'Unclosed ending.')
  return result
}

function route(rows: Structure[]): number[] {
  const visits: number[] = []
  const repeats: Array<{ start: number; pass: number }> = []
  let lastPass = 1
  let jumped = false
  let codaUsed = false
  let steps = 0
  const target = (marker: string, label: string) => {
    const indexes = rows.flatMap((row, i) => row.sound[marker] === label ? [i] : [])
    requireScore(indexes.length === 1, 'xmlStructure', 'Missing or ambiguous ' + marker + ' destination.')
    return indexes[0]
  }
  requireScore(rows.filter(r => r.sound.dacapo || r.sound.dalsegno).length <= 1, 'xmlStructure', 'Multiple D.C./D.S. jumps.')
  requireScore(!rows.some(r=>r.sound.dacapo || r.sound.dalsegno) || !rows.some(r=>r.forward || r.backward || r.ending.length),
    'xmlStructure', 'Combined jumps and repeats require an explicit supported playback order.')
  for (let i = 0; i < rows.length;) {
    requireScore(++steps <= 30_000, 'xmlStructure', 'Repeat expansion exceeds limit.')
    const row = rows[i]
    if (!row.ending.length && !row.forward && !repeats.length) lastPass = 1
    if (row.forward && repeats[repeats.length - 1]?.start !== i) repeats.push({ start: i, pass: 1 })
    if (row.backward && !repeats.length) repeats.push({ start: 0, pass: 1 })
    const frame = repeats[repeats.length - 1]
    const pass = frame?.pass ?? lastPass
    const performed = !row.ending.length || row.ending.includes(pass)
    if (performed) visits.push(i)
    if (performed && jumped && row.sound.fine) break
    if (performed && jumped && !codaUsed && row.sound.tocoda) {
      const next = target('coda', row.sound.tocoda)
      requireScore(next > i, 'xmlStructure')
      codaUsed = true
      repeats.length = 0
      i = next
      continue
    }
    if (performed && !jumped && (row.sound.dacapo || row.sound.dalsegno)) {
      const next = row.sound.dalsegno ? target('segno', row.sound.dalsegno) : 0
      requireScore(next < i, 'xmlStructure')
      jumped = true
      repeats.length = 0
      i = next
      continue
    }
    if (row.backward && frame) {
      if (performed && frame.pass < row.backward) {
        frame.pass++
        i = frame.start
        continue
      }
      requireScore(frame.pass >= row.backward, 'xmlStructure', 'Repeat end excluded before its final pass.')
      lastPass = frame.pass
      repeats.pop()
    }
    i++
  }
  return visits
}

interface WrittenMeasure {
  label: string
  length: number
  beats: number
  beatType: number
  fifths: number
  notes: Array<Omit<Note, 'id' | 'measure'> & { tieStart: boolean; tieStop: boolean }>
  tempos: Tempo[]
  pedals: Pedal[]
}

export function parseMusicXml(source: string): Score {
  const root = parseTree(source)
  requireScore(root.name === 'score-partwise', 'xmlFormat', 'Only score-partwise MusicXML is supported.')
  const parts = children(root,'part')
  const partList = children(child(root,'part-list'),'score-part')
  requireScore(parts.length > 0 && parts.length <= 16, 'xmlFormat')
  requireScore(new Set(parts.map(p => p.attrs.id)).size === parts.length && parts.every(p=>p.attrs.id), 'badXml')
  const rawMeasures = parts.map(p => children(p,'measure'))
  requireScore(rawMeasures[0].length > 0 && rawMeasures[0].length <= 12_000 &&
    rawMeasures.every(list => list.length === rawMeasures[0].length), 'xmlFormat', 'Parts must share written measure boundaries.')
  const warnings = new Set<string>()
  let parsedNotes = 0
  const writtenParts = rawMeasures.map((measures, part) => {
    let divisions = 1, beats = 4, beatType = 4, fifths = 0, velocity = 72
    const declaredChannel = value(child(partList.find(p=>p.attrs.id===parts[part].attrs.id),'midi-instrument'),'midi-channel')
    const channel = declaredChannel ? number(declaredChannel, 1, 16) - 1 : part
    return measures.map((measure, index): WrittenMeasure => {
      let cursor = 0, lastStart = 0, max = 0, previousWasNote = false
      const notes: WrittenMeasure['notes'] = [], tempos: Tempo[] = [], pedals: Pedal[] = []
      const duration = (element: Element) => number(value(element,'duration'), Number.EPSILON, 1e10) / divisions
      for (const item of measure.children) {
        if (item.name === 'attributes') {
          if (value(item,'divisions')) divisions = number(value(item,'divisions'), 1, 1e7)
          const time = child(item,'time'), key = child(item,'key')
          if (time || key) requireScore(cursor < 1e-8, 'xmlFormat', 'Mid-measure time/key changes are unsupported.')
          if (time) {
            requireScore(children(time,'beats').length === 1 && children(time,'beat-type').length === 1, 'xmlFormat', 'Composite meter is unsupported.')
            beats = number(value(time,'beats'), 1, 64, 'xmlFormat')
            beatType = number(value(time,'beat-type'), 1, 128, 'xmlFormat')
          }
          if (key) fifths = number(value(key,'fifths'), -7, 7, 'xmlFormat')
          requireScore(!child(item,'transpose') && !child(item,'measure-style'), 'xmlFormat', 'Transposing parts or measure styles are unsupported.')
        } else if (item.name === 'backup' || item.name === 'forward') {
          cursor += (item.name === 'backup' ? -1 : 1) * duration(item)
          requireScore(cursor >= -1e-8, 'badXml')
          cursor = Math.max(0,cursor)
          max = Math.max(max,cursor)
          previousWasNote = false
        } else if (item.name === 'direction' || item.name === 'sound') {
          const sound = item.name === 'sound' ? item : child(item,'sound')
          const directionTypes = children(item,'direction-type')
          const offset = Number(value(sound, 'offset') || value(item,'offset') || 0) / divisions
          const at = cursor + offset
          requireScore(Number.isFinite(at) && at >= -1e-8, 'badXml')
          if (sound && jumpFields.some(key=>sound.attrs[key])) {
            if (sound.attrs.segno || sound.attrs.coda) requireScore(at < 1e-8, 'xmlStructure', 'Jump destination within a measure.')
            if (sound.attrs.dacapo || sound.attrs.dalsegno || sound.attrs.tocoda || sound.attrs.fine)
              requireScore(at > 0 && !measure.children.slice(measure.children.indexOf(item)+1).some(e=>['note','forward','backup'].includes(e.name)), 'xmlStructure', 'Jump at an ambiguous position inside a measure.')
          }
          const mark = directionTypes.map(d => child(d,'metronome')).find(Boolean)
          if (sound?.attrs.tempo) tempos.push({ at, microseconds: 60e6 / number(sound.attrs.tempo, 1, 1000) })
          else if (mark && value(mark,'per-minute')) {
            const unit = ({ whole:4, half:2, quarter:1, eighth:0.5, '16th':0.25 } as Record<string,number>)[value(mark,'beat-unit')]
            requireScore(unit, 'xmlFormat', 'Unsupported metronome beat unit.')
            const dots = children(mark,'beat-unit-dot').length
            tempos.push({ at, microseconds: 60e6 / (number(value(mark,'per-minute'),1,1000) * unit * (2 - 0.5 ** dots)) })
          }
          const dynamics = directionTypes.map(d=>child(d,'dynamics')?.children[0]?.name).find(Boolean)
          if (sound?.attrs.dynamics) velocity = Math.max(1, Math.min(127, Math.round(number(sound.attrs.dynamics,0,500) * 0.9)))
          else if (dynamics) velocity = ({ ppp:30, pp:40, p:52, mp:64, mf:76, f:90, ff:105, fff:120 } as Record<string,number>)[dynamics] ?? velocity
          const damper = sound?.attrs['damper-pedal']
          if (damper !== undefined) pedals.push({at, channel, value: damper==='yes'?127:damper==='no'?0:Math.round(number(damper,0,100)*1.27)})
          else for (const direction of directionTypes) for (const pedal of children(direction,'pedal')) {
            if (pedal.attrs.type === 'change') pedals.push({at,channel,value:0},{at,channel,value:127})
            else if (pedal.attrs.type === 'start' || pedal.attrs.type === 'resume') pedals.push({at,channel,value:127})
            else if (pedal.attrs.type === 'stop' || pedal.attrs.type === 'discontinue') pedals.push({at,channel,value:0})
            else warnings.add('xmlPlaybackDetails')
          }
          if (child(sound,'swing') || child(sound,'play') || directionTypes.some(d=>child(d,'wedge'))) warnings.add('xmlPlaybackDetails')
        } else if (item.name === 'note') {
          requireScore(!child(item,'grace') && !child(item,'cue') && !child(item,'unpitched'), 'xmlFormat', 'Grace, cue and unpitched notes are unsupported.')
          const span = duration(item)
          const chord = !!child(item,'chord')
          requireScore(!chord || previousWasNote, 'badXml')
          const start = chord ? lastStart : cursor
          if (!chord) { lastStart = start; cursor += span }
          max = Math.max(max, cursor, start + span)
          previousWasNote = !child(item,'rest')
          if (!previousWasNote) continue
          const pitch = child(item,'pitch')
          const step = value(pitch,'step'), alter = number(value(pitch,'alter') || '0', -2, 2), octave = number(value(pitch,'octave'),0,9)
          requireScore(Object.prototype.hasOwnProperty.call(stepOffsets,step) && Number.isInteger(alter) && Number.isInteger(octave), 'xmlFormat', 'Non-semitone pitches are unsupported.')
          const midi = (octave + 1) * 12 + stepOffsets[step] + alter
          requireScore(midi >= 0 && midi < 128, 'xmlFormat')
          const staff = number(value(item,'staff') || '1',1,2,'xmlFormat'), voice = value(item,'voice') || '1'
          const ties = [...children(item,'tie'), ...children(child(item,'notations'),'tied')].map(t=>t.attrs.type)
          requireScore(!item.attrs.attack && !item.attrs.release, 'xmlFormat', 'Explicit attack/release offsets are unsupported.')
          requireScore(++parsedNotes <= MAX_NOTES, 'tooComplex')
          notes.push({pitch:midi,start,end:start+span,velocity,track:part,channel,
            written:{ measure:index, part, staff, voice, offset:start, step, alter, octave },
            tieStart:ties.includes('start')||ties.includes('continue'), tieStop:ties.includes('stop')||ties.includes('continue')})
        }
      }
      const length = measure.attrs.implicit === 'yes' || (index === 0 && max > 0 && max < beats*4/beatType) ? max : Math.max(max,beats*4/beatType)
      requireScore(tempos.every(t=>t.at<=length+1e-8) && pedals.every(p=>p.at<=length+1e-8), 'badXml')
      return { label: measure.attrs.number || String(index+1), length, beats, beatType, fifths, notes, tempos, pedals }
    })
  })
  const visits = route(structure(rawMeasures))
  const notes: Note[] = [], tempos: Tempo[] = [], meters: Meter[] = [], pedals: Pedal[] = [], measures: Measure[] = []
  const ties = new Map<string,Note>()
  let position = 0
  let previousWritten = -1
  let writtenTempo = 500_000
  const startingTempos = writtenParts[0].map((_,i) => {
    const before = writtenTempo
    for (const event of writtenParts.flatMap(p=>p[i].tempos).sort((a,b)=>a.at-b.at)) writtenTempo=event.microseconds
    return before
  })
  for (const index of visits) {
    const all = writtenParts.map(part=>part[index])
    const first = all[0]
    const length = Math.max(...all.map(m=>m.length))
    requireScore(length > 0, 'badXml')
    if (previousWritten + 1 !== index) {
      ties.clear()
      tempos.push({at:position,microseconds:startingTempos[index]})
      for (const channel of new Set(writtenParts.flatMap(p=>p[index].notes.map(n=>n.channel)))) pedals.push({at:position,channel,value:0})
    }
    const measure = measures.length
    measures.push({index:measure, label:first.label, written:index,start:position,end:position+length,beats:first.beats,beatType:first.beatType,fifths:first.fifths})
    meters.push({at:position,beats:first.beats,beatType:first.beatType})
    for (const part of all) {
      tempos.push(...part.tempos.map(t=>({...t,at:t.at+position})))
      pedals.push(...part.pedals.map(p=>({...p,at:p.at+position})))
      for (const {tieStart,tieStop,...event} of [...part.notes].sort((a,b)=>a.start-b.start)) {
        const written = event.written!
        const key = [written.part,written.staff,written.voice,event.pitch].join(':')
        const previous = ties.get(key)
        const start = position + event.start, end = position + event.end
        const note = tieStop && previous && Math.abs(previous.end-start) < 1e-7 ? previous : null
        if (note) { note.end=end; (note.tied ??= []).push(written) }
        else {
          if (tieStop) warnings.add('xmlUnpairedTie')
          notes.push({...event,id:notes.length,measure,start,end})
          requireScore(notes.length <= MAX_NOTES, 'tooComplex')
        }
        if (tieStart) ties.set(key, note ?? notes[notes.length-1])
        else ties.delete(key)
      }
    }
    previousWritten = index
    position += length
  }
  requireScore(notes.length > 0, 'emptyScore')
  const identification = child(root,'identification')
  return {format:'musicxml', title:value(child(root,'work'),'work-title') || value(root,'movement-title'),
    composer:children(identification,'creator').find(p=>p.attrs.type==='composer')?.text.trim() ?? '',
    unitsPerQuarter:1, duration:position, notes:notes.sort((a,b)=>a.start-b.start||a.id-b.id),
    tempos:orderedPoints({at:0,microseconds:500_000},tempos), pedals:pedals.sort((a,b)=>a.at-b.at),
    meters, measures, tracks:parts.map(p=>value(partList.find(d=>d.attrs.id===p.attrs.id),'part-name')), warnings:[...warnings]}
}
