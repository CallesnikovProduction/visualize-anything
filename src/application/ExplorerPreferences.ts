import { isAtmosphereMode } from '../core/contracts.ts'
import type { AtmosphereMode } from '../core/contracts'
import type { RenderQuality } from '../engine/rendering/ViewportRenderer'
import { defaultMapPreferences, sanitizeMinimapPreferences } from '../minimap/MinimapPreferences.ts'
import type { MinimapPreferences } from '../minimap/contracts'

export interface ExplorerPreferences {
  atmosphere: AtmosphereMode
  quality: RenderQuality
  minimap: MinimapPreferences
}
type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>
const key = 'visualize-anything.preferences.1'

/** Preferences survive a reload when storage is available, but never gate the world. */
export class ExplorerPreferenceStore {
  readonly #storage: () => PreferenceStorage

  constructor(storage: () => PreferenceStorage) { this.#storage = storage }

  load(): ExplorerPreferences {
    const preferences: ExplorerPreferences = { atmosphere: 'twilight', quality: 'balanced', minimap: defaultMapPreferences }
    try {
      const value: unknown = JSON.parse(this.#storage().getItem(key) ?? 'null')
      if (!value || typeof value !== 'object') return preferences
      if ('atmosphere' in value && isAtmosphereMode(value.atmosphere)) {
        preferences.atmosphere = value.atmosphere
      }
      if ('quality' in value && (value.quality === 'balanced' || value.quality === 'low' || value.quality === 'high')) {
        preferences.quality = value.quality
      }
      if ('minimap' in value) preferences.minimap = sanitizeMinimapPreferences(value.minimap)
    } catch { /* Storage can be unavailable; use the scene defaults. */ }
    return preferences
  }

  save(preferences: ExplorerPreferences): void {
    try { this.#storage().setItem(key, JSON.stringify(preferences)) } catch { /* optional local preference */ }
  }
}
