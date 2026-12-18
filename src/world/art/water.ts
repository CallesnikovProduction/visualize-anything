import type {P} from './fabrication';
import type {BoxSpec} from '../../core/contracts';
import {DAY_SUN_RAY} from './atmosphere';
import {basinOptics,waveField,WATER_VERTEX,WATER_FRAGMENT} from './waterSurface';
import type {WaterSpan} from './waterSurface';
export type {WaterSpan} from './waterSurface';
import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {random,TAU} from './fabrication';
import {layeredFog} from './depthHaze.ts';
import type {Fabrication} from './fabrication';

function reflectSurface(anchor:P,width:number,depth:number,sections?:readonly WaterSpan[]) {
  if(!sections?.length)return new T.PlaneGeometry(width,depth);
  const [X,,Z]=anchor, v:number[]=[], u:number[]=[], idx:number[]=[];
  const low=sections[0].z0, high=sections.at(-1)!.z1;
  for(const row of sections){
    const n=v.length/3, a=(row.z0-low)/(high-low), b=(row.z1-low)/(high-low);
    v.push(row.west-X,Z-row.z0,0,row.east-X,Z-row.z0,0,row.west-X,Z-row.z1,0,row.east-X,Z-row.z1,0);
    u.push(0,a,1,a,0,b,1,b);idx.push(n,n+2,n+1,n+1,n+2,n+3);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('uv',new T.Float32BufferAttribute(u,2));
  g.setIndex(idx);g.computeVertexNormals();
  return g;
}

const waterShader={
  name:'World-space depth and Fresnel for the basin',
  uniforms:{
    color:{value:new T.Color(0x116664)},
    tDiffuse:{value:null},textureMatrix:{value:null},
    waves:{value:null},basin:{value:null},basinBounds:{value:null},
    sunDirection:{value:new T.Vector3(...DAY_SUN_RAY)},
    clock:{value:0},twilight:{value:0},
  },
  vertexShader:WATER_VERTEX, fragmentShader:WATER_FRAGMENT,
};

const fallsVertex=String.raw`
varying vec2 v;
varying float fallElevation;
#include <fog_pars_vertex>
void main(){
  v=uv;vec4 mvPosition=modelViewMatrix*vec4(position,1.);
  fallElevation=(modelMatrix*vec4(position,1.)).y;
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`;
const fallsFragment=String.raw`
uniform float clock; uniform float twilight; uniform float gain; varying vec2 v; varying float fallElevation;
#include <fog_pars_fragment>
float rand2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
  float run=floor(v.x*24.);
  float channel=rand2(vec2(run,1.3));
  float speed=13.+channel*8.;
  float stream=floor(v.y*76.+clock*speed);
  float breaks=rand2(vec2(run,floor(stream/9.)));
  float streak=pow(max(0.,sin(run*1.83+stream*.102+channel*6.1)),5.);
  float lip=smoothstep(.025,.22,v.x)*smoothstep(.021,.20,1.-v.x);
  float spray=mix(.12,1.,smoothstep(.04,.30,v.y));
  float core=smoothstep(.28,.67,channel)*(.68+.32*breaks);
  vec3 pigment=mix(vec3(.045,.36,.58),vec3(.68,.97,1.23),.56*core+.39*streak);
  float coverage=lip*spray*(.34+.51*core+.12*streak)*min(1.,gain);
  gl_FragColor=vec4(pigment*(.94+.06*twilight)*gain,coverage);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  ${layeredFog('fallElevation')}
}`;

export class Waterworks {
  private pool?:Reflector;
  private clock=0;
  private last=-1;
  private lastCamera=new T.Vector3(Infinity,0,0);
  private lastVantage=new T.Quaternion();
  private lastTwilight=-1;
  private assets:T.Texture[]=[];
  private falls:T.ShaderMaterial[]=[];
  constructor(readonly group:T.Group) {}
  pond(p:P,width:number,depth:number,sections?:readonly WaterSpan[],floor:readonly BoxSpec[]=[]){
    const mesh=new Reflector(reflectSurface(p,width,depth,sections),{
      textureWidth:512,textureHeight:384,clipBias:.003,shader:waterShader
    });
    const optical=basinOptics(p,width,depth,sections??[],floor), wave=waveField(), material=mesh.material as T.ShaderMaterial;
    material.transparent=true;
    material.depthWrite=false;
    material.uniforms.basin.value=optical.map;
    material.uniforms.basinBounds.value=optical.bounds;
    material.uniforms.waves.value=wave;
    this.assets.push(wave,optical.map);
    mesh.rotation.x=-Math.PI/2;mesh.position.set(...p);mesh.name='Living Water / single planar reflection';
    mesh.renderOrder=2;
    const draw=mesh.onBeforeRender.bind(mesh);
    mesh.onBeforeRender=(r,s,c,g,m,group)=>{
      const tw=material.uniforms.twilight.value;
      const jump=this.lastCamera.distanceToSquared(c.position)>1.44 ||
        this.lastVantage.angleTo(c.quaternion)>.24 || Math.abs(tw-this.lastTwilight)>.25;
      if(!jump && this.clock-this.last<.085)return;
      this.last=this.clock;this.lastCamera.copy(c.position);this.lastVantage.copy(c.quaternion);this.lastTwilight=tw;
      draw(r,s,c,g,m,group);
    };
    this.pool=mesh;this.group.add(mesh);
  }
  fall(p:P,width:number,height:number,yaw=0,power=1){
    const mat=new T.ShaderMaterial({vertexShader:fallsVertex,fragmentShader:fallsFragment,
      transparent:true,depthWrite:false,side:T.DoubleSide,fog:true,
      uniforms:T.UniformsUtils.merge([T.UniformsLib.fog,{clock:{value:0},twilight:{value:0},gain:{value:power}}])});
    this.falls.push(mat);
    const m=new T.Mesh(new T.PlaneGeometry(width,height),mat);
    m.position.set(p[0],p[1]-height*.5,p[2]);m.rotation.y=yaw;m.name='Waterfall';this.group.add(m);
  }
  update(time:number,twilight:number,sunRay?:T.Vector3){
    this.clock=time;
    const m=this.pool?.material as T.ShaderMaterial;
    if(m){
      m.uniforms.clock.value=time;m.uniforms.twilight.value=twilight;
      if(sunRay)m.uniforms.sunDirection.value.copy(sunRay);
    }
    for(const k of this.falls){k.uniforms.clock.value=time;k.uniforms.twilight.value=twilight}
  }
  dispose(){this.pool?.getRenderTarget().dispose();this.assets.forEach(t=>t.dispose())}
}

export class LilyBeds {
  private readonly blades:T.InstancedMesh;
  private readonly blossoms:T.InstancedMesh;
  private readonly positions:Array<{x:number,y:number,z:number,a:number,s:number,phase:number}>=[];
  private readonly t=new T.Object3D();
  constructor(group:T.Group,p:P,w:number,d:number,sections?:readonly WaterSpan[]) {
    const shape=new T.Shape();shape.moveTo(0,0);
    for(let i=0;i<=11;i++){
      const a=.33+(TAU-.66)*i/11;shape.lineTo(Math.cos(a),Math.sin(a));
    }
    shape.closePath();
    const g=new T.ShapeGeometry(shape,10);g.rotateX(-Math.PI/2);
    const R=random(8339),N=66;
    const lg=new T.MeshStandardMaterial({roughness:.55,side:T.DoubleSide});
    this.blades=new T.InstancedMesh(g,lg,N);
    const fl=new T.CylinderGeometry(.60,1,1,6);this.blossoms=new T.InstancedMesh(fl,lg,N);this.blossoms.count=9;
    for(let i=0;i<N;i++){
      const side=(i%6>1&&i%6!==5)?-1:1;
      const patch=[.43,-.07,-.29,.21,-.17,.08][Math.floor(i/11)%6];
      const z=p[2]+d*T.MathUtils.clamp(patch+(R()-.5)*.183,-.467,.488), span=sections?.find(row=>z>=row.z0&&z<=row.z1);
      const x=span?(side===1?span.east:span.west)-side*(.13+R()**2*1.31):p[0]+side*(w*.46-(R()**2)*1.56);
      this.positions.push({x,y:p[1]+.014,z,a:R()*TAU,s:.064+R()*.172,phase:R()*TAU});
      this.blades.setColorAt(i,new T.Color(['#829747','#a1a444','#50804c','#526735'][i%4]));
      if(i<9)this.blossoms.setColorAt(i,new T.Color(i%2?'#fcd48a':'#edd4e7'));
    }
    this.blades.name='Lily leaves';this.blossoms.name='Lily blooms';group.add(this.blades,this.blossoms);
    this.blades.frustumCulled=false;this.blossoms.frustumCulled=false;
    this.update(0);
  }
  update(time:number){
    this.positions.forEach(({x,y,z,a,s,phase},i)=>{
      const h=.007*Math.sin(time*.95+phase),o=this.t;
      o.position.set(x,y+h,z);o.rotation.set(.038*Math.sin(time*.7+phase),a,.021*Math.cos(time+phase));o.scale.set(s,1,s*.85);o.updateMatrix();
      this.blades.setMatrixAt(i,o.matrix);
      if(i<9){o.position.y+=.038;o.scale.set(s*.41,.036,s*.41);o.updateMatrix();this.blossoms.setMatrixAt(i,o.matrix)}
    });
    this.blades.instanceMatrix.needsUpdate=this.blossoms.instanceMatrix.needsUpdate=true;
  }
}

export function shallowGlints(f:Fabrication,p:P,seed:number){
  const R=random(seed),[x,y,z]=p;
  const finishes=[0x293957,0x201735].map(emissive=>new T.MeshStandardMaterial({
    color:0xffffff,roughness:.22,metalness:.17,emissive,emissiveIntensity:.41
  }));
  for(let i=0;i<51;i++){
    const a=(R()-.5)*4.1,b=(R()-.54)*4.6, s=.08+R()*.42;
    f.add(f.nugget,finishes[i%4===0?0:1],
      [x+a,y+.009+R()*.003,z+b],[s,.003,s*(.2+R()*.4)],i%5===0?0x68477d:0x494d68,R()*TAU,0,0,false);
  }
}

