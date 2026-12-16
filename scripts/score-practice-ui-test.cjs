const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium, expect } = require('@playwright/test')
const { xml, longXml } = require('./score-practice-test.cjs')
const staffAttributes='<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>'
const quarter=(step,octave,staff)=>`<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>${staff}</voice><type>quarter</type><staff>${staff}</staff></note>`
const rest=staff=>`<note><rest/><duration>4</duration><voice>${staff}</voice><type>whole</type><staff>${staff}</staff></note>`
const longScore = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${
  Array.from({length:36},(_,index)=>{
    const played=['C','D','E','F'].map(step=>quarter(step,index%2===0?3:4,index%2===0?2:1)).join('')
    return `<measure number="${index+1}">${index===0?staffAttributes:''}${index%2===0?rest(1):played}<backup><duration>4</duration></backup>${index%2===0?played:rest(2)}</measure>`
  }).join('')
}</part></score-partwise>`
const captures = process.env.SCORE_SCREENSHOTS
if(captures)fs.mkdirSync(captures,{recursive:true})
const entry = [
  "import React from 'react'",
  "import { createRoot } from 'react-dom/client'",
  "import { initReactI18next } from 'react-i18next'",
  "import { createInstance } from 'i18next'",
  "import { ScorePractice } from '/src/score/ScorePractice.tsx'",
  "import { scorePracticeResources } from '/src/score/resources.ts'",
  "import { applyThemeDefinition, resolveTheme } from '/src/theme/themeRegistry.ts'",
  "import '/src/styles.css'",
  "const i18n=createInstance().use(initReactI18next)",
  "await i18n.init({lng:'en',fallbackLng:false,resources:{en:{scorePractice:scorePracticeResources.en},'zh-CN':{scorePractice:scorePracticeResources['zh-CN']}}})",
  "window.setScoreTestAppearance=(theme,locale)=>{applyThemeDefinition(document.documentElement,resolveTheme(theme));return i18n.changeLanguage(locale)}",
  "await window.setScoreTestAppearance('light','en')",
  "function Fixture(){return React.createElement(ScorePractice,{onBack(){},midi:window.scoreTestMidi,onMidiSetup(){}})}",
  "createRoot(document.getElementById('score-test-root')).render(React.createElement(Fixture))"
].join('\n')
const overlay = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="data:,"></head><body><div id="score-test-root"></div>
<script type="module" src="/@id/virtual:score-test"></script></body></html>`

