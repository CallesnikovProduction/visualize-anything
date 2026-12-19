import * as T from 'three';
import type {BoxSpec} from '../../core/contracts';
import type {P} from './fabrication';
import {Fabrication,cool,leaves,moss,random,TAU} from './fabrication';
import {arch,pillar,perch,lantern} from './masonry';
import {boulders,crystals,lawn,mushrooms,vine} from './nature';
import type {WaterSpan} from './water';
import type {Atmosphere} from './atmosphere';

const ochre=['#8d816d','#a19787','#77786c','#ae9c85','#716d62','#978c78'];
const ridge=['#6d7265','#5b685c','#818071','#535b56','#849180','#a09170'];

function foot(b:BoxSpec):P {
  return [b.center[0],b.center[1]-b.size[1]/2,b.center[2]];
}

function wornArrivalColumn(f:Fabrication,b:BoxSpec,a:Atmosphere) {
  const [x,y,z]=foot(b),[w,h,d]=b.size,R=random(93678);
  const rows=[.255,.234,.434,.525,.409,.530,.427,.443,.47,.32,.45,.35];
  for(let i=0,sum=0;i<rows.length;i++){
    const dy=rows[i],wide=i<2?1.05:i%4===2?1.045:.83;
    const sx=(R()-.5)*.081,sz=(R()-.5)*.063;
    f.block([x+sx,y+sum+dy*.50,z+sz],[w*wide,dy*.98,d*wide],ochre[i%ochre.length],(R()-.5)*.092);
    if(i%3===1){
      f.block([x,y+sum+dy*.88,z],[w*1.18,.137,d*1.19],'#9f8b70');
      f.block([x,y+sum+dy*.78,z],[w*1.08,.062,d*1.10],'#6c5846');
    }
    if(i<5||i>8)lawn(f,[x+sx-.35,y+sum+dy,z+.30],.21,14,615+i,1.05);
    sum+=dy;
  }
  f.block([x-.43,y+.141,z+.21],[1.27,.282,1.19],'#938469',-.06);
  f.block([x+.40,y+.148,z+.44],[.66,.25,.78],ochre[1],.16);
  for(let i=0;i<4;i++){
    f.block([x+.30+i*.28,y+.061+i*.036,z+.32+i*.141],[.41,.11+i*.061,.37],ochre[i],.12-.069*i);
  }
  let l:P=[x+.78,y+.28,z-.06];
  perch(f,l,1.24);a.localLight([l[0]+.055,l[1]+.91,l[2]+.21],0xffb556,6.8,12.2,6.4,'close-stone');
  const high:P=[x-.09,y+h*.761,z+.53];
  lantern(f,high,.77);a.localLight([high[0],high[1]+.38,high[2]+.19],0xffb64f,3.9,7.8,4.0,'close-stone');
  for(let i=0;i<6;i++)vine(f,[x-.45+.138*i,y+h-.083*i,z+.58-(i%2)*.12],.99+(i%3)*.85,233+i);
}

function overhang(f:Fabrication,p:P) {
  const [x,y,z]=p,R=random(96162);
  const trunk=[[-4.75,4.31,-3.91],[-3.30,4.66,-2.63],[-1.71,4.79,-2.62],[-.76,4.89,-2.18],[.51,4.80,-2.73],[1.84,4.91,-1.97],[2.87,5.25,-1.55]] as P[];
  const at=(q:P):P=>[x+q[0],y+q[1],z+q[2]];
  for(let i=0;i<trunk.length-1;i++){
    f.beam(at(trunk[i]),at(trunk[i+1]),.37-.055*i,'#343e31');
  }
  for(let i=0;i<14;i++){
    const seed=trunk[i%trunk.length], q:P=[seed[0]+.58*R(),seed[1]+.27+R()*.9,seed[2]+(R()-.26)*1.91];
    f.beam(at(seed),at(q),.067+R()*.083,'#50523a');
    for(let n=0;n<11;n++){
      let a=R()*TAU,d=.61*Math.sqrt(R()), scale=.22+.32*R();
      f.add(n%4?f.nugget:f.foliage,f.leaf,at([q[0]+d*Math.cos(a),q[1]+.27*R(),q[2]+d*Math.sin(a)]),
          [scale*1.76,scale*.53,scale*.94],leaves[(n+i+2)%leaves.length],a,0,0,true);
    }
    if(i%2===0)vine(f,at([q[0],q[1]-.27,q[2]]),.59+R()*1.32,8839+i);
  }
}

