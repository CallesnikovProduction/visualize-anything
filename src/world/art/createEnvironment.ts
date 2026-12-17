import * as T from 'three';
import type {AtmosphereMode,Environment,LandmarkSpec,WorldLayout} from '../../core/contracts';
import {DemoCity} from '../../visualization/city/demoCity';
import {Fabrication,cool,moss,random,TAU,disposeGraph} from './fabrication';
import type {P} from './fabrication';
import {arch,pillar,glyph,perch,floor,cityPlinth,lantern} from './masonry';
import {colossalOak,boulders,crystals,distantForest,mushrooms,lawn,skyIsland,vine} from './nature';
import {Atmosphere,highClouds} from './atmosphere';
import {Waterworks,LilyBeds,shallowGlints} from './water';
import {plazaSections,sanctuaryFrame,sanctuaryToWorld} from '../layout';
import {buildExpandedTerraces,buildPlazaLandscape} from './plazaScape';
import {buildContactOcclusion} from './contactShadows';
import {buildCinematicRuin} from './cinematicRuin';
import {buildExtensionUndercut,eastCliffAt} from './islandUndercut';

function banner(f:Fabrication,p:P,shade:number,flip=false){
  const [x,y,z]=p;
  // The split-ended cloth has an actual folded section and bevelled bar.
  const g=new T.BufferGeometry(),v:number[]=[],idx:number[]=[];
  const count=12;
  for(let i=0;i<=count;i++){
    let u=i/count-.5, a=Math.cos(u*26)*.047;
    v.push(x+u*.66,y,z+a,x+u*.66,y-1.79+Math.abs(u)*.38,z+a+.043);
    if(i>0){const k=i*2;idx.push(k-2,k-1,k,k,k-1,k+1)}
  }
  g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setIndex(idx);g.computeVertexNormals();
  const cloth=new T.Mesh(g,new T.MeshStandardMaterial({color:shade,roughness:.9,side:T.DoubleSide}));f.root.add(cloth);
  f.beam([x-.45,y+.038,z],[x+.45,y+.038,z],.023,0x9a6d40,f.metal);
  const zz=z+(flip?-.073:.119);
  for(let side of [-1,1]){
    f.beam([x+.302*side,y-.04,zz],[x+.302*side,y-1.63,zz+.028],.011,0xca9c70,f.leaf,f.twig,false);
    f.beam([x+.25*side,y-1.57,zz],[x,y-1.76,zz+.018],.009,0xb99f5d,f.leaf,f.twig,false);
  }
  glyph(f,[x,y-.77,zz+.022],0,0xaa9782);
}

function arcMarker(parent:T.Group,p:P, color:number,r:number) {
  const g=new T.Group();g.position.set(...p);g.name='Arcane sigil';
  const mat=new T.LineBasicMaterial({color,transparent:true,opacity:.91,depthWrite:false,blending:T.AdditiveBlending});
  for(let j=0;j<3;j++){
    const pts:T.Vector3[]=[],n=j===0?4:64;
    for(let i=0;i<n;i++){
      const a=i*TAU/n, k=r*(j===0?.43:j===1?.72:1);
      pts.push(new T.Vector3(Math.cos(a)*k,Math.sin(a)*k,0));
    }
    const line=new T.LineLoop(new T.BufferGeometry().setFromPoints(pts),mat);
    if(j===2)line.rotation.y=.21;
    g.add(line);
  }
  const prism=new T.Mesh(new T.OctahedronGeometry(r*.33),new T.MeshBasicMaterial({color,transparent:true,opacity:.51,blending:T.AdditiveBlending,depthWrite:false}));
  g.add(prism);parent.add(g);return g;
}

