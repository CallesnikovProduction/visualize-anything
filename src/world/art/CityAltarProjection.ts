import * as T from 'three'
import type { Vec3 } from '../../core/contracts'
import { DemoCity } from '../../visualization/city/demoCity'
import type { CityPlan } from '../../visualization/neon-city/CityStudioModel.ts'
import { PublishedCityHologram } from '../../visualization/neon-city/PublishedCityHologram.ts'
import { disposeGraph } from './fabrication'

export interface CityProjectionPort {
  setCityPublication(plan: CityPlan | null, revision: number): void
  cityProjectionDiagnostics(): ReturnType<CityAltarProjection['diagnostics']> | undefined
}

/** Owns whatever occupies the original west table, never the draft preview. */
export class CityAltarProjection {
  readonly #anchor = new T.Group()
  #demo: DemoCity | undefined
  #published: PublishedCityHologram | undefined
  #revision = -1

  constructor(parent: T.Group, position: Vec3, plan: CityPlan | null, revision: number) {
    this.#anchor.name = 'West altar | city projection anchor'
    this.#anchor.position.set(...position)
    parent.add(this.#anchor)
    this.setPublication(plan, revision)
  }

  setPublication(plan: CityPlan | null, revision: number): void {
    if (this.#revision === revision) return
    const next = plan === null ? undefined : new PublishedCityHologram(plan, revision)
    this.#clear()
    if (next) { this.#published = next; this.#anchor.add(next.root) }
    else this.#demo = new DemoCity(this.#anchor, [0, 0, 0])
    this.#revision = revision
  }

  update(time: number, evening: number): void { (this.#published ?? this.#demo)?.update(time, evening) }

  diagnostics() {
    if (this.#published) {
      return { ...this.#published.diagnostics(), attached: this.#anchor.parent !== null && this.#published.root.parent === this.#anchor }
    }
    const demo = this.#demo?.root
    const blocks = demo?.children.find((child): child is T.InstancedMesh => child instanceof T.InstancedMesh)
    const blockCount = blocks?.count ?? 0
    return { mode: 'default' as const, revision: 0, lotCount: blockCount / 5, blockCount, batchCount: blocks ? 1 : 0,
      signature: 'default', attached: demo?.parent === this.#anchor && this.#anchor.parent !== null }
  }

  #clear(): void {
    if (this.#demo) {
      this.#demo.root.traverse(object => { if (object instanceof T.InstancedMesh) object.dispose() })
      disposeGraph(this.#demo.root)
      this.#demo.root.removeFromParent()
      this.#demo = undefined
    }
    this.#published?.dispose()
    this.#published = undefined
  }

  dispose(): void { this.#clear(); this.#anchor.removeFromParent() }
}
