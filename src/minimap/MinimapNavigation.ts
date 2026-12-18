import type { AtmosphereMode, PlayerSnapshot } from '../core/contracts'
import { flipCategory, mapZoom, sanitizeMinimapPreferences } from './MinimapPreferences.ts'
import type { MapCategory, MapModel, MapPoint, MapPoi, MapPresentation, MinimapFrame, MinimapPreferences } from './contracts'

/** Navigation policy and target state; it never teleports the player or controls the DOM. */
export class MinimapNavigation {
  readonly #model: MapModel
  #mode: 'closed'|'compact'|'full' = 'closed'
  #preferences: MinimapPreferences
  #center: MapPoint | undefined
  #fullCenter: MapPoint | undefined
  #custom: MapPoi | undefined
  #points: readonly MapPoi[]
  #target: MapPoi | undefined
  #notice = ''
  #player: PlayerSnapshot | undefined
  #frame: MinimapFrame | undefined

  constructor(model: MapModel, preferences: MinimapPreferences) {
    this.#model = model
    this.#preferences = sanitizeMinimapPreferences(preferences)
    this.#points = model.pois
  }

  get mode() { return this.#mode }
  get preferences() { return this.#preferences }
  get notice() { return this.#notice }

  open(mode: 'compact'|'full'): void {
    this.#mode = mode
    if (mode === 'full') {
      const {minX,maxX,minZ,maxZ} = this.#model.bounds
      this.#fullCenter = [(minX+maxX)/2,(minZ+maxZ)/2]
    }
    this.#notice = ''
  }

  close(): void {
    this.#mode = 'closed'
    this.#notice = ''
  }

  setPreferences(patch: Partial<MinimapPreferences>): MinimapPreferences {
    this.#preferences = sanitizeMinimapPreferences({...this.#preferences,...patch})
    if (patch.autoCenter) this.#center = undefined
    return this.#preferences
  }

  zoom(delta: number): MinimapPreferences {
    if (!Number.isFinite(delta)) return this.#preferences
    const value = this.#preferences.zoom + Math.sign(delta)*mapZoom.step
    return this.setPreferences({zoom:Math.round(value*100)/100})
  }

  toggleOrientation(): MinimapPreferences {
    return this.setPreferences({orientation:this.#preferences.orientation === 'north' ? 'heading' : 'north'})
  }

  toggleFilter(category: MapCategory): MinimapPreferences {
    return this.setPreferences({categories:flipCategory(this.#preferences.categories,category)})
  }

  recenter(): void {
    if (!this.#player) return
    const [x,,z] = this.#player.feet
    if (this.#mode === 'full') this.#fullCenter = [x,z]
    else this.#center = [x,z]
    this.#notice = ''
  }

  pan(center: MapPoint): MinimapPreferences {
    if (!center.every(Number.isFinite)) return this.#preferences
    const bounds = this.#model.bounds
    const bounded: MapPoint = [Math.max(bounds.minX,Math.min(bounds.maxX,center[0])),Math.max(bounds.minZ,Math.min(bounds.maxZ,center[1]))]
    if (this.#mode === 'full') {this.#fullCenter = bounded; return this.#preferences}
    this.#center = bounded
    return this.setPreferences({autoCenter:false})
  }

  select(id: string): void {
    const point = this.#points.find(item => item.id === id)
    if (!point || !this.#preferences.categories.includes(point.kind)) return
    this.#target = point
    this.#notice = 'Цель: ' + point.label
  }

  place(point: MapPoint): void {
    const hit = point.every(Number.isFinite) ? this.#model.surfaceAt(point) : undefined
    if (!hit) { this.#notice = 'За пределами доступной поверхности. Выбери точку на острове.'; return }
    this.#custom = {id:'user-waypoint',label:'Моя отметка',kind:'custom',position:hit.position,levelId:hit.level.id,priority:120}
    this.#points = [...this.#model.pois,this.#custom]
    this.#target = this.#custom
    this.#notice = 'Отметка поставлена.'
  }

  clearTarget(): void {
    this.#target = undefined
    this.#notice = 'Цель снята.'
  }

  frame(player: PlayerSnapshot, playVisible: boolean, atmosphere:AtmosphereMode='twilight'): MinimapFrame {
    const presentation: MapPresentation = this.#mode !== 'closed' ? this.#mode
      : playVisible && this.#preferences.enabled ? 'play' : 'hidden'
    this.#player = player
    if (!this.#center || this.#preferences.autoCenter && (this.#center[0] !== player.feet[0] || this.#center[1] !== player.feet[2])) {
      this.#center = [player.feet[0],player.feet[2]]
    }
    const center = this.#mode === 'full' ? this.#fullCenter ?? this.#center : this.#center
    const target = this.#preferences.categories.includes('target') ? this.#target : undefined
    const last = this.#frame
    if (last?.presentation === presentation && last.atmosphere === atmosphere && last.player.yaw === player.yaw &&
        last.player.feet[0] === player.feet[0] && last.player.feet[1] === player.feet[1] && last.player.feet[2] === player.feet[2] &&
        last.center === center && last.preferences === this.#preferences && last.points === this.#points &&
        last.target === target && last.notice === this.#notice) return last
    this.#frame = {
      presentation,atmosphere,player,level:this.#model.levelAt(player.feet),center,preferences:this.#preferences,
      points:this.#points,target,notice:this.#notice,
    }
    return this.#frame
  }
}
