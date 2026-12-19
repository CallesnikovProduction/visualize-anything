import {
  defaultHologramPreferences, demoAgents, HologramPreferenceStore, sanitizeHologramPreferences, setHologramVisible,
} from './HologramPreferences.ts'
import type { AgentId, HologramPreferences } from './HologramPreferences.ts'
import { projectHologram } from './HologramGeometry.ts'
import { dressHologramStage } from './HologramStage.ts'
import './hologram-stage.css'

const child = <T extends HTMLElement>(parent: HTMLElement, id: string): T => {
  const node = parent.querySelector<T>('#' + id)
  if (!node) throw new Error('Missing hologram interface: ' + id)
  return node
}

/** The gallery updates only its own DOM. It does not own player state or a render loop. */
export class HologramGallery {
  readonly #select: HTMLSelectElement
  readonly #palette: HTMLSelectElement
  readonly #style: HTMLSelectElement
  readonly #motion: HTMLInputElement
  readonly #roster: HTMLElement
  readonly #preview: HTMLElement
  readonly #title: HTMLElement
  readonly #role: HTMLElement
  readonly #description: HTMLElement
  readonly #rosterStatus: HTMLElement
  readonly #reset: HTMLButtonElement
  readonly #registry: HTMLElement
  readonly #mesh: SVGGElement
  readonly #emitter: SVGGElement
  #geometryKey = ''
  readonly #zoomOut: HTMLButtonElement
  readonly #zoomIn: HTMLButtonElement
  readonly #abort = new AbortController()
  readonly #checkboxes = new Map<AgentId, HTMLInputElement>()
  #preferences: HologramPreferences
  #visibleKey = ''
  readonly #cards = new Map<AgentId, HTMLButtonElement>()

