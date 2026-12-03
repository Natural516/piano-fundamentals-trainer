import { useEffect, useMemo, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { useTranslation } from 'react-i18next'
import { scoreLibrary, type Work } from './library'
import { defaultPianoVolume, PianoAudio, pianoAudioPreferences, soundbank, type BankState } from './soundbank'
import { Transport, type Hand, type Mode } from './transport'
import { StaffScore, Waterfall } from './visuals'
import { ScoreCoach, type FollowSettings } from './coach'
import { sourceKey, type AssignedHand, type Assignments } from './follow'
import type { AndroidSightReadingRuntime } from '../sightReadingIntegration'
import { ScoreDialog, ScoreHeader } from './chrome'
import './score.css'

type Document = Awaited<ReturnType<typeof scoreLibrary.load>>
type ScoreSettings = FollowSettings & { view:'sheets'|'waterfall'; volume:number }
const missingBank: BankState = { installed:false }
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
    <input type="range" min={min} max={max} step={step} value={value} onChange={e=>change(e.currentTarget.valueAsNumber)} />
    <output>{display??String(value)}</output>
  </label>
}

function useScoreError() {
  const {t}=useTranslation('scorePractice')
  return (code:string) => t(`errors.${code}`,{defaultValue:t('errors.storage')})
}

