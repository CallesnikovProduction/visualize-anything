import type {P} from './fabrication';
import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {random,TAU,Fabrication} from './fabrication';

const waterShader = {
  name:'Arcane reflective basin',
  uniforms:{
    color:{value:new T.Color(0x146060)},
    tDiffuse:{value:null},textureMatrix:{value:null},
    clock:{value:0},twilight:{value:0}
  },
  vertexShader:
    'uniform mat4 textureMatrix; varying vec4 mirrorUv; varying vec3 world; varying vec2 surf;' +
    'void main(){mirrorUv=textureMatrix*vec4(position,1.);world=(modelMatrix*vec4(position,1.)).xyz;surf=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:
    'uniform sampler2D tDiffuse; uniform vec3 color; uniform float clock,twilight; varying vec4 mirrorUv; varying vec3 world; varying vec2 surf;' +
    'float hash(vec2 p){return fract(sin(dot(p,vec2(49.7,137.17)))*15478.713);}' +
    'void main(){vec2 xz=floor(world.xz*30.0)/30.0; vec2 uv=mirrorUv.xy/mirrorUv.w;' +
    'float a=sin(xz.x*13.7+xz.y*4.3-clock*.93); float b=sin(xz.y*18.3-xz.x*2.01+clock*1.2);float c=sin(xz.y*52.+xz.x*7.2-clock*.49);' +
    'vec2 offset=vec2(a*.006+c*.0011,b*.003+a*.003); vec3 reflection=texture2D(tDiffuse,clamp(uv+offset,.001,.999)).rgb;' +
    'float grazing=pow(1.-abs(normalize(cameraPosition-world).y),3.7);' +
    'float ledge=smoothstep(.0,.075,min(min(surf.x,1.-surf.x),min(surf.y,1.-surf.y)));' +
    'vec3 stone=mix(vec3(.065,.104,.081),vec3(.024,.113,.11),ledge);' +
    'float teal=(max(0.,1.-abs(xz.x*.25)))*(1.-smoothstep(-6.,1.,xz.y))*.118;' +
    'float flash=pow(max(0.,(a*.43+b*.39+c*.18)),21.)*.11; float glint=step(.984,hash(floor(xz*vec2(13.,9.))))*.011;' +
    'vec3 water=mix(stone*(1.-.58*twilight),color*(.72+.27*b),ledge*.69)*(.95+.11*b);' +
    'water=mix(water,reflection*vec3(.24,.73,.68),.16+.63*grazing)*(.81+.19*ledge); water+=vec3(.021,.51,.55)*(flash+glint+teal*1.29); water+=((1.-ledge)*.012)*(b+1.);' +
    'gl_FragColor=vec4(water,1.);' +
    '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'
};

const fallsVertex='varying vec2 v; varying vec3 w; void main(){v=uv;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const fallsFragment=String.raw`
uniform float clock; uniform float twilight; uniform float gain; varying vec2 v; varying vec3 w;
float rand2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
  vec2 i=floor(vec2(v.x*26.,v.y*70.+clock*17.));
  float edge=smoothstep(.009,.18,v.x)*smoothstep(.009,.19,1.-v.x);
  float thin=rand2(vec2(i.x,floor(i.y/7.0)));
  float glint=pow(max(0.,sin(i.x*1.81+i.y*.080)),7.);
  float falloff=.2+.8*smoothstep(0.,.26,v.y);
  vec3 c=mix(vec3(.027,.29,.45),vec3(.43,.89,1.),thin*.37+glint*.55);
  gl_FragColor=vec4(c*(.7+.30*twilight)*gain,edge*falloff*(.31+.51*step(.18,thin))*min(1.,gain));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Waterworks {
  private pool?:Reflector;
  private clock=0;
  private last=-1;
  private falls:T.ShaderMaterial[]=[];
  constructor(readonly group:T.Group) {}
  pond(p:P,width:number,depth:number){
    const mesh=new Reflector(new T.PlaneGeometry(width,depth),{
      textureWidth:512,textureHeight:384,clipBias:.003,shader:waterShader
    });
    mesh.rotation.x=-Math.PI/2;mesh.position.set(...p);mesh.name='Living Water / planar reflective basin';
    const draw=mesh.onBeforeRender.bind(mesh);
    mesh.onBeforeRender=(r,s,c,g,m,group)=>{
      if(this.clock-this.last<.085)return;
      this.last=this.clock;
      draw(r,s,c,g,m,group);
    };
    this.pool=mesh;this.group.add(mesh);
  }
  fall(p:P,width:number,height:number,yaw=0,power=1){
    const mat=new T.ShaderMaterial({vertexShader:fallsVertex,fragmentShader:fallsFragment,
      transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{clock:{value:0},twilight:{value:0},gain:{value:power}}});
    this.falls.push(mat);
    const m=new T.Mesh(new T.PlaneGeometry(width,height),mat);
    m.position.set(p[0],p[1]-height*.5,p[2]);m.rotation.y=yaw;m.name='Waterfall';this.group.add(m);
  }
  update(time:number,twilight:number){
    this.clock=time;
    const m=this.pool?.material as T.ShaderMaterial;
    if(m){m.uniforms.clock.value=time;m.uniforms.twilight.value=twilight}
    for(const k of this.falls){k.uniforms.clock.value=time;k.uniforms.twilight.value=twilight}
  }
  dispose(){this.pool?.getRenderTarget().dispose()}
}

export class LilyBeds {
  private readonly blades:T.InstancedMesh;
  private readonly blossoms:T.InstancedMesh;
  private readonly positions:Array<{x:number,y:number,z:number,a:number,s:number,phase:number}>=[];
  private readonly t=new T.Object3D();
  constructor(group:T.Group,p:P,w:number,d:number) {
    const shape=new T.Shape();shape.moveTo(0,0);
    for(let i=0;i<=11;i++){
      const a=.33+(TAU-.66)*i/11;shape.lineTo(Math.cos(a),Math.sin(a));
    }
    shape.closePath();
    const g=new T.ShapeGeometry(shape,10);g.rotateX(-Math.PI/2);
    const R=random(8339),N=54;
    const lg=new T.MeshStandardMaterial({roughness:.55,side:T.DoubleSide});
    this.blades=new T.InstancedMesh(g,lg,N);
    const fl=new T.CylinderGeometry(.60,1,1,6);this.blossoms=new T.InstancedMesh(fl,lg,N);this.blossoms.count=9;
    for(let i=0;i<N;i++){
      const side=i%2?1:-1;
      const x=p[0]+side*(w*.46-(R()**2)*1.56);
      this.positions.push({x,y:p[1]+.015,z:p[2]+d*(R()-.5)*.89,a:R()*TAU,s:.07+R()*.11,phase:R()*TAU});
      this.blades.setColorAt(i,new T.Color(['#8f9033','#96a033','#758447','#697c2a'][i%4]));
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
  for(let i=0;i<51;i++){
    const a=(R()-.5)*4.1,b=(R()-.54)*4.6, s=.08+R()*.42;
    const puddle=f.object(f.nugget,
      new T.MeshStandardMaterial({color:i%5===0?0x68477d:0x494d68,roughness:.22,metalness:.17,emissive:i%4?0x201735:0x293957,emissiveIntensity:.41}),
      [x+a,y+.009+R()*.003,z+b],[s,.003,s*(.2+R()*.4)],R()*TAU,false);
    puddle.name='Polished wet stone';
  }
}

