import type { AtmosphereMode } from '../core/contracts'
import { atmosphereModes, isAtmosphereMode } from '../core/contracts'
import type { RenderQuality } from '../engine/rendering/ViewportRenderer'
import type { InformationAnchor } from '../interaction/SpatialInteraction'
import { mapHeading } from '../minimap/MapProjection'
import { HologramGallery } from './agents/HologramGallery'
import { HologramPreferenceStore } from './agents/HologramPreferences'
import './agents/gallery.css'

const moodLabels:Record<AtmosphereMode,string>={daylight:'Дневной свет',sunset:'Закат',twilight:'Сумерки',night:'Ночь'}

const at = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id)
  if (!node) throw new Error('Missing interface element: ' + id)
  return node as T
}

type Panel = 'entry' | 'settings' | 'city' | 'agents' | 'map' | 'none'
interface HudActions {
  enter(): void
  resume(): void
  returnToCity(): void
  settings(trigger: HTMLElement): void
  toggleAtmosphere(): void
  onAtmosphere(mode: AtmosphereMode): void
  onQuality(quality: RenderQuality): void
  onHudHidden(hidden:boolean):void
}

/** Accessible document UI; it neither knows about Three.js nor holds world state. */
export class ExplorerHud {
  readonly viewport = at('viewport')
  readonly minimap = at('minimap-root')
  readonly minimapPreferences = at('minimap-preferences')
  readonly #app = at('app')
  readonly #abort = new AbortController()
  readonly #entry = at('entry-panel')
  readonly #enter = at<HTMLButtonElement>('enter')
  readonly #resume = at<HTMLButtonElement>('resume')
  readonly #resumeLabel = at('resume-label')
  readonly #settingsButton = at<HTMLButtonElement>('settings')
  readonly #entrySettings = at<HTMLButtonElement>('entry-settings')
  readonly #cityReturn = at<HTMLButtonElement>('city-return')
  readonly #cityStatus = at('city-status')
  readonly #settings = at('settings-panel')
  readonly #city = at('city-panel')
  readonly #agents = at('agents-panel')
  readonly #settingsAgents = at<HTMLButtonElement>('settings-agents')
  readonly #cityAgents = at<HTMLButtonElement>('city-agents')
  readonly #agentReturn = at<HTMLButtonElement>('agents-return')
  readonly #gallery = new HologramGallery(this.#agents, new HologramPreferenceStore(() => window.localStorage))
  readonly #fade = at('fade')
  readonly #heading = at('heading')
  readonly #region = at('region')
  readonly #mode = at<HTMLButtonElement>('world-mode')
  readonly #modeLabel = at('world-mode-label')
  readonly #hint = at('context')
  readonly #atmosphere = at<HTMLSelectElement>('atmosphere')
  readonly #quality = at<HTMLSelectElement>('quality')
  readonly #hideHud = at<HTMLInputElement>('hide-hud')
  #tipsDismissed=false
  #panel: Panel = 'entry'
  #agentInvoker?: { panel: 'settings' | 'city'; trigger: HTMLButtonElement }
  #entryInvoker: HTMLElement | undefined
  #pointerLocked = false
  #isEntering = false

