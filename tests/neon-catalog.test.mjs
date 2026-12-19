import { test } from 'node:test'
import assert from 'node:assert/strict'
import { neonAsset, neonBlockColor, neonCatalog, placeNeonBlocks } from '../src/visualization/neon-city/cityCatalog.ts'

test('neon catalog has 35 architectural silhouettes and four buildable ornaments',()=>{
  assert.equal(new Set(neonCatalog.map(asset=>asset.id)).size,39)
  for(const [category,count] of [['house',15],['tower',10],['home',10],['landscape',4]]){
    const assets=neonCatalog.filter(asset=>asset.category===category)
    assert.equal(assets.length,count,category)
    // Structure only: window textures and palette variants cannot satisfy the count.
    const structures=assets.map(asset=>JSON.stringify(asset.blocks
      .filter(b=>b.w*b.h*b.d>.004&&b.material!=='light')
      .map(({x,y,z,w,h,d})=>[x,y,z,w,h,d])))
    assert.equal(new Set(structures).size,count,category)
  }
  for(const id of ['well','pond','tree','lantern']) assert.equal(neonAsset(id)?.category,'landscape')
})

test('shared voxels have valid bounds, independent scale and deterministic quarter turns',()=>{
  for (const asset of neonCatalog) {
    for(const orientation of [0,1,2,3]){
      const lot={width:3,depth:2,floors:7,orientation}
      const placed=placeNeonBlocks(asset.id,lot)
      assert.equal(placed.length,asset.blocks.length,asset.id)
      assert.deepEqual(placeNeonBlocks(asset.id,lot),placed)
      for(const {x,y,z,w,h,d,material} of placed){
        assert.ok([x,y,z,w,h,d].every(Number.isFinite)&&y>=0&&w>0&&h>0&&d>0,asset.id)
        assert.match(neonBlockColor('violet',material),/^#[a-f0-9]{6}$/i)
      }
    }
  }
  const opts={width:3,depth:2,floors:6}
  const a=placeNeonBlocks('house-03',{...opts,orientation:0})
  const b=placeNeonBlocks('house-03',{...opts,orientation:1})
  assert.deepEqual(b,a.map(p=>({...p,x:p.z,z:-p.x,w:p.d,d:p.w})))
  assert.deepEqual(placeNeonBlocks('unrecognized',{...opts,orientation:0}),[])
})
