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
vec3 daylightSky(vec3 ray) {
  float zenith=smoothstep(-.12,.60,ray.y), lower=smoothstep(-.53,.03,ray.y);
  vec3 pigment=mix(vec3(.31,.55,.76),vec3(.068,.255,.58),zenith);
  pigment=mix(vec3(.36,.56,.71),pigment,lower);
  vec2 angular=vec2(atan(ray.x,-ray.z)*.159154943,ray.y);
  vec2 pixel=floor(angular*vec2(1550.,534.))/vec2(1550.,534.);
  vec3 lo=texture2D(cloudField,pixel*vec2(4.,1.53)+vec2(.29+skyTime*.00023,.08)).rgb;
  vec3 hi=texture2D(cloudField,pixel*vec2(9.,3.16)+vec2(.61+skyTime*.00031,.65)).rgb;
  float belt=.13+.09*sin(pixel.x*18.4+1.3)+.055*sin(pixel.x*41.8);
  float bank=exp2(-9.3*abs(pixel.y-belt));
  float thickness=.72*lo.r+.18*hi.r+.10*hi.g+.14*(bank-.38);
  float feather=smoothstep(.423,.599,thickness)*smoothstep(-.13,.012,ray.y);
  float illuminated=smoothstep(.19,.74,.42*lo.g+.21*hi.g+.38*smoothstep(-.35,.68,ray.x));
  vec3 cloud=mix(vec3(.43,.58,.75),vec3(1.08,.89,.71),illuminated);
  pigment=mix(pigment,cloud,feather*.96);
  vec3 beam=normalize(sunDirection);
  float disk=dot(beam,ray);
  float halo=pow(max(0.,disk),16.)*.43;
  float sun=smoothstep(.9986,.99956,disk);
  pigment+=vec3(.77,.45,.23)*(halo+1.23*sun);
  return pigment;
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

const daySun=new T.Color(0xffe5b1),nightSun=new T.Color(0x90afe6);
const nightHemisphere=new T.Color(0x657cb0),nightGround=new T.Color(0x3a4a74),nightHaze=new T.Color(0x465881);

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
  localLight(p:P,color:number,day:number,evening:number,range:number,fixture:'open'|'close-stone'='open') {
    // A lantern with masonry close behind remains luminous, but its spill has
    // less range and energy; the foreground does not need a global exposure fix.
    const enclosed=fixture==='close-stone';
    if(enclosed){day*=.48;evening*=.66;range*=.77}
    const light=new T.PointLight(color,day,range,2);light.position.set(...p);
    const c=light.color, warmth = T.MathUtils.smoothstep(c.r-c.b,.12,.56);
    const phase= p[0]*.613+p[2]*.391;
    this.lamps.push({light,day,twilight:evening,phase,warmth});this.group.add(light);
  }
  setMode(mode:AtmosphereMode){this.target=mode==='daylight'?0:1}
  update(dt:number,elapsed:number){
    this.value+=(this.target-this.value)*(1-Math.exp(-dt*2.42));
    const t=this.value;
    this.skyMat.uniforms.dusk.value=t;this.skyMat.uniforms.skyTime.value=elapsed;
    this.sun.color.copy(daySun).lerp(nightSun,t);this.sun.intensity=2.79-2.06*t;
    this.hemi.color.setHex(0x91cde7).lerp(nightHemisphere,t);
    this.hemi.groundColor.setHex(0x4d7b77).lerp(nightGround,t);
    this.hemi.intensity=1.045-.235*t;
    this.fog.color.setHex(0x89b8d9).lerp(nightHaze,t);
    this.fog.density=.0214+.0061*t;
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

