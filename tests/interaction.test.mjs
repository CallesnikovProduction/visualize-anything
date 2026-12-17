import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cityInformationAnchor, SpatialInteraction } from '../src/interaction/SpatialInteraction.ts'
import { Recovery } from '../src/application/Recovery.ts'
import { EntryTransition } from '../src/application/EntryTransition.ts'
import { isAcquisitionWarp } from '../src/engine/input/DesktopInput.ts'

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

test('authored west altar is the only city and is inaccessible from the old north axis', async () => {
  const { worldLayout } = await import('../src/world/layout.ts')
  const { worldRegionLookup } = await import('../src/world/region.ts')
  const tables = worldLayout.landmarks.filter(mark => mark.kind === 'city-table')
  assert.equal(tables.length,1)
  const table = tables[0]
  assert.ok(table.position[0] < -12)
  const at = worldRegionLookup(worldLayout)
  assert.equal(at(worldLayout.spawn.position),'Прибытие')
  assert.equal(at([0, 1.65, -8.15]),'Затопленные руины')
  assert.equal(at(table.position),'AI City Sanctuary')
  const altar = new SpatialInteraction([cityInformationAnchor(table)], [...worldLayout.obstacles,...worldLayout.walkables])
  const [x,,z] = table.position
  assert.equal(altar.resolve([x+2.3,2.13,z],Math.PI / 2,0)?.id,'city-table')
  assert.equal(altar.resolve([x+2.3,2.13,z],0,0),undefined)
  assert.equal(altar.resolve([0,2.13,-11.85],0,0),undefined)
})


test('initial entry swaps once in full darkness and reveals without overshooting', () => {
  const entry = new EntryTransition()
  let swaps = 0
  const update = dt => entry.advance(dt, () => { assert.equal(entry.opacity,1); swaps += 1 })
  assert.equal(entry.active,false)
  entry.start()
  update(.1)
  assert.ok(entry.opacity > 0 && entry.opacity < 1)
  update(.17)
  assert.equal(swaps,1)
  assert.equal(entry.opacity,1)
  update(.18)
  assert.ok(entry.opacity > 0 && entry.opacity < 1)
  update(.29)
  assert.equal(entry.active,false)
  assert.equal(entry.opacity,0)
  entry.start()
  entry.cancel()
  update(1.27)
  assert.equal(swaps,1)
})


test('half-viewport pointer-lock recenter is detected without swallowing ordinary input', () => {
  assert.equal(isAcquisitionWarp(-290,0,580,395),true)
  assert.equal(isAcquisitionWarp(0,-219,640,440),true)
  assert.equal(isAcquisitionWarp(-11,.25,580,395),false)
  assert.equal(isAcquisitionWarp(-732,0,640,440),false)
  assert.equal(isAcquisitionWarp(0,0,580,395),false)
  // Trusted sample observed on off-center entry and map-return clicks in Chromium.
  assert.equal(isAcquisitionWarp(-194,-342,680,465,194,342),true)
  assert.equal(isAcquisitionWarp(-592,-45,680,465,592,45),true)
  assert.equal(isAcquisitionWarp(-592,-19,680,465,592,45),false)
  assert.equal(isAcquisitionWarp(-12,-8,680,465,12,8),false)
})
