import * as T from 'three'
import type { BoxSpec } from '../../core/contracts'
import type { PlazaSection } from '../layout'
import { Fabrication, random } from './fabrication'
import { floor } from './masonry'
import { planFlagstones } from './flagstonePlan'
import type { Flagstone, PlanPoint } from './flagstonePlan'
import { pixelMaterial } from './pixelSurfaces'

const quarried = ['#938c87', '#8d8994', '#777885', '#a99b8b', '#868a80', '#a9a396', '#7d7780', '#929182']
const jointGrowth = ['#797f39', '#576b35', '#667e3b', '#8a9043', '#465a32']
const dryLeaves = ['#8d7842', '#82763f', '#a29248', '#6d793f']

function pavingMaterial(): T.MeshStandardMaterial {
  const material = pixelMaterial('stone', { vertexColors: true, roughness: .83 })
  const stone = material.onBeforeCompile
  material.name = 'Paving / quarried stone, damp masonry and puddle microsurface'
  material.customProgramCacheKey = () => 'arcane-flagstone-v1'
  material.onBeforeCompile = function(shader, renderer) {
    stone.call(this, shader, renderer)
    shader.vertexShader = 'attribute vec4 tileField; varying vec4 vTile;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile=tileField;')
    shader.fragmentShader = 'varying vec4 vTile;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float floorUp = smoothstep(.52,.94,abs(face.y));
      vec2 wetCell = floor(vTile.yz*13.)/13.;
      float poolShape = length((wetCell-vec2(.07,-.09))*vec2(.83,1.19));
      poolShape += .09*sin(wetCell.x*19.+wetCell.y*14.)+.07*px.r;
      float pooled = floorUp * vTile.w * (1.-smoothstep(.27,.43,poolShape));
      float soak = vTile.x*(.44+.46*px.b)+pooled*.70;
      float rim = smoothstep(.54,.96,max(abs(vTile.y),abs(vTile.z)))*floorUp;
      // Lichen and mineral pits break up the individual block, not the whole walkway.
      float lichenRim = rim * smoothstep(.47,.73,px.g) * (.32+.50*vTile.x);
      float pit = (1.-smoothstep(.26,.49,px.r))*floorUp;
      vec3 mineral = mix(vec3(1.),vec3(.72,.81,.87),pit*(.22+.21*rim+.20*vTile.x));
      diffuseColor.rgb *= mineral*mix(vec3(1.),vec3(.58,.73,.82),min(1.,soak));
      diffuseColor.rgb = mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.68,.83,.59),lichenRim*.46);
      // A small broad cool-sky tint in a damp depression, not a second scene render.
      diffuseColor.rgb += vec3(.024,.045,.059)*pooled*floorUp;
    `).replace('#include <metalnessmap_fragment>', `
      roughnessFactor = mix(roughnessFactor,.48,min(1.,soak*.8));
      roughnessFactor = mix(roughnessFactor,.24,pooled*.83);
      #include <metalnessmap_fragment>
    `)
  }
  return material
}

class PavingBatch {
  private readonly positions: number[] = []
  private readonly colors: number[] = []
  private readonly fields: number[] = []
  private readonly indices: number[] = []

  append(tile: Flagstone, floorY: number): void {
    const tone = new T.Color(quarried[tile.tone]), width = tile.size[0], depth = tile.size[1]
    const [x, z] = tile.center
    const h = floorY + tile.relief
    const count = tile.outline.length
    const offset = this.positions.length / 3
    const bevel = Math.min(.047, Math.min(width, depth) * .095)
    const top = tile.outline.map(([px, pz]) => {
      const insetX = Math.sign(px - x) * Math.min(bevel, Math.abs(px - x) * .2)
      const insetZ = Math.sign(pz - z) * Math.min(bevel, Math.abs(pz - z) * .2)
      return new T.Vector2(px - insetX, pz - insetZ)
    })
    const put = (point: PlanPoint, height: number, shade: number, puddle: number) => {
      this.positions.push(point[0], height, point[1])
      this.colors.push(tone.r * shade, tone.g * shade, tone.b * shade)
      this.fields.push(tile.humidity, (point[0] - x) / width * 2, (point[1] - z) / depth * 2, puddle)
    }
    // Duplicate face rings so the face stays level while the bevel catches the light.
    for (const p of top) put([p.x, p.y], h, 1, tile.puddle)
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(top, [])) this.indices.push(offset + a, offset + c, offset + b)
    const face = (a: PlanPoint, b: PlanPoint, upperA: PlanPoint, upperB: PlanPoint, y0: number, y1: number, low: number, high: number) => {
      const i = this.positions.length / 3
      put(a, y0, low, 0); put(b, y0, low, 0)
      put(upperA, y1, high, 0); put(upperB, y1, high, 0)
      this.indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3)
    }
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count
      const a = tile.outline[i], b = tile.outline[j], u = top[i], v = top[j]
      face(a, b, [u.x, u.y], [v.x, v.y], h - bevel * .52, h, .66, .96)
      face(a, b, a, b, floorY - .105, h - bevel * .52, .47, .72)
    }
  }

  mesh(): T.Mesh | undefined {
    if (!this.indices.length) return
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geometry.setAttribute('tileField', new T.Float32BufferAttribute(this.fields, 4))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    const mesh = new T.Mesh(geometry, pavingMaterial())
    mesh.name = 'Walkable paving / eroded courses and recessed joints'
    mesh.receiveShadow = true
    return mesh
  }
}

function layJointDetail(f: Fabrication, tile: Flagstone, floorY: number, r: () => number, arrivalEdge: boolean): void {
  if (Math.min(...tile.size) < .47) return
  const edge = tile.outline[2]
  const tight = r()
  if (tight < tile.growth * .61) {
    const count = 2 + Math.floor(r() * 5)
    const green = jointGrowth[Math.floor(r() * jointGrowth.length)]
    for (let i = 0; i < count; i++) {
      const x = edge[0] + (i - count / 2) * .065
      const z = edge[1] - .027 + (r() - .5) * .078
      const lift = .018 + r() * .037
      f.add(f.box, f.leaf, [x, floorY - .013 + lift * .34, z], [.045 + r() * .06, lift, .049 + r() * .072],
        green, r() * 3.14, (r() - .5) * .24, 0, false)
    }
    // A few shoots rooted in side joints, not an all-over grass outline.
    if (arrivalEdge && tight < .21) {
      for (let i = 0; i < 2; i++) {
        const lift = .037 + r() * .031
        f.add(f.box, f.leaf, [edge[0] - .066 + i*.061, floorY + lift * .22, edge[1] - .053],
          [.026 + r() * .023, lift, .027], green, r() * 2.4, (r() - .5) * .58, .15, false)
      }
    }
  }
  const [x, z] = tile.center
  if (tight > .92) {
    for (let i = 0; i < 2; i++) {
      const s = .042 + r() * .052
      f.add(f.nugget, f.stone, [edge[0] + (r() - .5) * .24, floorY + .006, edge[1] + .028],
        [s, .016 + r() * .019, s * .58], quarried[(tile.tone + i + 3) % quarried.length], r() * 3.14, 0, 0, false)
    }
  } else if (tight > .79) {
    const s = .049 + r() * .061
    f.add(f.box, f.leaf, [x + (r() - .5) * tile.size[0] * .44, floorY + tile.relief + .006, z + .14 * tile.size[1]],
      [s, .009, s * .68], dryLeaves[(tile.tone + 1) % dryLeaves.length], r() * 3.14, 0, 0, false)
  }
}

/** Skin the authored support surfaces with one dry masonry batch and a recessed seam bed. */
export function buildFlagstonePaving(f: Fabrication, walkables: readonly BoxSpec[], sections: readonly PlazaSection[]): void {
  const batch = new PavingBatch()
  for (const [i, box] of walkables.entries()) {
    const [x, y, z] = box.center
    const [w, h, d] = box.size
    const top = y + h / 2
    const seed = 710 + i * 9
    if (w < .055 || d < .055 || box.id === 'pool-shelf-west' || box.id === 'pool-shelf-east') continue
    if (top < -.10) {
      floor(f, box, seed)
      continue
    }
    // The bed is below the tile rim, so grooves are physical rather than painted squares.
    f.add(f.box, f.earth, [x, top - .336, z], [w, .568, d], '#5d6250', 0, 0, 0, true)
    const r = random(seed + 351)
    for (const tile of planFlagstones(box, sections, seed)) {
      batch.append(tile, top)
      layJointDetail(f, tile, top, r, box.id === 'arrival' && Math.abs(tile.center[0] - x) > 1.35)
    }
  }
  const mesh = batch.mesh()
  if (mesh) f.root.add(mesh)
}
