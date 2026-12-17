import * as Three from 'three'
import type { Viewpoint } from '../../core/contracts'

export type RenderQuality = 'low' | 'balanced' | 'high'

const presets = {
  low: { dpr: .82, shadows: false },
  balanced: { dpr: 1.30, shadows: true },
  high: { dpr: 1.8, shadows: true },
} as const

/** Browser renderer owns resolution and GPU context; environment owns all scene resources. */
export class ViewportRenderer {
  readonly camera = new Three.PerspectiveCamera(66, 1, .055, 180)
  readonly scene = new Three.Scene()
  readonly context: Three.WebGLRenderer
  readonly #resize: ResizeObserver
  #quality: RenderQuality = 'balanced'

  constructor(private readonly viewport: HTMLElement) {
    this.context = new Three.WebGLRenderer({ alpha: false, antialias: true, powerPreference: 'high-performance' })
    this.context.toneMapping = Three.ACESFilmicToneMapping
    this.context.toneMappingExposure = 1.12
    this.context.outputColorSpace = Three.SRGBColorSpace
    this.context.shadowMap.type = Three.PCFShadowMap
    this.context.shadowMap.enabled = true
    this.context.domElement.setAttribute('aria-label', 'Интерактивная трёхмерная сцена')
    this.viewport.append(this.context.domElement)
    this.#resize = new ResizeObserver(() => this.resize())
    this.#resize.observe(this.viewport)
    this.resize()
  }

  setQuality(quality: RenderQuality): void {
    this.#quality = quality
    this.context.shadowMap.enabled = presets[quality].shadows
    this.context.shadowMap.needsUpdate = true
    this.resize()
  }

  resize(): void {
    const w = Math.max(1, this.viewport.clientWidth)
    const h = Math.max(1, this.viewport.clientHeight)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.context.setPixelRatio(Math.min(window.devicePixelRatio || 1, presets[this.#quality].dpr))
    this.context.setSize(w, h, false)
  }

  draw(view: Viewpoint): void {
    this.camera.position.set(...view.position)
    this.camera.rotation.set(view.pitch, view.yaw, 0, 'YXZ')
    this.context.render(this.scene, this.camera)
  }

  diagnostics() {
    const info = this.context.info
    return { calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures, width: this.context.domElement.width, height: this.context.domElement.height }
  }

  dispose(): void {
    this.#resize.disconnect()
    this.context.dispose()
    this.context.domElement.remove()
  }
}
