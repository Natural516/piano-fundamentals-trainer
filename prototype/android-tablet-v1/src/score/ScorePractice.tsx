import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { ScoreShelf } from './ScoreShelf'
import { PdfReader } from './PdfReader'
import { useTranslation } from 'react-i18next'
import { scoreLibrary, type Work } from './library'
import { defaultPianoVolume, PianoAudio, audioFocus } from './soundbank'
import { pianoAudioPreferences } from './audioPreferences'
import { Transport, type Hand, type Mode } from './transport'
import { StaffScore, Waterfall } from './visuals'
import { ScoreCoach, type FollowSettings } from './coach'
import { sourceKey, type AssignedHand, type Assignments } from './follow'
import type { AndroidSightReadingRuntime } from '../sightReadingIntegration'
import { ScoreDialog, ScoreHeader, ScoreIcon } from './chrome'
import { buildClock, floorIndex } from './model'
import './score.css'

type Document = Awaited<ReturnType<typeof scoreLibrary.load>>
type ScoreSettings = FollowSettings & { view:'sheets'|'waterfall'; volume:number }
const errorCode = (error:unknown, fallback='storage') => error instanceof Error ? error.message || fallback : fallback
const timeLabel = (seconds:number) => Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2,'0')
const clamp = (value:number,min:number,max:number) => Math.max(min,Math.min(max,value))

function restore(work:Work,seconds:number,xml:boolean):ScoreSettings {
  const data=work.settings??{}
  const get=(key:string,fallback:number,min:number,max:number)=>typeof data[key]==='number'&&Number.isFinite(data[key])?clamp(data[key] as number,min,max):fallback
  const start=get('start',0,0,Math.max(0,seconds-.05))
  const end=get('end',seconds,Math.min(seconds,start+.05),seconds)
  const assignments:Assignments={}
  if (data.assignments && typeof data.assignments==='object') {
    for (const [key,hand] of Object.entries(data.assignments)) {
      if (/^\d{1,3}:\d{1,2}$/.test(key) && (hand==='left'||hand==='right'||hand==='unassigned')) assignments[key]=hand
    }
  }
  return {speed:1,start,end,loop:data.loop===true,metronome:data.metronome===true,assignments,
    countIn:data.countIn===1||data.countIn===2?data.countIn:0,view:xml&&data.view!=='waterfall'?'sheets':'waterfall',
    volume:get('volume',defaultPianoVolume,0,1),mode:'playback',hand:data.hand==='left'||data.hand==='right'?data.hand:'both',
    inputSound:false,accompaniment:data.accompaniment===true,latency:get('latency',0,0,200)}
}

function durableSettings(settings: ScoreSettings, prior: Work['settings']) {
  const {start,end,loop,metronome,assignments,countIn,view,volume,hand,accompaniment,latency}=settings
  const saved: Record<string,unknown>={...prior,start,end,loop,metronome,assignments,countIn,view,volume,hand,accompaniment,latency}
  for (const key of ['speed','mode','inputSound','fall','ratio','zoom','low','high']) delete saved[key]
  return saved
}

function Slider({label,value,min,max,step,change,display}:{
  label:string;value:number;min:number;max:number;step:number;change:(value:number)=>void;display?:string
}) {
  return <label className="score-slider"><span>{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} style={{backgroundSize:(value-min)/(max-min)*100+'% 3px'}} onChange={e=>change(e.currentTarget.valueAsNumber)} />
    <output>{display??String(value)}</output>
  </label>
}

function useScoreError() {
  const {t}=useTranslation('scorePractice')
  return (code:string) => t(`errors.${code}`,{defaultValue:t('errors.storage')})
}

