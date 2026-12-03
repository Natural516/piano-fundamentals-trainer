const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium, expect } = require('@playwright/test')
const { xml } = require('./score-practice-test.cjs')
const staffAttributes='<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>'
const quarter=(step,octave,staff)=>`<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>${staff}</voice><type>quarter</type><staff>${staff}</staff></note>`
const rest=staff=>`<note><rest/><duration>4</duration><voice>${staff}</voice><type>whole</type><staff>${staff}</staff></note>`
const longScore = `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${
  Array.from({length:36},(_,index)=>{
    const played=['C','D','E','F'].map(step=>quarter(step,index%2===0?3:4,index%2===0?2:1)).join('')
    return `<measure number="${index+1}">${index===0?staffAttributes:''}${index%2===0?rest(1):played}<backup><duration>4</duration></backup>${index%2===0?played:rest(2)}</measure>`
  }).join('')
}</part></score-partwise>`
const bank = process.argv[2] && path.resolve(process.argv[2])
const captures = process.env.SCORE_SCREENSHOTS
if(captures)fs.mkdirSync(captures,{recursive:true})
const entry = [
  "import React from 'react'",
  "import { createRoot } from 'react-dom/client'",
  "import { initReactI18next } from 'react-i18next'",
  "import { createInstance } from 'i18next'",
  "import { ScorePractice } from '/src/score/ScorePractice.tsx'",
  "import { PianoSounds } from '/src/score/PianoSounds.tsx'",
  "import { scorePracticeResources } from '/src/score/resources.ts'",
  "import { applyThemeDefinition, resolveTheme } from '/src/theme/themeRegistry.ts'",
  "import '/src/styles.css'",
  "const i18n=createInstance().use(initReactI18next)",
  "await i18n.init({lng:'en',fallbackLng:false,resources:{en:{scorePractice:scorePracticeResources.en},'zh-CN':{scorePractice:scorePracticeResources['zh-CN']}}})",
  "window.setScoreTestAppearance=(theme,locale)=>{applyThemeDefinition(document.documentElement,resolveTheme(theme));return i18n.changeLanguage(locale)}",
  "await window.setScoreTestAppearance('light','en')",
  "function Fixture(){const [settings,setSettings]=React.useState(false);return React.createElement(React.Fragment,null,React.createElement('div',{hidden:settings},React.createElement(ScorePractice,{onBack(){},midi:window.scoreTestMidi,suspended:settings,onPianoSounds:()=>setSettings(true)})),settings&&React.createElement(PianoSounds,{onBack:()=>setSettings(false)}))}",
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
        } else if (bank && /^\/__score_bank__\/samples\/[a-zA-Z0-9_-]+\.flac$/.test(req.url)) {
          const file = path.join(bank,'samples',path.basename(req.url))
          res.setHeader('Content-Type','audio/flac')
          fs.createReadStream(file).on('error',()=>res.end()).pipe(res)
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
    const manifest=bank?JSON.parse(fs.readFileSync(path.join(bank,'manifest.json'),'utf8')):null
    await page.addInitScript(({work, data, longData, manifest})=>{
      let eventId=0
      const fixture=new URLSearchParams(location.search).get('fixture')
      if(fixture==='long') work.title='非常长的作品名称与连续的长单词 · '+ 'VirtuosicCounterpoint'.repeat(8)
      if(fixture==='long-score') work.seconds=72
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
          {name:'ScoreLibrary',methods:['list','read','update','pick','finish'].map(name=>({name,rtype:'promise'}))},
          {name:'ScoreSoundbank',methods:['status','requestFocus','releaseFocus','addListener','removeListener'].map(name=>({name,rtype:'promise'}))}
        ],
        nativePromise: async (_plugin,method,options)=>{
          if(method==='list')return {items:fixture==='empty'?[]:[work]}
          if(method==='pick')return {items:[fixture==='import'?{filename:'Counterpoint exercise.musicxml',format:'musicxml',token:'fixture'}:{filename:'Broken score.musicxml',format:'musicxml',error:'badXml'}]}
          if(method==='finish')return work
          if(method==='read')return {data:fixture==='long-score'?longData:data}
          if(method==='update'){Object.assign(work,options.data);window.scoreSavedSettings=work.settings;return work}
          if(method==='status')return manifest&&fixture!=='no-bank'?{installed:true,manifest,directory:'/__score_bank__'}:{installed:false}
          if(method==='requestFocus')return {granted:true}
        },
        nativeCallback:()=>Promise.resolve('fixture-listener')
      }
    },{work,data:Buffer.from(xml).toString('base64'),longData:Buffer.from(longScore).toString('base64'),manifest})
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
    if(bank){
      const decoded=page.waitForResponse(r=>r.url().endsWith('.flac')&&r.ok())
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
    await page.goto(server.resolvedUrls.local[0]+'score-test?fixture=no-bank')
    await page.locator('.score-work').click()
    await page.getByRole('button',{name:'Play',exact:true}).click()
    await page.getByRole('button',{name:'Open piano sound settings',exact:true}).click()
    await page.getByRole('heading',{name:'Piano soundbank',exact:true}).waitFor()
    await expect(page.getByRole('button',{name:'Import soundbank',exact:true})).toBeEnabled()
    await capture('en-light-missing-soundbank')
    await page.getByRole('button',{name:'Back',exact:true}).click()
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
    await capture('en-light-left-only-cursor')
    await scorePosition.fill(String(Math.round(length*95)/100))
    const far=await scoreCursor()
    assert.ok(far.scrollTop>0&&far.visible,'a distant seek immediately reveals the score cursor')
    await page.getByRole('button',{name:'Stop',exact:true}).click()
    assert.deepEqual(await scoreCursor(),{scrollTop:0,visible:true},'stop immediately restores the first system')
    console.log('PASS manual long-score seek and stop reveal the current system immediately')
    assert.deepEqual(errors,[])
    console.log('PASS complete MusicXML SVG, visible cursor, Canvas fit at three viewport sizes, position preserved across views, imported FLAC playback: '+Boolean(bank))
    console.log('PASS injected routed events: Wait retry, chord progress, pause on disconnect, explicit reconnection, Performance misses without stopping')
  } finally { await browser.close();await server.close() }
})().catch(error=>{console.error(error);process.exitCode=1})
