import type { MapLevel, MapModel, MapPoi, MapPoint, MapProjection, MapShape, MinimapFrame } from '../../minimap/contracts'
import { projectWorld, unprojectMap } from '../../minimap/MapProjection'
import { defaultMapPreferences } from '../../minimap/MinimapPreferences'
import { mapGlyph } from './MapSymbols'
import { MapBackdrop } from './MapBackdrop'

const terrain:Readonly<Record<MapShape['kind'],readonly [string,string,string]>>={
  land:['#3e623c','#51733e','#33533a'], shallows:['#238c98','#3195a0','#1e7482'],
  water:['#125363','#216471','#104453'], path:['#908967','#a89d76','#7d795f'],
  architecture:['#777e80','#888d87','#596b6d'], forest:['#234d3b','#315743','#1e3e35'],
  blocked:['#435555','#52605b','#35494b'],
}
const worldPoint=(point:readonly [number,number,number]):MapPoint=>[point[0],point[2]]
const screenSample=(value:number,scale:number)=>Math.round(value*scale*2)

interface StaticSheet { canvas:HTMLCanvasElement; scale:number; key:string; pad:number }
interface MarkerHit { point:MapPoint; poi:MapPoi; radius:number }
interface LabelBounds { x:number; y:number; width:number; height:number }
const overlaps=(a:LabelBounds,b:LabelBounds)=>a.x<b.x+b.width+2&&a.x+a.width+2>b.x&&a.y<b.y+b.height+2&&a.y+a.height+2>b.y
const rasterLimit=480

function context(canvas:HTMLCanvasElement,alpha=false):CanvasRenderingContext2D {
  const ctx=canvas.getContext('2d',{alpha})
  if(!ctx) throw new Error('Canvas2D недоступен для карты островов.')
  ctx.imageSmoothingEnabled=false
  return ctx
}

export function connectedLevels(model:MapModel,level?:MapLevel):ReadonlySet<string> {
  const seen=new Set<string>()
  if(!level){for(const entry of model.levels)seen.add(entry.id);return seen}
  const queue=[level]
  while(queue.length){
    const next=queue.pop()!
    if(seen.has(next.id))continue
    seen.add(next.id)
    for(const id of next.connectedTo){
      const link=model.levels.find(candidate=>candidate.id===id&&candidate.islandId===level.islandId)
      if(link&&!seen.has(link.id))queue.push(link)
    }
  }
  return seen
}

