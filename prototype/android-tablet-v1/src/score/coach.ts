import type { AndroidSightReadingRuntime } from '../sightReadingIntegration'
import type { PianoAudio } from './soundbank'
import type { Attack, Hand, Mode, Transport, TransportOptions } from './transport'
import { noteHand, WaitJudge, PerformanceJudge, type Assignments } from './follow'
import { emptyFeedback, type VisualFeedback } from './visuals'

export interface FollowSettings extends TransportOptions {
  mode: Mode
  hand: Hand
  assignments: Assignments
  accompaniment: boolean
  inputSound: boolean
  latency: number
}

export class ScoreCoach {
  private attempt: WaitJudge | null = null
  private timed: PerformanceJudge | null = null
  private options: FollowSettings | null = null
  private active = false
  private lastEvent = 0
  private keys = new Set<number>()
  private expires = 0
  private connection = ''
  private accompanimentEpoch = 0
  private movement = { from: 0, to: 0, at: 0 }
  get waiting() {return this.options?.mode==='wait' && this.active && !this.transport.running && !!this.attempt?.target}
  get playing() {return this.waiting || this.transport.running}
  get visualPosition() {
    if (this.options?.mode!=='wait' || !this.active || this.transport.running) return this.transport.position
    const {from,to,at}=this.movement
    const fraction=Math.min(1, Math.max(0, (performance.now()-at)/100))
    return from+(to-from)*(1-(1-fraction)**2)
  }
  feedback: { key:string; pitch:number } | null = null
  changed: () => void = () => undefined
  failed: () => void = () => undefined

  constructor(private readonly transport: Transport, private readonly audio:PianoAudio,
              private readonly midi?:AndroidSightReadingRuntime) {}

  hand(note:Attack) { return noteHand(this.transport.score,note,this.options?.assignments??{}) }
  get midiReady() {return this.midi?.midiReady??false}
  canJudge(options:FollowSettings) {
    return options.hand==='both'||this.transport.attacks.some(n=>noteHand(this.transport.score,n,options.assignments)===options.hand&&n.onset>=options.start&&n.onset<options.end)
  }

  configure(options:FollowSettings) {
    this.options=options
    const check=(n:Attack)=>options.hand==='both'||this.hand(n)===options.hand
    const targets=this.transport.attacks.filter(n=>check(n)&&n.onset<options.end-1e-7)
    this.lastEvent=this.midi?.midiRouter.readWatermark()??0
    this.attempt=new WaitJudge(targets,this.transport.score.format)
    this.timed=new PerformanceJudge(targets,options.speed)
    this.attempt.reset(this.transport.position,this.lastEvent)
    this.timed.reset(this.transport.position,options.end,this.lastEvent)
    this.movement={from:this.transport.position,to:this.transport.position,at:performance.now()}
    this.transport.audible=note=>options.mode==='playback'||options.mode==='performance'&&options.accompaniment&&!check(note)&&this.hand(note)!=='unassigned'
    // Only the optional countdown uses Transport in Wait mode. The target cursor owns the session.
    this.transport.setBoundary(()=>options.mode==='wait'?this.attempt?.target?.onset??Infinity:Infinity,()=>this.changed())
    this.transport.completed=loop=>{
      if (options.mode==='performance') {
        const missed=this.timed?.complete()
        if (missed) this.mark('missed',missed.pitch)
      }
      if (loop) {this.transport.stop();this.configure(options)}
      else this.disengage()
    }
  }

  engage() {this.active=true;this.lastEvent=this.midi?.midiRouter.readWatermark()??0}
  async start(countIn: boolean) {
    this.engage()
    if (this.options?.mode!=='wait') {await this.transport.play(countIn);return}
    const target = this.attempt?.target
    if (!target) {this.disengage(); this.transport.setPracticePosition(this.transport.options.end);return}
    this.moveTo(target.onset, false)
    if (countIn && this.options.countIn) await this.transport.play(true)
    this.changed()
  }

  disengage() {
    this.active=false
    this.accompanimentEpoch++
    this.keys.clear()
    this.attempt?.clearAttempt()
    this.changed()
  }
  private mark(key:string,pitch:number) {
    this.feedback={key,pitch}
    this.expires=performance.now()+650
    this.changed()
  }
  tick(timestamp:number) {
    if (this.active && this.options?.mode==='performance' && this.transport.running && !this.transport.countingIn) {
      const missed=this.timed?.advance(this.transport.position)
      if (missed) this.mark('missed',missed.pitch)
    }
    if (this.feedback && timestamp>this.expires) {this.feedback=null;this.changed()}
  }
  private moveTo(position:number, interpolate:boolean) {
    this.movement={from:interpolate?this.visualPosition:position,to:position,at:performance.now()}
    this.transport.setPracticePosition(position)
  }

