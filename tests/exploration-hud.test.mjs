import test from 'node:test'
import assert from 'node:assert/strict'
import { ExplorationHudState } from '../src/application/ExplorationHudState.ts'

test('hide HUD is reversible and independent of discovering movement',()=>{
  const state=new ExplorationHudState()
  state.setHidden(true)
  assert.equal(state.hidden,true)
  assert.equal(state.tipsDismissed,false)
  for(let i=0;i<=6;i++)state.observe([i,0,0])
  assert.equal(state.tipsDismissed,true)
  state.setHidden(false)
  assert.equal(state.hidden,false)
  assert.equal(state.tipsDismissed,true)
})

test('menu gaps, long teleports and vertical camera action do not count as learning travel',()=>{
  const state=new ExplorationHudState()
  state.observe([0,0,0])
  state.observe([0,20,0])
  state.observe([60,0,0])
  state.interrupt()
  state.observe([40,0,5])
  state.observe([41,0,5])
  assert.equal(state.tipsDismissed,false)
})