  constructor(readonly panel: HTMLElement, private readonly store: HologramPreferenceStore) {
    this.#select = child<HTMLSelectElement>(panel, 'agent-select')
    this.#palette = child<HTMLSelectElement>(panel, 'agent-palette')
    this.#style = child<HTMLSelectElement>(panel, 'agent-style')
    this.#motion = child<HTMLInputElement>(panel, 'agent-motion')
    this.#roster = child<HTMLElement>(panel, 'agent-roster')
    this.#preview = child<HTMLElement>(panel, 'agent-preview')
    dressHologramStage(this.#preview)
    this.#title = child<HTMLElement>(panel, 'agent-name')
    this.#role = child<HTMLElement>(panel, 'agent-role')
    this.#description = child<HTMLElement>(panel, 'agent-description')
    this.#rosterStatus = child<HTMLElement>(panel, 'agent-roster-status')
    this.#reset = child<HTMLButtonElement>(panel, 'agent-reset')
    this.#registry = child<HTMLElement>(panel, 'agent-registry')
    const mesh = panel.querySelector<SVGGElement>('#agent-mesh')
    const emitter = panel.querySelector<SVGGElement>('#agent-emitter')
    if (!mesh || !emitter) throw new Error('Missing hologram projection layers')
    this.#mesh = mesh
    this.#emitter = emitter
    this.#zoomOut = child<HTMLButtonElement>(panel, 'agent-zoom-out')
    this.#zoomIn = child<HTMLButtonElement>(panel, 'agent-zoom-in')
    this.#preferences = store.load()
    const options = { signal: this.#abort.signal }
    for (const agent of demoAgents) {
      const row = document.createElement('label')
      const checkbox = document.createElement('input')
      const title = document.createElement('span')
      checkbox.type = 'checkbox'
      checkbox.value = agent.id
      title.textContent = agent.title
      row.append(checkbox, title)
      this.#roster.append(row)
      this.#checkboxes.set(agent.id, checkbox)
      const card = document.createElement('button')
      const mark = document.createElement('span')
      const text = document.createElement('strong')
      card.type = 'button'
      card.className = 'agent-card'
      card.dataset.sigil = agent.id
      mark.className = 'agent-card-mark'
      mark.setAttribute('aria-hidden', 'true')
      text.textContent = agent.title
      card.append(mark, text)
      card.addEventListener('click', () => this.change({ selected: agent.id }), options)
      this.#registry.append(card)
      this.#cards.set(agent.id, card)
      checkbox.addEventListener('change', () => this.update(setHologramVisible(this.#preferences, agent.id, checkbox.checked)), options)
    }
    this.#select.addEventListener('change', () => this.change({ selected: this.#select.value }), options)
    this.#palette.addEventListener('change', () => this.change({ palette: this.#palette.value }), options)
    this.#style.addEventListener('change', () => this.change({ style: this.#style.value }), options)
    this.#motion.addEventListener('change', () => this.change({ motion: this.#motion.checked }), options)
    child(panel, 'agent-turn-left').addEventListener('click', () => this.change({ yaw: this.#preferences.yaw - 30 }), options)
    child(panel, 'agent-turn-right').addEventListener('click', () => this.change({ yaw: this.#preferences.yaw + 30 }), options)
    this.#zoomOut.addEventListener('click', () => this.change({ zoom: this.#preferences.zoom - .16 }), options)
    this.#zoomIn.addEventListener('click', () => this.change({ zoom: this.#preferences.zoom + .16 }), options)
    child(panel, 'agent-view-reset').addEventListener('click', () => {
      const { yaw, zoom } = defaultHologramPreferences()
      this.change({ yaw, zoom })
    }, options)
    this.#reset.addEventListener('click', () => this.update(defaultHologramPreferences()), options)
    this.render()
  }

  focus(): void { this.#select.focus({preventScroll: true}) }
  dispose(): void { this.#abort.abort() }

  private change(patch: Record<string, unknown>): void {
    this.update(sanitizeHologramPreferences({ ...this.#preferences, ...patch }))
  }

  private update(prefs: HologramPreferences): void {
    this.#preferences = prefs
    this.store.save(prefs)
    this.render()
  }

  private render(): void {
    const { visible, selected, palette, style, motion, yaw, zoom } = this.#preferences
    const key = visible.join(',')
    if (key !== this.#visibleKey) {
      this.#visibleKey = key
      this.#select.replaceChildren(...demoAgents.filter(agent => visible.includes(agent.id)).map(agent => {
        const option = document.createElement('option')
        option.value = agent.id
        option.textContent = agent.title
        return option
      }))
    }
    this.#select.value = selected
    this.#palette.value = palette
    this.#style.value = style
    this.#motion.checked = motion
    this.#preview.dataset.palette = palette
    this.#preview.dataset.style = style
    this.#preview.dataset.motion = String(motion)
    this.renderMesh(selected,yaw,zoom)
    this.#zoomOut.disabled = zoom <= .72
    this.#zoomIn.disabled = zoom >= 1.45
    for (const [id, card] of this.#cards) {
      card.hidden = !visible.includes(id)
      card.setAttribute('aria-pressed', String(id === selected))
    }
    for (const [id, input] of this.#checkboxes) {
      input.checked = visible.includes(id)
      input.disabled = input.checked && visible.length === 1
    }
    this.#rosterStatus.textContent = visible.length === 1 ? 'Оставьте хотя бы одного агента.' : `Показано: ${visible.length} из ${demoAgents.length}.`
    const agent = demoAgents.find(item => item.id === selected)!
    this.#title.textContent = agent.title
    this.#role.textContent = agent.role
    this.#description.textContent = agent.detail
  }

  private renderMesh(id: AgentId, yaw: number, zoom: number): void {
    const key=`${id}:${yaw}:${zoom}`
    if (key===this.#geometryKey) return
    this.#geometryKey=key
    const geometry=projectHologram(id,yaw,zoom)
    const ns='http://www.w3.org/2000/svg'
    const faceNode=(face:typeof geometry.faces[number]) => {
      const node=document.createElementNS(ns,'polygon')
      node.setAttribute('points',face.points)
      node.setAttribute('class',face.depth<0?'agent-face agent-face-far':'agent-face')
      node.setAttribute('data-tone',face.tone)
      node.setAttribute('data-shade',face.shade)
      return node
    }
    const line=(points:string, className:string) => {
      const node=document.createElementNS(ns,'polyline')
      node.setAttribute('points',points)
      node.setAttribute('class',className)
      return node
    }
    this.#emitter.replaceChildren(...geometry.emitter.map(faceNode))
    this.#mesh.replaceChildren(...geometry.paths.map(points=>line(points,'agent-mesh-link')), ...geometry.faces.map(faceNode), ...geometry.accents.map(points=>line(points,'agent-mesh-accent')))
  }
}
