import * as T from 'three'
import type { BoxSpec } from '../../core/contracts'

const palette = ['#283b40','#355055','#3d5552','#4b6155'] as const

/** One batched group of hanging rock faces below the added walkable platforms. */
export function buildExtensionUndercut(parent: T.Group, floors: readonly BoxSpec[]): void {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  for (const [tile, floor] of floors.entries()) {
    if (!floor.id.startsWith('extension-')) continue
    const [cx, cy, cz] = floor.center, [w,h,d] = floor.size
    const c = Math.min(.36, w*.15, d*.15), ya = cy+h*.5-.23
    const rim = [
      [-w*.5+c,-d*.5],[w*.5-c,-d*.5],[w*.5,-d*.5+c],[w*.5,d*.5-c],
      [w*.5-c,d*.5],[-w*.5+c,d*.5],[-w*.5,d*.5-c],[-w*.5,-d*.5+c],
    ] as const
    const base = positions.length/3
    const depths = [0, .54, 1.13, 1.92, 2.56]
    const widths = [1,.99,.82,.58,.34]
    for (const [layer,depth] of depths.entries()) {
      for (const [corner,[x,z]] of rim.entries()) {
        const scale = widths[layer] * (1 + (layer ? Math.sin(tile*4.10+corner*1.86)*.08 : 0))
        positions.push(cx+x*scale-depth*.17,ya-depth+Math.sin(tile*.8+corner*.89)*.065*layer,cz+z*scale+depth*.07)
        const shade = new T.Color(palette[(tile+corner+layer)%palette.length]).multiplyScalar(1.1-layer*.12)
        shade.toArray(colors,colors.length)
        if (layer) {
          const a=base+(layer-1)*8+corner,b=base+(layer-1)*8+((corner+1)%8),c=base+layer*8+corner,d=base+layer*8+((corner+1)%8)
          indices.push(a,b,c,b,d,c)
        }
      }
    }
    for(let k=1;k<7;k++)indices.push(base+32,base+32+k,base+33+k)
  }
  if (!positions.length) return
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({roughness:.96,flatShading:true,vertexColors:true}))
  mesh.name='Extension cliff skirts'
  mesh.receiveShadow=true
  parent.add(mesh)
}

/** Actual floor edge anchors the old east falls after the walkable cliff expands. */
export function eastCliffAt(floors: readonly BoxSpec[], z: number): number {
  let east=8.8
  for (const box of floors) {
    if (!box.id.startsWith('extension-') || Math.abs(z-box.center[2]) > box.size[2]*.5) continue
    east=Math.max(east, box.center[0]+box.size[0]*.5)
  }
  return east
}
