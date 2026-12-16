const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const ts = require('typescript')
const { load, xml } = require('./score-practice-test.cjs')
const { restoreReading, rotateReading, focusedPage, spreadAt, fitPaper, facingPaper } = load('paper')
const { scorePracticeResources: locales } = load('resources')
const tests = []
const test = (name,run) => tests.push([name,run])

test('new books default to facing pages on landscape tablets',()=>{
  assert.deepEqual(restoreReading(undefined,12,true),{page:0,layout:'spread',crop:true,zoom:1,x:.5,y:0,marks:[]})
  assert.equal(restoreReading(undefined,1,true).layout,'single')
  assert.equal(restoreReading(undefined,2,false).layout,'single')
})
test('remember page, zoom, scroll anchor, layout, untrimmed view and bookmarks',()=>{
  const saved = {page:17,layout:'scroll',crop:false,zoom:1.75,x:.27,y:.76,marks:[1,10,17]}
  assert.deepEqual(restoreReading(JSON.parse(JSON.stringify(saved)),30,true),saved)
})
test('invalid state stays on real pages and cannot overflow zoom',()=>{
  const invalid={page:23,layout:'music',crop:'true',zoom:50,x:-1,y:NaN,marks:[3,1,0,99,1.3,0]}
  assert.deepEqual(restoreReading(invalid,4,true),{page:3,layout:'spread',crop:true,zoom:4,x:0,y:0,marks:[0,1,3]})
})
test('rotation keeps both sides of a spread and an odd last page addressable',()=>{
  for(let page=0;page<5;page++){
    const start=restoreReading({page,crop:false,marks:[1,4]},5,true)
    const portrait=rotateReading(start,5,false)
    assert.deepEqual(portrait,{...start,layout:'single'})
    assert.deepEqual(spreadAt(portrait.page,5,portrait.layout),[page])
    assert.deepEqual(rotateReading(portrait,5,true),start)
  }
  assert.equal(rotateReading(restoreReading(undefined,1,false),1,true).layout,'single')
})
test('saved portrait does not force landscape into single page; manual choice survives same axis',()=>{
  const portrait={wide:false,layout:'single',page:3,crop:false,marks:[3]}
  const next=restoreReading(portrait,6,true)
  assert.equal(next.layout,'spread')
  assert.equal(next.page,3)
  assert.deepEqual(spreadAt(next.page,6,next.layout),[2,3])
  assert.equal(restoreReading({...portrait,wide:true},6,true).layout,'single')
  assert.equal(restoreReading({page:1,layout:'spread'},6,false).layout,'single')
  assert.equal(restoreReading({page:1,layout:'spread',wide:false},6,false).layout,'spread')
})
test('magnified left and right sheets preserve the same focus through rotation',()=>{
  const start=restoreReading({page:2,zoom:2.5,x:.21,y:.7,marks:[2]},6,true)
  assert.equal(focusedPage(start,6,.9,1.5),3)
  assert.equal(focusedPage(start,6,.5,2),2)
  assert.equal(focusedPage({...start,page:3},6,.1,2),2)
  assert.equal(focusedPage({...start,page:4},5,.9,3),4)
  for (const page of [2,3]) {
    const single={...start,page,layout:'single'}
    const wide=rotateReading(single,6,true)
    assert.equal(focusedPage(wide,6,wide.x,wide.zoom),page)
    const back=rotateReading(wide,6,false)
    const restored=restoreReading({...wide,wide:true},6,false)
    assert.deepEqual(restored,back)
    assert.ok(Math.abs(single.x-back.x)<1e-8)
    assert.deepEqual({...back,x:single.x},single)
  }
})
test('continuous reading retains the page and fractional scroll anchor in either orientation',()=>{
  const saved={page:2,layout:'scroll',zoom:1.5,y:.38,x:.29,crop:true,marks:[1]}
  assert.deepEqual(rotateReading(saved,8,false),saved)
  assert.deepEqual(restoreReading({...saved,wide:false},8,true),saved)
})
test('right-hand page bookmarks and odd final page',()=>{
  assert.deepEqual(spreadAt(1,5,'spread'),[0,1])
  assert.deepEqual(spreadAt(3,5,'spread'),[2,3])
  assert.deepEqual(spreadAt(4,5,'spread'),[4])
  assert.deepEqual(spreadAt(3,5,'single'),[3])
})
const a={width:1526,height:2160,bounds:[77,76,1451,1989]}
const b={width:1526,height:2160,bounds:[75,77,1451,1728]}
test('facing sheets include both ink rectangles and use a common scale',()=>{
  const left=facingPaper(a,b),right=facingPaper(b,a)
  assert.deepEqual(left.bounds,[75,76,1451,1989])
  assert.deepEqual(left.bounds,right.bounds)
  assert.deepEqual(fitPaper(left,true,683,850),fitPaper(right,true,683,850))
  assert.equal(b.bounds[3],1728)
  assert.equal(facingPaper(a,{...b,width:2160,height:1526}),a)
})
test('original and smart views fit tablet sizes without stretching the source',()=>{
  for(const [width,height] of [[1080,675],[1385,866],[1024,768],[1280,720],[1920,1080]]){
    for(const cropped of [false,true]){
      const fit=fitPaper(a,cropped,width/2-10,height-16)
      assert.ok(fit.width<=width/2-9.99&&fit.height<=height-15.99)
      const originalWidth=parseFloat(fit.imgWidth)*fit.width/100
      const originalHeight=parseFloat(fit.imgHeight)*fit.height/100
      assert.ok(Math.abs(originalWidth/originalHeight-1526/2160)<1e-8)
      if(!cropped)assert.equal(fit.imgWidth,'100%')
    }
  }
})
test('portrait fits one sheet without clipping and preserves the source aspect',()=>{
  for(const [width,height] of [[866,1385],[675,1080],[768,1024]]){
    const fit=fitPaper(a,true,width-10,height-16)
    assert.ok(fit.width<=width-9.99&&fit.width>=width*.90)
    assert.ok(fit.height<=height-15.99)
    assert.ok(Math.abs(fit.width/fit.height-(1451-77)/(1989-76))<1e-8)
  }
})
test('English and Chinese key and interpolation parity without fallback',()=>{
  const walk=(left,right)=>{
    assert.deepEqual(Object.keys(left).sort(),Object.keys(right).sort())
    for(const [key,value] of Object.entries(left)){
      if(typeof value==='object')walk(value,right[key])
      else {
        assert.ok(value.length&&right[key].length)
        assert.deepEqual((value.match(/{{[^}]*}}/g)||[]).sort(),(right[key].match(/{{[^}]*}}/g)||[]).sort(),key)
      }
    }
  }
  walk(locales.en,locales['zh-CN'])
  assert.match(locales.en.importHint,/PDF/)
  assert.equal(locales['zh-CN'].crop,'智能裁边')
})