function Player({work,document,onClose,midi,onMidiSetup,suspended,inputSound}: {
  work:Work;document:Document;onClose:()=>void;
  midi?:AndroidSightReadingRuntime;onMidiSetup?:()=>void;suspended:boolean;inputSound:boolean
}) {
  const {t}=useTranslation('scorePractice')
  const errorText=useScoreError()
  const audio=useMemo(()=>new PianoAudio(),[])
  const transport=useMemo(()=>new Transport(document.score,audio),[document,audio])
  const clock=useMemo(()=>buildClock(document.score),[document.score])
  const coach=useMemo(()=>new ScoreCoach(transport,audio,midi),[transport,audio,midi])
  const sources=useMemo(()=>[...new Map(transport.attacks.map(n=>[sourceKey(n),n]))],[transport])
  const [,redraw]=useState(0)
  const [settings,setSettings]=useState(()=>restore(work,transport.seconds,!!document.xml))
  const [position,setPosition]=useState(()=>clamp(work.position??0,settings.start,settings.end))
  const [running,setRunning]=useState(false)
  const [busy,setBusy]=useState(false)
  const [counting,setCounting]=useState(false)
  const [sheetNavigation,setSheetNavigation]=useState(0)
  const [controls,setControls]=useState<'options'|'speed'|'loop'|'title'|null>(null)
  const [error,setError]=useState('')
  const state=useRef({settings,position})
  state.current={settings,position}
  const initial=useRef(true)
  const startEpoch=useRef(0)
  const initialized=useRef(false)
  const deferredDispose=useRef<{audio:PianoAudio;timer:ReturnType<typeof setTimeout>}>()
  function persist() {
    void scoreLibrary.update(work.id,{position:transport.position,settings:durableSettings(state.current.settings,work.settings)}).catch(()=>undefined)
  }
  const practiceOptions=(options: ScoreSettings)=>({...options,inputSound,
    countIn:options.mode==='playback'?0:options.countIn,
    assignments:document.score.format==='midi'&&sources.length===1&&options.hand!=='both'&&!(sources[0][0] in options.assignments)
      ? {[sources[0][0]]:options.hand}:options.assignments
  })
  useEffect(()=>{
    if(deferredDispose.current?.audio===audio) clearTimeout(deferredDispose.current.timer)
    transport.options=practiceOptions(state.current.settings)
    transport.seek(state.current.position)
    coach.configure(practiceOptions(state.current.settings))
    coach.changed=()=>redraw(value=>value+1)
    coach.failed=()=>{coach.disengage();transport.pause();setError('audioLoad')}
    const detach=coach.attach()
    transport.visualChange=()=>{setPosition(coach.visualPosition);setRunning(transport.running);setCounting(transport.countingIn)}
    transport.audioError=coach.failed
    initialized.current=true
    let frame=0,last=0
    const draw=(timestamp:number)=>{
      coach.tick(timestamp)
      if (coach.playing && timestamp-last>30) {
        setPosition(coach.visualPosition)
        setCounting(transport.countingIn)
        last=timestamp
      }
      frame=requestAnimationFrame(draw)
    }
    frame=requestAnimationFrame(draw)
    const pause=()=>{startEpoch.current++;setBusy(false);coach.disengage();transport.pause();persist()}
    const listener=audioFocus.addListener('focusLost',pause)
    const save=()=>{if (window.document.hidden)pause()}
    window.document.addEventListener('visibilitychange',save)
    const interval=setInterval(()=>{if(transport.running)persist()},5000)
    return ()=>{
      startEpoch.current++
      void listener.then(handle=>handle.remove()).catch(()=>undefined)
      detach()
      coach.changed=()=>undefined
      coach.disengage()
      cancelAnimationFrame(frame);clearInterval(interval);window.document.removeEventListener('visibilitychange',save)
      transport.visualChange=()=>undefined
      transport.pause();persist()
      deferredDispose.current={audio,timer:setTimeout(()=>audio.dispose(),0)}
    }
  },[audio,transport,coach,work.id])
  useEffect(()=>{
    if (!suspended) return
    startEpoch.current++;setBusy(false);setControls(null);coach.disengage();transport.pause();persist()
  },[suspended,coach,transport])
  useEffect(()=>{
    coach.configure(practiceOptions(state.current.settings))
  },[inputSound,coach])
  useEffect(()=>audio.setVolume(settings.volume),[audio,settings.volume])
  useEffect(()=>{
    if (!initialized.current) return
    const timer=setTimeout(persist,300)
    return ()=>clearTimeout(timer)
  },[settings,position,work.id,transport])

  function change(delta:Partial<ScoreSettings>,reconfigure=false) {
    const next={...settings,...delta}
    if (reconfigure) {
      startEpoch.current++
      setBusy(false)
      const resume=coach.playing && settings.mode===next.mode &&
        !('accompaniment' in delta || 'inputSound' in delta || 'metronome' in delta || 'countIn' in delta)
      coach.disengage()
      transport.configure(practiceOptions(next))
      coach.configure(practiceOptions(next))
      if (resume) void coach.start(false).catch(coach.failed)
    }
    setSettings(next)
  }
  async function toggle() {
    if (transport.running||coach.waiting) {coach.disengage();transport.pause();persist();return}
    const options=practiceOptions(settings)
    const usesPiano=settings.mode==='playback'||inputSound||settings.hand!=='both'&&settings.accompaniment
    if (settings.mode!=='playback'&&!coach.midiReady) {setError('connect');return}
    if (settings.mode!=='playback'&&!coach.canJudge(options)) {setError('noHands');return}
    setBusy(true);setError('')
    const request=++startEpoch.current
    try {
      if (usesPiano||settings.metronome||options.countIn>0) await audio.activate()
      if (request!==startEpoch.current || window.document.hidden) return
      if (transport.position>=settings.end) {transport.stop();coach.configure(options);initial.current=true}
      await coach.start(initial.current);initial.current=false
    } catch(error) {
      if (request===startEpoch.current) {coach.disengage();setError(errorCode(error,'audioLoad'))}
    } finally {if(request===startEpoch.current)setBusy(false)}
  }
  const seek=(at:number)=>{
    const resume=coach.playing
    startEpoch.current++
    setBusy(false)
    coach.disengage()
    transport.seek(at)
    setSheetNavigation(value=>value+1)
    coach.configure(practiceOptions(settings))
    initial.current=false
    if (resume) void coach.start(false).catch(coach.failed)
  }
  const setA=()=>change({start:Math.min(transport.position,settings.end-.05),loop:true},true)
  const setB=()=>change({end:Math.max(transport.position,settings.start+.05),loop:true},true)
  const read=()=>({position:coach.visualPosition,feedback:coach.view()})
  const stop=()=>{startEpoch.current++;setBusy(false);coach.disengage();transport.stop();coach.configure(practiceOptions(settings));setSheetNavigation(value=>value+1);initial.current=true;persist()}
  const controlsTitle=controls==='speed'?t('speed'):controls==='loop'?t('loop'):controls==='title'?work.title:t('options')
  const modeOptions=(['playback','wait','performance'] as const)
  const {measures,tempos}=document.score
  const at=clock.positionAt(position)
  const bar=measures[Math.max(0,floorIndex(measures,m=>m.start,at))]
  const tempo=tempos[Math.max(0,floorIndex(tempos,p=>p.at,at))]
  const ratio=clamp((position-settings.start)/(settings.end-settings.start || 1),0,1)
  const active=running||coach.waiting
  const playLabel=t(active?'pause':position>settings.start?'resume':'play')
  const modeSwitch=<div className="score-mode-switch" role="group" aria-label={t('mode')}>
    {modeOptions.map(mode=><button key={mode} aria-pressed={mode===settings.mode} onClick={()=>{
      if(mode===settings.mode)return
      change({mode},true);setError('');initial.current=true
    }}>{t(mode)}</button>)}
  </div>
  return <section className="score-player" data-view={settings.view}>
    <ScoreHeader title={work.title} back={t('library')} onBack={onClose}
      center={modeSwitch} onTitle={()=>setControls('title')} detail={<>
        {bar&&<span className="score-measure">{t('bar',{number:bar.label})}</span>}
        <span className="score-judgement" role="status">
          {counting?t('counting'):coach.feedback&&<span className="score-feedback" data-result={coach.feedback.key}>
            {t(coach.feedback.key,{pitch:coach.feedback.pitch})}
          </span>}
        </span>
      </>}>
      {settings.mode!=='playback'&&onMidiSetup&&<button className="score-connection" onClick={onMidiSetup}
        aria-label={t(coach.midiReady?'midiConnected':'midiSetup')} title={t(coach.midiReady?'midiConnected':'midiSetup')}>
        <i data-connected={coach.midiReady}/><span>{t(coach.midiReady?'midiConnected':'midiSetup')}</span><b aria-hidden="true">MIDI</b></button>}
      {document.xml&&<div className="score-segments" role="group" aria-label={t('displaySettings')}>
        <button aria-pressed={settings.view==='sheets'} aria-label={t('sheet')} title={t('sheet')} onClick={()=>change({view:'sheets'})}><ScoreIcon name="score"/><span>{t('sheet')}</span></button>
        <button aria-pressed={settings.view==='waterfall'} aria-label={t('waterfall')} title={t('waterfall')} onClick={()=>change({view:'waterfall'})}><ScoreIcon name="waterfall"/><span>{t('waterfall')}</span></button>
      </div>}
      <button className="score-icon" aria-label={t('options')} title={t('options')} onClick={()=>setControls('options')}>
        <ScoreIcon name="options"/>
      </button>
    </ScoreHeader>
    <div className="score-stage" data-view={settings.view} data-waiting={coach.waiting}>
      {settings.view==='sheets'&&document.xml?
        <StaffScore xml={document.xml} score={document.score} notes={transport.attacks} seek={seek} position={position} navigation={sheetNavigation} feedback={coach.view()}/>:
        <Waterfall notes={transport.attacks} score={document.score} read={read} speed={settings.speed} isWait={settings.mode==='wait'} hand={n=>coach.hand(n)} />}
      <div className="score-stage-feedback" aria-live="polite">
        {error?<div className="score-player-message" role="alert"><span>{error==='connect'||error==='noHands'?t(error):errorText(error)}</span>
          {error==='noHands'&&sources.length>1&&<button onClick={()=>setControls('options')}>{t('assignments')}</button>}
          <button aria-label={t('close')} onClick={()=>setError('')}>×</button></div>:null}
      </div>
    </div>
    {controls&&<ScoreDialog title={controlsTitle} closeLabel={t('close')} onClose={()=>setControls(null)}>
      <div className="score-settings-body">
      {controls==='speed'&&<><div className="score-segments">{[.5,.75,1,1.25,1.5,2].map(speed=><button key={speed} aria-pressed={speed===settings.speed} onClick={()=>change({speed},true)}>{Math.round(speed*100)}%</button>)}</div>
        <Slider label={t('speed')} value={settings.speed} min={.25} max={2} step={.05} display={Math.round(settings.speed*100)+'%'} change={speed=>change({speed},true)}/></>}
      {controls==='loop'&&<><p>{t('loopHint')}</p><div className="score-loop-points"><div><small>{t('setA')}</small><strong>{timeLabel(settings.start)}</strong><button onClick={setA}>{t('usePosition')}</button></div>
        <div><small>{t('setB')}</small><strong>{timeLabel(settings.end)}</strong><button onClick={setB}>{t('usePosition')}</button></div></div>
        {settings.loop&&<button onClick={()=>change({loop:false,start:0,end:transport.seconds},true)}>{t('clearLoop')}</button>}</>}
      {controls==='options'&&<div className="score-setting-group">
        <Slider label={t('volume')} value={settings.volume} min={0} max={1} step={.01} display={Math.round(settings.volume*100)+'%'} change={volume=>change({volume})}/>
        {settings.mode!=='playback'&&<label>{t('countIn')} <select value={settings.countIn} onChange={e=>change({countIn:Number(e.target.value) as 0|1|2},true)}>
          <option value={0}>{t('noCount')}</option><option value={1}>{t('measures',{count:1})}</option><option value={2}>{t('measures',{count:2})}</option>
        </select></label>}
        {settings.mode==='performance'&&<Slider label={t('latency')} value={settings.latency} min={0} max={200} step={5} change={latency=>change({latency},true)}/>}
        {settings.mode!=='playback'&&settings.hand!=='both'&&document.score.format==='midi'&&sources.length>1&&<fieldset className="score-assignment-group"><legend>{t('assignments')}</legend>
          {sources.map(([key,n])=><label className="score-assignment" key={key}>
            {document.score.tracks[n.track]||t('track',{number:n.track+1})} · {t('channel',{number:n.channel+1})}
            <select value={settings.assignments[key]??'unassigned'} onChange={e=>change({assignments:{...settings.assignments,[key]:e.target.value as AssignedHand}},true)}>
              <option value="unassigned">{t('unassigned')}</option><option value="left">{t('left')}</option><option value="right">{t('right')}</option>
            </select>
          </label>)}
        </fieldset>}
      </div>}
      {controls==='title'&&<div className="score-setting-group">
        {work.composer&&<p>{work.composer}</p>}
        <p>{work.format.toUpperCase()} · {timeLabel(transport.seconds)}</p>
        {document.score.warnings.length>0&&<><strong>{t('scoreNotes')}</strong>{document.score.warnings.map(w=><p key={w}>{t(`warnings.${w}`)}</p>)}</>}
      </div>}
      </div>
    </ScoreDialog>}
    <footer className="score-transport">
      <label className="score-scrubber">
        <span>{timeLabel(position)}</span>
        <input type="range" aria-label={t('position')} min={settings.start} max={settings.end} step={.01}
          style={{backgroundSize:ratio*100+'% 3px'}} value={clamp(position,settings.start,settings.end)}
          onChange={event=>seek(event.currentTarget.valueAsNumber)}/>
        <span>{timeLabel(transport.seconds)}</span>
      </label>
      <div className="score-transport-row">
        <div className="score-playback">
          <button className="score-icon" onClick={()=>seek(transport.position-5)} aria-label={t('rewind')} title={t('rewind')}><ScoreIcon name="rewind"/></button>
          <button disabled={busy} className="score-primary score-play" onClick={()=>void toggle()} aria-label={playLabel} title={playLabel}>
            <ScoreIcon name={active?'pause':'play'}/><span className="score-sr">{playLabel}</span>
          </button>
          <button className="score-icon score-stop" onClick={stop} aria-label={t('stop')} title={t('stop')}><ScoreIcon name="stop"/></button>
          <button className="score-icon" onClick={()=>seek(transport.position+5)} aria-label={t('forward')} title={t('forward')}><ScoreIcon name="forward"/></button>
          {settings.mode==='wait'&&<button className="score-icon score-skip" aria-label={t('skip')} title={t('skip')} disabled={!coach.waiting} onClick={()=>coach.skip()}><ScoreIcon name="skip"/></button>}
        </div>
        <div className="score-context-controls">
          {settings.mode==='playback'?<div className="score-meter">
            <span><ScoreIcon name="metronome"/>{Math.round(60e6*settings.speed/tempo.microseconds)} BPM</span>
            {bar&&<span>{bar.beats}/{bar.beatType}</span>}
          </div>:<>
            <label className="score-hand">
              <ScoreIcon name="keys"/>
              <select aria-label={t('hand')} value={settings.hand} onChange={e=>change({hand:e.target.value as Hand},true)}>
                {(['both','left','right'] as const).map(hand=><option key={hand} value={hand}>{t(hand)}</option>)}
              </select>
              <ScoreIcon name="down"/>
            </label>
            {settings.hand!=='both'&&<button aria-pressed={settings.accompaniment} aria-label={t('accompaniment')} title={t('accompaniment')}
              onClick={()=>change({accompaniment:!settings.accompaniment},true)}>
              <ScoreIcon name={settings.accompaniment?'sound':'muted'}/><span>{t('accompaniment')}</span>
            </button>}
          </>}
        </div>
        <div className="score-transport-tools">
          <button onClick={()=>setControls('speed')} aria-label={t('speed')} title={t('speed')}><ScoreIcon name="tempo"/>{Math.round(settings.speed*100)}%</button>
          <button onClick={()=>setControls('loop')} aria-label={t('loop')} title={t('loop')} aria-pressed={settings.loop}><ScoreIcon name="loop"/><span>{t('loop')}</span></button>
          <button className="score-metronome" aria-label={t('metronome')} title={t('metronome')} aria-pressed={settings.metronome}
            onClick={()=>change({metronome:!settings.metronome},true)}><ScoreIcon name="metronome"/><span>{t('metronome')}</span></button>
        </div>
      </div>
    </footer>
  </section>
}

