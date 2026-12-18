import * as T from 'three'
import { skyShelves } from '../scenery'
import type { IslandProfile, SkyShelf } from '../scenery'
import { random, TAU } from './fabrication'
import type { Fabrication, P } from './fabrication'
import type { Waterworks } from './water'

type Course = readonly [depth: number, width: number, breadth: number, drift: number]
const profiles: Record<IslandProfile, readonly Course[]> = {
  shelf: [[0,1,1,0],[.11,.98,1,.03],[.30,.85,.89,.04],[.55,.70,.74,.11],[.77,.5,.48,.14],[1,.26,.25,.21]],
  needle: [[0,1,1,0],[.17,.89,.92,-.05],[.39,.69,.65,-.12],[.60,.53,.38,-.18],[.80,.27,.19,-.24],[1,.052,.073,-.31]],
  cleft: [[0,1,1,0],[.17,.94,.80,.06],[.33,.88,.74,.01],[.48,.80,.53,-.03],[.72,.55,.40,-.09],[1,.35,.24,-.15]],
  terraced: [[0,1,1,0],[.08,.99,1,.02],[.19,.93,.85,.025],[.42,.69,.81,.09],[.55,.67,.63,.11],[.82,.42,.40,.18],[1,.27,.23,.248]],
  split: [[0,1,1,0],[.11,.99,.96,.02],[.30,.87,.71,.035],[.49,.80,.59,.095],[.74,.72,.43,.12],[1,.50,.30,.21]],
}
const strata = ['#54726c','#4a636a','#364d57','#5d7274','#3b555c','#6d7c71']
const crowns = ['#76a15b','#5c8c53','#597d51','#85a056','#91a85e','#477d54']
const upperLeaves = ['#759f49','#6b9c54','#97ae50','#568c59','#a4b653']
const lowerLeaves = ['#315f50','#3c7356','#397b59','#507f54','#286852']
const masonry = ['#718c88','#93a396','#7f938d','#a8a58c','#647c7b']

function edgeSize(island: SkyShelf, theta: number) {
  const phase = island.seed * .013
  const groove = Math.sin(theta * 3 + phase) * .087 + Math.cos(theta * 7 - phase) * .064
  const cleft = island.profile === 'cleft' ? Math.max(0, Math.cos(theta * 2 + .9)) ** 6 * .23 : 0
  return .946 + groove - cleft
}

function surface(island: SkyShelf, theta: number, course: Course, radial = 1): P {
  const [x,y,z] = island.position
  const [rx,rz] = island.radii
  const [depth,width,breadth,drift] = course
  const size = edgeSize(island,theta) * radial
  const u = rx * (Math.cos(theta)*size*width + drift)
  const v = rz * (Math.sin(theta)*size*breadth + drift*.39)
  const c = Math.cos(island.yaw), s = Math.sin(island.yaw)
  const step = Math.sin(theta*5.0+island.seed*.01) * (.085+depth*.17)*radial
  let down = depth
  if(island.profile === 'split') down *= .71 + .29 * Math.abs(Math.cos(theta))**1.7
  if(island.profile === 'cleft') down *= .85 + .15 * Math.sin(theta*2-.3)**2
  return [x + c*u + s*v, y - island.depth*down + step, z - s*u + c*v]
}

class RockBatch {
  readonly xyz: number[] = []
  readonly rgb: number[] = []
  readonly indices: number[] = []

