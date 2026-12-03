import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import type { Attack, ScoreAudio } from './transport'

export interface Anchor { root: number; keyLow: number; keyHigh: number; low: number; high: number; path: string }
export interface BankManifest { name: string; version: string; author: string; license: string; anchors: Anchor[]; files?: Array<{bytes:number}> }
export interface BankState { installed: boolean; manifest?: BankManifest; directory?: string; cancelled?: boolean }
export interface BankProgress { stage: string; received: number; total: number; bytesPerSecond: number }
export const soundbank = registerPlugin<{
  status(): Promise<BankState>
  pickBank(): Promise<BankState>
  check(options: {url:string}): Promise<{version:string;bytes:number}>
  download(options: {url:string}): Promise<BankState>
  pauseDownload(): Promise<void>
  verifyInstalled(): Promise<BankState>
  uninstall(): Promise<BankState>
  requestFocus(): Promise<{granted:boolean}>
  releaseFocus(): Promise<void>
  addListener(name:'bankProgress', callback:(event:BankProgress)=>void): Promise<PluginListenerHandle>
  addListener(name:'focusLost', callback:()=>void): Promise<PluginListenerHandle>
}>('ScoreSoundbank')

const midiSoundPreference = 'pft.audio.midiPiano'
export const defaultPianoVolume = .85
export const pianoMasterGain = (volume: number) => 10 ** (9 / 20) * Math.max(0, Math.min(1, volume)) ** 1.7
export const pianoAudioPreferences = {
  async readMidiSound() { return (await Preferences.get({key:midiSoundPreference})).value === 'true' },
  async writeMidiSound(enabled: boolean) { await Preferences.set({key:midiSoundPreference,value:String(enabled)}) }
}

export function createSampleIndex(anchors: Anchor[]) {
  const index = new Map<number, Anchor>()
  for (const a of anchors) {
    for (let pitch = a.keyLow;pitch<=a.keyHigh;pitch++) {
      for (let velocity = a.low;velocity<=a.high;velocity++) {
        const key = pitch*128+velocity
        if (index.has(key)) throw new Error('bankFormat')
        index.set(key,a)
      }
    }
  }
  if (index.size!==88*127) throw new Error('bankFormat')
  return (pitch:number,velocity:number) => index.get(Math.min(108,Math.max(21,pitch))*128+Math.min(127,Math.max(1,velocity)))!
}

interface Voice { node: AudioScheduledSourceNode; gain: GainNode; end: number; live: boolean }
const BUFFER_BUDGET = 160 * 1024 * 1024
const MAX_VOICES = 128

export class PianoAudio implements ScoreAudio {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private readonly buffers = new Map<string,AudioBuffer>()
  private readonly loading = new Map<string,Promise<AudioBuffer>>()
  private readonly voices = new Set<Voice>()
  private readonly live = new Map<number,Voice>()
  private readonly queued = new Map<number,number>()
  private readonly sustained = new Set<number>()
  private damper = false
  private token = 0
  private bytes = 0
  private volume = defaultPianoVolume
  private disposed = false
  private sampler: ReturnType<typeof createSampleIndex> | null = null
  private directory = ''

