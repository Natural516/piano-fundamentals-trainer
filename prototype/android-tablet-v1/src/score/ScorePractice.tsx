import { useEffect, useMemo, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { useTranslation } from 'react-i18next'
import { scoreLibrary, type Work } from './library'
import { PianoAudio, soundbank, type BankProgress, type BankState } from './soundbank'
import { Transport } from './transport'
import { StaffScore, Waterfall, emptyFeedback } from './visuals'
import './score.css'

type Document = Awaited<ReturnType<typeof scoreLibrary.load>>
type ScoreSettings = { speed:number; start:number; end:number; loop:boolean; metronome:boolean; countIn:0|1|2;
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
  return {speed:get('speed',1,.25,2),start,end,loop:data.loop===true,metronome:data.metronome===true,
    countIn:data.countIn===1||data.countIn===2?data.countIn:0,view:xml&&data.view!=='waterfall'?'sheets':'waterfall',
    volume:get('volume',.7,0,1),fall:get('fall',1,.4,3),ratio:get('ratio',.19,.09,.35),zoom:get('zoom',.86,.55,1.75),
    low,high:Math.round(get('high',108,low+1,108))}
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
    <header className="score-top"><button onClick={onBack} disabled={busy}>{t('back')}</button><h1>{t('bank')}</h1></header>
    <main className="score-panel">
      <h2>Salamander Grand Piano V3</h2>
      <p>{t('bankDescription')}</p>
      <p>{bank.installed?t('installed',{version:bank.manifest?.version}):t('bankMissing')}</p>
      <label className="score-field">{t('catalog')}
        <input type="url" value={url} placeholder="https://" disabled={busy} onChange={e=>{setUrl(e.target.value);localStorage.setItem('pft-score-qa-bank-catalog',e.target.value)}} />
      </label>
      <div className="score-actions">
        <button disabled={busy} onClick={()=>install(false)}>{t('manualBank')}</button>
        <button disabled={busy||!url.trim()} onClick={()=>install(true)}>{t(bank.installed?'bankRepair':'download')}</button>
        <button disabled={busy||!url.trim()} onClick={()=>void operate(async()=>{const item=await soundbank.check({url:url.trim()});setNotice(t('available',{version:item.version,size:(item.bytes/1e6).toFixed(1)}))})}>{t('check')}</button>
        <button disabled={busy||!bank.installed} onClick={()=>void operate(async()=>{onBank(await soundbank.verifyInstalled());setNotice(t('correct'))})}>{t('verify')}</button>
        <button disabled={busy||!bank.installed} onClick={()=>setConfirm(true)}>{t('bankUninstall')}</button>
        {busy && (!progress||progress.stage==='downloading')?<button onClick={()=>void soundbank.pauseDownload()}>{t('pause')}</button>:null}
      </div>
      {confirm?<div className="score-confirm" role="alertdialog" aria-label={t('bankUninstall')}><p>{t('confirmBank')}</p>
        <button onClick={()=>setConfirm(false)}>{t('cancel')}</button>
        <button onClick={()=>{setConfirm(false); void operate(async()=>onBank(await soundbank.uninstall()))}}>{t('bankUninstall')}</button>
      </div>:null}
      {busy?<div role="status">{progress?<>{t(`progress.${progress.stage}`)} <progress value={progress.received} max={progress.total} />
        {progress.stage==='downloading'?<span>{(progress.received/1e6).toFixed(1)} / {(progress.total/1e6).toFixed(1)} MB · {(progress.bytesPerSecond/1e6).toFixed(2)} MB/s</span>:null}</>:t('loading')}</div>:null}
      {notice?<p role="status">{notice}</p>:null}{error?<p role="alert">{message(error)}</p>:null}
    </main>
  </section>
}

function Player({work,document,bank,onClose,onBank}: {work:Work;document:Document;bank:BankState;onClose:()=>void;onBank:()=>void}) {
  const {t}=useTranslation('scorePractice')
  const errorText=useScoreError()
  const audio=useMemo(()=>new PianoAudio(bank),[bank])
  const transport=useMemo(()=>new Transport(document.score,audio),[document,audio])
  const [settings,setSettings]=useState(()=>restore(work,transport.seconds,!!document.xml))
  const [position,setPosition]=useState(()=>clamp(work.position??0,settings.start,settings.end))
  const [running,setRunning]=useState(false)
  const [busy,setBusy]=useState(false)
  const [counting,setCounting]=useState(false)
  const [controls,setControls]=useState(false)
  const [error,setError]=useState('')
  const state=useRef({settings,position})
  state.current={settings,position}
  const initial=useRef(true)
  const initialized=useRef(false)
  const deferredDispose=useRef<ReturnType<typeof setTimeout>>()
  function persist() {
    void scoreLibrary.update(work.id,{position:transport.position,settings:{...state.current.settings}}).catch(()=>undefined)
  }
  useEffect(()=>{
    clearTimeout(deferredDispose.current)
    transport.options=state.current.settings
    transport.seek(state.current.position)
    transport.visualChange=()=>{setPosition(transport.position);setRunning(transport.running);setCounting(transport.countingIn)}
    transport.audioError=()=>setError('audioLoad')
    initialized.current=true
    let frame=0,last=0
    const draw=(timestamp:number)=>{
      if (transport.running && timestamp-last>30) {
        setPosition(transport.position)
        setCounting(transport.countingIn)
        last=timestamp
      }
      frame=requestAnimationFrame(draw)
    }
    frame=requestAnimationFrame(draw)
    const listener=soundbank.addListener('focusLost',()=>{transport.pause();persist()})
    const save=()=>{if (window.document.hidden){transport.pause();persist()}}
    window.document.addEventListener('visibilitychange',save)
    const interval=setInterval(()=>{if(transport.running)persist()},5000)
    return ()=>{
      void listener.then(handle=>handle.remove()).catch(()=>undefined)
      cancelAnimationFrame(frame);clearInterval(interval);window.document.removeEventListener('visibilitychange',save)
      transport.visualChange=()=>undefined
      transport.pause();persist()
      deferredDispose.current=setTimeout(()=>audio.dispose(),0)
    }
  },[audio,transport,work.id])
  useEffect(()=>audio.setVolume(settings.volume),[audio,settings.volume])
  useEffect(()=>{
    if (!initialized.current) return
    const timer=setTimeout(persist,300)
    return ()=>clearTimeout(timer)
  },[settings,position,work.id,transport])

  function change(delta:Partial<ScoreSettings>,reconfigure=false) {
    const next={...settings,...delta}
    if (reconfigure) transport.configure(next)
    setSettings(next)
  }
  async function toggle() {
    if (transport.running) { transport.pause();persist();return }
    if (!audio.ready) {setError('bankMissing');return}
    setBusy(true);setError('')
    try {await audio.activate();await transport.play(initial.current);initial.current=false}
    catch(error){setError(errorCode(error,'audioLoad'))}finally{setBusy(false)}
  }
  const seek=(at:number)=>{
    const resume=transport.running
    transport.seek(at)
    initial.current=false
    if (resume) void transport.play().catch(()=>setError('audioLoad'))
  }
  const setA=()=>change({start:Math.min(position,settings.end-.05),loop:true},true)
  const setB=()=>change({end:Math.max(position,settings.start+.05),loop:true},true)
  const read=()=>({position:transport.position,feedback:emptyFeedback})
  return <section className="score-player">
    <header className="score-top"><button onClick={onClose} aria-label={t('library')}>‹ {t('library')}</button>
      <h1 title={work.title}>{work.title}</h1>
      <div className="score-actions">
        {document.xml?<><button aria-pressed={settings.view==='sheets'} onClick={()=>change({view:'sheets'})}>{t('sheet')}</button>
          <button aria-pressed={settings.view==='waterfall'} onClick={()=>change({view:'waterfall'})}>{t('waterfall')}</button></>:null}
        <button onClick={()=>setControls(!controls)} aria-expanded={controls}>{t('settings')}</button>
      </div>
    </header>
    <div className="score-stage">
      {settings.view==='sheets'&&document.xml?
        <StaffScore xml={document.xml} score={document.score} notes={transport.attacks} seek={seek} position={position} zoom={settings.zoom} feedback={emptyFeedback}/>:
        <Waterfall notes={transport.attacks} read={read} low={settings.low} high={settings.high} ratio={settings.ratio} fall={settings.fall} hand={n=>n.written?.staff===2?'left':n.written?.staff===1?'right':'unassigned'} />}
      {controls?<aside className="score-controls">
        <Slider label={t('speed')} value={settings.speed} min={.25} max={2} step={.05} display={Math.round(settings.speed*100)+'%'} change={speed=>change({speed},true)}/>
        <Slider label={t('fall')} value={settings.fall} min={.4} max={3} step={.1} change={fall=>change({fall})}/>
        <Slider label={t('pianoRatio')} value={settings.ratio} min={.09} max={.35} step={.01} display={Math.round(settings.ratio*100)+'%'} change={ratio=>change({ratio})}/>
        {document.xml?<Slider label={t('zoom')} value={settings.zoom} min={.55} max={1.75} step={.05} display={Math.round(settings.zoom*100)+'%'} change={zoom=>change({zoom})}/>:null}
        <Slider label={t('volume')} value={settings.volume} min={0} max={1} step={.01} display={Math.round(settings.volume*100)+'%'} change={volume=>change({volume})}/>
        <div className="score-actions">
          <button onClick={()=>change({low:21,high:108})}>{t('allKeys')}</button>
          <button onClick={()=>{let low=107,high=22;for(const n of document.score.notes){low=Math.min(low,n.pitch);high=Math.max(high,n.pitch)}
            change({low:clamp(low-2,21,107),high:clamp(high+2,22,108)})}}>{t('pieceRange')}</button>
        </div>
        <Slider label={t('rangeLow')} value={settings.low} min={21} max={settings.high-1} step={1} change={low=>change({low})}/>
        <Slider label={t('rangeHigh')} value={settings.high} min={settings.low+1} max={108} step={1} change={high=>change({high})}/>
        <label><input type="checkbox" checked={settings.metronome} onChange={e=>change({metronome:e.target.checked},true)}/> {t('metronome')}</label>
        <label>{t('countIn')} <select value={settings.countIn} onChange={e=>change({countIn:Number(e.target.value) as 0|1|2},true)}>
          <option value={0}>{t('noCount')}</option><option value={1}>{t('measures',{count:1})}</option><option value={2}>{t('measures',{count:2})}</option>
        </select></label>
        {document.score.warnings.map(w=><p key={w}>{t(`warnings.${w}`)}</p>)}
      </aside>:null}
    </div>
    <footer className="score-transport">
      <div className="score-actions">
        <button disabled={busy} className="score-primary" onClick={()=>void toggle()}>{t(running?'pause':position>settings.start?'resume':'play')}</button>
        <button onClick={()=>{transport.stop();initial.current=true;persist()}}>{t('stop')}</button>
        <button onClick={()=>seek(position-5)} aria-label={t('rewind')}>−5s</button><button onClick={()=>seek(position+5)} aria-label={t('forward')}>+5s</button>
        <button onClick={setA}>{t('setA')}</button><button onClick={setB}>{t('setB')}</button>
        {settings.loop?<button onClick={()=>change({loop:false,start:0,end:transport.seconds},true)}>{t('clearLoop')}</button>:null}
        <span className="score-transport-facts">{Math.round(settings.speed*100)}% {settings.loop?' · A '+timeLabel(settings.start)+' – B '+timeLabel(settings.end):''}</span>
      </div>
      <Slider label={t('position')} value={position} min={settings.start} max={settings.end} step={.01} display={timeLabel(position)+' / '+timeLabel(transport.seconds)} change={seek}/>
      {counting?<span role="status">{t('counting')}</span>:null}
      {error?<span role="alert">{errorText(error)}</span>:null}
      {!bank.installed?<button onClick={onBank}>{t('bank')} · {t('errors.bankMissing')}</button>:null}
    </footer>
  </section>
}

export function ScorePractice({onBack}: {onBack:()=>void}) {
  const {t}=useTranslation('scorePractice')
  const message=useScoreError()
  const [works,setWorks]=useState<Work[]>([])
  const [selected,setSelected]=useState<{work:Work;document:Document}|null>(null)
  const [bank,setBank]=useState<BankState>(missingBank)
  const [panel,setPanel]=useState(false)
  const [busy,setBusy]=useState(false)
  const [filter,setFilter]=useState('')
  const [sort,setSort]=useState('recent')
  const [notice,setNotice]=useState('')
  const [errors,setErrors]=useState<{ filename:string;error:string }[]>([])
  const [confirm,setConfirm]=useState<{mode:'rename'|'remove';work:Work}|null>(null)
  const [name,setName]=useState('')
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
  if (selected) return <Player key={selected.work.id} {...selected} bank={bank} onClose={()=>{setSelected(null);void refresh().catch(()=>undefined)}} onBank={()=>{setSelected(null);setPanel(true)}} />
  const filtered=works.filter(w=>(w.title+' '+w.composer+' '+w.filename).toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()))
    .sort((a,b)=>sort==='name'?a.title.localeCompare(b.title):sort==='duration'?a.seconds-b.seconds:b.importedAt-a.importedAt)
  return <section className="score-page">
    <header className="score-top"><button onClick={onBack}>{t('back')}</button><h1>{t('library')}</h1>
      <div className="score-actions"><button onClick={()=>setPanel(true)} disabled={!native||busy}>{t('bank')}</button>
        <button className="score-primary" onClick={importFiles} disabled={!native||busy}>{t('import')}</button></div>
    </header>
    <main className="score-panel">
      <p>{t('description')}</p>
      {!bank.installed?<p>{t('bankMissing')}</p>:<p>{t('installed',{version:bank.manifest?.version})}</p>}
      {!native?<p>{t('unsupported')}</p>:null}
      <div className="score-actions">
        <input aria-label={t('search')} value={filter} onChange={e=>setFilter(e.target.value)} placeholder={t('search')}/>
        <select aria-label={t('recent')} value={sort} onChange={e=>setSort(e.target.value)}>
          <option value="recent">{t('recent')}</option><option value="name">{t('alphabetical')}</option><option value="duration">{t('duration')}</option>
        </select>
      </div>
      {notice||busy?<p role="status">{notice||t('loading')}</p>:null}
      {errors.map((e,i)=><p role="alert" key={i}>{e.filename?e.filename+' · ':''}{message(e.error)}</p>)}
      {confirm?<div role="alertdialog" aria-label={t(confirm.mode)} className="score-confirm">
        {confirm.mode==='remove'?<p>{t('removeConfirm',{title:confirm.work.title})}</p>:
          <input aria-label={t('rename')} autoFocus maxLength={200} value={name} onChange={e=>setName(e.target.value)}/>}
        <button onClick={()=>setConfirm(null)}>{t('cancel')}</button>
        <button disabled={confirm.mode==='rename'&&!name.trim()} onClick={()=>{const {mode,work}=confirm;setConfirm(null);void operation(async()=>{
          if(mode==='remove')await scoreLibrary.remove(work.id)
          else await scoreLibrary.update(work.id,{title:name.trim()})
          await refresh()
        })}}>{t(confirm.mode==='remove'?'remove':'save')}</button>
      </div>:null}
      {!filtered.length?<p>{t('empty')}</p>:<ul className="score-list">{filtered.map(work=><li key={work.id}>
        <button className="score-work" disabled={busy} onClick={()=>void operation(async()=>setSelected({work,document:await scoreLibrary.load(work)}))}>
          <strong>{work.title}</strong>
          <span>{work.composer?work.composer+' · ':''}{work.format.toUpperCase()} · {timeLabel(work.seconds)}
            {work.position?' · '+t('position')+' '+timeLabel(work.position):''}</span>
        </button>
        <div className="score-actions">
          <button disabled={busy} onClick={()=>{setName(work.title);setConfirm({mode:'rename',work})}}>{t('rename')}</button>
          <button disabled={busy} onClick={()=>void operation(()=>scoreLibrary.exportOriginal(work.id))}>{t('export')}</button>
          <button disabled={busy} onClick={()=>setConfirm({mode:'remove',work})}>{t('remove')}</button>
        </div>
      </li>)}</ul>}
    </main>
  </section>
}