/** Asymmetric shadow canopy. Close the shaded left/central volumes; leave the right sky lit. */
function crossingCanopy(f:Fabrication) {
  const R=random(99270);
  const twigShoots:readonly P[]=[[-7.9,4.88,1.35],[-6.34,5.10,.59],[-5.01,5.32,-.34],[-3.49,5.44,-1.11],[-2.01,5.50,-1.91],[-.47,5.49,-2.13],[.79,5.56,-2.25]];
  for(let i=0;i<twigShoots.length-1;i++){
    const p=twigShoots[i],next=twigShoots[i+1];
    f.beam(p,next,.31*(1-i*.141),'#374238');
    const n=i<4?13:8;
    for(let k=0;k<n;k++){
      const a=R()*TAU,r=Math.sqrt(R())*(i<3?1.9:1.24),s=.25+.30*R();
      const q:P=[p[0]+Math.cos(a)*r+.86*R(),p[1]+.25+R()*.87,p[2]+Math.sin(a)*r];
      const shade=leaves[(i*2+k+R()*5|0)%leaves.length],angle=R()*.7;
      // Natural gaps at the tapered crown admit actual sunlight to the paving.
      // Keep small leaves on the lit tips without painting a light over the scene.
      if(i>=3&&k%6===1)continue;
      const tip=i>=2&&k%5===2;
      f.add(f.foliage,f.leaf,q,[s*(i<3?2.60:1.56),s*.53,s*1.31],tip?'#778548':shade,angle,0,0,true);
      if(k%4===0&&i<4)vine(f,[q[0],q[1]-.19,q[2]],.67+R()*1.15,987+i*31+k);
    }
  }
  // Bush masses behind the cyan post frame depth; no impassable geometry on the walks.
  for(let i=0;i<17;i++){
    const x=-7.39+(i%6)*.31,z=-7.86-Math.floor(i/6)*.52,y=.78+R()*1.72;
    f.add(f.foliage,f.leaf,[x,y,z],[.40+R()*.36,.31+R()*.36,.37+R()*.30],leaves[i%5],.31*R(),0,0,true);
  }
}


/** Dark middle plane behind the left shoulder of the cyan portal. */
function fartherGrove(f:Fabrication) {
  const R=random(62823);
  const roots:readonly P[]=[[-5.49,-.29,-10.3],[-6.70,-.73,-11.81],[-7.88,-.77,-10.43]];
  for(const [i,r] of roots.entries()){
    const [x,y,z]=r;
    // The first tree roots into the vertical terrace flank, never onto a navigation box.
    f.beam([x+.64,.05,z+.31],[x+.07,y+.53,z+.03],.19,'#34433f');
    const fork:P=[x-.30,y+3.45-i*.23,z-.25];
    const crown:P=[x+.13,y+6.05-i*.42,z-.73];
    f.beam([x,y,z],fork,.32-i*.025,'#30423a');
    f.beam(fork,crown,.21-i*.023,'#354c43');
    const end:P=[x+1.62,y+6.86-i*.40,z-1.13];
    f.beam(crown,end,.13-i*.017,'#3d5244');
    for(let k=0;k<6;k++){
      const a=R()*TAU,v=.30+R()*.73,s=.63+.28*R();
      const p:P=[crown[0]+Math.cos(a)*v+i*.10,crown[1]+.43+R()*.76,crown[2]+Math.sin(a)*v];
      f.add(f.foliage,f.leaf,p,[s*1.44,s*.62,s*.92],leaves[(k+3*i)%leaves.length],R()*.71,0,0,true);
      if(k%3===0)vine(f,[p[0],p[1]-.19,p[2]],.74+R()*.55,721+i*10+k);
    }
  }
  const seq:readonly P[]=[[-5.9,5.3,-11.08],[-4.51,5.90,-11.75],[-3.09,6.53,-11.62],[-1.81,6.97,-10.76],[-.68,7.33,-10.03],[.24,7.53,-9.31]];
  for(let i=0;i<seq.length-1;i++){
    f.beam(seq[i],seq[i+1],.13-i*.017,'#324743');
    const [x,y,z]=seq[i+1];
    f.add(f.foliage,f.leaf,[x-.22,y+.45,z-.34],[1.06-i*.068,.51-i*.029,.84-i*.035],leaves[(i+1)%6],.32*i,0,0,true);
  }
}

