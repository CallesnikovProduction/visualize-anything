/** Shared spatial primitives. Positions are meters, Y up, yaw 0 faces −Z. */
export type Vec3 = readonly [number, number, number]
export const atmosphereModes=['daylight','sunset','twilight','night'] as const
export type AtmosphereMode = typeof atmosphereModes[number]
export function isAtmosphereMode(value: unknown): value is AtmosphereMode {
  return atmosphereModes.some(mode=>mode===value)
}

/** Axis-aligned collision box, center position and positive full extents. */
export interface BoxSpec {
  readonly id: string
  readonly center: Vec3
  readonly size: Vec3
}

/** Look pitch and yaw use Three Euler YXZ conventions. For QA, position is the eye. */
export interface Viewpoint {
  readonly position: Vec3
  readonly yaw: number
  readonly pitch: number
}

/** The physical world supplies anchors rather than concrete art geometry. */
export interface LandmarkSpec {
  readonly id: string
  readonly kind: string
  readonly position: Vec3
  readonly size?: Vec3
  readonly yaw?: number
}

export interface WorldLayout {
  /** Spawn position is the feet, unlike QA viewpoints. */
  readonly spawn: Viewpoint
  readonly walkables: readonly BoxSpec[]
  readonly obstacles: readonly BoxSpec[]
  readonly landmarks: readonly LandmarkSpec[]
  readonly points: Readonly<Record<string, Viewpoint>>
  readonly fallY: number
}

export interface PlayerInput {
  readonly forward: boolean
  readonly backward: boolean
  readonly left: boolean
  readonly right: boolean
  readonly jump: boolean
  readonly crouch: boolean
}

export interface PlayerSnapshot {
  readonly feet: Vec3
  readonly eye: Vec3
  readonly yaw: number
  readonly pitch: number
  readonly grounded: boolean
  readonly crouched: boolean
  readonly verticalVelocity: number
}

export interface Environment {
  update(dt: number, elapsed: number): void
  setAtmosphere(mode: AtmosphereMode): void
  dispose(): void
}