function arcaneRay(f:Fabrication,p:P, tint:number,h:number,width:number,phase:number,rotate=0){
  const mat=new T.ShaderMaterial({
    uniforms:{color:{value:new T.Color(tint)},phase:{value:phase}},
    vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 v;uniform vec3 color;uniform float phase;'+
      'void main(){float x=abs(v.x-.5)*2.;float fall=pow(1.-x,2.5);float streak=.44+.56*abs(sin(v.x*53.+phase));'+
      'float y=smoothstep(0.,.21,v.y)*(1.-smoothstep(.54,1.,v.y));gl_FragColor=vec4(color,.31*fall*y*streak);}',
    side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  });
  const n=new T.Mesh(new T.PlaneGeometry(width,h),mat);
  n.position.set(...p);n.rotation.y=rotate;n.name='Arcane light column';n.renderOrder=3;f.root.add(n);
}

function frame(f:Fabrication,o:LandmarkSpec) {
  const [x,y,z]=o.position,h=2.52;
  for(let side of [-1,1]){
    pillar(f,x+side*2.6,y,z,.82,h,400+side,0);
    f.block([x+side*2.66,y+.19,z+.05],[.86,.37,.83],'#a09881');
  }
  arch(f,[x,y+h,z],2.6,2.18,.67,0,196);
  for(let j=0;j<8;j++){
    const a=.28+2.57*j/8,xx=x+2.69*Math.cos(a), yy=y+h+2.45*Math.sin(a);
    boulders(f,[xx,yy+.014,z],.115,346+j);
    if(j%2===0)vine(f,[xx,yy-.32,z+.38],.55+j*.085,353+j);
  }
  for(let j=0;j<4;j++)arcaneRay(f,[x+(j-1.5)*.28,y+1.58,z-.14-j*.18],0x3eebe5,3.55,.7,j*.70,j*.58);
  // Over-light only the central arc, with a real deeper secondary frame.
  arch(f,[x,y+h+.16,z-.51],2.25,1.89,.21,0,197,15,false);
  for(let q of [-1,1]){crystals(f,[x+q*2.18,y+.065,z+.49],421+q,.48,true);mushrooms(f,[x+q*2.39,y+.035,z+.71],174+q,false,1.11)}
  return arcMarker(f.root,[x,y+h+1.26,z-.044],0x57f1ed,.57);
}

