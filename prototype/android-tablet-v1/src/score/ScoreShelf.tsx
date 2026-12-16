import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { useTranslation } from 'react-i18next'
import { scoreLibrary, workTitle, type Work } from './library'
import type { Shelf } from './paper'
import { ScoreDialog, ScoreHeader, ScoreIcon } from './chrome'
import './shelf.css'

function PdfThumbnail({id}:{id:string}) {
  const host=useRef<HTMLSpanElement>(null)
  const [url,setUrl]=useState('')
  useEffect(()=>{
    let active=true
    const observer=new IntersectionObserver(entries=>{
      if(!entries[0]?.isIntersecting)return
      observer.disconnect()
      void scoreLibrary.page(id,0,'cover').then(r=>{
        if(active)setUrl(Capacitor.convertFileSrc(r.path))
      }).catch(()=>{/* Keep the format icon if a cover cannot be read. */})
    },{rootMargin:'120px'})
    observer.observe(host.current!)
    return ()=>{active=false;observer.disconnect()}
  },[id])
  return <span ref={host} className="book-pdf" aria-hidden="true">
    {url?<img src={url} alt="" onError={()=>setUrl('')}/>:<ScoreIcon name="single"/>}
  </span>
}

function formatName(work:Work){
  return work.format.startsWith('mid')?'MIDI':work.format==='musicxml'?'MusicXML':work.format.toUpperCase()
}

// A printed jacket for playable works. These abstract illustrations are not score previews.
function Jacket({work}:{work:Work}) {
  const seed=parseInt(work.id.slice(0,7),16)||0
  const midi=work.format.startsWith('mid')
  return <span className="book-jacket" data-ink={midi?'indigo':['sage','russet','ocean','umber'][seed%4]} aria-hidden="true">
    <span className="book-format">{formatName(work)}</span>
    <svg viewBox="0 0 180 120" fill="none" stroke="currentColor" strokeWidth="1.1">
      {midi?<g strokeWidth="5" strokeLinecap="round">
        {Array.from({length:18},(_,n)=>{
          const y=32+Math.sin(n*.45+seed)*20
          return <path key={n} d={`M${n*9+13} ${y}v${10+(seed+n*17)%43}`} opacity={n%3===0?1:.65}/>
        })}
      </g>:<>
        {Array.from({length:5},(_,i)=><path key={i} transform={`translate(0 ${i*8})`}
          d={seed%2?'M-10 58C46 69 96 0 190 37':'M-5 38C80 4 134 74 188 40'} opacity=".64"/>)}
        <g fill="currentColor" stroke="none" transform={`translate(89 ${seed%2?44:54})`}>
          <ellipse cx="-6" cy="12" rx="7" ry="4.6" transform="rotate(-20 -6 12)"/>
          <path d="M-1 12v-45h2v45zM1-33c0 10 17 18 7 33 5-15-7-19-7-19Z"/>
        </g>
      </>}
    </svg>
    <span className="book-imprint">PIANO</span>
  </span>
}

type Dialog=
  |{kind:'actions'|'rename'|'remove'|'assign';work:Work}
  |{kind:'newShelf';work?:Work}
  |{kind:'changeShelf'|'removeShelf'|'addScores';shelf:Shelf}

const viewKey='pft.scoreLibrary.layout'
const duration=(s:number)=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')