function stoneLip(f:Fabrication,sects:readonly WaterSpan[],y:number) {
  const R=random(6585);
  for(let j=0;j<sects.length;j++){
    const sec=sects[j];
    for(let side of [-1,1]){
      const x=side<0?sec.west:sec.east;
      const n=Math.ceil((sec.z1-sec.z0)/.47);
      for(let i=0;i<n;i++){
        const z=sec.z0+(i+.38+.16*R())/n*(sec.z1-sec.z0),s=.45+.20*R();
        // The stones overlap only a few centimetres onto the water. The shelf
        // itself belongs to the layout and already has a collision footprint.
        f.block([x+side*(.05+R()*.17),y-.02,z],[.33+R()*.19,.145+R()*.06,s],ridge[(j+i)%ridge.length],(R()-.5)*.24);
        f.rock([x+side*.036,y-.122,z+.14],[.18+R()*.14,.065+R()*.059,.17+R()*.088],ridge[(j+i+2)%ridge.length],R()*TAU);
        if(i%2===j%2)lawn(f,[x+side*.20,y+.053,z],.19,14,899+13*j+i*9+side,.91);
        if((j*3+i+side)%19===1)mushrooms(f,[x+side*.29,y+.025,z],3309+j+i*151,false,.63);
        if((j*3+i+side)%8===3)f.add(f.nugget,f.leaf,[x+side*.193,y-.025,z+.12],[.20,.033,.169],moss[(j+i)%moss.length],R()*TAU);
      }
    }
  }
  if(sects.length){
    const start=sects.at(-1)!,front=start.z1;
    for(let i=0;i<21;i++){
      const side=i%4!==1?1:-1,j=Math.floor(i/2),x=(side===1?start.east:start.west)-side*.16*j;
      const z=front-.19-(R()*.48-.07),h=.058+R()*.039;
      f.block([x,y+h*.12,z],[.29+.12*R(),h,.42+.13*R()],ridge[i%ridge.length],(R()-.5)*.35);
      if(i%3===0)lawn(f,[x,y+.069,z],.21,19,917+i,.99);
    }
  }
}

function verticalRuin(f:Fabrication,b:BoxSpec,seed:number) {
  const [x,y,z]=foot(b),[w,h,d]=b.size;
  // Wall-like pilasters: granite courses below and exposed, moss-clad top.
  pillar(f,x,y,z,Math.min(w,d)*.91,h*.98,seed);
  const R=random(seed);
  for(let i=0;i<11;i++){
    const a=R()*TAU,p:P=[x+(w*.36)*Math.cos(a),y+h-.055+R()*.19,z+(d*.35)*Math.sin(a)];
    f.add(f.nugget,f.leaf,p,[.20+.22*R(),.082+.095*R(),.17+.17*R()],moss[i%moss.length],a);
    if(i%4===0)vine(f,[p[0],p[1]-.19,z+.45],.87+R()*1.01,310+i+seed);
  }
}

