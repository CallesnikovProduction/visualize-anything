import type { AtmosphereMode } from '../core/contracts'
import { atmosphereModes, isAtmosphereMode } from '../core/contracts'
import type { RenderQuality } from '../engine/rendering/ViewportRenderer'
import type { InformationAnchor } from '../interaction/SpatialInteraction'
import { mapHeading } from '../minimap/MapProjection'
import { HologramGallery } from './agents/HologramGallery'
import { HologramPreferenceStore } from './agents/HologramPreferences'
import './agents/gallery.css'
import { mountNeonCityStudio } from './neon-city/NeonCityStudio'
import type { CityStudioView } from './neon-city/NeonCityStudio'
import type { CityStudioPort } from '../visualization/neon-city/CityStudioModel.ts'

const moodLabels:Record<AtmosphereMode,string>={daylight:'Дневной свет',sunset:'Закат',twilight:'Сумерки',night:'Ночь'}

const at = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id)
  if (!node) throw new Error('Missing interface element: ' + id)
  return node as T
}

type Panel = 'entry' | 'settings' | 'city' | 'city-studio' | 'agents' | 'map' | 'none'
interface CityInfoNode { id:string; label:string; kind:string; detail?:string }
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
  readonly #cityNode = at<HTMLSelectElement>('city-node')
  readonly #cityDetails = at('city-details')
  readonly #studioFromSettings = at<HTMLButtonElement>('settings-city-studio')
  readonly #studioFromCity = at<HTMLButtonElement>('city-open-studio')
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
  #studio?: CityStudioView
  #studioInvoker?: { panel: 'settings' | 'city'; trigger: HTMLButtonElement }
  #cityBuildings: readonly CityInfoNode[] = []
  #cityLinks: readonly {from:string;to:string}[] = []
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
    this.#cityNode.addEventListener('change', this.updateCityDetails, opts)
    this.#studioFromSettings.addEventListener('click', () => this.openCityStudio('settings', this.#studioFromSettings), opts)
    this.#studioFromCity.addEventListener('click', () => this.openCityStudio('city', this.#studioFromCity), opts)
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
    if (this.#panel === 'city-studio') this.#studio?.hide()
    this.#panel = panel
    this.syncPanel()
    if (panel === 'settings') this.#atmosphere.focus({ preventScroll: true })
    if (panel === 'city') this.#cityReturn.focus({ preventScroll: true })
    if (panel === 'agents') this.#gallery.focus()
    if (panel === 'city-studio') this.#studio?.show()
  }

  mountCityStudio(port: CityStudioPort): void {
    this.#studio = mountNeonCityStudio(this.#app, port, () => this.backFromCityStudio())
  }

  tickCityStudio(elapsedSeconds:number): void {
    if(this.#panel==='city-studio') this.#studio?.update(elapsedSeconds)
  }

  private openCityStudio(panel: 'settings' | 'city', trigger: HTMLButtonElement): void {
    if (this.#panel !== panel || !this.#studio) return
    this.#studioInvoker = { panel, trigger }
    this.show('city-studio')
  }

  backFromCityStudio(): void {
    if (this.#panel !== 'city-studio') return
    const origin = this.#studioInvoker
    this.#studioInvoker = undefined
    this.show(origin?.panel ?? 'settings')
    if (origin?.trigger.isConnected) origin.trigger.focus({preventScroll:true})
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
    const modal = this.#panel === 'settings' || this.#panel === 'city' || this.#panel === 'city-studio' || this.#panel === 'agents' || this.#panel === 'map'
    const hudLocked = modal || this.#pointerLocked || this.#isEntering
    this.#mode.inert = this.#settingsButton.inert = hudLocked
    this.#settingsButton.setAttribute('aria-expanded', String(this.#panel === 'settings'))
    this.#entrySettings.setAttribute('aria-expanded', String(this.#panel === 'settings'))
  }

  private readonly trapDialogFocus = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return
    const panel = this.#panel === 'settings' ? this.#settings : this.#panel === 'city' ? this.#city : this.#panel === 'city-studio' ? this.#studio?.panel : this.#panel === 'agents' ? this.#agents : undefined
    if (!panel) return
    const items = Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]),select:not([disabled]),input:not([disabled]),summary,a[href],[tabindex="0"]'))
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

  cityModel(buildings: readonly CityInfoNode[], links: readonly {from: string; to: string}[], publication?: number): void {
    const previous = this.#cityNode.value
    this.#cityBuildings = buildings
    this.#cityLinks = links
    this.#cityNode.replaceChildren(...buildings.map(node => {
      const option = document.createElement('option')
      option.value = node.id
      option.textContent = node.label
      return option
    }))
    this.#cityNode.disabled = buildings.length === 0
    if (buildings.some(node => node.id === previous)) this.#cityNode.value = previous
    const authored = publication !== undefined
    at('city-node-label').textContent = authored ? 'Участок опубликованной модели' : 'Элемент демонстрационной модели'
    at('city-collection').textContent = authored ? 'AI CITY SANCTUARY · ВЕРСИЯ ' + publication : 'AI CITY SANCTUARY · ДЕМОНСТРАЦИЯ'
    at('city-source').textContent = authored ?
      'На столе последняя опубликованная версия. Изменения в мастерской не видны здесь до утверждения.' :
      'Обойди вокруг стола: здания и дуги связей стоят в трёхмерном пространстве. Город демонстрационный, он не подключён к живым агентам.'
    this.updateCityDetails()
  }

  private readonly updateCityDetails = (): void => {
    const target = this.#cityBuildings.find(node => node.id === this.#cityNode.value)
    if (!target) { this.#cityDetails.textContent = 'Нет элементов'; return }
    if (target.detail) { this.#cityDetails.textContent = target.detail; return }
    const connected = this.#cityLinks.flatMap(link => link.from === target.id ? [link.to] : link.to === target.id ? [link.from] : [])
    const names = connected.map(id => this.#cityBuildings.find(node => node.id === id)?.label ?? id)
    const type: Record<string, string> = {core: 'Ядро', process: 'Обработка', storage: 'Хранилище', observability: 'Наблюдение'}
    this.#cityDetails.textContent = `${type[target.kind] ?? target.kind} · ${names.length ? 'Связи: ' + names.join(', ') : 'Нет связей'}.`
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

  dispose(): void { this.#studio?.dispose(); this.#gallery.dispose(); this.#abort.abort() }
}
