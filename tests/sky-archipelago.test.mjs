import assert from 'node:assert/strict'
import test from 'node:test'
import { skyCloudBanks, skyShelves, floatingBackdrops } from '../src/world/scenery.ts'
import { worldLayout } from '../src/world/layout.ts'

const three = ['broken-west-crown', 'southern-double-root', 'upper-south-east-terrace']
const majors = skyShelves.filter(island => three.includes(island.id))

test('the expanded horizon has dissimilar shelves above and below the camera, across unfilled bearings', () => {
  assert.equal(majors.length, 3)
  assert.equal(new Set(majors.map(island => island.profile)).size, 3)
  assert.equal(new Set(skyShelves.map(island => island.id)).size, skyShelves.length)
  const [x, y, z] = worldLayout.spawn.position
  const bearings = majors.map(({position:[px,,pz]}) => (Math.atan2(px-x,z-pz)*180/Math.PI+360)%360)
  assert.ok(bearings.some(a => a > 120 && a < 200))
  assert.ok(bearings.some(a => a > 260 && a < 315))
  assert.ok(bearings.some(a => a > 95 && a < 145))
  assert.ok(majors.some(island => island.position[1] < y - 4))
  assert.ok(majors.some(island => island.position[1] > y + 13))
  assert.ok(skyShelves.some(island => Math.abs(island.position[1] - y - 1.65) < .3))
  assert.equal(skyShelves.filter(island => island.detail === 'fragment').length, 4)
  assert.equal(skyCloudBanks.length, 8)
})

test('every scenic shelf is separated from the playable footprint and compass data excludes shards', () => {
  for (const island of skyShelves) {
    const [x,,z] = island.position, wide = Math.max(...island.radii)*1.25
    assert.ok(worldLayout.walkables.every(floor =>
      Math.abs(floor.center[0]-x) > floor.size[0]/2+wide ||
      Math.abs(floor.center[2]-z) > floor.size[2]/2+wide), island.id)
    assert.ok(worldLayout.landmarks.every(landmark => landmark.id !== island.id))
  }
  assert.deepEqual(floatingBackdrops, skyShelves.filter(island => island.detail !== 'fragment').map(island => island.position))
  assert.equal(skyShelves.reduce((sum,island) => sum+island.falls,0), 10)
  assert.equal(worldLayout.landmarks.filter(landmark => landmark.kind === 'city-table').length, 1)
})
