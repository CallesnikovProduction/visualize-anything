import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { neonCatalog, placeNeonBlocks } from '../src/visualization/neon-city/cityCatalog.ts'
import { starterCity } from '../src/visualization/neon-city/cityStarter.ts'
import { EMPTY_CITY, footprint, validateCityPlan } from '../src/visualization/neon-city/CityStudioModel.ts'
import { PublishedCityHologram, fitPublishedCity } from '../src/visualization/neon-city/PublishedCityHologram.ts'

test('all catalog variants stay within their rotated lots at every dimension and the ends of floor range', () => {
  for (const asset of neonCatalog) for (const width of [1,2,3]) for (const depth of [1,2,3]) {
    for (const orientation of [0,1,2,3]) for (const floors of [1,8]) {
      const design = { width, depth, floors, orientation }
      const [x,z] = footprint(design), blocks = placeNeonBlocks(asset.id, design)
      assert.ok(blocks.length > 0, asset.id)
      for (const block of blocks) {
        assert.ok(Math.abs(block.x) + block.w / 2 <= x / 2 + 1e-8, asset.id + ' exits x')
        assert.ok(Math.abs(block.z) + block.d / 2 <= z / 2 + 1e-8, asset.id + ' exits z')
        assert.ok([block.x,block.y,block.z,block.w,block.h,block.d].every(Number.isFinite), asset.id)
      }
    }
  }
})

test('published world uses real instanced box transforms from the complete catalog and fits altar dimensions', () => {
  const plan = starterCity()
  assert.ok(validateCityPlan(plan,new Map(neonCatalog.map(asset=>[asset.id,asset]))))
  const objects = new T.Group(), projection = new PublishedCityHologram(plan,1)
  objects.add(projection.root)
  const expected = fitPublishedCity(plan), status = projection.diagnostics()
  assert.equal(status.mode,'published')
  assert.equal(status.attached,true)
  assert.equal(status.lotCount,plan.lots.length)
  assert.equal(status.blockCount,expected.shapes.reduce((count,row)=>count+row.blocks.length,0))
  assert.equal(status.batchCount,2)
  const bounds = new T.Box3().setFromObject(projection.root)
  assert.ok(bounds.min.x >= -2.45/2-1e-5 && bounds.max.x <= 2.45/2+1e-5)
  assert.ok(bounds.min.z >= -1.62/2-1e-5 && bounds.max.z <= 1.62/2+1e-5)
  assert.ok(bounds.max.y <= 1.65+.045+1e-5)
  const batches = projection.root.children.filter(part=>part.isInstancedMesh)
  assert.equal(batches.length,2)
  let geometryDisposes = 0, instanceDisposes = 0, materialDisposes = 0
  batches[0].geometry.addEventListener('dispose',()=>geometryDisposes++)
  for (const batch of batches) {
    batch.addEventListener('dispose',()=>instanceDisposes++)
    batch.material.addEventListener('dispose',()=>materialDisposes++)
  }
  projection.dispose()
  assert.equal(objects.children.length,0)
  assert.deepEqual([geometryDisposes,instanceDisposes,materialDisposes],[1,2,2])
})

test('real instance fingerprint responds to authored appearance and dimensions; an approved empty town is not a demo', () => {
  const plan = starterCity()
  const changed = { lots: plan.lots.map((lot,index) => index ? lot : { ...lot, floors: 2, palette:'amber',emission:9 }) }
  const projections = [new PublishedCityHologram(plan,1),new PublishedCityHologram(changed,2),new PublishedCityHologram(EMPTY_CITY,3)]
  try {
    assert.notEqual(projections[0].diagnostics().signature,projections[1].diagnostics().signature)
    assert.equal(projections[0].diagnostics().blockCount,projections[1].diagnostics().blockCount)
    assert.deepEqual(projections[2].diagnostics(),{
      mode:'published',revision:3,lotCount:0,blockCount:0,batchCount:0,signature:'811c9dc5',attached:false,
    })
  } finally { for (const projection of projections) projection.dispose() }
})
