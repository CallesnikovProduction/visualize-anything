import type { AtmosphereMode } from '../core/contracts'
import type { RenderQuality } from '../engine/rendering/ViewportRenderer'
import type { InformationAnchor } from '../interaction/SpatialInteraction'

const at = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id)
  if (!node) throw new Error('Missing interface element: ' + id)
  return node as T
}

type Panel = 'entry' | 'settings' | 'city' | 'none'

/** Accessible document UI; it neither knows about Three.js nor holds world state. */
export class ExplorerHud {
  readonly viewport = at('viewport')
  readonly #abort = new AbortController()
  readonly #entry = at('entry-panel')
  readonly #enter = at<HTMLButtonElement>('enter')
  readonly #resume = at<HTMLButtonElement>('resume')
  readonly #settings = at('settings-panel')
  readonly #city = at('city-panel')
  readonly #fade = at('fade')
  readonly #heading = at('heading')
  readonly #region = at('region')
  readonly #mode = at('world-mode')
  readonly #hint = at('context')
  readonly #atmosphere = at<HTMLSelectElement>('atmosphere')
  readonly #quality = at<HTMLSelectElement>('quality')
  panel: Panel = 'entry'

  connect(args: { capture: () => void, settings: () => void, onAtmosphere: (m: AtmosphereMode) => void, onQuality: (q: RenderQuality) => void }): void {
    const opts = { signal: this.#abort.signal }
    for (const id of ['enter', 'resume', 'city-return']) at(id).addEventListener('click', args.capture, opts)
    for (const id of ['settings', 'entry-settings']) at(id).addEventListener('click', args.settings, opts)
    this.#atmosphere.addEventListener('change', () => args.onAtmosphere(this.#atmosphere.value === 'twilight' ? 'twilight' : 'daylight'), opts)
    this.#quality.addEventListener('change', () => {
      const value = this.#quality.value
      args.onQuality(value === 'low' || value === 'high' ? value : 'balanced')
    }, opts)
  }

  show(panel: Panel): void {
    this.panel = panel
    this.#entry.hidden = panel !== 'entry'
    this.#settings.hidden = panel !== 'settings'
    this.#city.hidden = panel !== 'city'
    if (panel === 'settings') this.#atmosphere.focus({ preventScroll: true })
    if (panel === 'city') at('city-return').focus({ preventScroll: true })
  }

  ready(): void {
    this.#enter.disabled = false
    this.#resume.disabled = false
  }

  entering(active: boolean): void {
    this.#entry.inert = this.#settings.inert = active
  }

  setMode(mode: AtmosphereMode): void {
    this.#atmosphere.value = mode
    this.#mode.textContent = mode === 'daylight' ? 'Дневной свет' : 'Сумерки'
  }

  setQuality(quality: RenderQuality): void { this.#quality.value = quality }
  fade(opacity: number): void { this.#fade.style.opacity = String(opacity) }

  context(target?: InformationAnchor): void {
    const cached = this.#hint.dataset.target
    if (cached === (target?.id ?? '')) return
    this.#hint.dataset.target = target?.id ?? ''
    this.#hint.replaceChildren()
    this.#hint.hidden = !target
    if (!target) return
    const strong = document.createElement('strong')
    strong.textContent = target.name
    const detail = document.createElement('small')
    detail.textContent = target.description
    const action = document.createElement('kbd')
    action.textContent = 'ЛКМ'
    this.#hint.append(strong, detail, action, document.createTextNode(' открыть'))
  }

  cityModel(buildings: readonly {id: string; label: string; kind: string}[], links: readonly {from: string; to: string}[]): void {
    const select = at<HTMLSelectElement>('city-node')
    for (const node of buildings) {
      const option = document.createElement('option')
      option.value = node.id
      option.textContent = node.label
      select.append(option)
    }
    const update = () => {
      const target = buildings.find(n => n.id === select.value)
      const panel = at('city-details')
      if (!target) { panel.textContent = 'Нет элементов'; return }
      const connected = links.flatMap(l => l.from === target.id ? [l.to] : l.to === target.id ? [l.from] : [])
      const names = connected.map(id => buildings.find(n => n.id === id)?.label ?? id)
      const type: Record<string, string> = {core: 'Ядро', process: 'Обработка', storage: 'Хранилище', observability: 'Наблюдение'}
      panel.textContent = `${type[target.kind] ?? target.kind} · ${names.length ? 'Связи: ' + names.join(', ') : 'Нет связей'}.`
    }
    select.addEventListener('change', update, {signal: this.#abort.signal})
    update()
  }

  update(yaw: number, region: string): void {
    const deg = Math.round((360 - yaw * 180 / Math.PI % 360) % 360)
    const word = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8]
    const label = word + ' · ' + String(deg % 360).padStart(3, '0') + '°'
    if (this.#heading.textContent !== label) this.#heading.textContent = label
    if (this.#region.textContent !== region) this.#region.textContent = region
  }

  error(reason: string): void {
    at('entry-status').textContent = reason
    at('settings-status').textContent = reason
  }

  dispose(): void { this.#abort.abort() }
}
