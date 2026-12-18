import assert from 'node:assert/strict'
import test from 'node:test'
import { distanceToShore, planFlagstones } from '../src/world/art/flagstonePlan.ts'
import { plazaSections, worldLayout } from '../src/world/layout.ts'

test('irregular seeded paving stays inside the authoritative support and tenable relief', () => {
  const arrival = worldLayout.walkables.find(box => box.id === 'arrival')
  const tiles = planFlagstones(arrival, plazaSections, 710)
  assert.deepEqual(tiles, planFlagstones(arrival, plazaSections, 710))
  assert.notDeepEqual(tiles, planFlagstones(arrival, plazaSections, 711))
  assert.ok(tiles.length > 70)
  assert.ok(new Set(tiles.map(tile => tile.size[0].toFixed(2))).size > 20)
  for (const tile of tiles) {
    assert.ok(tile.relief >= -.017 && tile.relief <= .011)
    const [x, , z] = arrival.center, [w, , d] = arrival.size
    let winding = 0
    for (const [i, [px,pz]] of tile.outline.entries()) {
      assert.ok(Math.abs(px - x) <= w / 2 && Math.abs(pz - z) <= d / 2)
      const [qx,qz] = tile.outline[(i + 1) % tile.outline.length]
      winding += px * qz - pz * qx
    }
    assert.ok(winding > 0)
  }
})

test('wet weathering follows the real shoreline and does not stipple the whole plaza with puddles', () => {
  const arrival = worldLayout.walkables.find(box => box.id === 'arrival')
  const near = planFlagstones(arrival, plazaSections, 710)
  const first = near.filter(tile => tile.center[1] < 8)
  const last = near.filter(tile => tile.center[1] > 11)
  const mean = list => list.reduce((sum, tile) => sum + tile.humidity, 0) / list.length
  assert.ok(mean(first) > mean(last) + .20)
  assert.ok(first.some(tile => tile.puddle > 0))
  assert.ok(last.every(tile => tile.puddle === 0))
  assert.equal(distanceToShore([0, 6.8], plazaSections), 0)
  assert.equal(distanceToShore([0, 7.8], plazaSections), 1)
})
