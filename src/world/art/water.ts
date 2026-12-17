import type {P} from './fabrication';
import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {random,TAU,Fabrication} from './fabrication';

/** Physical row boundaries supplied by the plaza layout; not a screen contour. */
export interface WaterSpan { readonly z0:number; readonly z1:number; readonly west:number; readonly east:number }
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
    'float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}' +
    'void main(){vec2 xz=floor(world.xz*34.)/34.; vec2 uv=mirrorUv.xy/mirrorUv.w;' +
    'float t=clock;float broad=noise(xz*vec2(.63,1.48)+vec2(-.19,.13)*t);float small=noise(xz*vec2(1.88,5.28)+vec2(.04,-.25)*t);' +
    'float wave=sin(xz.y*18.+xz.x*3.+small*3.1-t*1.35);float off=sin(xz.x*6.-xz.y*11.+2.1*broad+t*.7);' +
    'vec2 ripple=vec2((broad-.5)*.023+wave*.0035,(small-.5)*.014+off*.004);' +
    'vec3 reflection=texture2D(tDiffuse,clamp(uv+ripple,.001,.999)).rgb;' +
    'float grazing=pow(1.-abs(normalize(cameraPosition-world).y),3.6);' +
    'float edge=min(min(surf.x,1.-surf.x),min(surf.y,1.-surf.y));float depth=smoothstep(.002,.12,edge);' +
    'float caustic=pow(max(0.,wave*.53+off*.31+(broad-.5)*.23),7.);' +
    'float glint=step(.84,broad)*smoothstep(.52,.68,small)*max(0.,off)*.14;' +
    'float portal=exp(-abs((xz.x-.88)*.37))*(1.-smoothstep(-5.7,.75,xz.y));' +
    'vec3 tint=mix(vec3(.039,.090,.071),vec3(.009,.120,.148),depth);' +
    'tint=mix(tint,vec3(.006,.038,.087),twilight*.72);' +
    'vec3 water=mix(tint,reflection*vec3(.16,.73,.79),.15+.62*grazing);' +
    'water+=vec3(.028,.39,.47)*(caustic*.53+glint+portal*(.055+broad*.073)*(1.+.042*sin(t*1.21)));' +
    'water+=vec3(.071,.138,.104)*(1.-depth)*smoothstep(.62,.86,small);' +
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
  pond(p:P,width:number,depth:number,sections?:readonly WaterSpan[]){
    const mesh=new Reflector(reflectSurface(p,width,depth,sections),{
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
  constructor(group:T.Group,p:P,w:number,d:number,sections?:readonly WaterSpan[]) {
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
      const z=p[2]+d*(R()-.5)*.927, span=sections?.find(row=>z>=row.z0&&z<=row.z1);
      const x=span?(side===1?span.east:span.west)-side*(.13+R()**2*1.31):p[0]+side*(w*.46-(R()**2)*1.56);
      this.positions.push({x,y:p[1]+.014,z,a:R()*TAU,s:.064+R()*.172,phase:R()*TAU});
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

