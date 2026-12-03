const assert = require('node:assert/strict')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { setTimeout: sleep } = require('node:timers/promises')

const trainer = 'com.pianofundamentals.trainer.qa'
const companion = 'com.pianofundamentals.scoremiditest'

async function withDevice({ adb, serial }, run) {
  const command = (...args) => execFileSync(adb, [...(serial ? ['-s', serial] : []), ...args], {
    maxBuffer: 32 * 1024 * 1024
  })
  const pid = command('shell', 'pidof', trainer).toString().trim()
  assert.match(pid, /^\d+$/, 'launch the isolated QA app before attaching')
  const port = Number(command('forward', 'tcp:0', 'localabstract:webview_devtools_remote_' + pid).toString().trim())
  assert.ok(port > 0)
  let socket
  try {
    const response = await fetch('http://127.0.0.1:' + port + '/json/list')
    const targets = await response.json()
    const app = targets.find(page => page.type === 'page' && new URL(page.url).hostname === 'localhost')
    assert.ok(app, 'QA WebView target was not found')
    socket = new WebSocket(app.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true })
      socket.addEventListener('error', reject, { once: true })
    })
    let id = 0
    const pending = new Map()
    socket.addEventListener('message', event => {
      const response = JSON.parse(event.data)
      const handler = pending.get(response.id)
      if (!handler) return
      pending.delete(response.id)
      handler(response)
    })
    function request(method, params) {
      const requestId = ++id
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          pending.delete(requestId)
          reject(new Error('Timed out: ' + method))
        }, 10_000)
        pending.set(requestId, response => {
          clearTimeout(timeout)
          if (response.error) reject(new Error(response.error.message))
          else resolve(response.result)
        })
        socket.send(JSON.stringify({ id: requestId, method, params }))
      })
    }
    async function evaluate(fn, ...args) {
      const result = await request('Runtime.evaluate', {
        expression: '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')',
        returnByValue: true, awaitPromise: true
      })
      assert.equal(result.exceptionDetails, undefined, result.exceptionDetails?.exception?.description)
      return result.result.value
    }
    async function until(fn, args = [], timeout = 8000) {
      const end = Date.now() + timeout
      do {
        const value = await evaluate(fn, ...args)
        if (value) return value
        await sleep(50)
      } while (Date.now() < end)
      throw new Error('Condition timed out: ' + fn.toString())
    }
    async function click(selector, name) {
      const coordinates = await until((selector, name) => {
        const node = [...document.querySelectorAll(selector)].find(el => {
          const label = (el.getAttribute('aria-label') || el.textContent).trim()
          return !el.disabled && (name === null || label === name) && el.getBoundingClientRect().width > 0
        })
        if (!node) return
        node.scrollIntoView({block:'nearest',inline:'nearest'})
        const rect = node.getBoundingClientRect()
        return {x:Math.round((rect.left+rect.width/2)*devicePixelRatio),
          y:Math.round((rect.top+rect.height/2)*devicePixelRatio)}
      }, [selector, name])
      command('shell','input','tap',String(coordinates.x),String(coordinates.y))
    }
    function feed(plan) {
      execFileSync(adb, [...(serial ? ['-s',serial] : []), 'shell','-T',
        `run-as ${companion} sh -c 'mkdir -p files && cat > files/take.staging && mv files/take.staging files/take.ready'`], {
        input: fs.readFileSync(plan)
      })
    }
    const capture = target => fs.writeFileSync(target, command('exec-out','screencap','-p'))
    return await run({ command, evaluate, until, click, feed, capture })
  } finally {
    socket?.close()
    command('forward','--remove','tcp:'+port)
  }
}

