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
  private current = new Set<number>()
  private expires = 0
  private connection = ''
  waiting = false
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
    this.transport.audible=note=>options.mode==='playback'||options.accompaniment&&!check(note)&&this.hand(note)!=='unassigned'
    this.transport.setBoundary(()=>options.mode==='wait'?this.attempt?.target?.onset??Infinity:Infinity,()=>{
      this.waiting=true
      this.current=new Set(this.attempt?.target?.notes.map(n=>n.id)??[])
      this.changed()
    })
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
  disengage() {
    this.active=false
    this.waiting=false
    this.keys.clear()
    this.current.clear()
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
  private continueWait() {
    this.waiting=false
    this.current.clear()
    this.changed()
    void this.transport.play().catch(()=>{this.disengage();this.failed()})
  }
  skip() {
    if (!this.waiting || !this.active) return
    this.attempt?.skip()
    this.continueWait()
  }
  view():VisualFeedback {
    const mode=this.options?.mode
    if (!mode||mode==='playback') return emptyFeedback
    return {keys:this.keys,current:this.current,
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
        this.keys.delete(pitch);this.attempt?.onRelease(pitch)
        if (options.inputSound) this.audio.inputOff(pitch)
        this.changed()
        return
      }
      this.keys.add(pitch)
      if (options.inputSound) void this.audio.inputOn(pitch,event.velocity??72).catch(()=>this.failed())
      if (options.mode==='wait' && this.waiting) {
        const result=this.attempt?.press(pitch,event.timestamp,event.id)
        if (result==='wrong') this.mark('wrong',pitch)
        if (result==='complete') {this.mark('correct',pitch);this.continueWait()}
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
