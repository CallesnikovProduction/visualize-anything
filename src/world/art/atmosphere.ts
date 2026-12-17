import * as T from 'three';
import type {AtmosphereMode} from '../../core/contracts';
import {Fabrication,random,TAU} from './fabrication';
import type {P} from './fabrication';
import {livingLight} from './livingLight';
import {CINEMATIC_NIGHT,createCloudField} from './cinematicSky';

/** Direction to the light, shared by the directional light, sky disk and water. */
export const DAY_SUN_RAY = [.734,.495,-.464] as const;
const skyFrag = String.raw`
varying vec3 direction;
uniform float dusk;
uniform vec3 sunDirection;
${CINEMATIC_NIGHT}
float grain(vec2 p){return fract(cos(dot(p,vec2(19.3,87.3)))*18852.87);}
float form(vec2 p){
  vec2 a=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(grain(a),grain(a+vec2(1.,0.)),f.x),mix(grain(a+vec2(0.,1.)),grain(a+1.),f.x),f.y);
}
vec3 daylightSky(vec3 ray) {
  float horizon=smoothstep(-.21,.74,ray.y);
  float bottom=smoothstep(-.62,.04,ray.y);
  vec3 D=mix(vec3(.249,.489,.603),vec3(.065,.236,.409),horizon);
  float side=smoothstep(-.25,.80,ray.x);
  D=mix(D*.73,D*1.12,side);
  D=mix(vec3(.28,.50,.60),D,bottom);
  vec2 uv=floor(ray.xz*210.)/210.;
  vec2 face=uv*(4.8/(.36+max(-.12,ray.y)));
  float q=form(face*1.43)+form(face*3.2)*.39+form(face*8.91)*.188;
  float rim=smoothstep(.45,.6,q)-smoothstep(.68,.79,q);
  float alpha=smoothstep(.62,.95,q)*smoothstep(-.19,.02,ray.y);
  vec3 cloud=mix(vec3(.302,.482,.587),vec3(.92,.758,.582),side*(.30+.60*smoothstep(.03,.39,ray.y)));
  D=mix(D,cloud,alpha*(.76+.23*rim));
  vec3 beam=normalize(sunDirection);
  float halo=pow(max(0.,dot(beam,ray)),17.)*.55;
  float sun=smoothstep(.9986,.99956,dot(beam,ray));
  D+=vec3(.78,.41,.141)*(halo+1.23*sun);
  return D;
}
void main() {
  vec3 ray=normalize(direction), radiance;
  if(dusk>=.998)radiance=twilightSky(ray);
  else {
    radiance=daylightSky(ray);
    if(dusk>.002)radiance=mix(radiance,twilightSky(ray),dusk);
  }
  gl_FragColor=vec4(radiance,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Atmosphere {
  private readonly starMat=new T.PointsMaterial({color:0xcceffa,size:.043,transparent:true,opacity:.3,depthWrite:false,blending:T.AdditiveBlending});
  private readonly cloudField=createCloudField();
  private readonly skyMat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:true,
    uniforms:{dusk:{value:0},cloudField:{value:this.cloudField},skyTime:{value:0},sunDirection:{value:new T.Vector3(...DAY_SUN_RAY)}},
    vertexShader:'varying vec3 direction; void main(){direction=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position.z=gl_Position.w;}',fragmentShader:skyFrag});
  private readonly sky = new T.Mesh(new T.SphereGeometry(200,36,18),this.skyMat);
  private readonly layers:T.Points;
  private readonly particles:Array<{x:number,y:number,z:number,p:number}>=[];
  private readonly hemi=new T.HemisphereLight(0xaedfff,0x536b68,1.25);
  private readonly sun=new T.DirectionalLight(0xffedcb,2.6);
  private readonly fog=new T.FogExp2(0xa1d7df,.0265);
  private readonly lamps:Array<{light:T.PointLight,day:number,twilight:number,phase:number,warmth:number}>=[];
  private target=0;
  value=0;
  constructor(private readonly scene:T.Scene, private readonly group:T.Group) {
    const R=random(73441);
    this.sky.frustumCulled=false;this.sky.renderOrder=100;this.sky.name='Distant Sky / cloud field';
    this.sun.target.position.set(-5.7,0,-2.35);
    this.sun.position.copy(this.sun.target.position).addScaledVector(new T.Vector3(...DAY_SUN_RAY),33);
    this.sun.castShadow=true;
    this.sun.shadow.mapSize.set(1536,1536);
    Object.assign(this.sun.shadow.camera,{left:-21,right:21,top:23,bottom:-22,near:.1,far:69});
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.normalBias=.029;this.sun.shadow.bias=-.00012;this.sun.shadow.radius=1.7;
    // Architecture and main terrain are static. Vines and motes are non-casters,
    // so there is no reason to repaint the same orthographic map every frame.
    this.sun.shadow.autoUpdate=false;this.sun.shadow.needsUpdate=true;
    this.group.add(this.sky,this.sun,this.sun.target,this.hemi);
    this.scene.fog=this.fog;
    const g=new T.BufferGeometry(),n=130;
    for(let i=0;i<n;i++)this.particles.push({x:(R()-.5)*17.4,y:.22+R()**2*5.8,z:13-R()*34.8,p:R()*TAU});
    g.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(n*3),3));
    this.layers=new T.Points(g,this.starMat);
    this.layers.name='Drifting air motes';this.layers.frustumCulled=false;
    this.group.add(this.layers);
  }
  localLight(p:P,color:number,day:number,evening:number,range:number) {
    const light=new T.PointLight(color,day,range,2);light.position.set(...p);
    const c=light.color, warmth = T.MathUtils.smoothstep(c.r-c.b,.12,.56);
    const phase= p[0]*.613+p[2]*.391;
    this.lamps.push({light,day,twilight:evening,phase,warmth});this.group.add(light);
  }
  setMode(mode:AtmosphereMode){this.target=mode==='daylight'?0:1}
  update(dt:number,elapsed:number){
    this.value+=(this.target-this.value)*(1-Math.exp(-dt*2.42));
    const t=this.value, sunColor=new T.Color(0xffe1a6).lerp(new T.Color(0x90afe6),t);
    this.skyMat.uniforms.dusk.value=t;this.skyMat.uniforms.skyTime.value=elapsed;
    this.sun.color.copy(sunColor);this.sun.intensity=2.89-2.16*t;
    this.hemi.color.setHex(0x8ecbdd).lerp(new T.Color(0x657cb0),t);
    this.hemi.groundColor.setHex(0x45746c).lerp(new T.Color(0x3a4a74),t);
    this.hemi.intensity=.965-.155*t;
    this.fog.color.setHex(0x72b7bb).lerp(new T.Color(0x465881),t);
    this.fog.density=.0235+.004*t;
    for(const lamp of this.lamps){
      const accent=lamp.day+(lamp.twilight-lamp.day)*t;
      lamp.light.intensity=accent*(1+.19*t*lamp.warmth)*livingLight(elapsed,lamp.phase,lamp.warmth,t);
    }
    this.starMat.opacity=.21+.30*t;
    const xyz=this.layers.geometry.attributes.position;
    for(let i=0;i<this.particles.length;i++){
      const p=this.particles[i],a=.52*elapsed+p.p;
      xyz.setXYZ(i,p.x+Math.sin(a*.72)*.33,p.y+Math.sin(a)*.15,p.z+Math.cos(a*.56)*.28);
    }
    xyz.needsUpdate=true;
  }
  dispose(){
    this.sun.shadow.dispose();
    this.cloudField.dispose();
    if(this.scene.fog===this.fog)this.scene.fog=null;
  }
}

export function highClouds(f:Fabrication,p:P,seed:number) {
  const R=random(seed);
  for(let i=0;i<25;i++){
    const a=R()*TAU,k=R()*9.8, size=1.2+R()*2.9;
    f.add(f.foliage,f.stone,[p[0]+Math.cos(a)*k,p[1]+.2+R()*1.35,p[2]+Math.sin(a)*k],[size*1.72,size*.42,size*.88],
      ['#f1ede3','#e1eee8','#c5d9e7','#f4e6d8'][i%4],a,0,0,false);
  }
}

