import type {P} from './fabrication';
import * as T from 'three';
import {Fabrication,TAU,random,leaves,moss,soil,cool} from './fabrication';

export function colossalOak(f:Fabrication,p:P,scale=1,seed=53,flex?:T.Group) {
  const R=random(seed),u=(x:number,y:number,z:number):P=>[p[0]+x*scale,p[1]+y*scale,p[2]+z*scale];
  const trunk:Array<[number,number,number,number]>=[
    [0,0,0,.65],[.12,1.2,.06,.60],[.1,2.4,-.20,.51],[-.32,3.7,-.17,.45],
    [-.3,4.65,-.73,.36],[.24,5.37,-1.05,.28],[.98,6.01,-.98,.23],[1.76,6.54,-.91,.16],[2.41,6.82,-.82,.086]
  ];
  function chain(dat:Array<[number,number,number,number]>,shade:number){
    for(let j=1;j<dat.length;j++){
      const [x,y,z,r]=dat[j-1],[a,b,c]=dat[j];
      f.beam(u(x,y,z),u(a,b,c),r*scale,shade);
    }
  }
  chain(trunk,0x473c32);
  for(let i=0;i<6;i++){
    const theta=i*TAU/6, a=Math.cos(theta),b=Math.sin(theta),length= .55+.24*R();
    chain([[a*length,.05,b*length,.12],[a*.44,.11,b*.52,.17],[a*.33,.48,b*.36,.25],[0,1.31,0,.18]],0x514033);
  }
  const details = [
    [[.1,2.4,-.20,.31],[-.81,3.56,.65,.23],[-1.54,4.72,1.39,.18],[-1.81,5.61,2.73,.11],[-2.13,5.88,3.61,.047]],
    [[-.32,3.7,-.17,.28],[.18,4.49,.61,.24],[1.17,5.4,.44,.21],[2.46,5.81,.53,.16],[4.04,6.1,-.22,.071],[4.87,6.49,-.53,.034]],
    [[-.3,4.65,-.73,.24],[-1.08,5.32,-1.01,.19],[-1.77,6.22,-2.05,.105],[-1.85,6.72,-2.86,.04]],
    [[.24,5.38,-1.05,.21],[1.2,6.1,-2.09,.175],[1.54,6.31,-3.29,.12],[2.4,6.89,-4.26,.059]],
    [[.98,6.01,-.98,.17],[2.47,6.87,-1.56,.14],[3.23,7.2,-.12,.095],[4.5,7.6,.23,.052]],
    [[1.17,5.4,.44,.13],[1.62,5.71,1.69,.105],[2.34,6.2,2.49,.079],[3.54,5.38,4.16,.085],[4.09,4.77,4.93,.063],[5.37,5.31,5.62,.038]],
    [[-1.54,4.72,1.39,.18],[-.84,5.32,2.87,.103],[.83,4.81,4.35,.078],[1.54,4.51,6.15,.059],[2.55,5.13,6.61,.031]]
  ] as Array<Array<[number,number,number,number]>>;
  for(const d of details)chain(d,0x493932);
  let leafCount=0;
  for(const branch of [[[-1.42,5.2,1.16,.14],[-2.52,6.13,1.18,.04]] as Array<[number,number,number,number]>, ...details, trunk]){
    for(let n=0;n<branch.length-1;n++){
      if(n<branch.length-3)continue;
      const [x,y,z]=branch[n+1], jr=(.58+R()*.48)*scale;
      for(let i=0;i<9;i++){
        const a=R()*TAU,t=R()*1.54,h=(R()-.24)*1.32,l=jr*(.54+.31*R());
        f.add(leafCount++%5?f.foliage:f.nugget,f.leaf,u(x+t*Math.cos(a),y+h+.24,z+t*Math.sin(a)),[l*(.87+R()*.67),l*.62,l*1.21],leaves[R()*leaves.length|0],R()*TAU,0,0,true);
      }
      if(R()>.42)vine(f,u(x,y-.21,z),.95+R()*1.27,seed+n*12,flex?.uuid);
    }
  }
}