function rearRuin(f:Fabrication,northCenter:P,a:Atmosphere,obstacles:readonly BoxSpec[]) {
  const [X,Y,Z]=northCenter,R=random(9680);
  // Match new rear courtyard pier collision records; the dry side routes stay at x≈±3.
  const piers=obstacles.filter(o=>o.id.startsWith('extension-rear-pier')||o.id.startsWith('extension-back-pier'));
  for(const [i,pier] of piers.entries()){
    const p=foot(pier),w=pier.size[0],h=pier.size[1],d=pier.size[2];
    f.add(f.box,f.stone,[p[0],p[1]+h*.49,p[2]],[w*.55,h*.98,d*.55],'#454e4b');
    let layer=0;
    for(let n=0;n<6;n++){
      const dy=h/(n<5?6.1:6.0),a=(R()-.5)*.056;
      f.block([p[0]+a,p[1]+layer+dy*.5,p[2]+a],[w*(1.05-R()*.16),dy*.96,d*(.96+R()*.11)],ridge[(i+n+R()*5|0)%ridge.length],(R()-.5)*.11);
      layer+=dy;
    }
    lawn(f,[p[0],p[1]+layer,p[2]],.28,27,683+i,.81);
    if(i===0||i===3)vine(f,[p[0]-.17,p[1]+layer,p[2]+.28],1.14,928+i);
  }
  for(let j=0;j<2;j++){
    const z=Z-1.13-j*1.09, x=X+(j?.61:-.21);

    if(j===0)arch(f,[x,Y+2.2,z],.79,1.04,.36,0,1832,11,false);
    for(let side of [-1,1])for(let k=0;k<5;k++){
      const q=x+side*(1.3+.18*k), y=Y+2.43+j*.18-R()*.22;
      f.block([q,y,z+.06],[.43,.34+.29*R(),.66+.15*R()],cool[(k+j+4)%cool.length],(R()-.5)*.10);
      if(k%2===0)vine(f,[q,y-.11,z+.46],.67+.79*R(),775+k+2*j+side);
    }
  }
  for(let l=0;l<4;l++){
    const x=X+(l-1.5)*.57;
    f.block([x,Y+.176,Z+.10],[.49,.10,.61],ridge[(l+2)%ridge.length],-.023*l);
  }
  f.glowBox([X+.03,Y+1.44,Z-1.58],[.209,2.51,.13],0x36b8c7);
  crystals(f,[X+.08,Y+.28,Z-1.19],9809,1.44,true);
  a.localLight([X+.30,Y+1.90,Z-.67],0x25ced0,23,35,8.41);
}

