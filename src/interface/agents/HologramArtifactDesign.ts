import type { AgentId } from './HologramPreferences.ts'

export type Vec = readonly [x:number, y:number, z:number]
export type Tone = 'core'|'trim'|'plinth'|'glint'|'metal'|'shadow'
export interface Facet {
  readonly vertices: readonly Vec[]
  readonly normal: Vec
  readonly tone: Tone
}

/** Sculptures are built on a single world-pixel grid. Only exposed faces survive. */
class Workshop {
  readonly #cells=new Map<string,Tone>()
  readonly #origin:Vec
  readonly #step:Vec
  constructor(origin:Vec,step:Vec){this.#origin=origin;this.#step=step}
  private key(x:number,y:number,z:number){return `${x},${y},${z}`}
  set(x:number,y:number,z:number,tone:Tone){
    this.#cells.set(this.key(x,y,z),tone)
  }
  block(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number,tone:Tone){
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(let z=z0;z<=z1;z++)this.set(x,y,z,tone)
  }
  erase(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number){
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(let z=z0;z<=z1;z++)this.#cells.delete(this.key(x,y,z))
  }
  steppedDeck(radius:number,y:number,depth:number,tone:Tone){
    for(let x=-radius;x<=radius;x++)for(let z=-radius;z<=radius;z++){
      if(Math.abs(x)+Math.abs(z)<=radius*1.52)this.block(x,x,y,y+depth-1,z,z,tone)
    }
  }
  seedRails(x0:number,x1:number,y:number,z:number,tone:Tone='trim'){
    for(let x=x0;x<=x1;x+=2)this.set(x,y,z,tone)
  }
  finish(): readonly Facet[]{
    const slices=new Map<string,{axis:number;dir:number;plane:number;tone:Tone;cells:Set<string>}>()
    for(const [key,tone] of this.#cells){
      const p=key.split(',').map(Number)
      for(let axis=0;axis<3;axis++)for(const dir of [-1,1]){
        const adjacent=[...p];adjacent[axis]+=dir
        if(this.#cells.has(this.key(adjacent[0],adjacent[1],adjacent[2])))continue
        const a=(axis+1)%3,b=(axis+2)%3,plane=p[axis]+(dir>0?1:0)
        const k=`${axis}|${dir}|${plane}|${tone}`
        let slice=slices.get(k)
        if(!slice){
          slice={axis,dir,plane,tone,cells:new Set()}
          slices.set(k,slice)
        }
        slice.cells.add(`${p[a]},${p[b]}`)
      }
    }
    const result:Facet[]=[]
    for(const {axis,dir,plane,tone,cells} of slices.values()){
      const a=(axis+1)%3,b=(axis+2)%3
      // Join contiguous coplanar tiles of the same pigment. Individual studs,
      // glyphs and deliberate color changes remain on the surface.
      const all=[...cells].map(key=>key.split(',').map(Number)).sort((l,r)=>l[0]-r[0]||l[1]-r[1])
      for(const [u,v] of all){
        if(!cells.has(`${u},${v}`))continue
        let un=u+1,vn=v+1
        while(cells.has(`${un},${v}`))un++
        while(Array.from({length:un-u},(_,j)=>u+j).every(i=>cells.has(`${i},${vn}`)))vn++
        for(let i=u;i<un;i++)for(let j=v;j<vn;j++)cells.delete(`${i},${j}`)
        const vertices=([[u,v],[un,v],[un,vn],[u,vn]] as const).map(([m,n]):Vec=>{
          const p=[0,0,0];p[axis]=plane;p[a]=m;p[b]=n
          return [p[0]*this.#step[0]+this.#origin[0],p[1]*this.#step[1]+this.#origin[1],p[2]*this.#step[2]+this.#origin[2]]
        })
        const normal:[number,number,number]=[0,0,0];normal[axis]=dir
        result.push({vertices,normal,tone})
      }
    }
    return result
  }
}
const artifact=()=>new Workshop([-.052,-.79,-.055],[.105,.103,.109])

/** Field heliograph: three dial tiers, rangefinder fins, an open compass window. */
function navigator(){
  const v=artifact()
  v.steppedDeck(7,0,2,'shadow');v.steppedDeck(6,2,1,'metal')
  v.block(-5,5,3,4,-4,4,'core');v.block(-3,3,5,5,-3,3,'trim')
  for(const s of [-1,1]){
    v.block(s<0?-8:7,s<0?-7:8,2,3,-2,2,'metal')
    v.block(s<0?-8:7,s<0?-7:8,4,4,-1,1,'trim')
    v.block(s<0?-7:6,s<0?-6:7,5,10,-1,1,'core')
    v.block(s<0?-7:6,s<0?-6:7,11,13,-1,0,'metal')
    v.block(s<0?-6:5,s<0?-5:6,14,15,-1,0,'trim')
    for(let y=6;y<13;y+=2) v.set(s*6,y,2,'glint')
  }
  for(let y=5;y<=17;y++){
    const width=y<=6?4:y===7?5:y<=14?6:y<=15?5:y===16?4:2
    for(let x=-width;x<=width;x++){
      const opening=y>=8&&y<=14&&Math.abs(x)<= (y===8||y===14?2:4)
      if(!opening){
        v.block(x,x,y,y,-3,1,Math.abs(x)===width?'metal':'core')
        if((x+y)%3!==0)v.set(x,y,2,'trim')
      }
    }
  }
  // The suspended needle has thickness and a broken outline, not drawn-on line art.
  v.block(-1,1,7,9,-2,0,'shadow');v.block(-1,1,10,14,-2,0,'glint')
  v.block(-2,2,10,12,-2,-1,'core');v.set(0,15,0,'glint')
  v.seedRails(-4,4,2,5);v.seedRails(-3,3,3,5,'glint')
  v.block(-2,2,0,1,6,6,'metal');v.set(0,1,7,'glint')
  return v.finish()
}

/** Survey observatory: a cantilevered direction scope on a stepped instrument. */
function analyst(){
  const v=artifact()
  v.steppedDeck(7,0,2,'shadow');v.steppedDeck(6,2,1,'metal')
  v.block(-5,5,3,4,-5,4,'core');v.block(-4,3,5,10,-4,1,'core')
  for(let side of [-1,1]){
    v.block(side<0?-6:5,side<0?-5:6,4,7,-4,1,'metal')
    for(let y=4;y<=8;y+=2)v.set(side*5,y,2,'trim')
  }
  v.block(-4,1,8,11,-4,-1,'metal')
  // Diagonal barrel made of overlapping two- or three-pixel sections.
  for(let i=0;i<8;i++){
    const x=-5+i,z=-5+Math.floor(i*.81),y=8+Math.floor(i*.82)
    const flare=i>4?2:1, tone=i===4||i===7?'trim':'core'
    v.block(x-1,x+1,y-flare,y+flare,z-flare,z+flare,tone)
    v.set(x,y+flare+1,z,i%2===0?'trim':'metal')
    if(i>1)v.set(x,y-1,z+flare+1,i%2===0?'glint':'trim')
  }
  v.block(3,5,13,16,1,4,'metal');v.block(4,6,14,16,2,5,'trim')
  v.block(4,5,14,15,6,6,'glint');v.set(6,16,6,'core')
  v.block(-7,-6,9,13,1,3,'metal')
  for(let y=9;y<=13;y++)v.set(-7,y,4,y%2?'trim':'glint')
  v.block(-3,-1,3,5,4,6,'metal');v.block(1,4,3,4,4,6,'metal')
  v.seedRails(-4,4,3,7,'trim');v.seedRails(-3,4,5,3,'glint')
  return v.finish()
}

/** Field forge: paired ribs, open firebox, cantilever and short chimney. */
function maker(){
  const v=artifact()
  v.steppedDeck(7,0,2,'shadow');v.steppedDeck(6,2,1,'metal')
  v.block(-6,6,3,10,-4,4,'core')
  v.block(-5,5,11,12,-4,3,'metal')
  v.erase(-3,3,4,8,-2,4)
  v.block(-2,2,4,7,-2,-2,'glint');v.block(-1,1,8,8,0,0,'glint')
  v.block(-3,3,4,4,0,3,'metal');v.seedRails(-3,3,4,4,'trim')
  v.block(-4,4,9,9,4,5,'metal');v.seedRails(-4,4,10,5,'trim')
  for(const s of [-1,1]){
    v.block(s<0?-8:7,s<0?-7:8,3,8,-2,2,'metal')
    v.block(s*5,s*5,4,9,5,5,'metal')
    for(let y=4;y<=9;y+=2){
      v.set(s*6,y,5,'trim');v.set(s*7,y,3,'trim')
      v.set(s*8,y,0,'trim')
    }
  }
  v.block(2,4,12,16,-3,-1,'core');v.block(1,5,16,17,-4,0,'trim')
  v.erase(2,4,17,17,-3,-1);v.block(-6,-4,11,12,0,2,'trim')
  v.block(-3,3,3,3,5,6,'metal');v.seedRails(-4,4,2,6,'trim')
  return v.finish()
}

/** Witness press: paired archive slabs and a suspended checker between them. */
function reviewer(){
  const v=artifact()
  v.steppedDeck(7,0,2,'shadow');v.steppedDeck(6,2,1,'metal')
  for(const s of [-1,1]){
    const b=s<0?-7:4
    v.block(b,b+2,3,12,-3,3,'core')
    v.block(b-1,b+3,3,4,-4,4,'metal');v.block(b-1,b+3,11,12,-4,4,'metal')
    v.block(b,b+2,4,11,4,4,'shadow')
    for(let y=5;y<=10;y++){
      v.set(b,y,5,'trim');v.set(b+2,y,5,'trim')
      if(y%2===0)v.set(b+1,y,5,'glint')
    }
    v.block(b,b+2,5,10,-4,-4,'metal')
    v.seedRails(b,b+2,7,-5,'trim');v.seedRails(b,b+2,9,-5,'trim')
  }
  v.block(-7,6,12,13,-3,3,'core');v.block(-5,4,14,14,-2,2,'trim')
  v.block(-2,1,15,17,-2,2,'metal')
  v.block(-5,4,13,13,4,4,'metal');v.seedRails(-5,4,14,3,'trim')
  v.block(-1,1,7,12,-1,1,'metal');v.block(-2,2,7,8,-1,1,'core')
  v.block(-1,1,7,7,2,2,'glint')
  v.block(-2,1,4,4,0,3,'trim');v.set(0,5,3,'glint')
  v.seedRails(-5,4,2,6,'trim');v.set(0,3,6,'glint')
  return v.finish()
}

/** Station hardware remains physically stationary when the artifact is zoomed. */
function emitter(){
  const v=new Workshop([-.058,-1.27,-.055],[.118,.052,.11])
  v.steppedDeck(11,0,2,'shadow');v.steppedDeck(10,2,2,'plinth')
  v.steppedDeck(9,4,1,'metal');v.steppedDeck(7,5,1,'plinth')
  v.steppedDeck(5,6,1,'shadow');v.steppedDeck(3,6,2,'trim')
  for(let x=-7;x<8;x+=2){
    v.set(x,4,8,'trim');v.set(x,4,-8,'trim')
    v.set(8,4,x,'trim');v.set(-8,4,x,'trim')
  }
  for(const x of [-7,7])for(const z of [-5,5]){
    v.block(x-1,x+1,0,3,z-1,z+1,'plinth')
    v.set(x,4,z,'glint')
  }
  return v.finish()
}

export const emitterFacets=emitter()
export const artifacts:Readonly<Record<AgentId,readonly Facet[]>>={
  navigator:navigator(),analyst:analyst(),maker:maker(),reviewer:reviewer(),
}
