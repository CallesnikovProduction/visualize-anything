/** Local demonstration identities. These are not connections, jobs or agent sessions. */
export const demoAgents = [
  { id: 'navigator', title: 'Навигатор', role: 'Координация', detail: 'Распределяет работу между условными исполнителями и собирает общий результат.' },
  { id: 'analyst', title: 'Аналитик', role: 'Исследование', detail: 'Разбирает исходные данные и отмечает вопросы, которые требуют проверки.' },
  { id: 'maker', title: 'Исполнитель', role: 'Реализация', detail: 'Создаёт результат по заданным условиям и передаёт его на проверку.' },
  { id: 'reviewer', title: 'Ревизор', role: 'Проверка', detail: 'Сверяет результат с условиями и отделяет найденные ошибки от предположений.' },
] as const
export type AgentId = (typeof demoAgents)[number]['id']
export const hologramPalettes = ['violet', 'cyan', 'amber'] as const
export const hologramStyles = ['line', 'solid'] as const
export type HologramPalette = (typeof hologramPalettes)[number]
export type HologramStyle = (typeof hologramStyles)[number]

export interface HologramPreferences {
  selected: AgentId
  visible: readonly AgentId[]
  palette: HologramPalette
  style: HologramStyle
  motion: boolean
  yaw: number
  zoom: number
}

type OptionalStorage = Pick<Storage, 'getItem' | 'setItem'>
const storageKey = 'visualize-anything.agent-holograms.1'
const initialIds = demoAgents.map(agent => agent.id)

export function defaultHologramPreferences(): HologramPreferences {
  return { selected: 'navigator', visible: [...initialIds], palette: 'violet', style: 'line', motion: false, yaw: -18, zoom: 1 }
}

/** Ignore unknown or malformed settings, and keep at least one selectable demo agent. */
export function sanitizeHologramPreferences(value: unknown): HologramPreferences {
  const d = defaultHologramPreferences()
  if (!value || typeof value !== 'object') return d
  const obj = value as Record<string, unknown>
  const requested = obj.visible
  const enabled = Array.isArray(requested) ? initialIds.filter(id => requested.includes(id)) : initialIds
  const visible = enabled.length ? enabled : d.visible
  return {
    visible,
    selected: visible.find(id => id === obj.selected) ?? visible[0],
    palette: hologramPalettes.find(palette => palette === obj.palette) ?? d.palette,
    style: hologramStyles.find(style => style === obj.style) ?? d.style,
    motion: typeof obj.motion === 'boolean' ? obj.motion : d.motion,
    yaw: typeof obj.yaw === 'number' && Number.isFinite(obj.yaw) ? ((obj.yaw + 180) % 360 + 360) % 360 - 180 : d.yaw,
    zoom: typeof obj.zoom === 'number' && Number.isFinite(obj.zoom) ? Math.min(1.45, Math.max(.72, obj.zoom)) : d.zoom,
  }
}

/** Change roster visibility while retaining a valid selected identity. */
export function setHologramVisible(prefs: HologramPreferences, id: AgentId, enabled: boolean): HologramPreferences {
  const visible = enabled ? [...prefs.visible, id] : prefs.visible.filter(agent => agent !== id)
  return visible.length ? sanitizeHologramPreferences({ ...prefs, visible }) : prefs
}

/** Browser persistence is optional; denied storage does not prevent local editing. */
export class HologramPreferenceStore {
  readonly #storage: () => OptionalStorage

  constructor(storage: () => OptionalStorage) { this.#storage = storage }

  load(): HologramPreferences {
    try { return sanitizeHologramPreferences(JSON.parse(this.#storage().getItem(storageKey) ?? 'null')) }
    catch { return defaultHologramPreferences() }
  }

  save(prefs: HologramPreferences): void {
    try { this.#storage().setItem(storageKey, JSON.stringify(prefs)) }
    catch { /* Optional local storage may be denied or full. */ }
  }
}
