export type Layout = 'spread' | 'single' | 'scroll'
export interface Reading {
  page:number
  layout:Layout
  crop:boolean
  zoom:number
  x:number
  // Exact prior pan when the other orientation reaches a viewport edge.
  returnX?:number
  y:number
  marks:number[]
}
export interface Raster {
  path:string
  width:number
  height:number
  bounds:[number,number,number,number]
}
export interface Stroke { pen:'pencil'|'marker'; points:number[] }
export interface Shelf { name:string; ids:string[] }

export const bound=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v))
function defaultLayout(pages:number,wide:boolean):Layout {
  return wide&&pages>1?'spread':'single'
}

export function restoreReading(saved:(Partial<Reading>&{wide?:boolean})|undefined,pages:number,wide:boolean):Reading {
  const number=(n:unknown,min:number,max:number,fallback=0)=>
    typeof n==='number'&&Number.isFinite(n)?bound(n,min,max):fallback
  const layout=saved?.layout
  const readingZoom=number(saved?.zoom,1,4,1)
  const reading:Reading={
    page:Math.floor(number(saved?.page,0,pages-1)),
    layout:layout==='scroll'||layout==='spread'&&pages>1||layout==='single'?layout:defaultLayout(pages,wide),
    crop:saved?.crop!==false,zoom:readingZoom,
    x:number(saved?.x,0,1,.5), y:number(saved?.y,0,1,0),
    ...(typeof saved?.returnX==='number'&&Number.isFinite(saved.returnX)&&layout!=='scroll'&&readingZoom>1
      ?{returnX:bound(saved.returnX,0,1)}:{}),
    marks:Array.isArray(saved?.marks)?[...new Set(saved.marks.filter(p=>Number.isInteger(p)&&p>=0&&p<pages))].sort((a,b)=>a-b):[]
  }
  // Records written before rotation support were always created in landscape.
  return saved&&(saved.wide??true)!==wide?rotateReading(reading,pages,wide):reading
}
export function spreadAt(page:number,total:number,layout:Layout) {
  const first=layout==='spread'?page-page%2:page
  return layout==='spread'&&first+1<total?[first,first+1]:[first]
}
// Keep the logical page, including the right side of an open spread. Only
// convert the horizontal pan when changing the number of pages in view.
export function rotateReading(reading:Reading,total:number,wide:boolean):Reading {
  const {layout,page,zoom,x}=reading
  if(layout==='scroll')return reading
  const next=defaultLayout(total,wide)
  if(layout===next)return reading
  const before=spreadAt(page,total,layout)
  const after=spreadAt(page,total,next)
  if(zoom===1||before.length===after.length)return {...reading,layout:next}
  if(reading.returnX!==undefined){
    const {returnX,...other}=reading
    return {...other,layout:next,x:returnX}
  }
  const center=(x*(zoom-1)+.5)/zoom
  const local=center*before.length-before.indexOf(page)
  const target=(after.indexOf(page)+local)/after.length
  const pan=(target*zoom-.5)/(zoom-1)
  return {...reading,layout:next,x:bound(pan,0,1),...(pan<0||pan>1?{returnX:x}:{})}
}

// Panning a magnified spread can move focus to the other sheet without a turn.
export function focusedPage(reading:Reading,total:number,x:number,zoom:number) {
  const pages=spreadAt(reading.page,total,reading.layout)
  if(pages.length<2||zoom===1||Math.abs(x-.5)<.01)return reading.page
  return pages[x<.5?0:1]
}

export function paperRect(image:Raster,crop:boolean) {
  const [left,top,right,bottom]=crop?image.bounds:[0,0,image.width,image.height]
  return { left,top,width:right-left,height:bottom-top }
}
// Apply the union of ink extents to matching sheets. A sparse facing page
// must not enlarge its staves or drift vertically relative to a dense page.
export function facingPaper(image:Raster,other?:Raster):Raster {
  if(!other||Math.abs(image.width/image.height-other.width/other.height)>.006)return image
  const [l,t,r,b]=image.bounds
  const [x,y,u,v]=other.bounds
  return {...image,bounds:[
    Math.min(l,Math.floor(x*image.width/other.width)),Math.min(t,Math.floor(y*image.height/other.height)),
    Math.max(r,Math.ceil(u*image.width/other.width)),Math.max(b,Math.ceil(v*image.height/other.height))
  ]}
}
export function fitPaper(image:Raster,crop:boolean,width:number,height:number) {
  const box=paperRect(image,crop)
  const scale=Math.min(width/box.width, height/box.height)
  return {
    width:box.width*scale,height:box.height*scale,
    imgWidth:100*image.width/box.width+'%',imgHeight:100*image.height/box.height+'%',
    left:-100*box.left/box.width+'%',top:-100*box.top/box.height+'%'
  }
}