function Player({work,document,bank,onClose,onBank,midi,onMidiSetup,suspended,inputSound}: {
  work:Work;document:Document;bank:BankState;onClose:()=>void;onBank?:()=>void;
  midi?:AndroidSightReadingRuntime;onMidiSetup?:()=>void;suspended:boolean;inputSound:boolean
}) {
  const {t}=useTranslation('scorePractice')
  const errorText=useScoreError()
  const audio=useMemo(()=>new PianoAudio(bank),[bank])
  const transport=useMemo(()=>new Transport(document.score,audio),[document,audio])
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
    const listener=soundbank.addListener('focusLost',pause)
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
    if (usesPiano&&!audio.ready) {setError('bankMissing');return}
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
  return <section className="score-player">
    <ScoreHeader title={work.title} back={t('library')} onBack={onClose}
      onTitle={()=>setControls('title')} detail={<>{work.format.toUpperCase()} · {timeLabel(transport.seconds)}</>}>
      {settings.mode!=='playback'&&onMidiSetup&&<button className="score-connection" onClick={onMidiSetup}>
        <i data-connected={coach.midiReady}/>{t(coach.midiReady?'midiConnected':'midiSetup')}</button>}
      {document.xml&&<div className="score-segments" role="group" aria-label={t('displaySettings')}>
        <button aria-pressed={settings.view==='sheets'} onClick={()=>change({view:'sheets'})}>{t('sheet')}</button>
        <button aria-pressed={settings.view==='waterfall'} onClick={()=>change({view:'waterfall'})}>{t('waterfall')}</button>
      </div>}
      <button className="score-icon" aria-label={t('options')} title={t('options')} onClick={()=>setControls('options')}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.75"/><circle cx="12" cy="12" r="1.75"/><circle cx="19" cy="12" r="1.75"/>
        </svg>
      </button>
    </ScoreHeader>
    <div className="score-stage" data-view={settings.view} data-waiting={coach.waiting}>
      {settings.view==='sheets'&&document.xml?
        <StaffScore xml={document.xml} score={document.score} notes={transport.attacks} seek={seek} position={position} navigation={sheetNavigation} feedback={coach.view()}/>:
        <Waterfall notes={transport.attacks} read={read} speed={settings.speed} isWait={settings.mode==='wait'} hand={n=>coach.hand(n)} />}
      <div className="score-stage-feedback" aria-live="polite">
        {counting?<span role="status">{t('counting')}</span>:null}
        {coach.feedback?<span className="score-feedback" data-result={coach.feedback.key} role="status">{t(coach.feedback.key,{pitch:coach.feedback.pitch})}</span>:null}
        {error?<div className="score-player-message" role="alert"><span>{error==='connect'||error==='noHands'?t(error):errorText(error)}</span>
          {error==='bankMissing'&&onBank&&<button onClick={onBank}>{t('openPianoSounds')}</button>}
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
      <div className="score-practice-controls">
        <div className="score-segments score-mode-switch" role="group" aria-label={t('mode')}>
          {modeOptions.map(mode=><button key={mode} aria-pressed={mode===settings.mode} onClick={()=>{
            if(mode===settings.mode)return
            change({mode},true);setError('');initial.current=true
          }}>{t(mode)}</button>)}
        </div>
        <div className="score-context-controls">
          {settings.mode!=='playback'&&<><select aria-label={t('hand')} value={settings.hand} onChange={e=>change({hand:e.target.value as Hand},true)}>
            {(['both','left','right'] as const).map(hand=><option key={hand} value={hand}>{t(hand)}</option>)}
          </select>
          {settings.hand!=='both'&&<button aria-pressed={settings.accompaniment} onClick={()=>change({accompaniment:!settings.accompaniment},true)}>{t('accompaniment')}</button>}</>}
        </div>
      </div>
      <label className="score-scrubber">
        <span>{timeLabel(position)}</span>
        <input type="range" aria-label={t('position')} min={settings.start} max={settings.end} step={.01} value={Math.min(settings.end,Math.max(settings.start, position))} onChange={event=>seek(event.currentTarget.valueAsNumber)}/>
        <span>{timeLabel(transport.seconds)}</span>
      </label>
      <div className="score-transport-row">
        <div className="score-actions">
          <button className="score-icon" onClick={()=>seek(transport.position-5)} aria-label={t('rewind')}>↶</button>
          <button disabled={busy} className="score-primary score-play" onClick={()=>void toggle()}>
            <span aria-hidden="true">{running||coach.waiting?'Ⅱ':'▶'}</span>{t(running||coach.waiting?'pause':position>settings.start?'resume':'play')}
          </button>
          <button className="score-icon" onClick={stop} aria-label={t('stop')}>■</button>
          <button className="score-icon" onClick={()=>seek(transport.position+5)} aria-label={t('forward')}>↷</button>
        </div>
        <div className="score-actions score-transport-tools">
          <button onClick={()=>setControls('speed')} aria-label={t('speed')}>{Math.round(settings.speed*100)}%</button>
          <button onClick={()=>setControls('loop')} aria-pressed={settings.loop}>{t('loop')}</button>
          <button className="score-metronome" aria-pressed={settings.metronome} onClick={()=>change({metronome:!settings.metronome},true)}>{t('metronome')}</button>
          {settings.mode==='wait'&&<button disabled={!coach.waiting} onClick={()=>coach.skip()}>{t('skip')}</button>}
        </div>
      </div>
    </footer>
  </section>
}

export function ScorePractice({onBack,midi,onMidiSetup,onPianoSounds,suspended=false}: {
  onBack:()=>void;midi?:AndroidSightReadingRuntime;onMidiSetup?:()=>void;onPianoSounds?:()=>void;suspended?:boolean
}) {
  const {t}=useTranslation('scorePractice')
  const message=useScoreError()
  const [works,setWorks]=useState<Work[]>([])
  const [selected,setSelected]=useState<{work:Work;document:Document}|null>(null)
  const [bank,setBank]=useState<BankState>(missingBank)
  const [inputSound,setInputSound]=useState(false)
  const [busy,setBusy]=useState(false)
  const [filter,setFilter]=useState('')
  const [sort,setSort]=useState('recent')
  const [notice,setNotice]=useState('')
  const [errors,setErrors]=useState<{ filename:string;error:string }[]>([])
  const [confirm,setConfirm]=useState<{mode:'rename'|'remove';work:Work}|null>(null)
  const [name,setName]=useState('')
  const [actions,setActions]=useState<Work|null>(null)
  const native=Capacitor.isNativePlatform()
  const refresh=async()=>setWorks(await scoreLibrary.list())
  useEffect(()=>{
    if (!native) return
    void refresh().catch(error=>setErrors([{filename:'',error:errorCode(error)}]))
  },[native])
  useEffect(()=>{
    if (!native||suspended) return
    let current=true
    void soundbank.status().then(next=>{if (current)setBank(prior=>JSON.stringify(prior)===JSON.stringify(next)?prior:next)})
      .catch(error=>{if (current)setErrors([{filename:'',error:errorCode(error)}])})
    void pianoAudioPreferences.readMidiSound().then(next=>{if (current)setInputSound(next)}).catch(()=>undefined)
    return ()=>{current=false}
  },[native,suspended])
  async function operation(run:()=>Promise<unknown>) {
    setBusy(true);setErrors([]);setNotice('')
    try {await run()} catch(error) {setErrors([{filename:'',error:errorCode(error)}])}
    finally {setBusy(false)}
  }
  const importFiles=()=>void operation(async()=>{
    const results=await scoreLibrary.import((done,total)=>setNotice(t('importing',{done,total})))
    if (results.length) setNotice(t('imported',{count:results.filter(item=>item.work).length}))
    setErrors(results.flatMap(item=>item.error?[{filename:item.filename,error:item.error}]:[]))
    await refresh()
    // A single successful import has an unambiguous next step. A batch or a
    // partial failure stays in the library so each result remains available.
    if (results.length===1&&results[0].work) {
      const work=results[0].work
      setSelected({work,document:await scoreLibrary.load(work)})
    }
  })
  const closeScore=()=>{setSelected(null);void refresh().catch(()=>undefined)}
  useEffect(()=>{
    if (suspended) return
    const back=()=>{
      const dialog=window.document.querySelector<HTMLDialogElement>('.score-dialog[open]')
      if(dialog) dialog.dispatchEvent(new Event('cancel',{cancelable:true}))
      else if(selected) closeScore()
      else if(!busy) onBack()
    }
    window.addEventListener('score-request-back',back)
    return ()=>window.removeEventListener('score-request-back',back)
  },[selected,suspended,onBack,busy])
  if (selected) return <Player key={selected.work.id} {...selected} bank={bank} midi={midi} onMidiSetup={onMidiSetup}
    onClose={closeScore} onBank={onPianoSounds} suspended={suspended} inputSound={inputSound}/>
  const filtered=works.filter(w=>(w.title+' '+w.composer+' '+w.filename).toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()))
    .sort((a,b)=>sort==='name'?a.title.localeCompare(b.title):sort==='duration'?a.seconds-b.seconds:b.importedAt-a.importedAt)
  return <section className="score-page">
    <ScoreHeader title={t('library')} back={t('back')} onBack={onBack}>
      <button className="score-primary" onClick={importFiles} disabled={!native||busy}><span aria-hidden="true">＋</span> {t('import')}</button>
    </ScoreHeader>
    <main className="score-panel score-library">
      <section className="score-library-lead">
        <p>{t('description')}</p>
      </section>
      {!native?<p>{t('unsupported')}</p>:null}
      <div className="score-library-tools">
        <h3>{t('scores')}</h3>
        <input aria-label={t('search')} value={filter} onChange={e=>setFilter(e.target.value)} placeholder={t('search')}/>
        <select aria-label={t('recent')} value={sort} onChange={e=>setSort(e.target.value)}>
          <option value="recent">{t('recent')}</option><option value="name">{t('alphabetical')}</option><option value="duration">{t('duration')}</option>
        </select>
      </div>
      {notice||busy?<p className="score-notice" role="status">{notice||t('loading')}</p>:null}
      {errors.map((e,i)=><p className="score-error" role="alert" key={i}>{e.filename?e.filename+' · ':''}{message(e.error)}</p>)}
      {confirm?<ScoreDialog title={t(confirm.mode)} closeLabel={t('close')} onClose={()=>setConfirm(null)}>
        {confirm.mode==='remove'?<p>{t('removeConfirm',{title:confirm.work.title})}</p>:
          <input aria-label={t('rename')} autoFocus maxLength={200} value={name} onChange={e=>setName(e.target.value)}/>}
        <div className="score-actions">
        <button onClick={()=>setConfirm(null)}>{t('cancel')}</button>
        <button className={confirm.mode==='remove'?'score-danger':'score-primary'} disabled={confirm.mode==='rename'&&!name.trim()} onClick={()=>{const {mode,work}=confirm;setConfirm(null);void operation(async()=>{
          if(mode==='remove')await scoreLibrary.remove(work.id)
          else await scoreLibrary.update(work.id,{title:name.trim()})
          await refresh()
        })}}>{t(confirm.mode==='remove'?'remove':'save')}</button>
        </div>
      </ScoreDialog>:null}
      {actions&&<ScoreDialog title={actions.title} closeLabel={t('close')} onClose={()=>setActions(null)}>
        <div className="score-action-menu">
          <button onClick={()=>{setName(actions.title);setConfirm({mode:'rename',work:actions});setActions(null)}}>{t('rename')}</button>
          <button onClick={()=>{void operation(()=>scoreLibrary.exportOriginal(actions.id));setActions(null)}}>{t('export')}</button>
          <button className="score-danger" onClick={()=>{setConfirm({mode:'remove',work:actions});setActions(null)}}>{t('remove')}</button>
        </div>
      </ScoreDialog>}
      {!filtered.length?<section className="score-empty">
        <span className="score-bank-mark" aria-hidden="true">♪</span>
        <h3>{t(works.length?'noMatches':'emptyTitle')}</h3>
        {!works.length&&<><p>{t('importHint')}</p><button className="score-primary" onClick={importFiles} disabled={!native||busy}>{t('import')}</button></>}
      </section>:<ul className="score-list">{filtered.map(work=><li key={work.id}>
        <button className="score-work" disabled={busy} onClick={()=>void operation(async()=>setSelected({work,document:await scoreLibrary.load(work)}))}>
          <span className="score-file-mark" data-format={work.format} aria-hidden="true">♫</span>
          <span className="score-work-title"><strong>{work.title}</strong>
            {work.composer&&<small>{work.composer}</small>}</span>
          <span className="score-file-meta"><span>{work.format.toUpperCase()}</span><span>{timeLabel(work.seconds)}</span></span>
          {work.position?<small className="score-work-position">{t('position')} {timeLabel(work.position)}</small>:null}
          <span className="score-work-arrow" aria-hidden="true">›</span>
        </button>
        <button className="score-icon score-work-more" disabled={busy} aria-label={t('manageScore')+' · '+work.title} onClick={()=>setActions(work)}>···</button>
      </li>)}</ul>}
    </main>
  </section>
}
