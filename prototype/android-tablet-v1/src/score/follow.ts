import { floorIndex, type Score } from './model'
import type { Attack, Hand } from './transport'
import type { Mark } from './visuals'

export type AssignedHand = Exclude<Hand,'both'> | 'unassigned'
export type Assignments = Record<string, AssignedHand>
export const sourceKey = (note: Attack) => note.track + ':' + note.channel

export function noteHand(score: Score, note: Attack, assignments:Assignments):AssignedHand {
  const explicit=assignments[sourceKey(note)]
  if (explicit) return explicit
  if (score.format==='musicxml' && note.written) return note.written.staff===2?'left':'right'
  return 'unassigned'
}

interface Group { onset:number; notes:Attack[] }

export function groupAttacks(notes:readonly Attack[], format:Score['format']):Group[] {
  const groups:Group[]=[]
  for (const note of notes) {
    const previous=groups[groups.length-1]
    // The MIDI offset threshold is measured from the first attack, so a run
    // cannot chain adjacent notes into a single chord. XML uses authored timing.
    const tolerance=format==='musicxml'?1e-7:.032
    const distinctPitch=!previous?.notes.some(n=>n.pitch===note.pitch && n.onset!==note.onset)
    if (previous && note.onset-previous.onset<=tolerance && distinctPitch) previous.notes.push(note)
    else groups.push({onset:note.onset,notes:[note]})
  }
  return groups
}

export class WaitJudge {
  readonly groups:Group[]
  private cursor=0
  private accepted=new Map<number,number>()
  private lastEvent=0
  private held=new Set<number>()
  readonly marks=new Map<number,Mark>()
  constructor(notes:readonly Attack[],format:Score['format']) { this.groups=groupAttacks(notes,format) }
  get target(){return this.groups[this.cursor]}
  reset(position:number,watermark=0) {
    this.cursor=floorIndex(this.groups,g=>g.onset,position-1e-7)+1
    this.lastEvent=watermark
    this.accepted.clear();this.held.clear();this.marks.clear()
  }
  onRelease(pitch:number){this.held.delete(pitch);this.accepted.delete(pitch)}
  clearAttempt() {this.accepted.clear();this.held.clear()}
  press(pitch:number, timestamp:number, id:number):'ignored'|'wrong'|'partial'|'complete' {
    if (!this.target || id<=this.lastEvent) return 'ignored'
    this.lastEvent=id
    this.held.add(pitch)
    const pitches=new Set(this.target.notes.map(n=>n.pitch))
    for (const [matched,at] of this.accepted) if (timestamp-at>145 || !this.held.has(matched)) this.accepted.delete(matched)
    if (!pitches.has(pitch)) return 'wrong'
    this.accepted.set(pitch,timestamp)
    if (this.accepted.size!==pitches.size) return 'partial'
    this.advance('correct')
    return 'complete'
  }
  skip(){this.advance('missed')}
  private advance(mark:Mark) {
    this.target?.notes.forEach(n=>this.marks.set(n.id,mark))
    this.cursor++
    this.accepted.clear()
  }
}

interface Slot { event:Attack; early:number; late:number }

export class PerformanceJudge {
  readonly marks=new Map<number,Mark>()
  private readonly perPitch=new Map<number,Slot[]>()
  private readonly deadlines:Slot[]
  private cursor=0
  private lastEvent=0
  private start=0
  private end=Infinity

  constructor(private readonly notes:readonly Attack[],speed:number) {
    for (const event of notes) {
      const peers=this.perPitch.get(event.pitch)??[]
      // Unison written in two voices still corresponds to one physical key attack.
      if (peers[peers.length-1]?.event.onset === event.onset) continue
      peers.push({event,early:0,late:0})
      this.perPitch.set(event.pitch,peers)
    }
    for (const peers of this.perPitch.values()) {
      for (let i=0;i<peers.length;i++) {
        const current=peers[i]
        const previous=peers[i-1]?.event.onset??-Infinity
        const next=peers[i+1]?.event.onset??Infinity
        const at=current.event.onset
        // Window is expressed in score seconds. Neighboring repeated attacks
        // own disjoint windows, while a calibrated real-time margin scales with tempo.
        const nearest=Math.min(at-previous,next-at)
        const margin=Math.max(.055*speed,Math.min(.12*speed, nearest*.40))
        current.early=at-Math.min(margin,(at-previous)*.49)
        current.late=at+Math.min(margin*1.22,(next-at)*.49)
      }
    }
    this.deadlines=[...this.perPitch.values()].flat().sort((a,b)=>a.late-b.late)
  }
  reset(position:number,end:number,watermark=0) {
    this.start=position
    this.end=end
    this.cursor=floorIndex(this.deadlines,s=>s.late,position-1e-7)+1
    this.lastEvent=watermark
    this.marks.clear()
  }
  advance(position:number) {
    let missed:Attack|undefined
    while (this.cursor<this.deadlines.length && this.deadlines[this.cursor].late<position) {
      const {event}=this.deadlines[this.cursor++]
      if (event.onset>=this.start-1e-7 && event.onset<this.end && !this.marks.has(event.id)) {
        this.marks.set(event.id,'missed');missed=event
      }
    }
    return missed
  }
  complete() {return this.advance(this.end+.5)}
  press(pitch:number,position:number,id:number):'ignored'|'correct'|'wrong'|'extra' {
    if (id<=this.lastEvent) return 'ignored'
    this.lastEvent=id
    const peers=this.perPitch.get(pitch)??[]
    const left=floorIndex(peers,s=>s.event.onset,position)
    const nearby=[peers[left],peers[left+1]].filter(s=>s &&
      s.event.onset>=this.start-1e-7 && s.event.onset<this.end && position>=s.early && position<=s.late)
    const match=nearby.find(s=>!this.marks.has(s.event.id))
    if (match) {this.marks.set(match.event.id,'correct');return 'correct'}
    if (nearby.length) return 'extra'
    const next=floorIndex(this.notes,n=>n.onset,position)
    return [this.notes[next],this.notes[next+1]].some(n=>n && Math.abs(n.onset-position)<.12)?'wrong':'extra'
  }
}