function templeLocal([x,y,z]:P):P {
  return [sanctuaryFrame.offsetZ-z,y,x-sanctuaryFrame.offsetX];
}
function makeSanctuary(f:Fabrication,layout:WorldLayout,atm:Atmosphere) {
  for(const p of layout.obstacles.filter(o=>o.id.startsWith('aisle-column-'))){
    const [x,_y,z]=templeLocal(p.center);
    pillar(f,x,.48,z,1.06,3.72,499+Math.floor(x*3+z*5));
  }
  for(const [i,z] of [-10.25,-14,-17.75,-20.5].entries()){
    arch(f,[0,4.28,z],6,2.28,.83,0,401+i,19,true,i===3);
    const R=random((-z*100)|0);
    for(let i=0;i<12;i++){
      const a=R()*Math.PI,x=6.19*Math.cos(a),y=4.12+2.71*Math.sin(a);
      if(i<6&&z!==-20.5)lawn(f,[x,y+.09,z],.34,17,343+i,1.16);
      if(i%3===0)vine(f,[x,y-.25,z+.57],.66+.82*R(),344+i);
    }
  }
  for(let side of [-1,1]){
    for(let [j,z] of [-12.125,-15.875,-19.125].entries()){
      arch(f,[6*side,4.28,z],j===2?1.375:1.875,1.18,.69,Math.PI/2,552+j+side,11,false,side===1&&j===1);
      if(j!==1){
        const x=6.85*side;
        for(let k=0;k<4;k++) {
          f.block([x,.48+k*.31,z],[.67,.35,2.17-(k*.44)],cool[(j+k+5)%cool.length],0,.026*side);
          if(k%2===1)lawn(f,[x,.66+k*.30,z],.22,12,555+j+k);
        }
      }
    }
    banner(f,[side*4.43,4.21,-19.62],0x513671);
    banner(f,[side*5.73,4.7,-10.16],0x41355f);
    perch(f,[side*3.65,.48,-10.76],.99);
    atm.localLight(sanctuaryToWorld([side*3.65,1.41,-10.71]),0xffb74d,8.6,13.9,5.0);
    crystals(f,[side*3.44,.48,-17.48],681+side,.73);
    mushrooms(f,[side*3.3,.48,-13.33],777+side,true,1.45);
    for(let j=0;j<4;j++)lawn(f,[side*(5.60+j*.41),.48,-12.83-j*1.83],.48,37,712+j+side*35,1.11);
  }
  // Rear masonry fragments frame the shrine; voids to either side still expose
  // floating islands. These sit behind the surveyed playable edge z = −21.5.
  for(let side of [-1,1]){
    const R=random(758+side);
    for(let row=0;row<9;row++){
      for(let col=0;col<4;col++){
        if(row>4+col&&R()<.67)continue;
        const wallX=(1.35+(col+.5)*.79+.12*(row%2))*side, y=.47+.49*row;
        f.block([wallX,y,-21.92-.24*R()],[.78,.48,.56+.19*R()],cool[R()*cool.length|0],(R()-.5)*.077,((R()-.5)*.038));
      }
    }
    for(let lvl=0;lvl<5;lvl++){
      let x=side*(5.27-.295*lvl),y=4.81+.274*lvl,w=.58;
      for(let i=0;i<13;i++){
        if((lvl+i*4)%11===2||i===10&&side<0)continue;
        f.block([x,y,-10.2-.76*i],[w,.38,.724],cool[(lvl+i+6)%cool.length],0,-side*.34);
      }
    }
    for(let j=0;j<5;j++)vine(f,[side*(1.7+.39*j),3.98+.185*(j%3),-21.50],.67+(j%3)*.49,918+j+side);
  }
  arch(f,[0,2.53,-21.89],1.55,2.06,.67,0,928,11,true);
  arcaneRay(f,[0,2.14,-21.18],0xba67ff,3.7,2.4,.72);
  const shrine=layout.landmarks.find(o=>o.kind==='shrine');
  if(shrine){
    const [x,y,z]=templeLocal(shrine.position);
    for(let i=0;i<4;i++)f.block([x,y+.11+i*.22,z],[1.26-.17*i,.22,.88-.10*i],cool[i+2]);
    crystals(f,[x,y+.89,z],380,1.25);
    atm.localLight(sanctuaryToWorld([x,y+2.04,z+.34]),0xba6cff,12.8,19.5,6.3);
    for(let s of [-1,1]){lantern(f,[x+s*2.15,y+.032,z+.55],.89);lawn(f,[x+s*1.73,y,z],.38,43,719+s)}
  }
  shallowGlints(f,[0,.48,-13.8],859);
  const table=layout.landmarks.find(o=>o.kind==='city-table');
  if(!table)return;
  const [x,y,z]=templeLocal(table.position);
  cityPlinth(f,[x,y-(table.size?.[1]??1.06),z]);
  atm.localLight(sanctuaryToWorld([x,y+.21,z+.18]),0xb584ff,6.9,13.1,6.7);
  return new DemoCity(f.root,[x,y,z]);
}

function ruinBank(f:Fabrication,s:number) {
  for(let i=0;i<6;i++){
    const z=5.2-i*1.89, x=s*(s===-1?8.83:8.3);
    const h=.34+(i%3)*.12;
    const R=random(708+i+s);
    f.block([x,h*.48,z],[.73,h,1.95],cool[(i+3)%cool.length],(i%2?1:-1)*.037);
    f.block([x-.086*s,h+.018,z+.23],[.55,.11,.94],cool[i]);
    lawn(f,[x,h+.067,z],.46,31,840+i+s,1.16);
    if(i===3||i===0)boulders(f,[x-s*.27,-.03,z+.20],.46,712+i+s);
    if(i===1||i===4)perch(f,[x,h+.06,z+.33],.81);
    mushrooms(f,[x-s*.31,h+.086,z+.39],748+11*i+s,false,.86+R()*.48);
  }
  for(let i=0;i<3;i++){
    const x=8.46*s,z=8.75-i*.97;
    boulders(f,[x,.05,z],.43,171+i+s);
    lawn(f,[x-.2*s,.07,z],.46,40,100+i+s);
  }
}