function paintSheet(model:MapModel,levels:ReadonlySet<string>,key:string):StaticSheet {
  const {minX,maxX,minZ,maxZ}=model.bounds
  const spanX=Math.max(.1,maxX-minX),spanZ=Math.max(.1,maxZ-minZ)
  const scale=Math.min(12,rasterLimit/Math.max(spanX,spanZ))
  const canvas=document.createElement('canvas')
  const pad=10
  canvas.width=Math.max(1,Math.ceil(spanX*scale))+pad*2;canvas.height=Math.max(1,Math.ceil(spanZ*scale))+pad*2
  const ctx=context(canvas,true)
  for(const shape of model.shapes){
    if(shape.polygon.length<3||(shape.levelId&&!levels.has(shape.levelId)))continue
    const [base,gleam,shade]=terrain[shape.kind]
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
    ctx.save()
    if (shape.kind==='forest') ctx.globalCompositeOperation='source-atop'
    ctx.beginPath()
    for(const [i,p] of shape.polygon.entries()){
      const px=pad+Math.round((p[0]-minX)*scale),py=pad+Math.round((p[1]-minZ)*scale)
      if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py)
      left=Math.min(left,px);top=Math.min(top,py);right=Math.max(right,px);bottom=Math.max(bottom,py)
    }
    ctx.closePath();ctx.fillStyle=base;ctx.fill()
    ctx.clip()
    // Small cartographic marks lie inside their physical semantic footprint.
    // Sampling stays deterministic and limited to the one cached raster build.
    const spacing=shape.kind==='water'?17:shape.kind==='path'?15:11
    for(let y=Math.ceil(top/spacing)*spacing;y<bottom;y+=spacing)for(let x=Math.ceil(left/spacing)*spacing;x<right;x+=spacing){
      const h=(Math.imul(x+123,47989)^Math.imul(y+497,31337))>>>0
      ctx.fillStyle=h%3===0?gleam:shade
      const px=x+h%5,py=y+(h>>>6)%6
      const s=shape.kind==='water'?3:2
      ctx.fillRect(px,py,s+((h>>>9)%4),h%5===1?3:2)
    }
    if(shape.kind==='blocked'||shape.kind==='architecture'){
      ctx.strokeStyle='#26393b';ctx.lineWidth=2;ctx.stroke()
    }
    ctx.restore()
  }
  const {width:w,height:h}=canvas
  const image=ctx.getImageData(0,0,w,h), px=image.data
  // Immutable copied coverage means a cliff pixel never extends another cliff.
  const coverage=new Uint8Array(w*h)
  for(let i=0;i<coverage.length;i++)coverage[i]=px[i*4+3]
  for(let y=1;y<h;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x,o=i*4
    if(coverage[i]>140){
      const lip=coverage[i-w]<100||coverage[i-1]<100
      if(lip){px[o]=Math.round(px[o]*.63+158*.37);px[o+1]=Math.round(px[o+1]*.64+178*.36);px[o+2]=Math.round(px[o+2]*.68+133*.32)}
      continue
    }
    const depth=4+(Math.imul(x+57,63)>>>5)%5
    for(let step=1;step<=Math.min(y,depth);step++){
      if(coverage[i-step*w]<170)continue
      px[o]=31+step*2;px[o+1]=57+step*2;px[o+2]=66+step*2;px[o+3]=step<depth?255:190
      break
    }
  }
  ctx.putImageData(image,0,0)
  return {canvas,scale,key,pad}
}

function marker(ctx:CanvasRenderingContext2D,x:number,y:number,angle:number,size:number,fill:string):void {
  ctx.save();ctx.translate(Math.round(x),Math.round(y));ctx.rotate(angle);ctx.scale(size,size)
  ctx.beginPath();ctx.moveTo(0,-5);ctx.lineTo(4,4);ctx.lineTo(0,2.1);ctx.lineTo(-4,4);ctx.closePath()
  ctx.lineWidth=1.4;ctx.strokeStyle='#08151c';ctx.stroke();ctx.fillStyle=fill;ctx.fill()
  ctx.restore()
}

