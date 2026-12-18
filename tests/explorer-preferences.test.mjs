import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ExplorerPreferenceStore } from '../src/application/ExplorerPreferences.ts'
import { defaultMapPreferences } from '../src/minimap/MinimapPreferences.ts'

const initial={atmosphere:'twilight',quality:'balanced',minimap:defaultMapPreferences}

test('a fresh island opens in twilight, preserving deliberate daylight and quality', () => {
  const backend=new Map()
  const store=new ExplorerPreferenceStore(()=>({getItem:key=>backend.get(key),setItem:(key,value)=>backend.set(key,value)}))
  assert.deepEqual(store.load(),initial)
  const deliberate={atmosphere:'daylight',quality:'high',minimap:{...defaultMapPreferences,enabled:false,size:'large',orientation:'heading',zoom:2.2,opacity:.52,categories:['station','target'],labels:false,autoCenter:false}}
  store.save(deliberate)
  assert.deepEqual(store.load(),deliberate)
  for(const atmosphere of ['sunset','night']) {
    const selected={...deliberate,atmosphere}; store.save(selected); assert.deepEqual(store.load(),selected)
  }
  backend.set('visualize-anything.preferences.1','{"atmosphere":"daylight","quality":"low"}')
  assert.deepEqual(store.load(),{...initial,atmosphere:'daylight',quality:'low'})
  backend.set('visualize-anything.preferences.1','{"atmosphere":"glare","quality":"fast"}')
  assert.deepEqual(store.load(),initial)
})

test('unavailable or malformed storage cannot prevent opening the island', () => {
  const blocked=new ExplorerPreferenceStore(()=>{throw Error('denied')})
  assert.doesNotThrow(()=>blocked.save({...initial,atmosphere:'daylight',quality:'low'}))
  assert.deepEqual(blocked.load(),initial)
  const malformed=new ExplorerPreferenceStore(()=>({getItem:()=>'{',setItem:()=>{}}))
  assert.deepEqual(malformed.load(),initial)
})
