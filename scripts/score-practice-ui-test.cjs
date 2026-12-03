const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium, expect } = require('@playwright/test')
const { xml } = require('./score-practice-test.cjs')
const bank = process.argv[2] && path.resolve(process.argv[2])
const entry = [
  "import React from 'react'",
  "import { createRoot } from 'react-dom/client'",
  "import { initReactI18next } from 'react-i18next'",
  "import { createInstance } from 'i18next'",
  "import { ScorePractice } from '/src/score/ScorePractice.tsx'",
  "import { scorePracticeResources } from '/src/score/resources.ts'",
  "const i18n=createInstance().use(initReactI18next)",
  "await i18n.init({lng:'en',fallbackLng:false,resources:{en:{scorePractice:scorePracticeResources.en}}})",
  "createRoot(document.getElementById('score-test-root')).render(React.createElement(ScorePractice,{onBack(){},midi:window.scoreTestMidi}))"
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
        if (req.url==='/score-test') {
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
    const work={id:'test',title:'Counterpoint exercise',filename:'test.musicxml',composer:'Test author',format:'musicxml',seconds:8,importedAt:1}
    const manifest=bank?JSON.parse(fs.readFileSync(path.join(bank,'manifest.json'),'utf8')):null
    await page.addInitScript(({work, data, manifest})=>{
      let eventId=0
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
          {name:'ScoreLibrary',methods:['list','read','update'].map(name=>({name,rtype:'promise'}))},
          {name:'ScoreSoundbank',methods:['status','requestFocus','releaseFocus','addListener','removeListener'].map(name=>({name,rtype:'promise'}))}
        ],
        nativePromise: async (_plugin,method,options)=>{
          if(method==='list')return {items:[work]}
          if(method==='read')return {data}
          if(method==='update'){Object.assign(work,options.data);return work}
          if(method==='status')return manifest?{installed:true,manifest,directory:'/__score_bank__'}:{installed:false}
          if(method==='requestFocus')return {granted:true}
        },
        nativeCallback:()=>Promise.resolve('fixture-listener')
      }
    },{work,data:Buffer.from(xml).toString('base64'),manifest})
    await page.goto(server.resolvedUrls.local[0]+'score-test',{waitUntil:'networkidle'})
    await page.getByText('Counterpoint exercise',{exact:true}).click({timeout:12000}).catch(async error=>{
      console.error(errors,await page.locator('body').innerText());throw error
    })
    await page.locator('.score-sheet-body svg').first().waitFor({timeout:15000})
    await page.locator('.score-sheet-cursor').waitFor()
    const cursor=await page.locator('.score-sheet-cursor').boundingBox()
    assert.ok(cursor && cursor.x>=0 && cursor.y>=0)
    await page.getByRole('button',{name:'Waterfall',exact:true}).click()
    assert.ok(await page.locator('canvas').isVisible())
    assert.ok(await page.locator('canvas').evaluate(c=>c.width>400 && c.height>200))
    await page.getByRole('button',{name:'Practice controls',exact:true}).click()
    assert.equal(await page.getByRole('slider',{name:'Playback speed'}).inputValue(),'1')
    await page.getByRole('slider',{name:'Playback speed'}).fill('1.5')
    await page.getByRole('button',{name:'Practice controls',exact:true}).click()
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
      await page.getByRole('button',{name:'Waterfall',exact:true}).click()
      await page.locator('canvas').waitFor()
      assert.ok(await page.locator('canvas').evaluate(c=>c.clientWidth<=innerWidth&&c.clientHeight<=innerHeight))
      await page.getByRole('button',{name:'Sheet music',exact:true}).click()
      await page.locator('.score-sheet-body svg').first().waitFor()
    }
    await page.getByRole('button',{name:'Stop',exact:true}).click()
    const mode=page.getByRole('combobox',{name:'Mode'})
    const seek=page.getByRole('slider',{name:'Position'})
    const start=page.getByRole('button',{name:'Play',exact:true})
    await mode.selectOption('wait')
    await start.click()
    const wait=page.getByText('Play the highlighted notes',{exact:true})
    await wait.waitFor()
    assert.equal(await seek.inputValue(),'0')
    await page.evaluate(()=>window.scoreTestMidi.emit(61))
    await page.locator('[data-result="wrong"]').waitFor()
    assert.equal(await seek.inputValue(),'0')
    await page.evaluate(()=>{window.scoreTestMidi.emit(62);window.scoreTestMidi.emit(62,'noteOff')})
    await expect.poll(async()=>Number(await seek.inputValue())).toBeGreaterThanOrEqual(0.49)
    await wait.waitFor()
    const beforeChord=Number(await seek.inputValue())
    await page.evaluate(()=>{for(const pitch of [62,66,50])window.scoreTestMidi.emit(pitch)})
    await expect.poll(async()=>Number(await seek.inputValue())).toBeGreaterThan(beforeChord)
    await page.evaluate(()=>window.scoreTestMidi.connect(false))
    await wait.waitFor({state:'hidden'})
    const disconnected=await seek.inputValue()
    await page.evaluate(()=>window.scoreTestMidi.connect(true))
    await page.waitForTimeout(240)
    assert.equal(await seek.inputValue(),disconnected,'reconnect does not resume')
    await page.getByRole('button',{name:'Stop',exact:true}).click()
    await mode.selectOption('performance')
    await start.click()
    await page.locator('[data-result="missed"]').waitFor()
    assert.ok(Number(await seek.inputValue())>0)
    await page.getByRole('button',{name:'Stop',exact:true}).click()
    assert.deepEqual(errors,[])
    console.log('PASS complete MusicXML SVG, visible cursor, Canvas fit at three viewport sizes, position preserved across views, imported FLAC playback: '+Boolean(bank))
    console.log('PASS injected routed events: Wait retry, chord progress, pause on disconnect, explicit reconnection, Performance misses without stopping')
  } finally { await browser.close();await server.close() }
})().catch(error=>{console.error(error);process.exitCode=1})
