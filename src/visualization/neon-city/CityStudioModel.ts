/** City editing and placement are pure grid rules; neither view owns the blueprint. */
export type CityOrientation = 0 | 1 | 2 | 3
export interface CityLotDesign {
  readonly catalogId: string
  readonly width: number
  readonly depth: number
  readonly floors: number
  readonly orientation: CityOrientation
  readonly palette: string
  readonly emission: number
}
export interface CityLot extends CityLotDesign {
  readonly id: string
  /** Minimum corners of the quarter-turned footprint. East is +X, south is +Z. */
  readonly x: number
  readonly z: number
}
export interface CityPlan { readonly lots: readonly CityLot[] }
export type CityLotPatch = Partial<CityLotDesign>
export interface CityCatalogDesign {
  readonly id: string
  readonly footprint: readonly [number, number]
  readonly floors: number
}
export interface CityStudioSnapshot {
  readonly draft: CityPlan
  readonly published: CityPlan | null
  readonly revision: number
  readonly selectedId: string | null
  readonly canUndo: boolean
  readonly dirty: boolean
  readonly status: string
}
export interface CityStudioPort {
  snapshot(): CityStudioSnapshot
  subscribe(listener: (state: CityStudioSnapshot) => void): () => void
  select(lotId: string | null): void
  add(catalogId: string): boolean
  modify(lotId: string, patch: CityLotPatch): boolean
  remove(lotId: string): boolean
  undo(): boolean
  publish(): boolean
}
export const CITY_GRID = Object.freeze({ min: -12, max: 12, maxLots: 64, maxDimension: 3, maxFloors: 8 })
export const CITY_PALETTES = ['violet', 'cyan', 'magenta', 'amber'] as const
const DESIGN_FIELDS = ['catalogId', 'width', 'depth', 'floors', 'orientation', 'palette', 'emission'] as const
export const EMPTY_CITY: CityPlan = Object.freeze({ lots: Object.freeze([]) })

export function footprint(lot: Pick<CityLotDesign, 'width' | 'depth' | 'orientation'>): readonly [number, number] {
  return lot.orientation % 2 ? [lot.depth, lot.width] : [lot.width, lot.depth]
}
export function lotCenter(lot: CityLot): readonly [number, number] {
  const [width, depth] = footprint(lot)
  return [lot.x + width / 2, lot.z + depth / 2]
}
export function cityBounds(plan: CityPlan) {
  if (!plan.lots.length) return { minX: -.5, maxX: .5, minZ: -.5, maxZ: .5 }
  const spans = plan.lots.map(lot => [...lotCenter(lot), ...footprint(lot)] as const)
  return {
    minX: Math.min(...spans.map(([x, , w]) => x - w / 2)),
    maxX: Math.max(...spans.map(([x, , w]) => x + w / 2)),
    minZ: Math.min(...spans.map(([, z, , d]) => z - d / 2)),
    maxZ: Math.max(...spans.map(([, z, , d]) => z + d / 2)),
  }
}

function overlaps(a: CityLot, b: CityLot): boolean {
  const [aw, ad] = footprint(a), [bw, bd] = footprint(b)
  return a.x < b.x + bw && a.x + aw > b.x && a.z < b.z + bd && a.z + ad > b.z
}
function fits(lot: CityLot, lots: readonly CityLot[]): boolean {
  const [width, depth] = footprint(lot)
  return lot.x >= CITY_GRID.min && lot.x + width <= CITY_GRID.max &&
    lot.z >= CITY_GRID.min && lot.z + depth <= CITY_GRID.max &&
    !lots.some(other => other.id !== lot.id && overlaps(lot, other))
}

/** Search every shared edge position before refusing; priority east/south/west/north. */
function adjacent(lot: CityLot, anchor: CityLot, lots: readonly CityLot[]): CityLot | undefined {
  const [width, depth] = footprint(lot), [aw, ad] = footprint(anchor)
  const [ax, az] = lotCenter(anchor)
  const candidates: { lot: CityLot; side: number; score: number }[] = []
  const offer = (x: number, z: number, side: number) => {
    const candidate = { ...lot, x, z }, [cx, cz] = lotCenter(candidate)
    if (fits(candidate, lots)) candidates.push({ lot: candidate, side, score: Math.abs(cx - ax) + Math.abs(cz - az) })
  }
  for (let z = anchor.z - depth + 1; z < anchor.z + ad; z++) {
    offer(anchor.x + aw, z, 0)
    offer(anchor.x - width, z, 2)
  }
  for (let x = anchor.x - width + 1; x < anchor.x + aw; x++) {
    offer(x, anchor.z + ad, 1)
    offer(x, anchor.z - depth, 3)
  }
  return candidates.sort((a, b) => a.score - b.score || a.side - b.side || a.lot.x - b.lot.x || a.lot.z - b.lot.z)[0]?.lot
}

