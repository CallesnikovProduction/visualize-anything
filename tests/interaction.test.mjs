import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cityInformationAnchor, SpatialInteraction } from '../src/interaction/SpatialInteraction.ts'
import { Recovery } from '../src/application/Recovery.ts'

const anchor = cityInformationAnchor({id: 'city-table', kind: 'city-table', position: [0, 1.54, -3], size: [3.4, 1.06, 2.35]})
const eye = [0, 2.1, 0]
test('look ray selects table only in reach and along visual direction', () => {
  const s = new SpatialInteraction([anchor], [])
  assert.equal(s.resolve(eye,0,0)?.id,'city-table')
  assert.equal(s.resolve(eye,Math.PI * .52,0),undefined)
  assert.equal(s.resolve([0,2.1,6],0,0),undefined)
  assert.equal(s.resolve(eye,0,1),undefined)
})
test('walls occlude information without table self-occluding its interaction proxy', () => {
  const wall = {id:'wall',center:[0,1.5,-.8],size:[5,3,.16]}
  assert.equal(new SpatialInteraction([anchor],[wall]).resolve(eye,0,0),undefined)
  const self = {id:'city-table',center:[0,1,-2],size:[4,3,1]}
  assert.equal(new SpatialInteraction([anchor],[self]).resolve(eye,0,0)?.id,'city-table')
})
test('recovery state serializes falls, teleports at blackout and resets fade', () => {
  const r = new Recovery()
  let resets=0
  r.start(); r.start()
  r.update(.17,()=>resets++)
  assert.ok(r.opacity > 0 && r.opacity < 1)
  assert.equal(resets,0)
  r.update(.18,()=>resets++)
  assert.equal(r.opacity,1)
  assert.equal(resets,1)
  r.start()
  r.update(.33,()=>resets++)
  assert.equal(r.opacity,0)
  assert.equal(r.active,false)
  assert.equal(resets,1)
})