async function observeLayout(device) {
  await device.evaluate(() => {
    const samples=[]; const marks=[]; let frame=0, previousTime=performance.now(), previousMark=''
    const results = { samples, marks, stop:()=>cancelAnimationFrame(frame) }
    window.scoreQaLayoutProbe=results
    function step(time) {
      const stage=document.querySelector('.score-stage')
      const footer=document.querySelector('.score-transport')
      if (!stage || !footer) return
      function edges(node) {
        if(!node)return null
        const rectangle=node.getBoundingClientRect()
        return [rectangle.x,rectangle.y,rectangle.width,rectangle.height]
      }
      const mark=document.querySelector('[data-result]')?.getAttribute('data-result')??''
      if(mark && mark!==previousMark) marks.push(mark)
      previousMark=mark
      if(samples.length<30000) samples.push({
        elapsed:time-previousTime, stage:edges(stage), control:edges(footer),
        content:edges(stage.querySelector('canvas,.score-sheet-scroll')),
        keyboardStart:stage.querySelector('canvas')?.dataset.keyboardStart??null,
        reading:stage.getAttribute('data-waiting')==='true',
        position:Number(footer.querySelector('input').value)
      })
      previousTime=time
      frame=requestAnimationFrame(step)
    }
    frame=requestAnimationFrame(step)
  })
  return async () => device.evaluate(() => {
    const probe=window.scoreQaLayoutProbe
    probe.stop()
    delete window.scoreQaLayoutProbe
    return {samples:probe.samples,marks:probe.marks}
  })
}

function summarize({ samples, marks }) {
  assert.ok(samples.length > 0, 'no real WebView frames')
  const baseline=samples[0]
  const movement = key => Math.max(...samples.map(sample =>
    sample[key]&&baseline[key]?Math.max(...sample[key].map((value,index) => Math.abs(value-baseline[key][index]))):0))
  const frameTimes=samples.map(s=>s.elapsed).sort((a,b)=>a-b)
  return {
    frames:samples.length, waitFrames:samples.filter(s=>s.reading).length, marks,
    stageShift:movement('stage'), controlsShift:movement('control'), contentShift:movement('content'),
    keyboardPositions:[...new Set(samples.map(s=>s.keyboardStart).filter(value=>value!==null))],
    frameP95:frameTimes[Math.floor(frameTimes.length*.95)],
    position:samples.at(-1).position
  }
}

async function observeMidi(device) {
  await device.evaluate(async () => {
    const bytes=[]
    const listener=await window.Capacitor.Plugins.AndroidBluetoothMidi.addListener('midiMessage',message=>{
      bytes.push({at:performance.now(),native:message.nativeTimestampNanos,bytes:message.bytes})
    })
    window.scoreQaMidiProbe=async()=>{await listener.remove();return bytes}
  })
  return () => device.evaluate(async()=>{
    const finish=window.scoreQaMidiProbe
    delete window.scoreQaMidiProbe
    return await finish()
  })
}

async function observeAudio(device) {
  await device.evaluate(() => {
    const connect=AudioNode.prototype.connect
    const chunks=[]
    const reductions=[]
    let recorder
    let context
    let limiter
    let timer
    AudioNode.prototype.connect=function(destination,...args) {
      const result=connect.call(this,destination,...args)
      if (this instanceof DynamicsCompressorNode) limiter=this
      if (!recorder && destination===this.context.destination &&
          (this instanceof DynamicsCompressorNode||this instanceof WaveShaperNode)) {
        context=this.context
        const tap=this.context.createMediaStreamDestination()
        connect.call(this,tap)
        recorder=new MediaRecorder(tap.stream,{mimeType:'audio/webm;codecs=opus'})
        recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data)}
        recorder.start(250)
        timer=setInterval(()=>reductions.push(limiter?.reduction),50)
      }
      return result
    }
    window.scoreQaAudioProbe=async ()=>{
      AudioNode.prototype.connect=connect
      clearInterval(timer)
      if (!recorder) return {data:''}
      if (recorder.state!=='inactive') {
        await new Promise(resolve=>{recorder.addEventListener('stop',resolve,{once:true});recorder.stop()})
      }
      return new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onerror=reject
        reader.onload=()=>resolve({data:reader.result.split(',')[1],measurements:{reductions,
          baseLatency:context.baseLatency,outputLatency:context.outputLatency,sampleRate:context.sampleRate}})
        reader.readAsDataURL(new Blob(chunks,{type:'audio/webm'}))
      })
    }
  })
  return async () => {
    const {data,measurements}=await device.evaluate(async ()=>{
    const finish=window.scoreQaAudioProbe
    delete window.scoreQaAudioProbe
    return await finish()
    })
    return {audio:Buffer.from(data,'base64'),measurements}
  }
}

module.exports = {withDevice, observeAudio, observeLayout, observeMidi, summarize}
