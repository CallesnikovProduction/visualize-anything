import type { BoxSpec } from '../../core/contracts'
import type { PlazaSection } from '../layout'

export type PlanPoint = readonly [x: number, z: number]

export interface Flagstone {
  readonly center: PlanPoint
  readonly size: PlanPoint
  readonly outline: readonly PlanPoint[]
  /** Visible face displacement from the authoritative support. */
  readonly relief: number
  readonly tone: number
  readonly humidity: number
  readonly puddle: number
  readonly growth: number
}

function generator(seed: number) {
  let state = seed
  return () => ((state = Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
}

function boundaries(start: number, extent: number, count: number, random: () => number, stagger = 0) {
  const ideal = extent / count
  const boundary = [start]
  for (let i = 1; i < count; i++) {
    boundary.push(start + (i + stagger + (random() - .5) * .43) * ideal)
  }
  return [...boundary, start + extent]
}

/** Euclidean distance to the actual stepped water footprint, in world metres. */
export function distanceToShore([x, z]: PlanPoint, sections: readonly PlazaSection[]): number {
  let closest = Infinity
  for (const {west, east, z0, z1} of sections) {
    const dx = Math.max(west - x, 0, x - east), dz = Math.max(z0 - z, 0, z - z1)
    closest = Math.min(closest, Math.hypot(dx, dz))
  }
  return closest
}

/** Deterministic irregular courses; even the eroded tiles stay within the source support. */
export function planFlagstones(box: BoxSpec, sections: readonly PlazaSection[], seed: number): readonly Flagstone[] {
  const [x, , z] = box.center, [width, , depth] = box.size
  if (width < .055 || depth < .055) return []
  const random = generator(seed)
  const zBreaks = boundaries(z - depth / 2, depth, Math.ceil(depth / 1.15), random)
  const paving: Flagstone[] = []
  for (let row = 0; row < zBreaks.length - 1; row++) {
    const z0 = zBreaks[row], z1 = zBreaks[row + 1], d = z1 - z0
    const target = row % 3 === 0 ? 1.10 : row % 3 === 1 ? .93 : 1.24
    const xBreaks = boundaries(x - width / 2, width, Math.ceil(width / target), random, row % 2 ? .24 : -.13)
    for (let column = 0; column < xBreaks.length - 1; column++) {
      const a = xBreaks[column], b = xBreaks[column + 1], w = b - a
      const scale = Math.min(w, d, 1.25), inset = scale * (.018 + .017 * random())
      const l = a + inset, r = b - inset, n = z0 + inset, s = z1 - inset
      const c1 = scale * (.032 + random() * .112), c2 = scale * (.039 + random() * .093)
      const c3 = scale * (.023 + random() * .14), c4 = scale * (.042 + random() * .102)
      const step = scale * (random() < .28 ? .099 : .021)
      const stepSouth = scale * (random() < .40 ? .082 : .018)
      const center: PlanPoint = [(a + b) / 2, (z0 + z1) / 2]
      const range = distanceToShore(center, sections)
      const humidity = Math.exp(-range * .72) * (.64 + random() * .33)
      const puddle = scale > .48 && range < 2.5 && random() < .20 + humidity * .08 ? .62 + random() * .38 : 0
      const growth = Math.min(.94, .16 + humidity * .39 + .31 * random())
      const outline: readonly PlanPoint[] = [
        [l + c1, n], [l + w * .34, n], [l + w * .41, n + step], [l + w * .51, n + step],
        [l + w * .57, n], [r - c2, n], [r, n + c2], [r, s - c3], [r - c3, s],
        [l + w * .29, s], [l + w * .22, s - stepSouth], [l, s - c4], [l, n + c1],
      ]
      paving.push({center, size: [w, d], outline, relief: -.017 + random() * .028,
        tone: (random() * 8) | 0, humidity, puddle, growth})
    }
  }
  return paving
}
