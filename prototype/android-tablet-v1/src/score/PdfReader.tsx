import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as Touch } from 'react'
import { Capacitor } from '@capacitor/core'
import { useTranslation } from 'react-i18next'
import { createPracticeKeepAwakeController } from '../practiceKeepAwake'
import { ScoreIcon, ScoreDialog } from './chrome'
import { scoreLibrary, workTitle, type Work } from './library'
import { bound, facingPaper, fitPaper, focusedPage, restoreReading, rotateReading, spreadAt, type Reading, type Raster, type Stroke } from './paper'
import './paper.css'

type Tool=Stroke['pen']|'eraser'
type Point={x:number;y:number}
type Edit={page:number;before:Stroke[];after:Stroke[]}

function path(d:Stroke) {
  return <polyline points={d.points.join(' ')} fill="none" stroke={d.pen==='marker'?'#ffcf14':'#185391'}
    opacity={d.pen==='marker'?.46:.93} strokeWidth={d.pen==='marker'?180:22} strokeLinejoin="round" strokeLinecap="round"/>
}

// All annotation coordinates are relative to the *uncropped* original, independent
// of viewport, raster resolution and which half of a spread the page occupies.
function Paper({id,page,width,height,crop,detail,tool,strokes,onRead,onEdit,opposite,onImage,initial}:{
  id:string;page:number;width:number;height:number;crop:boolean;detail:boolean;tool:Tool|null
  opposite?:Raster;onImage:(page:number,r:Raster)=>void;initial?:Raster
  strokes?:Stroke[];onRead:(page:number,strokes:Stroke[])=>void;onEdit:(edit:Edit)=>void
}) {
  const {t}=useTranslation('scorePractice')
  const [raster,setRaster]=useState<Raster|undefined>(initial)
  const [failed,setFailed]=useState(false)
  const [retry,reload]=useState(0)
  const [draft,setDraft]=useState<Stroke|null>(null)
  const current=useRef<{pointer:number;stroke:Stroke}|null>(null)
  useEffect(()=>{
    let live=true
    setFailed(false)
    const render=async()=>{
      try{
        const image=await scoreLibrary.page(id,page,detail?'detail':'page')
        if(!live)return
        if(!strokes){
          const result=await scoreLibrary.ink(id,page)
          if(!live)return
          onRead(page,result.strokes??[])
        }
        const preload=new Image()
        preload.src=Capacitor.convertFileSrc(image.path)
        await preload.decode()
        if(live){setRaster(image);onImage(page,image)}
      }catch{if(live)setFailed(true)}
    }
    void render()
    return ()=>{live=false}
  },[id,page,detail,retry])
  if(failed)return <button className="paper-retry" onPointerDown={e=>e.stopPropagation()} onClick={()=>reload(n=>n+1)}>{t('loadPageError')} · {t('retry')}</button>
  if(!raster||!strokes)return <span className="paper-pending">{t('page',{page:page+1})}</span>
  const fit=fitPaper(facingPaper(raster,opposite),crop,width,height)
  function point(event:Touch<SVGSVGElement>){
    const r=event.currentTarget.getBoundingClientRect()
    return [Math.round(bound((event.clientX-r.left)/r.width,0,1)*10000),
      Math.round(bound((event.clientY-r.top)/r.height,0,1)*10000)]
  }
  return <div className="paper-sheet" data-page={page+1} data-cropped={crop&&(fit.imgWidth!=='100%'||fit.imgHeight!=='100%')}
    style={{width:fit.width,height:fit.height}}>
    <div className="paper-original" style={{width:fit.imgWidth,height:fit.imgHeight,top:fit.top,left:fit.left}}>
      <img src={Capacitor.convertFileSrc(raster.path)} alt={t('page',{page:page+1})} draggable={false}/>
      <svg viewBox="0 0 10000 10000" preserveAspectRatio="none" className={tool?'paper-ink active':'paper-ink'}
        onPointerDown={event=>{
          if(!tool)return
          event.stopPropagation()
          if(current.current)return
          const [x,y]=point(event)
          if(tool==='eraser'){
            const after=strokes.filter(s=>!s.points.some((v,i)=>i%2===0&&Math.hypot(v-x,s.points[i+1]-y)<155))
            if(after.length!==strokes.length)onEdit({page,before:strokes,after})
            return
          }
          event.currentTarget.setPointerCapture(event.pointerId)
          const stroke={pen:tool,points:[x,y,x+1,y]}
          current.current={pointer:event.pointerId,stroke}
          setDraft(stroke)
        }}
        onPointerMove={event=>{
          const active=current.current
          if(!active||active.pointer!==event.pointerId)return
          const points=active.stroke.points
          if(points.length>=16000)return
          const [x,y]=point(event)
          if(Math.hypot(x-points[points.length-2],y-points[points.length-1])>7){
            points.push(x,y)
            setDraft({...active.stroke})
          }
        }}
        onPointerUp={event=>{
          const active=current.current
          if(!active||active.pointer!==event.pointerId)return
          current.current=null
          onEdit({page,before:strokes,after:[...strokes,active.stroke]})
          setDraft(null)
        }}
        onPointerCancel={()=>{current.current=null;setDraft(null)}}>
        {strokes.map((stroke,i)=><g key={i}>{path(stroke)}</g>)}
        {draft&&path(draft)}
      </svg>
    </div>
  </div>
}

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
const clampZoom=(v:number)=>bound(v,1,4)

