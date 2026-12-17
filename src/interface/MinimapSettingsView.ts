import { mapCategories, mapCategoryLabels } from '../minimap/contracts'
import type { MapCategory, MinimapPreferences } from '../minimap/contracts'
import { mapOpacity, mapZoom } from '../minimap/MinimapPreferences'

function option(value: string,label: string): HTMLOptionElement {
  const node = document.createElement('option')
  node.value = value
  node.textContent = label
  return node
}

function labelled(label: string, control: HTMLElement): HTMLLabelElement {
  const node = document.createElement('label')
  node.className = 'map-setting-row'
  const text = document.createElement('span')
  text.textContent = label
  node.append(text,control)
  return node
}

function check(id: string): HTMLInputElement {
  const input = document.createElement('input')
  input.id = id
  input.type = 'checkbox'
  return input
}

function range(id: string, limits: {min:number;max:number;step:number}): HTMLInputElement {
  const input = document.createElement('input')
  input.id = id
  input.type = 'range'
  input.min = String(limits.min)
  input.max = String(limits.max)
  input.step = String(limits.step)
  return input
}

/** Native settings fields, no world/rendering ownership. */
export class MinimapSettingsView {
  readonly button: HTMLButtonElement
  readonly #details: HTMLDetailsElement
  readonly #enabled = check('map-enabled')
  readonly #labels = check('map-labels')
  readonly #centering = check('map-auto-center')
  readonly #opacity = range('map-opacity',mapOpacity)
  readonly #zoom = range('map-zoom',mapZoom)
  readonly #size = document.createElement('select')
  readonly #orientation = document.createElement('select')
  readonly #categories = new Map<MapCategory,HTMLInputElement>()
  readonly #abort = new AbortController()

  constructor(host: HTMLElement, change: (patch: Partial<MinimapPreferences>)=>void, open: ()=>void) {
    this.#details = document.createElement('details')
    this.#details.className = 'map-preferences'
    const summary = document.createElement('summary')
    summary.textContent = 'Миникарта'
    this.#size.id = 'map-size'
    this.#size.append(option('small','Малая'),option('medium','Средняя'),option('large','Большая'))
    this.#orientation.id = 'map-orientation'
    this.#orientation.append(option('north','Север вверху'),option('heading','По направлению взгляда'))
    const filters = document.createElement('fieldset')
    filters.className = 'map-category-settings'
    const legend = document.createElement('legend')
    legend.textContent = 'Категории отметок'
    filters.append(legend)
    for (const category of mapCategories) {
      const item = check('map-category-'+category)
      this.#categories.set(category,item)
      filters.append(labelled(mapCategoryLabels[category],item))
    }
    this.button = document.createElement('button')
    this.button.type = 'button'
    this.button.id = 'open-map'
    this.button.className = 'map-settings-open'
    this.button.textContent = 'Открыть полную карту'
    const grid = document.createElement('div')
    grid.className = 'map-settings-grid'
    grid.append(labelled('Показывать в мире',this.#enabled),labelled('Размер',this.#size),
      labelled('Масштаб',this.#zoom),labelled('Непрозрачность',this.#opacity),labelled('Ориентация',this.#orientation),
      labelled('Подписи',this.#labels),labelled('Следовать за игроком',this.#centering),filters,this.button)
    this.#details.append(summary,grid)
    host.append(this.#details)
    const opts={signal:this.#abort.signal}
    this.#enabled.addEventListener('change',()=>change({enabled:this.#enabled.checked}),opts)
    this.#labels.addEventListener('change',()=>change({labels:this.#labels.checked}),opts)
    this.#centering.addEventListener('change',()=>change({autoCenter:this.#centering.checked}),opts)
    this.#size.addEventListener('change',()=>change({size:this.#size.value === 'small' || this.#size.value === 'large' ? this.#size.value : 'medium'}),opts)
    this.#orientation.addEventListener('change',()=>change({orientation:this.#orientation.value === 'heading' ? 'heading' : 'north'}),opts)
    this.#zoom.addEventListener('change',()=>change({zoom:this.#zoom.valueAsNumber}),opts)
    this.#opacity.addEventListener('change',()=>change({opacity:this.#opacity.valueAsNumber}),opts)
    filters.addEventListener('change',()=>change({categories:mapCategories.filter(category=>this.#categories.get(category)?.checked)}),opts)
    this.button.addEventListener('click',open,opts)
  }

  sync(preferences: MinimapPreferences): void {
    this.#enabled.checked = preferences.enabled
    this.#labels.checked = preferences.labels
    this.#centering.checked = preferences.autoCenter
    this.#size.value = preferences.size
    this.#orientation.value = preferences.orientation
    this.#zoom.value = String(preferences.zoom)
    this.#zoom.setAttribute('aria-valuetext',Math.round(preferences.zoom*100)+'%')
    this.#opacity.value = String(preferences.opacity)
    this.#opacity.setAttribute('aria-valuetext',Math.round(preferences.opacity*100)+'%')
    for (const [category,item] of this.#categories) item.checked = preferences.categories.includes(category)
  }

  dispose(): void {
    this.#abort.abort()
    this.#details.remove()
  }
}
