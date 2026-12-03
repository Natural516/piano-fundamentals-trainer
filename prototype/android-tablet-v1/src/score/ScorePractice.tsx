import { useEffect, useMemo, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { useTranslation } from 'react-i18next'
import { scoreLibrary, type Work } from './library'
import { PianoAudio, soundbank, type BankProgress, type BankState } from './soundbank'
import { Transport, type Hand, type Mode } from './transport'
import { StaffScore, Waterfall } from './visuals'
import { ScoreCoach, type FollowSettings } from './coach'
import { sourceKey, type AssignedHand, type Assignments } from './follow'
import type { AndroidSightReadingRuntime } from '../sightReadingIntegration'
import { ScoreDialog, ScoreHeader } from './chrome'
import './score.css'

type Document = Awaited<ReturnType<typeof scoreLibrary.load>>
type ScoreSettings = FollowSettings & {
  view:'sheets'|'waterfall'; volume:number; fall:number; ratio:number; zoom:number; low:number; high:number }
const missingBank: BankState = { installed:false }
const errorCode = (error:unknown, fallback='storage') => error instanceof Error ? error.message || fallback : fallback
const timeLabel = (seconds:number) => Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2,'0')
const clamp = (value:number,min:number,max:number) => Math.max(min,Math.min(max,value))

