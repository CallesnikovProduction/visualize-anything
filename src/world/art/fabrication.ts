import * as T from 'three';
import {pixelMaterial} from './pixelSurfaces';

export type P = readonly [number, number, number];
export function random(seed: number) {
  let a = seed;
  return () => ((a = (Math.imul(1664525, a) + 1013904223) | 0) >>> 0) / 4294967296;
}
export const TAU = Math.PI * 2;
export const cool = ['#a3987f','#7c8984','#667e7c','#9a8b80','#8a9783','#665f67','#98917d'];
export const soil = ['#2c4651','#3b5250','#546051','#3a564e','#313d46'];
export const moss = ['#879f43','#638c3c','#a1a544','#476543','#427747','#b2b45e'];
export const leaves = ['#244d3a','#376d41','#608143','#306747','#718745','#87a64a','#183d34'];
export type Tint = string | number | T.Color;

function cutStone(variant = 0) {
  const h=.5,c=.072,shape=new T.Shape();
  shape.moveTo(-h+c,-h);shape.lineTo(h-c,-h);shape.lineTo(h,-h+c);
  if(variant===1){shape.lineTo(h,.09);shape.lineTo(h-.096,.135);shape.lineTo(h-.093,.26);shape.lineTo(h,.305);}
  shape.lineTo(h,h-c);shape.lineTo(h-c,h);shape.lineTo(-h+c,h);shape.lineTo(-h,h-c);
  if(variant===2){shape.lineTo(-h,.268);shape.lineTo(-h+.122,.236);shape.lineTo(-h+.132,.147);shape.lineTo(-h,.101);}
  shape.lineTo(-h,-h+c);shape.closePath();
  const g=new T.ExtrudeGeometry(shape,{steps:1,depth:.879,bevelEnabled:true,bevelThickness:.028,bevelSize:.023,bevelSegments:1,curveSegments:1});
  g.translate(0,0,-.4395);
  // Footprint matches a solid block; only its exposed skin is notched.
  g.scale(1/1.046,1/1.046,1/.935);
  return g;
}

function steppedCanopy() {
  const dims=[7,5,7],pos:number[]=[],norm:number[]=[],indices:number[]=[];
  function filled(x:number,y:number,z:number){
    if(x<0||x>=dims[0]||y<0||y>=dims[1]||z<0||z>=dims[2])return false;
    const k=y-2,s=x-3,t=z-3;
    return s*s*.79+t*t+k*k*2.17+1.45*Math.sin(x*2.2+z*1.7+y)<13.9 &&
      !(s<-1&&k===-2&&t>0) && !(x===5&&y===4&&z<4);
  }
  // Merge coplanar exposed cells into quads. Air gaps preserve a stepped
  // silhouette without hidden cube faces or repeating UV seams.
  for(let axis=0;axis<3;axis++)for(const side of [-1,1]){
    const u=(axis+1)%3,v=(axis+2)%3,wide=dims[u],high=dims[v],cursor=[0,0,0];
    const normal=[0,0,0];normal[axis]=side;
    for(let layer=0;layer<dims[axis];layer++){
      const mask=new Uint8Array(wide*high);
      for(let j=0;j<high;j++)for(let i=0;i<wide;i++){
        cursor[u]=i;cursor[v]=j;cursor[axis]=layer;
        if(!filled(cursor[0],cursor[1],cursor[2]))continue;
        cursor[axis]+=side;
        if(!filled(cursor[0],cursor[1],cursor[2]))mask[j*wide+i]=1;
      }
      for(let j=0;j<high;j++)for(let i=0;i<wide;i++){
        if(!mask[j*wide+i])continue;
        let w=1,h=1;
        while(i+w<wide&&mask[j*wide+i+w])w++;
        extend: while(j+h<high){
          for(let k=0;k<w;k++)if(!mask[(j+h)*wide+i+k])break extend;
          h++;
        }
        for(let r=j;r<j+h;r++)for(let c=i;c<i+w;c++)mask[r*wide+c]=0;
        const offset=pos.length/3, coords=[[i,j],[i+w,j],[i+w,j+h],[i,j+h]];
        if(side<0)coords.reverse();
        for (const [p,q] of coords){
          cursor[u]=p;cursor[v]=q;cursor[axis]=layer+(side>0?1:0);
          pos.push(...cursor.map((value,k)=>2*value/dims[k]-1));norm.push(...normal);
        }
        indices.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3));geo.setIndex(indices);
  return geo;
}

export class Fabrication {
  readonly blocks = cutStone();
  private readonly chipped = [cutStone(1),cutStone(2)];
  readonly box = new T.BoxGeometry();
  readonly stems = new T.CylinderGeometry(.67,1,1,7);
  readonly foliage = steppedCanopy();
  readonly nugget = new T.DodecahedronGeometry(1,0);
  readonly orbit = new T.IcosahedronGeometry(1,0);
  readonly twig = new T.CylinderGeometry(.53,1,1,5);
  readonly citySignal = new T.MeshBasicMaterial({color:0xd9eaff,toneMapped:false});
  readonly stone = pixelMaterial('stone');
  readonly bark = pixelMaterial('bark');
  readonly leaf = pixelMaterial('foliage');
  readonly earth = pixelMaterial('loam');
  readonly fungus = pixelMaterial('fungus');
  readonly voussoirs = pixelMaterial('stone',{vertexColors:true});
  readonly cliff = pixelMaterial('cliff',{flatShading:true,vertexColors:true,side:T.DoubleSide});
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
  block(p:P,s:P,c:Tint,yaw=0,rz=0,pitch=0,mat=this.stone) {
    const pick=Math.abs(Math.floor(p[0]*17+p[1]*41+p[2]*23))%13;
    const edgeWear=pick<4 && Math.max(...s)<2.25 && Math.min(...s)>.12;
    this.add(edgeWear?this.chipped[pick%2]:this.blocks,mat,p,s,c,yaw,rz,pitch)
  }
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
    materials.forEach(s=>{
      if(!s)return;
      mat.add(s);
      for(const v of Object.values(s))if(v?.isTexture)textures.add(v);
      const mask=s.userData.pixelSurfaceTexture;
      if(mask?.isTexture)textures.add(mask);
    });
  });
  geo.forEach(g=>g.dispose());mat.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
}

