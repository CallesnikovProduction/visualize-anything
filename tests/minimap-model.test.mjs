import assert from 'node:assert/strict'
import test from 'node:test'
import { cityInformationAnchor } from '../src/interaction/SpatialInteraction.ts'
import { mapHeading, projectWithin, projectWorld, unprojectMap } from '../src/minimap/MapProjection.ts'
import { buildMinimapModel } from '../src/minimap/MinimapModel.ts'
import { plazaSections, worldLayout } from '../src/world/layout.ts'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`)
const compare = (a, b) => a.forEach((n, i) => near(n, b[i]))
const table = worldLayout.landmarks.find(landmark => landmark.id === 'city-table')
const map = buildMinimapModel(worldLayout, plazaSections, [cityInformationAnchor(table)])

test('world north is −Z and camera yaw turns toward west, in agreement with the compass', () => {
  assert.equal(mapHeading(0), 0)
  assert.equal(mapHeading(Math.PI / 2), 270)
  assert.equal(mapHeading(-Math.PI / 2), 90)
  assert.equal(mapHeading(Math.PI), 180)
  assert.equal(mapHeading(-2 * Math.PI), 0)
  near(mapHeading(-.001), .001 * 180 / Math.PI)
  near(mapHeading(.001), 360 - .001 * 180 / Math.PI)
  const north = { center: [2, 3], origin: [60, 50], pixelsPerMeter: 2, angle: 0 }
  compare(projectWorld([2, 1], north), [60, 46])
  compare(projectWorld([4, 3], north), [64, 50])
  const forward = { ...north, angle: Math.PI / 2 }
  compare(projectWorld([0, 3], forward), [60, 46])
  compare(projectWorld([2, 1], forward), [64, 50])
})

test('projection round-trips through offset canvas, heading, and zoom; directional edge uses the same projection', () => {
  const view = { center: [-5.4, 11.2], origin: [91, 82], pixelsPerMeter: 13.3, angle: 5.877 }
  for (const position of [[0, 0], [5, -8], [-7.6, 10.9], [15.7, 30.2]]) {
    compare(unprojectMap(projectWorld(position, view), view), position)
  }
  const inside = projectWithin(view.center, view, 30)
  assert.equal(inside.outside, false)
  compare(inside.point, view.origin)
  const p = [3, -4], full = projectWorld(p, view), edge = projectWithin(p, view, 30)
  assert.equal(edge.outside, true)
  const dx = edge.point[0] - 91, dy = edge.point[1] - 82
  near(Math.hypot(dx, dy), 30)
  near(dx / dy, (full[0] - 91) / (full[1] - 82))
})

test('the projected pond is exactly the rendered shoreline, including clipped shallow shelves', () => {
  const wet = map.shapes.filter(shape => shape.kind === 'water')
  assert.equal(wet.length, plazaSections.length)
  for (const [i, section] of plazaSections.entries()) {
    const { west, east, z0, z1 } = section
    assert.deepEqual(wet[i].polygon, [[west, z0], [east, z0], [east, z1], [west, z1]])
    for (const shape of map.shapes.filter(shape => shape.id.startsWith(`water-${i}-shallow-`))) {
      for (const [x, z] of shape.polygon) {
        assert.ok(x >= west - 1e-9 && x <= east + 1e-9 && z >= z0 - 1e-9 && z <= z1 + 1e-9)
      }
      assert.equal(shape.levelId, 'basin')
    }
  }
  for (const id of ['extension-east-overlook', 'extension-north-terrace', 'hero-pillar-west', 'canopy']) {
    assert.ok(map.shapes.some(shape => shape.id === id), `Missing authored shape ${id}`)
  }
  compare([map.bounds.minX, map.bounds.maxX, map.bounds.minZ, map.bounds.maxZ], [-23.55, 13.1, -14.8, 12.6])
})

test('points of interest come from the exact physical map and real registered game anchors', () => {
  const city = map.pois.find(poi => poi.kind === 'station')
  assert.equal(map.pois.filter(poi => poi.kind === 'station').length, 1)
  assert.equal(city.id, table.id)
  assert.deepEqual(city.position, table.position)
  assert.equal(city.levelId, 'sanctuary')
  assert.ok(city.position[0] < -17)
  const portal = map.pois.find(poi => poi.kind === 'portal')
  assert.deepEqual(portal.position, worldLayout.landmarks.find(landmark => landmark.id === 'arcane-portal').position)
  assert.deepEqual(map.pois.find(poi => poi.kind === 'spawn').position, worldLayout.spawn.position)
  assert.ok(map.pois.every(poi => !poi.id.includes('reserve') && poi.kind !== 'transition'))
  const noInteraction = buildMinimapModel(worldLayout, plazaSections, [])
  assert.ok(noInteraction.pois.every(poi => poi.id !== table.id))
})

test('vertical zones follow the connected route, preserve ground truth, and reject invalid destinations', () => {
  const samples = [
    [worldLayout.spawn.position, 'plaza'],
    [[0, -.34, 0], 'basin'],
    [[-9.5, .16, 3], 'sanctuary'],
    [[-10.1, .32, 3], 'sanctuary'],
    [[-10.7, .48, 3], 'sanctuary'],
    [[-14, .48, 3], 'sanctuary'],
    [[3.3, .32, -12.6], 'terraces'],
  ]
  for (const [[x, y, z], id] of samples) {
    assert.equal(map.levelAt([x, y, z])?.id, id)
    const surface = map.surfaceAt([x, z])
    assert.equal(surface?.level.id, id)
    near(surface.position[1], y)
  }
  assert.equal(new Set(map.levels.map(level => level.islandId)).size, 1)
  const plaza = map.levels.find(level => level.id === 'plaza')
  assert.deepEqual(plaza.connectedTo, ['basin', 'sanctuary', 'terraces'])
  for (const id of plaza.connectedTo) assert.ok(map.levels.find(level => level.id === id).connectedTo.includes(plaza.id))
  assert.equal(map.surfaceAt([table.position[0], table.position[2]]), undefined, 'Solid table is not a custom destination')
  assert.equal(map.surfaceAt([-7.7, 2.2]), undefined, 'The ancient tree trunk is not a destination')
  assert.equal(map.surfaceAt([20, 20]), undefined)
  assert.equal(map.levelAt([0, -2, 0]), undefined, 'Falling below the structure cannot select an overhead floor')
})

test('a separate overhead section does not take over the level of the floor below', () => {
  const higher = { id: 'extension-north-higher', center: [0, 2.5, 10], size: [4, 1, 4] }
  const augmented = { ...worldLayout, walkables: [...worldLayout.walkables, higher] }
  const layered = buildMinimapModel(augmented, plazaSections, [cityInformationAnchor(table)])
  assert.equal(layered.levelAt([0, 0, 10])?.id, 'plaza')
  assert.equal(layered.levelAt([0, 2.5, 10])?.id, 'plaza')
  assert.equal(layered.levelAt([0, 3, 10])?.id, 'terraces')
  assert.equal(layered.shapes.find(shape => shape.id === higher.id).levelId, 'terraces')
  // This is a fabricated test fixture, not additional geometry in the shipped island.
  assert.equal(map.shapes.some(shape => shape.id === higher.id), false)
})
