import { atmosphereModes } from '../core/contracts'
import type { AtmosphereMode, PlayerInput, PlayerSnapshot, Viewpoint, WorldLayout } from '../core/contracts'
import type { ToneMapper } from '../engine/rendering/gradeProfiles'
import { DesktopInput } from '../engine/input/DesktopInput'
import { ViewportRenderer } from '../engine/rendering/ViewportRenderer'
import type { RenderQuality } from '../engine/rendering/ViewportRenderer'
import { PlayerController } from '../player/PlayerController'
import { createEnvironment } from '../world/art/createEnvironment'
import { worldRegionLookup } from '../world/region'
import { plazaSections } from '../world/layout'
import { buildMinimapModel } from '../minimap/MinimapModel'
import { MinimapNavigation } from '../minimap/MinimapNavigation'
import type { MinimapFrame, MinimapPreferences } from '../minimap/contracts'
import { MinimapView } from '../interface/minimap/MinimapView'
import { MinimapSettingsView } from '../interface/MinimapSettingsView'
import { ExplorerHud } from '../interface/ExplorerHud'
import { Recovery } from './Recovery'
import { EntryTransition } from './EntryTransition'
import { ExplorationHudState } from './ExplorationHudState'
import { ExplorerPreferenceStore } from './ExplorerPreferences'
import { cityInformationAnchor, SpatialInteraction } from '../interaction/SpatialInteraction'
import type { InformationAnchor } from '../interaction/SpatialInteraction'
import { DEMO_BUILDINGS, DEMO_LINKS } from '../visualization/city/cityModel'
import { CityStudioModel, footprint } from '../visualization/neon-city/CityStudioModel.ts'
import { CityLocalStore } from '../visualization/neon-city/CityLocalStore.ts'
import { neonAsset, neonCatalog } from '../visualization/neon-city/cityCatalog.ts'
import { starterCity } from '../visualization/neon-city/cityStarter.ts'

const noInput: PlayerInput = { forward: false, backward: false, left: false, right: false, jump: false, crouch: false }

/** Composition root and frame loop. Art, input, physics, and DOM UI have separate lifecycles. */
export class ExplorerApplication {
  readonly #abort = new AbortController()
  readonly #hud = new ExplorerHud()
  readonly #renderer: ViewportRenderer
  readonly #world: ReturnType<typeof createEnvironment>
  readonly #cityStudio = new CityStudioModel(neonCatalog,new CityLocalStore(() => window.localStorage),starterCity())
  readonly #stopCitySubscription: () => void
  readonly #player: PlayerController
  readonly #input: DesktopInput
  readonly #recovery = new Recovery()
  readonly #entryTransition = new EntryTransition()
  readonly #explorationHud = new ExplorationHudState()
  readonly #preferenceStore = new ExplorerPreferenceStore(() => window.localStorage)
  readonly #preferences = this.#preferenceStore.load()
  readonly #interaction: SpatialInteraction
  readonly #regionAt: ReturnType<typeof worldRegionLookup>
  readonly #mapNavigation: MinimapNavigation
  readonly #map: MinimapView
  readonly #mapSettings: MinimapSettingsView
  #mapReturn: 'play'|'settings'|undefined
  #mapFrame: MinimapFrame|undefined
  #mapProfile: number[]|undefined
  #view: Viewpoint | undefined
  #qaHold = false
  #frame = 0
  #lastTime: number | undefined
  #elapsed = 0
  #played = false
  #ready = false
  #respawns = 0
  #stats: number[] = []
  #focused: InformationAnchor | undefined

