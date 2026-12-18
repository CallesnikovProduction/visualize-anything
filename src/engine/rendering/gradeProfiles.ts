import type { AtmosphereMode } from '../../core/contracts'

type RGB=readonly [number,number,number]
export type ToneMapper='aces'|'agx'
export interface GradeProfile {
  readonly exposure:number
  readonly contrast:number
  readonly vibrance:number
  readonly saturation:number
  readonly midtone:number
  readonly shadowLift:number
  readonly shoulder:number
  readonly white:RGB
  readonly shade:RGB
  readonly highlight:RGB
}

/** Exposure and color are intentionally stable across renderer quality and movement. */
export const sceneGrade:Readonly<Record<AtmosphereMode,GradeProfile>>={
  daylight:{exposure:1.20,contrast:1.028,vibrance:.134,saturation:1.013,midtone:1.041,shadowLift:.036,shoulder:.126,
    white:[1.026,1.012,.979],shade:[.82,1.075,1.10],highlight:[1.108,1.017,.90]},
  sunset:{exposure:1.18,contrast:1.017,vibrance:.108,saturation:1.017,midtone:1.036,shadowLift:.043,shoulder:.151,
    white:[1.045,.987,.990],shade:[.95,.91,1.178],highlight:[1.154,1.0,.868]},
  twilight:{exposure:1.14,contrast:1.006,vibrance:.116,saturation:1.0,midtone:1.044,shadowLift:.058,shoulder:.168,
    white:[1.004,1.0,1.026],shade:[.92,.986,1.145],highlight:[1.088,1.019,.985]},
  night:{exposure:1.10,contrast:.999,vibrance:.068,saturation:.992,midtone:1.048,shadowLift:.058,shoulder:.183,
    white:[.984,1.004,1.044],shade:[.873,1.028,1.173],highlight:[1.066,1.015,.986]},
}

/** Selected after like-for-like ACES/AgX screenshots. One mapper, all looks. */
export const productionToneMapper:ToneMapper='aces'
