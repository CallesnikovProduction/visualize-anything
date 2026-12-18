import type { AtmosphereMode, PlayerSnapshot, Vec3 } from '../core/contracts'

/** Ground plane coordinates [east X, south Z], or [horizontal, vertical] canvas pixels after projecting. */
export type MapPoint = readonly [number, number]
export type MapBounds = Readonly<{minX: number; maxX: number; minZ: number; maxZ: number}>
export type MapProjection = Readonly<{
  center: MapPoint
  origin: MapPoint
  pixelsPerMeter: number
  /** North-up is zero. A positive Three.js camera yaw here rotates the view heading-up. */
  angle: number
}>

export const mapCategories = ['altar','station','portal','spawn','landmark','interactive','transition','custom','target'] as const
export type MapCategory = typeof mapCategories[number]
export const mapCategoryLabels: Readonly<Record<MapCategory,string>> = {
  altar:'Алтари', station:'Станции', portal:'Порталы', spawn:'Точки появления', landmark:'Архитектура',
  interactive:'Интерактивные объекты', transition:'Переходы', custom:'Мои отметки', target:'Активная цель',
}

export interface MapShape {
  readonly id: string
  readonly kind: 'land' | 'shallows' | 'water' | 'path' | 'architecture' | 'forest' | 'blocked'
  readonly polygon: readonly MapPoint[]
  readonly levelId?: string
}

export interface MapPoi {
  readonly id: string
  readonly kind: MapCategory
  readonly label: string
  readonly position: Vec3
  readonly priority: number
  readonly levelId: string
}

export interface MapLevel {
  readonly id: string
  readonly label: string
  readonly islandId: string
  readonly connectedTo: readonly string[]
}

export interface MapModel {
  readonly bounds: MapBounds
  readonly shapes: readonly MapShape[]
  readonly pois: readonly MapPoi[]
  readonly levels: readonly MapLevel[]
  levelAt(position: Vec3): MapLevel | undefined
  surfaceAt(point: MapPoint): {position: Vec3; level: MapLevel} | undefined
}

export interface MinimapPreferences {
  readonly enabled: boolean
  readonly size: 'small'|'medium'|'large'
  readonly zoom: number
  readonly opacity: number
  readonly orientation: 'north'|'heading'
  readonly categories: readonly MapCategory[]
  readonly labels: boolean
  readonly autoCenter: boolean
}
export type MapPresentation = 'hidden'|'play'|'compact'|'full'

export interface MinimapFrame {
  readonly presentation: MapPresentation
  readonly atmosphere: AtmosphereMode
  readonly player: PlayerSnapshot
  readonly level: MapLevel | undefined
  readonly center: MapPoint
  readonly preferences: MinimapPreferences
  readonly points: readonly MapPoi[]
  readonly target: MapPoi | undefined
  readonly notice?: string
}

export interface MinimapActions {
  close(): void
  openFull(): void
  zoom(delta: number): void
  recenter(): void
  toggleOrientation(): void
  toggleFilter(category: MapCategory): void
  select(id: string): void
  place(point: MapPoint): void
  clearTarget(): void
  pan(center: MapPoint): void
}
