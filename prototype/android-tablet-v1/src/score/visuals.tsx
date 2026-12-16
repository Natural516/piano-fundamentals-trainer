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
const colors = {left:'#91aaff',right:'#60d9c3',unassigned:'#adcede',current:'#ffcf81',correct:'#92efac',missed:'#ff8e92'}
const blackKey = (pitch:number) => [1,3,6,8,10].includes(pitch%12)
const lowestKey=21 // A0
const highestKey=108 // C8

// Stable physical landmarks across scores, hands and every practice mode.
// Black keys straddle the join between two of the 52 white keys.
function keyGeometry(width:number) {
  const unit = width/52
  let whiteIndex = 0
  return Array.from({length:highestKey-lowestKey+1},(_,i)=>{
    const pitch = i+lowestKey
    const black = blackKey(pitch)
    const w = black ? .58*unit : unit
    const x = whiteIndex*unit-(black?w/2:0)
    if (!black) whiteIndex++
    return {pitch,black,x,w}
  })
}

export function Waterfall({ score, notes, read, speed, isWait, hand }: {
  score: Score
  notes: readonly Attack[]
  read: () => { position:number; feedback:VisualFeedback }
  speed:number; isWait:boolean
  hand:(note:Attack)=>'left'|'right'|'unassigned'
}) {
  const {t}=useTranslation('scorePractice')
  const canvas=useRef<HTMLCanvasElement>(null)
  const index=useMemo(()=>new NoteWindow(notes,false),[notes])
  const bars=useMemo(()=>{
    const clock=buildClock(score)
    return score.measures.map(bar=>({start:clock.secondsAt(bar.start),label:bar.label}))
  },[score])
  const props=useRef({read,speed,isWait,hand})
  props.current={read,speed,isWait,hand}
  useEffect(()=>{
    const node=canvas.current
    const ctx=node?.getContext('2d',{alpha:false})
    if (!node || !ctx) return
    let frame=0,w=0,h=0,dpr=1
    let geometry: ReturnType<typeof keyGeometry> = [], keyOrder:typeof geometry=[]
    let background:CanvasGradient
    let whiteKey:CanvasGradient
    let blackKeyFill:CanvasGradient
    let horizon:CanvasGradient
    let falloff:CanvasGradient
    let pianoHeight=0
    const resize=new ResizeObserver(entries=>{
      const {width,height}=entries[0].contentRect
      dpr=Math.min(devicePixelRatio,2)
      w=width;h=height
      node.width=Math.ceil(w*dpr);node.height=Math.ceil(h*dpr)
      pianoHeight=Math.max(32,Math.min(148,h*.205,w/52*5.6))
      const line=h-pianoHeight
      ctx.setTransform(dpr,0,0,dpr,0,0)
      background=ctx.createLinearGradient(0,0,0,line)
      background.addColorStop(0,'#0b121d');background.addColorStop(.68,'#111d2b');background.addColorStop(1,'#192c39')
      horizon=ctx.createLinearGradient(0,line-40,0,line)
      horizon.addColorStop(0,'#89e5db00');horizon.addColorStop(1,'#89e5db12')
      falloff=ctx.createLinearGradient(0,0,0,Math.min(75,line*.17))
      falloff.addColorStop(0,'#0b121dac');falloff.addColorStop(1,'#0b121d00')
      whiteKey=ctx.createLinearGradient(0,line,0,h)
      whiteKey.addColorStop(0,'#bbc6ce');whiteKey.addColorStop(.1,'#ebeff0');whiteKey.addColorStop(.84,'#fffdf7')
      whiteKey.addColorStop(.955,'#f5f5f2');whiteKey.addColorStop(.97,'#bdc7cc');whiteKey.addColorStop(1,'#9fabb4')
      blackKeyFill=ctx.createLinearGradient(0,line,0,line+pianoHeight*.62)
      blackKeyFill.addColorStop(0,'#10141b');blackKeyFill.addColorStop(.84,'#202630')
      blackKeyFill.addColorStop(.89,'#414853');blackKeyFill.addColorStop(.96,'#101621')
      geometry=keyGeometry(w)
      keyOrder=[...geometry.filter(k=>!k.black),...geometry.filter(k=>k.black)]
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
      ctx.setTransform(dpr,0,0,dpr,0,0)
      ctx.fillStyle=background;ctx.fillRect(0,0,w,h)
      for (const key of geometry) if (!key.black) {
        ctx.fillStyle=key.pitch%12===0?'#a1c7e421':'#a1c7e409'
        ctx.fillRect(key.x,0,1,line)
      }
      // Use performed measure starts so repeats and changes of tempo stay aligned.
      const last=floorIndex(bars,bar=>bar.start,position+ahead)
      let lastY=-Infinity
      for(let i=last;i>=0 && bars[i].start>position;i--){
        const y=line-(bars[i].start-position)*perSecond
        if (y-lastY<30 || line-y<12) continue
        lastY=y
        ctx.fillStyle='#afc4ed25';ctx.fillRect(0,y,w,1)
        ctx.font='12px system-ui';ctx.textAlign='left';ctx.fillStyle='#96aeca'
        ctx.fillText(bars[i].label,9,y-6,35)
      }
      ctx.fillStyle=horizon;ctx.fillRect(0,line-40,w,40)
      const sounding=new Map<number,string>()
      for (const note of index.between(position-.30,position+ahead)) {
        const key=geometry[note.pitch-lowestKey]
        if (!key) continue
        const mark=feedback.current.has(note.id)?'current':feedback.marks.get(note.id)
        const color=mark?colors[mark]:colors[hand(note)]
        const bottom=Math.min(line, line-(note.onset-position)*perSecond)
        const top=Math.max(0,line-(note.release-position)*perSecond)
        if (top<bottom) {
          const inset=Math.min(4,key.w*.11)
          const width=Math.max(1,key.w-2*inset),height=Math.max(2,bottom-top-1.5)
          const x=key.x+inset
          const radius=Math.min(6,width*.28,height/2)
          ctx.beginPath()
          ctx.roundRect(x,top,width,height,radius)
          ctx.fillStyle=color
          ctx.fill()
          if(width>5&&height>5){
            ctx.lineWidth=1
            ctx.strokeStyle=mark==='current'?'#fff6ce':'#ffffff44'
            ctx.stroke()
            ctx.fillStyle='#ffffff50'
            ctx.fillRect(x+radius,top+1,width-2*radius,1)
            ctx.fillStyle='#15213e28'
            ctx.fillRect(x+radius,bottom-4,width-2*radius,1.5)
          }
          if (mark==='missed'){
            ctx.strokeStyle='#671421';ctx.lineWidth=2
            ctx.beginPath();ctx.moveTo(x+1,top);ctx.lineTo(x+width-1,top+Math.min(height,10));ctx.stroke()
          }
        }
        if (note.onset<=position+1e-5 && (position<note.release || mark==='current')) sounding.set(note.pitch,color)
      }
      ctx.fillStyle=falloff;ctx.fillRect(0,0,w,line)
      ctx.fillStyle='#91c6c9';ctx.fillRect(0,line-1.5,w,1.5)
      ctx.fillStyle='#2c3542';ctx.fillRect(0,line,w,pianoHeight)
      // Draw all ivory keys before the raised black keys. The glow stops at the strike line.
      for (const key of keyOrder) {
        const height=key.black?pianoHeight*.62:pianoHeight
        const color=feedback.wrong===key.pitch?colors.missed:feedback.keys.has(key.pitch)?colors.correct:sounding.get(key.pitch)
        const x=key.x+.55,width=key.w-1.1
        const r=Math.min(key.black?2.6:3.5,width/3)
        if(key.black){
          ctx.fillStyle='#0a131e42'
          ctx.beginPath();ctx.roundRect(x-1,line,width+2,height+2,[0,0,r,r]);ctx.fill()
        }
        ctx.fillStyle=color??(key.black?blackKeyFill:whiteKey)
        ctx.beginPath();ctx.roundRect(x,line,width,height,[0,0,r,r]);ctx.fill()
        if(color){
          const mid=key.x+key.w/2
          const glow=ctx.createRadialGradient(mid,line,0,mid,line,Math.min(55,key.w*1.7))
          glow.addColorStop(0,color+'aa');glow.addColorStop(1,color+'00')
          ctx.fillStyle=glow;ctx.fillRect(mid-55,line-55,110,55)
          ctx.fillStyle='#ffffffd6';ctx.fillRect(x,line-2,width,2)
          ctx.fillStyle='#14263a30';ctx.fillRect(x+r,line+height-5,width-2*r,2)
        }
        if (!key.black && (key.pitch%12===0 || key.pitch===lowestKey) && key.w>=12) {
          ctx.fillStyle=key.pitch===60?'#163a45':'#596775'
          ctx.font=(key.pitch===60?'650 ':'500 ')+Math.min(13,Math.max(10,key.w*.35))+'px system-ui'
          ctx.textAlign='center'
          const label=key.pitch===lowestKey?'A0':'C'+(key.pitch/12-1)
          ctx.fillText(label,key.x+key.w/2,h-Math.max(8,pianoHeight*.11),key.w-2)
        }
      }
    }
    draw()
    return ()=>{cancelAnimationFrame(frame);resize.disconnect()}
  },[index,bars])
  return <canvas className="score-waterfall" ref={canvas} aria-label={t('waterfall')} />
}

type Renderer = import('opensheetmusicdisplay').OpenSheetMusicDisplay
type GraphicNote = import('opensheetmusicdisplay').VexFlowGraphicalNote
interface ScorePoint { x:number; y:number; offset:number; measure:number; pitch?:number; staff?:number }
interface MeasureLayout {
  points: ScorePoint[]
  anchors: ScorePoint[]
  top:number
  bottom:number
  right:number
  system: import('opensheetmusicdisplay').GraphicalMeasure['ParentMusicSystem']
}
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
  const scoreTime=metrics.positionAt(position)
  const performed=score.measures[Math.max(0,floorIndex(score.measures,m=>m.start,scoreTime))]
  const measureIndex=performed?.written??0
  const offset=scoreTime-(performed?.start??0)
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
          const pianoMeasures=pianoStaffIndices.flatMap(staffIndex=>{
            const measure=measures[staffIndex]
            return measure&&!measure.IsExtraGraphicalMeasure?[measure]:[]
          })
          if(!pianoMeasures.length)return undefined
          const lines=pianoMeasures.map(measure=>measure.ParentStaffLine)
          const {PositionAndShape:box,ParentMusicSystem:system}=pianoMeasures[0]
          const right=(box.AbsolutePosition.x+box.BorderRight)*ratio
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
          })
          const timed=Array.from(anchors.values(),anchor=>anchor.point).sort((a,b)=>a.offset-b.offset)
          const targets=[...timed,...points].sort((a,b)=>a.offset-b.offset)
          if(!timed.length||timed[0].offset>0){
            const start={x:box.AbsolutePosition.x*ratio,y:top,offset:0,measure:index}
            if(!timed.length)targets.push(start)
            timed.unshift(start)
          }
          return {top,bottom,right,system,anchors:timed,points:targets}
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
  const points=layout?.anchors??[]
  const index=Math.max(0,floorIndex(points,p=>p.offset,offset))
  const point=points[index]
  let cursorX=point?.x
  if (layout&&point&&performed) {
    // Only connect adjacent written bars on this system. At repeats and
    // system breaks finish at the barline, then jump on the performed beat.
    const following=score.measures[performed.index+1]
    const adjacent=following?.written===measureIndex+1?layouts[following.written]:undefined
    const endX=adjacent&&adjacent.system===layout.system?adjacent.anchors[0].x:layout.right
    const next=points[index+1]??{x:endX,offset:performed.end-performed.start}
    const span=next.offset-point.offset
    const progress=span>0?Math.max(0,Math.min(1,(offset-point.offset)/span)):0
    cursorX=point.x+(next.x-point.x)*progress
  }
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
