import * as T from 'three';
import { arch } from './masonry';
import { moss,random } from './fabrication';
import type { Fabrication,P } from './fabrication';

/** Add carved depth above the fixed northern portal supports, not new route obstacles. */
export function buildCinematicRuin(f:Fabrication,anchor:P) {
  const [x,y,z]=anchor;
  const R=random(468677);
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
      const gain=(.43+.57*twilight)*(.97+.03*Math.cos(elapsed*.73));
      material.color.setRGB(.40*gain,.78*gain,.88*gain);
    },
  };
}
