const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(
  fs.readFileSync(filename,'utf8'), { compilerOptions:{ module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020 } }
).outputText, filename)
const load = name => require('../prototype/android-tablet-v1/src/score/' + name + '.ts')
const { parseMidi } = load('midi')
const { parseMusicXml } = load('musicxml')
const { buildClock } = load('model')
const { Transport, timeline, NoteWindow } = load('transport')
const { groupAttacks, WaitJudge, PerformanceJudge, noteHand } = load('follow')
const track = data => Buffer.concat([Buffer.from('MTrk'), Buffer.from([0,0,data.length >> 8,data.length & 255]), Buffer.from(data)])
const midi = Buffer.concat([
  Buffer.from('MThd'), Buffer.from([0,0,0,6,0,1,0,2,1,224]),
  track([0,255,81,3,7,161,32, 0,255,88,4,3,2,24,8, 131,96,255,81,3,15,66,64, 131,96,255,47,0]),
  track([0,144,60,90, 0,64,72, 120,176,64,127, 120,144,60,0, 0,64,0, 0,60,81,
    129,112,128,60,0, 0,176,64,0, 131,96,255,47,0])
])
const build = (body, second = '') => `<?xml version="1.0"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise><work><work-title>Counterpoint exercise</work-title></work><identification><creator type="composer">Test author</creator></identification><part-list><score-part id="P"><part-name>Piano</part-name></score-part></part-list><part id="P">${body}</part>${second}</score-partwise>`
const pitch = (step, octave, duration, suffix='', alter=0) => `<note><pitch><step>${step}</step><alter>${alter}</alter><octave>${octave}</octave></pitch><duration>${duration}</duration>${suffix}</note>`
const bar = (n, body, implicit='') => `<measure number="${n}" ${implicit}>${body}</measure>`
const beginning = '<attributes><divisions>6</divisions><key><fifths>2</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>'
const triplet = '<type>eighth</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification><staff>1</staff>'
const written = (step,octave,duration,{before='',after='',alter=0}={}) =>
  `<note>${before}<pitch><step>${step}</step><alter>${alter}</alter><octave>${octave}</octave></pitch><duration>${duration}</duration>${after}</note>`
