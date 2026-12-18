import type { BoxSpec, Vec3, WorldLayout } from '../core/contracts'
import type { InformationAnchor } from '../interaction/SpatialInteraction'
import type { PlazaSection } from '../world/layout'
import type { MapBounds, MapCategory, MapLevel, MapModel, MapPoi, MapPoint, MapShape } from './contracts'

const EPSILON = 1e-5
const ISLAND_ID = 'ruin-island'
// Matches the existing player step height; jumps are not needed to link these zones.
const MAX_LINK_RISE = .23
const levelLabels = {
  plaza: 'Площадь руин',
  basin: 'Затопленный бассейн',
  sanctuary: 'Западное святилище',
  terraces: 'Северные террасы',
} as const
type LevelId = keyof typeof levelLabels
type Floor = { bounds: MapBounds; top: number; levelId: LevelId }
type Blocker = { bounds: MapBounds; bottom: number; top: number }

const boundsOf = ({ center: [x, , z], size: [w, , d] }: BoxSpec): MapBounds => ({
  minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2,
})
const contains = (bounds: MapBounds, x: number, z: number) =>
  x >= bounds.minX - EPSILON && x <= bounds.maxX + EPSILON &&
  z >= bounds.minZ - EPSILON && z <= bounds.maxZ + EPSILON

function rect(id: string, kind: MapShape['kind'], { minX, minZ, maxX, maxZ }: MapBounds, levelId?: LevelId): MapShape {
  return { id, kind, levelId, polygon: [[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]] }
}

function intersection(a: MapBounds, b: MapBounds): MapBounds | undefined {
  const minX = Math.max(a.minX, b.minX), minZ = Math.max(a.minZ, b.minZ)
  const maxX = Math.min(a.maxX, b.maxX), maxZ = Math.min(a.maxZ, b.maxZ)
  return maxX - minX > EPSILON && maxZ - minZ > EPSILON ? { minX, maxX, minZ, maxZ } : undefined
}

function floorLevel(id: string): LevelId {
  if (id.startsWith('pool-') || id.startsWith('plaza-ledge-')) return 'basin'
  if (id.startsWith('sanctuary') || id.startsWith('shrine-step-')) return 'sanctuary'
  if (id.startsWith('extension-north-')) return 'terraces'
  return 'plaza'
}

function floorKind(id: string, levelId: LevelId): MapShape['kind'] {
  if (levelId === 'sanctuary' || levelId === 'terraces' || id === 'north-ruin-apron' || id.startsWith('bank-') ||
      id === 'extension-east-promenade' || id === 'extension-east-return') return 'path'
  return 'land'
}

/** Adjacent authored top surfaces share an edge or overlap; corner contact alone is not a path. */
function neighbors(a: Floor, b: Floor): boolean {
  if (Math.abs(a.top - b.top) > MAX_LINK_RISE + EPSILON) return false
  const x = Math.min(a.bounds.maxX, b.bounds.maxX) - Math.max(a.bounds.minX, b.bounds.minX)
  const z = Math.min(a.bounds.maxZ, b.bounds.maxZ) - Math.max(a.bounds.minZ, b.bounds.minZ)
  return x >= -EPSILON && z >= -EPSILON && (x > EPSILON || z > EPSILON)
}

const namedLandmarks: Readonly<Record<string, { kind: MapCategory; label: string; priority: number }>> = {
  portal: { kind: 'portal', label: 'Арка затопленных руин', priority: 90 },
  shrine: { kind: 'landmark', label: 'Святилище', priority: 55 },
  tree: { kind: 'landmark', label: 'Древнее дерево', priority: 42 },
  water: { kind: 'landmark', label: 'Затопленный бассейн', priority: 30 },
}