;(async () => {
  const { createServer } = await import('vite')
  const server = await createServer({
    mode:'android-qa',configFile:'vite.android-prototype.config.ts',
    server:{host:'127.0.0.1',port:0},
    plugins:[{name:'score-local-test',
      resolveId(id){if(id==='virtual:score-test')return '\0'+id},
      load(id){if(id==='\0virtual:score-test')return entry},
      configureServer(server){
      server.middlewares.use(async (req,res,next)=>{
        if (req.url?.split('?')[0]==='/score-test') {
          res.setHeader('Content-Type','text/html')
          res.end(await server.transformIndexHtml('/score-test',overlay))
        } else next()
      })
    }}]
  })
  await server.listen()
  const browser = await chromium.launch({channel:'msedge', headless:true})
  const errors=[]
  try {
    const page=await browser.newPage({viewport:{width:1130,height:710}})
    page.on('pageerror',error=>errors.push(error.message))
    page.on('console',message=>{if(message.type()==='error')console.error(message.text())})
    const work={id:'test',title:'Counterpoint exercise',filename:'test.musicxml',composer:'Test author',format:'musicxml',seconds:8,importedAt:1,settings:{speed:1.5,mode:'performance',volume:.42}}
    await page.addInitScript(({work, data, longData, study})=>{
      let eventId=0
      const fixture=new URLSearchParams(location.search).get('fixture')
      if(fixture==='long') work.title='非常长的作品名称与连续的长单词 · '+ 'VirtuosicCounterpoint'.repeat(8)
      if(fixture==='long-score') work.seconds=72
      if(fixture==='study') Object.assign(work,{title:'三拍子练习曲',composer:'QA',seconds:256})
      const events=new Set(), boundaries=new Set()
      window.scoreTestMidi={
        midiReady:true, midiSource:'bluetooth', midiBoundaryVersion:1,
        subscribe(listener){boundaries.add(listener);return ()=>boundaries.delete(listener)},
        midiRouter:{readWatermark:()=>eventId,subscribe(listener){events.add(listener);return ()=>events.delete(listener)}},
        emit(pitch,type='noteOn'){
          if(!this.midiReady)return
          for(const listener of events)listener({id:++eventId,type,midiNumber:pitch,velocity:83,timestamp:performance.now()}, {})
        },
        connect(ready){
          this.midiReady=ready;this.midiBoundaryVersion++
          for(const listener of boundaries)listener()
        }
      }
      window.androidBridge = {}
      window.Capacitor = {
        convertFileSrc: p=>p,
        PluginHeaders:[
          {name:'ScoreLibrary',methods:['list','read','update','pick','finish','setLibraryBrowsing'].map(name=>({name,rtype:'promise'}))},
          {name:'ScoreAudioFocus',methods:['requestFocus','releaseFocus','addListener','removeListener'].map(name=>({name,rtype:'promise'}))}
        ],
        nativePromise: async (_plugin,method,options)=>{
          if(method==='setLibraryBrowsing'){window.scoreLibraryBrowsing=options.enabled;return}
          if(method==='list')return {items:fixture==='empty'?[]:[work]}
          if(method==='pick')return {items:[fixture==='import'?{filename:'Counterpoint exercise.musicxml',format:'musicxml',token:'fixture'}:{filename:'Broken score.musicxml',format:'musicxml',error:'badXml'}]}
          if(method==='finish')return work
          if(method==='read')return {data:fixture==='long-score'?longData:fixture==='study'?study:data}
          if(method==='update'){Object.assign(work,options.data);window.scoreSavedSettings=work.settings;return work}
          if(method==='requestFocus')return {granted:true}
        },
        nativeCallback:()=>Promise.resolve('fixture-listener')
      }
    },{work,data:Buffer.from(xml).toString('base64'),longData:Buffer.from(longScore).toString('base64'),study:Buffer.from(longXml).toString('base64')})
    await page.goto(server.resolvedUrls.local[0]+'score-test',{waitUntil:'networkidle'})
    const capture=async (name)=>{if(captures)await page.screenshot({path:path.join(captures,name+'.png')})}
    await capture('en-light-library')
    await page.getByText('Counterpoint exercise',{exact:true}).click();
    await page.locator('.score-player').waitFor()
    await expect(page.getByRole('button',{name:'Playback',exact:true})).toHaveAttribute('aria-pressed','true')
    await expect(page.getByRole('button',{name:'Playback speed',exact:true})).toHaveText('100%')
    await expect(page.getByRole('button',{name:'Play',exact:true})).toBeVisible()
    await page.getByRole('button',{name:'Player options',exact:true}).click()
    await expect(page.getByRole('slider',{name:'Volume'})).toHaveValue('0.42')
    await page.getByRole('button',{name:'Close',exact:true}).click()
    await page.locator('.score-sheet-body svg').first().waitFor({timeout:15000})
    await page.locator('.score-sheet-cursor').waitFor()
    const cursor=await page.locator('.score-sheet-cursor').boundingBox()
    assert.ok(cursor && cursor.x>=0 && cursor.y>=0 && cursor.height>80,'grand staff cursor spans both staves')
    const readCursor=()=>page.locator('.score-sheet-cursor').evaluate(el=>({x:el.offsetLeft,bar:el.dataset.writtenMeasure}))
    const initialPosition=page.getByRole('slider',{name:'Position'})
    const inspectCursor=async (slider,seconds)=>{
      await slider.fill(String(seconds))
      return page.locator('.score-sheet-cursor').evaluate(el=>({
        x:parseFloat(el.style.left),y:parseFloat(el.style.top),bar:el.dataset.writtenMeasure,
        width:el.parentElement.clientWidth
      }))
    }
    // A one-note pickup must keep moving until the next bar. The first ending
    // then returns to an earlier written bar; never glide backwards through it.
    const pickup=await inspectCursor(initialPosition,.1)
    const pickupTail=await inspectCursor(initialPosition,.49)
    assert.ok(pickupTail.x>pickup.x+1,'single-note pickup has no final-note freeze')
    const ending=await inspectCursor(initialPosition,4.1)
    const endingTail=await inspectCursor(initialPosition,4.49)
    const repeated=await inspectCursor(initialPosition,4.5)
    assert.ok(endingTail.x>ending.x+1&&endingTail.x<=endingTail.width,'first ending travels to its own barline')
    assert.ok(repeated.x<endingTail.x&&repeated.bar!==endingTail.bar,'repeat only jumps at its boundary')
    await initialPosition.fill('0.72')
    const firstPass=await readCursor()
    await initialPosition.fill('4.72')
    assert.deepEqual(await readCursor(),firstPass,'repeat maps to the same written x position')
    await initialPosition.fill('0')
    await capture('en-light-sheet')
    await page.getByRole('button',{name:'Waterfall',exact:true}).click()
    assert.ok(await page.locator('canvas').isVisible())
    await expect.poll(()=>page.locator('canvas').evaluate(c=>c.width>400 && c.height>200)).toBe(true)
    await page.getByRole('button',{name:'Playback speed',exact:true}).click()
    assert.equal(await page.getByRole('slider',{name:'Playback speed'}).inputValue(),'1')
    await page.getByRole('slider',{name:'Playback speed'}).fill('1.5')
    await page.getByRole('button',{name:'Close',exact:true}).click()
    await page.getByRole('slider',{name:'Position'}).fill('1.2')
    await page.getByRole('button',{name:'Sheet music',exact:true}).click()
    await page.locator('.score-sheet-cursor').waitFor()
    assert.equal(await page.getByRole('slider',{name:'Position'}).inputValue(),'1.2')
    {
      const decoded=page.waitForResponse(r=>r.url().includes('/piano/')&&r.url().endsWith('.ogg')&&r.ok())
      await page.getByRole('button',{name:'Resume',exact:true}).click()
      await decoded
      await page.getByRole('button',{name:'Pause',exact:true}).waitFor()
      await page.locator('[data-score-mark="current"]').first().waitFor({timeout:3000})
      await page.waitForTimeout(430)
      await page.getByRole('button',{name:'Pause',exact:true}).click()
      assert.ok(Number(await page.getByRole('slider',{name:'Position'}).inputValue())>1.3)
    }
    for (const viewport of [{width:800,height:500},{width:1600,height:1000}]) {
      await page.setViewportSize(viewport)
      await page.evaluate(()=>window.setScoreTestAppearance('dark','zh-CN'))
      await page.getByRole('button',{name:'瀑布流',exact:true}).click()
      await page.locator('canvas').waitFor()
      await capture('zh-dark-waterfall-'+viewport.width)
      await page.getByRole('button',{name:'演奏选项',exact:true}).click()
      await capture('zh-dark-controls-'+viewport.width)
      await page.getByRole('button',{name:'关闭',exact:true}).click()
      await page.evaluate(()=>window.setScoreTestAppearance('light','en'))
      await page.getByRole('button',{name:'Waterfall',exact:true}).click()
      await page.locator('canvas').waitFor()
      assert.ok(await page.locator('canvas').evaluate(c=>c.clientWidth<=innerWidth&&c.clientHeight<=innerHeight))
      await page.getByRole('button',{name:'Sheet music',exact:true}).click()
      await page.locator('.score-sheet-body svg').first().waitFor()
    }
    await page.getByRole('button',{name:'Stop',exact:true}).click()
    const seek=page.getByRole('slider',{name:'Position'})
    const start=page.getByRole('button',{name:'Play',exact:true})
    async function chooseMode(value) {
      await page.getByRole('button',{name:value,exact:true}).click()
    }
    await chooseMode('Wait mode')
    await expect(page.getByRole('button',{name:'Playback speed',exact:true})).toHaveText('150%')
    await expect(page.getByRole('combobox',{name:'Practice hand'})).toBeVisible()
    await expect(page.getByRole('button',{name:'Play the other hand'})).toHaveCount(0)
    await page.getByRole('combobox',{name:'Practice hand'}).selectOption('left')
    await expect(page.getByRole('button',{name:'Play the other hand'})).toBeVisible()
    await page.getByRole('combobox',{name:'Practice hand'}).selectOption('both')
    const geometry=async()=>page.locator('.score-stage,.score-transport').evaluateAll(nodes=>
      nodes.map(node=>[node.offsetLeft,node.offsetTop,node.offsetWidth,node.offsetHeight]))
    const before=await geometry()
    await start.click()
    const wait=page.locator('.score-stage[data-waiting="true"]')
    await wait.waitFor()
    assert.equal(await seek.inputValue(),'0')
    await page.evaluate(()=>window.scoreTestMidi.emit(61))
    await page.locator('[data-result="wrong"]').waitFor()
    assert.ok(await page.locator('.score-feedback').evaluate(node=>
      node.getBoundingClientRect().bottom<=document.querySelector('.score-stage').getBoundingClientRect().top),
      'feedback stays outside the score')
    assert.deepEqual(await geometry(),before)
    assert.equal(await seek.inputValue(),'0')
    await page.evaluate(()=>{
      window.scoreTestMidi.emit(62);window.scoreTestMidi.emit(62,'noteOff')
      for(const pitch of [62,66,50])window.scoreTestMidi.emit(pitch)
    })
    await expect.poll(async()=>Number(await seek.inputValue())).toBeGreaterThan(0.6)
    assert.deepEqual(await geometry(),before)
    await page.evaluate(()=>window.scoreTestMidi.connect(false))
    await wait.waitFor({state:'hidden'})
    const disconnected=await seek.inputValue()
    await page.evaluate(()=>window.scoreTestMidi.connect(true))
    await page.waitForTimeout(240)
    assert.equal(await seek.inputValue(),disconnected,'reconnect does not resume')
    await page.getByRole('button',{name:'Stop',exact:true}).click()
    await chooseMode('Performance')
    await start.click()
    await page.locator('[data-result="missed"]').waitFor()
    assert.ok(Number(await seek.inputValue())>0)
    await page.getByRole('button',{name:'Stop',exact:true}).click()
    await page.setViewportSize({width:700,height:480})
    await page.getByRole('button',{name:'Score library',exact:true}).click()
    await page.getByText('Counterpoint exercise',{exact:true}).click()
    await expect(page.getByRole('button',{name:'Playback speed',exact:true})).toHaveText('100%')
    await expect(page.getByRole('button',{name:'Playback',exact:true})).toHaveAttribute('aria-pressed','true')
    await expect.poll(()=>page.evaluate(()=>window.scoreSavedSettings?.volume)).toBe(.42)
    assert.equal(await page.evaluate(()=>Object.hasOwn(window.scoreSavedSettings,'speed')),false)
    await page.goto(server.resolvedUrls.local[0]+'score-test?fixture=import')
    await page.getByRole('button',{name:/Import scores/}).click()
    await page.locator('.score-player').waitFor()
    await expect(page.getByRole('button',{name:'Play',exact:true})).toBeVisible()
    await page.goto(server.resolvedUrls.local[0]+'score-test?fixture=offline')
    await page.locator('.score-work').click()
    await page.getByRole('button',{name:'Play',exact:true}).click()
    await expect(page.getByRole('button',{name:'Pause',exact:true})).toBeVisible()
    await expect(page.locator('.score-stage-feedback [role="alert"]')).toHaveCount(0)
    await expect(page.getByRole('button',{name:'Import soundbank',exact:true})).toHaveCount(0)
    await capture('en-light-bundled-piano')
    await page.getByRole('button',{name:'Pause',exact:true}).click()
    await expect(page.locator('.score-player')).toBeVisible()
    await page.goto(server.resolvedUrls.local[0]+'score-test?fixture=empty')
    await page.getByRole('heading',{name:'Your music starts here'}).waitFor()
    await capture('en-light-empty')
    await page.getByRole('button',{name:/Import scores/}).first().click()
    await expect(page.getByRole('alert')).toContainText('not valid MusicXML')
    await capture('en-light-import-error')
    await page.goto(server.resolvedUrls.local[0]+'score-test?fixture=long')
    await page.locator('.score-work').waitFor()
    await page.evaluate(()=>window.setScoreTestAppearance('dark','zh-CN'))
    await page.locator('.score-work').click()
    await page.locator('.score-player').waitFor()
    await assert.ok(await page.locator('.score-player').evaluate(panel=>panel.scrollWidth<=panel.clientWidth))
    await assert.ok(await page.locator('.score-play').evaluate(button=>button.getBoundingClientRect().bottom<=innerHeight))
    await capture('zh-dark-long-title')
    await page.getByRole('button',{name:/VirtuosicCounterpoint/}).click()
    await expect(page.getByRole('dialog')).toContainText('VirtuosicCounterpoint'.repeat(8))
    await page.getByRole('button',{name:'关闭',exact:true}).click()
    await page.goto(server.resolvedUrls.local[0]+'score-test?fixture=long-score')
    await page.locator('.score-work').click()
    await page.locator('.score-sheet-cursor').waitFor()
    const scoreCursor=()=>page.locator('.score-sheet-cursor').evaluate(cursor=>{
      const scroll=cursor.parentElement
      const relative=cursor.offsetTop-scroll.scrollTop
      return {scrollTop:scroll.scrollTop, visible:relative>=0&&relative<scroll.clientHeight}
    })
    const scorePosition=page.getByRole('slider',{name:'Position'})
    const length=Number(await scorePosition.getAttribute('max'))
    const at=async value=>{await scorePosition.fill(value);return readCursor()}
    const bassFirst=await at('0.01'),bassLater=await at('1.01')
    const trebleFirst=await at('2.01'),trebleLater=await at('3.01')
    assert.equal(bassFirst.bar,bassLater.bar)
    assert.equal(trebleFirst.bar,trebleLater.bar)
    assert.ok(bassLater.x>bassFirst.x+10,'lower-staff-only passage drives cursor x')
    assert.ok(trebleLater.x>trebleFirst.x+10,'upper-staff-only passage drives cursor x')
    // Four quarter notes at 120 bpm. Sample the time AFTER the fourth attack.
    let across=false,wrapped=false
    for(let boundary=2;boundary<length&&!wrapped;boundary+=2){
      const start=await inspectCursor(scorePosition,boundary-.5)
      const middle=await inspectCursor(scorePosition,boundary-.25)
      const tail=await inspectCursor(scorePosition,boundary-.01)
      const next=await inspectCursor(scorePosition,boundary)
      assert.ok(start.x<middle.x&&middle.x<tail.x&&tail.x<=tail.width,'last beat moves forward through bar '+start.bar)
      assert.equal(start.bar,tail.bar)
      assert.equal(start.y,tail.y)
      assert.notEqual(next.bar,tail.bar)
      if(next.y===tail.y){
        across=true
        assert.ok(next.x>=tail.x&&next.x-tail.x<3,'consecutive bars meet without a visible jump')
      }else{
        wrapped=true
        assert.ok(next.x<tail.x&&next.y>tail.y,'line break happens at the start of the next system')
      }
    }
    assert.ok(across&&wrapped,'fixture covers adjacent measures and a line break')
    const finalBeat=await inspectCursor(scorePosition,length-.45)
    const finalEnd=await inspectCursor(scorePosition,length)
    assert.ok(finalEnd.x>finalBeat.x&&finalEnd.x<=finalEnd.width,'final measure reaches the end of the score')
    console.log('PASS cursor motion through pickup, last beat, repeat, line break and final bar')
    await at('3.01')
    await capture('en-light-left-only-cursor')
    await scorePosition.fill(String(Math.round(length*95)/100))
    const far=await scoreCursor()
    assert.ok(far.scrollTop>0&&far.visible,'a distant seek immediately reveals the score cursor')
    await page.getByRole('button',{name:'Stop',exact:true}).click()
    assert.deepEqual(await scoreCursor(),{scrollTop:0,visible:true},'stop immediately restores the first system')
    console.log('PASS manual long-score seek and stop reveal the current system immediately')
    await page.setViewportSize({width:1440,height:900})
    await page.goto(server.resolvedUrls.local[0]+'score-test?fixture=study')
    await page.locator('.score-work').waitFor()
    await page.evaluate(()=>window.setScoreTestAppearance('light','zh-CN'))
    await capture('zh-library')
    await page.locator('.score-work').click()
    await chooseMode('等待式跟弹')
    await page.locator('.score-sheet-cursor').waitFor()
    await page.locator('.score-play').click()
    await wait.waitFor()
    const checkDeck=async()=>{
      const failures=await page.evaluate(()=>{
        const results=[]
        const rect=selector=>document.querySelector(selector).getBoundingClientRect()
        const stage=rect('.score-stage')
        const play=rect('.score-play')
        if(stage.width<innerWidth-1||stage.height<innerHeight*.68)results.push('stage too small')
        if(Math.abs(play.x+play.width/2-innerWidth/2)>1)results.push('play off center')
        const controls=[...document.querySelectorAll('.score-top button,.score-transport :is(button,select)')]
        controls.forEach((control,i)=>{
          const box=control.getBoundingClientRect()
          const label=control.getAttribute('aria-label')||control.textContent
          if(box.x<0||box.right>innerWidth||box.y<0||box.bottom>innerHeight)results.push('off screen: '+label)
          if(!control.matches('.score-title-button')&&control.scrollWidth>control.clientWidth+1)results.push('clipped: '+label)
          if(control.closest('.score-transport')&&Math.abs(box.y+box.height/2-play.y-play.height/2)>1)results.push('row wrap: '+label)
          if(!control.matches('.score-title-button')&&(box.height<44||box.width<44))results.push('target too small: '+label)
          for(const other of controls.slice(i+1)){
            const r=other.getBoundingClientRect()
            if(Math.min(box.right,r.right)>Math.max(box.left,r.left)+.5&&Math.min(box.bottom,r.bottom)>Math.max(box.top,r.top)+.5)
              results.push('overlap: '+label+' / '+other.textContent)
          }
        })
        return results
      })
      assert.deepEqual(failures,[],page.viewportSize().width+' px: '+failures.join(', '))
    }
    await checkDeck()
    await expect(page.locator('.score-measure')).toHaveText('第 1 小节')
    assert.ok(await page.locator('.score-sheet-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'no sideways paper scroll')
    await capture('zh-wait-sheet')
    await chooseMode('瀑布流')
    await page.locator('canvas[data-keyboard-start]').waitFor()
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    // Inspect the rendered key faces, not just coordinates returned by the production helper.
    // This study uses only the middle register but must still show a full piano.
    const checkPiano=async()=>{
      const result=await page.locator('canvas').evaluate(canvas=>{
        const ctx=canvas.getContext('2d')
        const line=Number(canvas.dataset.keyboardStart)*canvas.height/canvas.clientHeight
        const width=canvas.width/52
        const sample=(offset,depth)=>{
          const [r,g,b]=ctx.getImageData(Math.floor(offset*width),Math.floor(line+(canvas.height-line)*depth),1,1).data
          return r+g+b
        }
        const whites=Array.from({length:52},(_,i)=>sample(i+.5,.73)>240)
        const blacks=[]
        for(let i=1;i<52;i++)if(sample(i-.13,.32)<240)blacks.push(i)
        return {whiteCount:whites.filter(Boolean).length,blacks}
      })
      assert.equal(result.whiteCount,52)
      // A#0 then seven octaves of C#, D#, F#, G#, A#.
      assert.deepEqual(result.blacks,[1,...Array.from({length:7},(_,oct)=>[3,4,6,7,8].map(k=>k+oct*7)).flat()])
    }
    await checkPiano()
    await capture('zh-wait-keys')
    const stageBounds=await geometry()
    for(const [pitch,center] of [[21,.5],[108,51.5],[60,23.5],[61,24]]){
      await page.evaluate(p=>window.scoreTestMidi.emit(p),pitch)
      await expect.poll(()=>page.locator('canvas').evaluate((canvas,x)=>{
        const line=Number(canvas.dataset.keyboardStart)*canvas.height/canvas.clientHeight
        const [r,g,b]=canvas.getContext('2d').getImageData(Math.floor(canvas.width*x/52),Math.floor(line+(canvas.height-line)*.32),1,1).data
        return r>g+65&&r>b+65
      },center),{message:'wrong note locates MIDI '+pitch}).toBe(true)
      await page.evaluate(p=>window.scoreTestMidi.emit(p,'noteOff'),pitch)
    }
    await page.locator('[data-result="wrong"]').waitFor()
    assert.deepEqual(await geometry(),stageBounds)
    await capture('zh-retry')
    await chooseMode('实时跟弹')
    await page.locator('.score-scrubber input').fill('21.5')
    await expect(page.locator('.score-measure')).toHaveText('第 12 小节')
    await page.waitForTimeout(700)
    await capture('zh-performance')
    await page.getByRole('button',{name:'演奏选项'}).click()
    await capture('zh-options')
    await page.getByRole('button',{name:'关闭'}).click()
    await page.evaluate(()=>window.setScoreTestAppearance('dark','en'))
    await chooseMode('Wait mode')
    await expect(page.locator('.score-measure')).toHaveText('Bar 12')
    await page.getByRole('combobox',{name:'Practice hand'}).selectOption('left')
    for(const width of [1440,1280,1241,1024,981,800,700]) {
      await page.setViewportSize({width,height:Math.round(width*.625)})
      await page.waitForTimeout(120)
      await checkDeck()
      await checkPiano()
      await capture('en-dark-wait-'+width)
    }
    await chooseMode('Sheet music')
    await page.locator('.score-sheet-cursor').waitFor()
    await checkDeck()
    await capture('en-dark-paper-700')
    await page.evaluate(()=>window.setScoreTestAppearance('light','zh-CN'))
    for(const [width,height] of [[800,500],[1024,768],[1280,720],[1385,866],[1600,1000]]) {
      await page.setViewportSize({width,height})
      await page.waitForTimeout(160)
      await checkDeck()
    }
    console.log('PASS full-width stage, centered single-row controls, MIDI/hand/feedback clearance and touch targets')
    console.log('PASS 52 white and 36 black keys on a narrow-range work, A0, C8, C4 and C-sharp 4 input positions')
    assert.deepEqual(errors,[])
    console.log('PASS complete MusicXML SVG, visible cursor, Canvas fit at three viewport sizes, position preserved across views, bundled Opus playback')
    console.log('PASS injected routed events: Wait retry, chord progress, pause on disconnect, explicit reconnection, Performance misses without stopping')
  } finally { await browser.close();await server.close() }
})().catch(error=>{console.error(error);process.exitCode=1})
