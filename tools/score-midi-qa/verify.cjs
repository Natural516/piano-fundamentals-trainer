const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { setTimeout: sleep } = require('node:timers/promises')
const { withDevice, observeAudio, observeLayout, observeMidi, summarize } = require('./device.cjs')

async function main() {
  const [adb, output, title, mode, view, plan, duration, serial] = process.argv.slice(2)
  assert.ok(adb && output && title && ['wait','performance','playback'].includes(mode))
  assert.ok(mode==='playback' || fs.statSync(plan).isFile())
  const end=Number(duration)
  assert.ok(end>0)
  const limit=process.env.SCORE_QA_VIDEO_SECONDS?Number(process.env.SCORE_QA_VIDEO_SECONDS):0
  assert.ok(Number.isInteger(limit) && limit>=0 && limit<=180)
  const outputPath=path.resolve(output)
  fs.mkdirSync(outputPath,{recursive:true})
  const result=await withDevice({adb,serial},async device=>{
    assert.equal(await device.evaluate(()=>document.visibilityState),'visible','unlock the test device first')
    if (mode!=='playback') {
      await device.evaluate(()=>{location.hash='#midi'})
      await device.until(()=>[...document.querySelectorAll('.midi-candidate button')].some(b=>b.textContent.includes('Score MIDI QA')))
      const state=await device.evaluate(()=>[...document.querySelectorAll('.midi-candidate button')].find(b=>b.textContent.includes('Score MIDI QA')).classList.contains('is-connected'))
      if (!state) {
        const label=await device.evaluate(()=>[...document.querySelectorAll('.midi-candidate button')].find(b=>b.textContent.includes('Score MIDI QA')).textContent.trim())
        await device.click('.midi-candidate button',label)
        await device.until(()=>[...document.querySelectorAll('.midi-candidate button.is-connected')].some(b=>b.textContent.includes('Score MIDI QA')))
      }
    }
    // Exit through the module's own route to get a new player and resume position.
    await device.evaluate(()=>{location.hash='#practice'})
    await device.until(()=>!!document.querySelector('.practice-module-grid'))
    await device.evaluate(()=>{location.hash='#score-practice'})
    await device.until(work=>[...document.querySelectorAll('.score-work-title strong')].some(el=>el.textContent===work),[title])
    const workLabel=await device.evaluate(work=>[...document.querySelectorAll('.score-work')].find(el=>el.querySelector('strong').textContent===work).textContent.trim(), title)
    device.capture(path.join(outputPath,'library.png'))
    await device.click('.score-work',workLabel)
    await device.until(()=>!!document.querySelector('.score-player'))
    await device.click('.score-mode-switch button:nth-child('+({playback:1,wait:2,performance:3}[mode])+')')
    const views=await device.evaluate(()=>document.querySelectorAll('.score-header-actions .score-segments button').length)
    if (views) await device.click('.score-header-actions .score-segments button:nth-child('+(view==='sheets'?1:2)+')')
    if (views&&view==='sheets') await device.until(()=>!!document.querySelector('.score-sheet-body svg'),[],20000)
    // Stop resets to the saved range start. The independent reference expects the full score.
    if (await device.evaluate(()=>document.querySelector('.score-transport-tools button[aria-pressed=true]')!==null)) {
      await device.click('.score-transport-tools button:nth-child(2)')
      await device.click('.score-settings-body > button')
      await device.click('.score-dialog > header button')
    }
    await device.click('.score-transport-row > div:first-child button:nth-child(3)')
    if (process.env.SCORE_QA_VOLUME) {
      const volume=Number(process.env.SCORE_QA_VOLUME)
      assert.ok(Number.isFinite(volume)&&volume>=0&&volume<=1)
      await device.click('.score-header-actions .score-icon')
      await device.evaluate(volume=>{
        const slider=document.querySelector('.score-settings-body input[type=range]')
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,String(volume))
        slider.dispatchEvent(new Event('input',{bubbles:true}))
      },volume)
      await device.until(volume=>Number(document.querySelector('.score-slider output').textContent.replace('%',''))===Math.round(volume*100),[volume])
      await device.click('.score-dialog > header button')
    }
    if (mode!=='wait') {
      await device.click('.score-transport-tools button:first-child')
      await device.click('.score-settings-body .score-segments button',process.env.SCORE_QA_SPEED||'100%')
      await device.click('.score-dialog > header button')
    }
    if (process.env.SCORE_QA_LEFT_ACCOMPANIMENT) {
      await device.evaluate(()=>{
        const hand=document.querySelector('.score-context-controls select')
        const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set
        set.call(hand,'left')
        hand.dispatchEvent(new Event('change',{bubbles:true}))
      })
      await device.until(()=>document.querySelector('.score-context-controls select')?.value==='left')
      const checked=await device.evaluate(()=>document.querySelector('.score-context-controls button')?.getAttribute('aria-pressed')==='true')
      if (!checked) await device.click('.score-context-controls button')
      await device.until(()=>document.querySelector('.score-context-controls button')?.getAttribute('aria-pressed')==='true')
    }
    device.capture(path.join(outputPath,view+'.png'))
    const stopProbe=await observeLayout(device)
    const finishAudio=process.env.SCORE_QA_CAPTURE_AUDIO && await observeAudio(device)
    const stopMidi=mode!=='playback' && process.env.SCORE_QA_TRACE_MIDI && await observeMidi(device)
    let record, remote
    let sampleMemory
    try {
      if (limit) {
        remote='/data/local/tmp/score-midi-record-'+Date.now()+'.mp4'
        record=spawn(adb,[...(serial?['-s',serial]:[]),'shell','screenrecord','--size','1472x920','--time-limit',String(limit),remote],{stdio:'ignore',windowsHide:true})
        await sleep(650)
      }
      await device.click('.score-play')
      if (mode==='wait') await device.until(()=>document.querySelector('.score-stage').dataset.waiting==='true')
      if (mode!=='playback') device.feed(plan)
      if (process.env.SCORE_QA_SAMPLE_MEMORY) {
        const samples=[]
        const sample=()=>samples.push(device.command('shell','dumpsys','meminfo','com.pianofundamentals.trainer.qa')
          .toString().match(/TOTAL PSS:\s*\d+\s*TOTAL RSS:\s*\d+/)?.[0]??'unavailable')
        sample()
        const timer=setInterval(sample,10_000)
        sampleMemory=()=>{clearInterval(timer);fs.writeFileSync(path.join(outputPath,'memory.json'),JSON.stringify(samples))}
      }
      await device.until(target=>Number(document.querySelector('.score-scrubber input').value)>=target-.06,[end],
        Number(process.env.SCORE_QA_TIMEOUT_MS)||Math.max(12000,(end+8)*1000))
      await sleep(450)
    } finally {
      sampleMemory?.()
      const layout=await stopProbe()
      fs.writeFileSync(path.join(outputPath,'frames.json'), JSON.stringify(layout))
      if (finishAudio) {
        const {audio,measurements}=await finishAudio()
        assert.ok(audio.length>0,'no real Web Audio signal captured')
        fs.writeFileSync(path.join(outputPath,'audio.webm'), audio)
        fs.writeFileSync(path.join(outputPath,'audio-measurements.json'),JSON.stringify(measurements))
      }
      if (stopMidi) fs.writeFileSync(path.join(outputPath,'bridge.json'),JSON.stringify(await stopMidi()))
      if (record) {
        if (record.exitCode===null) await new Promise(resolve=>record.once('exit',resolve))
        device.command('pull',remote,path.join(outputPath,'performance.mp4'))
        device.command('shell','rm',remote)
      }
    }
    const summary=summarize(JSON.parse(fs.readFileSync(path.join(outputPath,'frames.json'),'utf8')))
    assert.equal(summary.stageShift,0,'stage moved during play')
    assert.equal(summary.controlsShift,0,'controls moved during play')
    assert.equal(summary.contentShift,0,'sheet or waterfall resized during play')
    assert.ok(summary.keyboardPositions.length<=1,'keyboard moved during play')
    if (mode==='wait') {
      assert.ok(summary.waitFrames>0,'wait state not sampled')
      assert.ok(summary.marks.includes('correct'),'no verified correct feedback')
    }
    for (const expected of (process.env.SCORE_QA_EXPECT_RESULTS||'').split(',').filter(Boolean)) {
      assert.ok(summary.marks.includes(expected), 'feedback not observed: '+expected)
    }
    device.capture(path.join(outputPath,'end.png'))
    if (mode==='playback' && process.env.SCORE_QA_TRANSPORT && end>6) {
      const position = () => device.evaluate(()=>Number(document.querySelector('.score-scrubber input').value))
      const reset=()=>device.click('.score-transport-row > div:first-child button:nth-child(3)')
      await reset()
      await device.click('.score-play')
      await device.until(()=>Number(document.querySelector('.score-scrubber input').value)>.25)
      await device.click('.score-play')
      const paused=await position()
      await sleep(350)
      assert.equal(await position(),paused,'pause must hold position')
      await device.click('.score-play')
      await device.until(from=>Number(document.querySelector('.score-scrubber input').value)>from+.2,[paused])
      await reset()
      await device.click('.score-transport-tools button:nth-child(2)')
      await device.click('.score-loop-points > div:first-child button')
      await device.click('.score-dialog > header button')
      await device.click('.score-transport-row > div:first-child button:last-child')
      assert.ok(await position()>4.9,'forward seek did not advance')
      await device.click('.score-transport-tools button:nth-child(2)')
      await device.click('.score-loop-points > div:last-child button')
      await device.click('.score-dialog > header button')
      await device.click('.score-play')
      await device.until(()=>Number(document.querySelector('.score-scrubber input').value)<1)
      await device.until(()=>Number(document.querySelector('.score-scrubber input').value)>4.1)
      await device.until(()=>Number(document.querySelector('.score-scrubber input').value)<1)
      await reset()
      summary.transport='pause, resume, seek and complete loop verified'
    }
    return summary
  })
  console.log(JSON.stringify(result,null,2))
}

main().catch(error=>{ console.error(error);process.exitCode=1 })
