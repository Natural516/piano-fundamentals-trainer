import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildClock, floorIndex, type Score } from './model'
import { NoteWindow, type Attack } from './transport'

export type Mark = 'correct' | 'missed' | 'current'
export interface VisualFeedback {
  current: ReadonlySet<number>
  marks: ReadonlyMap<number, Mark>
  keys: ReadonlySet<number>
  wrong: number | null
}
export const emptyFeedback: VisualFeedback = { current:new Set(),marks:new Map(),keys:new Set(),wrong:null }
const colors = {left:'#83b4ed',right:'#70caba',unassigned:'#b4c1bd',current:'#f4c37a',correct:'#96efbf',missed:'#f89b9e'}
const blackKey = (pitch:number) => [1,3,6,8,10].includes(pitch%12)

export function keyGeometry(low:number,high:number,width:number) {
  const whites = Array.from({length:high-low+1},(_,i)=>i+low).filter(p=>!blackKey(p)).length
  const unit = width/Math.max(1,whites)
  let offset = 0
  return Array.from({length:high-low+1},(_,i)=>{
    const pitch = i+low
    const black = blackKey(pitch)
    const w = black ? .58*unit : unit
    const x = black ? Math.max(0,Math.min(width-w,offset-w/2)) : offset
    if (!black) offset+=unit
    return {pitch,black,x,w}
  })
}

export function Waterfall({ notes, read, speed, isWait, hand }: {
  notes: readonly Attack[]
  read: () => { position:number; feedback:VisualFeedback }
  speed:number; isWait:boolean
  hand:(note:Attack)=>'left'|'right'|'unassigned'
}) {
  const {t}=useTranslation('scorePractice')
  const canvas=useRef<HTMLCanvasElement>(null)
  const index=useMemo(()=>new NoteWindow(notes,false),[notes])
  const range=useMemo(()=>{
    let first=108,last=21
    for (const note of notes) if (note.pitch>=21&&note.pitch<=108) {first=Math.min(first,note.pitch);last=Math.max(last,note.pitch)}
    if (last<first) return [21,108]
    while (last-first<23&&(first>21||last<108)) {first=Math.max(21,first-1);last=Math.min(108,last+1)}
    return [Math.max(21,Math.floor(first/12)*12),Math.min(108,Math.floor(last/12)*12+11)]
  },[notes])
  const props=useRef({read,speed,isWait,hand})
  props.current={read,speed,isWait,hand}
  useEffect(()=>{
    const node=canvas.current
    const ctx=node?.getContext('2d',{alpha:false})
    if (!node || !ctx) return
    let frame=0,w=0,h=0,dpr=1
    let geometry: ReturnType<typeof keyGeometry> = []
    let background:CanvasGradient
    let whiteKey:CanvasGradient
    let blackKeyFill:CanvasGradient
    let pianoHeight=0
    const [low,high]=range
    const resize=new ResizeObserver(entries=>{
      const {width,height}=entries[0].contentRect
      dpr=Math.min(devicePixelRatio,2)
      w=width;h=height
      node.width=Math.ceil(w*dpr);node.height=Math.ceil(h*dpr)
      pianoHeight=Math.max(32,Math.min(120,h*.21,w*.14))
      const line=h-pianoHeight
      ctx.setTransform(dpr,0,0,dpr,0,0)
      background=ctx.createLinearGradient(0,0,0,line)
      background.addColorStop(0,'#0e181e');background.addColorStop(1,'#1d3035')
      whiteKey=ctx.createLinearGradient(0,line,0,h)
      whiteKey.addColorStop(0,'#d7dedc');whiteKey.addColorStop(.14,'#f3f2ea');whiteKey.addColorStop(1,'#e3e5dd')
      blackKeyFill=ctx.createLinearGradient(0,line,0,line+pianoHeight*.61)
      blackKeyFill.addColorStop(0,'#38464d');blackKeyFill.addColorStop(1,'#1a2329')
      geometry=keyGeometry(low,high,w)
    })
    resize.observe(node)
    const draw=()=>{
      frame=requestAnimationFrame(draw)
      if (!w || !h) return
      const {read,speed,isWait,hand}=props.current
      const {position,feedback}=read()
      const line=h-pianoHeight
      const keyboardStart=String(Math.round(line*100)/100)
      if (node.dataset.keyboardStart!==keyboardStart) node.dataset.keyboardStart=keyboardStart
      const previewSeconds=Math.max(2.1,Math.min(4.4,line/125))
      const ahead=previewSeconds*(isWait?1:speed)
      const perSecond=line/ahead
      const keys = geometry
      ctx.setTransform(dpr,0,0,dpr,0,0)
      ctx.fillStyle=background;ctx.fillRect(0,0,w,h)
      for (const key of keys) if (!key.black) {
        ctx.fillStyle=key.pitch%12===0?'#3e555b':'#25363c'
        ctx.fillRect(key.x,0,1,line)
      }
      const sounding=new Map<number,string>()
      for (const note of index.between(position-.30,position+ahead)) {
        const key=keys[note.pitch-low]
        if (!key) continue
        const mark=feedback.current.has(note.id)?'current':feedback.marks.get(note.id)
        const color=mark?colors[mark]:colors[hand(note)]
        const bottom=Math.min(line, line-(note.onset-position)*perSecond)
        const top=Math.max(0,line-(note.release-position)*perSecond)
        if (top<bottom) {
          const inset=Math.min(1.5,key.w/5)
          ctx.fillStyle=color
          const width=Math.max(1,key.w-2*inset),height=Math.max(2,bottom-top)
          ctx.beginPath()
          ctx.roundRect(key.x+inset,top,width,height,Math.min(3,width/2,height/2))
          ctx.fill()
          if (width>4&&height>5) {ctx.fillStyle='rgba(255,255,255,.21)';ctx.fillRect(key.x+inset+1,top+2,1,height-4)}
          if (mark) {
            ctx.strokeStyle='#0b111a';ctx.lineWidth=Math.min(2,key.w/4)
            ctx.beginPath()
            ctx.moveTo(key.x+inset,top+4);ctx.lineTo(key.x+key.w-inset,top+4)
            if (mark==='missed') {ctx.moveTo(key.x+inset,top);ctx.lineTo(key.x+key.w-inset,top+9)}
            ctx.stroke()
          }
        }
        if (note.onset<=position+1e-5 && (position<note.release || mark==='current')) sounding.set(note.pitch,color)
      }
      ctx.fillStyle='#96c5b4';ctx.fillRect(0,line-2,w,2)
      for (const key of [...keys.filter(k=>!k.black),...keys.filter(k=>k.black)]) {
        const height=key.black?pianoHeight*.61:pianoHeight
        ctx.fillStyle=feedback.wrong===key.pitch?colors.missed:feedback.keys.has(key.pitch)?colors.correct:
          sounding.get(key.pitch)??(key.black?blackKeyFill:whiteKey)
        ctx.fillRect(key.x,line,key.w-.6,height)
        ctx.strokeStyle='#4b5150';ctx.strokeRect(key.x,line,key.w-.6,height)
        if (!key.black && key.pitch%12===0 && key.w>=12) {
          ctx.fillStyle='#343949';ctx.font='10px system-ui';ctx.textAlign='center'
          ctx.fillText('C'+(key.pitch/12-1),key.x+key.w/2,h-7,key.w)
        }
      }
    }
    draw()
    return ()=>{cancelAnimationFrame(frame);resize.disconnect()}
  },[index,range])
  return <canvas className="score-waterfall" ref={canvas} aria-label={t('waterfall')} />
}

