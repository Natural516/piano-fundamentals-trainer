import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { pianoAudioPreferences, soundbank, type BankProgress, type BankState } from './soundbank'
import { ScoreDialog, ScoreHeader } from './chrome'
import './score.css'

declare const __QA_BUILD__: boolean

export function PianoSounds({onBack}: {onBack:()=>void}) {
  const {t}=useTranslation('scorePractice')
  const message=(code:string)=>t(`errors.${code}`,{defaultValue:t('errors.storage')})
  const [bank,onBank]=useState<BankState>({installed:false})
  const [loaded,setLoaded]=useState(false)
  const [inputSound,setInputSound]=useState(false)
  const [inputReady,setInputReady]=useState(false)
  const [url,setUrl]=useState(()=>localStorage.getItem('pft-score-qa-bank-catalog')??'')
  const [busy,setBusy]=useState(false)
  const [progress,setProgress]=useState<BankProgress|null>(null)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [confirm,setConfirm]=useState(false)
  useEffect(()=>{
    let removed=false
    void soundbank.status().then(state=>{if(!removed)onBank(state)}).catch(()=>{if(!removed)setError('bankFailed')}).finally(()=>{if(!removed)setLoaded(true)})
    void pianoAudioPreferences.readMidiSound().then(value=>{if(!removed){setInputSound(value);setInputReady(true)}}).catch(()=>{if(!removed)setError('storage')})
    const listener=soundbank.addListener('bankProgress',event=>{ if(!removed)setProgress(event) })
    return ()=>{removed=true;void listener.then(handle=>handle.remove()).catch(()=>undefined)}
  },[])
  async function operate(work:()=>Promise<void>) {
    setBusy(true);setError('');setNotice('');setProgress(null)
    try { await work() } catch(error) {setError(error instanceof Error?error.message:'storage')} finally {setBusy(false);setProgress(null)}
  }
  function install(withDownload:boolean) {
    void operate(async()=>{
      const next=withDownload?await soundbank.download({url:url.trim()}):await soundbank.pickBank()
      if (!next.cancelled) onBank(next)
    })
  }
  const sampleBytes=bank.manifest?.files?.reduce((total,file)=>total+file.bytes,0)??0
  return <section className="score-page score-sounds-page">
    <ScoreHeader title={t('bank')} back={t('back')} onBack={()=>{if(!busy)onBack()}}/>
    <main className="score-panel score-bank">
      <section className="score-bank-card">
        <div className="score-bank-mark" aria-hidden="true">♩</div>
        <div><p className="score-kicker">{!loaded?t('loading'):bank.installed?t('installed',{version:bank.manifest?.version}):t('bankMissingStatus')}</p>
          <h2>Salamander Grand Piano V3</h2><p>{t('bankDescription')}{sampleBytes>0&&<> · {t('sampleSize',{size:(sampleBytes/1e6).toFixed(1)})}</>}</p></div>
      </section>
      <div className="score-actions score-bank-actions">
        {bank.installed&&<button className="score-primary" disabled={busy} onClick={()=>void operate(async()=>{onBank(await soundbank.verifyInstalled());setNotice(t('bankVerified'))})}>{t('verify')}</button>}
        <button className={bank.installed?undefined:'score-primary'} disabled={busy||!loaded} onClick={()=>install(false)}>{t(bank.installed?'bankRepair':'manualBank')}</button>
        {url.trim()&&<><button disabled={busy} onClick={()=>install(true)}>{t('download')}</button>
          <button disabled={busy} onClick={()=>void operate(async()=>{const item=await soundbank.check({url:url.trim()});setNotice(t('available',{version:item.version,size:(item.bytes/1e6).toFixed(1)}))})}>{t('check')}</button></>}
        {busy && progress?.stage==='downloading'?<button onClick={()=>void soundbank.pauseDownload()}>{t('pause')}</button>:null}
      </div>
      {!url.trim()&&<p>{t('bankOffline')}</p>}
      {__QA_BUILD__&&<details className="score-bank-source"><summary>{t('bankSource')}</summary>
        <label className="score-field">{t('catalog')}
          <input type="url" value={url} placeholder="https://" disabled={busy} onChange={e=>{setUrl(e.target.value);localStorage.setItem('pft-score-qa-bank-catalog',e.target.value)}} />
        </label>
      </details>}
      <section className="score-audio-preferences">
        <h3>{t('audioPreferences')}</h3>
        <label className="score-settings-row"><span><strong>{t('inputSound')}</strong><small>{t('inputSoundHelp')}</small></span>
          <input type="checkbox" disabled={!inputReady||busy} checked={inputSound} onChange={event=>{
            const next=event.target.checked
            void operate(async()=>{await pianoAudioPreferences.writeMidiSound(next);setInputSound(next)})
          }}/></label>
      </section>
      {bank.installed&&<button className="score-bank-remove" disabled={busy} onClick={()=>setConfirm(true)}>{t('bankUninstall')}</button>}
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
