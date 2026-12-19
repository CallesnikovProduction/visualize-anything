import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demoAgents, defaultHologramPreferences, setHologramVisible, sanitizeHologramPreferences, HologramPreferenceStore } from '../src/interface/agents/HologramPreferences.ts'
import { projectHologram } from '../src/interface/agents/HologramGeometry.ts'

test('hologram preferences recover safely from unsupported settings',()=>{
  const prefs=sanitizeHologramPreferences({selected:'navigator',visible:['made-up','analyst','analyst','maker'],palette:'xx',style:'solid',motion:'no',yaw:NaN,zoom:999})
  assert.deepEqual(prefs,{selected:'analyst',visible:['analyst','maker'],palette:'violet',style:'solid',motion:false,yaw:-18,zoom:1.45})
  assert.deepEqual(sanitizeHologramPreferences({visible:[]}),defaultHologramPreferences())
  assert.equal(sanitizeHologramPreferences({yaw:-510}).yaw,-150)
})
test('visibility keeps one selected demo agent and restoring an agent does not duplicate it',()=>{
  let prefs=defaultHologramPreferences()
  for(const id of ['navigator','analyst','maker'])prefs=setHologramVisible(prefs,id,false)
  assert.equal(prefs.selected,'reviewer')
  assert.deepEqual(prefs.visible,['reviewer'])
  assert.strictEqual(setHologramVisible(prefs,'reviewer',false),prefs)
  prefs=setHologramVisible(prefs,'navigator',true)
  prefs=setHologramVisible(prefs,'navigator',true)
  assert.deepEqual(prefs.visible,['navigator','reviewer'])
  assert.equal(prefs.selected,'reviewer')
})
test('values round-trip through optional local storage; denial does not throw',()=>{
  const data=new Map()
  const store=new HologramPreferenceStore(()=>({getItem:key=>data.get(key)??null,setItem:(key,v)=>data.set(key,v)}))
  const prefs=sanitizeHologramPreferences({selected:'analyst',visible:['analyst','maker'],palette:'amber',style:'solid',motion:true,yaw:45,zoom:1.16})
  store.save(prefs);assert.deepEqual(store.load(),prefs)
  const denied=new HologramPreferenceStore(()=>{throw Error('Storage disabled')})
  assert.deepEqual(denied.load(),defaultHologramPreferences())
  assert.doesNotThrow(()=>denied.save(prefs))
})
test('each agent is genuinely projected from distinct finite geometry and remains visible edge-on',()=>{
  const meshKeys=new Set()
  for(const {id} of demoAgents){
    const baseline=projectHologram(id,0,1)
    const lateral=projectHologram(id,90,1)
    const close=projectHologram(id,90,1.3)
    const coordinates=lateral.faces.flatMap(face=>face.points.split(' ').map(p=>p.split(',').map(Number)))
    assert.ok(coordinates.every(c=>c.every(Number.isFinite)))
    assert.ok(baseline.faces.filter(face=>face.tone==='trim').length>24)
    assert.ok(baseline.paths.length>=2)
    assert.deepEqual(baseline.emitter,projectHologram('navigator',0,1).emitter)
    assert.notDeepEqual(baseline.emitter,lateral.emitter)
    assert.ok(baseline.emitter.some(face=>face.tone==='plinth'))
    assert.ok(Math.max(...coordinates.map(c=>c[0]))-Math.min(...coordinates.map(c=>c[0]))>35)
    assert.notDeepEqual(lateral,close)
    assert.notDeepEqual(lateral,baseline)
    assert.deepEqual(lateral,projectHologram(id,90,1))
    meshKeys.add(JSON.stringify(baseline.faces))
  }
  assert.equal(meshKeys.size,demoAgents.length)
})

test('all projected constructions stay inside the station when spinning at the zoom limits',()=>{
  for(const {id} of demoAgents) for(const zoom of [.72,1.45]) for(let yaw=0;yaw<360;yaw+=10){
    const geometry=projectHologram(id,yaw,zoom)
    const points=[...geometry.faces.map(f=>f.points),...geometry.accents,...geometry.paths]
      .flatMap(item=>item.split(' ').map(value=>value.split(',').map(Number)))
    assert.ok(points.every(([x,y])=>x>=6&&x<=354&&y>=10&&y<=255),`${id} at ${yaw}°, zoom=${zoom}`)
    assert.deepEqual(geometry.emitter,projectHologram(id,yaw,1).emitter)
  }
})

test('the stationary emitter clears the visible floor aperture across its full orbit',()=>{
  for(let yaw=0;yaw<360;yaw+=2){
    const geometry=projectHologram('navigator',yaw,1.45)
    const points=geometry.emitter.flatMap(face=>face.points.split(' ').map(value=>value.split(',').map(Number)))
    assert.ok(points.length>32)
    assert.ok(points.every(([x,y])=>x>=6&&x<=354&&y>=10&&y<=255),`emitter at ${yaw}°`)
    assert.deepEqual(geometry.emitter,projectHologram('maker',yaw,.72).emitter)
  }
})