class ArcaneEnvironment implements Environment {
  private readonly root = new T.Group();
  private readonly art = new Fabrication(this.root);
  private readonly atmosphere:Atmosphere;
  private readonly northRuin:ReturnType<typeof buildCinematicRuin>;
  private readonly water:Waterworks;
  private readonly city?:DemoCity;
  private readonly lily?:LilyBeds;
  private readonly wisps:T.Group[]=[];
  private readonly vines:T.Group[]=[];
  private disposed=false;
  constructor(private readonly scene:T.Scene, layout:WorldLayout) {
    this.root.name='Arcane islands / three-dimensional environment';
    this.scene.add(this.root);
    const f=this.art;
    this.atmosphere=new Atmosphere(scene,this.root);
    this.water=new Waterworks(this.root);
    for(const [i,box] of layout.walkables.entries()){
      if(box.size[0]<.055||box.size[2]<.055||['pool-shelf-west','pool-shelf-east'].includes(box.id))continue;
      floor(f,box,710+i*9);
    }
    // Sculptural bases come from the same floor extents as physical movement.
    buildExtensionUndercut(this.root,layout.walkables);
    buildExpandedTerraces(f,layout.walkables);
    // Nonwalkable lower rock faces continue all the way to the drop.
    skyIsland(f,[-.3,-.31,2.8],9.75,7.1,10.35,835);
    skyIsland(f,sanctuaryToWorld([0,-.30,-14.5]),7.12,5.74,7.16,366);
    const joinRng=random(9448);
    for(let i=0;i<15;i++){
      // Nonwalkable cladding stays below the approaches defined by the layout.
      const p=sanctuaryToWorld([(i-7)*.59,-.84-joinRng()*.47,-8.26+(joinRng()-.5)*.23]);
      f.rock(p,[.93+joinRng()*.29,.49+joinRng()*.21,.38+joinRng()*.24],
        ['#465758','#4a5a59','#56655e','#586560'][i%4],(.41+joinRng())*TAU);
    }
    skyIsland(f,[0,-.32,-7.74],4.68,3.53,2.92,1137);
    let portal:P=[0,0,-6.68];
    for(const o of layout.landmarks){
      if(o.kind==='tree')colossalOak(f,o.position);
      if(o.kind==='portal'){portal=o.position;this.wisps.push(frame(f,o));}
    }
    this.northRuin=buildCinematicRuin(f,portal);
    this.atmosphere.localLight([portal[0],portal[1]+2.57,portal[2]+.67],0x39e3df,16,32.0,10.2);
    const pool=layout.landmarks.find(o=>o.kind==='water');
    if(pool){
      const [w,_y,d]=pool.size??[10,.15,13];
      this.water.pond(pool.position,w,d,plazaSections,layout.walkables);
      this.lily=new LilyBeds(this.root,pool.position,w,d,plazaSections);
    }
    buildPlazaLandscape(f,plazaSections,layout.obstacles,this.atmosphere,layout.spawn.position,portal);
    for(const b of layout.obstacles.filter(o=>o.id.startsWith('arrival-pillar-'))){
      const [x,y,z]=b.center, [w,h]=b.size;
      pillar(f,x,y-h*.5,z,w*.94,h,880+(x<0?-1:1));
    }
    ruinBank(f,1);
    const sanctuary=new T.Group();
    sanctuary.name='AI City Sanctuary / West Wing';
    sanctuary.position.set(sanctuaryFrame.offsetX,0,sanctuaryFrame.offsetZ);sanctuary.rotation.y=sanctuaryFrame.yaw;
    this.root.add(sanctuary);
    const temple=new Fabrication(sanctuary);
    this.city=makeSanctuary(temple,layout,this.atmosphere);
    temple.flush();
    for(let s of [-1,1])for(let j=0;j<3;j++){
      const wrap=new T.Group();
      wrap.position.set(s*6.25,5.18+j*.18,-10.25-j*2.85);
      const count=4+j;
      for(let k=0;k<count;k++)vine(temple,[(k-count*.5)*.17,0,j*.02],.77+(k%3)*.33,173+k+4*j+s);
      temple.flush(wrap);sanctuary.add(wrap);this.vines.push(wrap);
    }
    for(let k=0;k<6;k++){
      const landmarks:P[]=[[18.35,11.9,-31.1],[-22,9.2,-45],[32,15.8,-52],[-32,1.6,-18],[29,4.6,2],[20,-2.87,-13]];
      const p=landmarks[k];
      skyIsland(f,p,k===0?6.64:5.25+(k%3)*.67,k===0?7.38:6.1+(k%4)*1.21,k===0?4.72:4.1,382+k);
      distantForest(f,p,10+(k%4),183+k);
      this.water.fall([p[0]+(k%2?.69:-1.76),p[1]+.10,p[2]+(k===0?3.78:3.11)],.69+(k%3)*.41,k===0?13.1:8.8, .06,.93);
      if(k===0||k===2){
        this.water.fall([p[0]+1.52,p[1]+.09,p[2]+(k===0?3.93:3.44)],.42,k===0?10.6:7.5,.11,.81);
        pillar(f,p[0]-1.1,p[1],p[2]+.31,.48,1.79,445+k);
        pillar(f,p[0]+1.1,p[1],p[2]+.31,.48,1.79,449+k);
        arch(f,[p[0],p[1]+1.8,p[2]+.32],1.10,.83,.39,0,418+k,8,false,true);
      }
    }
    for(const p of [[-13,-7.6,1],[15,-9.45,-5],[6,-10.70,18],[-20,-9,-37],[19,-6.4,-37]] as P[])highClouds(f,p,200+Math.floor(p[0]));
    for(let s of [-1,1]){
      this.water.fall([s===-1?-9.22:eastCliffAt(layout.walkables,-1.5)-.055,-.05,-1.5],.84,9.18,s*Math.PI/2,1.08);
      this.water.fall([s===-1?-9.20:eastCliffAt(layout.walkables,-4.63)-.055,-.06,-4.63],.63,9.7,s*Math.PI/2,.85);
    }
    f.flush();
    const heroLamp = layout.obstacles.find(b => b.id === 'hero-pillar-west');
    buildContactOcclusion(this.root, layout, [
      ...(heroLamp ? [{ position:[heroLamp.center[0]+.78,0,heroLamp.center[2]-.06] as P, radius:[.49,.49] as const, strength:.40 }] : []),
      {position:[-5.7,0,2.9],radius:[.40,.39],strength:.32},
      {position:[6.76,0,.09],radius:[.32,.31],strength:.31},
    ]);
    this.update(0,0);
  }
  update(dt:number,time:number) {
    if(this.disposed)return;
    this.atmosphere.update(dt,time);
    const v=this.atmosphere.value;
    this.northRuin.update(v,time);this.water.update(time,v);this.lily?.update(time);this.city?.update(time,v);
    for(const [i,b] of this.vines.entries()){
      b.rotation.z=.035*Math.sin(.48*time+.38*i);
      b.rotation.x=.021*Math.sin(.70*time+.473*i);
    }
    for(const [i,n] of this.wisps.entries()){
      n.rotation.z=time*.117+i*.17;
      n.position.y=3.78+.065*Math.sin(time*.6+i);n.children[3].rotation.y=time*.48;
    }
  }
  setAtmosphere(mode:AtmosphereMode){this.atmosphere.setMode(mode)}
  dispose(){
    if(this.disposed)return;
    this.disposed=true;
    this.atmosphere.dispose();this.water.dispose();disposeGraph(this.root);this.root.removeFromParent();
  }
}
export function createEnvironment(scene:T.Scene,layout:WorldLayout):Environment {
  return new ArcaneEnvironment(scene,layout);
}

