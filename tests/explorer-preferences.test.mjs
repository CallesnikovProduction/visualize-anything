import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ExplorerPreferenceStore } from '../src/application/ExplorerPreferences.ts'

test('a fresh island opens in twilight, preserving deliberate daylight and quality', () => {
  const backend=new Map()
  const store=new ExplorerPreferenceStore(()=>({getItem:key=>backend.get(key),setItem:(key,value)=>backend.set(key,value)}))
  assert.deepEqual(store.load(),{atmosphere:'twilight',quality:'balanced'})
  store.save({atmosphere:'daylight',quality:'high'})
  assert.deepEqual(store.load(),{atmosphere:'daylight',quality:'high'})
  backend.set('visualize-anything.preferences.1','{"atmosphere":"glare","quality":"fast"}')
  assert.deepEqual(store.load(),{atmosphere:'twilight',quality:'balanced'})
})

test('unavailable or malformed storage cannot prevent opening the island', () => {
  const blocked=new ExplorerPreferenceStore(()=>{throw Error('denied')})
  assert.doesNotThrow(()=>blocked.save({atmosphere:'daylight',quality:'low'}))
  assert.deepEqual(blocked.load(),{atmosphere:'twilight',quality:'balanced'})
  const malformed=new ExplorerPreferenceStore(()=>({getItem:()=>'{',setItem:()=>{}}))
  assert.deepEqual(malformed.load(),{atmosphere:'twilight',quality:'balanced'})
})
