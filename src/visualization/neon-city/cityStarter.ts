import type { CityPlan, CityOrientation } from './CityStudioModel.ts'
import { neonAsset } from './cityCatalog.ts'

/** First draft only. Three terraces of editable parcels and a dominant northward spire. */
export function starterCity(): CityPlan {
  const districts: readonly [id: string, x: number, z: number, palette: string, light: number, floors?: number, orientation?:CityOrientation][] = [
    ['tower-01', -2, -5, 'violet', 100], ['tower-06', 0, -5, 'magenta', 94, 7],
    ['tower-03', -4, -3, 'cyan', 89, 6], ['tower-09', 1, -3, 'violet', 91, 6],
    ['tower-04', -1, -3, 'violet', 80, 6, 1], ['tower-08', -5, -5, 'magenta', 84, 5],
    ['tower-02', 3, -4, 'cyan', 85, 6], ['tower-07', 2, -1, 'violet', 87, 5],
    ['house-10', -4, -1, 'violet', 75], ['house-07', 0, 0, 'cyan', 66, 4, 1],
    ['house-05', 4, -2, 'magenta', 69, 4, 3], ['house-12', -2, -1, 'violet', 82],
    ['house-13', -6, 0, 'cyan', 72, 4], ['tower-05', -7, 3, 'magenta', 94, 4],
    ['home-03', -8, 3, 'violet', 74], ['tree', -6, 5, 'cyan', 60],
    ['tower-10', 4, 3, 'violet', 92, 4], ['home-09', 3, 3, 'magenta', 78, 2, 3],
    ['lantern', 4, 5, 'amber', 75], ['well', 6, 4, 'amber', 63],
    ['pond', -2, 2, 'cyan', 88], ['tree', -3, 2, 'cyan', 75], ['tree', 1, 3, 'cyan', 72],
    ['tree', -1, 4, 'violet', 68], ['home-04', 1, 2, 'magenta', 77], ['home-08', -4, 4, 'violet', 75],
  ]
  return { lots: districts.flatMap(([catalogId,x,z,palette,emission,floors,orientation=0],index) => {
    const asset=neonAsset(catalogId)
    if(!asset) return []
    return [{ catalogId,id:'starter-'+(index+1),x,z,width:asset.footprint[0],depth:asset.footprint[1],
      floors:floors??asset.floors,palette,orientation,emission }]
  }) }
}
