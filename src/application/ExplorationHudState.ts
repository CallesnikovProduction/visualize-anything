import type { Vec3 } from '../core/contracts'

/** Session presentation only: hiding the HUD never disables play or dialog shortcuts. */
export class ExplorationHudState {
  #hidden=false
  #distance=0
  #last:Vec3|undefined

  get hidden():boolean { return this.#hidden }
  get tipsDismissed():boolean { return this.#distance>=5 }

  setHidden(value:boolean):void { this.#hidden=value }

  observe(position:Vec3):void {
    if(this.tipsDismissed)return
    const previous=this.#last
    this.#last=position
    if(!previous)return
    const step=Math.hypot(position[0]-previous[0],position[2]-previous[2])
    if(step<=1.5)this.#distance+=step
  }

  interrupt():void { this.#last=undefined }
}
