import * as T from 'three'
import type { Vec3, WorldLayout } from '../../core/contracts'

export interface ContactStamp {
  /** Geometric ground position. Radii are the solid footprint, not the falloff. */
  readonly position: Vec3
  readonly radius: readonly [number, number]
  readonly strength: number
}

const vtx = String.raw`
attribute vec4 contact;
varying vec4 vContact;
void main(){ vContact=contact; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }
`
const frag = String.raw`
varying vec4 vContact;
void main(){
  vec2 uv=abs(vContact.xy);
  vec2 nearFoot=max(vec2(0.),uv-vec2(.47));
  float falloff=1.-smoothstep(.04,1.,length(nearFoot)/.53);
  float core=1.-smoothstep(.46,.73,max(uv.x,uv.y));
  float ink=(.65*falloff+.29*core)*vContact.z;
  if(ink < .006) discard;
  gl_FragColor = vec4(.012,.024,.026,ink);
  #include <colorspace_fragment>
}
`

/**
 * Static, local ambient contacts. Bakes small feathered ground wedges into one
 * mesh, clipped to receiving collision-floor tops, so they follow physical
 * scale and perspective, never bleed through the abyss or become screen-space
 * halos. This is not SSAO or a second directional shadow system.
 */
export function buildContactOcclusion(parent:T.Group, layout:WorldLayout, extras:readonly ContactStamp[]=[]): T.Mesh {
  const anchors = layout.obstacles.map(({center,size,id}):ContactStamp=>({
    position:[center[0],center[1]-size[1]*.5,center[2]],
    radius:[size[0]*.47,size[2]*.47],
    strength:id==='city-table'?.43:/tree|pillar/.test(id)?.38:.30,
  })).concat(extras)
  const positions:number[]=[], contact:number[]=[], indices:number[]=[]
  for(const stamp of anchors){
    const [x,y,z]=stamp.position
    const rx=Math.max(.085,stamp.radius[0])*1.58+.084,rz=Math.max(.085,stamp.radius[1])*1.58+.084
    for(const floor of layout.walkables){
      const [cx,cy,cz]=floor.center,[w,h,d]=floor.size
      const top=cy+h*.5
      if(top<y-.11 || top>y+.12)continue
      const x0=Math.max(x-rx,cx-w*.5+.007), x1=Math.min(x+rx,cx+w*.5-.007)
      const z0=Math.max(z-rz,cz-d*.5+.007), z1=Math.min(z+rz,cz+d*.5-.007)
      if(x1<=x0||z1<=z0)continue
      const k=positions.length/3
      for(const p of [[x0,z0],[x1,z0],[x0,z1],[x1,z1]]){
        positions.push(p[0],top+.012,p[1])
        contact.push((p[0]-x)/rx,(p[1]-z)/rz,Math.min(.48,Math.max(0,stamp.strength)),0)
      }
      indices.push(k,k+2,k+1,k+1,k+2,k+3)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('contact',new T.Float32BufferAttribute(contact,4))
  g.setIndex(indices)
  const material=new T.ShaderMaterial({ vertexShader:vtx, fragmentShader:frag, transparent:true, depthWrite:false, toneMapped:false })
  // Early transparent ordering still respects depth testing and the actual floor.
  const mesh=new T.Mesh(g,material)
  mesh.name='Baked footprint contacts'
  mesh.renderOrder=1
  parent.add(mesh)
  return mesh
}