function planOf(lots: readonly CityLot[]): CityPlan {
  return Object.freeze({ lots: Object.freeze(lots.map(lot => Object.freeze({ ...lot }))) })
}
function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
}
function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}
function validatedDesign(input: Record<string, unknown>, catalog: ReadonlyMap<string, CityCatalogDesign>): CityLotDesign | undefined {
  const { catalogId, width, depth, floors, orientation, palette, emission } = input
  if (typeof catalogId !== 'string' || !catalog.has(catalogId) ||
      !integer(width, 1, CITY_GRID.maxDimension) || !integer(depth, 1, CITY_GRID.maxDimension) ||
      !integer(floors, 1, CITY_GRID.maxFloors) || !integer(orientation, 0, 3) ||
      typeof palette !== 'string' || !CITY_PALETTES.some(value => value === palette) ||
      !integer(emission, 0, 100)) return
  return { catalogId, width, depth, floors, orientation: orientation as CityOrientation, palette, emission }
}
export function validateCityPlan(input: unknown, catalog: ReadonlyMap<string, CityCatalogDesign>): CityPlan | undefined {
  if (!isRecord(input) || !Array.isArray(input.lots) || input.lots.length > CITY_GRID.maxLots) return
  const lots: CityLot[] = [], ids = new Set<string>()
  for (const row of input.lots) {
    if (!isRecord(row)) return
    const { id, x, z } = row, design = validatedDesign(row, catalog)
    if (!design || typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(id) || ids.has(id) ||
        !integer(x, CITY_GRID.min, CITY_GRID.max - 1) || !integer(z, CITY_GRID.min, CITY_GRID.max - 1)) return
    const lot = { id, x, z, ...design }
    if (!fits(lot, lots)) return
    lots.push(lot); ids.add(id)
  }
  return planOf(lots)
}

function samePlan(a: CityPlan, b: CityPlan | null): boolean {
  return b !== null && a.lots.length === b.lots.length && a.lots.every((lot, index) => {
    const other = b.lots[index]
    return lot.id === other.id && lot.x === other.x && lot.z === other.z && DESIGN_FIELDS.every(field => lot[field] === other[field])
  })
}

export interface CitySave {
  readonly draft?: CityPlan
  readonly published?: CityPlan | null
  readonly revision?: number
  readonly serial?: number
}
export type CitySaveOutcome = 'saved' | 'stale' | 'unavailable'
export interface CityStorage {
  load(catalog: ReadonlyMap<string, CityCatalogDesign>): CitySave
  save(save: Required<CitySave>, expectedRevision: number, catalog: ReadonlyMap<string, CityCatalogDesign>): CitySaveOutcome
}
const staleDraft = 'Другая вкладка уже обновила алтарь. Твои изменения остались в этом сеансе; перезагрузи, чтобы открыть актуальную версию.'
/** Draft remains editable if local storage is unavailable; publication requires a durable save. */
export class CityStudioModel implements CityStudioPort {
  readonly #catalog: ReadonlyMap<string, CityCatalogDesign>
  readonly #storage: CityStorage
  readonly #listeners = new Set<(state: CityStudioSnapshot) => void>()
  readonly #undo: { draft: CityPlan; selectedId: string | null }[] = []
  #draft: CityPlan
  #published: CityPlan | null
  #revision: number
  #serial: number
  #selectedId: string | null = null
  #status = ''

