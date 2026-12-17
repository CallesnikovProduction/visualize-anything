type EntryPhase = 'idle' | 'cover' | 'reveal'
const coverTime = .24
const revealTime = .42
const ease = (t: number) => t * t * (3 - 2 * t)

/** Initial entry only: cover the existing menu, swap under black, then reveal the live scene. */
export class EntryTransition {
  #phase: EntryPhase = 'idle'
  #time = 0
  opacity = 0

  get active(): boolean { return this.#phase !== 'idle' }

  start(): void {
    this.#phase = 'cover'
    this.#time = 0
    this.opacity = 0
  }

  cancel(): void {
    this.#phase = 'idle'
    this.#time = 0
    this.opacity = 0
  }

  advance(dt: number, swapAtBlack: () => void): void {
    if (this.#phase === 'idle') return
    this.#time += dt
    if (this.#phase === 'cover') {
      this.opacity = ease(Math.min(1, this.#time / coverTime))
      if (this.#time >= coverTime) {
        this.#phase = 'reveal'
        this.#time = 0
        swapAtBlack()
      }
    } else if (this.#time >= revealTime) this.cancel()
    else this.opacity = 1 - ease(this.#time / revealTime)
  }
}
