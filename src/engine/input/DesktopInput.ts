import type { PlayerInput } from '../../core/contracts'

const controlKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ControlLeft', 'ControlRight', 'KeyE'])

/** Chromium may emit a first locked sample for moving the absolute cursor to its hidden origin. */
export function isAcquisitionWarp(dx: number, dy: number, width: number, height: number, clientX?: number, clientY?: number): boolean {
  const centered = (delta: number, span: number) => span >= 100 && Math.abs(Math.abs(delta) - span / 2) <= 2
  const toOrigin = clientX !== undefined && clientY !== undefined &&
    Math.hypot(dx,dy) >= 20 && Math.abs(dx + clientX) <= 2 && Math.abs(dy + clientY) <= 2
  return toOrigin || centered(dx, width) || centered(dy, height)
}

/** Owns keyboard events and pointer lock, never writes to the player or scene. */
export class DesktopInput {
  readonly #abort = new AbortController()
  readonly #viewport: HTMLElement
  readonly #held = new Set<string>()
  #lockReady = false
  #firstLockedMotion = false

  constructor(
    viewport: HTMLElement,
    onLook: (dx: number, dy: number) => void,
    onLock: (locked: boolean) => void,
    onInteract: () => void,
  ) {
    this.#viewport = viewport
    const opts = { signal: this.#abort.signal }
    document.addEventListener('pointerlockchange', () => {
      this.clear()
      this.#lockReady = this.hasPointerLock()
      this.#firstLockedMotion = this.#lockReady
      onLock(this.#lockReady)
    }, opts)
    document.addEventListener('mousemove', event => {
      if (!this.active()) return
      const {movementX: dx, movementY: dy} = event
      if (this.#firstLockedMotion && (dx !== 0 || dy !== 0)) {
        this.#firstLockedMotion = false
        if (event.isTrusted && isAcquisitionWarp(dx, dy, this.#viewport.clientWidth, this.#viewport.clientHeight, event.clientX, event.clientY)) return
      }
      onLook(dx, dy)
    }, opts)
    document.addEventListener('keydown', event => {
      if (!this.active() || !controlKeys.has(event.code)) return
      event.preventDefault()
      this.#held.add(event.code)
      if (event.code === 'KeyE' && !event.repeat) onInteract()
    }, opts)
    document.addEventListener('mousedown', event => {
      if (this.active() && event.button === 0) { event.preventDefault(); onInteract() }
    }, opts)
    document.addEventListener('keyup', event => this.#held.delete(event.code), opts)
    window.addEventListener('blur', () => this.clear(), opts)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear()
    }, opts)
  }

  private hasPointerLock(): boolean { return document.pointerLockElement === this.#viewport }

  active(): boolean { return this.#lockReady && this.hasPointerLock() }

  async capture(): Promise<void> {
    if (this.hasPointerLock()) return
    if (!this.#viewport.requestPointerLock) throw new Error('Браузер не поддерживает захват курсора.')
    await this.#viewport.requestPointerLock()
  }

  release(): void { if (this.hasPointerLock()) document.exitPointerLock() }
  clear(): void { this.#held.clear() }

  snapshot(): PlayerInput {
    const keys = this.#held
    return {
      forward: keys.has('KeyW'), backward: keys.has('KeyS'),
      left: keys.has('KeyA'), right: keys.has('KeyD'), jump: keys.has('Space'),
      crouch: keys.has('ControlLeft') || keys.has('ControlRight'),
    }
  }

  dispose(): void {
    this.release()
    this.clear()
    this.#abort.abort()
  }
}
