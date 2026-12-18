import * as T from 'three'
import type { BoxSpec, Vec3 } from '../../core/contracts'
import { random } from './fabrication'

/** Ground-plan slice taken from the same layout as the collision shelves. */
export interface WaterSpan {
  readonly z0: number
  readonly z1: number
  readonly west: number
  readonly east: number
}

const clamp = (n:number)=>Math.max(0,Math.min(1,n))
function field(data:Uint8Array,w:number,h:number,tiled=false){
  const texture=new T.DataTexture(data,w,h,T.RGBAFormat)
  texture.minFilter=texture.magFilter=T.LinearFilter
  if(tiled)texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.needsUpdate=true
  return texture
}

export function waveField() {
  const n=96,reduced=[4,9,21],r=random(831498)
  const layers=reduced.map(m=>Array.from({length:m*m},r))
  const ar=new Float32Array(n*n),buffer=new Uint8Array(n*n*4)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    let value=0
    for(const [k,m] of reduced.entries()){
      const a=layers[k], u=i/n*m,w=j/n*m,x=Math.floor(u),z=Math.floor(w),f=u-x,g=w-z
      const F=f*f*(3-2*f),G=g*g*(3-2*g), get=(i:number,j:number)=>a[(j%m)*m+i%m]
      value+=((1-F)*((1-G)*get(x,z)+G*get(x,z+1))+ F*((1-G)*get(x+1,z)+G*get(x+1,z+1)))*(.58*.60**k)
    }
    ar[j*n+i]=value
  }
  const get=(i:number,j:number)=>ar[((j+n)%n)*n+(i+n)%n]
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=(j*n+i)*4,v=get(i,j), dx=get(i+1,j)-get(i-1,j),dz=get(i,j+1)-get(i,j-1)
    buffer.set([clamp(.5+dx*3.12)*255,clamp(.5+dz*3.12)*255,clamp(v)*255,255],k)
  }
  return field(buffer,n,n,true)
}

/** Bake decorative attenuation from the actual submerged traversable tops. */
export function basinOptics(p:Vec3,w:number,d:number,spans:readonly WaterSpan[],floor:readonly BoxSpec[]) {
  const [x,y,z]=p, span=spans.length ? spans : [{z0:z-d*.5,z1:z+d*.5,west:x-w*.5,east:x+w*.5}]
  const west=Math.min(...span.map(a=>a.west)),east=Math.max(...span.map(a=>a.east))
  const lo=span[0].z0,hi=span.at(-1)!.z1,W=132,H=174
  const left=span.flatMap(a=>[[a.west,a.z0],[a.west,a.z1]])
  const right=[...span].reverse().flatMap(a=>[[a.east,a.z1],[a.east,a.z0]])
  const path=[...left,...right], b=new Uint8Array(W*H*4)
  function shoreAt(x:number,z:number) {
    let min=Infinity
    for(let i=0;i<path.length;i++){
      const a=path[i],c=path[(i+1)%path.length],dx=c[0]-a[0],dz=c[1]-a[1]
      const q=clamp(((x-a[0])*dx+(z-a[1])*dz)/Math.max(.00001,dx*dx+dz*dz))
      min=Math.min(min,(x-a[0]-q*dx)**2+(z-a[1]-q*dz)**2)
    }
    return Math.sqrt(min)
  }
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    const x=west+(east-west)*(i+.5)/W,z=lo+(hi-lo)*(j+.5)/H,row=span.find(a=>z>=a.z0&&z<=a.z1)
    const o=(j*W+i)*4
    b[o+3]=255
    if(!row||x<row.west||x>row.east)continue
    let top=y-.22
    for(const slab of floor){
      const [X,Y,Z]=slab.center,[W,H,D]=slab.size
      if(Math.abs(x-X)<W*.5&&Math.abs(z-Z)<D*.5&&Y+H*.5>top)top=Y+H*.5
    }
    b[o]=clamp((y-top)/.27)*255
    b[o+1]=clamp(shoreAt(x,z)/1.30)*255
  }
  return {map:field(b,W,H),bounds:new T.Vector4(west,lo,east-west,hi-lo)}
}

