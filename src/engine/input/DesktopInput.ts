import type { PlayerInput } from '../../core/contracts'

const controlKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ControlLeft', 'ControlRight', 'KeyE'])

/** Owns keyboard events and pointer lock, never writes to the player or scene. */
export class DesktopInput {
  readonly #abort = new AbortController()
  readonly #held = new Set<string>()

  constructor(
    private readonly viewport: HTMLElement,
    onLook: (dx: number, dy: number) => void,
    onLock: (locked: boolean) => void,
    onInteract: () => void,
  ) {
    const opts = { signal: this.#abort.signal }
    document.addEventListener('pointerlockchange', () => {
      this.clear()
      onLock(this.active())
    }, opts)
    document.addEventListener('mousemove', event => {
      if (this.active()) onLook(event.movementX, event.movementY)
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

  active(): boolean { return document.pointerLockElement === this.viewport }

  async capture(): Promise<void> {
    if (this.active()) return
    if (!this.viewport.requestPointerLock) throw new Error('Браузер не поддерживает захват курсора.')
    await this.viewport.requestPointerLock()
  }

  release(): void { if (this.active()) document.exitPointerLock() }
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