/** Build cartography from existing world surfaces and actual play-mode registrations. */
export function buildMinimapModel(layout: WorldLayout, sections: readonly PlazaSection[], anchors: readonly InformationAnchor[]): MapModel {
  const floors: Floor[] = layout.walkables.map(box => ({
    bounds: boundsOf(box), top: box.center[1] + box.size[1] / 2, levelId: floorLevel(box.id),
  }))
  const blockers: Blocker[] = layout.obstacles.map(box => ({
    bounds: boundsOf(box), bottom: box.center[1] - box.size[1] / 2, top: box.center[1] + box.size[1] / 2,
  }))
  const orderedFloors = [...floors].sort((a, b) => b.top - a.top)
  const usedLevels = new Set(floors.map(floor => floor.levelId))
  const connections = new Map<LevelId, Set<LevelId>>()
  for (let i = 0; i < floors.length; i++) {
    const a = floors[i]
    for (let j = i + 1; j < floors.length; j++) {
      const b = floors[j]
      if (a.levelId === b.levelId || !neighbors(a, b)) continue
      if (!connections.has(a.levelId)) connections.set(a.levelId, new Set())
      if (!connections.has(b.levelId)) connections.set(b.levelId, new Set())
      connections.get(a.levelId)!.add(b.levelId)
      connections.get(b.levelId)!.add(a.levelId)
    }
  }
  const levels: MapLevel[] = [...usedLevels].map(id => ({
    id, islandId: ISLAND_ID, label: levelLabels[id], connectedTo: [...(connections.get(id) ?? [])].sort(),
  }))
  const byId = new Map(levels.map(level => [level.id, level]))

  function supportingAt([x, y, z]: Vec3): Floor | undefined {
    // Choose the top walkable beneath the feet, not an unrelated floor overhead.
    return orderedFloors.find(floor => floor.top <= y + .04 && contains(floor.bounds, x, z))
  }

  function levelAt(position: Vec3): MapLevel | undefined {
    const floor = supportingAt(position)
    return floor && byId.get(floor.levelId)
  }

  function surfaceAt([x, z]: MapPoint): { position: Vec3; level: MapLevel } | undefined {
    const floor = orderedFloors.find(f => contains(f.bounds, x, z))
    if (!floor) return
    if (blockers.some(b => b.bottom < floor.top + 1.65 && b.top > floor.top + EPSILON && contains(b.bounds, x, z))) return
    const level = byId.get(floor.levelId)
    if (level) return { position: [x, floor.top, z], level }
  }

  const shapes: MapShape[] = []
  for (const [i, box] of layout.walkables.entries()) {
    const floor = floors[i]
    if (floor.levelId !== 'basin') shapes.push(rect(box.id, floorKind(box.id, floor.levelId), floor.bounds, floor.levelId))
  }

  // Use the rendered water's actual spans, not its rectangular collision-bed envelope.
  // The water optical system takes these same spans and top surfaces.
  const pond = layout.landmarks.find(landmark => landmark.kind === 'water')
  const pondSize = pond?.size
  const spans = sections.length ? sections : pond && pondSize ? [{
    z0: pond.position[2] - pondSize[2] / 2, z1: pond.position[2] + pondSize[2] / 2,
    west: pond.position[0] - pondSize[0] / 2, east: pond.position[0] + pondSize[0] / 2,
  }] : []
  if (pond) {
    const wetFloor = floors.filter(floor => floor.levelId === 'basin')
    const bed = wetFloor.reduce((lowest, floor) => Math.min(lowest, floor.top), Infinity)
    for (const [i, span] of spans.entries()) {
      const bounds = { minX: span.west, maxX: span.east, minZ: span.z0, maxZ: span.z1 }
      shapes.push(rect(`water-${i}`, 'water', bounds, 'basin'))
      for (const [j, floor] of wetFloor.entries()) {
        if (floor.top <= bed + EPSILON) continue
        const shallow = intersection(bounds, floor.bounds)
        if (shallow) shapes.push(rect(`water-${i}-shallow-${j}`, 'shallows', shallow, 'basin'))
      }
    }
  }

  for (const landmark of layout.landmarks) {
    if (landmark.kind !== 'tree' || !landmark.size) continue
    const [x, , z] = landmark.position
    const [width, , depth] = landmark.size
    const hw = width / 2, hd = depth / 2
    // The map uses a simplified octagonal canopy glyph fitted to the authored crown span.
    shapes.push({ id: landmark.id, kind: 'forest', levelId: supportingAt(landmark.position)?.levelId, polygon: [
      [x - hw * .55, z - hd], [x + hw * .55, z - hd], [x + hw, z - hd * .55],
      [x + hw, z + hd * .55], [x + hw * .55, z + hd], [x - hw * .55, z + hd],
      [x - hw, z + hd * .55], [x - hw, z - hd * .55],
    ] })
  }
  for (const [i, obstacle] of layout.obstacles.entries()) {
    const levelId = supportingAt([obstacle.center[0], blockers[i].bottom, obstacle.center[2]])?.levelId
    shapes.push(rect(obstacle.id, obstacle.id.includes('tree') ? 'blocked' : 'architecture', blockers[i].bounds, levelId))
  }

  const poisById = new Map<string, MapPoi>()
  function register(id: string, kind: MapCategory, label: string, position: Vec3, priority: number): void {
    const level = levelAt(position)
    if (!level) return
    poisById.set(id, { id, kind, label, position, priority, levelId: level.id })
  }

  register('spawn', 'spawn', 'Прибытие', layout.spawn.position, 60)
  for (const landmark of layout.landmarks) {
    const style = namedLandmarks[landmark.kind]
    if (style) register(landmark.id, style.kind, style.label, landmark.position, style.priority)
  }
  for (const anchor of anchors) {
    if (anchor.state !== 'active') continue
    // 3D placement comes from the existing interaction registry, with an exact same-ID authored floor anchor if provided.
    const source = layout.landmarks.find(landmark => landmark.id === anchor.id)
    const kind = anchor.visualizationId ? 'station' : 'interactive'
    register(anchor.id, kind, anchor.name, source?.position ?? anchor.proxy.center, 100)
  }
  const pois = [...poisById.values()].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))
  const shapePoints = shapes.flatMap(shape => shape.polygon)
  const xs = shapePoints.map(point => point[0]), zs = shapePoints.map(point => point[1])
  const [spawnX, , spawnZ] = layout.spawn.position
  const bounds = { minX: Math.min(spawnX, ...xs), maxX: Math.max(spawnX, ...xs), minZ: Math.min(spawnZ, ...zs), maxZ: Math.max(spawnZ, ...zs) }

  return { bounds, shapes, pois, levels, levelAt, surfaceAt }
}