  constructor(catalog: readonly CityCatalogDesign[], storage: CityStorage, seed: CityPlan = EMPTY_CITY) {
    this.#catalog = new Map(catalog.map(asset => [asset.id, asset]))
    this.#storage = storage
    const saved = storage.load(this.#catalog)
    this.#published = saved.published ?? null
    this.#draft = saved.draft ?? this.#published ?? validateCityPlan(seed, this.#catalog) ?? EMPTY_CITY
    this.#revision = this.#published ? Math.max(1, saved.revision ?? 1) : 0
    const usedSerial = (lot: CityLot) => Number(/^lot-(\d{1,9})$/.exec(lot.id)?.[1] ?? 0)
    this.#serial = Math.max(0, saved.serial ?? 0, ...this.#draft.lots.map(usedSerial), ...(this.#published?.lots.map(usedSerial) ?? []))
  }

  snapshot(): CityStudioSnapshot {
    return { draft: this.#draft, published: this.#published, revision: this.#revision, selectedId: this.#selectedId,
      canUndo: this.#undo.length > 0, dirty: !samePlan(this.#draft, this.#published), status: this.#status }
  }
  subscribe(listener: (state: CityStudioSnapshot) => void): () => void {
    this.#listeners.add(listener)
    listener(this.snapshot())
    return () => { this.#listeners.delete(listener) }
  }
  select(lotId: string | null): void {
    if (lotId !== null && !this.#draft.lots.some(lot => lot.id === lotId)) return
    if (this.#selectedId === lotId) return
    this.#selectedId = lotId
    this.#status = ''
    this.#notify()
  }
  add(catalogId: string): boolean {
    const variant = this.#catalog.get(catalogId)
    if (!variant) return this.#reject('Этот объект отсутствует в каталоге.')
    if (this.#draft.lots.length >= CITY_GRID.maxLots) return this.#reject('Достигнут предел участков города.')
    if (this.#serial >= 999_999_999) return this.#reject('Достигнут предел идентификаторов города.')
    const raw = { catalogId, width: variant.footprint[0], depth: variant.footprint[1], floors: variant.floors, orientation: 0, palette: 'violet', emission: 68 }
    const design = validatedDesign(raw, this.#catalog)
    if (!design) return this.#reject('Размер этого варианта не поддерживается.')
    const id = 'lot-' + (this.#serial + 1)
    const lot = { id, x: Math.ceil(-design.width / 2) || 0, z: Math.ceil(-design.depth / 2) || 0, ...design }
    const anchor = this.#draft.lots.find(other => other.id === this.#selectedId) ?? this.#draft.lots.at(-1)
    const placed = anchor ? adjacent(lot, anchor, this.#draft.lots) : lot
    if (!placed) return this.#reject('Рядом нет места. Выбери другой участок или меньший объект.')
    this.#serial++
    return this.#edit([...this.#draft.lots, placed], id, 'Объект добавлен в черновик.')
  }
  modify(lotId: string, patch: CityLotPatch): boolean {
    const current = this.#draft.lots.find(lot => lot.id === lotId)
    if (!current) return this.#reject('Участок не найден.')
    const design = { ...current }
    for (const field of DESIGN_FIELDS) {
      if (Object.hasOwn(patch, field)) Object.assign(design, { [field]: patch[field] })
    }
    const validated = validatedDesign(design, this.#catalog)
    if (!validated) return this.#reject('Недопустимый размер, этажность, поворот или цвет.')
    const next = { id: current.id, x: current.x, z: current.z, ...validated }
    if (!fits(next, this.#draft.lots)) return this.#reject('После изменения участок пересекает соседний или выходит за сетку.')
    if (DESIGN_FIELDS.every(field => current[field] === next[field])) return true
    return this.#edit(this.#draft.lots.map(lot => lot.id === lotId ? next : lot), lotId, 'Участок изменён в черновике.')
  }
  remove(lotId: string): boolean {
    const remaining = this.#draft.lots.filter(lot => lot.id !== lotId)
    if (remaining.length === this.#draft.lots.length) return this.#reject('Участок не найден.')
    return this.#edit(remaining, this.#selectedId === lotId ? null : this.#selectedId, 'Участок удалён из черновика.')
  }
  undo(): boolean {
    const previous = this.#undo.pop()
    if (!previous) return this.#reject('Нет изменений для отмены.')
    this.#draft = previous.draft
    this.#selectedId = previous.selectedId
    this.#draftStatus('Последнее изменение черновика отменено.', 'Изменение отменено только в этом сеансе.')
    this.#notify()
    return true
  }
  publish(): boolean {
    if (samePlan(this.#draft, this.#published)) return this.#reject('Этот чертёж уже опубликован.')
    if (this.#revision >= Number.MAX_SAFE_INTEGER) return this.#reject('Достигнут предел версий города.')
    const published = planOf(this.#draft.lots), revision = this.#revision + 1
    const outcome = this.#save(published, revision)
    if (outcome === 'stale') return this.#reject(staleDraft)
    if (outcome === 'unavailable') return this.#reject('Не удалось записать город на устройстве. Алтарь не изменён.')
    this.#published = published
    this.#revision = revision
    this.#status = 'Город опубликован на западном алтаре.'
    this.#notify()
    return true
  }

  #save(published = this.#published, revision = this.#revision): CitySaveOutcome {
    return this.#storage.save({ draft: this.#draft, published, revision, serial: this.#serial }, this.#revision, this.#catalog)
  }
  #draftStatus(saved: string, unavailable: string): void {
    const outcome = this.#save()
    this.#status = outcome === 'saved' ? saved : outcome === 'stale' ? staleDraft : unavailable
  }
  #edit(lots: readonly CityLot[], selectedId: string | null, message: string): boolean {
    this.#undo.push({ draft: this.#draft, selectedId: this.#selectedId })
    if (this.#undo.length > 48) this.#undo.shift()
    this.#draft = planOf(lots)
    this.#selectedId = selectedId
    this.#draftStatus(message, 'Изменения доступны только в этом сеансе. Хранилище недоступно.')
    this.#notify()
    return true
  }
  #reject(message: string): false { this.#status = message; this.#notify(); return false }
  #notify(): void { const state = this.snapshot(); for (const listener of this.#listeners) listener(state) }
}
