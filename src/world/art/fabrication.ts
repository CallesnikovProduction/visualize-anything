import * as T from 'three';

export type P = readonly [number, number, number];
export function random(seed: number) {
  let a = seed;
  return () => ((a = (Math.imul(1664525, a) + 1013904223) | 0) >>> 0) / 4294967296;
}
export const TAU = Math.PI * 2;
export const cool = ['#a99b83','#7e8583','#68767c','#a6958f','#858681','#72656c','#9c8d7b'];
export const soil = ['#344853','#455557','#5d6961','#576563','#374349'];
export const moss = ['#879248','#75863e','#9d9748','#566640','#537246','#a8a25e'];
export const leaves = ['#375a34','#567642','#6b8042','#4b7250','#67704a','#75944c','#224741'];
export type Tint = string | number | T.Color;

function atlas() {
  const a = new Uint8Array(64 * 64 * 4), R = random(67355);
  const macro=Array.from({length:64},R), quartz=Array.from({length:1024},R);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const i=(y*64+x)*4;
    const coarse=macro[((x+((y>>3)&1)*3)>>3)%8+8*(y>>3)];
    const fine=quartz[(x>>1)+32*(y>>1)];
    // Two isotropic grain scales with angular mineral pits. No linear wood-like streaks.
    const grain=.48*coarse+.33*fine+.19*R();
    const chipping=((x*101+y*83)%191<3)&&fine<.67;
    const base=156+72*grain-(chipping?37:0);
    a[i]=base+4;a[i+1]=base+3;a[i+2]=base;a[i+3]=255;
  }
  const t=new T.DataTexture(a,64,64);
  t.colorSpace=T.SRGBColorSpace;t.magFilter=T.NearestFilter;t.minFilter=T.NearestMipmapNearestFilter;
  t.generateMipmaps=true;t.wrapS=t.wrapT=T.RepeatWrapping;t.needsUpdate=true;
  return t;
}

function cutStone() {
  const h=.5,c=.09,shape=new T.Shape();
  shape.moveTo(-h+c,-h);shape.lineTo(h-c,-h);shape.lineTo(h,-h+c);shape.lineTo(h,h-c);
  shape.lineTo(h-c,h);shape.lineTo(-h+c,h);shape.lineTo(-h,h-c);shape.lineTo(-h,-h+c);shape.closePath();
  const g=new T.ExtrudeGeometry(shape,{steps:1,depth:.83,bevelEnabled:true,bevelThickness:.042,bevelSize:.032,bevelSegments:1,curveSegments:1});
  g.translate(0,0,-.415);g.computeVertexNormals();return g;
}

export class Fabrication {
  readonly blocks = cutStone();
  readonly box = new T.BoxGeometry();
  readonly stems = new T.CylinderGeometry(.67,1,1,7);
  readonly foliage = new T.DodecahedronGeometry(1,1);
  readonly nugget = new T.DodecahedronGeometry(1,0);
  readonly orbit = new T.IcosahedronGeometry(1,0);
  readonly twig = new T.CylinderGeometry(.53,1,1,5);
  readonly citySignal = new T.MeshBasicMaterial({color:0xd9eaff,toneMapped:false});
  private readonly tile = atlas();
  readonly stone = new T.MeshStandardMaterial({roughness:.93,map:this.tile});
  readonly bark = new T.MeshStandardMaterial({roughness:1,map:this.tile});
  readonly leaf = new T.MeshStandardMaterial({roughness:.88});
  readonly crystal = new T.MeshStandardMaterial({color:0x9b73db,roughness:.38,metalness:.22,flatShading:true,emissive:0x3c116b,emissiveIntensity:.63});
  readonly metal = new T.MeshStandardMaterial({color:0x262b36,roughness:.43,metalness:.65});
  readonly glow = new T.MeshBasicMaterial({toneMapped:false});
  private caster = new T.Object3D();
  private up = new T.Vector3(0,1,0);
  private palette = new Map<string,{geo:T.BufferGeometry,mat:T.Material,poses:T.Matrix4[],colors:T.Color[],shadow:boolean}>();
  constructor(readonly root:T.Group) {}
  material(...colors: number[]) {
    const m = new T.MeshStandardMaterial({color:colors[0],roughness:.87,emissive:colors[1]||0,emissiveIntensity:colors[1]?.7:0});
    return m;
  }
  object(geo:T.BufferGeometry,mat:T.Material,p:P,s:P=[1,1,1],yaw=0,shadow=true) {
    const m=new T.Mesh(geo,mat);m.position.set(...p);m.scale.set(...s);m.rotation.y=yaw;
    m.castShadow=shadow;m.receiveShadow=shadow;this.root.add(m);return m;
  }
  add(geo:T.BufferGeometry, mat:T.Material,p:P,s:P,color:Tint, yaw=0, rz=0, pitch=0, shadow=true, q?:T.Quaternion) {
    const id=geo.id+':'+mat.id+':'+Number(shadow);
    let e=this.palette.get(id);
    if(!e){e={geo,mat,poses:[],colors:[],shadow};this.palette.set(id,e)}
    const b=this.caster;b.position.set(...p);b.scale.set(...s);
    if(q) b.quaternion.copy(q);else b.rotation.set(pitch,yaw,rz,'YXZ');
    b.updateMatrix();
    e.poses.push(b.matrix.clone()); e.colors.push(new T.Color(color));
  }
  block(p:P,s:P,c:Tint,yaw=0,rz=0,pitch=0) { this.add(this.blocks,this.stone,p,s,c,yaw,rz,pitch) }
  rock(p:P,s:P,c:Tint,yaw=0) { this.add(this.nugget,this.stone,p,s,c,yaw,0,0,true) }
  glowBox(p:P,s:P,c:Tint,yaw=0,rz=0) { this.add(this.box,this.glow,p,s,c,yaw,rz,0,false) }
  beam(a:P,b:P,r:number,c:Tint,material=this.bark,geometry=this.stems,shadow=true) {
    const v=new T.Vector3(...a),w=new T.Vector3(...b).sub(v),n=w.length();
    if(n<.0001)return;
    const q=new T.Quaternion().setFromUnitVectors(this.up,w.multiplyScalar(1/n));
    this.add(geometry,material,[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2],[r,n*1.035,r],c,0,0,0,shadow,q);
  }
  flush(parent=this.root) {
    for(const {geo,mat,poses,colors,shadow} of this.palette.values()){
      const mesh=new T.InstancedMesh(geo,mat,poses.length);
      for(let i=0;i<poses.length;i++){mesh.setMatrixAt(i,poses[i]);mesh.setColorAt(i,colors[i]);}
      mesh.computeBoundingSphere();mesh.castShadow=shadow;mesh.receiveShadow=shadow;
      mesh.name='Environment / material batch';
      parent.add(mesh);
    }
    this.palette.clear();
  }
}
export function disposeGraph(root:T.Object3D) {
  const geo=new Set<T.BufferGeometry>(),mat=new Set<T.Material>(),textures=new Set<T.Texture>();
  root.traverse(o=>{
    const m=o as T.Mesh;
    if(!('geometry' in m))return;
    geo.add(m.geometry);
    const materials=Array.isArray(m.material)?m.material:[m.material];
    materials.forEach(s=>{if(!s)return;mat.add(s);for(const v of Object.values(s))if(v?.isTexture)textures.add(v)});
  });
  geo.forEach(g=>g.dispose());mat.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
}