  private advanceWait(previous:number, playAccompaniment:boolean) {
    const options=this.options!
    const next=this.attempt?.target
    const end=next?.onset??options.end
    const epoch=++this.accompanimentEpoch
    this.audio.clearScheduled()
    if (!next && !options.loop) this.audio.clear()
    if (playAccompaniment && options.metronome) this.transport.practiceClick(previous-.00001, previous)
    if (playAccompaniment && options.accompaniment && options.hand!=='both') {
      const segmentEnd=Math.min(end,previous+options.speed)
      const opposite=options.hand==='left'?'right':'left'
      const notes=this.transport.keys.between(previous-.00001,segmentEnd)
        .filter(note=>note.onset>=previous-.00001 && note.onset<segmentEnd && this.hand(note)===opposite)
      if (notes.length) void this.audio.prepare(notes).then(()=>{
        if (epoch!==this.accompanimentEpoch) return
        const anchor=this.audio.now()+.015
        for (const note of notes) {
          const at=anchor+Math.max(0,(note.onset-previous)/options.speed)
          if (!this.audio.note(note,at,anchor+(Math.min(note.audibleEnd,segmentEnd)-previous)/options.speed,0)) throw new Error('audioLoad')
        }
      }).catch(()=>{if (epoch===this.accompanimentEpoch) this.failed()})
    }
    if (next) this.moveTo(next.onset,true)
    else if (options.loop) {
      this.accompanimentEpoch++
      this.transport.stop()
      this.attempt?.reset(options.start,this.lastEvent)
      if (this.attempt?.target) this.moveTo(this.attempt.target.onset,false)
      else this.disengage()
    } else {
      // Finishing releases held keys and rejects further input immediately.
      this.active=false
      this.keys.clear()
      this.attempt?.clearAttempt()
      this.transport.setPracticePosition(options.end)
    }
    this.changed()
  }
  skip() {
    if (!this.waiting || !this.attempt?.target) return
    const previous=this.attempt.target.onset
    this.attempt.skip()
    this.advanceWait(previous,false)
  }
  view():VisualFeedback {
    const mode=this.options?.mode
    if (!mode||mode==='playback') return emptyFeedback
    return {keys:this.keys,current:new Set(mode==='wait'?this.attempt?.target?.notes.map(note=>note.id):undefined),
      marks:(mode==='wait'?this.attempt?.marks:this.timed?.marks)??emptyFeedback.marks,
      wrong:this.feedback?.key==='wrong'||this.feedback?.key==='extra'?this.feedback.pitch:null}
  }

  attach() {
    const midi=this.midi
    if (!midi) return ()=>undefined
    const boundary = () => midi.midiReady ? midi.midiSource+':'+midi.midiBoundaryVersion : ''
    this.connection=boundary()
    const status=midi.subscribe(()=>{
      const next=boundary()
      if (next!==this.connection && this.options?.mode!=='playback' && this.active) {
        this.disengage()
        this.transport.pause()
        this.configure(this.options!)
      }
      if (next!==this.connection) this.changed()
      this.connection=next
    })
    const events=midi.midiRouter.subscribe((event,payload)=>{
      const options=this.options
      if (!this.active||!options||options.mode==='playback'||!midi.midiReady||this.transport.countingIn||event.id<=this.lastEvent) return
      this.lastEvent=event.id
      if (event.type==='controlChange') {
        if (options.inputSound && payload.controllerNumber===64) this.audio.setPedal(payload.controllerValue??0)
        if (payload.controllerNumber===120||payload.controllerNumber===123) {
          this.keys.clear();this.attempt?.clearAttempt();this.audio.clear();this.changed()
        }
        return
      }
      const pitch=event.midiNumber
      if (pitch===undefined) return
      if (event.type==='noteOff') {
        this.keys.delete(pitch)
        if (options.inputSound) this.audio.inputOff(pitch)
        this.changed()
        return
      }
      this.keys.add(pitch)
      if (options.inputSound) void this.audio.inputOn(pitch,event.velocity??72).catch(()=>this.failed())
      if (options.mode==='wait' && this.waiting) {
        const previous=this.attempt?.target?.onset
        const result=this.attempt?.press(pitch,event.timestamp,event.id)
        if (result==='wrong') this.mark('wrong',pitch)
        if (result==='complete' && previous!==undefined) {this.mark('correct',pitch);this.advanceWait(previous,true)}
      } else if (options.mode==='performance' && this.transport.running) {
        const at=this.transport.positionAt((event.timestamp-options.latency)/1000)
        const result=this.timed?.press(pitch,at,event.id)
        if (result&&result!=='ignored') this.mark(result,pitch)
      }
      this.changed()
    })
    return ()=>{status();events()}
  }
}
