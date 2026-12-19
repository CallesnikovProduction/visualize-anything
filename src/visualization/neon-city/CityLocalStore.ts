import { validateCityPlan } from './CityStudioModel.ts'
import type { CityCatalogDesign, CitySave, CitySaveOutcome, CityStorage } from './CityStudioModel.ts'

export const CITY_LOCAL_KEY = 'visualize-anything.city-studio.v1'
interface LocalData { getItem(key: string): string | null; setItem(key: string, data: string): void }
function readPacket(raw: string | null): Record<string, unknown> {
  try {
    if (!raw || raw.length > 70_000) return {}
    const packet: unknown = JSON.parse(raw)
    if (typeof packet !== 'object' || packet === null || Array.isArray(packet) || !('version' in packet) || packet.version !== 1) return {}
    return packet as Record<string, unknown>
  } catch { return {} }
}
function readPublication(packet: Record<string, unknown>, catalog: ReadonlyMap<string, CityCatalogDesign>) {
  const published = validateCityPlan(packet.published, catalog) ?? null
  const revision = !published ? 0 : typeof packet.revision === 'number' && Number.isSafeInteger(packet.revision) && packet.revision > 0 ? packet.revision : 1
  return { published, revision }
}

/** Writes one packet; the version check rejects already-stale tabs, not simultaneous cross-tab writes. */
export class CityLocalStore implements CityStorage {
  readonly #storage: () => LocalData
  constructor(storage: () => LocalData) { this.#storage = storage }

  load(catalog: ReadonlyMap<string, CityCatalogDesign>): CitySave {
    try {
      const packet = readPacket(this.#storage().getItem(CITY_LOCAL_KEY))
      const { serial } = packet
      return {
        draft: validateCityPlan(packet.draft, catalog),
        ...readPublication(packet, catalog),
        serial: typeof serial === 'number' && Number.isInteger(serial) && serial >= 0 && serial <= 999_999_999 ? serial : 0,
      }
    } catch { return {} }
  }

  save(save: Required<CitySave>, expectedRevision: number, catalog: ReadonlyMap<string, CityCatalogDesign>): CitySaveOutcome {
    try {
      const storage = this.#storage()
      const current = readPublication(readPacket(storage.getItem(CITY_LOCAL_KEY)), catalog)
      if (current.revision !== expectedRevision) return 'stale'
      storage.setItem(CITY_LOCAL_KEY, JSON.stringify({ version: 1, ...save }))
      return 'saved'
    } catch { return 'unavailable' }
  }
}