export function ScoreShelf({visible,rotationUnavailable,onBack,onOpen}:{
  visible:boolean; rotationUnavailable:boolean; onBack:()=>void; onOpen:(work:Work)=>Promise<void>
}) {
  const {t}=useTranslation('scorePractice')
  const [works,setWorks]=useState<Work[]>([])
  const [shelves,setShelves]=useState<Shelf[]>([])
  const [view,setView]=useState(()=>localStorage.getItem(viewKey)==='list'?'list':'covers')
  const [tab,setTab]=useState('all')
  const [sort,setSort]=useState('byUse')
  const [filter,setFilter]=useState('')
  const [busy,setBusy]=useState(false)
  const [loaded,setLoaded]=useState(false)
  const [notice,setNotice]=useState('')
  const [errors,setErrors]=useState<{filename:string;error:string;existingId?:string}[]>([])
  const [dialog,setDialog]=useState<Dialog|null>(null)
  const [name,setName]=useState('')
  const [members,setMembers]=useState<string[]>([])
  const panel=useRef<HTMLElement>(null)
  const place=useRef<{id:string;offset:number;top:number;items:Work[]}|null>(null)
  const native=Capacitor.isNativePlatform()
  const active=shelves.find(s=>'shelf:'+s.name===tab)
  const title=active?.name??t(tab)
  const changeTab=(value:string)=>{
    place.current=null
    setTab(value);setFilter('');setNotice('');setErrors([])
    if(panel.current)panel.current.scrollTop=0
  }
  const failed=(error:unknown)=>setErrors([{filename:'',error:error instanceof Error?error.message:'storage'}])
  async function refresh(){
    const data=await scoreLibrary.list()
    setWorks(data.items);setShelves(data.shelves);setLoaded(true)
  }
  useEffect(()=>{
    if(native&&visible)void refresh().catch(failed)
  },[native,visible])
  useEffect(()=>{
    if(!notice||busy)return
    const timer=setTimeout(()=>setNotice(''),2800)
    return ()=>clearTimeout(timer)
  },[busy,notice])
  // Keep the part of the shelf being browsed, even if "last opened" moves
  // the score to the top or a rotation changes the number of columns.
  function openFromShelf(work:Work){
    const node=panel.current
    if(node&&node.scrollTop>0){
      const edge=node.getBoundingClientRect().top+(node.querySelector('.book-toolbar')?.clientHeight??0)
      const anchor=Array.from(node.querySelectorAll<HTMLElement>('li[data-work]')).find(row=>
        row.dataset.work!==work.id&&row.getBoundingClientRect().bottom>edge)
      place.current={id:anchor?.dataset.work??'',offset:anchor?anchor.getBoundingClientRect().top-edge:0,top:node.scrollTop,items:works}
    }
    void operation(()=>onOpen(work))
  }
  useLayoutEffect(()=>{
    const node=panel.current, saved=place.current
    if(!visible||!node||!saved||works===saved.items)return
    place.current=null
    const anchor=Array.from(node.querySelectorAll<HTMLElement>('li[data-work]')).find(row=>row.dataset.work===saved.id)
    const edge=node.getBoundingClientRect().top+(node.querySelector('.book-toolbar')?.clientHeight??0)
    node.scrollTop=anchor?node.scrollTop+anchor.getBoundingClientRect().top-edge-saved.offset:saved.top
  },[visible,works])
  async function operation(run:()=>Promise<unknown>){
    setBusy(true);setErrors([]);setNotice('')
    try{await run()}catch(error){place.current=null;failed(error);setNotice('')}finally{setBusy(false)}
  }
  function importFiles(){
    void operation(async()=>{
      const results=await scoreLibrary.import((done,total)=>setNotice(t('importing',{done,total})))
      if(!results.length)return
      if(panel.current)panel.current.scrollTop=0
      const added=results.filter(item=>item.work).length
      if(added)changeTab('all')
      setNotice(added?t('imported',{count:added}):'')
      setErrors(results.flatMap(item=>item.error?[{filename:item.filename,error:item.error,existingId:item.existingId}]:[]))
      await refresh()
      if(results.length===1&&results[0].work){
        setNotice('');await onOpen(results[0].work)
      }
    })
  }
  const titleCounts=new Map<string,number>()
  for(const work of works)titleCounts.set(work.title,(titleCounts.get(work.title)??0)+1)
  const filtered=works.filter(w=>tab==='all'||(tab==='favorites'&&w.favorite)||(tab==='recents'&&w.openedAt)||active?.ids.includes(w.id))
    .filter(w=>(workTitle(w)+' '+w.composer+' '+w.filename).toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()))
    .sort((a,b)=>{
      if(tab==='recents')return (b.openedAt??0)-(a.openedAt??0)
      if(sort==='name')return a.title.localeCompare(b.title)
      if(sort==='duration')return (a.pages?Infinity:a.seconds)-(b.pages?Infinity:b.seconds)||a.title.localeCompare(b.title)
      if(sort==='recent')return b.importedAt-a.importedAt
      return (b.openedAt??b.importedAt)-(a.openedAt??a.importedAt)
    })
  const organize=async(next:Shelf[])=>{
    await scoreLibrary.organize(next);setShelves(next)
  }
  const newShelf=(work?:Work)=>{setName('');setDialog({kind:'newShelf',work})}
  const member=(id:string)=>setMembers(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id])
  const close=()=>setDialog(null)
  const saveDialog=(action:Dialog)=>void operation(async()=>{
    const value=name.trim()
    switch(action.kind) {
      case 'newShelf':
        await organize([...shelves,{name:value,ids:action.work?[action.work.id]:[]}])
        if(!action.work)changeTab('shelf:'+value)
        break
      case 'changeShelf':
        await organize(shelves.map(s=>s===action.shelf?{...s,name:value}:s))
        setTab('shelf:'+value)
        break
      case 'removeShelf':
        await organize(shelves.filter(s=>s!==action.shelf))
        changeTab('all')
        break
      case 'addScores':
        await organize(shelves.map(s=>s===action.shelf?{...s,ids:members}:s))
        setFilter('')
        break
      case 'assign':
        await organize(shelves.map(s=>({...s,ids:members.includes(s.name)
          ?[...new Set([...s.ids,action.work.id])]:s.ids.filter(x=>x!==action.work.id)})))
        break
      case 'rename':
        await scoreLibrary.update(action.work.id,{title:value});await refresh()
        break
      case 'remove':
        await scoreLibrary.remove(action.work.id)
        await refresh()
        break
    }
    close()
  })
  const naming=dialog&&['newShelf','changeShelf','rename'].includes(dialog.kind)
  const removing=dialog?.kind==='removeShelf'||dialog?.kind==='remove'
  const duplicate=naming&&dialog.kind!=='rename'&&shelves.some(s=>s.name.toLocaleLowerCase()===name.trim().toLocaleLowerCase()&&
    !(dialog.kind==='changeShelf'&&s===dialog.shelf))
  const problem=errors.map((e,i)=>{
    const existing=works.find(w=>w.id===e.existingId)
    return <div className={existing?'score-notice book-duplicate':'score-error'} role="alert" key={i}>
      <span>{e.filename?e.filename+' · ':''}{t('errors.'+e.error,{defaultValue:t('errors.storage')})}</span>
      {existing&&<button className="score-primary" onClick={()=>void operation(()=>onOpen(existing))}>{t('open')}</button>}
    </div>
  })
  return <section className="score-page book-room" aria-busy={busy} hidden={!visible}>
    <ScoreHeader title={t('library')} back={t('back')} onBack={onBack}>
      <label className="score-search"><ScoreIcon name="search"/>
        <input type="search" aria-label={t('search')} value={filter} onChange={e=>{setFilter(e.target.value);if(panel.current)panel.current.scrollTop=0}} placeholder={t('search')}/>
      </label>
      <button className="score-primary score-import" onClick={importFiles} disabled={!native||busy}><ScoreIcon name="plus"/>{t('import')}</button>
    </ScoreHeader>
    <div className="book-layout">
      <aside className="book-nav">
        {(['all','recents','favorites'] as const).map((type,i)=><button key={type} aria-pressed={tab===type} onClick={()=>changeTab(type)}>
          <ScoreIcon name={(['books','history','star'] as const)[i]}/><span>{t(type)}</span>
        </button>)}
        <div className="book-section" role="group" aria-label={t('collections')}>
          <button className="book-create" onClick={()=>newShelf()}><ScoreIcon name="plus"/><span>{t('newShelf')}</span></button>
          {shelves.map(s=><button key={s.name} title={s.name} aria-pressed={active===s} onClick={()=>changeTab('shelf:'+s.name)}>
            <ScoreIcon name="folder"/><span>{s.name}</span><small>{s.ids.length}</small>
          </button>)}
        </div>
      </aside>
      <main ref={panel} className="score-library">
        <div className="book-toolbar">
          <h2><span>{title}</span> <small>{filtered.length}</small></h2>
          {active&&<>
            <button className="score-icon" aria-label={t('changeShelf')} onClick={()=>{setName(active.name);setDialog({kind:'changeShelf',shelf:active})}}><ScoreIcon name="edit"/></button>
            <button className="book-add" onClick={()=>{setMembers(active.ids);setDialog({kind:'addScores',shelf:active})}}><ScoreIcon name="plus"/>{t('addScores')}</button>
          </>}
          {tab!=='recents'&&<label className="score-sort"><select aria-label={t('sort')} value={sort} onChange={e=>{setSort(e.target.value);if(panel.current)panel.current.scrollTop=0}}>
            {['byUse','recent','name','duration'].map(v=><option value={v} key={v}>{t(v==='name'?'alphabetical':v)}</option>)}
          </select><ScoreIcon name="down"/></label>}
          <div className="book-view">{(['covers','list'] as const).map(v=>
            <button className="score-icon" key={v} aria-label={t(v)} title={t(v)} aria-pressed={view===v}
              onClick={()=>{setView(v);localStorage.setItem(viewKey,v)}}><ScoreIcon name={v}/><span>{t(v)}</span></button>)}</div>
        </div>
        {rotationUnavailable&&<p className="score-notice" role="status">{t('rotationUnavailable')}</p>}
        {!native&&<p>{t('unsupported')}</p>}
        {notice||busy?<p className="score-notice" role="status">{notice||t('loading')}</p>:null}
        {!dialog&&problem}
        {loaded&&!filtered.length?<section className="score-empty">
          <span className="book-empty-icon"><ScoreIcon name={tab==='favorites'?'star':active?'folder':'books'}/></span>
          <h3>{t(filter?'noMatches':active?'noScores':tab==='recents'?'noRecent':tab==='favorites'?'noFavorites':'emptyTitle')}</h3>
          {filter?<button onClick={()=>setFilter('')}>{t('clearSearch')}</button>:tab==='all'&&<>
            <p>{t('description')}</p><p>{t('importHint')}</p>
            <button className="score-primary" onClick={importFiles} disabled={!native||busy}>{t('import')}</button>
          </>}
        </section>:<ul className={'book-works is-'+view}>{filtered.map(work=>{
          const page=(work.reading?.page??0)+1
          const subtitle=(titleCounts.get(work.title)??0)>1?work.filename:view==='list'?work.composer:''
          const title=workTitle(work)
          const progress=work.pages?work.reading?page/work.pages:0:(work.position??0)/(work.seconds||1)
          return <li key={work.id} data-work={work.id} title={work.filename}>
            <button className="score-work" disabled={busy} onClick={()=>openFromShelf(work)}>
              <span className="book-art">{work.pages?<PdfThumbnail id={work.id}/>:<Jacket work={work}/>}</span>
              <span className="score-work-title"><strong>{title}</strong>
                {subtitle&&view==='covers'&&<small>{subtitle}</small>}
              </span>
              <span className="book-stats"><span>{formatName(work)}</span>
                <span>{work.pages?(work.reading?t('page',{page})+' / '+work.pages:t('pages',{count:work.pages})):
                  (work.position?duration(work.position)+' / ':'')+duration(work.seconds)}</span>
                {view==='list'&&subtitle&&<span className="book-detail">{subtitle}</span>}
              </span>
              {progress>0&&<i className="book-progress"><i style={{width:Math.min(progress,1)*100+'%'}}/></i>}
            </button>
            <button className="score-icon book-star" aria-pressed={!!work.favorite} disabled={busy}
              aria-label={t(work.favorite?'unstar':'star')+' · '+work.title}
              onClick={()=>void operation(async()=>{await scoreLibrary.update(work.id,{favorite:!work.favorite});await refresh()})}>
              <ScoreIcon name="star"/>
            </button>
            <button className="score-icon score-work-more" disabled={busy} aria-label={t('manageScore')+' · '+work.title}
              onClick={()=>setDialog({kind:'actions',work})}>···</button>
          </li>
        })}</ul>}
      </main>
    </div>
    {dialog&&<ScoreDialog title={dialog.kind==='actions'?dialog.work.title:t(dialog.kind==='assign'?'inShelf':dialog.kind)}
      closeLabel={t('close')} onClose={close}>
      {dialog.kind==='actions'?<div className="score-action-menu">
        <button onClick={()=>{
          const work=dialog.work
          if(!shelves.length)return newShelf(work)
          setMembers(shelves.filter(s=>s.ids.includes(work.id)).map(s=>s.name))
          setDialog({kind:'assign',work})
        }}>{t('inShelf')}</button>
        <button onClick={()=>{setName(dialog.work.title);setDialog({kind:'rename',work:dialog.work})}}>{t('rename')}</button>
        <button onClick={()=>{void operation(()=>scoreLibrary.exportOriginal(dialog.work.id));close()}}>{t('export')}</button>
        <button className="score-danger" onClick={()=>setDialog({kind:'remove',work:dialog.work})}>{t('remove')}</button>
        <p className="book-filename">{dialog.work.filename}</p>
        {dialog.work.pages&&<p>{t('pdfInfo')}</p>}
      </div>:<>
        {dialog.kind==='remove'&&<p>{t('removeConfirm',{title:dialog.work.title})} {dialog.work.pages?t('pdfDelete'):''}</p>}
        {dialog.kind==='removeShelf'&&<p>{t('removeShelfHelp',{title:dialog.shelf.name})}</p>}
        {naming&&<input aria-label={t(dialog.kind==='rename'?'rename':'shelfName')} placeholder={t(dialog.kind==='rename'?'rename':'shelfName')}
          autoFocus maxLength={dialog.kind==='rename'?200:48} value={name} onChange={e=>setName(e.target.value)}/>}
        {duplicate&&<p>{t('nameTaken')}</p>}
        {(dialog.kind==='assign'||dialog.kind==='addScores')&&<div className="book-selection">
          {dialog.kind==='assign'?shelves.map(s=><button key={s.name} aria-pressed={members.includes(s.name)} onClick={()=>member(s.name)}>
            {s.name}{members.includes(s.name)&&<ScoreIcon name="check"/>}</button>):
            works.map(w=><button key={w.id} aria-pressed={members.includes(w.id)} onClick={()=>member(w.id)}>
              <span>{w.title}<small>{w.filename}</small></span>{members.includes(w.id)&&<ScoreIcon name="check"/>}</button>)}
          {dialog.kind==='addScores'&&!works.length&&<p>{t('empty')}</p>}
        </div>}
        {problem}
        <div className="score-actions">
          {dialog.kind==='changeShelf'&&<button className="score-danger" onClick={()=>setDialog({kind:'removeShelf',shelf:dialog.shelf})}>{t('removeShelf')}</button>}
          {dialog.kind==='assign'&&<button onClick={()=>newShelf(dialog.work)}>{t('newShelf')}</button>}
          <button onClick={close}>{t('cancel')}</button>
          <button className={removing?'score-danger':'score-primary'} disabled={busy||!!naming&&(!name.trim()||!!duplicate)} onClick={()=>saveDialog(dialog)}>{t(removing?'remove':'save')}</button>
        </div>
      </>}
    </ScoreDialog>}
  </section>
}