  get panel(): Panel { return this.#panel }

  connect(actions: HudActions): void {
    const opts = { signal: this.#abort.signal }
    this.viewport.tabIndex = -1
    this.#resume.disabled = false
    this.#enter.addEventListener('click', actions.enter, opts)
    this.#resume.addEventListener('click', actions.resume, opts)
    this.#cityReturn.addEventListener('click', actions.returnToCity, opts)
    this.#settingsAgents.addEventListener('click', () => this.openAgents('settings', this.#settingsAgents), opts)
    this.#cityAgents.addEventListener('click', () => this.openAgents('city', this.#cityAgents), opts)
    this.#agentReturn.addEventListener('click', () => this.backFromAgents(), opts)
    for (const trigger of [this.#settingsButton, this.#entrySettings]) {
      trigger.addEventListener('click', () => actions.settings(trigger), opts)
    }
    this.#mode.addEventListener('click', actions.toggleAtmosphere, opts)
    this.#atmosphere.addEventListener('change', () => {
      const mode:unknown=this.#atmosphere.value
      if(isAtmosphereMode(mode))actions.onAtmosphere(mode)
    }, opts)
    this.#quality.addEventListener('change', () => {
      const value = this.#quality.value
      actions.onQuality(value === 'low' || value === 'high' ? value : 'balanced')
    }, opts)
    this.#hideHud.addEventListener('change',()=>actions.onHudHidden(this.#hideHud.checked),opts)
    this.#app.addEventListener('keydown', this.trapDialogFocus, opts)
    this.syncPanel()
  }

  show(panel: Panel): void {
    if (this.#panel === panel) return
    this.#panel = panel
    this.syncPanel()
    if (panel === 'settings') this.#atmosphere.focus({ preventScroll: true })
    if (panel === 'city') this.#cityReturn.focus({ preventScroll: true })
    if (panel === 'agents') this.#gallery.focus()
  }

  private openAgents(panel: 'settings' | 'city', trigger: HTMLButtonElement): void {
    if (this.#panel !== panel) return
    this.#agentInvoker = {panel, trigger}
    this.show('agents')
  }

  backFromAgents(): void {
    if (this.#panel !== 'agents') return
    const origin = this.#agentInvoker
    this.#agentInvoker = undefined
    this.show(origin?.panel ?? 'settings')
    if (origin?.trigger.isConnected) origin.trigger.focus({preventScroll:true})
  }

  settings(trigger?: HTMLElement): void {
    if (this.#panel === 'entry') this.#entryInvoker = trigger
    this.show('settings')
  }

  backToEntry(): void {
    this.show('entry')
    const target = this.#entryInvoker?.isConnected ? this.#entryInvoker : this.#enter
    this.#entryInvoker = undefined
    target.focus({ preventScroll: true })
  }

  worldEntered(): void { this.#resumeLabel.textContent = 'Вернуться в мир' }

  setHudHidden(hidden:boolean):void {
    this.#app.dataset.hudHidden=String(hidden)
    this.#hideHud.checked=hidden
  }

  hideTipsIf(learned:boolean):void {
    if (learned!==this.#tipsDismissed) {
      this.#tipsDismissed=learned
      this.#app.dataset.tipsDismissed=String(learned)
    }
  }

  pointerLock(active: boolean): void {
    this.#pointerLocked = active
    this.syncPanel()
  }

  focusWorld(): void { this.viewport.focus({ preventScroll: true }) }

  ready(): void { this.#enter.disabled = false }

  entering(active: boolean): void {
    this.#isEntering = active
    this.syncPanel()
  }

  setMode(mode: AtmosphereMode): void {
    const next=atmosphereModes[(atmosphereModes.indexOf(mode)+1)%atmosphereModes.length]
    this.#atmosphere.value=mode
    this.#app.dataset.atmosphere=mode
    this.#modeLabel.textContent=moodLabels[mode]
    this.#mode.setAttribute('aria-label','Время суток: '+moodLabels[mode])
    this.#mode.title='Следующий режим: '+moodLabels[next]
  }

  private syncPanel(): void {
    this.#app.dataset.panel = this.#panel
    this.#app.dataset.locked = String(this.#pointerLocked)
    this.#entry.hidden = this.#panel !== 'entry'
    this.#settings.hidden = this.#panel !== 'settings'
    this.#city.hidden = this.#panel !== 'city'
    this.#agents.hidden = this.#panel !== 'agents'
    this.#entry.inert = this.#isEntering
    const modal = this.#panel === 'settings' || this.#panel === 'city' || this.#panel === 'agents' || this.#panel === 'map'
    const hudLocked = modal || this.#pointerLocked || this.#isEntering
    this.#mode.inert = this.#settingsButton.inert = hudLocked
    this.#settingsButton.setAttribute('aria-expanded', String(this.#panel === 'settings'))
    this.#entrySettings.setAttribute('aria-expanded', String(this.#panel === 'settings'))
  }

  private readonly trapDialogFocus = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return
    const panel = this.#panel === 'settings' ? this.#settings : this.#panel === 'city' ? this.#city : this.#panel === 'agents' ? this.#agents : undefined
    if (!panel) return
    const items = Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]),select:not([disabled]),input:not([disabled]),summary,a[href]'))
      .filter(item => item.getClientRects().length > 0)
    const first = items[0], last = items.at(-1)
    if (!first || !last) return
    if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
      event.preventDefault()
      first.focus()
    }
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
    const deg = Math.round(mapHeading(yaw)) % 360
    const word = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8]
    const label = word + ' · ' + String(deg).padStart(3, '0') + '°'
    if (this.#heading.textContent !== label) this.#heading.textContent = label
    if (this.#region.textContent !== region) this.#region.textContent = region
  }

  error(reason: string): void {
    at('entry-status').textContent = reason
    at('settings-status').textContent = reason
    this.#cityStatus.textContent = reason
  }

  dispose(): void { this.#gallery.dispose(); this.#abort.abort() }
}
