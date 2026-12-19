import type { BoxSpec, LandmarkSpec, Vec3 } from '../core/contracts'

export interface InformationAnchor {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly type: string
  readonly category: string
  readonly icon: string
  readonly state: 'active'
  readonly visualizationId: string
  readonly proxy: BoxSpec
}

function distanceToBox(from: Vec3, direction: Vec3, box: BoxSpec): number {
  let enter = 0
  let leave = Infinity
  for (let axis = 0; axis < 3; axis++) {
    const near = box.center[axis] - box.size[axis] * .5
    const far = box.center[axis] + box.size[axis] * .5
    const o = from[axis]
    const d = direction[axis]
    if (Math.abs(d) < 1e-8) {
      if (o < near || o > far) return Infinity
      continue
    }
    const a = (near - o) / d
    const b = (far - o) / d
    enter = Math.max(enter, Math.min(a,b))
    leave = Math.min(leave, Math.max(a,b))
    if (leave < enter) return Infinity
  }
  return enter
}

/** Resolve an authored interaction target; world collision boxes can obscure the interaction ray. */
export class SpatialInteraction {
  private readonly anchors: readonly InformationAnchor[]
  private readonly occluders: readonly BoxSpec[]
  private readonly maxReach: number

  constructor(anchors: readonly InformationAnchor[], occluders: readonly BoxSpec[], maxReach = 3.6) {
    this.anchors = anchors
    this.occluders = occluders
    this.maxReach = maxReach
  }

  resolve(eye: Vec3, yaw: number, pitch: number): InformationAnchor | undefined {
    const c = Math.cos(pitch)
    const direction: Vec3 = [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c]
    let ranked = this.maxReach
    let chosen
    for (const anchor of this.anchors) {
      const distance = distanceToBox(eye, direction, anchor.proxy)
      if (distance >= ranked) continue
      const blocked = this.occluders.some(box => box.id !== anchor.id && distanceToBox(eye, direction, box) + .018 < distance)
      if (!blocked) { chosen = anchor; ranked = distance }
    }
    return chosen
  }
}

export function cityInformationAnchor(table: LandmarkSpec): InformationAnchor {
  const [x,y,z] = table.position
  const [width,,depth] = table.size ?? [3.4,1.0,2.35]
  return {
    id: table.id, name: 'AI City Sanctuary', description: 'Городская голограмма и мастерская',
    type: 'AI City Altar', category: 'AI Cities', icon: '◈', state: 'active', visualizationId: 'demonstration-city',
    proxy: { id: table.id, center: [x, y + .45, z], size: [width * .90, 1.55, depth * .92] },
  }
}
