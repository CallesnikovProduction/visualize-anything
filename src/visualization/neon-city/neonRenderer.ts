import { neonAsset, neonBlockColor, placeNeonBlocks } from './cityCatalog.ts'
import type { NeonBlock, NeonPlacement } from './cityCatalog.ts'

export interface NeonRenderLot extends NeonPlacement {
  readonly id:string; readonly catalogId:string
  /** Minimum corners in the oriented grid. */
  readonly x:number; readonly z:number
  readonly palette:string; readonly emission:number
}
export interface NeonRenderScene {
  readonly lots:readonly NeonRenderLot[]
  readonly selectedId?:string|null
  readonly motion?:boolean
}
type XY=readonly [number,number]
type Project=(x:number,y:number,z:number)=>XY
type PaintContext=CanvasRenderingContext2D
const floor=.43
const unit=(n:number)=>Math.max(0,Math.min(1,n))
const hash=(x:number,z:number)=>((Math.imul(x+109,19737)^Math.imul(z+179,49309))>>>0)%997/997
const gameColorCache=new Map<string,string>()
function tint(color:string,gain:number):string{
  const k=color+'@'+gain
  const old=gameColorCache.get(k);if(old)return old
  const val=parseInt(color.slice(1),16)
  const r=Math.min(255,Math.round((val>>16)*gain))
  const g=Math.min(255,Math.round((val>>8&255)*gain))
  const b=Math.min(255,Math.round((val&255)*gain))
  const result=`rgb(${r},${g},${b})`
  gameColorCache.set(k,result);return result
}
function poly(ctx:PaintContext,points:readonly XY[],fill?:string|CanvasGradient,stroke?:string,width=1){
  ctx.beginPath();points.forEach(([x,y],i)=>{if(i===0)ctx.moveTo(Math.round(x),Math.round(y));else ctx.lineTo(Math.round(x),Math.round(y))})
  ctx.closePath()
  if(fill){ctx.fillStyle=fill;ctx.fill()}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}
}
function line(ctx:PaintContext,a:XY,b:XY,color:string,width=1){
  ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()
}
function flat(project:Project,x:number,y:number,z:number,w:number,d:number):XY[]{
  return [project(x-w/2,y,z-d/2),project(x+w/2,y,z-d/2),project(x+w/2,y,z+d/2),project(x-w/2,y,z+d/2)]
}
function box(ctx:PaintContext,project:Project,b:NeonBlock,colors:readonly [string,string,string],edge?:string){
  const down=flat(project,b.x,b.y,b.z,b.w,b.d),up=flat(project,b.x,b.y+b.h,b.z,b.w,b.d)
  poly(ctx,[down[3],down[2],up[2],up[3]],colors[0])
  poly(ctx,[down[2],down[1],up[1],up[2]],colors[1])
  poly(ctx,up,colors[2])
  if(edge){
    line(ctx,up[3],up[2],edge)
    line(ctx,up[2],up[1],edge)
  }
}
function coloredBox(ctx:PaintContext,project:Project,b:NeonBlock,palette:string,emission:number){
  const c=neonBlockColor(palette,b.material)
  const accent=b.material==='light'||b.material==='edge'
  const textural=b.material==='side'||b.material==='glass'
  const intensity=unit(emission/100),level=accent?.33+.67*intensity:1
  const gain=(n:number)=>tint(c,Math.round(n*level*40)/40)
  const glow=neonBlockColor(palette,'edge'),highlight=neonBlockColor(palette,'light')
  const edge=b.material==='side'?'#9b75c763':b.material==='water'?'#77f1f89c':undefined
  const cap=accent&&b.h<.16&&Math.max(b.w,b.d)>.36
  const tall=b.material==='side'&&b.h>=.89
  box(ctx,project,b,[gain(textural?.85:.86),gain(textural?1.13:1.04),gain(cap?.86:accent?1.18:1.36)],edge)
  if(intensity>.25&&(cap||tall)){
    const up=flat(project,b.x,b.y+b.h,b.z,b.w,b.d)
    const rails:readonly [XY,XY][]=cap?[[up[3],up[2]],[up[2],up[1]]]:
      [[up[2],project(b.x+b.w*.5,b.y,b.z+b.d*.5)],[up[3],up[2]]]
    const hex=(v:number)=>Math.round(v).toString(16).padStart(2,'0')
    // Draw the same real ridge twice, with a quiet translucent skirt around its bright pixel core.
    for(const [a,d] of rails){
      line(ctx,a,d,glow+hex(27*intensity),5)
      line(ctx,a,d,glow+hex(66*intensity),2.6)
      line(ctx,a,d,highlight+hex(211*intensity),1)
    }
  }
}
function depthKey(b:NeonBlock){return b.x+b.z+.12*(b.w+b.d)+b.y*.045}
function ordered(blocks:readonly NeonBlock[]){return [...blocks].sort((a,b)=>depthKey(a)-depthKey(b))}
const placement=(lot:NeonRenderLot)=>{
  const w=lot.orientation%2===1?lot.depth:lot.width
  const d=lot.orientation%2===1?lot.width:lot.depth
  return {x:lot.x+w*.5,z:lot.z+d*.5,w,d}
}
const textureDots=(ctx:PaintContext,x:number,y:number,r:number,base:string)=>{
  for(let i=0;i<7;i++){
    const dx=Math.cos(i*2.399)*r*(.43+.06*i),dy=Math.sin(i*2.399)*r*.35
    ctx.fillStyle=base;ctx.fillRect(Math.floor(x+dx),Math.floor(y+dy),1+(i%3===0?1:0),1)
  }
}
interface Shore { x:number;z:number;depth:number;height:number; tint:string }
function islands(minX:number,maxX:number,minZ:number,maxZ:number):Shore[]{
  const cx=(minX+maxX)*.5,cz=(minZ+maxZ)*.5
  const rx=Math.max(3, (maxX-minX)*.5+1.10),rz=Math.max(3,(maxZ-minZ)*.5+1.10)
  const result:Shore[]=[]
  const gather=(x0:number,z0:number,w:number,d:number,height:number,shade:string)=>{
    for(let z=Math.floor(z0-d);z<z0+d;z++)for(let x=Math.floor(x0-w);x<x0+w;x++){
      const n=(x+.5-x0)/w, v=(z+.5-z0)/d,r=hash(x,z)
      if(Math.abs(n)**2.8+Math.abs(v)**2.55>1.075+r*.125)continue
      result.push({x,z,depth:.57+r*.9,height,tint:shade})
    }
  }
  gather(cx,cz,rx,rz,0,'#2d5366')
  // Non-editable scenery frames the model. The actual editor pick remains lot-based.
  gather(cx-rx-1.6,cz+rz*.40,1.42,1.18,-.21,'#344e61')
  gather(cx+rx-.55,cz-rz-1.3,1.36,1.32,-.33,'#365067')
  gather(cx+rx+.92,cz+rz*.20,1.07,1.13,-.39,'#365467')
  return result.sort((a,b)=>a.x+a.z-b.x-b.z)
}
function terrain(ctx:PaintContext,project:Project,cells:readonly Shore[]){
  const at=new Set(cells.map(c=>c.x+':'+c.z+':'+c.height))
  for(const p of cells){
    const x=p.x+.5,z=p.z+.5,r=hash(p.x,p.z)
    const dark=['#171e3c','#1d2249','#242450','#221f44'][Math.floor(r*4)]
    const light=['#2c3155','#303660','#373962','#252f57'][Math.floor(r*4)]
    const surface=p.height-.084
    box(ctx,project,{x,y:surface-p.depth,z,w:1.018,h:p.depth,d:1.018,material:'stone'},[dark,light,tint(p.tint,.78+r*.43)])
    const east=!at.has((p.x+1)+':'+p.z+':'+p.height)
    const south=!at.has(p.x+':'+(p.z+1)+':'+p.height)
    if(east||south){
      // Narrow raised ledges and fractured cliff ribs share the terrace's actual perspective.
      for(let j=0;j<3;j++){
        if(hash(p.x+j*7,p.z)>.76)continue
        const u=(j-1)*.28, deep=p.depth*(.54+.31*hash(p.x+j,p.z+3))
        const rock=hash(p.x+j+57,p.z)>.41?'#404061':'#272849'
        if(east)box(ctx,project,{x:x+.514,y:surface-deep,z:z+u,w:.11,h:deep*.72,d:.15,material:'stone'},[dark,rock,'#505473'])
        if(south)box(ctx,project,{x:x+u,y:surface-deep,z:z+.514,w:.16,h:deep*.80,d:.115,material:'stone'},[rock,light,'#4e5471'])
      }
      const north=project(x+.49,surface,z+.49)
      line(ctx,project(x+.48,surface,z-.48),north,east?'#6fd3d6af':'#6fb9c62c')
      line(ctx,north,project(x-.48,surface,z+.48),south?'#9372e8c1':'#8f72e932')
      const a=project(x+.47,surface-p.depth*.33,z+.46)
      ctx.fillStyle='#775ca38c';ctx.fillRect(Math.floor(a[0]),Math.floor(a[1]),r>.42?2:1,1)
      if(r>.37){
        const moss=flat(project,x+(east?.36:-.18),surface+.004,z+(south?.35:-.11),.19+r*.31,.18+r*.26)
        poly(ctx,moss,r>.66?'#668169':'#4c756b')
        const stud=project(x+(east?.20:-.26),surface+.005,z+(south?.28:-.24))
        ctx.fillStyle=r>.70?'#b8a769':'#719878';ctx.fillRect(Math.floor(stud[0]),Math.floor(stud[1]),2,1)
      }
    }
    if(r>.31){
      const xy=project(x-.19,surface+.01,z+.15)
      textureDots(ctx,...xy,3+r*5,r>.78?'#708d79':'#465272')
    }
  }
}
function atmosphereGrid(ctx:PaintContext,project:Project,width:number,height:number,cx:number,cz:number){
  const sky=ctx.createLinearGradient(0,0,0,height)
  sky.addColorStop(0,'#101020');sky.addColorStop(.58,'#151931');sky.addColorStop(1,'#0c1826')
  ctx.fillStyle=sky;ctx.fillRect(0,0,width,height)
  const haze=ctx.createRadialGradient(width*.50,height*.55,0,width*.50,height*.56,width*.43)
  haze.addColorStop(0,'#6a409251');haze.addColorStop(.65,'#35287242');haze.addColorStop(1,'#12132900')
  ctx.fillStyle=haze;ctx.fillRect(0,0,width,height)
  const step=Math.max(12,Math.round(width/46)),top=height*.12,horizon=height*.71
  ctx.lineWidth=1
  for(let x=3;x<width;x+=step)line(ctx,[x,top],[x,horizon],'#9286d914')
  for(let y=top;y<horizon;y+=step)line(ctx,[0,y],[width,y],'#8a84cb14')
  ctx.save()
  ctx.beginPath();ctx.rect(0,height*.46,width,height*.55);ctx.clip()
  for(let k=-22;k<=22;k++){
    const alpha=k%4===0?'#ab88e93f':'#6d78ac24'
    line(ctx,project(cx+k,-1.77,cz-23),project(cx+k,-1.77,cz+23),alpha)
    line(ctx,project(cx-23,-1.77,cz+k),project(cx+23,-1.77,cz+k),alpha)
  }
  ctx.restore()
  // Sampled pixels, not a pure neon framebuffer. Larger star pixels stay sparse.
  for(let i=0;i<90;i++){
    const x=Math.floor(hash(i,78)*width),y=Math.floor(hash(i,11)*height*.73)
    const a=hash(i,44)
    ctx.fillStyle=a>.94?'#ae9dd897':'#827db749'
    ctx.fillRect(x,y,a>.94?2:1,a>.94?2:1)
  }
}
function waterfall(ctx:PaintContext,project:Project,x:number,z:number,y:number,length:number,wide:number){
  const a=project(x-wide/2,y,z),b=project(x+wide/2,y,z)
  const c=project(x+wide/2,y-length,z),d=project(x-wide/2,y-length,z)
  const grad=ctx.createLinearGradient(0,Math.min(a[1],b[1]),0,Math.max(c[1],d[1]))
  grad.addColorStop(0,'#bcfaffad');grad.addColorStop(.42,'#30d8e8d8');grad.addColorStop(1,'#2471ae22')
  poly(ctx,[a,b,c,d],grad)
  for(let j=0;j<7;j++){
    const xx=x-.44*wide+j*wide*.145
    line(ctx,project(xx,y-.015,z),project(xx,y-length*(.71+.235*hash(j,3)),z),j%3?'#5cdbef8f':'#d7faffdf',j%3?1:2)
  }
  for(let j=0;j<4;j++){
    const w=wide*(1.12+j*.38)
    poly(ctx,flat(project,x,y-length+.006,z,w,w*.57),undefined,j===0?'#6deaffb0':'#3aa8cf66')
  }
  const p=project(x,y-length,z)
  textureDots(ctx,...p,12,'#72bdfc82')
}
function causeway(ctx:PaintContext,project:Project,a:XY,b:XY){
  const [x,z]=a,[X,Z]=b,dist=Math.hypot(X-x,Z-z)
  if(dist<1.6)return
  const ax=-(Z-z)/dist*.17,az=(X-x)/dist*.17
  const side=(sign:number)=>[project(x+ax*sign,.068,z+az*sign),project(X+ax*sign,.068,Z+az*sign)] as const
  const l=side(1),r=side(-1)
  poly(ctx,[...l,r[1],r[0]],'#596383')
  line(ctx,...l,'#a389da94')
  line(ctx,...r,'#7cd6dcc9')
  for(let i=1;i<dist*2.0;i+=2){
    const n=i/(dist*2.0),p=project(x+(X-x)*n,.076,z+(Z-z)*n)
    ctx.fillStyle='#bed2f071';ctx.fillRect(Math.floor(p[0]),Math.floor(p[1]),2,1)
  }
}
function ledgeLights(ctx:PaintContext,project:Project,cells:readonly Shore[]){
  for(const p of cells){
    if(hash(p.x+74,p.z)> .92){
      const at=project(p.x+.68,p.height-.21,p.z+.99)
      ctx.fillStyle='#4ce0db80';ctx.fillRect(Math.floor(at[0]),Math.floor(at[1]),2,1)
    }
  }
}
function reflect(ctx:PaintContext,project:Project,lots:readonly NeonRenderLot[],span:number){
  for(const lot of lots){
    if(lot.emission<20)continue
    const {x,z}=placement(lot),p=project(x,-1.78,z)
    const color=neonBlockColor(lot.palette,'edge')
    const reflection=ctx.createLinearGradient(0,p[1],0,p[1]+24*span/18)
    reflection.addColorStop(0,color+'41');reflection.addColorStop(1,color+'00')
    ctx.fillStyle=reflection
    const w=Math.min(10,4+lot.width*2)
    for(let j=0;j<6;j++){
      const a=Math.sin(j*3.1+x)*4
      ctx.fillRect(Math.floor(p[0]+a-w*.5),Math.floor(p[1]+j*4),Math.ceil(w*(1-j*.10)),1+j%2)
    }
  }
}
function cityTrace(ctx:PaintContext,project:Project,cx:number,cz:number,r:number,front:boolean){
  for(let i=0;i<108;i++){
    const a=i/108*Math.PI*2,b=(i+1)/108*Math.PI*2
    const onFront=Math.cos(a)+Math.sin(a)>0
    if(onFront!==front||i%29===18)continue
    const A=project(cx+Math.cos(a)*r,-.56,cz+Math.sin(a)*r*.81)
    const B=project(cx+Math.cos(b)*r,-.56,cz+Math.sin(b)*r*.81)
    line(ctx,A,B,front?'#9d7dea76':'#8377e449')
    if(i%9===2){
      ctx.fillStyle=front?'#caceffd7':'#9ec9e9a1';ctx.fillRect(Math.floor(A[0])-1,Math.floor(A[1])-1,2,2)
      if(i%18===2){
        ctx.fillStyle='#7792ce67';ctx.fillRect(Math.floor(A[0])-2,Math.floor(A[1]),4,1)
      }
    }
  }
}

