import * as T from 'three'
import { cityBounds, lotCenter } from './CityStudioModel.ts'
import type { CityPlan } from './CityStudioModel.ts'
import { neonBlockColor, placeNeonBlocks } from './cityCatalog.ts'

type Coordinates = readonly [number, number, number]
interface PaintedBlock {
  readonly lotId: string
  readonly center: Coordinates
  readonly size: Coordinates
  readonly color: T.Color
}
interface AltarBatch {
  readonly mesh: T.InstancedMesh<T.BoxGeometry, T.MeshBasicMaterial>
  readonly lotIds: readonly string[]
}
const ALTAR_FIT = { width: 2.45, depth: 1.62, height: 1.65, defaultScale: .29 } as const

/** The editable model is projected with one uniform scale into the existing physical table. */
export function fitPublishedCity(plan: CityPlan) {
  const area = cityBounds(plan)
  const shapes = plan.lots.map(lot => ({ lot, center: lotCenter(lot), blocks: placeNeonBlocks(lot.catalogId, lot) }))
  const tallest = shapes.reduce((height,item) => item.blocks.reduce((top,block) => Math.max(top,block.y+block.h),height),1)
  const scale = Math.min(ALTAR_FIT.defaultScale, ALTAR_FIT.width / (area.maxX - area.minX),
    ALTAR_FIT.depth / (area.maxZ - area.minZ), ALTAR_FIT.height / tallest)
  const center: readonly [number, number] = [(area.minX + area.maxX) / 2, (area.minZ + area.maxZ) / 2]
  return { shapes, area, scale, center }
}

/** Live Three.js batches, built only at publication; existing world renderer and camera are reused. */
export class PublishedCityHologram {
  readonly root = new T.Group()
  readonly #geometry = new T.BoxGeometry()
  readonly #shell = new T.MeshBasicMaterial({ color: 0xffffff, opacity: .73, transparent: true, depthWrite: true })
  readonly #signal = new T.MeshBasicMaterial({ color: 0xffffff, opacity: .95, transparent: true, depthWrite: false, blending: T.AdditiveBlending })
  readonly #gridMaterial = new T.LineBasicMaterial({ color: 0x8e66ec, opacity: .46, transparent: true, depthWrite: false, blending: T.AdditiveBlending })
  readonly #gridGeometry = new T.BufferGeometry()
  readonly #batches: readonly AltarBatch[]
  readonly #revision: number
  readonly #signature: string

  constructor(plan: CityPlan, revision: number) {
    this.#revision = revision
    this.root.name = 'AI City | published Three hologram'
    this.root.userData.kind = 'published-ai-city'
    const { shapes, area, scale, center: [ox, oz] } = fitPublishedCity(plan)
    const solid: PaintedBlock[] = [], signal: PaintedBlock[] = []
    const pad = .045
    for (const { lot, center: [cx, cz], blocks } of shapes) {
      for (const block of blocks) {
        const energetic = block.material === 'light' || block.material === 'edge' || block.material === 'water'
        const strength = lot.emission / 100
        const color = new T.Color(neonBlockColor(lot.palette, block.material))
        color.multiplyScalar(block.material === 'light' ? .19 + 1.60 * strength :
          block.material === 'edge' ? .35 + 1.41 * strength :
          block.material === 'water' ? .68 + .46 * strength : .89)
        const batch = energetic ? signal : solid
        batch.push({
          lotId: lot.id, color,
          center: [(cx - ox + block.x) * scale, pad + (block.y + block.h / 2) * scale, (cz - oz + block.z) * scale],
          size: [block.w * scale, block.h * scale, block.d * scale],
        })
      }
    }
    const build = (blocks: readonly PaintedBlock[], material: T.MeshBasicMaterial, label: string, layer: number): AltarBatch | undefined => {
      if (!blocks.length) return
      const mesh = new T.InstancedMesh(this.#geometry, material, blocks.length)
      mesh.name = label
      mesh.renderOrder = layer
      const transform = new T.Object3D()
      blocks.forEach(({ center, size, color }, index) => {
        transform.position.set(...center); transform.scale.set(...size); transform.updateMatrix()
        mesh.setMatrixAt(index, transform.matrix); mesh.setColorAt(index, color)
      })
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.computeBoundingSphere()
      this.root.add(mesh)
      return { mesh, lotIds: Object.freeze([...new Set(blocks.map(block => block.lotId))]) }
    }
    this.#batches = [
      build(solid, this.#shell, 'Published structural voxels', 3),
      build(signal, this.#signal, 'Published neon windows and signals', 4),
    ].filter((batch): batch is AltarBatch => batch !== undefined)

    if (shapes.length) {
      const grid: number[] = []
      const edgeX = Math.ceil(area.maxX), edgeZ = Math.ceil(area.maxZ)
      const x0 = (area.minX - ox) * scale, x1 = (edgeX - ox) * scale
      const z0 = (area.minZ - oz) * scale, z1 = (edgeZ - oz) * scale
      for (let x = area.minX; x <= edgeX; x++) grid.push((x-ox)*scale, .033, z0, (x-ox)*scale, .033, z1)
      for (let z = area.minZ; z <= edgeZ; z++) grid.push(x0, .033, (z-oz)*scale, x1, .033, (z-oz)*scale)
      this.#gridGeometry.setAttribute('position', new T.Float32BufferAttribute(grid, 3))
      const lattice = new T.LineSegments(this.#gridGeometry, this.#gridMaterial)
      lattice.name = 'Published lot grid'
      lattice.renderOrder = 2
      this.root.add(lattice)
    }
    // Diagnostic fingerprint of the actual uploaded instance transforms/colors, not plan JSON.
    let fingerprint = 0x811c9dc5
    for (const { mesh } of this.#batches) {
      for (const array of [mesh.instanceMatrix.array, mesh.instanceColor?.array ?? []]) {
        for (const value of array) fingerprint = Math.imul(fingerprint ^ Math.round(value * 100_000), 0x01000193)
      }
    }
    this.#signature = (fingerprint >>> 0).toString(16).padStart(8, '0')
  }

  update(time: number, evening: number): void {
    this.#shell.opacity = .76 - .10 * evening
    this.#signal.opacity = .86 + .10 * evening
    this.#gridMaterial.opacity = .44 + .13 * evening + .025 * Math.sin(time * 1.6)
  }

  diagnostics() {
    const live = this.#batches.filter(({ mesh }) => mesh.visible && mesh.parent === this.root)
    const lotCount = new Set(live.flatMap(({ lotIds }) => lotIds)).size
    const blockCount = live.reduce((count, { mesh }) => count + mesh.count, 0)
    return { mode: 'published' as const, revision: this.#revision, lotCount, blockCount,
      batchCount: live.length, signature: this.#signature, attached: this.root.parent !== null && this.root.visible }
  }

  dispose(): void {
    this.root.removeFromParent()
    for (const { mesh } of this.#batches) mesh.dispose()
    this.root.clear()
    this.#geometry.dispose(); this.#gridGeometry.dispose()
    this.#shell.dispose(); this.#signal.dispose(); this.#gridMaterial.dispose()
  }
}