// A soft keyboard or an annotation toolbar can change the available height
// without rotating the tablet. Use the screen axis, not the viewport aspect.
function wideScreen() {
  const type=window.screen.orientation?.type
  return type?type.startsWith('landscape'):window.screen.width>window.screen.height
}

export function PdfReader({work,suspended,onClose}:{work:Work;suspended:boolean;onClose:()=>void}) {
  const {t}=useTranslation('scorePractice')
  const total=work.pages!
  const wide=useRef(wideScreen())
  const [state,setState]=useState(()=>restoreReading(work.reading,total,wide.current))
  const live=useRef(state)
  const [controls,show]=useState(false)
  const [hint,setHint]=useState(!work.reading)
  const [images,setImages]=useState<Record<number,Raster>>({})
  const [pulse,wake]=useState(0)
  const [tool,setTool]=useState<Tool|null>(null)
  const [ink,setInk]=useState<Record<number,Stroke[]>>({})
  const [undo,setUndo]=useState<Edit[]>([])
  const pendingInk=useRef(new Map<number,Stroke[]>())
  const [failed,setFailed]=useState(false)
  const [jump,setJump]=useState('')
  const [dialog,setDialog]=useState(false)
  const [leaveWarning,warn]=useState(false)
  const [size,resize]=useState({w:innerWidth,h:innerHeight})
  const [edge,setEdge]=useState('')
  const viewport=useRef<HTMLDivElement>(null)
  const timer=useRef<number>()
  const closing=useRef(false)
  const points=useRef(new Map<number,Point>())
  const drag=useRef<{origin:Point;last:Point;pinched:boolean;span:number;zoom:number;moved:boolean}|null>(null)
  const scrolling=state.layout==='scroll'
  const pair=spreadAt(state.page,total,state.layout)
  const step=state.layout==='spread'?2:1
  const start=pair[0]
  const slotHeight=scrolling?Math.round(Math.min(size.h*1.32,size.w*Math.SQRT2+8)):size.h
  const visible=scrolling?[start-1,start,start+1,start+2].filter(p=>p>=0&&p<total):pair
  const cellWidth=size.w/pair.length
  const remember=(value:Reading)=>{
    live.current=value;setState(value)
    clearTimeout(timer.current)
    timer.current=window.setTimeout(()=>void persist(),160)
  }
  const update=(next:Partial<Reading>)=>{
    const value={...live.current,...next}
    // An explicit turn, zoom or horizontal pan supersedes a clamped anchor.
    if(value.page!==live.current.page||value.zoom!==live.current.zoom||value.x!==live.current.x||value.layout!==live.current.layout)
      delete value.returnX
    remember(value)
  }
  async function persist(){
    clearTimeout(timer.current)
    try{
      await scoreLibrary.update(work.id,{reading:{...live.current,wide:wide.current}})
      if(!pendingInk.current.size)setFailed(false)
      return true
    }catch{setFailed(true);return false}
  }
  async function writeInk(page:number,strokes:Stroke[]){
    pendingInk.current.set(page,strokes)
    try{
      await scoreLibrary.ink(work.id,page,strokes)
      if(pendingInk.current.get(page)===strokes)pendingInk.current.delete(page)
    }catch{setFailed(true)}
  }
  function changeInk(edit:Edit,reverse=false){
    const strokes=reverse?edit.before:edit.after
    if(!scrolling&&live.current.page!==edit.page)update({page:edit.page})
    setInk(old=>({...old,[edit.page]:strokes}))
    setUndo(old=>reverse?old.slice(0,-1):[...old.slice(-19),edit])
    void writeInk(edit.page,strokes)
  }
  async function saveAll(){
    for(const [page,strokes] of pendingInk.current)await writeInk(page,strokes)
    const saved=await persist()
    if(pendingInk.current.size)setFailed(true)
    return saved&&!pendingInk.current.size
  }
  async function leave(discard=false){
    if(closing.current)return
    closing.current=true
    if(!discard&&!(await saveAll())){
      closing.current=false
      warn(true)
      return
    }
    onClose()
  }
  function back(){
    if(leaveWarning)warn(false)
    else if(dialog)setDialog(false)
    else if(tool)setTool(null)
    else void leave()
  }
  useLayoutEffect(()=>{
    if(suspended)return
    const axis=window.screen.orientation
    const rotate=()=>{
      const next=wideScreen()
      if(next===wide.current||closing.current)return
      wide.current=next
      points.current.clear();drag.current=null
      remember(rotateReading(live.current,total,next))
    }
    axis?.addEventListener('change',rotate)
    window.addEventListener('resize',rotate)
    rotate()
    return ()=>{
      axis?.removeEventListener('change',rotate)
      window.removeEventListener('resize',rotate)
    }
  },[suspended])
  useEffect(()=>{
    const node=viewport.current!
    const observer=new ResizeObserver(()=>{if(node.clientWidth>40&&node.clientHeight>40)resize({w:node.clientWidth,h:node.clientHeight})})
    observer.observe(node)
    const awake=createPracticeKeepAwakeController()
    const focus=()=>{
      void awake.setEnabled(!document.hidden)
      if(document.hidden)void saveAll()
    }
    focus()
    document.addEventListener('visibilitychange',focus)
    return ()=>{
      observer.disconnect();document.removeEventListener('visibilitychange',focus)
      clearTimeout(timer.current);void awake.dispose()
    }
  },[])
  useEffect(()=>{
    const handle=setTimeout(()=>setHint(false),3400)
    return ()=>clearTimeout(handle)
  },[])
  useEffect(()=>{
    if(!controls||dialog||tool||failed)return
    const handle=setTimeout(()=>show(false),5000)
    return ()=>clearTimeout(handle)
  },[controls,pulse,dialog,tool,failed])
  useEffect(()=>{
    if(!edge)return
    const handle=setTimeout(()=>setEdge(''),1100)
    return ()=>clearTimeout(handle)
  },[edge])
  useEffect(()=>{
    // Decode the next spread before a turn. Keep a small window, even for a
    // large collection. The original document never enters JS memory.
    let stopped=false
    function nearby<T>(map:Record<number,T>){
      const next={...map}
      for(const key of Object.keys(next).map(Number)){
        if(Math.abs(key-start)>4&&!pendingInk.current.has(key))delete next[key]
      }
      return next
    }
    setImages(nearby);setInk(nearby)
    if(scrolling)return
    const handle=setTimeout(async()=>{
      for(let page=start+step;page<Math.min(total,start+2*step);page++){
        if(stopped)return
        try {
          const image=await scoreLibrary.page(work.id,page,'page')
          if(stopped)return
          const preload=new Image()
          preload.src=Capacitor.convertFileSrc(image.path)
          await preload.decode()
          const result=await scoreLibrary.ink(work.id,page)
          if(stopped)return
          setImages(old=>({...old,[page]:image}))
          setInk(old=>old[page]?old:{...old,[page]:result.strokes??[]})
        }catch{/* Reading the page itself reports errors and offers retry. */}
      }
    },350)
    return ()=>{stopped=true;clearTimeout(handle)}
  },[start,step,scrolling,work.id,total])
  useLayoutEffect(()=>{
    const node=viewport.current!
    const {x,y,page,zoom}=state
    node.scrollLeft=(node.scrollWidth-node.clientWidth)*x
    node.scrollTop=scrolling?(page+y)*slotHeight*zoom:(node.scrollHeight-node.clientHeight)*y
  },[state,size])
  function locate(page:number,extra:Partial<Reading>={}){
    setHint(false)
    update({page:bound(page,0,total-1),x:.5,y:0,...extra})
    wake(n=>n+1)
  }
  function turn(by:number){
    const target=start+step*by
    if(target<0||target>=total){
      setEdge(t(target<0?'firstPage':'lastPage'))
      return
    }
    locate(target)
  }
  function pan(left:number,top:number,zoom=live.current.zoom){
    const maxX=size.w*(zoom-1)
    const x=maxX?bound(left/maxX,0,1):.5
    if(scrolling){
      const offset=bound(top,0,total*slotHeight*zoom-size.h)/(slotHeight*zoom)
      update({page:Math.floor(offset),x,y:offset%1,zoom})
    } else update({page:focusedPage(live.current,total,x,zoom),x,y:zoom>1?bound(top/(size.h*(zoom-1)),0,1):0,zoom})
  }
  function zoomTo(next:number,cx=size.w/2,cy=size.h/2) {
    const z=clampZoom(next)
    const node=viewport.current!
    const ratio=z/live.current.zoom
    pan((node.scrollLeft+cx)*ratio-cx,(node.scrollTop+cy)*ratio-cy,z)
    wake(n=>n+1)
  }
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(dialog||leaveWarning)return
      if(['ArrowRight','PageDown','ArrowLeft','PageUp'].includes(e.key)){
        e.preventDefault();turn(e.key==='ArrowRight'||e.key==='PageDown'?1:-1)
      }
      if(e.key==='Escape')back()
    }
    window.addEventListener('score-request-back',back)
    window.addEventListener('keydown',key)
    return ()=>{window.removeEventListener('score-request-back',back);window.removeEventListener('keydown',key)}
  })
  const press=(event:Touch<HTMLDivElement>)=>{
    setHint(false)
    if(tool)return
    const point={x:event.clientX,y:event.clientY}
    points.current.set(event.pointerId,point)
    event.currentTarget.setPointerCapture(event.pointerId)
    const list=[...points.current.values()]
    drag.current={origin:point,last:point,pinched:list.length>1,span:list.length>1?distance(list[0],list[1]):0,zoom:state.zoom,moved:false}
  }
  const move=(event:Touch<HTMLDivElement>)=>{
    const gesture=drag.current, node=event.currentTarget
    if(!gesture||!points.current.has(event.pointerId))return
    const point={x:event.clientX,y:event.clientY}
    points.current.set(event.pointerId,point)
    const list=[...points.current.values()]
    if(gesture.pinched&&list.length===2&&gesture.span>1){
      const r=node.getBoundingClientRect()
      zoomTo(gesture.zoom*distance(list[0],list[1])/gesture.span,(list[0].x+list[1].x)/2-r.left,(list[0].y+list[1].y)/2-r.top)
    } else if(!gesture.pinched&&(scrolling||live.current.zoom>1)){
      pan(node.scrollLeft+gesture.last.x-point.x,node.scrollTop+gesture.last.y-point.y)
    }
    gesture.moved ||=distance(gesture.origin,point)>9
    gesture.last=point
  }
  const release=(event:Touch<HTMLDivElement>)=>{
    points.current.delete(event.pointerId)
    const g=drag.current
    if(points.current.size||!g)return
    drag.current=null
    if(g.pinched||event.type==='pointercancel')return
    const dx=event.clientX-g.origin.x,dy=event.clientY-g.origin.y
    if(!scrolling&&state.zoom===1&&Math.abs(dx)>44&&Math.abs(dx)>Math.abs(dy)*1.3){
      turn(dx<0?1:-1);return
    }
    if(g.moved||Math.abs(dx)+Math.abs(dy)>12)return
    const fraction=(event.clientX-event.currentTarget.getBoundingClientRect().left)/size.w
    if(!scrolling&&state.zoom===1&&(fraction<.3||fraction>.7))turn(fraction<.3?-1:1)
    else {
      if(!controls&&pair.length===2){
        const at=(event.currentTarget.scrollLeft+fraction*size.w)/(size.w*live.current.zoom)
        if(Math.abs(at-.5)>.05)update({page:at<.5?start:start+1})
      }
      show(!controls)
    }
  }
  const pageText=(pair.length===2?(start+1)+'–'+(start+2):start+1)+' / '+total
  const marked=state.marks.includes(state.page)
  const target=Number(jump)
  const valid=Number.isInteger(target)&&target>=1&&target<=total
  return <section className="score-page paper-reader" data-editing={!!tool} data-layout={state.layout} data-zoom={state.zoom.toFixed(2)} data-location={state.page+1}
    onPointerDown={()=>wake(n=>n+1)}>
    <div className="paper-viewport" ref={viewport} onPointerDown={press} onPointerMove={move} onPointerUp={release} onPointerCancel={release}
      onWheel={e=>{if(!tool)pan(e.currentTarget.scrollLeft+e.deltaX,e.currentTarget.scrollTop+e.deltaY)}}>
      <div className="paper-desk" style={{width:size.w*state.zoom,height:slotHeight*state.zoom*(scrolling?total:1)}}>
        {visible.map(page=>{
          const side=pair.length===2?(page===start?'left':'right'):'center'
          return <div key={page} className={'paper-slot is-'+side}
            style={{width:cellWidth*state.zoom,height:slotHeight*state.zoom,top:scrolling?page*slotHeight*state.zoom:0,left:side==='right'?cellWidth*state.zoom:0}}>
            <Paper id={work.id} page={page} width={(cellWidth-10)*state.zoom} height={(slotHeight-16)*state.zoom}
              crop={state.crop} detail={state.zoom>1.32} tool={tool} strokes={ink[page]}
              initial={images[page]} opposite={pair.length===2?images[page===start?page+1:page-1]:undefined}
              onImage={(p,image)=>setImages(old=>({...old,[p]:image}))}
              onRead={(p,strokes)=>setInk(old=>({...old,[p]:strokes}))} onEdit={changeInk}/>
          </div>
        })}
      </div>
    </div>
    {controls&&<>
      <div className="paper-bar paper-upper">
        <button aria-label={t('library')} onClick={()=>void leave()}><ScoreIcon name="back"/></button>
        <h1>{workTitle(work)}</h1>
        {tool?<>
          {(['pencil','marker','eraser'] as const).map(pen=><button key={pen} aria-pressed={tool===pen} onClick={()=>setTool(pen)}>{t(pen)}</button>)}
          <button disabled={!undo.length} onClick={()=>{
            const edit=undo[undo.length-1]
            if(!visible.includes(edit.page))locate(edit.page)
            changeInk(edit,true)
          }}>{t('undo')}</button>
          <button className="paper-done" onClick={()=>setTool(null)}>{t('done')}</button>
        </>:<>
          <div className="paper-choices">
            {(['spread','single','scroll'] as const).map(value=><button aria-label={t(value)} key={value} aria-pressed={state.layout===value}
              onClick={()=>locate(state.page,{layout:value,zoom:1})}><ScoreIcon name={value}/><span>{t(value)}</span></button>)}
          </div>
          <button aria-label={t('crop')} aria-pressed={state.crop} onClick={()=>{update({crop:!state.crop});setEdge(t(state.crop?'original':'crop'))}}>
            <ScoreIcon name="crop"/><span>{t('crop')}</span>
          </button>
          <button aria-label={t('annotate')} onClick={()=>setTool('pencil')}><ScoreIcon name="edit"/><span>{t('annotate')}</span></button>
          <button className="paper-mark" aria-label={t(marked?'removeMark':'bookmark')} aria-pressed={marked}
            onClick={()=>update({marks:marked?state.marks.filter(p=>p!==state.page):[...state.marks,state.page].sort((a,b)=>a-b)})}><ScoreIcon name="bookmark"/></button>
        </>}
      </div>
      {!tool&&<div className="paper-bar paper-lower">
        <button disabled={start===0} onClick={()=>turn(-1)} aria-label={t('prevPage')}><ScoreIcon name="back"/></button>
        <button className="paper-number" aria-label={t('goPage')} onClick={()=>{setJump('');setDialog(true)}}>{pageText}<ScoreIcon name="down"/></button>
        <button disabled={start+step>=total} onClick={()=>turn(1)} aria-label={t('nextPage')}><ScoreIcon name="next"/></button>
        <i/>
        <button disabled={state.zoom===1} aria-label={t('zoomOut')} onClick={()=>zoomTo(state.zoom-.25)}><ScoreIcon name="minus"/></button>
        <button className="paper-percent" aria-label={t('fullPage')} onClick={()=>zoomTo(1)}>{Math.round(state.zoom*100)}%</button>
        <button disabled={state.zoom===4} aria-label={t('zoomIn')} onClick={()=>zoomTo(state.zoom+.25)}><ScoreIcon name="plus"/></button>
      </div>}
    </>}
    {failed?<button className="paper-toast" role="alert" onClick={()=>void saveAll()}>{t('saveFailed')} {t('retry')}</button>:
      edge?<span className="paper-toast" role="status">{edge}</span>:
      hint&&!controls&&!tool&&!scrolling&&state.zoom===1?<span className="paper-hint">{t('readerHint')}</span>:null}
    {leaveWarning&&<ScoreDialog title={t('saveFailed')} closeLabel={t('close')} onClose={()=>warn(false)}>
      <div className="score-actions">
        <button className="score-danger" onClick={()=>void leave(true)}>{t('discardEdits')}</button>
        <button className="score-primary" onClick={()=>{warn(false);void leave()}}>{t('retry')}</button>
      </div>
    </ScoreDialog>}
    {dialog&&<ScoreDialog title={t('goPage')} closeLabel={t('close')} onClose={()=>setDialog(false)}>
      <form className="score-actions" onSubmit={e=>{e.preventDefault();if(valid){locate(target-1);setDialog(false)}}}>
        <input type="number" inputMode="numeric" min={1} max={total} value={jump} placeholder={'1 – '+total}
          aria-label={t('goPage')} onChange={e=>setJump(e.target.value)}/>
        <button type="submit" className="score-primary" disabled={!valid}>{t('jump')}</button>
      </form>
      {!!state.marks.length&&<><h3>{t('bookmarks')}</h3><div className="score-actions">
        {state.marks.map(page=><button key={page} onClick={()=>{locate(page);setDialog(false)}}>{t('page',{page:page+1})}</button>)}
      </div></>}
    </ScoreDialog>}
  </section>
}
