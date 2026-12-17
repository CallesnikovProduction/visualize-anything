/** Serial fade-out, teleport, fade-in. A running recovery cannot be started twice. */
export class Recovery {
  #state: 'idle' | 'closing' | 'opening' = 'idle'
  #elapsed = 0
  readonly duration = .32
  opacity = 0
  get active(): boolean { return this.#state !== 'idle' }

  start(): void {
    if (this.active) return
    this.#elapsed = 0
    this.#state = 'closing'
  }

  update(dt: number, teleport: () => void): void {
    if (!this.active) return
    this.#elapsed = Math.min(this.#elapsed + dt, this.duration)
    const u = this.#elapsed / this.duration
    const smooth = u * u * (3 - 2 * u)
    this.opacity = this.#state === 'closing' ? smooth : 1 - smooth
    if (u < 1) return
    this.#elapsed = 0
    if (this.#state === 'closing') {
      teleport()
      this.#state = 'opening'
    } else {
      this.#state = 'idle'
    }
  }
}
