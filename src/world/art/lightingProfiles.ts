/** Scene light presets. Display grading and tone mapping live in the renderer. */
export const illuminationModes=['daylight','sunset','twilight','night'] as const
export const DAY_SUN_RAY = [.734,.495,-.464] as const

interface LightProfile {
  readonly ray: readonly [number,number,number]
  readonly key: number
  readonly keyEnergy: number
  readonly sky: number
  readonly ground: number
  readonly fill: number
  readonly fog: number
  readonly extinction: number
  /** Existing arcane fixtures and surface effects use a continuous light phase. */
  readonly arcane: number
  readonly amber: number
}

export const illumination = {
  daylight: { ray:DAY_SUN_RAY,key:0xffdfa7,keyEnergy:2.85,sky:0x99d3df,ground:0x43897f,fill:1.11,fog:0x84b9df,extinction:.0202,arcane:0,amber:0 },
  sunset: { ray:[.847,.253,-.469],key:0xffaf6a,keyEnergy:2.28,sky:0x8895cf,ground:0x6d719e,fill:1.03,fog:0xb6a4bd,extinction:.0230,arcane:.44,amber:.075 },
  twilight: { ray:[.715,.528,-.458],key:0x90a9e2,keyEnergy:.73,sky:0x657cb0,ground:0x414e7a,fill:.83,fog:0x485b87,extinction:.0275,arcane:.94,amber:.16 },
  night: { ray:[.502,.622,-.601],key:0x82a8ee,keyEnergy:.36,sky:0x657fb3,ground:0x354f79,fill:.72,fog:0x34456d,extinction:.0258,arcane:1,amber:.21 },
} as const satisfies Record<typeof illuminationModes[number],LightProfile>
