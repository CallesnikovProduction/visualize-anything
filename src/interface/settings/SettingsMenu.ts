import { isAtmosphereMode } from '../../core/contracts'
import { SettingsScenery } from './SettingsScenery'
import './settings-menu.css'

const titles = {general:'Общие',graphics:'Графика',controls:'Управление',minimap:'Миникарта'} as const
type Section = keyof typeof titles
const isSection = (id: string | undefined): id is Section => id !== undefined && Object.hasOwn(titles,id)

function requireChild<T extends HTMLElement>(host:HTMLElement, selector:string):T {
  const child=host.querySelector<T>(selector)
  if(!child) throw new Error('Missing settings control: '+selector)
  return child
}

/** Presentational sections; world preferences still flow through ExplorerHud's controls. */
export class SettingsMenu {
  readonly #panel: HTMLElement
  readonly #scene: SettingsScenery
  readonly #select: HTMLSelectElement
  readonly #nav: HTMLButtonElement[]
  readonly #looks: HTMLButtonElement[]
  readonly #heading: HTMLElement
  readonly #atmosphere: HTMLElement
  readonly #graphics: HTMLElement
  readonly #controls: HTMLElement
  readonly #minimap: HTMLElement
  readonly #abort = new AbortController()
  #section: Section = 'general'

  constructor(panel: HTMLElement) {
    this.#panel=panel
    this.#scene=new SettingsScenery(requireChild(panel,'.settings-scene'))
    this.#select=requireChild(panel,'#atmosphere')
    this.#nav=Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-settings-section]'))
    this.#looks=Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-settings-mood]'))
    this.#heading=requireChild(panel,'#settings-section-title')
    this.#atmosphere=requireChild(panel,'#settings-atmosphere')
    this.#graphics=requireChild(panel,'#settings-graphics-controls')
    this.#controls=requireChild(panel,'#settings-controls')
    this.#minimap=requireChild(panel,'#settings-minimap')
    const events={signal:this.#abort.signal}
    for(const entry of this.#nav) entry.addEventListener('click',()=>{
      const section=entry.dataset.settingsSection
      if(isSection(section)) this.showSection(section)
    },events)
    for(const card of this.#looks) card.addEventListener('click',()=>{
      const mood:unknown=card.dataset.settingsMood
      if(!isAtmosphereMode(mood)) return
      this.#select.value=mood
      this.#select.dispatchEvent(new Event('change',{bubbles:true}))
      this.syncAtmosphere()
    },events)
    this.#select.addEventListener('change',()=>this.syncAtmosphere(),events)
    this.showSection(this.#section)
    this.syncAtmosphere()
  }

  private showSection(section:Section):void {
    this.#section=section
    this.#heading.textContent=titles[section]
    this.#atmosphere.hidden=section!=='general'
    this.#graphics.hidden=section!=='general'&&section!=='graphics'
    this.#controls.hidden=section!=='controls'
    this.#minimap.hidden=section!=='minimap'
    for(const button of this.#nav) button.setAttribute('aria-pressed',String(button.dataset.settingsSection===section))
    if(section==='minimap'){
      const mapPreferences=this.#minimap.querySelector('details')
      if(mapPreferences) mapPreferences.open=true
    }
  }

  /** The active atmosphere selects both the card and its separate scenic composition. */
  syncAtmosphere():void {
    const mood=this.#select.value
    const active=this.#looks.find(card=>card.dataset.settingsMood===mood)
    for(const card of this.#looks) card.setAttribute('aria-pressed',String(card===active))
    if(!isAtmosphereMode(mood)||!active) return
    this.#panel.dataset.settingsTheme=mood
    this.#scene.show(mood)
  }

  setVisible(visible:boolean):void { this.#scene.setVisible(visible) }

  focus():void {
    this.#nav.find(button=>button.dataset.settingsSection===this.#section)?.focus({preventScroll:true})
  }

  dispose():void { this.#abort.abort();this.#scene.dispose() }
}
