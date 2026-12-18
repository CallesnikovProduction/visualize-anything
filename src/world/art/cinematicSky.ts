import * as T from 'three';
import {random} from './fabrication';

/** Small periodic scalar field, not a sky image. The shader composes moving density layers. */
export function createCloudField():T.DataTexture {
  const size=96, R=random(48361), levels=[5,11,23,47];
  const cells=levels.map(n=>Float32Array.from({length:n*n},R));
  const profile=(u:number,v:number,k:number):number=>{
    const n=levels[k], x=Math.floor(u*n), y=Math.floor(v*n),a=u*n-x,b=v*n-y;
    const s=a*a*(3-2*a),t=b*b*(3-2*b), table=cells[k];
    const j=y*n,j1=((y+1)%n)*n,x1=(x+1)%n;
    return (1-t)*(table[j+x]*(1-s)+table[j+x1]*s)+t*(table[j1+x]*(1-s)+table[j1+x1]*s);
  };
  const bytes=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const [base,roll,grain,edge]=levels.map((_,i)=>profile(x/size,y/size,i));
    const i=(y*size+x)*4;
    bytes[i]=(base*.55+roll*.29+grain*.115+edge*.045)*255;
    bytes[i+1]=(roll*.61+grain*.26+edge*.13)*255;
    bytes[i+2]=base*255;bytes[i+3]=255;
  }
  const texture=new T.DataTexture(bytes,size,size,T.RGBAFormat);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

export const CINEMATIC_NIGHT=String.raw`
uniform sampler2D cloudField;
uniform float skyTime;
float starRandom(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1093,.1197,.1471));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
vec3 twilightSky(vec3 ray,float nocturne){
  // World angular coordinates, never a screen decal. Longitude is periodic.
  vec2 angles=vec2(atan(ray.x,-ray.z)*.159154943,ray.y);
  vec2 sky=floor(angles*vec2(1750.,620.))/vec2(1750.,620.);
  float low=smoothstep(-.19,.34,sky.y);
  vec3 bottom=mix(vec3(.075,.099,.200),vec3(.017,.038,.114),nocturne);
  vec3 top=mix(vec3(.008,.012,.048),vec3(.0025,.005,.026),nocturne);
  vec3 pigment=mix(bottom,top,low);
  float softness=exp(-abs(sky.y+.018)*9.5);
  pigment+=mix(vec3(.034,.048,.094),vec3(.011,.024,.070),nocturne)*softness;
  vec3 n=texture2D(cloudField,vec2(4.*sky.x,.86*sky.y)+vec2(.37+skyTime*.00035,.61)).rgb;
  vec3 m=texture2D(cloudField,vec2(7.*sky.x,1.65*sky.y)+vec2(.72-skyTime*.00028,.12)).rgb;
  float belt=.17+.075*sin(17.4*sky.x+.8)+.062*sin(34.3*sky.x-1.71);
  float coverage=exp2(-abs(sky.y-belt)*14.4);
  float filament=n.r*.65+m.r*.35+(n.g-.5)*.18;
  float bank=smoothstep(.405,.668,filament+(coverage-.46)*.27)*smoothstep(-.14,.10,sky.y);
  float rim=smoothstep(.36,.57,n.r+.17*(m.g-.5))*pow(max(0.,1.-bank),.73);
  float orchid=exp(-pow((sky.x-.064)*10.4,2.)-pow((sky.y-.30)*3.3,2.));
  pigment=mix(pigment,mix(vec3(.044,.045,.130),vec3(.009,.019,.066),nocturne),bank*.74);
  pigment+=mix(vec3(.127,.055,.215),vec3(.018,.046,.123),nocturne)*rim*coverage*(.53+.73*orchid);
  float edge=smoothstep(.52,.75,m.g*.39+n.g*.36+coverage*.25);
  pigment+=mix(vec3(.167,.073,.252),vec3(.026,.071,.145),nocturne)*edge*bank*orchid;
  // Broken distant wisps share the two cloud samples. They keep the abyss
  // behind the island silhouettes from reading as a flat blue backdrop.
  float skirt=.016+.040*sin(sky.x*31.+.91)+.023*sin(sky.x*73.);
  float fogBand=exp2(-18.*abs(sky.y-skirt));
  float wisp=smoothstep(.39,.67,m.r*.52+n.g*.31+m.g*.17);
  pigment+=mix(vec3(.036,.035,.089),vec3(.014,.027,.069),nocturne)*fogBand*wisp;
  // Stable sparse points of more than one angular size, occluded by the cloud bank.
  vec2 cells=angles*vec2(514.,218.);
  vec2 index=floor(cells);
  float h=starRandom(index), jitter=starRandom(index+vec2(17.,-28.));
  vec2 delta=fract(cells)-vec2(.20+.60*jitter,.20+.60*fract(jitter*13.31));
  delta.x*=2.18; // Angular cell dimensions differ along longitude and latitude.
  float sharp=dot(delta,delta);
  float pin=(1.-smoothstep(.005,.044,sharp))*smoothstep(.953-.012*nocturne,.985,h);
  float giant=step(.997,h)*(1.-smoothstep(.022,.20,sharp));
  float glints=(pin*(.43+.13*nocturne)+giant*(.29+.11*nocturne))*smoothstep(.09,.25,angles.y)*(1.-.86*bank);
  pigment+=mix(vec3(.54,.70,1.),vec3(1.,.55,.85),jitter)*glints;
  return pigment;
}`;