export function vine(f:Fabrication,p:P,length:number,seed:number,_flex?:string){
  const R=random(seed), [x,y,z]=p;
  const n=Math.ceil(length/.17);let last=p;
  for(let i=1;i<=n;i++){
    const d=i/n,w=Math.sin(i*.37+seed)*.18*d;
    const point:P=[x+w,y-d*length,z+Math.sin(i*.5)*.054*d];
    f.beam(last,point,.014*(1-.5*d),0x56713c,f.leaf,f.twig,false);last=point;
    if(R()<.13)continue;
    const flip=(i%2?1:-1);
    f.add(f.nugget,f.leaf,[point[0]+flip*.055,point[1],point[2]],[.111*(1-.55*d),.069,.093],
      moss[R()*moss.length|0],R()*.5,flip*.48,0,false);
  }
}

export function lawn(f:Fabrication,p:P,radius:number,count:number,seed:number,lush=.9) {
  const R=random(seed),[x,y,z]=p;
  for(let k=0;k<count;k++){
    const a=R()*TAU,l=radius*Math.sqrt(R()),o=x+l*Math.cos(a),w=z+l*Math.sin(a);
    if(R()<.19){
      f.add(f.nugget,f.leaf,[o,y+.033,w],[.18+.12*R()*lush,.042,.113+.13*R()*lush],moss[R()*moss.length|0],a,0,0,false);
    }
    const h=(.08+R()*.18)*lush;
    for(let j=0;j<3;j++) f.add(f.box,f.leaf,[o+(R()-.5)*.071,y+h*.46,w+(R()-.5)*.079],
      [.019+.017*R(),h*.94,.015+.013*R()],leaves[R()*leaves.length|0],R()*TAU,(R()-.5)*.65,(R()-.5)*.47,false);
  }
}

export function boulders(f:Fabrication,p:P,s:number,seed:number) {
  const R=random(seed);
  for(let i=0;i<7;i++){
    const theta=R()*TAU, r=R()*s, [x,y,z]=p;
    const k= (.36+R()*.33)*s;
    f.rock([x+r*Math.cos(theta),y+k*.23,z+r*Math.sin(theta)],[k*.94,k*.59,k*.73],soil[R()*soil.length|0],theta);
    f.add(f.nugget,f.leaf,[x+r*Math.cos(theta),y+k*.77,z+r*Math.sin(theta)],[k*.53,k*.11,k*.50],moss[i%moss.length],theta,0,0,false);
  }
}

export function mushrooms(f:Fabrication,p:P,seed:number,violet=false,size=1){
  const R=random(seed),[x,y,z]=p,a=mushroomsCap;
  const cap=violet?0xa463d6:0x278fc7, g=violet?0xf8c3ff:0x8ce5f3;
  for(let i=0;i<6;i++){
    const u=x+size*(R()-.5)*.57,w=z+size*(R()-.5)*.61,h=(.11+R()*.25)*size;
    const lean=(R()-.5)*h*.31;
    f.beam([u,y,w],[u+lean,y+h,w],h*.096,violet?0x8870a0:0x88bec1,f.leaf,f.twig,false);
    const yaw=Math.round(R()*4)*Math.PI/2+.15;
    const tint=new T.Color(cap).multiplyScalar(.69+.53*R());
    f.add(a,f.glow,[u+lean,y+h,w],[h*.43,h*.15,h*.43],g,yaw,0,0,false);
    f.add(a,f.fungus,[u+lean,y+h*1.095,w],[h*.56,h*.26,h*.56],tint,yaw,0,0,false);
    for(let j=0;j<3;j++){
      const a=R()*TAU,d=R()*h*.48;
      f.glowBox([u+lean+Math.cos(a)*d,y+h*1.22,w+Math.sin(a)*d],[h*.16,.018,h*.15],g);
    }
  }
}
// Offset square terraces give the cap a broken, 3D pixel silhouette.
const mushroomsCap=new T.LatheGeometry([
  new T.Vector2(0,-.50),new T.Vector2(.56,-.50),new T.Vector2(.85,-.34),
  new T.Vector2(.87,-.14),new T.Vector2(.76,-.13),new T.Vector2(.76,.08),
  new T.Vector2(.56,.085),new T.Vector2(.56,.30),new T.Vector2(.31,.31),
  new T.Vector2(.31,.5),new T.Vector2(0,.5)
],4);
mushroomsCap.rotateY(Math.PI/4);