function restore(work:Work,seconds:number,xml:boolean):ScoreSettings {
  const data=work.settings??{}
  const get=(key:string,fallback:number,min:number,max:number)=>typeof data[key]==='number'&&Number.isFinite(data[key])?clamp(data[key] as number,min,max):fallback
  const start=get('start',0,0,Math.max(0,seconds-.05))
  const end=get('end',seconds,Math.min(seconds,start+.05),seconds)
  const low=Math.round(get('low',21,21,107))
  const assignments:Assignments={}
  if (data.assignments && typeof data.assignments==='object') {
    for (const [key,hand] of Object.entries(data.assignments)) {
      if (/^\d{1,3}:\d{1,2}$/.test(key) && (hand==='left'||hand==='right'||hand==='unassigned')) assignments[key]=hand
    }
  }
  return {speed:get('speed',1,.25,2),start,end,loop:data.loop===true,metronome:data.metronome===true,assignments,
    countIn:data.countIn===1||data.countIn===2?data.countIn:0,view:xml&&data.view!=='waterfall'?'sheets':'waterfall',
    volume:get('volume',.7,0,1),fall:get('fall',1,.4,3),ratio:get('ratio',.19,.09,.35),zoom:get('zoom',.86,.55,1.75),
    low,high:Math.round(get('high',108,low+1,108)),
    mode:data.mode==='wait'||data.mode==='performance'?data.mode:'playback',hand:data.hand==='left'||data.hand==='right'?data.hand:'both',
    inputSound:data.inputSound===true,accompaniment:data.accompaniment===true,latency:get('latency',0,0,200)}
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

function BankPanel({bank,onBank,onBack}: {bank:BankState;onBank:(bank:BankState)=>void;onBack:()=>void}) {
  const {t}=useTranslation('scorePractice')
  const message=useScoreError()
  const [url,setUrl]=useState(()=>localStorage.getItem('pft-score-qa-bank-catalog')??'')
  const [busy,setBusy]=useState(false)
  const [progress,setProgress]=useState<BankProgress|null>(null)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [confirm,setConfirm]=useState(false)
  useEffect(()=>{
    let removed=false
    const listener=soundbank.addListener('bankProgress',event=>{ if(!removed)setProgress(event) })
    return ()=>{removed=true;void listener.then(handle=>handle.remove()).catch(()=>undefined)}
  },[])
  async function operate(work:()=>Promise<void>) {
    setBusy(true);setError('');setNotice('');setProgress(null)
    try { await work() } catch(error) {setError(errorCode(error))} finally {setBusy(false);setProgress(null)}
  }
  function install(withDownload:boolean) {
    void operate(async()=>{
      const next=withDownload?await soundbank.download({url:url.trim()}):await soundbank.pickBank()
      if (!next.cancelled) onBank(next)
    })
  }
  return <section className="score-page">
    <ScoreHeader title={t('bank')} back={t('back')} onBack={()=>{if(!busy)onBack()}}/>
    <main className="score-panel score-bank">
      <section className="score-bank-card">
        <div className="score-bank-mark" aria-hidden="true">♩</div>
        <div><p className="score-kicker">{bank.installed?t('installed',{version:bank.manifest?.version}):t('bankNotInstalled')}</p>
          <h2>Salamander Grand Piano V3</h2><p>{t('bankDescription')}</p></div>
      </section>
      <div className="score-actions">
        <button className="score-primary" disabled={busy} onClick={()=>install(false)}>{t(bank.installed?'bankRepair':'manualBank')}</button>
        {url.trim()&&<><button disabled={busy} onClick={()=>install(true)}>{t('download')}</button>
          <button disabled={busy} onClick={()=>void operate(async()=>{const item=await soundbank.check({url:url.trim()});setNotice(t('available',{version:item.version,size:(item.bytes/1e6).toFixed(1)}))})}>{t('check')}</button></>}
        <button disabled={busy||!bank.installed} onClick={()=>void operate(async()=>{onBank(await soundbank.verifyInstalled());setNotice(t('correct'))})}>{t('verify')}</button>
        <button disabled={busy||!bank.installed} onClick={()=>setConfirm(true)}>{t('bankUninstall')}</button>
        {busy && progress?.stage==='downloading'?<button onClick={()=>void soundbank.pauseDownload()}>{t('pause')}</button>:null}
      </div>
      {!url.trim()&&<p>{t('bankOffline')}</p>}
      <details className="score-bank-source"><summary>{t('bankSource')}</summary>
        <label className="score-field">{t('catalog')}
          <input type="url" value={url} placeholder="https://" disabled={busy} onChange={e=>{setUrl(e.target.value);localStorage.setItem('pft-score-qa-bank-catalog',e.target.value)}} />
        </label>
      </details>
      {confirm?<ScoreDialog title={t('bankUninstall')} closeLabel={t('close')} onClose={()=>setConfirm(false)}><p>{t('confirmBank')}</p>
        <div className="score-actions">
        <button onClick={()=>setConfirm(false)}>{t('cancel')}</button>
        <button className="score-danger" onClick={()=>{setConfirm(false); void operate(async()=>onBank(await soundbank.uninstall()))}}>{t('bankUninstall')}</button>
        </div>
      </ScoreDialog>:null}
      {busy?<div className="score-bank-progress" role="status">{progress?<>{t(`progress.${progress.stage}`)} <progress value={progress.received} max={progress.total} />
        {progress.stage==='downloading'?<span>{(progress.received/1e6).toFixed(1)} / {(progress.total/1e6).toFixed(1)} MB · {(progress.bytesPerSecond/1e6).toFixed(2)} MB/s</span>:null}</>:t('loading')}</div>:null}
      {notice?<p role="status">{notice}</p>:null}{error?<p role="alert">{message(error)}</p>:null}
    </main>
  </section>
}

function Preparation({work,document,bank,onBack,onStart,onBank}: {
  work:Work; document:Document; bank:BankState; onBack:()=>void; onStart:(work:Work)=>void; onBank:()=>void
}) {
  const {t}=useTranslation('scorePractice')
  const [settings,setSettings]=useState(()=>restore(work,work.seconds,!!document.xml))
  const [fullTitle,setFullTitle]=useState(false)
  const [titleOverflow,setTitleOverflow]=useState(false)
  const titleRef=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{
    const title=titleRef.current
    if(!title)return
    const measure=()=>setTitleOverflow(title.scrollHeight>title.clientHeight+1)
    const observer=new ResizeObserver(measure)
    observer.observe(title)
    measure()
    return ()=>observer.disconnect()
  },[work.title])
  const change=(delta:Partial<ScoreSettings>)=>setSettings(value=>({...value,...delta}))
  const open=(position:number)=>onStart({...work,position,settings:{...settings}})
  return <section className="score-page">
    <ScoreHeader title={t('preparation')} back={t('library')} onBack={onBack}/>
    <main className="score-panel score-prep">
      <section className="score-piece-hero">
        <div className="score-piece-copy">
          <p className="score-kicker">{work.format.toUpperCase()} · {timeLabel(work.seconds)}</p>
          <h2 ref={titleRef}>{work.title}</h2>
          {titleOverflow&&<button className="score-full-title" onClick={()=>setFullTitle(true)}>{t('fullTitle')}</button>}
          {work.composer&&<p>{work.composer}</p>}
        </div>
        <div className="score-piece-art" aria-hidden="true"><span>♪</span></div>
      </section>
      <fieldset className="score-prep-options"><legend>{t('mode')}</legend>
        <div className="score-mode-grid">
          {(['playback','wait','performance'] as const).map((mode,index)=>
            <button className="score-mode-card" key={mode} aria-pressed={settings.mode===mode} onClick={()=>change({mode})}>
              <span className="score-mode-mark" aria-hidden="true">{['▶','♪','◷'][index]}</span>
              <strong>{t(mode)}</strong><small>{t(mode+'Hint')}</small>
            </button>)}
        </div>
      </fieldset>
      <div className="score-prep-footer">
        <div className="score-actions">
          {document.xml&&<div className="score-segments" role="group" aria-label={t('displaySettings')}>
            <button aria-pressed={settings.view==='sheets'} onClick={()=>change({view:'sheets'})}>{t('sheet')}</button>
            <button aria-pressed={settings.view==='waterfall'} onClick={()=>change({view:'waterfall'})}>{t('waterfall')}</button>
          </div>}
          {!bank.installed&&settings.mode==='playback'&&<button onClick={onBank}>{t('bankNotInstalled')}</button>}
        </div>
        <div className="score-actions">{(work.position??0)>settings.start&&<button onClick={()=>open(settings.start)}>{t('fromBeginning')}</button>}
          <button className="score-primary" onClick={()=>open(work.position??settings.start)}>{t('startPractice')} <span aria-hidden="true">→</span></button></div>
      </div>
      {document.score.warnings.length>0&&<details><summary>{t('scoreNotes')}</summary>{document.score.warnings.map(w=><p key={w}>{t(`warnings.${w}`)}</p>)}</details>}
      {fullTitle&&<ScoreDialog title={work.title} closeLabel={t('close')} onClose={()=>setFullTitle(false)}>
        {work.composer&&<p>{work.composer}</p>}
      </ScoreDialog>}
    </main>
  </section>
}

