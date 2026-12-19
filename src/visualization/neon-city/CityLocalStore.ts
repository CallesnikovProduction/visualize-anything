import { validateCityPlan } from './CityStudioModel.ts'
import type { CityCatalogDesign, CitySave, CityStorage } from './CityStudioModel.ts'

export const CITY_LOCAL_KEY = 'visualize-anything.city-studio.v1'
interface LocalData { getItem(key: string): string | null; setItem(key: string, data: string): void }

/** One atomic key prevents torn draft/publication state on quota errors or interrupted writes. */
export class CityLocalStore implements CityStorage {
  readonly #storage: () => LocalData
  constructor(storage: () => LocalData) { this.#storage = storage }

  load(catalog: ReadonlyMap<string, CityCatalogDesign>): CitySave {
    try {
      const raw = this.#storage().getItem(CITY_LOCAL_KEY)
      if (!raw || raw.length > 70_000) return {}
      const packet = JSON.parse(raw)
      if (typeof packet !== 'object' || packet === null || packet.version !== 1) return {}
      const { draft, published, revision, serial } = packet as Record<string, unknown>
      const publishedPlan = validateCityPlan(published, catalog)
      return {
        draft: validateCityPlan(draft, catalog),
        published: publishedPlan ?? null,
        revision: publishedPlan && typeof revision === 'number' && Number.isSafeInteger(revision) && revision > 0 ? revision : 0,
        serial: typeof serial === 'number' && Number.isInteger(serial) && serial >= 0 && serial <= 999_999_999 ? serial : 0,
      }
    } catch { return {} }
  }

  save(save: Required<CitySave>): boolean {
    try { this.#storage().setItem(CITY_LOCAL_KEY, JSON.stringify({ version: 1, ...save })); return true }
    catch { return false }
  }
}
