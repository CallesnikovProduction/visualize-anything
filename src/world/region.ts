import type { BoxSpec, Vec3, WorldLayout } from '../core/contracts'

export type WorldRegion = 'Прибытие' | 'Затопленные руины' | 'AI City Sanctuary'

function includesPlanPosition(box: BoxSpec, point: Vec3): boolean {
  return Math.abs(point[0] - box.center[0]) <= box.size[0] / 2 &&
    Math.abs(point[2] - box.center[2]) <= box.size[2] / 2
}

/** Regions follow the authored floor plan, including a relocated or rotated Sanctuary. */
export function worldRegionLookup(layout: WorldLayout): (point: Vec3) => WorldRegion {
  const arrival = layout.walkables.find(box => box.id === 'arrival')
  const sanctuary = layout.walkables.filter(box =>
    box.id === 'sanctuary' || box.id.startsWith('sanctuary-step-'))
  return point => {
    if (sanctuary.some(box => includesPlanPosition(box, point))) return 'AI City Sanctuary'
    if (arrival && includesPlanPosition(arrival, point)) return 'Прибытие'
    return 'Затопленные руины'
  }
}