async function returnToLandscape() {
  if(!Capacitor.isNativePlatform())return
  await scoreLibrary.setLibraryBrowsing(false)
  if(innerWidth>=innerHeight)return
  // Keep the library on screen during the native transition. In split screen
  // Android may decline an orientation request, so never trap the user here.
  await new Promise<void>(resolve=>{
    const finish=()=>{window.removeEventListener('resize',changed);clearTimeout(timeout);resolve()}
    const changed=()=>{if(innerWidth>=innerHeight)finish()}
    const timeout=window.setTimeout(finish,800)
    window.addEventListener('resize',changed)
  })
}

// The library and its PDF reader share a single orientation lifetime.
// Changing books must never relock the Activity, even for one frame.
function useLibraryOrientation(browsing:boolean) {
  const [unavailable,setUnavailable]=useState(false)
  const leaving=useRef(false)
  useLayoutEffect(()=>{
    if(!browsing)return
    let active=true
    leaving.current=false
    const request=(enabled:boolean)=>{
      if(Capacitor.isNativePlatform())void scoreLibrary.setLibraryBrowsing(enabled).catch(()=>{
        if(active&&enabled)setUnavailable(true)
      })
    }
    const hide=()=>request(false)
    const resume=()=>{if(!leaving.current)request(true)}
    document.documentElement.classList.add('score-browsing')
    window.addEventListener('pagehide',hide)
    window.addEventListener('pageshow',resume)
    resume()
    return ()=>{
      active=false
      window.removeEventListener('pagehide',hide)
      window.removeEventListener('pageshow',resume)
      document.documentElement.classList.remove('score-browsing')
      hide()
    }
  },[browsing])
  const leave=useCallback(async (next:()=>void)=>{
    if(leaving.current)return
    leaving.current=true
    // Cleanup also releases the orientation if the bridge was temporarily busy.
    await returnToLandscape().catch(()=>undefined)
    next()
  },[])
  return {unavailable,leave}
}

