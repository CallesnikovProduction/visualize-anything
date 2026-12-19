import * as T from 'three';
import { arch } from './masonry';
import { moss,random } from './fabrication';
import type { Fabrication,P } from './fabrication';

const veilVertex=String.raw`
attribute float layer;
varying vec2 thread;
varying float sheet;
void main(){
  thread=uv;
  sheet=layer;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

const veilFragment=String.raw`
uniform float clock,dusk;
varying vec2 thread;
varying float sheet;
void main(){
  // Coarse samples agree with the world texel density, not the camera.
  vec2 texel=floor(thread*vec2(31.,87.))/vec2(31.,87.);
  float y=texel.y, wave=texel.x*24.+sheet*4.43;
  float flow=clock*.52;
  float stem=.5+.5*sin(wave+sin(y*6.8+sheet)*.76);
  float veil=smoothstep(.22,.91,stem)*(.68+.32*sin(wave*.73-y*7.+flow));
  float body=1.-smoothstep(.07,.49,abs(texel.x-.5));
  float height=smoothstep(.005,.145,y)*(1.-smoothstep(.32,.94,y));
  float moving=.61+.39*sin(y*15.7-flow+sheet*1.7);
  float opacity=body*height*(.046+.15*veil+.037*moving)*(.72+.28*dusk);
  vec3 pigment=mix(vec3(.026,.38,.43),vec3(.11,.72,.69),moving*veil);
  gl_FragColor=vec4(pigment,opacity);
  #include <colorspace_fragment>
}`;

/** Sparse depth layers in one drawable. Scene reflection sees the same strands. */
function portalVeil(parent:T.Group,[x,y,z]:P) {
  const pos:number[]=[],uv:number[]=[],layers:number[]=[],triangles:number[]=[];
  for(let sheet=0;sheet<3;sheet++){
    const angle=(sheet-1)*.86,half=.69+sheet*.052;
    const dx=Math.cos(angle)*half,dz=Math.sin(angle)*half;
    const cx=x+(sheet-1)*.29,cz=z-.30-sheet*.12;
    const base=pos.length/3, bottom=y+.08, top=y+2.94+sheet*.21;
    pos.push(cx-dx,bottom,cz-dz,cx+dx,bottom,cz+dz,cx-dx,top,cz-dz,cx+dx,top,cz+dz);
    uv.push(0,0,1,0,0,1,1,1);layers.push(sheet,sheet,sheet,sheet);
    triangles.push(base,base+1,base+2,base+1,base+3,base+2);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('layer',new T.Float32BufferAttribute(layers,1));
  geo.setIndex(triangles);
  const material=new T.ShaderMaterial({
    uniforms:{clock:{value:0},dusk:{value:0}},
    vertexShader:veilVertex,fragmentShader:veilFragment,side:T.DoubleSide,forceSinglePass:true,
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,
  });
  const mesh=new T.Mesh(geo,material);
  mesh.name='Portal veil / three world-space layers';mesh.renderOrder=3;parent.add(mesh);
  return material.uniforms;
}

/** Add carved depth above the fixed northern portal supports, not new route obstacles. */
export function buildCinematicRuin(f:Fabrication,anchor:P) {
  const [x,y,z]=anchor;
  const R=random(468677);
  const veil=portalVeil(f.root,anchor);
  arch(f,[x,y+3.04,z-.27],3.07,2.66,.47,0,19651,21,false);
  for(const side of [-1,1]){
    // Cantilevered crown fittings are above the existing physical clearance.
    for(let i=0;i<3;i++)f.block([x+side*(2.68+i*.105),y+2.93+i*.142,z-.13],
      [.69+i*.10,.16,.89-i*.074],['#625c55','#78776a','#535b57'][i],0,side*.019);
  }
  for(let i=0;i<32;i++){
    const angle=.19+R()*2.74, radius=3.29+R()*.15;
    if((angle>.72&&angle<1.20&&i%3===1)||i%8===3)continue;
    const p:P=[x+Math.cos(angle)*radius,y+3.04+Math.sin(angle)*radius*.87,z-.23+(R()-.5)*.48];
    f.add(f.foliage,f.leaf,p,[.085+R()*.11,.047+R()*.10,.076+R()*.13],moss[i%moss.length],R(),0,0,false);
  }

  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const brighter=new T.Color(0x69ffed), cold=new T.Color(0x12aabe);
  function channels(radius:number,k:number,base:number,front:number,count:number,width:number,skip:number):void {
    for(let i=0;i<count;i++){
      if(i%skip===2||i===count-2)continue;
      const a=(i+.10)*Math.PI/count,b=(i+.85)*Math.PI/count;
      const tint=cold.clone().lerp(brighter,.44+R()*.56);
      const q=positions.length/3;
      for(const [u,r,d] of [[a,radius,front],[a,radius+width,front],[b,radius,front],[b,radius+width,front],
        [a,radius,front-.075],[b,radius,front-.075]]){
        positions.push(x+Math.cos(u)*r,y+base+Math.sin(u)*r*k,z+d);
        colors.push(tint.r,tint.g,tint.b);
      }
      indices.push(q,q+1,q+2,q+2,q+1,q+3,q,q+2,q+4,q+2,q+5,q+4);
    }
  }
  // The main channel follows the actual facing/intrados of the heavy entry arch;
  // the narrower outline is on the shorter, recessed masonry frame.
  channels(2.39,2.18/2.60,2.52,.344,21,.047,7);
  channels(2.035,1.89/2.25,2.68,-.377,19,.036,11);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);
  const material=new T.MeshBasicMaterial({vertexColors:true,color:0xa2d8e3,toneMapped:false,side:T.DoubleSide});
  const veins=new T.Mesh(g,material);veins.name='Inlaid arcane channels / two stone planes';f.root.add(veins);
  return {
    update(twilight:number,elapsed:number) {
      // A slow small change in material energy only. Lamps and shadows do not strobe.
      veil.clock.value=elapsed;veil.dusk.value=twilight;
      const gain=(.43+.57*twilight)*(.97+.03*Math.cos(elapsed*.73));
      material.color.setRGB(.40*gain,.78*gain,.88*gain);
    },
  };
}
