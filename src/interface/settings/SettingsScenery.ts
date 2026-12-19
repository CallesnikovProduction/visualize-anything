import type { AtmosphereMode } from '../../core/contracts'

const plates = ['sky','distance','foreground'] as const
const artName = (mood:AtmosphereMode) => mood==='daylight'?'day':mood

/** Lazy, independently decoded decorative art. Menus and world own all live state. */
export class SettingsScenery {
  readonly #host:HTMLElement
  readonly #fallback:HTMLImageElement
  readonly #cache=new Map<AtmosphereMode,HTMLDivElement>()
  readonly #pending=new Set<AtmosphereMode>()
  #active:AtmosphereMode|undefined
  #mounted:HTMLDivElement|undefined
  #visible=false
  #disposed=false

  constructor(fallback:HTMLImageElement) {
    if(!fallback.parentElement) throw new Error('Missing settings scenery layer host')
    this.#host=fallback.parentElement
    this.#fallback=fallback
  }

  show(mood:AtmosphereMode):void {
    if(this.#disposed||mood===this.#active) return
    this.#active=mood
    if(this.#visible) this.paint(mood)
  }

  setVisible(visible:boolean):void {
    if(this.#disposed||visible===this.#visible) return
    this.#visible=visible
    if(visible&&this.#active) this.paint(this.#active)
    if(!visible) this.clear()
  }

  private paint(mood:AtmosphereMode):void {
    const cached=this.#cache.get(mood)
    if(cached){
      this.setFallbackSource(mood)
      this.reveal(cached)
      return
    }
    this.clear()
    this.setFallbackSource(mood)
    if(this.#pending.has(mood)) return
    this.#pending.add(mood)
    void this.prepare(mood).then(group=>{
      this.#pending.delete(mood)
      if(this.#disposed) return
      this.#cache.set(mood,group)
      // A previous theme may finish after either a selection change or dismissal.
      if(this.#visible&&this.#active===mood) this.reveal(group)
    },()=>{
      // Keep the old image intact. Retry if the theme is selected again.
      this.#pending.delete(mood)
    })
  }

  private setFallbackSource(mood:AtmosphereMode):void {
    const source='./art/settings-stage/'+artName(mood)+'.webp'
    if(this.#fallback.getAttribute('src')!==source) this.#fallback.setAttribute('src',source)
  }

  private reveal(group:HTMLDivElement):void {
    if(this.#mounted!==group){
      this.#mounted?.remove()
      this.#host.append(group)
      this.#mounted=group
    }
    this.#host.dataset.scenery='layered'
  }

  private clear():void {
    this.#mounted?.remove()
    this.#mounted=undefined
    delete this.#host.dataset.scenery
  }

  private async prepare(mood:AtmosphereMode):Promise<HTMLDivElement> {
    const path='./art/settings-layers/'+artName(mood)+'/'
    const images=await Promise.all(plates.map(async plane=>{
      const image=new Image()
      image.alt=''
      image.decoding='async'
      image.draggable=false
      image.className='settings-scenic-plane'
      image.dataset.plane=plane
      image.src=path+plane+'.webp'
      await image.decode()
      return image
    }))
    const group=document.createElement('div')
    group.className='settings-scenic-planes'
    group.dataset.settingsSceneMood=mood
    group.append(...images)
    return group
  }

  dispose():void {
    this.#disposed=true
    this.clear()
    this.#pending.clear()
    this.#cache.clear()
  }
}