type Renderer = import('opensheetmusicdisplay').OpenSheetMusicDisplay
type GraphicNote = import('opensheetmusicdisplay').VexFlowGraphicalNote
interface ScorePoint { x:number; y:number; offset:number; measure:number; pitch?:number; staff?:number }
interface MeasureLayout { points: ScorePoint[]; top:number; bottom:number }
const pitchOffsets:Record<string,number>={C:0,D:2,E:4,F:5,G:7,A:9,B:11}

function staffNumbers(xml:string) {
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  return Array.from(doc.documentElement.children).filter(p=>p.localName==='part').flatMap((part,partIndex)=>{
    const count=Math.max(1,...Array.from(part.getElementsByTagName('staves')).map(n=>Number(n.textContent)||1),
      ...Array.from(part.getElementsByTagName('staff')).map(n=>Number(n.textContent)||1))
    return Array.from({length:Math.min(count,2)},(_,i)=>({part:partIndex,staff:i+1}))
  })
}

export function StaffScore({ xml, score, position, navigation, notes, feedback, seek }: {
  xml:string; score:Score; position:number; navigation:number; notes:readonly Attack[]; feedback:VisualFeedback; seek:(seconds:number)=>void
}) {
  const {t}=useTranslation('scorePractice')
  const scroller=useRef<HTMLDivElement>(null)
  const notation=useRef<HTMLDivElement>(null)
  const renderer=useRef<Renderer|null>(null)
  const [failure,setFailure]=useState(false)
  const [ready,setReady]=useState(false)
  const [layouts,setLayouts]=useState<Array<MeasureLayout|undefined>>([])
  const elementIndex=useRef(new Map<string,HTMLElement>())
  const previous=useRef<HTMLElement[]>([])
  const metrics=useMemo(()=>buildClock(score),[score])
  const staff=useMemo(()=>staffNumbers(xml),[xml])
  const pianoStaffIndices=useMemo(()=>{
    const first=staff.findIndex((candidate,index)=>candidate.staff===1&&staff[index+1]?.part===candidate.part)
    if(first>=0)return [first,first+1]
    const piano=staff.flatMap(({part},index)=>/piano|[钢鋼]琴/i.test(score.tracks[part]??'')?[index]:[])
    return piano.length===2&&piano[1]===piano[0]+1?piano:[piano[0]??0]
  },[staff,score.tracks])
  const noteWindow=useMemo(()=>new NoteWindow(notes,false),[notes])
  const performed=score.measures[Math.max(0,floorIndex(score.measures,m=>m.start,metrics.positionAt(position)))]
  const measureIndex=performed?.written??0
  const offset=metrics.positionAt(position)-(performed?.start??0)
  const offsetKey=(n:number)=>Math.round(n*10_000)
  useEffect(()=>{
    const mount=notation.current
    if (!mount) return
    let cancelled=false
    setFailure(false);setReady(false);setLayouts([])
    void import('opensheetmusicdisplay').then(async ({OpenSheetMusicDisplay})=>{
      if (cancelled) return
      const instance=new OpenSheetMusicDisplay(mount,{autoResize:false,backend:'svg',drawTitle:false,
        drawComposer:false,drawFromMeasureNumber:1,drawPartNames:false,disableCursor:true})
      await instance.load(new DOMParser().parseFromString(xml,'application/xml'))
      if (cancelled) {instance.clear();return}
      renderer.current=instance
      setReady(true)
    }).catch(()=>{if (!cancelled) setFailure(true)})
    return ()=>{cancelled=true;renderer.current?.clear();renderer.current=null;elementIndex.current.clear();mount.replaceChildren()}
  },[xml])

  useEffect(()=>{
    const instance=renderer.current,mount=notation.current
    if (!ready || !instance || !mount) return
    let lastWidth=0
    let timer:ReturnType<typeof setTimeout>
    const render=()=>{
      if (mount.clientWidth<=0) return
      try {
        const zoom=Math.max(.72,Math.min(1.05,lastWidth/1160))
        instance.Zoom=zoom
        instance.render()
        const found=new Map<string,HTMLElement>()
        const ratio=10*zoom
        const rows=instance.GraphicSheet.MeasureList.map((measures,index)=>{
          const points:ScorePoint[]=[]
          const anchors=new Map<number,{point:ScorePoint;pitched:boolean}>()
          const lines=pianoStaffIndices.flatMap(staffIndex=>{
            const measure=measures[staffIndex]
            return measure&&!measure.IsExtraGraphicalMeasure?[measure.ParentStaffLine]:[]
          })
          if(!lines.length)return undefined
          const top=Math.min(...lines.map(line=>line.PositionAndShape.AbsolutePosition.y))*ratio
          const bottom=Math.max(...lines.map(line=>line.PositionAndShape.AbsolutePosition.y+line.StaffHeight))*ratio
          measures.forEach((measure,staffIndex)=>{
            if (!measure||measure.IsExtraGraphicalMeasure) return
            const identity=staff[staffIndex]
            for (const entry of measure.staffEntries) {
              const time=entry.relInMeasureTimestamp.RealValue*4
              const {x,y}=entry.PositionAndShape.AbsolutePosition
              if (pianoStaffIndices.includes(staffIndex)) {
                const key=offsetKey(time), prior=anchors.get(key)
                const pitched=entry.graphicalVoiceEntries.some(voice=>voice.notes.some(note=>note.sourceNote?.Pitch&&!note.sourceNote.isRest()))
                if (!prior||pitched&&!prior.pitched)
                  anchors.set(key,{point:{x:x*ratio,y:top,offset:time,measure:index},pitched})
              }
              for (const voice of entry.graphicalVoiceEntries) for (const graphic of voice.notes) {
                const note=graphic as GraphicNote
                const printed=note.sourceNote?.Pitch
                if (!identity || !printed || note.sourceNote.isRest()) continue
                const pitch=printed.getHalfTone()+12
                const point=note.PositionAndShape.AbsolutePosition
                points.push({x:point.x*ratio,y:point.y*ratio,offset:time,measure:index,pitch,staff:staffIndex})
                const heads=note.getNoteheadSVGs?.()
                const head=heads?.[note.vfnoteIndex]??heads?.[0]
                if (head) found.set([index,identity.part,identity.staff,offsetKey(time),pitch].join(':'),head)
              }
            }
            if (staffIndex===pianoStaffIndices.at(-1)&&!anchors.size) {
              const {x,y}=measure.PositionAndShape.AbsolutePosition
              anchors.set(0,{point:{x:x*ratio,y:y*ratio,offset:0,measure:index},pitched:false})
            }
          })
          return {top,bottom,points:[...Array.from(anchors.values(),anchor=>anchor.point),...points].sort((a,b)=>a.offset-b.offset)}
        })
        elementIndex.current=found
        previous.current=[]
        setLayouts(rows)
      } catch {setFailure(true)}
    }
    const resize=new ResizeObserver(entries=>{
      const width=Math.round(entries[0].contentRect.width)
      if (width===lastWidth) return
      lastWidth=width
      clearTimeout(timer)
      if(width>0) timer=setTimeout(render,90)
    })
    resize.observe(mount)
    return ()=>{clearTimeout(timer);resize.disconnect()}
  },[ready,staff,pianoStaffIndices])
  const layout=layouts[measureIndex]
  const points=layout?.points.filter(i=>i.pitch===undefined)??[]
  const index=Math.max(0,floorIndex(points,p=>p.offset,offset))
  const point=points[index], next=points[index+1]
  const progress=point&&next?Math.max(0,Math.min(1,(offset-point.offset)/(next.offset-point.offset))):0
  const cursorX=point&&next?point.x+(next.x-point.x)*progress:point?.x
  const lastNavigation=useRef<number>()
  useLayoutEffect(()=>{
    const host=scroller.current
    if (!layout || !host) return
    const jumped=lastNavigation.current!==navigation
    lastNavigation.current=navigation
    const top=Math.max(0,layout.top-host.clientHeight*.18)
    const relative=layout.top-host.scrollTop
    if (jumped || relative<16 || layout.bottom-host.scrollTop>host.clientHeight-24)
      host.scrollTo({top,behavior:jumped?'instant':'smooth'})
  },[layout?.top,layout?.bottom,navigation])
  useEffect(()=>{
    previous.current.forEach(el=>{delete el.dataset.scoreMark})
    const marked:HTMLElement[]=[]
    for (const event of noteWindow.between(position-1,position+0.1)) {
      const kind=feedback.current.has(event.id)?'current':feedback.marks.get(event.id)??(event.onset<=position&&event.release>position?'current':null)
      if (!kind) continue
      for (const written of [event.written,...(event.tied??[])]) {
        if (!written || written.measure!==measureIndex) continue
        const pitch=(written.octave+1)*12+pitchOffsets[written.step]+written.alter
        const element=elementIndex.current.get([written.measure,written.part,written.staff,offsetKey(written.offset),pitch].join(':'))
        if (element) {element.dataset.scoreMark=kind;marked.push(element)}
      }
    }
    previous.current=marked
  },[feedback,layouts,measureIndex,noteWindow,position])
  function select(event:React.MouseEvent<HTMLDivElement>) {
    const box=notation.current?.getBoundingClientRect()
    if (!box) return
    const x=event.clientX-box.left,y=event.clientY-box.top
    let best:ScorePoint|undefined,distance=Infinity
    for (const row of layouts) for (const point of row?.points??[]) {
      const candidate=(point.x-x)**2+3*(point.y-y)**2
      if (candidate<distance) {best=point;distance=candidate}
    }
    if (!best) return
    const written=best.measure
    const occurrences=score.measures.filter(m=>m.written===written)
    const chosen=occurrences.find(m=>m.index>=performed.index)??occurrences[0]
    if (chosen) seek(metrics.secondsAt(Math.min(chosen.end,chosen.start+best.offset)))
  }
  return <div className="score-sheet-scroll" ref={scroller}>
    {failure?<p role="alert">{t('sheetError')}</p>:!ready?<p role="status">{t('engraving')}</p>:null}
    <div className="score-sheet-body" ref={notation} onClick={select} aria-label={t('sheet')} />
    {point&&layout&&!failure?<div aria-hidden="true" className="score-sheet-cursor" data-written-measure={measureIndex}
      style={{left:cursorX,top:layout.top,height:Math.max(2,layout.bottom-layout.top)}}/>:null}
  </div>
}