export const WATER_VERTEX=String.raw`
uniform mat4 textureMatrix;
varying vec4 mirrorUv;
varying vec3 world;
void main(){
  mirrorUv=textureMatrix*vec4(position,1.);
  world=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
`
export const WATER_FRAGMENT=String.raw`
uniform sampler2D tDiffuse, waves, basin;
uniform vec4 basinBounds;
uniform vec3 sunDirection;
uniform float clock,twilight;
varying vec4 mirrorUv;
varying vec3 world;
void main(){
  vec2 p=floor(world.xz*27.5)/27.5;
  vec2 bottom=texture2D(basin,clamp((world.xz-basinBounds.xy)/basinBounds.zw,vec2(.001),vec2(.999))).rg;
  vec2 ab=mat2(.83,.55,-.55,.83)*p;
  vec3 a=texture2D(waves,p*vec2(.123,.178)+clock*vec2(-.009,.015)).rgb;
  vec3 b=texture2D(waves,ab*vec2(.293,.217)+clock*vec2(.015,-.023)).rgb;
  vec3 c=texture2D(waves,(p+1.74)*.407+clock*vec2(-.031,-.018)).rgb;
  vec2 slope=(a.rg-.5)*.77+(b.rg-.5)*.57+(c.rg-.5)*.23;
  vec3 normal=normalize(vec3(slope.x*.22,1.,slope.y*.22));
  vec3 eye=normalize(cameraPosition-world);
  float facing=clamp(dot(eye,normal),.018,1.);
  float fresnel=.022+.978*pow(1.-facing,5.);
  float shoreline=smoothstep(.007,.55,bottom.g);
  float actualDepth=bottom.r*.27;
  float travel=actualDepth/max(.46,facing);
  vec3 transmission=exp(-vec3(12.7,4.6,3.78)*travel);
  vec3 visibleBed=mix(vec3(.069,.131,.110),vec3(.040,.131,.125),shoreline);
  vec3 deep=mix(vec3(.004,.071,.088),vec3(.003,.026,.049),twilight*.75);
  vec3 body=(1.-transmission)*deep+visibleBed*transmission*(.61+.27*b.b);
  vec2 reflectedUV=mirrorUv.xy/mirrorUv.w+slope*vec2(.039,.057)*(1.-.25*shoreline);
  vec3 reflection=texture2D(tDiffuse,clamp(reflectedUV,vec2(.002),vec2(.998))).rgb;
  reflection *= mix(vec3(.54,.76,.85),vec3(.51,.66,.84),twilight);
  float reflectance=.12+.77*fresnel;
  vec3 color=mix(body,reflection,reflectance);
  float specAlign=clamp(dot(normal,normalize(sunDirection+eye)),0.,1.);
  float grain=clamp(.22+a.b*.45+c.b*.66,0.,1.);
  float facets=floor(grain*7.)/7.;
  float glitter=(pow(specAlign,83.)*.64+pow(specAlign,34.)*.15)*facets*pow(max(0.,1.-twilight),1.4);
  float rips=smoothstep(.015,.057,abs(a.b*.59+c.b*.41-b.b-.028));
  float caustics = (1.-rips) * (1.-shoreline) * transmission.g * (.017+.038*grain);
  float cyan=exp(-abs(p.x*.79))*smoothstep(-1.,1.,-p.y/5.)*(.029+b.b*.071);
  // Warm highlights follow the actual geometry in the same reflection target,
  // not a painted lantern position on the water plane.
  float ember=smoothstep(.035,.31,reflection.r-reflection.b*.94);
  color+=reflection*(ember*facets*reflectance*.12);
  color+=vec3(1.,.73,.40)*glitter+vec3(.010,.31,.40)*cyan+vec3(.046,.29,.32)*caustics;
  float cover=mix(.43,.97,clamp(shoreline*.36+actualDepth*3.09+fresnel*.95,0.,1.));
  gl_FragColor=vec4(color,cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
