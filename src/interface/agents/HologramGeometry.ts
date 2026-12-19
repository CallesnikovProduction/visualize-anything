import type { AgentId } from './HologramPreferences.ts'
import { artifacts, emitterFacets } from './HologramArtifactDesign.ts'
import type { Facet, Vec } from './HologramArtifactDesign.ts'

const riser:Readonly<Record<AgentId,readonly Vec[][]>> = {
  navigator:[
    [[-.60,-.81,.26],[-.60,-.91,.26],[-.32,-1.01,.26]],
    [[.60,-.81,.26],[.60,-.91,.26],[.32,-1.01,.26]],
  ],
  analyst:[
    [[-.51,-.81,.37],[-.51,-.92,.37],[-.24,-1.02,.37]],
    [[.50,-.81,-.37],[.50,-.92,-.37],[.24,-1.02,-.37]],
  ],
  maker:[
    [[-.50,-.81,.39],[-.50,-.91,.39],[-.25,-1.02,.39]],
    [[.50,-.81,.39],[.50,-.91,.39],[.25,-1.02,.39]],
  ],
  reviewer:[
    [[-.58,-.81,.39],[-.58,-.91,.39],[-.20,-1.02,.39]],
    [[.58,-.81,.39],[.58,-.91,.39],[.20,-1.02,.39]],
  ],
}
const digits=(n:number)=>Math.round(n*100)/100
type Projected = {point:string; depth:number}

/** Project the real voxel sculpture and ground hardware into one orbit camera. */
export function projectHologram(id:AgentId,yaw:number,zoom:number) {
  const angle=yaw*Math.PI/180, cos=Math.cos(angle),sin=Math.sin(angle)
  const pitch=.402, lift=Math.sqrt(1-pitch*pitch)
  const projection=(magnification:number,centerY:number)=>([x,y,z]:Vec):Projected=>{
    const horizontal=x*cos+z*sin, radial=-x*sin+z*cos
    const vertical=lift*y-pitch*radial,depth=pitch*y+lift*radial
    const scale=76*magnification/(1-.10*depth)
    return {point:`${digits(180+horizontal*scale)},${digits(centerY-vertical*scale)}`,depth}
  }
  const lens=projection(1+(zoom-1)*.66,117+Math.max(0,zoom-1)*38)
  const floorspace=projection(.923,117)
  const surfaces=(facets:readonly Facet[], project:(v:Vec)=>Projected)=>{
    const near:Vec=[-lift*sin,pitch,lift*cos]
    return facets.filter(({normal:n,vertices:[v]})=>n.reduce((sum,c,i)=>sum+c*(near[i]-.10*v[i]),0)>.004)
      .map(({vertices,tone,normal:n})=>{
        const pts=vertices.map(project)
        const shade=n[1]>0?'top':n[0]!==0?'side':'front'
        return {points:pts.map(p=>p.point).join(' '),depth:pts.reduce((sum,p)=>sum+p.depth,0)/pts.length,tone,shade}
      }).sort((a,b)=>a.depth-b.depth)
  }
  // Couplers use the common chamber pose rather than magnifying into the floor.
  const paths=riser[id].map(path=>path.map((v,i)=>(i===0?lens:floorspace)(v).point).join(' '))
  return {faces:surfaces(artifacts[id],lens),emitter:surfaces(emitterFacets,floorspace),accents:[] as string[],paths}
}