  constructor(readonly layout: WorldLayout) {
    this.#renderer = new ViewportRenderer(this.#hud.viewport)
    const initialCity = this.#cityStudio.snapshot()
    this.#world = createEnvironment(this.#renderer.scene,layout,initialCity.published,initialCity.revision)
    this.#player = new PlayerController(layout)
    this.#regionAt = worldRegionLookup(layout)
    const table = layout.landmarks.find(m => m.id === 'city-table' || m.kind === 'city-table')
    const anchors = table ? [cityInformationAnchor(table)] : []
    this.#interaction = new SpatialInteraction(anchors, [...layout.obstacles, ...layout.walkables])
    const mapModel = buildMinimapModel(layout,plazaSections,anchors)
    this.#mapNavigation = new MinimapNavigation(mapModel,this.#preferences.minimap)
    this.#map = new MinimapView(this.#hud.minimap,mapModel,{
      close: () => this.closeMap(),
      openFull: () => { this.#mapNavigation.open('full'); this.renderMap(); this.#map.focus() },
      zoom: delta => this.mapChanged(this.#mapNavigation.zoom(delta)),
      toggleOrientation: () => this.mapChanged(this.#mapNavigation.toggleOrientation()),
      toggleFilter: category => this.mapChanged(this.#mapNavigation.toggleFilter(category)),
      recenter: () => {this.#mapNavigation.recenter(); this.renderMap()},
      select: id => {this.#mapNavigation.select(id); this.renderMap()},
      place: point => {this.#mapNavigation.place(point); this.renderMap()},
      clearTarget: () => {this.#mapNavigation.clearTarget(); this.renderMap()},
      pan: center => this.mapChanged(this.#mapNavigation.pan(center)),
    })
    this.#mapSettings = new MinimapSettingsView(this.#hud.minimapPreferences,
      patch=>this.mapChanged(this.#mapNavigation.setPreferences(patch)),()=>this.openMap('settings'))
    this.#mapSettings.sync(this.#preferences.minimap)
    this.#hud.mountCityStudio(this.#cityStudio)
    let observedRevision = -1
    this.#stopCitySubscription = this.#cityStudio.subscribe(({ published, revision }) => {
      if (revision === observedRevision) return
      observedRevision = revision
      this.#world.setCityPublication(published,revision)
      if (!published) { this.#hud.cityModel(DEMO_BUILDINGS, DEMO_LINKS); return }
      this.#hud.cityModel(published.lots.map((lot,index) => {
        const asset = neonAsset(lot.catalogId)
        const [width,depth] = footprint(lot)
        const height = asset?.category === 'landscape' ? '' : ` · этажность: ${lot.floors}`
        return {id:lot.id,label:`${asset?.label ?? lot.catalogId} · ${index+1}`,kind:asset?.category ?? 'lot',
          detail:`Участок ${lot.x}, ${lot.z} · ${width} × ${depth}${height}`}
      }),[],revision)
    })
    this.#input = new DesktopInput(
      this.#hud.viewport,
      (dx, dy) => { if (!this.#recovery.active && !this.#entryTransition.active && !this.#view) this.#player.look(dx, dy) },
      locked => {
        this.#hud.pointerLock(locked)
        if (locked) {
          const animateEntry = !this.#played && !matchMedia('(prefers-reduced-motion: reduce)').matches
          this.#played = true
          this.#hud.worldEntered()
          this.#view = undefined
          this.#qaHold = false
          this.#hud.error('')
          if (animateEntry) {
            this.#hud.entering(true)
            this.#entryTransition.start()
          } else {
            this.#hud.show('none')
            this.#hud.focusWorld()
          }
        } else {
          this.#entryTransition.cancel()
          this.#hud.entering(false)
          if (this.#hud.panel !== 'city' && this.#hud.panel !== 'map' && this.#hud.panel !== 'city-studio') this.#hud.show(this.#played ? 'settings' : 'entry')
        }
      },
      () => this.inspect(),
    )
    this.#hud.connect({
      enter: () => this.capture(),
      resume: () => this.resumeSettings(),
      returnToCity: () => this.capture(),
      settings: trigger => this.showSettings(trigger),
      toggleAtmosphere: () => {
        const at=atmosphereModes.indexOf(this.#preferences.atmosphere)
        this.setAtmosphere(atmosphereModes[(at+1)%atmosphereModes.length])
      },
      onAtmosphere: mode => this.setAtmosphere(mode),
      onQuality: quality => this.setQuality(quality),
      onHudHidden: hidden => this.setHudHidden(hidden),
    })
    this.#hud.viewport.addEventListener('click', () => {
      if (this.#played && this.#hud.panel === 'none' && !this.#input.active()) this.capture()
    }, { signal: this.#abort.signal })
    this.#hud.viewport.addEventListener('pointerlockerror', () => {
      if (this.#hud.panel !== 'city' && this.#hud.panel !== 'city-studio') this.#hud.show(this.#played ? 'settings' : 'entry')
      this.#hud.error('Курсор не захвачен. Попробуй ещё раз в браузере с мышью и клавиатурой.')
    }, { signal: this.#abort.signal })
    window.addEventListener('keydown', e => {
      if (e.repeat || this.#recovery.active) return
      if (e.code==='KeyH' && this.#input.active() && this.#hud.panel==='none' && !this.#entryTransition.active) {
        e.preventDefault()
        this.setHudHidden(!this.#explorationHud.hidden)
        return
      }
      if (e.code === 'KeyM' && (this.#input.active() || this.#hud.panel === 'map') && !this.#entryTransition.active) {
        e.preventDefault()
        if (this.#hud.panel === 'map') this.closeMap()
        else this.openMap('play')
        return
      }
      if (this.#input.active() && this.#hud.panel === 'none' && !this.#entryTransition.active && this.#preferences.minimap.enabled) {
        const delta = e.code === 'Equal' || e.code === 'NumpadAdd' ? 1 : e.code === 'Minus' || e.code === 'NumpadSubtract' ? -1 : 0
        if (delta) {
          e.preventDefault()
          this.mapChanged(this.#mapNavigation.zoom(delta))
          return
        }
      }
      if (e.key !== 'Escape') return
      if (this.#hud.panel === 'map') { e.preventDefault(); this.closeMap() }
      else if (this.#hud.panel === 'city-studio') { e.preventDefault(); this.#hud.backFromCityStudio() }
      else if (this.#hud.panel === 'city') this.capture()
      else if (this.#hud.panel === 'settings') {
        e.preventDefault()
        // Native Escape releases pointer lock. Closing a dialog must not depend
        // on the browser allowing an immediate re-lock from that same key.
        if (this.#played) {
          this.#hud.show('none')
          this.#hud.focusWorld()
        } else this.#hud.backToEntry()
      } else if (this.#played || this.#hud.panel === 'entry') {
        this.showSettings()
      }
    }, { signal: this.#abort.signal })
    this.setAtmosphere(this.#preferences.atmosphere)
    this.setQuality(this.#preferences.quality)
    // Initial mood is already set when the first frame becomes visible.
    this.#world.update(9, 0)
    this.#frame = requestAnimationFrame(this.step)
  }

  capture(): void {
    if (!this.#ready || this.#entryTransition.active || this.#hud.panel === 'city-studio') return
    this.#hud.error('')
    void this.#input.capture().catch(() => {
      if (this.#hud.panel !== 'city' && this.#hud.panel !== 'city-studio') this.#hud.show(this.#played ? 'settings' : 'entry')
      const action = this.#hud.panel === 'city' ? '«Вернуться к столу»' : this.#played ? '«Вернуться в мир»' : '«Войти в мир»'
      this.#hud.error('Курсор не захвачен. Повтори действие ' + action + ' в браузере с мышью.')
    })
  }

  setAtmosphere(mode: AtmosphereMode): void {
    this.#world.setAtmosphere(mode)
    this.#renderer.setAtmosphere(mode)
    this.#preferences.atmosphere = mode
    this.#hud.setMode(mode)
    this.persist()
    this.renderMap()
  }

  setQuality(quality: RenderQuality): void {
    this.#renderer.setQuality(quality)
    this.#preferences.quality = quality
    this.#hud.setQuality(quality)
    this.persist()
  }

  persist(): void { this.#preferenceStore.save(this.#preferences) }

  showSettings(trigger?: HTMLElement): void {
    this.#hud.settings(trigger)
    this.#input.clear()
    this.#input.release()
  }

  private setHudHidden(hidden:boolean):void {
    this.#explorationHud.setHidden(hidden)
    this.#hud.setHudHidden(hidden)
    this.renderMap()
  }

  private mapChanged(preferences: MinimapPreferences): void {
    this.#preferences.minimap = preferences
    this.#mapSettings.sync(preferences)
    this.persist()
    this.renderMap()
  }

  private openMap(origin: 'play'|'settings'): void {
    if (!this.#ready || this.#entryTransition.active || this.#recovery.active) return
    this.#mapReturn = origin
    this.#mapNavigation.open(origin === 'settings' || !this.#preferences.minimap.enabled ? 'full' : 'compact')
    this.#hud.show('map')
    this.#input.release()
    this.renderMap()
    this.#map.focus()
  }

  private closeMap(): void {
    const origin = this.#mapReturn
    if (!origin) return
    this.#mapReturn = undefined
    this.#mapNavigation.close()
    if (origin === 'settings') {
      this.#hud.show('settings')
      this.#mapSettings.button.focus({preventScroll:true})
    } else this.capture()
    this.renderMap()
  }

  private renderMap(player?: PlayerSnapshot): void {
    if (!this.#mapProfile) { this.presentMap(player); return }
    const start = performance.now()
    this.presentMap(player)
    if (this.#mapProfile.length < 120) this.#mapProfile.push(performance.now() - start)
  }

  private presentMap(player?: PlayerSnapshot): void {
    const visible = this.#input.active() && this.#hud.panel === 'none' && !this.#entryTransition.active && !this.#explorationHud.hidden
    const hidden = this.#mapNavigation.mode === 'closed' && (!visible || !this.#preferences.minimap.enabled)
    if (hidden && this.#mapFrame?.presentation === 'hidden') return
    const frame = this.#mapNavigation.frame(player ?? this.#player.snapshot(),visible,this.#preferences.atmosphere)
    if (frame !== this.#mapFrame) {
      this.#mapFrame = frame
      this.#map.render(frame)
    }
  }

  private resumeSettings(): void {
    if (this.#played) this.capture()
    else this.#hud.backToEntry()
  }

  inspect(): void {
    if (!this.#focused || !this.#input.active() || this.#recovery.active || this.#entryTransition.active) return
    this.#input.clear()
    this.#hud.show('city')
    this.#input.release()
  }

  getSnapshot() {
    return {
      player: this.#player.snapshot(), atmosphere: this.#preferences.atmosphere, quality: this.#preferences.quality,
      locked: this.#input.active(), ready: this.#ready, entering: this.#entryTransition.active, recovery: this.#recovery.active, respawns: this.#respawns,
      hudHidden:this.#explorationHud.hidden, tipsDismissed:this.#explorationHud.tipsDismissed,
      panel: this.#hud.panel, focused: this.#focused?.id ?? null, regions: Object.keys(this.layout.points),
      cityProjection: this.#world.cityProjectionDiagnostics(),
      renderer: this.#renderer.diagnostics(), frameTimes: [...this.#stats],
      minimap: { presentation:this.#mapFrame?.presentation ?? 'hidden', levelId:this.#mapFrame?.level?.id ?? null,
        center:this.#mapFrame?.center, note:this.#mapFrame?.notice ?? '',
        targetId:this.#mapFrame?.target?.id ?? null, settings:this.#preferences.minimap, ...this.#map.diagnostics() },
    }
  }

  qaToneMapper(mode:ToneMapper):void { this.#renderer.qaToneMapper(mode) }

  qaMapProfile(start: boolean): readonly number[] {
    const previous = this.#mapProfile ?? []
    this.#mapProfile = start ? [] : undefined
    return previous
  }

  qaView(name: string, keepPanels = false): boolean {
    this.#qaHold = false
    if (name === 'player') { this.#view = undefined; return true }
    const floorProbe: Viewpoint = {position:[1.07,1.60,10.46],yaw:.065,pitch:-.50}
    const azimuth=/^azimuth-(0|90|180|270)$/.exec(name), arrival=this.layout.points.arrival
    const candidate=azimuth&&arrival ? {...arrival,yaw:arrival.yaw+Number(azimuth[1])*Math.PI/180}
      : name==='floor-inspection' ? floorProbe : this.layout.points[name]
    if (!candidate || this.#input.active()) return false
    this.#view = candidate
    if (!keepPanels) this.#hud.show('none')
    return true
  }

  qaCapture(name: string, fixedTime?: number, keepPanels = false): string {
    if (!this.qaView(name, keepPanels) || !this.#view) return ''
    this.#qaHold = true
    this.#renderer.resize()
    // Fixed seconds are optional and QA-only; the same simulation drives a live frame.
    const timed = typeof fixedTime === 'number' && Number.isFinite(fixedTime)
    const seconds = timed ? Math.max(0, Math.min(3600, fixedTime)) : this.#elapsed
    this.#world.update(timed ? 9 : 2, seconds)
    this.#renderer.updateLook(timed?9:2)
    this.#renderer.draw(this.#view)
    return this.#renderer.context.domElement.toDataURL('image/png')
  }

  dispose(): void {
    cancelAnimationFrame(this.#frame)
    this.#abort.abort()
    this.#input.dispose()
    this.#stopCitySubscription()
    this.#mapSettings.dispose()
    this.#map.dispose()
    this.#hud.dispose()
    this.#world.dispose()
    this.#renderer.dispose()
  }

  private readonly step = (ts: number) => {
    const width = this.#lastTime === undefined ? 0 : ts - this.#lastTime
    this.#lastTime = ts
    if (width > 0) {
      if (this.#stats.length >= 240) this.#stats.shift()
      this.#stats.push(width)
    }
    const simDt = Math.min(width * .001, .25)
    const dt = Math.min(simDt, .075)
    this.#elapsed += dt
    this.#hud.tickCityStudio(this.#elapsed)
    // The full-screen studio uses Canvas2D. Keep the last Three.js frame behind it
    // rather than redrawing the same inaccessible world under the editor.
    if (this.#qaHold || (this.#ready && this.#hud.panel === 'city-studio')) {
      this.#frame = requestAnimationFrame(this.step)
      return
    }
    const wasEntering = this.#entryTransition.active
    if (wasEntering) {
      this.#entryTransition.advance(dt, () => this.#hud.show('none'))
      if (!this.#entryTransition.active) {
        this.#hud.entering(false)
        this.#hud.focusWorld()
        this.#input.clear()
      }
    } else if (this.#recovery.active) {
      this.#recovery.update(simDt, () => {
        this.#player.reset()
        this.#input.clear()
        this.#respawns++
      })
    } else if (!this.#view && this.#input.active()) {
      this.#player.update(simDt, this.#input.snapshot())
      if (this.#player.snapshot().feet[1] < this.layout.fallY) {
        this.#input.clear()
        this.#recovery.start()
      }
    } else if (!this.#view && !this.#played) {
      // Give the pinned spawn floor a chance to settle before the initial screenshot.
      this.#player.update(simDt, noInput)
    }
    const player = this.#player.snapshot()
    if (this.#input.active() && !wasEntering && !this.#recovery.active && !this.#view) this.#explorationHud.observe(player.feet)
    else this.#explorationHud.interrupt()
    this.#hud.hideTipsIf(this.#explorationHud.tipsDismissed)
    this.#focused = this.#input.active() && !wasEntering && !this.#recovery.active && !this.#view
      ? this.#interaction.resolve(player.eye, player.yaw, player.pitch)
      : undefined
    const region = this.#regionAt(this.#view?.position ?? player.feet)
    this.#hud.fade(Math.max(this.#recovery.opacity, this.#entryTransition.opacity))
    this.#hud.context(this.#focused)
    this.#hud.update(this.#view?.yaw ?? player.yaw, region)
    this.renderMap(player)
    this.#world.update(dt, this.#elapsed)
    this.#renderer.updateLook(dt)
    this.#renderer.draw(this.#view ?? { position: player.eye, yaw: player.yaw, pitch: player.pitch })
    if (!this.#ready) {
      this.#ready = true
      this.#hud.ready()
    }
    this.#frame = requestAnimationFrame(this.step)
  }
}
