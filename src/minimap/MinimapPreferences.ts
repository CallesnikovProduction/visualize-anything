import { mapCategories } from './contracts.ts'
import type { MapCategory, MinimapPreferences } from './contracts.ts'

export const mapZoom = { min: .65, max: 3.6, step: .2 } as const
export const mapOpacity = { min: .42, max: 1, step: .02 } as const
const clamp = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback

export const defaultMapPreferences: MinimapPreferences = Object.freeze({
  enabled:true,size:'medium',zoom:1.4,opacity:1,orientation:'north',categories:mapCategories,labels:true,autoCenter:true,
})

/** Validate persisted/user-supplied settings at the boundary. An empty filter is valid. */
export function sanitizeMinimapPreferences(raw: unknown): MinimapPreferences {
  const value = raw && typeof raw === 'object' ? raw as Partial<MinimapPreferences> : {}
  return {
    enabled: value.enabled !== false,
    size: value.size === 'small' || value.size === 'large' ? value.size : defaultMapPreferences.size,
    zoom: clamp(value.zoom, defaultMapPreferences.zoom, mapZoom.min, mapZoom.max),
    opacity: clamp(value.opacity, defaultMapPreferences.opacity, mapOpacity.min, mapOpacity.max),
    orientation: value.orientation === 'heading' ? 'heading' : 'north',
    categories: Array.isArray(value.categories) ? mapCategories.filter(category => value.categories?.includes(category)) : mapCategories,
    labels: value.labels !== false,
    autoCenter: value.autoCenter !== false,
  }
}

export function flipCategory(selected: readonly MapCategory[], category: MapCategory): readonly MapCategory[] {
  return selected.includes(category) ? selected.filter(item => item !== category)
    : mapCategories.filter(item => selected.includes(item) || item === category)
}
