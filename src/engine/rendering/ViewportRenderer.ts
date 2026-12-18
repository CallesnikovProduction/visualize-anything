import * as Three from 'three'
import type { AtmosphereMode, Viewpoint } from '../../core/contracts'
import { SceneGrade } from './SceneGrade.ts'
import type { ToneMapper } from './gradeProfiles'

export type RenderQuality = 'low' | 'balanced' | 'high'

const presets = {
  low: { cssPixel: 2.6, shadows: false },
  balanced: { cssPixel: 2, shadows: true },
  high: { cssPixel: 1.58, shadows: true },
} as const

const artPixelBudget = 1_500_000
const maxArtEdge = 2048

/**
 * Resolve a CSS-aligned pixel grid. Device DPR describes how many physical display
 * pixels show each art sample; Retina does not shrink the art pixels in CSS units.
 * The camera's projection ratio is taken from the unrounded, displayed viewport.
 */
export function viewportGrid(
  width: number,
  height: number,
  dpr: number,
  quality: RenderQuality,
  limits: readonly [number, number] = [maxArtEdge, maxArtEdge],
) {
  const cssWidth = Math.max(1, width)
  const cssHeight = Math.max(1, height)
  const devicePixelRatio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
  const scale = Math.min(1 / presets[quality].cssPixel, devicePixelRatio,
    Math.min(maxArtEdge, limits[0]) / cssWidth, Math.min(maxArtEdge, limits[1]) / cssHeight,
    Math.sqrt(artPixelBudget / (cssWidth * cssHeight)))
  const pixelWidth = Math.max(1, Math.floor(cssWidth * scale))
  const pixelHeight = Math.max(1, Math.floor(cssHeight * scale))
  return {
    width: pixelWidth, height: pixelHeight,
    cssWidth, cssHeight, devicePixelRatio,
    cssPixelsPerSampleX: cssWidth / pixelWidth, cssPixelsPerSampleY: cssHeight / pixelHeight,
  }
}

/** Browser renderer owns the pixel grid and GPU context; environment owns scene resources. */
export class ViewportRenderer {
  readonly camera = new Three.PerspectiveCamera(66, 1, .055, 180)
  readonly scene = new Three.Scene()
  readonly context: Three.WebGLRenderer
  readonly #grade:SceneGrade
  #submitted={calls:0,triangles:0}
  readonly #viewport: HTMLElement
  readonly #resize: ResizeObserver
  readonly #events = new AbortController()
  readonly #limits: readonly [number, number]
  #quality: RenderQuality = 'balanced'
  #grid = viewportGrid(1, 1, 1, 'balanced')

  constructor(viewport: HTMLElement) {
    this.#viewport = viewport
    // Presentation uses CSS image-rendering: pixelated on this canvas only.
    this.context = new Three.WebGLRenderer({ alpha: false, antialias: false, powerPreference: 'high-performance' })
    const gl = this.context.getContext()
    const available = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array
    this.#limits = [available[0], available[1]]
    this.context.outputColorSpace = Three.SRGBColorSpace
    this.#grade=new SceneGrade(this.context)
    this.context.shadowMap.type = Three.PCFShadowMap
    this.context.shadowMap.enabled = true
    this.context.domElement.setAttribute('aria-label', 'Интерактивная трёхмерная сцена')
    this.#viewport.append(this.context.domElement)
    this.#resize = new ResizeObserver(() => this.resize())
    this.#resize.observe(this.#viewport)
    window.addEventListener('resize', () => this.resize(), { signal: this.#events.signal })
    this.resize()
  }

  setQuality(quality: RenderQuality): void {
    this.#quality = quality
    this.context.shadowMap.enabled = presets[quality].shadows
    this.context.shadowMap.needsUpdate = true
    this.resize()
  }

  setAtmosphere(mode:AtmosphereMode):void {this.#grade.setMode(mode)}
  updateLook(dt:number):void {this.#grade.update(dt)}
  qaToneMapper(mode:ToneMapper):void {this.#grade.setMapper(mode)}

  resize(): void {
    const viewport = this.#viewport
    const grid = viewportGrid(viewport.clientWidth, viewport.clientHeight, window.devicePixelRatio, this.#quality, this.#limits)
    this.#grid = grid
    this.camera.aspect = grid.cssWidth / grid.cssHeight
    this.camera.updateProjectionMatrix()
    const canvas = this.context.domElement
    if (canvas.width !== grid.width || canvas.height !== grid.height) {
      this.context.setDrawingBufferSize(grid.width, grid.height, 1)
    }
    this.#grade.resize(grid.width,grid.height)
  }

  draw(view: Viewpoint): void {
    this.camera.position.set(...view.position)
    this.camera.rotation.set(view.pitch, view.yaw, 0, 'YXZ')
    this.#submitted=this.#grade.draw(this.scene,this.camera)
  }

  diagnostics() {
    const info = this.context.info
    return {
      ...this.#submitted, geometries: info.memory.geometries, textures: info.memory.textures, ...this.#grade.diagnostics(),
      ...this.#grid,
    }
  }

  dispose(): void {
    this.#events.abort()
    this.#resize.disconnect()
    this.#grade.dispose()
    this.context.dispose()
    this.context.domElement.remove()
  }
}