// Exercise the real library adapter with an isolated in-memory Android bridge.
function library(bridge){
  const file=require.resolve('../prototype/android-tablet-v1/src/score/library.ts')
  const m=new Module(file,module)
  m.filename=file
  const original=m.require.bind(m)
  m.require=specifier=>specifier==='@capacitor/core'?{registerPlugin(name){assert.equal(name,'ScoreLibrary');return bridge}}:original(specifier)
  m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,file)
  return m.exports
}
test('library browsing toggles only app orientation, leaving the activity default locked',async()=>{
  const calls=[]
  const {scoreLibrary}=library({setLibraryBrowsing:async req=>calls.push(req)})
  await scoreLibrary.setLibraryBrowsing(true)
  await scoreLibrary.setLibraryBrowsing(false)
  assert.deepEqual(calls,[{enabled:true},{enabled:false}])
  const manifest=fs.readFileSync('android/app/src/main/AndroidManifest.xml','utf8')
  assert.match(manifest,/android:screenOrientation="landscape"/)
  const native=fs.readFileSync('android/app/src/main/java/com/pianofundamentals/trainer/ScoreLibraryPlugin.kt','utf8')
  assert.match(native,/if \(enabled\) ActivityInfo\.SCREEN_ORIENTATION_FULL_USER\s+else ActivityInfo\.SCREEN_ORIENTATION_LANDSCAPE/)
  assert.doesNotMatch(native,/Settings\.System|SCREEN_ORIENTATION_FULL_SENSOR/)
})
function renderSource(name,dependencies){
  const file=require.resolve('../prototype/android-tablet-v1/src/score/'+name+'.tsx')
  const mocks={
    '@capacitor/core':{Capacitor:{isNativePlatform:()=>true}},
    'react-i18next':{useTranslation:()=>({t:k=>k})},
    ...dependencies
  }
  const route=new Module(file,module)
  route.filename=file
  route.require=id=>Object.hasOwn(mocks,id)?mocks[id]:require(id)
  route._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX
  }}).outputText,file)
  return route.exports[name]
}
async function withEnvironment(values,run){
  const previous=Object.getOwnPropertyDescriptors(globalThis)
  try{
    for(const [key,value] of Object.entries(values))Object.defineProperty(globalThis,key,{configurable:true,value})
    await run()
  }finally{
    for(const key of Object.keys(values)){
      if(previous[key])Object.defineProperty(globalThis,key,previous[key])
      else delete globalThis[key]
    }
  }
}
test('switching PDF books never requests landscape until leaving the shelf',async()=>{
  // Render the real route owner. Record every bridge request, even between frames.
  const React=require('react')
  const {act,create}=require('react-test-renderer')
  const calls=[], classes=new Set()
  const ScorePractice=renderSource('ScorePractice',{
    './library':{scoreLibrary:{setLibraryBrowsing:async enabled=>{calls.push(enabled)},update:async()=>{}}},
    './soundbank':{},'./audioPreferences':{pianoAudioPreferences:{readMidiSound:async()=>false}},
    './ScoreShelf':{ScoreShelf:'shelf'},'./PdfReader':{PdfReader:'reader'},
    './visuals':{},'./chrome':{},'./coach':{},'./transport':{},'./follow':{},'./model':{},'./score.css':{}
  })
  const view=suspended=>React.createElement(ScorePractice,{suspended,onBack:()=>calls.push('back')})
  const env={window:new EventTarget(),document:{documentElement:{classList:{
    add:key=>classes.add(key),remove:key=>classes.delete(key)
  }}},innerWidth:1385,innerHeight:866}
  await withEnvironment(env,async()=>{
    let ui
    await act(async()=>{ui=create(view(false))})
    const shelf=()=>ui.root.findByType('shelf').props
    for(const id of ['a','b']){
      await act(async()=>shelf().onOpen({id,format:'pdf'}))
      const reader=ui.root.findByType('reader').props
      assert.equal(reader.work.id,id)
      assert.equal(shelf().visible,false)
      await act(async()=>reader.onClose())
      assert.equal(shelf().visible,true)
      assert.deepEqual(calls,[true])
      assert.ok(classes.has('score-browsing'))
    }
    await act(async()=>ui.update(view(true)))
    assert.equal(classes.size,0)
    await act(async()=>ui.update(view(false)))
    await act(async()=>shelf().onBack())
    assert.deepEqual(calls,[true,false,true,false,'back'])
    await act(async()=>ui.unmount())
    assert.equal(classes.size,0)
  })
})
test('a long list returns to the same visible neighbour when the opened work moves to the top',async()=>{
  const React=require('react')
  const {act,create}=require('react-test-renderer')
  let items=Array.from({length:30},(_,i)=>({id:String(i),format:'mid',title:'Work '+i,importedAt:100-i,seconds:60}))
  const ScoreShelf=renderSource('ScoreShelf',{
    './library':{scoreLibrary:{list:async()=>({items,shelves:[]})},workTitle:w=>w.title},
    './chrome':{ScoreHeader:'header',ScoreIcon:'icon'},'./shelf.css':{}
  })
  const view=visible=>React.createElement(ScoreShelf,{visible,onOpen:async work=>{
    items=[{...work,openedAt:101},...items.filter(w=>w!==work)]
  }})
  const panel={
    scrollTop:0,getBoundingClientRect:()=>({top:67}),querySelector:()=>({clientHeight:76}),
    querySelectorAll:()=>items.map(({id},index)=>({dataset:{work:id},getBoundingClientRect:()=>{
      const top=143+66*index-panel.scrollTop
      return {top,bottom:top+66}
    }}))
  }
  await withEnvironment({localStorage:{getItem:()=>'list'}},async()=>{
    let ui
    await act(async()=>{ui=create(view(true),{createNodeMock:node=>node.type==='main'?panel:null})})
    panel.scrollTop=66*12+14
    const position=()=>panel.querySelectorAll().find(row=>row.dataset.work==='12').getBoundingClientRect().top
    const before=position()
    await act(async()=>ui.root.findAllByProps({className:'score-work'})[15].props.onClick())
    await act(async()=>ui.update(view(false)))
    panel.scrollTop=0
    await act(async()=>ui.update(view(true)))
    assert.equal(ui.root.findAllByType('li')[0].props['data-work'],'15')
    assert.equal(position(),before)
    await act(async()=>ui.unmount())
  })
})
test('PDF never loads its bytes into the MIDI/XML parser, same title works stay independent',async()=>{
  const finishes=[],reads=[],progress=[]
  const bridge={
    pick:async()=>({items:[{format:'pdf',filename:'Counterpoint_exercise.PDF',token:'a'},
      {format:'musicxml',filename:'Counterpoint exercise.musicxml',token:'b'},
      {format:'pdf',filename:'Counterpoint exercise.pdf',token:'c'}]}),
    read:async({token})=>{reads.push(token);return {data:Buffer.from(xml).toString('base64')}},
    finish:async({token,data})=>{finishes.push(data);return {id:token,...data}}
  }
  const {scoreLibrary}=library(bridge)
  const works=await scoreLibrary.import((n,total)=>progress.push([n,total]))
  assert.deepEqual(reads,['b'])
  assert.deepEqual(progress,[[1,3],[2,3],[3,3]])
  assert.equal(finishes[0].seconds,undefined)
  assert.ok(finishes[1].seconds>0)
  assert.deepEqual(works.map(w=>w.work.title),Array(3).fill('Counterpoint exercise'))
  assert.deepEqual(works.map(w=>w.work.id),['a','b','c'])
})
test('duplicate links only to its existing content ID, failed items do not write',async()=>{
  const {scoreLibrary}=library({pick:async()=>({items:[{filename:'test.pdf',existingId:'f',error:'duplicate'},{filename:'bad.pdf',error:'badPdf'}]})})
  const result=await scoreLibrary.import(()=>{})
  assert.equal(result[0].existingId,'f')
  assert.equal(result[1].error,'badPdf')
  assert.equal(result[1].work,undefined)
})
test('bookmarks and ink are scoped to a single file without overwriting playback',async()=>{
  const calls=[]
  const {scoreLibrary}=library({update:async req=>calls.push(req),pdfInk:async req=>calls.push(req)})
  const reading=restoreReading({page:5,marks:[5]},12,true)
  await scoreLibrary.update('first',{reading})
  await scoreLibrary.ink('first',5,[{pen:'pencil',points:[2,4,9,12]}])
  await scoreLibrary.update('second',{favorite:true})
  assert.deepEqual(calls,[{id:'first',data:{reading}},{id:'first',page:5,strokes:[{pen:'pencil',points:[2,4,9,12]}]},{id:'second',data:{favorite:true}}])
})
test('pre-PDF libraries and empty collections stay readable',async()=>{
  const item={id:'a',format:'mid',position:73,settings:{volume:.4}}
  const {scoreLibrary}=library({list:async()=>({items:[item]})})
  assert.deepEqual(await scoreLibrary.list(),{items:[item],shelves:[]})
  const current=library({list:async()=>({items:[item],shelves:[{name:'Book',ids:['a','removed']}]})})
  assert.deepEqual((await current.scoreLibrary.list()).shelves,[{name:'Book',ids:['a']}])
})

;(async()=>{
  for(const [name,run] of tests){await run();console.log('PASS',name)}
  console.log(tests.length+'/'+tests.length+' PDF library groups PASS')
})().catch(e=>{console.error(e);process.exitCode=1})