function Player({work,document,bank,onClose,onBank,midi,onMidiSetup}: {work:Work;document:Document;bank:BankState;onClose:()=>void;onBank:()=>void;
  midi?:AndroidSightReadingRuntime;onMidiSetup?:()=>void}) {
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
  const [controls,setControls]=useState<'practice'|'speed'|'loop'|null>(null)
  const [settingsTab,setSettingsTab]=useState<'practice'|'display'|'sound'>('practice')
  const [error,setError]=useState('')
  const state=useRef({settings,position})
  state.current={settings,position}
  const initial=useRef(true)
  const startEpoch=useRef(0)
  const initialized=useRef(false)
  const deferredDispose=useRef<ReturnType<typeof setTimeout>>()
  function persist() {
    void scoreLibrary.update(work.id,{position:transport.position,settings:{...state.current.settings}}).catch(()=>undefined)
  }
  useEffect(()=>{
    clearTimeout(deferredDispose.current)
    transport.options=state.current.settings
    transport.seek(state.current.position)
    coach.configure(state.current.settings)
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
      deferredDispose.current=setTimeout(()=>audio.dispose(),0)
    }
  },[audio,transport,coach,work.id])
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
      transport.configure(next)
      coach.configure(next)
      if (resume) void coach.start(false).catch(coach.failed)
    }
    setSettings(next)
  }
  async function toggle() {
    if (transport.running||coach.waiting) {coach.disengage();transport.pause();persist();return}
    if ((settings.mode==='playback'||settings.inputSound||settings.accompaniment)&&!audio.ready) {setError('bankMissing');return}
    if (settings.mode!=='playback'&&!coach.midiReady) {setError('connect');return}
    if (settings.mode!=='playback'&&!coach.canJudge(settings)) {setError('noHands');return}
    setBusy(true);setError('')
    const request=++startEpoch.current
    try {
      if (settings.mode==='playback'||settings.inputSound||settings.accompaniment||settings.metronome||settings.countIn>0) await audio.activate()
      if (request!==startEpoch.current || window.document.hidden) return
      if (transport.position>=settings.end) {transport.stop();coach.configure(settings);initial.current=true}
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
    coach.configure(settings)
    initial.current=false
    if (resume) void coach.start(false).catch(coach.failed)
  }
  const setA=()=>change({start:Math.min(transport.position,settings.end-.05),loop:true},true)
  const setB=()=>change({end:Math.max(transport.position,settings.start+.05),loop:true},true)
  const read=()=>({position:coach.visualPosition,feedback:coach.view()})
  const stop=()=>{startEpoch.current++;setBusy(false);coach.disengage();transport.stop();coach.configure(settings);setSheetNavigation(value=>value+1);initial.current=true;persist()}
  const controlsTitle=controls==='speed'?t('speed'):controls==='loop'?t('loop'):t('settings')
  const modeOptions=(['playback','wait','performance'] as const)
  return <section className="score-player">
    <ScoreHeader title={work.title} back={t('library')} onBack={onClose}
      detail={<>{t(settings.mode)}{settings.mode!=='playback'&&<> · {t(settings.hand)}</>}</>}>
      {settings.mode!=='playback'&&onMidiSetup&&<button className="score-connection" onClick={onMidiSetup}>
        <i data-connected={coach.midiReady}/>{t(coach.midiReady?'midiConnected':'midiSetup')}</button>}
      {document.xml&&<div className="score-segments" role="group" aria-label={t('displaySettings')}>
        <button aria-pressed={settings.view==='sheets'} onClick={()=>change({view:'sheets'})}>{t('sheet')}</button>
        <button aria-pressed={settings.view==='waterfall'} onClick={()=>change({view:'waterfall'})}>{t('waterfall')}</button>
      </div>}
      <button className="score-icon" aria-label={t('settings')} title={t('settings')} onClick={()=>setControls('practice')}>☷</button>
    </ScoreHeader>
    <div className="score-stage" data-view={settings.view} data-waiting={coach.waiting}>
      {settings.view==='sheets'&&document.xml?
        <StaffScore xml={document.xml} score={document.score} notes={transport.attacks} seek={seek} position={position} navigation={sheetNavigation} zoom={settings.zoom} feedback={coach.view()}/>:
        <Waterfall notes={transport.attacks} read={read} low={settings.low} high={settings.high} ratio={settings.ratio} fall={settings.fall} hand={n=>coach.hand(n)} />}
      <div className="score-stage-feedback" aria-live="polite">
        {counting?<span role="status">{t('counting')}</span>:null}
        {coach.feedback?<span className="score-feedback" data-result={coach.feedback.key} role="status">{t(coach.feedback.key,{pitch:coach.feedback.pitch})}</span>:null}
        {error?<span className="score-error" role="alert">{error==='connect'||error==='noHands'?t(error):errorText(error)}</span>:null}
      </div>
    </div>
    {controls&&<ScoreDialog title={controlsTitle} closeLabel={t('close')} onClose={()=>setControls(null)} drawer={controls==='practice'}>
      <div className="score-settings-body">
      {controls==='speed'&&<><div className="score-segments">{[.5,.75,1,1.25,1.5,2].map(speed=><button key={speed} aria-pressed={speed===settings.speed} onClick={()=>change({speed},true)}>{Math.round(speed*100)}%</button>)}</div>
        <Slider label={t('speed')} value={settings.speed} min={.25} max={2} step={.05} display={Math.round(settings.speed*100)+'%'} change={speed=>change({speed},true)}/></>}
      {controls==='loop'&&<><p>{t('loopHint')}</p><div className="score-loop-points"><div><small>{t('setA')}</small><strong>{timeLabel(settings.start)}</strong><button onClick={setA}>{t('usePosition')}</button></div>
        <div><small>{t('setB')}</small><strong>{timeLabel(settings.end)}</strong><button onClick={setB}>{t('usePosition')}</button></div></div>
        {settings.loop&&<button onClick={()=>change({loop:false,start:0,end:transport.seconds},true)}>{t('clearLoop')}</button>}</>}
      {controls==='practice'&&<><div className="score-segments score-tabs" role="group" aria-label={t('settings')}>
        {(['practice','display','sound'] as const).map(tab=><button key={tab} aria-pressed={tab===settingsTab} onClick={()=>setSettingsTab(tab)}>{t(tab+'Settings')}</button>)}
      </div>
      {settingsTab==='display'&&<div className="score-setting-group">
        <Slider label={t('fall')} value={settings.fall} min={.4} max={3} step={.1} change={fall=>change({fall})}/>
        <Slider label={t('pianoRatio')} value={settings.ratio} min={.09} max={.35} step={.01} display={Math.round(settings.ratio*100)+'%'} change={ratio=>change({ratio})}/>
        {document.xml?<Slider label={t('zoom')} value={settings.zoom} min={.55} max={1.75} step={.05} display={Math.round(settings.zoom*100)+'%'} change={zoom=>change({zoom})}/>:null}
        <div className="score-actions">
          <button onClick={()=>change({low:21,high:108})}>{t('allKeys')}</button>
          <button onClick={()=>{let low=107,high=22;for(const n of document.score.notes){low=Math.min(low,n.pitch);high=Math.max(high,n.pitch)}
            change({low:clamp(low-2,21,107),high:clamp(high+2,22,108)})}}>{t('pieceRange')}</button>
        </div>
        <Slider label={t('rangeLow')} value={settings.low} min={21} max={settings.high-1} step={1} change={low=>change({low})}/>
        <Slider label={t('rangeHigh')} value={settings.high} min={settings.low+1} max={108} step={1} change={high=>change({high})}/>
      </div>}
      {settingsTab==='practice'&&<div className="score-setting-group">
        <label className="score-settings-row">{t('mode')} <select value={settings.mode} onChange={e=>change({mode:e.target.value as Mode},true)}>
          {modeOptions.map(mode=><option key={mode} value={mode}>{t(mode)}</option>)}
        </select></label>
        <label><input type="checkbox" checked={settings.metronome} onChange={e=>change({metronome:e.target.checked},true)}/> {t('metronome')}</label>
        <label>{t('hand')} <select value={settings.hand} onChange={e=>change({hand:e.target.value as Hand},true)}>
          {(['both','left','right'] as const).map(hand=><option key={hand} value={hand}>{t(hand)}</option>)}
        </select></label>
        {document.score.format==='midi'?<details><summary>{t('assignments')}</summary>
          {sources.map(([key,n])=><label className="score-assignment" key={key}>
            {document.score.tracks[n.track]||t('track',{number:n.track+1})} · {t('channel',{number:n.channel+1})}
            <select value={settings.assignments[key]??'unassigned'} onChange={e=>change({assignments:{...settings.assignments,[key]:e.target.value as AssignedHand}},true)}>
              <option value="unassigned">{t('unassigned')}</option><option value="left">{t('left')}</option><option value="right">{t('right')}</option>
            </select>
          </label>)}
        </details>:null}
        <label><input type="checkbox" checked={settings.accompaniment} onChange={e=>change({accompaniment:e.target.checked},true)}/> {t('accompaniment')}</label>
        {settings.mode==='performance'&&<details><summary>{t('advanced')}</summary><Slider label={t('latency')} value={settings.latency} min={0} max={200} step={5} change={latency=>change({latency},true)}/></details>}
        <label>{t('countIn')} <select value={settings.countIn} onChange={e=>change({countIn:Number(e.target.value) as 0|1|2},true)}>
          <option value={0}>{t('noCount')}</option><option value={1}>{t('measures',{count:1})}</option><option value={2}>{t('measures',{count:2})}</option>
        </select></label>
      </div>}
      {settingsTab==='sound'&&<div className="score-setting-group">
        <Slider label={t('volume')} value={settings.volume} min={0} max={1} step={.01} display={Math.round(settings.volume*100)+'%'} change={volume=>change({volume})}/>
        <label><input type="checkbox" checked={settings.inputSound} onChange={e=>change({inputSound:e.target.checked},true)}/> {t('inputSound')}</label>
        <button onClick={onBank}>{t('bank')}</button>
      </div>}</>}
      </div>
    </ScoreDialog>}
    <footer className="score-transport">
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
          {settings.mode==='wait'&&<button disabled={!coach.waiting} onClick={()=>coach.skip()}>{t('skip')}</button>}
        </div>
      </div>
    </footer>
  </section>
}