  append(island: SkyShelf): void {
    const course = profiles[island.profile]
    const steps = island.detail === 'fragment' ? 10 : island.detail === 'far' ? 14 : 22
    const r = random(island.seed)
    const start = this.xyz.length / 3
    const crest: P[] = []
    const color = new T.Color()
    const put = (point: P, tint: string, amount = 1) => {
      this.xyz.push(...point)
      color.set(tint).multiplyScalar(amount).toArray(this.rgb, this.rgb.length)
    }
    for (const [layer, ring] of course.entries()) {
      for (let i = 0; i < steps; i++) {
        const p = surface(island, i * TAU / steps, ring)
        if (layer === 0) crest.push(p)
        put(p, strata[Math.floor(r()*strata.length)], .78 + (1-ring[0])*.28)
        if (!layer) continue
        const a = start + (layer-1)*steps+i, b = start+(layer-1)*steps+(i+1)%steps
        const c = a+steps, d = b+steps
        this.indices.push(a,b,d,a,d,c)
      }
    }
    const land = this.xyz.length / 3
    for (const [i,p] of crest.entries()) put(p, crowns[(i+island.seed)%crowns.length], island.detail==='fragment'?.83:1)
    const center = this.xyz.length / 3, [x,y,z] = island.position
    put([x, y + .112, z], crowns[island.seed%crowns.length])
    for(let i=0;i<steps;i++) this.indices.push(center,land+(i+1)%steps,land+i)
    const end = start+(course.length-1)*steps
    for(let i=1;i<steps-1;i++) this.indices.push(end,end+i,end+i+1)
  }

  addTo(parent: T.Group, material: T.Material): void {
    if(!this.indices.length)return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3))
    g.setIndex(this.indices);g.computeVertexNormals();g.computeBoundingSphere()
    const mesh=new T.Mesh(g,material)
    mesh.name='Archipelago / stratified cliffs and grassy crests'
    parent.add(mesh)
  }
}

type Pose = {position:P;size:P;color:string;yaw:number;roll:number}
type BatchKind = 'leaf'|'branch'|'stone'
class DistantDetails {
  private readonly poses: Record<BatchKind,Pose[]> = {leaf:[],branch:[],stone:[]}
  mark(kind:BatchKind,position:P,size:P,color:string,yaw=0,roll=0) {
    this.poses[kind].push({position,size,color,yaw,roll})
  }
  flush(parent:T.Group,f:Fabrication) {
    const model = new T.Object3D(), tint = new T.Color()
    const assets = {leaf:[f.nugget,f.leaf],branch:[f.twig,f.bark],stone:[f.box,f.stone]} as const
    for(const key of ['leaf','branch','stone'] as const) {
      const list=this.poses[key]
      if(!list.length)continue
      const [geometry,material]=assets[key], mesh=new T.InstancedMesh(geometry,material,list.length)
      mesh.name='Archipelago / distant '+key
      for(const [i,{position,size,color,yaw,roll}] of list.entries()){
        model.position.set(...position);model.scale.set(...size)
        model.rotation.set(0,yaw,roll,'YXZ');model.updateMatrix()
        mesh.setMatrixAt(i,model.matrix);mesh.setColorAt(i,tint.set(color))
      }
      mesh.computeBoundingSphere()
      parent.add(mesh)
    }
  }
}

function plantGrove(out:DistantDetails,island:SkyShelf) {
  const r=random(island.seed+4892), [x,y,z]=island.position
  const [rx,rz]=island.radii, c=Math.cos(island.yaw), s=Math.sin(island.yaw)
  const groups=[[-.42,.12],[.34,.21],[.18,-.39]] as const
  for(let i=0;i<island.grove;i++){
    const [a,b]=groups[i%groups.length], angle=r()*TAU, radius=.25*Math.sqrt(r()),
      px=(a+Math.cos(angle)*radius)*rx,pz=(b+Math.sin(angle)*radius)*rz
    const X=x+c*px+s*pz,Z=z-s*px+c*pz
    const h=(.91+r()*1.5)*(island.profile==='needle'?.77:1.0)
    const drift=(r()-.5)*.38
    out.mark('branch',[X+drift*.24,y+h*.36,Z],[.12+h*.023,h*.85,.11+h*.027],'#534c3e',angle,drift)
    out.mark('leaf',[X-drift*.38,y+h*.70,Z],[h*.56,h*.37,h*.46],lowerLeaves[i%lowerLeaves.length],angle)
    out.mark('leaf',[X+drift*.33,y+h*.97,Z-.14],[h*.39,h*.27,h*.35],upperLeaves[i%upperLeaves.length],angle+.38)
    if(island.detail==='middle'&&i%3!==1)
      out.mark('leaf',[X+.34,y+h*.83,Z+.19],[h*.42,h*.26,h*.34],lowerLeaves[(i+2)%lowerLeaves.length],angle-.53)
  }
}