const xml = build(
  bar(0, beginning + pitch('D',4,6,'<voice>1</voice><type>quarter</type><staff>1</staff>'), 'implicit="yes"') +
  bar(1, '<barline location="left"><repeat direction="forward"/></barline>' +
      '<direction><direction-type><words>Andante</words></direction-type><sound tempo="90" dynamics="100" damper-pedal="yes"/></direction>' +
      pitch('D',4,2,'<voice>1</voice>'+triplet+'<notations><tuplet type="start"/></notations>') +
      written('F',4,2,{before:'<chord/>',alter:1,after:'<voice>1</voice>'+triplet}) +
      pitch('E',4,2,'<voice>1</voice>'+triplet) +
      pitch('D',4,2,'<voice>1</voice>'+triplet+'<notations><tuplet type="stop"/></notations>') +
      pitch('A',4,12,'<tie type="start"/><voice>1</voice><type>half</type><staff>1</staff><notations><tied type="start"/></notations>') +
      '<backup><duration>18</duration></backup>' + pitch('D',3,18,'<voice>2</voice><type>half</type><dot/><staff>2</staff>')) +
  bar(2, '<barline location="left"><ending number="1" type="start"/></barline>' +
      pitch('A',4,6,'<tie type="stop"/><voice>1</voice><type>quarter</type><staff>1</staff><notations><tied type="stop"/></notations>') + '<note><rest/><duration>12</duration><type>half</type></note>' +
      '<direction><direction-type><pedal type="stop"/></direction-type></direction>' +
      '<barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline>') +
  bar(3, '<barline location="left"><ending number="2" type="start"/></barline>' +
      '<attributes><time><beats>2</beats><beat-type>4</beat-type></time></attributes>' +
      pitch('A',4,6,'<tie type="stop"/><voice>1</voice><type>quarter</type><staff>1</staff><notations><tied type="stop"/></notations>') + pitch('D',5,6,'<voice>1</voice><type>quarter</type><staff>1</staff>') +
      '<barline location="right"><ending number="2" type="discontinue"/></barline>')
)
const longXml = build(Array.from({length:144}, (_,index) => {
  const scale = ['D','E','F','G','A','B','C']
  const phrase = [0,1,2,4,3,1]
  const root = index % 4
  const treble = phrase.map((degree, note) => {
    const step = scale[(root+degree)%7]
    return pitch(step, note===3 ? 5 : 4, 3, '<voice>1</voice><type>eighth</type><staff>1</staff>', /[FC]/.test(step) ? 1 : 0)
  }).join('')
  return bar(index+1, (index===0 ? beginning : '') +
    (index%24===0 ? '<direction><direction-type><words>Andante</words></direction-type><sound tempo="'+(96+index/12)+'"/></direction>' : '') +
    treble + '<backup><duration>18</duration></backup>' +
    pitch(scale[root],3,18,'<voice>2</voice><type>half</type><dot/><staff>2</staff>') +
    written(scale[root+2],3,18,{before:'<chord/>',after:'<voice>2</voice><type>half</type><dot/><staff>2</staff>'}))
}).join('')).replace('Counterpoint exercise','Long-form study')
const tests = {
  'built-in piano covers 88 keys and 127 velocities with continuous attack levels': () => {
    const { pianoSample } = load('soundbank')
    const { pianoLevels } = load('pianoLevels')
    const dir = path.resolve(__dirname,'../prototype/android-tablet-v1/public')
    require('./android-score-practice-contract.cjs').assertPianoAssets(dir)
    const paths = new Set()
    for (let pitch=21; pitch<=108; pitch++) {
      let previous=0
      for (let v=1; v<=127; v++) {
        const {root,path:sample,gain} = pianoSample(pitch,v)
        assert.ok(Math.abs(pitch-root)<=1)
        const layer = v<=60 ? 5 : v<=92 ? 10 : 14
        assert.equal(sample,'./piano/'+root+'-'+layer+'.ogg')
        paths.add(sample)
        const [soft,loud] = pianoLevels[(root-21)/3]
        const level = gain * (layer===5 ? soft : layer===14 ? loud : 1)
        assert.ok(Number.isFinite(level) && level>previous, 'increasing velocity must increase effective level')
        if (v===61 || v===93) assert.ok(level<previous*1.08,'abrupt layer transition')
        previous=level
      }
    }
    assert.equal(paths.size,90)
    for (const sample of paths) assert.ok(fs.statSync(path.join(dir,sample)).isFile())
  },
  'automatic playback needs only local samples and retries failed decodes without installer state': async () => {
    const { PianoAudio } = load('soundbank')
    const original = globalThis.fetch, requests=[]
    const piano = new PianoAudio()
    let attempts=0
    piano.context = {decodeAudioData:async buffer=>{
      assert.ok(Buffer.from(buffer).subarray(0,100).includes('OpusHead'))
      if (++attempts===1) throw new Error('test decoder failure')
      return {length:48000,numberOfChannels:2}
    }}
    try {
      globalThis.fetch = async (name,options)=>{
        assert.deepEqual(options,{mode:'same-origin',redirect:'error'})
        assert.equal(name,'./piano/60-10.ogg')
        requests.push(name)
        return new Response(fs.readFileSync(path.resolve(__dirname,'../prototype/android-tablet-v1/public',name)))
      }
      const notes=[{pitch:60,velocity:72},{pitch:61,velocity:91}]
      await assert.rejects(piano.prepare(notes),/test decoder failure/)
      await Promise.all([piano.prepare(notes),piano.prepare(notes)])
      await piano.prepare(notes)
      assert.equal(requests.length,2)
      assert.equal(attempts,2)
    } finally { globalThis.fetch=original }
  },
  'authored long score preserves every bar and indexes short view windows': () => {
    const started = performance.now()
    const score = parseMusicXml(longXml)
    const attacks = timeline(score), window = new NoteWindow(attacks, false)
    assert.equal(score.measures.length, 144)
    assert.equal(attacks.length, 1152)
    assert.deepEqual(score.measures.slice(-2).map(m=>m.written), [142,143])
    for (const time of [0, 13.1, 63.4, 193.7]) {
      assert.deepEqual(window.between(time, time+4), attacks.filter(note=>note.onset<=time+4 && note.release>time))
    }
    console.log('Long MusicXML parse + timeline + visibility check: '+Math.round(performance.now()-started)+' ms')
  },
  'multi-track MIDI, running status, overlapping voices, velocity zero and pedal': () => {
    const score = parseMidi(midi)
    assert.deepEqual(score.notes.map(n=>[n.pitch,n.start,n.end,n.velocity,n.track,n.channel]),
      [[60,0,240,90,1,0],[64,0,240,72,1,0],[60,240,480,81,1,0]])
    assert.deepEqual(score.pedals,[{at:120,channel:0,value:127},{at:480,channel:0,value:0}])
    assert.deepEqual(score.tempos.map(t=>[t.at,t.microseconds]),[[0,500000],[480,1000000]])
    assert.equal(buildClock(score).secondsAt(960),1.5)
    assert.equal(buildClock(score).positionAt(1.25),840)
    assert.equal(score.measures[0].beats,3)
  },
  'pick-up, two staffs, voice, triplet attacks, repeats, endings, pedal, tempo, tie and key': () => {
    const score = parseMusicXml(xml)
    assert.equal(score.title,'Counterpoint exercise')
    assert.equal(score.composer,'Test author')
    assert.deepEqual(score.measures.map(m=>[m.written,m.start,m.end,m.beats,m.fifths]),
      [[0,0,1,3,2],[1,1,4,3,2],[2,4,7,3,2],[1,7,10,3,2],[3,10,12,2,2]])
    assert.deepEqual(score.notes.filter(n=>n.start===1).map(n=>[n.pitch,n.written.staff,n.written.voice,n.velocity]),
      [[62,1,'1',90],[66,1,'1',90],[50,2,'2',90]])
    assert.equal(score.notes.find(n=>n.pitch===64).start,1+1/3)
    const attacks = score.notes.filter(n=>n.pitch===69)
    assert.deepEqual(attacks.map(n=>[n.start,n.end,n.tied?.map(t=>t.measure)]),[[2,5,[2]],[8,10,undefined],[10,11,undefined]])
    assert.deepEqual(score.pedals.map(p=>[p.at,p.value]),[[1,127],[7,0],[7,0],[7,127],[10,0]])
    assert.equal(score.tempos.find(t=>t.at===1).microseconds,60e6/90)
  },
  'structured D.C. al Fine visit order': () => {
    const score = parseMusicXml(build(bar(1,beginning+pitch('C',4,18)) +
      bar(2,pitch('D',4,18)+'<sound fine="yes"/>') + bar(3,pitch('E',4,18)+'<sound dacapo="yes"/>')))
    assert.deepEqual(score.measures.map(m=>m.written),[0,1,2,0,1])
  },
  'rejected malformed, external entity, unbound structure, SMPTE and truncated MIDI': () => {
    assert.throws(()=>parseMusicXml('<!DOCTYPE score-partwise [<!ENTITY x SYSTEM "file:///test">]><score-partwise/>'),e=>e.code==='unsafeXml')
    assert.throws(()=>parseMusicXml('<score-partwise>'),e=>e.code==='badXml')
    assert.throws(()=>parseMusicXml(build(bar(1,beginning+pitch('C',4,18)+'<direction><direction-type><words>D.C.</words></direction-type></direction>'))),e=>e.code==='xmlStructure')
    assert.throws(()=>parseMidi(midi.subarray(0,-1)),e=>e.code==='badMidi')
    const smpte = Buffer.from(midi); smpte[12] = 0xe7
    assert.throws(()=>parseMidi(smpte),e=>e.code==='midiFormat')
  },
  'sustain changes the audible end without creating a new attack or changing note length': () => {
    const notes = timeline(parseMidi(midi))
    assert.deepEqual(notes.map(n=>[n.pitch,n.onset,n.release,n.audibleEnd]),
      [[60,0,.25,.5],[64,0,.25,.5],[60,.25,.5,.5]])
    assert.deepEqual(new NoteWindow(notes).between(.26,.27).map(n=>n.pitch),[60,64,60])
    assert.deepEqual(new NoteWindow(notes,false).between(.26,.27).map(n=>n.pitch),[60])
  },
  'shared transport schedules ahead, restores sustained notes on seek and clears on stop': async () => {
    let now = 100
    let cleared = 0
    const scheduled = []
    const audio = {
      now:()=>now, prepare:async()=>{}, clear:()=>{cleared++},
      note:(n,at,end,offset)=>{scheduled.push([n.pitch,at,end,offset]);return true},
      click:()=>{}
    }
    const transport = new Transport(parseMidi(midi),audio)
    transport.configure({...transport.options,speed:2,start:.26,end:1.4,loop:false})
    await transport.play()
    try {
      assert.equal(scheduled.length,3)
      assert.deepEqual(scheduled.map(n=>n[0]),[60,64,60])
      assert.ok(scheduled.every(n=>n[1]>=100.05 && n[2]>n[1]))
      assert.ok(Math.abs(scheduled[0][3]-.13)<1e-9)
      now+=.1
      assert.ok(Math.abs(transport.position-.35)<1e-9)
      transport.pause()
      const paused=transport.position
      now+=7
      assert.equal(transport.position,paused)
      transport.stop()
      assert.equal(transport.position,.26)
      assert.ok(cleared>=3)
    } finally { transport.stop() }
  },
  'XML attacks remain separate; MIDI offset groups are bounded and same pitches reattack': () => {
    const base=timeline(parseMidi(midi))[0]
    const notes=[0,.016,.047,.05].map((onset,id)=>({...base,id,onset,pitch:[60,64,67,67][id]}))
    assert.deepEqual(groupAttacks(notes,'musicxml').map(g=>g.notes.length),[1,1,1,1])
    assert.deepEqual(groupAttacks(notes,'midi').map(g=>g.notes.length),[2,1,1])
    assert.equal(noteHand(parseMidi(midi),base,{}),'unassigned')
    assert.equal(noteHand(parseMidi(midi),base,{'1:0':'left'}),'left')
  },
  'loop restarts at A and clears audio before restoring pedal-held notes': async () => {
    let now = 100
    let clears = 0
    const fired = []
    const audio = {
      now:()=>now, prepare:async()=>{}, clear:()=>{clears++},
      note:(note,at,end,offset)=>{fired.push({pitch:note.pitch,at,end,offset});return true},
      click:()=>{}
    }
    const transport = new Transport(parseMidi(midi),audio)
    transport.configure({...transport.options,start:.26,end:.4,loop:true})
    await transport.play()
    try {
      const before = clears
      now += .5
      transport.tick()
      await Promise.resolve()
      assert.ok(clears>before)
      assert.equal(transport.position,.26)
      assert.ok(transport.running)
      const restarted=fired.filter(note=>note.at>100.5).sort((a,b)=>a.pitch-b.pitch)
      assert.deepEqual(restarted.map(note=>note.pitch),[60,60,64])
      assert.ok(restarted.every(note=>note.offset>0 && note.end>note.at))
    } finally { transport.stop() }
  },
  'wait chords require bounded onsets; wrong notes retry and ties do not reattack': () => {
    const notes=timeline(parseMidi(midi))
    const judge=new WaitJudge(notes,'midi')
    judge.reset(0,10)
    assert.equal(judge.press(60,100,10),'ignored')
    assert.equal(judge.press(65,100,11),'wrong')
    assert.equal(judge.press(60,110,12),'partial')
    assert.equal(judge.press(64,290,13),'partial')
    assert.equal(judge.press(60,300,14),'complete')
    assert.equal(judge.target.onset,.25)
    assert.equal(judge.press(60,350,14),'ignored')
    assert.equal(judge.press(60,400,16),'complete')
    assert.equal(judge.target,undefined)
    const score=parseMusicXml(xml)
    const tied=timeline(score).filter(n=>n.pitch===69)
    assert.equal(tied[0].tied.length,1)
    assert.equal(groupAttacks(tied,'musicxml').length,3)
  },
  'real-time repeated notes have distinct slots, extra notes cannot claim matched slots, and expiry records misses': () => {
    const example=timeline(parseMidi(midi))[0]
    const notes=[0,.08,.16,.5].map((onset,id)=>({...example,id,onset,pitch:id===3?65:60}))
    const judge=new PerformanceJudge(notes,1.5)
    judge.reset(0,.8,1)
    assert.equal(judge.press(60,.014,2),'correct')
    assert.equal(judge.press(60,.03,3),'extra')
    assert.equal(judge.press(60,.075,4),'correct')
    assert.equal(judge.press(60,.076,4),'ignored')
    assert.equal(judge.advance(.31).id,2)
    assert.equal(judge.press(62,.49,5),'wrong')
    assert.equal(judge.press(65,.57,6),'correct')
    assert.deepEqual([...judge.marks],[[0,'correct'],[1,'correct'],[2,'missed'],[3,'correct']])
  }
}
module.exports={tests,load,midi,xml,longXml}
if(require.main===module) (async()=>{
  for(const [name,test] of Object.entries(tests)) { await test(); console.log('PASS '+name) }
  console.log(Object.keys(tests).length+' score-practice test groups pass')
})().catch(error=>{ console.error(error); process.exitCode=1 })