export function ScorePractice({onBack,midi,onMidiSetup}: {onBack:()=>void;midi?:AndroidSightReadingRuntime;onMidiSetup?:()=>void}) {
  const {t}=useTranslation('scorePractice')
  const message=useScoreError()
  const [works,setWorks]=useState<Work[]>([])
  const [selected,setSelected]=useState<{work:Work;document:Document}|null>(null)
  const [player,setPlayer]=useState(false)
  const [bank,setBank]=useState<BankState>(missingBank)
  const [panel,setPanel]=useState(false)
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
    void soundbank.status().then(setBank).catch(error=>setErrors([{filename:'',error:errorCode(error)}]))
  },[native])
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
  })
  if (panel) return <BankPanel bank={bank} onBank={setBank} onBack={()=>setPanel(false)}/>
  const closeScore=()=>{setPlayer(false);setSelected(null);void refresh().catch(()=>undefined)}
  if (selected && player) return <Player key={selected.work.id} {...selected} bank={bank} midi={midi} onMidiSetup={onMidiSetup} onClose={closeScore} onBank={()=>{closeScore();setPanel(true)}} />
  if (selected) return <Preparation {...selected} bank={bank} onBack={closeScore} onBank={()=>setPanel(true)}
    onStart={work=>{setSelected({...selected,work});setPlayer(true)}}/>
  const filtered=works.filter(w=>(w.title+' '+w.composer+' '+w.filename).toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()))
    .sort((a,b)=>sort==='name'?a.title.localeCompare(b.title):sort==='duration'?a.seconds-b.seconds:b.importedAt-a.importedAt)
  return <section className="score-page">
    <ScoreHeader title={t('title')} back={t('back')} onBack={onBack}>
      <button className="score-primary" onClick={importFiles} disabled={!native||busy}><span aria-hidden="true">＋</span> {t('import')}</button>
    </ScoreHeader>
    <main className="score-panel score-library">
      <section className="score-library-lead">
        <div><h2>{t('library')}</h2><p>{t('description')}</p></div>
        <button className="score-bank-link" onClick={()=>setPanel(true)} disabled={!native}>
          <span className="score-mode-mark" aria-hidden="true">♩</span>
          <span>{t(bank.installed?'bankReady':'bankNotInstalled')}</span><span aria-hidden="true">›</span>
        </button>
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