function stoneRemnants(out:DistantDetails,island:SkyShelf) {
  if(island.ruin==='none')return
  const [x,y,z]=island.position, yaw=Math.atan2(-x,10.7-z), c=Math.cos(yaw),s=Math.sin(yaw)
  const sanctum=island.ruin==='sanctum'
  const width=sanctum ? 1.41 : 1.06
  const point=(x0:number,h:number,z0=0):P=>[x+c*x0+s*z0,y+h,z-s*x0+c*z0]
  const stone=(p:P,size:P,k:number,tilt=0)=>out.mark('stone',p,size,masonry[k%masonry.length],yaw,tilt)
  stone(point(0,.15),[width*2.88,.32,1.44],0)
  stone(point(0,.38),[width*2.30,.19,1.08],1)
  for(const side of [-1,1]){
    if(!sanctum&&side===1&&island.seed%2)continue
    for(let i=0;i<(sanctum?5:4);i++)stone(point(side*width,.58+i*.37),[.43+(i%2)*.068,.389,.45],i+2)
    stone(point(side*width,sanctum?2.22:1.98),[.65,.20,.62],3)
  }
  if(sanctum) {
    for(let i=0;i<7;i++){
      const a=(i+.5)*Math.PI/7
      stone(point(Math.cos(a)*width,2.20+Math.sin(a)*.82),[.63,.33,.54],i, a-Math.PI/2)
    }
    stone(point(.13,2.64,-.21),[.39,.24,.33],1)
  }else{
    stone(point(-.61,2.00),[1.14,.32,.53],2,-.19)
    stone(point(-.19,1.92),[.38,.29,.47],1,-.37)
  }
}

function roots(out:DistantDetails,island:SkyShelf) {
  if(island.detail!=='middle')return
  const R=random(island.seed+8432)
  const [x,,z]=island.position
  const face=Math.atan2(10.7-z,-x) + island.yaw
  for(let i=0;i<5;i++){
    const theta=face+(i-2)*.31
    const [x0,y0,z0]=surface(island,theta,profiles[island.profile][0],.993)
    const length=.62+R()*1.44
    const radius=.062+.058*R()
    out.mark('branch',[x0,y0-length*.43,z0],[radius,length,radius],'#466650',theta,.15*(R()-.5))
    if(i%2===0)out.mark('leaf',[x0+.09,y0-length*.62,z0-.07],[.13,.29,.11],upperLeaves[i%upperLeaves.length],theta)
  }
}

function waterfalls(water:Waterworks,island:SkyShelf) {
  const [x,,z]=island.position
  const c=Math.cos(island.yaw),s=Math.sin(island.yaw)
  const dx=-x,dz=10.7-z
  const angle=Math.atan2((s*dx+c*dz)/island.radii[1],(c*dx-s*dz)/island.radii[0])
  for(let n=0;n<island.falls;n++) {
    const [px,py,pz]=surface(island,angle+(n===0?-.24:.41),profiles[island.profile][0],1.024)
    const strength=island.detail==='far'?.66:n===0?.85:.74
    water.fall([px,py-.021,pz],n===0?1.10:.69,island.depth*(n===0?1.42:1.16),Math.atan2(-px,10.7-pz),strength)
  }
}

/** Geometry-only distant skyline. World sectors bound static batches for normal camera frustum culling. */
export function buildSkyArchipelago(parent:T.Group,f:Fabrication,water:Waterworks):void {
  const sectors=Array.from({length:4},()=>({rocks:new RockBatch(),details:new DistantDetails(),group:new T.Group()}))
  for(const island of skyShelves){
    const [x,,z]=island.position
    const bearing=Math.atan2(x,10.7-z)
    const index=((Math.floor((bearing+Math.PI*.25)/(Math.PI*.5)))+4)%4
    const sector=sectors[index]
    sector.rocks.append(island)
    plantGrove(sector.details,island)
    stoneRemnants(sector.details,island)
    roots(sector.details,island)
    waterfalls(water,island)
  }
  for(const [i,sector] of sectors.entries()){
    sector.group.name='Sky archipelago / horizon sector '+i
    sector.rocks.addTo(sector.group,f.cliff)
    sector.details.flush(sector.group,f)
    parent.add(sector.group)
  }
}