function lowerLink(ctx:PaintContext,project:Project,lots:readonly NeonRenderLot[]){
  const nodes=lots.map(placement).sort((a,b)=>a.x+a.z-b.x-b.z)
  const seen=new Set<string>()
  for(const [i,p] of nodes.entries()){
    if(i>22)break
    const nearby=nodes.map((q,j)=>({q,j,dist:Math.hypot(q.x-p.x,q.z-p.z)}))
      .filter(q=>q.j!==i&&q.dist>=2.1&&q.dist<5.4)
      .sort((a,b)=>a.dist-b.dist).slice(0,2)
    for(const {q,j} of nearby){
      const key=[i,j].sort((a,b)=>a-b).join(':')
      if(seen.has(key))continue
      seen.add(key)
      causeway(ctx,project,[p.x,p.z],[q.x,q.z])
    }
  }
}
type Hit={id:string; poly:readonly XY[]}
function contains(point:XY,shape:readonly XY[]){
  const [x,y]=point
  let inside=false
  for(let i=0,j=shape.length-1;i<shape.length;j=i++){
    const [a,b]=shape[i],[c,d]=shape[j]
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside
  }
  return inside
}
function sizeBounds(lots:readonly NeonRenderLot[]){
  const placed=lots.map(placement)
  const minX=placed.length?Math.min(...placed.map(a=>a.x-a.w/2)):-4
  const maxX=placed.length?Math.max(...placed.map(a=>a.x+a.w/2)):4
  const minZ=placed.length?Math.min(...placed.map(a=>a.z-a.d/2)):-4
  const maxZ=placed.length?Math.max(...placed.map(a=>a.z+a.d/2)):4
  return {minX,maxX,minZ,maxZ,cx:(minX+maxX)*.5,cz:(minZ+maxZ)*.5,span:Math.max(16,maxX-minX+maxZ-minZ+8)}
}

