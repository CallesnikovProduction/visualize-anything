import type { AtmosphereMode } from '../../core/contracts'
import type { MapProjection } from '../../minimap/contracts'
import { floatingBackdrops } from '../../world/scenery'

const day={
  sky:['#2f6ca1','#387daf','#438ab8','#529bc7','#62a7cd'],
  wisps:'#82b7d1',shadow:'#9ac6d9',cloud:'#cddeeb',highlight:'#e3e9ee',
  stone:'#447d9e',canopy:'#6da2ad',falls:'#92c7db',
}
const twilight={
  sky:['#32446f','#394c7e','#405384','#4a6093','#576da0'],
  wisps:'#6976a3',shadow:'#63759e',cloud:'#90a1c0',highlight:'#adb3cf',
  stone:'#52668f',canopy:'#647f9d',falls:'#7494ba',
}
const sunset={
  sky:['#775b8a','#946792','#aa799e','#bd879f','#ce9aa4'],
  wisps:'#cba0b9',shadow:'#c294b2',cloud:'#e7b9bd',highlight:'#f2d6bb',
  stone:'#896e97',canopy:'#a58aa9',falls:'#b3c1d4',
}
const night={
  sky:['#16284e','#213463','#283e72','#304981','#3b5790'],
  wisps:'#53669a',shadow:'#4b6294',cloud:'#667dae',highlight:'#8091b8',
  stone:'#364e7f',canopy:'#49638a',falls:'#697fb0',
}
const modes={daylight:day,sunset,twilight,night}
const clouds=[
  [.15,.29,.136],[.85,.32,.136],[.08,.77,.157],[.40,.89,.18],[.73,.78,.155],[1.03,.72,.17],
  [.58,.12,.09],[.19,.57,.11],[.95,.95,.16],
] as const

function cloud(ctx:CanvasRenderingContext2D,x:number,y:number,unit:number,tones:typeof day) {
  const size=Math.round(unit*3.2),step=Math.max(1,Math.round(size/12))
  const h=Math.max(step,Math.round(size*.17)),left=Math.round(x-size*.5),base=Math.round(y)
  ctx.fillStyle=tones.wisps
  ctx.fillRect(left-step,base+h,size+step*2,step)
  ctx.fillStyle=tones.shadow
  ctx.fillRect(left,base,size,h)
  ctx.fillRect(left+step,base-step,size-2*step,h+step)
  ctx.fillStyle=tones.cloud
  ctx.fillRect(left+step,base-step*2,size-3*step,h)
  ctx.fillRect(left+Math.round(size*.25),base-step*3,Math.round(size*.49),h)
  ctx.fillStyle=tones.highlight
  ctx.fillRect(left+Math.round(size*.3),base-step*3,Math.round(size*.23),step)
  ctx.fillRect(left+Math.round(size*.46),base-step*4,Math.round(size*.16),step)
}

/** Decorative sky is painted separately from the cached, geographically exact map. */
export class MapBackdrop {
  readonly #layers=new Map<string,HTMLCanvasElement>()

  paint(ctx:CanvasRenderingContext2D,width:number,height:number,mode:AtmosphereMode,view:MapProjection,circular:boolean):void {
    const key=mode+'|'+width+'|'+height, tones=modes[mode]
    let tile=this.#layers.get(key)
    if(!tile){
      tile=document.createElement('canvas');tile.width=width;tile.height=height
      const ink=tile.getContext('2d')!
      for(let y=0;y<height;y+=6){
        ink.fillStyle=tones.sky[Math.min(4,Math.floor(y/height*5))]
        ink.fillRect(0,y,width,6)
      }
      const extent=Math.min(width,height)/1.9
      for(const [x,y,size] of clouds) cloud(ink,x*width,y*height,extent*size,tones)
      if(this.#layers.size>=4){
        const [oldKey,old]=this.#layers.entries().next().value!
        old.width=old.height=1
        this.#layers.delete(oldKey)
      }
      this.#layers.set(key,tile)
    }
    ctx.drawImage(tile,0,0)
    // Cliff silhouettes are aerial horizon marks, not playable land. Actual bearings
    // rotate with the map; distances beyond the viewport are compressed to its edge.
    const c=Math.cos(view.angle),s=Math.sin(view.angle), radius=Math.min(width,height)*.5
    for(const [x,y,z] of floatingBackdrops){
      const dx=x-view.center[0],dz=z-view.center[1],distance=Math.hypot(dx,dz)
      const vx=dx*c-dz*s,vy=dx*s+dz*c
      const maxX=view.origin[0]*.86,maxY=view.origin[1]*.84
      const k=Math.min(view.pixelsPerMeter,circular?radius*.93/distance:1/Math.max(Math.abs(vx)/maxX,Math.abs(vy)/maxY))
      const sx=Math.round(view.origin[0]+vx*k),sy=Math.round(view.origin[1]+vy*k)
      const size=Math.max(4,Math.round(radius*(.22-Math.min(distance,75)*.00155))),h=Math.max(2,Math.round(size*.62))
      ctx.fillStyle=tones.stone
      ctx.fillRect(sx-size,sy,size*2,Math.max(1,Math.round(h*.38)))
      ctx.fillRect(sx-Math.round(size*.68),sy+2,Math.round(size*1.36),h)
      ctx.fillRect(sx-Math.round(size*.32),sy+2+h,Math.round(size*.64),Math.max(1,Math.round(h*.36)))
      ctx.fillStyle=tones.canopy;ctx.fillRect(sx-size,sy-2,size*2,2)
      if(y>1) {
        ctx.fillRect(sx-1,sy-4,3,2)
        ctx.fillStyle=tones.falls;ctx.fillRect(sx+Math.round(size*.56),sy,1,h+2)
      }
    }
  }

  dispose():void {
    for(const canvas of this.#layers.values())canvas.width=canvas.height=1
    this.#layers.clear()
  }
}
