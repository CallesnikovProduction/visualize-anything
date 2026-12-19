import type { AtmosphereMode } from '../../core/contracts'

type ScenicPlane = Readonly<{
  name:'sky'|'distance'|'foreground'
  source:string
}>

const sunsetPlanes: readonly ScenicPlane[] = [
  {name:'sky',source:'./art/settings-layers/sunset/sky.webp'},
  {name:'distance',source:'./art/settings-layers/sunset/distance.webp'},
  {name:'foreground',source:'./art/settings-layers/sunset/foreground.webp'},
]

/** Owns only the decorative scene. The menu and game keep their existing state. */
export class SettingsScenery {
  readonly #host:HTMLElement
  readonly #fallback:HTMLImageElement
  #active:AtmosphereMode|undefined
  #planes:HTMLDivElement|undefined
  #loading=false
  #disposed=false

  constructor(fallback:HTMLImageElement) {
    if(!fallback.parentElement) throw new Error('Missing settings scenery layer host')
    this.#host=fallback.parentElement
    this.#fallback=fallback
  }

  show(mood:AtmosphereMode):void {
    if(this.#disposed||mood===this.#active) return
    this.#active=mood
    const name=mood==='daylight'?'day':mood
    this.#fallback.setAttribute('src','./art/settings-stage/'+name+'.webp')
    delete this.#host.dataset.scenery
    if(mood!=='sunset') return
    if(this.#planes) this.reveal()
    else if(!this.#loading) {
      this.#loading=true
      void this.prepare(sunsetPlanes).then(planes=>{
        this.#loading=false
        if(this.#disposed) return
        this.#planes=planes
        this.#host.append(planes)
        if(this.#active==='sunset') this.reveal()
      },()=>{
        // Keep the old picture intact and allow retry on the next visit.
        this.#loading=false
      })
    }
  }

  private reveal():void {
    this.#host.dataset.scenery='layered'
  }

  private async prepare(spec:readonly ScenicPlane[]):Promise<HTMLDivElement> {
    const planes=await Promise.all(spec.map(async plane=>{
      const image=new Image()
      image.alt=''
      image.decoding='async'
      image.draggable=false
      image.className='settings-scenic-plane'
      image.dataset.plane=plane.name
      image.src=plane.source
      await image.decode()
      return image
    }))
    const group=document.createElement('div')
    group.className='settings-scenic-planes'
    group.append(...planes)
    return group
  }

  dispose():void {
    this.#disposed=true
    this.#planes?.remove()
    delete this.#host.dataset.scenery
  }
}