/** One visible Canvas2D, independent of WebGL. The application owns the only frame loop. */
export function mountNeonRenderer(host:HTMLElement) {
  const view=document.createElement('canvas'), staticScene=document.createElement('canvas')
  view.style.cssText='display:block;width:100%;height:100%;image-rendering:pixelated'
  view.setAttribute('aria-hidden','true')
  const visible=view.getContext('2d',{alpha:false}),paint=staticScene.getContext('2d',{alpha:false})
  if(!visible||!paint)throw new Error('Canvas2D project viewport unavailable')
  host.append(view)
  let scene:NeonRenderScene={lots:[]},zoom=1,last=-Infinity,hits:Hit[]=[]
  let ambient:{x:number;y:number;phase:number}[]=[]
  const prefers=window.matchMedia('(prefers-reduced-motion: reduce)')
  let disposed=false
  const recompose=()=>{
    if(disposed)return
    const {width:cssWidth,height:cssHeight}=host.getBoundingClientRect()
    if(cssWidth<2||cssHeight<2)return
    const ratio=Math.min(1.5,Math.max(1,window.devicePixelRatio || 1))
    const sample=Math.min(ratio*.86,1040/cssWidth,680/cssHeight)
    const width=Math.max(2,Math.round(cssWidth*sample)),height=Math.max(2,Math.round(cssHeight*sample))
    view.width=staticScene.width=width;view.height=staticScene.height=height
    const lots=scene.lots, {minX,maxX,minZ,maxZ,cx,cz,span}=sizeBounds(lots)
    const wide = width / height > 1.25
    const scale=Math.min(width*(wide?.98:.93)/span,height*(wide?.95:.87)/(span*floor+5.25))*zoom
    const ox=width*.505,oy=height*(wide?.635:.63)
    const project:Project=(x,y,z)=>[ox+((x-cx)-(z-cz))*scale,oy+((x-cx)+(z-cz))*scale*floor-y*scale]
    atmosphereGrid(paint,project,width,height,cx,cz)
    reflect(paint,project,lots,span)
    cityTrace(paint,project,cx,cz,span*.355,false)
    const cells=islands(minX,maxX,minZ,maxZ)
    terrain(paint,project,cells);lowerLink(paint,project,lots)
    for(const [x,z,y,l,w] of [
      [cx+.35,maxZ+1.38,-.068,1.81,.67],[cx+1.24,maxZ+1.38,-.068,1.76,.39],
      [minX-1.88,cz+(maxZ-minZ)*.26+1.06,-.29,1.49,.37],
      [maxX+1.94,cz+.71,-.47,1.34,.40],
    ])waterfall(paint,project,x,z,y,l,w)
    ledgeLights(paint,project,cells)
    hits=[]
    const orderedLots=[...lots].sort((a,b)=>{
      const p=placement(a),q=placement(b)
      return p.x+p.z-q.x-q.z || a.id.localeCompare(b.id)
    })
    for(const lot of orderedLots){
      const p=placement(lot),y=.028, select=scene.selectedId===lot.id
      const footprint=flat(project,p.x,y,p.z,p.w*.91,p.d*.91)
      const glow=neonBlockColor(lot.palette,'edge'),brightness=unit(lot.emission/100)
      poly(paint,footprint,select?'#75638953':'#22244080',select?'#e1e9fa':'#7b66b786')
      if(brightness>.50){
        const halo=flat(project,p.x,y-.012,p.z,p.w*.99,p.d*.99)
        poly(paint,halo,undefined,glow+'58')
      }
      const blocks=ordered(placeNeonBlocks(lot.catalogId,lot))
      for(const block of blocks)coloredBox(paint,project,{...block,x:block.x+p.x,y:block.y+y,z:block.z+p.z},lot.palette,lot.emission)
      // Select an occupied lot or its visible body, from front to back.
      // Decorative terraces, particles, reflections and water sheets are never hit targets.
      for(const b of blocks.filter(v=>v.material==='side'||v.material==='stone'||v.material==='green')){
        const bottom=flat(project,p.x+b.x,y+b.y,p.z+b.z,b.w,b.d)
        const top=flat(project,p.x+b.x,y+b.y+b.h,p.z+b.z,b.w,b.d)
        hits.push({id:lot.id,poly:[top[0],top[1],bottom[1],bottom[2],bottom[3],top[3]]})
      }
      hits.push({id:lot.id,poly:footprint})
      if(select){
        const m=project(p.x,y+.035,p.z+p.d*.5)
        paint.fillStyle='#e3f8ff';paint.fillRect(Math.floor(m[0])-2,Math.floor(m[1]),4,2)
      }
    }
    cityTrace(paint,project,cx,cz,span*.355,true)
    ambient=Array.from({length:26},(_,i)=>{
      const x=Math.floor(i%13)*(width-30)/12+15,y=Math.floor(height*.19+Math.floor(i/13)*height*.36)
      return {x,y,phase:i*2.399}
    })
    visible.drawImage(staticScene,0,0)
    last=-Infinity
  }
  const observer=new ResizeObserver(()=>recompose());observer.observe(host)
  const render=(next:NeonRenderScene)=>{scene=next;recompose()}
  const pick=(clientX:number,clientY:number)=>{
    const r=view.getBoundingClientRect()
    if(clientX<r.left||clientY<r.top||clientX>r.right||clientY>r.bottom||r.width<=0||r.height<=0)return undefined
    const p:XY=[(clientX-r.left)*view.width/r.width,(clientY-r.top)*view.height/r.height]
    for(let i=hits.length-1;i>=0;i--)if(contains(p,hits[i].poly))return hits[i].id
    return undefined
  }
  return {
    render,pick,
    zoom(factor:number){if(Number.isFinite(factor)&&factor>0){zoom=Math.max(.68,Math.min(1.76,zoom*factor));recompose()}},
    resetView(){zoom=1;recompose()},
    tick(elapsedSeconds:number){
      if(disposed||scene.motion===false||prefers.matches||!Number.isFinite(elapsedSeconds)||elapsedSeconds-last<.12)return
      last=elapsedSeconds
      visible.drawImage(staticScene,0,0)
      for(const p of ambient){
        const q=.55+.45*Math.sin(elapsedSeconds*.86+p.phase)
        if(q<.38)continue
        visible.fillStyle=q>.91?'#aceef4b2':q>.71?'#b8a1f381':'#8c8ed052'
        visible.fillRect(Math.floor(p.x),Math.floor(p.y),q>.86?2:1,1)
      }
    },
    dispose(){disposed=true;observer.disconnect();hits=[];view.remove();staticScene.width=0;staticScene.height=0},
  }
}

/** Real catalog model, rendered in the same isometric language as the full canvas. */
export function paintNeonThumbnail(canvas:HTMLCanvasElement,id:string,palette='violet'){
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  const w=canvas.width,h=canvas.height,asset=neonAsset(id)
  ctx.clearRect(0,0,w,h)
  if(!asset||!w||!h)return
  const top=Math.max(...asset.blocks.map(b=>b.y+b.h)),span=asset.footprint[0]+asset.footprint[1]
  const scale=Math.min(w*.82/span,h*.79/(top+span*.23))
  const project:Project=(x,y,z)=>[w*.50+(x-z)*scale,h*.84+(x+z)*scale*.41-y*scale]
  const base=flat(project,0,0,0,asset.footprint[0]*.85,asset.footprint[1]*.85)
  poly(ctx,base,'#403570','#a580d77e')
  for(const b of ordered(asset.blocks))coloredBox(ctx,project,b,palette,88)
}
