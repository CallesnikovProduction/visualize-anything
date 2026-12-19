import { neonAsset, neonBlockColor, placeNeonBlocks } from './cityCatalog.ts'
import type { NeonBlock, NeonPlacement } from './cityCatalog.ts'

export interface NeonRenderLot extends NeonPlacement {
  readonly id:string; readonly catalogId:string
  /** Minimum corners in the oriented grid. */
  readonly x:number; readonly z:number
  readonly palette:string; readonly emission:number
}
export interface NeonRenderLayers {
  readonly buildings:boolean; readonly roads:boolean; readonly nature:boolean; readonly water:boolean
}
export interface NeonRenderScene {
  readonly lots:readonly NeonRenderLot[]
  readonly selectedId?:string|null
  readonly motion?:boolean
  readonly layers?:NeonRenderLayers
}
type XY=readonly [number,number]
type Project=(x:number,y:number,z:number)=>XY
type PaintContext=CanvasRenderingContext2D
const floor=.38
const allLayers:NeonRenderLayers={buildings:true,roads:true,nature:true,water:true}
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
function box(ctx:PaintContext,project:Project,b:NeonBlock,colors:readonly [string|CanvasGradient,string|CanvasGradient,string|CanvasGradient],edge?:string){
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
  const intensity=unit(emission/100),level=accent?.24+.76*intensity:1
  const gain=(n:number)=>tint(c,Math.round(n*level*40)/40)
  const glow=neonBlockColor(palette,'edge'),highlight=neonBlockColor(palette,'light')
  const edge=b.material==='water'?'#77f1f89c':undefined
  const cap=accent&&b.h<.16&&Math.max(b.w,b.d)>.36
  const tall=b.material==='side'&&b.h>=.89
  const face=(strength:number,color:string):string|CanvasGradient=>{
    if(!tall||intensity<.6)return color
    const x=b.x+b.w*.5,z=b.z+b.d*.5, height=b.y+b.h
    const light=project(x,b.y,z)[1],dark=project(x,height,z)[1]
    const wash=ctx.createLinearGradient(0,dark,0,light)
    wash.addColorStop(0,color);wash.addColorStop(.60,color)
    wash.addColorStop(1,tint(glow,strength*(.65+.35*intensity)))
    return wash
  }
  const roof=gain(cap?.84:accent?1.22:1.31)
  box(ctx,project,b,[face(.42,gain(textural?.79:.83)),face(.55,gain(textural?1.38:1.08)),roof],edge)
  if(b.material==='light'&&b.h<.14&&intensity>.55){
    const px=project(b.x+.015,b.y+b.h*.5,b.z+.015)
    ctx.fillStyle=glow+'29';ctx.fillRect(Math.round(px[0])-1,Math.round(px[1])-1,3,3)
  }
  if(intensity>.25&&(cap||tall)){
    const up=flat(project,b.x,b.y+b.h,b.z,b.w,b.d)
    const rails:readonly [XY,XY][]=cap?[[up[3],up[2]],[up[2],up[1]]]:
      [[up[2],project(b.x+b.w*.5,b.y,b.z+b.d*.5)],[up[3],up[2]]]
    const hex=(v:number)=>Math.round(v).toString(16).padStart(2,'0')
    // Draw the same real ridge twice, with a quiet translucent skirt around its bright pixel core.
    for(const [a,d] of rails){
      line(ctx,a,d,glow+hex(32*intensity),7)
      line(ctx,a,d,glow+hex(109*intensity),3)
      line(ctx,a,d,highlight+hex(250*intensity),intensity>.92?1.35:1.05)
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
interface Shore { x:number;z:number;depth:number;height:number;green:number;free:boolean }
const cellKey=(x:number,z:number)=>x+':'+z
function islands(minX:number,maxX:number,minZ:number,maxZ:number,lots:readonly NeonRenderLot[]):Shore[]{
  const footprints=lots.map(placement),result:Shore[]=[]
  for(let z=Math.floor(minZ)-2;z<maxZ+2;z++)for(let x=Math.floor(minX)-2;x<maxX+2;x++){
    const r=hash(x,z),x0=x+.5,z0=z+.5
    let distance=Infinity
    for(const lot of footprints){
      const u=Math.max(0,Math.abs(x0-lot.x)-lot.w*.5),v=Math.max(0,Math.abs(z0-lot.z)-lot.d*.5)
      distance=Math.min(distance,Math.hypot(u,v))
    }
    if(!footprints.length)distance=Math.hypot(x0,z0)-1.9
    if(distance>.57+.60*r)continue
    const green=(hash(Math.floor(x/2),Math.floor(z/3))*.70+r*.30)
    result.push({x,z,depth:1.22+hash(Math.floor(x/3),Math.floor(z/3))*.65+r*.64,height:0,green,free:distance>0})
  }
  return result.sort((a,b)=>a.x+a.z-b.x-b.z)
}
function terrain(ctx:PaintContext,project:Project,cells:readonly Shore[],nature:boolean){
  const at=new Set(cells.map(c=>cellKey(c.x,c.z)))
  for(const p of cells){
    const x=p.x+.5,z=p.z+.5,r=hash(p.x,p.z),green=nature?p.green:0
    const dark=['#171a3f','#1c204e','#242456','#221940'][Math.floor(r*4)]
    const light=['#353061','#393461','#434172','#322e62'][Math.floor(r*4)]
    const surface=p.height-.082,east=!at.has(cellKey(p.x+1,p.z)),south=!at.has(cellKey(p.x,p.z+1))
    const upper=green>.51?tint(green>.65?'#72824e':'#536d55',.81+r*.25):tint('#33485f',.82+r*.27)
    box(ctx,project,{x,y:surface-p.depth,z,w:1.024,h:p.depth,d:1.024,material:'stone'},[dark,light,upper])
    if(east||south){
      // Hand-shaped cliff profiles: raised vertical ribs and alternating cut basalt/old soil.
      for(let j=0;j<4;j++){
        const u=(j-1.5)*.24,n=hash(p.x+j*7,p.z),deep=p.depth*(.66+.31*n)
        const ridge=n>.43?'#464476':'#282953'
        if(east)box(ctx,project,{x:x+.485,y:surface-deep,z:z+u,w:.15,h:deep*.9,d:.18+n*.055,material:'stone'},[dark,ridge,'#53587d'])
        if(south)box(ctx,project,{x:x+u,y:surface-deep,z:z+.485,w:.177+n*.055,h:deep*.94,d:.15,material:'stone'},[ridge,light,'#50597c'])
      }
      const corner=project(x+.493,surface,z+.493)
      if(east)line(ctx,project(x+.493,surface,z-.493),corner,green>.52?'#b1b26e':'#76b9bcab')
      if(south)line(ctx,corner,project(x-.493,surface,z+.493),green>.52?'#c1b36e':'#9478c6b0')
      if(r>.3){
        const dawn=surface-p.depth*.90
        const a=project(x+.48,dawn,z+.48),clr=green>.6?'#66e5f7b8':'#cb71faad'
        if(east)line(ctx,project(x+.48,dawn,z-.47),a,clr,r>.72?1.8:1)
        if(south)line(ctx,a,project(x-.47,dawn,z+.48),clr,r>.72?1.8:1)
      }
    }
    if(r>.23)textureDots(ctx,...project(x-.17,surface+.01,z+.15),3+r*6,green>.53?'#a4a65e':'#4e6281')
    if(nature&&p.free&&green>.58){
      for(let i=0;i<3;i++){
        const n=hash(p.x+i*11,p.z+19),h=.12+n*.35,
          xx=x+(n-.5)*.69,zz=z+(hash(p.x,p.z+i*13)-.5)*.65,w=.14+n*.20
        box(ctx,project,{x:xx,y:surface+.005,z:zz,w:w*.78,h,d:w*.88,material:'green'},['#344352','#3c5e58','#82924e'])
        box(ctx,project,{x:xx-.034,y:surface+h*.78,z:zz+.025,w:w*.73,h:.072+n*.075,d:w*.64,material:'green'},
          ['#415756','#597666',n>.52?'#aba655':'#84974d'])
      }
    }
  }
}
function atmosphereGrid(ctx:PaintContext,project:Project,width:number,height:number,cx:number,cz:number){
  const sky=ctx.createLinearGradient(0,0,0,height)
  sky.addColorStop(0,'#11122e');sky.addColorStop(.47,'#1c1a49');sky.addColorStop(1,'#101336')
  ctx.fillStyle=sky;ctx.fillRect(0,0,width,height)
  const haze=ctx.createRadialGradient(width*.50,height*.55,0,width*.50,height*.56,width*.43)
  haze.addColorStop(0,'#714bce7e');haze.addColorStop(.55,'#6244ab62');haze.addColorStop(1,'#12132900')
  ctx.fillStyle=haze;ctx.fillRect(0,0,width,height)
  const step=Math.max(13,Math.round(width/34)),top=height*.05,horizon=height*.67
  ctx.lineWidth=1
  for(let x=3;x<width;x+=step)line(ctx,[x,top],[x,horizon],'#9286d91d')
  for(let y=top;y<horizon;y+=step)line(ctx,[0,y],[width,y],'#8a84cb1e')
  ctx.save()
  ctx.beginPath();ctx.rect(0,height*.46,width,height*.55);ctx.clip()
  for(let k=-22;k<=22;k++){
    const alpha=k%4===0?'#b587ee67':'#8179c338'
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
    ctx.fillStyle='#bed2f0a1';ctx.fillRect(Math.floor(p[0]),Math.floor(p[1]),2,1)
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
    const {x,z}=placement(lot),p=project(x,-1.83,z+.4)
    const color=neonBlockColor(lot.palette,'edge')
    const reflection=ctx.createLinearGradient(0,p[1],0,p[1]+39*span/18)
    reflection.addColorStop(0,color+'8b');reflection.addColorStop(1,color+'00')
    ctx.fillStyle=reflection
    const w=Math.min(15,6+lot.width*3)
    for(let j=0;j<13;j++){
      const a=Math.sin(j*3.1+x)*4
      ctx.fillRect(Math.floor(p[0]+a-w*.5),Math.floor(p[1]+j*4),Math.ceil(w*(1-j*.051)),1+j%2)
    }
  }
}
function cityTrace(ctx:PaintContext,project:Project,cx:number,cz:number,r:number,front:boolean,height=-.56){
  for(let i=0;i<108;i++){
    const a=i/108*Math.PI*2,b=(i+1)/108*Math.PI*2
    const onFront=Math.cos(a)+Math.sin(a)>0
    if(onFront!==front||i%29===18)continue
    const A=project(cx+Math.cos(a)*r,height,cz+Math.sin(a)*r*.81)
    const B=project(cx+Math.cos(b)*r,height,cz+Math.sin(b)*r*.81)
    line(ctx,A,B,front?'#ad80f2af':'#8377e470')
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
type Span={a:XY;b:XY;y:number;depth:number;pier:boolean}
/** A visualization route between existing districts; it is not an editable lot. */
function viaduct(lots:readonly NeonRenderLot[]):Span[]{
  const nodes=lots.filter(l=>neonAsset(l.catalogId)?.category==='tower').map(placement)
  if(nodes.length<3)return []
  const left=nodes.reduce((a,b)=>a.x<b.x?a:b),right=nodes.reduce((a,b)=>a.x>b.x?a:b)
  if(right.x-left.x<3.8)return []
  const start:XY=[left.x+.68,left.z+.76],end:XY=[right.x-.22,right.z+.77]
  const mid=Math.max(start[1],end[1],...nodes.filter(n=>n!==left&&n!==right).map(n=>n.z))+1.63
  const c1:XY=[start[0]+(end[0]-start[0])*.16,mid],c2:XY=[start[0]+(end[0]-start[0])*.69,mid+.25]
  const count=Math.max(18,Math.ceil((end[0]-start[0])*3))
  const at=(t:number):XY=>{
    const u=1-t
    return [u*u*u*start[0]+3*u*u*t*c1[0]+3*u*t*t*c2[0]+t*t*t*end[0],u*u*u*start[1]+3*u*u*t*c1[1]+3*u*t*t*c2[1]+t*t*t*end[1]]
  }
  return Array.from({length:count},(_,i)=>{
    const a=at(i/count),b=at((i+1)/count)
    return {a,b,y:1.49,depth:(a[0]+a[1]+b[0]+b[1])*.5,pier:i===0||i===count-1||i%3===1}
  })
}
function bridge(ctx:PaintContext,project:Project,span:Span){
  const {a,b,y,pier}=span
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)
  const ux=-dz*.32/len,uz=dx*.32/len
  const P=(p:XY,e:number,h:number)=>project(p[0]+ux*e,h,p[1]+uz*e)
  const edge:readonly XY[]=[P(a,1,y),P(b,1,y),P(b,-1,y),P(a,-1,y)]
  if(pier){
    const x=(a[0]+b[0])*.5,z=(a[1]+b[1])*.5
    box(ctx,project,{x,y:-.34,z,w:.20,h:y+.26,d:.20,material:'stone'},['#2e2958','#775da1','#a17fcc'])
    box(ctx,project,{x,y:y-.16,z,w:.40,h:.13,d:.38,material:'stone'},['#362c63','#765fa3','#977abb'])
    line(ctx,project(x+.103,-.24,z+.105),project(x+.103,y-.16,z+.105),'#795fd9aa',1.2)
  }
  poly(ctx,[edge[0],edge[1],P(b,1,y-.19),P(a,1,y-.19)],'#58427b')
  poly(ctx,edge,'#56517d')
  line(ctx,edge[0],edge[1],'#b794ec61',4)
  line(ctx,edge[0],edge[1],'#d3b2fc')
  line(ctx,edge[3],edge[2],'#a2ecf2a1')
  if(pier){
    line(ctx,P(a,0,y+.018),P(b,0,y+.018),'#dccaccb8',1)
    const light=P(b,1,y+.024)
    ctx.fillStyle='#ebddff';ctx.fillRect(Math.round(light[0])-1,Math.round(light[1])-1,2,2)
  }
}
function shoreFalls(ctx:PaintContext,project:Project,cells:readonly Shore[]){
  const at=new Set(cells.map(c=>cellKey(c.x,c.z)))
  const banks=cells.filter(p=>!at.has(cellKey(p.x,p.z+1))).map(p=>({p,u:p.x-p.z}))
  const range=banks.reduce(([a,b],p)=>[Math.min(a,p.u),Math.max(b,p.u)],[Infinity,-Infinity])
  const span=Math.max(2,range[1]-range[0]),falls:typeof banks=[]
  // Stable authored views choose from terrain-space banks, never from CSS pixels or zoom.
  for(const guide of [.12,.38,.51,.82]){
    const target=range[0]+guide*span
    const cost=({p,u}:typeof banks[number])=>Math.abs(u-target)-.06*(p.x+p.z)
    const best=banks.filter(b=>falls.every(other=>Math.abs(b.u-other.u)>span*.075))
      .sort((a,b)=>cost(a)-cost(b)||b.p.depth-a.p.depth)[0]
    if(best&&Math.abs(best.u-target)<span*.20)falls.push(best)
  }
  for(const [i,{p}] of falls.entries()){
    const start=p.height-.08,len=Math.max(1.8,p.depth+.23),wide=i===1?.69:.48
    waterfall(ctx,project,p.x+.55,p.z+1.08,start,len,wide)
    const [x,y]=project(p.x+.55,start-len,p.z+1.15)
    const glow=ctx.createRadialGradient(x,y,0,x,y,19)
    glow.addColorStop(0,'#5ecada90');glow.addColorStop(1,'#487ad700')
    ctx.fillStyle=glow;ctx.fillRect(x-19,y-8,38,24)
    for(let j=1;j<=6;j++){
      const w=Math.round(11-j*.8)
      ctx.fillStyle=j<3?'#6feaffb1':'#678ffa78';ctx.fillRect(Math.round(x+(hash(j,i)-.5)*15-w*.5),Math.round(y+j*3),w,1)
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
    const lots=scene.lots,{minX,maxX,minZ,maxZ,cx,cz,span}=sizeBounds(lots),layers=scene.layers??allLayers
    const shown=lots.filter(lot=>lot.catalogId==='pond'?layers.water
      :neonAsset(lot.catalogId)?.category==='landscape'?layers.nature:layers.buildings)
    const wide = width / height > 1.25
    const scale=Math.min(width*(wide?1.12:1.08)/span,height*(wide?1.21:1.12)/(span*floor+5.95))*zoom
    const ox=width*.49,oy=height*(wide?.54:.54)
    const project:Project=(x,y,z)=>[ox+((x-cx)-(z-cz))*scale,oy+((x-cx)+(z-cz))*scale*floor-y*scale]
    atmosphereGrid(paint,project,width,height,cx,cz)
    if(layers.water)reflect(paint,project,shown,span)
    cityTrace(paint,project,cx,cz,span*.36,false)
    if(lots.length)cityTrace(paint,project,cx,cz,span*.28,false,2.15)
    const cells=islands(minX,maxX,minZ,maxZ,lots)
    terrain(paint,project,cells,layers.nature)
    if(layers.roads)lowerLink(paint,project,lots)
    if(layers.water)shoreFalls(paint,project,cells)
    ledgeLights(paint,project,cells)
    const arches=layers.roads?viaduct(lots).sort((a,b)=>a.depth-b.depth):[]
    let arc=0
    hits=[]
    const orderedLots=shown.sort((a,b)=>{
      const p=placement(a),q=placement(b)
      return p.x+p.z-q.x-q.z || a.id.localeCompare(b.id)
    })
    for(const lot of orderedLots){
      const p=placement(lot),y=.028, select=scene.selectedId===lot.id
      while(arc<arches.length&&arches[arc].depth<p.x+p.z)bridge(paint,project,arches[arc++])
      const footprint=flat(project,p.x,y,p.z,p.w*.91,p.d*.91)
      const glow=neonBlockColor(lot.palette,'edge'),brightness=unit(lot.emission/100)
      if(neonAsset(lot.catalogId)?.category!=='landscape'&&brightness>.4){
        const center=project(p.x,y,p.z),r=Math.max(7,Math.min(40,scale*Math.max(p.w,p.d)*.92))
        const bloom=paint.createRadialGradient(center[0],center[1],1,center[0],center[1],r)
        bloom.addColorStop(0,glow+'a1');bloom.addColorStop(.44,glow+'32');bloom.addColorStop(1,glow+'00')
        poly(paint,flat(project,p.x,y-.004,p.z,p.w*1.48,p.d*1.48),bloom)
      }
      poly(paint,footprint,select?'#75638954':'#22244073',select?'#e4f3ff':glow+'81')
      if(brightness>.50){
        const halo=flat(project,p.x,y-.012,p.z,p.w*.99,p.d*.99)
        poly(paint,halo,undefined,glow+'6b',1.4)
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
    while(arc<arches.length)bridge(paint,project,arches[arc++])
    cityTrace(paint,project,cx,cz,span*.36,true)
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
