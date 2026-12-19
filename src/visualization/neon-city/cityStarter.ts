import type { CityPlan, CityOrientation } from './CityStudioModel.ts'
import { neonAsset } from './cityCatalog.ts'

/** One readable first draft: towers behind, mid-height shoulders and a small park in front. */
export function starterCity(): CityPlan {
  const shape: readonly [id: string, x: number, z: number, palette: string, orientation?: CityOrientation][] = [
    ['tower-01', -1, -2, 'violet'], ['tower-04', -3, -3, 'magenta', 1], ['tower-02', 1, -3, 'cyan'],
    ['house-10', -3, 0, 'violet'], ['house-07', 1, 0, 'cyan', 1], ['house-05', 3, -2, 'violet', 3],
    ['pond', -1, 0, 'cyan'], ['tree', -1, 1, 'cyan'], ['tree', -4, -2, 'violet'],
    ['lantern', 0, 1, 'amber'], ['home-03', -2, 2, 'magenta'], ['home-09', 1, 2, 'violet', 3], ['well', 2, 2, 'amber'],
  ]
  return { lots: shape.flatMap(([catalogId, x, z, palette, orientation = 0], index) => {
    const asset = neonAsset(catalogId)
    if (!asset) return []
    return [{ catalogId, id: 'starter-' + (index + 1), x, z, width: asset.footprint[0], depth: asset.footprint[1],
      floors: asset.floors, palette, orientation, emission: asset.category === 'tower' ? 82 : 65 }]
  }) }
}