  constructor(bank: BankState) {
    if (bank.installed && bank.manifest && bank.directory) {
      this.sampler = createSampleIndex(bank.manifest.anchors)
      this.directory = bank.directory
    }
  }
  get ready() { return this.sampler != null }
  now() { return performance.now()/1000 }
  private audioTime(at: number) { return this.context!.currentTime + Math.max(0, at-this.now()) }
  async activate() {
    if (this.disposed) throw new Error('audioLoad')
    if (!this.context) {
      this.context = new AudioContext({latencyHint:'interactive'})
      this.master = this.context.createGain()
      this.master.gain.value = pianoMasterGain(this.volume)
      const limiter = this.context.createDynamicsCompressor()
      limiter.threshold.value = -4
      limiter.knee.value = 0
      limiter.ratio.value = 20
      limiter.attack.value = 0.003
      limiter.release.value = 0.075
      // A safety ceiling for overloads above the compressor's look-ahead range.
      // It is exactly unity over the normal operating range.
      const safety = this.context.createWaveShaper()
      const knee=10**(-2.4/20), ceiling=10**(-1.5/20)
      safety.curve=Float32Array.from({length:4097},(_,i)=>{
        const input=i/2048-1, absolute=Math.abs(input)
        return absolute<=knee?input:Math.sign(input)*(knee+(ceiling-knee)*Math.tanh((absolute-knee)/(ceiling-knee)))
      })
      this.master.connect(limiter).connect(safety).connect(this.context.destination)
    }
    const resume = this.context.resume()
    const { granted } = await soundbank.requestFocus()
    if (!granted) throw new Error('audioFocus')
    await resume
  }
  setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1,volume))
    if (this.master && this.context) this.master.gain.setTargetAtTime(pianoMasterGain(this.volume),this.context.currentTime,0.015)
  }
  private async load(path: string) {
    const cached = this.buffers.get(path)
    if (cached) {
      this.buffers.delete(path)
      this.buffers.set(path,cached)
      return cached
    }
    const existing = this.loading.get(path)
    if (existing) return existing
    const task = (async () => {
      if (!this.context || this.disposed) throw new Error('audioLoad')
      const url = Capacitor.convertFileSrc(this.directory + '/' + path)
      const response = await fetch(url)
      if (!response.ok) throw new Error('audioLoad')
      const buffer = await this.context.decodeAudioData(await response.arrayBuffer())
      if (this.disposed) throw new Error('audioLoad')
      const size = buffer.length * buffer.numberOfChannels * 4
      while (this.bytes+size>BUFFER_BUDGET && this.buffers.size) {
        const [key, prior] = this.buffers.entries().next().value!
        this.buffers.delete(key)
        this.bytes -= prior.length*prior.numberOfChannels*4
      }
      this.bytes += size
      this.buffers.set(path,buffer)
      return buffer
    })()
    this.loading.set(path,task)
    try { return await task } finally { this.loading.delete(path) }
  }
  async prepare(notes: readonly Attack[]) {
    if (!notes.length) return
    if (!this.sampler) throw new Error('bankMissing')
    const paths = [...new Set(notes.map(n=>this.sampler!(n.pitch,n.velocity).path))]
    for (let i=0;i<paths.length;i+=4) await Promise.all(paths.slice(i,i+4).map(path=>this.load(path)))
  }
  note(event: Attack, at: number, end: number, offset: number) {
    return this.create(event.pitch,event.velocity,at,end,offset,false) !== false
  }
  private create(pitch:number,velocity:number,at:number,end:number,offset:number,live:boolean): Voice | false | null {
    if (!this.context || !this.master || !this.sampler) return false
    const sample = this.sampler(pitch,velocity)
    const buffer = this.buffers.get(sample.path)
    if (!buffer) return false
    const rate = 2 ** ((pitch-sample.root)/12)
    if (offset*rate>=buffer.duration) return null
    const node = this.context.createBufferSource(), gain = this.context.createGain()
    node.buffer = buffer
    node.playbackRate.value = rate
    const when = this.audioTime(at)
    const level = 0.34 * (0.27 + 0.73 * (velocity/127) ** 2)
    gain.gain.setValueAtTime(0,when)
    gain.gain.linearRampToValueAtTime(level,when+0.003)
    node.connect(gain).connect(this.master)
    const voice = this.track(node,gain,end,live)
    node.start(when,offset*rate)
    if (!live) this.release(voice,Math.max(when+0.003,this.audioTime(end)))
    return voice
  }
  private track(node: AudioScheduledSourceNode, gain: GainNode, end:number,live:boolean) {
    if (this.voices.size>=MAX_VOICES) {
      const stolen = [...this.voices].reduce((a,b)=>b.end<a.end?b:a)
      this.kill(stolen)
    }
    const voice = { node, gain, end, live }
    this.voices.add(voice)
    node.onended = () => {
      this.voices.delete(voice)
      node.disconnect()
      gain.disconnect()
      if (live) for (const [pitch, handle] of this.live) if (handle===voice) this.live.delete(pitch)
    }
    return voice
  }
  private release(voice:Voice, at: number) {
    voice.gain.gain.setTargetAtTime(0.00001,at,0.11)
    voice.node.stop(at+0.75)
  }
  async inputOn(pitch:number,velocity:number) {
    if (!this.sampler || !this.context) return
    this.releaseInput(pitch)
    const queued = ++this.token
    this.queued.set(pitch,queued)
    try {
      await this.load(this.sampler(pitch,velocity).path)
      if (this.queued.get(pitch)!==queued) return
      this.queued.delete(pitch)
      const voice = this.create(pitch,velocity,this.now(),Infinity,0,true)
      if (voice) this.live.set(pitch,voice)
    } catch (error) {
      if (this.queued.get(pitch)!==queued) return
      this.queued.delete(pitch)
      throw error
    }
  }
  inputOff(pitch:number) {
    this.queued.delete(pitch)
    if (this.damper) {if (this.live.has(pitch)) this.sustained.add(pitch);return}
    this.releaseInput(pitch)
  }
  private releaseInput(pitch:number) {
    this.sustained.delete(pitch)
    const voice = this.live.get(pitch)
    if (voice && this.context) {
      this.live.delete(pitch)
      this.release(voice,this.context.currentTime+.003)
    }
  }
  setPedal(value:number) {
    this.damper=value>=64
    if (!this.damper) for (const pitch of this.sustained) this.releaseInput(pitch)
  }
  click(at: number, accented: boolean) {
    if (!this.context || !this.master) return
    const when = this.audioTime(at)
    const node = this.context.createOscillator(), gain = this.context.createGain()
    node.frequency.value = accented ? 1550 : 1000
    gain.gain.setValueAtTime(accented?.027:.022,when)
    gain.gain.exponentialRampToValueAtTime(.001,when+.04)
    node.connect(gain).connect(this.master)
    this.track(node,gain,at+.045,false)
    node.start(when)
    node.stop(when+.045)
  }
  private kill(voice:Voice) {
    voice.gain.disconnect()
    voice.node.disconnect()
    try { voice.node.stop() } catch { /* already stopped */ }
    this.voices.delete(voice)
  }
  clearScheduled() {
    for (const voice of this.voices) if (!voice.live) this.kill(voice)
  }
  clear() {
    for (const voice of this.voices) this.kill(voice)
    this.live.clear()
    this.queued.clear()
    this.sustained.clear()
    this.damper=false
  }
  dispose() {
    this.disposed = true
    this.clear()
    this.buffers.clear()
    this.loading.clear()
    if (this.context) void this.context.close().catch(()=>undefined)
    void soundbank.releaseFocus().catch(()=>undefined)
  }
}