export function ScorePractice({onBack,midi,onMidiSetup,suspended=false}: {
  onBack:()=>void;midi?:AndroidSightReadingRuntime;onMidiSetup?:()=>void;suspended?:boolean
}) {
  const [selected,setSelected]=useState<{work:Work;document:Document}|null>(null)
  const native=Capacitor.isNativePlatform()
  const [paper,setPaper]=useState<Work|null>(null)
  const {unavailable,leave}=useLibraryOrientation(!suspended&&!selected)
  const exitShelf=useCallback(()=>{void leave(onBack)},[leave,onBack])
  const [inputSound,setInputSound]=useState(false)
  useEffect(()=>{
    if (!native||suspended) return
    let current=true
    void pianoAudioPreferences.readMidiSound().then(next=>{if (current)setInputSound(next)}).catch(()=>undefined)
    return ()=>{current=false}
  },[native,suspended])
  async function openWork(work:Work){
    const document=work.format==='pdf'?null:await scoreLibrary.load(work)
    await scoreLibrary.update(work.id,{opened:true})
    if(document)await leave(()=>setSelected({work,document}))
    else setPaper(work)
  }
  useEffect(()=>{
    if(suspended||paper)return
    const back=()=>{
      const dialog=window.document.querySelector<HTMLDialogElement>('.score-dialog[open]')
      if(dialog) dialog.dispatchEvent(new Event('cancel',{cancelable:true}))
      else if(selected)setSelected(null)
      else if(!window.document.querySelector('.book-room[aria-busy=true]'))exitShelf()
    }
    window.addEventListener('score-request-back',back)
    return ()=>window.removeEventListener('score-request-back',back)
  },[selected,suspended,exitShelf,paper])
  return <>
    <ScoreShelf visible={!paper&&!selected} rotationUnavailable={unavailable} onBack={exitShelf} onOpen={openWork}/>
    {paper&&<PdfReader key={paper.id} work={paper} suspended={suspended} onClose={()=>setPaper(null)}/>}
    {selected&&<Player key={selected.work.id} {...selected} midi={midi} onMidiSetup={onMidiSetup}
      onClose={()=>setSelected(null)} suspended={suspended} inputSound={inputSound}/>}
  </>
}
