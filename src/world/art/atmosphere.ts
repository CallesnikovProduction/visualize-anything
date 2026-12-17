import * as T from 'three';
import type {AtmosphereMode} from '../../core/contracts';
import {Fabrication,random,TAU} from './fabrication';
import type {P} from './fabrication';
import {livingLight} from './livingLight';

const skyFrag = String.raw`
varying vec3 direction;
uniform float dusk;
float grain(vec2 p){return fract(cos(dot(p,vec2(19.3,87.3)))*18852.87);}
float form(vec2 p){
  vec2 a=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(grain(a),grain(a+vec2(1.,0.)),f.x),mix(grain(a+vec2(0.,1.)),grain(a+1.),f.x),f.y);
}
void main() {
  vec3 ray=normalize(direction);
  float horizon=smoothstep(-.21,.74,ray.y);
  float bottom=smoothstep(-.62,.04,ray.y);
  vec3 D=mix(vec3(.40,.68,.80),vec3(.082,.351,.655),horizon);
  D=mix(vec3(.60,.77,.91),D,bottom);
  vec3 N=mix(vec3(.22,.177,.36),vec3(.014,.028,.095),horizon);
  N=mix(vec3(.203,.215,.379),N,bottom);
  vec2 uv=floor(ray.xz*210.)/210.;
  vec2 face=uv*(4.8/(.36+max(-.12,ray.y)));
  float q=form(face*1.43)+form(face*3.2)*.39+form(face*8.91)*.188;
  float rim=smoothstep(.45,.6,q)-smoothstep(.68,.79,q);
  float alpha=smoothstep(.62,.95,q)*smoothstep(-.19,.02,ray.y);
  vec3 cloud=mix(vec3(.55,.65,.82),vec3(1.,.81,.65),smoothstep(.02,.28,ray.y)*.89);
  D=mix(D,cloud,alpha*(.76+.23*rim));
  N=mix(N,vec3(.204,.155,.325),alpha*.73);
  float stars=step(.9984,grain(floor(vec2(atan(ray.x,-ray.z)*849.,ray.y*670.))))*smoothstep(.12,.28,ray.y)*.42;
  N+=vec3(stars*.56,stars*.7,stars*.97);
  vec3 beam=normalize(vec3(.83,.64,-.408));
  float halo=pow(max(0.,dot(beam,ray)),17.)*.55;
  float sun=smoothstep(.9986,.99956,dot(beam,ray));
  D+=vec3(.66,.31,.10)*(halo+1.18*sun);
  gl_FragColor=vec4(mix(D,N,dusk),1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Atmosphere {
  private readonly starMat=new T.PointsMaterial({color:0xcceffa,size:.043,transparent:true,opacity:.3,depthWrite:false,blending:T.AdditiveBlending});
  private readonly skyMat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:true,
    uniforms:{dusk:{value:0}},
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
    this.sun.position.set(14.4,19,3.4);this.sun.castShadow=true;this.sun.target.position.set(0,0,-5.5);
    this.sun.shadow.mapSize.set(1024,1024);
    Object.assign(this.sun.shadow.camera,{left:-18,right:18,top:22,bottom:-23,near:.1,far:65});
    this.sun.shadow.normalBias=.045;this.sun.shadow.bias=-.00012;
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
    const t=this.value, sunColor=new T.Color(0xffedcb).lerp(new T.Color(0x8caafd),t);
    this.skyMat.uniforms.dusk.value=t;
    this.sun.color.copy(sunColor);this.sun.intensity=2.29-1.79*t;
    this.hemi.color.setHex(0xaedfff).lerp(new T.Color(0x686ba1),t);
    this.hemi.groundColor.setHex(0x66786e).lerp(new T.Color(0x443557),t);
    this.hemi.intensity=1.16-.26*t;
    this.fog.color.setHex(0x7db8cb).lerp(new T.Color(0x383d74),t);
    this.fog.density=.0235+.005*t;
    for(const lamp of this.lamps){
      const accent=lamp.day+(lamp.twilight-lamp.day)*t;
      lamp.light.intensity=accent*livingLight(elapsed,lamp.phase,lamp.warmth,t);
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