export function buildPlazaLandscape(f:Fabrication, slabs:readonly WaterSpan[], obstacles:readonly BoxSpec[], atmosphere:Atmosphere,spawn:P,portal:P) {
  const column=obstacles.find(b=>b.id==='hero-pillar-west');
  if(column)wornArrivalColumn(f,column,atmosphere);
  overhang(f,spawn);
  crossingCanopy(f);
  fartherGrove(f);
  stoneLip(f,slabs,0);
  const east=obstacles.filter(b=>b.id.startsWith('hero-ruin-east-'));
  east.forEach((b,i)=>verticalRuin(f,b,249+i));
  if(east.length===2){
    const p=east.map(foot).sort((u,v)=>u[2]-v[2]), a=p[0],b=p[1], R=Math.abs(a[2]-b[2])/2;
    arch(f,[(a[0]+b[0])*.5,a[1]+3.34,(a[2]+b[2])*.5],R,1.83,.64,Math.PI/2,473,13,true,true);
  }
  rearRuin(f,[portal[0]-.14,portal[1],portal[2]-3.2],atmosphere,obstacles);
  const signs=[
    [-5.7,.005,2.90,1.12],[-4.05,.008,5.67,.86],[6.76,.006,.09,.88],
    [3.69,.004,-5.90,.73],[-2.98,.009,-5.99,.91],[6.73,.003,4.49,.68],
  ] as const;
  for(let i=0;i<signs.length;i++){
    const [x,y,z,k]=signs[i];
    perch(f,[x,y,z],k);
    lawn(f,[x-.10,y,z-.14],.30+.11*k,28,318+i,1.03);
    mushrooms(f,[x+k*.43,y+.01,z+.1],454+i,i===4,k*.61);
    if(i===0)atmosphere.localLight([x,y+.88,z],0xffc16e,10.3,15.2,5.4,'lantern');
  }
  // Set an amber scale anchor on the existing east ornament bed. The farther
  // waterside housing stays emissive; its light budget follows the new fixture.
  const arrivalLamp:P=[2.78,.005,7.74];
  perch(f,arrivalLamp,.91);
  atmosphere.localLight([arrivalLamp[0]+.02,arrivalLamp[1]+.63,arrivalLamp[2]+.15],0xffc16e,8.0,13.7,5.1,'lantern');
  // Water-worn fragments: keep the free corridor towards the western steps
  // clear, with only shallow relief near the edge of the approach.
  const R=random(40031);
  for(let side of [-1,1])for(let i=0;i<15;i++){
    const x=side*(.80+R()*2.72),z=6.87+R()*1.91;
    if(Math.abs(x)<1.46&&z>7.34)continue;
    const w=.25+R()*.77;
    f.block([x,.008,z],[w,.087+R()*.049,.19+R()*.31],ridge[i%ridge.length],(R()-.5)*.46);
    if(i%3===1)lawn(f,[x+.075,.043,z-.084],.14+R()*.12,13,494+i+side,.73);
  }
  for(const [i,[x,y,z]] of [[-4.0,.09,8.3],[-2.91,.025,8.6],[-3.84,.028,7.62],[3.14,.023,8.26],[3.67,.00,7.61],[-2.21,.007,9.02],[2.14,.007,8.92]].entries()){
    lawn(f,[x,y,z],.53,60,717+i*4,1.4);
    if(i%2===0)boulders(f,[x,y-.09,z],.44,134+i);
    mushrooms(f,[x+.19,y,z-.30],851+i,false,.79+(i%3)*.17);
  }
}


/** Walkable extensions supply their own surface. Detail only along the edge. */
export function buildExpandedTerraces(f:Fabrication,walkables:readonly BoxSpec[]) {
  const terraces=walkables.filter(b=>b.id.startsWith('extension-'));
  for(const [i,b] of terraces.entries()) {
    const R=random(1567+i*319),[x,y,z]=b.center,[w,h,d]=b.size,top=y+h/2,north=b.id.startsWith('extension-north');
    // Side caps don't obstruct the new routes; y offsets are smaller than a low step.
    const rows=Math.ceil((north?w:d)/.71);
    for(let j=0;j<rows;j++){
      const u=(j+.45)/rows,l=.38+R()*.35;
      let px=north?x-w*.50+u*w:x+w*.50-.27,pz=north?z-d*.5+.24:z-d*.50+u*d;
      if(north&&b.id!=='extension-north-terrace'){
        // Only leave broken remnants at the corners above the next step.
        if(u>.17&&u<.82)continue;
      }
      const h=.06+R()*.12;
      f.block([px,top+.013-h*.16,pz],[north?l:.42,h,north?.43:l],ridge[(i+j)%ridge.length],(R()-.5)*.32);
      if(j%2===0)lawn(f,[px-(north?0:.12),top+.04,pz+(north?.14:0)],.22+R()*.15,22,683+i*23+j,1.1);
      if(j%7===1)mushrooms(f,[px-.21,top+.03,pz+.12],2831+i*25+j,false,.60+.23*R());
    }
  }
}
