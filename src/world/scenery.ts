import type { Vec3 } from '../core/contracts'

export type IslandProfile = 'shelf'|'needle'|'cleft'|'terraced'|'split'
export interface SkyShelf {
  readonly id: string
  readonly position: Vec3
  readonly radii: readonly [number, number]
  readonly depth: number
  readonly yaw: number
  readonly profile: IslandProfile
  readonly seed: number
  readonly grove: number
  readonly ruin: 'none'|'frame'|'sanctum'
  readonly falls: 0|1|2
  readonly detail: 'middle'|'far'|'fragment'
}

/** Rock crests are scenery only; no collision, path or interactable is generated from these records. */
export const skyShelves: readonly SkyShelf[] = [
  {id:'sunlit-watch',position:[18.35,11.9,-31.1],radii:[7.65,4.83],depth:8.38,yaw:-.36,profile:'terraced',seed:382,grove:14,ruin:'frame',falls:2,detail:'middle'},
  {id:'north-west-tors',position:[-22,9.2,-45],radii:[5.92,4.10],depth:7.31,yaw:.51,profile:'shelf',seed:383,grove:8,ruin:'none',falls:1,detail:'far'},
  {id:'upper-east-sanctum',position:[46,17,-50],radii:[7.76,5.24],depth:10.52,yaw:-.25,profile:'needle',seed:384,grove:8,ruin:'sanctum',falls:1,detail:'far'},
  {id:'western-north-stack',position:[-32,1.6,-18],radii:[5.10,4.50],depth:6.40,yaw:.63,profile:'needle',seed:385,grove:9,ruin:'none',falls:1,detail:'middle'},
  {id:'lower-east-shelf',position:[29,4.6,2],radii:[6.78,4.18],depth:6.45,yaw:.48,profile:'shelf',seed:386,grove:9,ruin:'frame',falls:1,detail:'middle'},
  {id:'lower-north-east-scree',position:[20,-2.87,-13],radii:[4.84,3.94],depth:7.31,yaw:.87,profile:'cleft',seed:387,grove:6,ruin:'none',falls:0,detail:'middle'},
  // Fill the actual rear gap and silhouette intervals without building a repeated radial ring.
  {id:'broken-west-crown',position:[-38.7,12.6,26.4],radii:[8.20,6.44],depth:10.84,yaw:.93,profile:'cleft',seed:47119,grove:15,ruin:'frame',falls:1,detail:'middle'},
  {id:'southern-double-root',position:[6.5,-7.2,49],radii:[9.97,5.71],depth:9.31,yaw:-.64,profile:'split',seed:29140,grove:12,ruin:'none',falls:1,detail:'middle'},
  {id:'upper-south-east-terrace',position:[40.2,17.2,34],radii:[7.41,5.91],depth:14.22,yaw:-.82,profile:'terraced',seed:74305,grove:13,ruin:'sanctum',falls:2,detail:'middle'},
  {id:'west-chip',position:[-36.2,6.14,5.4],radii:[1.77,.98],depth:3.08,yaw:-.41,profile:'needle',seed:37244,grove:0,ruin:'none',falls:0,detail:'fragment'},
  {id:'south-scree',position:[-1.5,-11.91,53],radii:[2.30,1.41],depth:2.62,yaw:.56,profile:'split',seed:64809,grove:0,ruin:'none',falls:0,detail:'fragment'},
  {id:'east-needle',position:[34.2,12.85,37],radii:[1.35,1.20],depth:4.22,yaw:.25,profile:'needle',seed:30979,grove:0,ruin:'none',falls:0,detail:'fragment'},
  {id:'high-north-flake',position:[34.4,16.3,-51],radii:[1.28,1.05],depth:3.80,yaw:-.25,profile:'cleft',seed:60812,grove:0,ruin:'none',falls:0,detail:'fragment'},
]

/** Authored main-island silhouettes for the map backdrop, deliberately not POIs or traversable surfaces. */
export const floatingBackdrops: readonly Vec3[] = skyShelves.filter(shelf => shelf.detail !== 'fragment').map(shelf => shelf.position)

/** Low banks occlude selected undersides, leaving clear air between other shelves. */
export const skyCloudBanks: readonly Vec3[] = [
  [-13,-7.6,1],[15,-9.45,-5],[6,-10.70,18],[-20,-9,-37],[19,-6.4,-37],
  [-35,-6.6,5],[2,-16.2,42],[26,-8.1,33],
]