export function crystals(f:Fabrication,p:P,seed:number,scale=1,blue=false){
  const R=random(seed),[x,y,z]=p;
  for(let i=0;i<8;i++){
    const a=R()*TAU,l=R()*.47*scale,h=(.23+R()*.69)*scale,px=x+Math.cos(a)*l,pz=z+Math.sin(a)*l;
    f.add(crystalShaft,f.crystal,[px,y+h*.47,pz],[h*.44,h,h*.36],blue?0x88e0ff:0xc6a3fc,a,(R()-.5)*.91,0,true);
    f.add(crystalShaft,f.glow,[px,y+h*.52,pz],[h*.075,h*.84,h*.075],blue?0x9bfcff:0xe1b3ff,a,0,0,false);
  }
}
const crystalShaft=new T.LatheGeometry([new T.Vector2(.4,-.5),new T.Vector2(.72,-.35),new T.Vector2(.68,.31),new T.Vector2(0,.499)],6);

export function skyIsland(f:Fabrication,p:P,rx:number,depth:number,rz:number,seed:number,top=false) {
  const R=random(seed),N=14,v:number[]=[],color:number[]=[],ix:number[]=[];
  const rings=[1,.985,.83,.63,.34,.13,0.006], heights=[0,-.13,-.28,-.49,-.73,-.89,-1];
  const crown=Array.from({length:N},()=>.81+.31*R());
  for(let ring=0;ring<rings.length;ring++)for(let j=0;j<N;j++){
    const a=j/N*TAU, q=crown[j]*rings[ring], layer=heights[ring];
    v.push(p[0]+rx*Math.cos(a)*q+layer*rx*.25,p[1]+depth*layer+(ring<2?R()*depth*.043:0),p[2]+rz*Math.sin(a)*q+layer*rz*.34);
    new T.Color(soil[R()*soil.length|0]).multiplyScalar(.75+(1+layer)*.51).toArray(color,color.length);
    if(ring){const j2=(j+1)%N,A=N*(ring-1)+j,B=N*(ring-1)+j2,C=ring*N+j,D=ring*N+j2;ix.push(A,B,D,D,C,A)}
  }
  if(top){
    // Only decorative floating shelves need their own dry crest. Walkable
    // islands keep their separately authored terrain tops.
    const first=v.length/3;
    for(let i=0;i<N;i++){
      const j=i*3;v.push(v[j],v[j+1]+.022,v[j+2]);
      new T.Color(['#6f8055','#5c775b','#687858','#506d57'][i%4]).toArray(color,color.length);
    }
    const center=v.length/3;v.push(p[0],p[1]+.07,p[2]);
    new T.Color('#658357').toArray(color,color.length);
    for(let i=0;i<N;i++)ix.push(center,first+(i+1)%N,first+i);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('color',new T.Float32BufferAttribute(color,3));g.setIndex(ix);g.computeVertexNormals();
  const o=new T.Mesh(g,f.cliff);o.name=top?'Distant limestone shelf / planted crest':'Rock undercut';o.receiveShadow=true;f.root.add(o);
  for(let j=0;j<17;j++){
    const a=j*TAU/17,b=.75+.17*R();
    f.rock([p[0]+Math.cos(a)*rx*b,p[1]-depth*.04,p[2]+Math.sin(a)*rz*b],[rx*.21,depth*(.065+.12*R()),rz*.21],cool[R()*cool.length|0],a);
  }
}

export function distantForest(f:Fabrication,p:P,rx:number,rz:number,n:number,seed:number){
  const R=random(seed), groups=[[-.43,.13],[.28,-.27],[.15,.37]] as const;
  for(let i=0;i<n;i++){
    const c=groups[i%groups.length], a=R()*TAU, ring=Math.sqrt(R())*(i%3===0?.25:.33);
    const x=p[0]+(c[0]+Math.cos(a)*ring)*rx, z=p[2]+(c[1]+Math.sin(a)*ring)*rz;
    const y=p[1]+.044, h=.69+R()*2.14+(i%5===0?.52:0), lean=(R()-.5)*h*.28;
    f.beam([x,y,z],[x+lean,y+h*.91,z-.10],.059+h*.025,0x433e34,f.bark,f.stems,false);
    for(let k=0;k<4;k++){
      const p:P=[x+lean*.68+(R()-.50)*h*.46,y+h*(.58+k*.133)+R()*.22,z+(R()-.50)*h*.42];
      const q=.68+R()*.44+(k===1?.19:0),green=k===3&&i%4===0?'#889c4a':leaves[R()*leaves.length|0];
      f.add(f.nugget,f.leaf,p,[h*.46*q,h*.38*q,h*(.36+.09*R())*q],green,R()*TAU,0,0,false);
    }
  }
}