/** Cache semantic geography separately from player and interactive markers. */
export class MapRenderer {
  readonly #surface:HTMLCanvasElement
  readonly #ctx:CanvasRenderingContext2D
  readonly #sheets:Map<string,StaticSheet>
  readonly #counts:{staticBuilds:number;dynamicDraws:number;staticBytes:number}
  readonly #hits:MarkerHit[]=[]
  readonly #backdrop=new MapBackdrop()
  readonly #labels:LabelBounds[]=[]
  #view:MapProjection|undefined
  #layerKey:string|undefined
  #levelId:string|undefined
  #lastLevel:MapLevel|undefined
  #painted:MinimapFrame|undefined
  #paintedPoints:readonly MapPoi[]|undefined
  #sortedPoints:readonly MapPoi[]=[]
  constructor(readonly model:MapModel,readonly circular:boolean,canvas:HTMLCanvasElement,
    sheets=new Map<string,StaticSheet>(),counts={staticBuilds:0,dynamicDraws:0,staticBytes:0}){
    this.#surface=canvas;this.#ctx=context(canvas);this.#sheets=sheets;this.#counts=counts
  }
  pair(canvas:HTMLCanvasElement):MapRenderer {return new MapRenderer(this.model,!this.circular,canvas,this.#sheets,this.#counts)}

  draw(frame:MinimapFrame,points:readonly MapPoi[]):void {
    if(frame.presentation==='hidden')return
    const [px,,pz]=frame.player.feet, yaw=frame.player.yaw
    const angle=frame.preferences.orientation==='heading'?yaw:0
    const zoom=frame.preferences.zoom/defaultMapPreferences.zoom
    const bounds=this.model.bounds, width=this.#surface.width,height=this.#surface.height
    const half=Math.min(width,height)*.50
    const spanX=Math.max(.1,bounds.maxX-bounds.minX),spanZ=Math.max(.1,bounds.maxZ-bounds.minZ)
    const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
    const worldExtent=Math.max(c*spanX+s*spanZ,(s*spanX+c*spanZ)*width/height)
    const scale=(this.circular ? half/20.5 : (width-33)/worldExtent)*zoom
    const {center}=frame
    const previous=this.#painted
    if(previous&&this.#paintedPoints===points&&previous.presentation===frame.presentation&&previous.level===frame.level&&
      previous.atmosphere===frame.atmosphere&&previous.preferences.labels===frame.preferences.labels&&previous.preferences.zoom===frame.preferences.zoom&&
      previous.preferences.orientation===frame.preferences.orientation&&previous.target===frame.target&&
      screenSample(previous.player.feet[0],scale)===screenSample(px,scale)&&screenSample(previous.player.feet[2],scale)===screenSample(pz,scale)&&
      screenSample(previous.center[0],scale)===screenSample(center[0],scale)&&screenSample(previous.center[1],scale)===screenSample(center[1],scale)&&
      Math.round(previous.player.yaw*180/Math.PI)===Math.round(yaw*180/Math.PI))return
    this.#painted=frame
    if(this.#paintedPoints!==points){
      this.#paintedPoints=points
      this.#sortedPoints=[...points].sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))
    }
    const view:MapProjection={center,origin:[width*.5,height*.5],angle,pixelsPerMeter:scale}
    this.#view=view
    const sheet=this.sheet(frame.level),ctx=this.#ctx
    this.#backdrop.paint(ctx,width,height,frame.atmosphere,view,this.circular)
    ctx.save();ctx.translate(view.origin[0],view.origin[1]);ctx.rotate(angle)
    ctx.translate((bounds.minX-center[0])*scale-sheet.pad*scale/sheet.scale,(bounds.minZ-center[1])*scale-sheet.pad*scale/sheet.scale)
    ctx.scale(scale/sheet.scale,scale/sheet.scale);ctx.drawImage(sheet.canvas,0,0);ctx.restore()
    this.#hits.length=0;this.#labels.length=0
    const player=projectWorld([px,pz],view), size=this.circular?1:1.42
    const radius=this.circular?half-10:Infinity
    const visible=(point:MapPoint)=>Math.hypot(point[0]-view.origin[0],point[1]-view.origin[1])<=radius&&
      point[0]>7&&point[1]>7&&point[0]<width-7&&point[1]<height-7
    for (const poi of this.#sortedPoints){
      if(poi.id===frame.target?.id)continue
      const point=projectWorld(worldPoint(poi.position),view)
      if(!visible(point)||Math.hypot(point[0]-player[0],point[1]-player[1])<8*size||
        this.#hits.some(hit=>Math.hypot(hit.point[0]-point[0],hit.point[1]-point[1])<9*size))continue
      mapGlyph(ctx,poi.kind,point[0],point[1],this.circular?1:2)
      this.#hits.push({point,poi,radius:this.circular?8:14})
    }
    if(frame.target){
      const targetWorld=worldPoint(frame.target.position),pixel=projectWorld(targetWorld,view)
      if(visible(pixel)){
        mapGlyph(ctx,'target',pixel[0],pixel[1],this.circular?1:2)
        this.#hits.unshift({point:pixel,poi:frame.target,radius:this.circular?8:14})
      }else if(this.circular){
        const [ox,oy]=view.origin
        const dx=pixel[0]-player[0],dy=pixel[1]-player[1],span=Math.max(1e-6,Math.hypot(dx,dy))
        const at:MapPoint=[ox+dx/span*(half-9),oy+dy/span*(half-9)]
        const bearing=Math.atan2(dx,-dy)
        marker(ctx,at[0],at[1],bearing,.88,'#fff')
      }
    }
    if(frame.preferences.labels){
      for(const hit of this.#hits){
        if(!this.circular||hit.poi.id===frame.target?.id)this.label(ctx,hit,player,width,height)
      }
    }
    if(visible(player)||this.circular&&Math.hypot(player[0]-view.origin[0],player[1]-view.origin[1])<half-4)
      marker(ctx,player[0],player[1],angle-yaw,size,'#ffe29a')
    this.#counts.dynamicDraws++
  }

  positionAt(point:MapPoint):MapPoint|undefined {return this.#view&&unprojectMap(point,this.#view)}
  hit(point:MapPoint):MapPoi|undefined {
    return this.#hits.find(m=>Math.hypot(m.point[0]-point[0],m.point[1]-point[1])<=m.radius)?.poi
  }
  pointer(event:PointerEvent|MouseEvent):MapPoint {
    const rect=this.#surface.getBoundingClientRect()
    return [(event.clientX-rect.left)*this.#surface.width/rect.width,(event.clientY-rect.top)*this.#surface.height/rect.height]
  }
  diagnostics(){return {...this.#counts}}
  dispose():void {
    this.#backdrop.dispose()
    for(const {canvas} of this.#sheets.values()){canvas.width=canvas.height=1}
    this.#sheets.clear();this.#counts.staticBytes=0
    this.#surface.width=this.#surface.height=1
  }

  private sheet(level?:MapLevel):StaticSheet {
    if(level)this.#lastLevel=level
    const display=level??this.#lastLevel??this.model.levels[0]
    if(this.#levelId!==display?.id||!this.#layerKey){
      this.#levelId=display?.id
      const levels=connectedLevels(this.model,display)
      this.#layerKey=(display?.islandId??'*')+'|'+[...levels].sort().join(',')
      if(!this.#sheets.has(this.#layerKey)){
        // Clear oldest sheets before new allocations; stacked future worlds
        // must not grow multipage maps without a bound.
        if(this.#sheets.size>=3){
          const [oldKey,oldSheet]=this.#sheets.entries().next().value!
          this.#sheets.delete(oldKey)
          this.#counts.staticBytes-=oldSheet.canvas.width*oldSheet.canvas.height*4
          oldSheet.canvas.width=oldSheet.canvas.height=1
        }
        const sheet=paintSheet(this.model,levels,this.#layerKey)
        this.#sheets.set(sheet.key,sheet)
        this.#counts.staticBuilds++
        this.#counts.staticBytes+=sheet.canvas.width*sheet.canvas.height*4
      }
    }
    const current=this.#sheets.get(this.#layerKey)
    if(current)return current
    this.#layerKey=undefined
    return this.sheet(level)
  }

  private label(ctx:CanvasRenderingContext2D,hit:MarkerHit,player:MapPoint,width:number,height:number):void {
    ctx.font=this.circular?'bold 8px monospace':'bold 10px monospace'
    const label=hit.poi.label,[px,py]=hit.point
    const caption=label.length>26?label.slice(0,24)+'…':label
    const w=Math.ceil(ctx.measureText(caption).width)+5,h=this.circular?11:13,clearance=this.circular?7:11
    const positions:readonly MapPoint[]=[
      [px-w*.5,py+clearance],[px-w*.5,py-clearance-h],
      [px+clearance,py-h*.5],[px-clearance-w,py-h*.5],
    ]
    for(const p of positions){
      const box:LabelBounds={x:Math.round(p[0]),y:Math.round(p[1]),width:w,height:h}
      if(box.x<2||box.y<2||box.x+w>width-2||box.y+h>height-2)continue
      if(this.circular&&Math.hypot(Math.max(Math.abs(box.x-width*.5),Math.abs(box.x+w-width*.5)),
        Math.max(Math.abs(box.y-height*.5),Math.abs(box.y+h-height*.5)))>width*.5-4)continue
      if(this.#labels.some(drawn=>overlaps(box,drawn))||
        overlaps(box,{x:player[0]-5,y:player[1]-6,width:10,height:12})||
        this.#hits.some(other=>other!==hit&&overlaps(box,{x:other.point[0]-7,y:other.point[1]-8,width:14,height:16})))continue
      this.#labels.push(box)
      ctx.fillStyle='#0b2025';ctx.fillRect(box.x,box.y,w,h)
      ctx.fillStyle='#f0eee1';ctx.fillText(caption,box.x+2,box.y+h-3)
      return
    }
  }
}
