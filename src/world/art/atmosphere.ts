import * as T from 'three';
import type {AtmosphereMode} from '../../core/contracts';
import {Fabrication,random,TAU} from './fabrication';
import type {P} from './fabrication';
import {livingLight} from './livingLight';
import {CINEMATIC_NIGHT,createCloudField} from './cinematicSky';
import {DAY_SUN_RAY,illumination,illuminationModes} from './lightingProfiles';
export {DAY_SUN_RAY} from './lightingProfiles';

const skyFrag = String.raw`
varying vec3 direction;
uniform vec4 lightingWeights;
uniform vec3 sunDirection;
${CINEMATIC_NIGHT}
vec3 daylightSky(vec3 ray) {
  float zenith=smoothstep(-.12,.60,ray.y), lower=smoothstep(-.53,.03,ray.y);
  vec3 pigment=mix(vec3(.24,.52,.77),vec3(.048,.250,.650),zenith);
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
  vec3 cloud=mix(vec3(.41,.56,.77),vec3(1.11,.90,.70),illuminated);
  pigment=mix(pigment,cloud,feather*.96);
  vec3 beam=normalize(sunDirection);
  float disk=dot(beam,ray);
  float halo=pow(max(0.,disk),16.)*.43;
  float sun=smoothstep(.9986,.99956,disk);
  pigment+=vec3(.77,.45,.23)*(halo+1.23*sun);
  return pigment;
}
vec3 sunsetSky(vec3 ray){
  vec2 p=vec2(atan(ray.x,-ray.z)*.159154943,ray.y);
  p=floor(p*vec2(1500.,530.))/vec2(1500.,530.);
  vec3 beam=normalize(sunDirection);
  float sunSide=pow(max(dot(ray,beam),0.),3.);
  float elevation=smoothstep(-.075,.45,ray.y);
  vec3 horizon=mix(vec3(.328,.189,.290),vec3(.89,.38,.169),sunSide*.72);
  vec3 paint=mix(horizon,vec3(.088,.127,.320),elevation);
  vec3 main=texture2D(cloudField,p*vec2(4.,1.37)+vec2(.37+skyTime*.00021,.46)).rgb;
  vec3 high=texture2D(cloudField,p*vec2(8.,2.84)+vec2(.13+skyTime*.00032,.67)).rgb;
  float waves=.11+.053*sin(p.x*21.8+.81)+.055*sin(p.x*53.7);
  float roll=exp2(-8.5*abs(p.y-waves));
  float veil=smoothstep(.415,.65,main.r*.66+high.r*.34+.17*(roll-.40))*smoothstep(-.16,.015,p.y);
  float rim=smoothstep(.41,.68,main.g*.58+high.g*.29+sunSide*.19);
  vec3 orange=mix(vec3(.40,.23,.37),vec3(1.08,.55,.31),rim*(.64+.36*sunSide));
  paint=mix(paint,orange,veil*.92);
  float disk=smoothstep(.9985,.99955,dot(ray,beam));
  float flare=pow(max(dot(ray,beam),0.),20.);
  return paint+vec3(1.,.46,.159)*(.50*flare+1.2*disk);
}
void main() {
  vec3 ray=normalize(direction), radiance=vec3(0.);
  if(lightingWeights.x>.001)radiance+=daylightSky(ray)*lightingWeights.x;
  if(lightingWeights.y>.001)radiance+=sunsetSky(ray)*lightingWeights.y;
  float evening=lightingWeights.z+lightingWeights.w;
  if(evening>.001)radiance+=twilightSky(ray,lightingWeights.w/max(.001,evening))*evening;
  gl_FragColor=vec4(radiance,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const profiles=illuminationModes.map(mode=>{
  const p=illumination[mode];
  return {...p,sunRay:new T.Vector3(...p.ray).normalize(),sunColor:new T.Color(p.key),
    skyColor:new T.Color(p.sky),groundColor:new T.Color(p.ground),hazeColor:new T.Color(p.fog)};
});


export class Atmosphere {
  /** Shared scene-space key direction; water uses the same half vector. */
  readonly direction=new T.Vector3(...DAY_SUN_RAY).normalize();
  private readonly candidateRay=new T.Vector3();
  private readonly weights=new T.Vector4(1,0,0,0);
  private readonly starMat=new T.PointsMaterial({color:0xcceffa,size:.043,transparent:true,opacity:.3,depthWrite:false,blending:T.AdditiveBlending});
  private readonly cloudField=createCloudField();
  private readonly skyMat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:true,
    uniforms:{lightingWeights:{value:this.weights},cloudField:{value:this.cloudField},skyTime:{value:0},sunDirection:{value:this.direction}},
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
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.direction,33);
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
  localLight(p:P,color:number,day:number,evening:number,range:number,fixture:'open'|'lantern'|'close-stone'='open') {
    // Treat flame housings as art-directed broad emitters. A softer near falloff
    // and lower flux retain the stone immediately underneath, with no global
    // exposure change, added lights, or new shadows. Arcane sources stay separate.
    const enclosed=fixture==='close-stone';
    const flame=fixture!=='open';
    if(enclosed){day*=.41;evening*=.32;range*=.79}
    else if(flame){day*=.80;evening*=.78}
    const light=new T.PointLight(color,day,range,flame?1.64:2);light.position.set(...p);
    const c=light.color, warmth = T.MathUtils.smoothstep(c.r-c.b,.12,.56);
    const phase= p[0]*.613+p[2]*.391;
    this.lamps.push({light,day,twilight:evening,phase,warmth});this.group.add(light);
  }
  setMode(mode:AtmosphereMode){this.target=illuminationModes.indexOf(mode)}
  update(dt:number,elapsed:number){
    const q=1-Math.exp(-Math.max(0,dt)*2.42);
    const reached=this.weights.getComponent(this.target)>.998;
    for(let i=0;i<profiles.length;i++){
      const current=this.weights.getComponent(i),wanted=+(i===this.target);
      this.weights.setComponent(i,reached?wanted:current+(wanted-current)*q);
    }
    let arcane=0,amber=0;
    this.skyMat.uniforms.skyTime.value=elapsed;
    this.candidateRay.set(0,0,0);
    this.sun.color.setRGB(0,0,0);this.sun.intensity=0;
    this.hemi.color.setRGB(0,0,0);this.hemi.groundColor.setRGB(0,0,0);this.hemi.intensity=0;
    this.fog.color.setRGB(0,0,0);this.fog.density=0;
    for(let i=0;i<profiles.length;i++){
      const w=this.weights.getComponent(i),p=profiles[i];
      if(w<1e-6)continue;
      arcane+=p.arcane*w;amber+=p.amber*w;
      this.candidateRay.addScaledVector(p.sunRay,w);
      this.sun.color.r+=p.sunColor.r*w;this.sun.color.g+=p.sunColor.g*w;this.sun.color.b+=p.sunColor.b*w;
      this.hemi.color.r+=p.skyColor.r*w;this.hemi.color.g+=p.skyColor.g*w;this.hemi.color.b+=p.skyColor.b*w;
      this.hemi.groundColor.r+=p.groundColor.r*w;this.hemi.groundColor.g+=p.groundColor.g*w;this.hemi.groundColor.b+=p.groundColor.b*w;
      this.fog.color.r+=p.hazeColor.r*w;this.fog.color.g+=p.hazeColor.g*w;this.fog.color.b+=p.hazeColor.b*w;
      this.sun.intensity+=p.keyEnergy*w;this.hemi.intensity+=p.fill*w;this.fog.density+=p.extinction*w;
    }
    this.candidateRay.normalize();
    const alignment=this.direction.dot(this.candidateRay);
    // Steady states never refresh the static shadow map. Change its owner ray
    // only on a meaningful weather-transition angle or the settled endpoint.
    if(alignment<.9975||(reached&&alignment<.9999999)){
      this.direction.copy(this.candidateRay);
      this.sun.position.copy(this.sun.target.position).addScaledVector(this.direction,33);
      this.sun.shadow.needsUpdate=true;
    }
    const t=this.value=arcane;
    for(const lamp of this.lamps){
      const accent=lamp.day+(lamp.twilight-lamp.day)*t;
      lamp.light.intensity=accent*(1+amber*lamp.warmth)*livingLight(elapsed,lamp.phase,lamp.warmth,t);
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

export function highClouds(f:Fabrication,p:P,seed:number,count=25) {
  const R=random(seed);
  for(let i=0;i<count;i++){
    const a=R()*TAU,k=R()*9.8, size=1.2+R()*2.9;
    f.add(f.foliage,f.stone,[p[0]+Math.cos(a)*k,p[1]+.2+R()*1.35,p[2]+Math.sin(a)*k],[size*1.72,size*.42,size*.88],
      ['#f1ede3','#e1eee8','#c5d9e7','#f4e6d8'][i%4],a,0,0,false);
  }
}

