import * as T from 'three';
import type {Vec3} from '../../core/contracts';

import {DEMO_BUILDINGS, DEMO_LINKS} from './cityModel';
export {DEMO_BUILDINGS, DEMO_LINKS} from './cityModel';

const KIND_COLOR = {core:0xa354ef,observability:0x5398f1,process:0x885be5,storage:0x575ee3};

export class DemoCity {
  readonly root=new T.Group();
  private readonly shell = new T.MeshBasicMaterial({color:0x292953,transparent:true,opacity:.38,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
  private readonly edge = new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.63,depthWrite:false,blending:T.AdditiveBlending});
  private readonly ring = new T.LineBasicMaterial({color:0xac83ff,transparent:true,opacity:.38,depthWrite:false,blending:T.AdditiveBlending});
  private readonly pulse=new T.PointsMaterial({color:0xeac6ff,size:.045,sizeAttenuation:true,transparent:true,opacity:.89,depthWrite:false,blending:T.AdditiveBlending});
  private readonly runs:Array<T.Vector3[]>=[];
  private readonly dots:T.Points;
  private readonly ribs:T.LineLoop[]=[];
  constructor(parent:T.Group,position:Vec3,buildings=DEMO_BUILDINGS,links=DEMO_LINKS) {
    this.root.name='AI City | demonstration model';
    this.root.position.set(...position);parent.add(this.root);
    this.root.userData={kind:'demo-ai-city',model:{buildings,links}};
    const p:number[]=[],rgb:number[]=[];
    const boxes=new T.BoxGeometry();
    const packed=new T.InstancedMesh(boxes,this.shell,buildings.length*5);
    packed.name='Data buildings';packed.renderOrder=3;
    const o=new T.Object3D();
    let i=0;
    function line(a:Vec3,b:Vec3,c:number){
      p.push(...a,...b);new T.Color(c).toArray(rgb,rgb.length);new T.Color(c).toArray(rgb,rgb.length);
    }
    function cuboid(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
      o.position.set(x,y,z);o.scale.set(w,h,d);o.updateMatrix();
      packed.setMatrixAt(i,o.matrix);packed.setColorAt(i++,new T.Color(color)); 
      const range=(c:number,w:number,s:number)=>c+w*s*.5;
      for(let u of [-1,1])for(let v of [-1,1]){
        line([range(x,w,u),y-h/2,range(z,d,v)],[range(x,w,u),y+h/2,range(z,d,v)],color);
        line([range(x,w,u),range(y,h,v),z-d/2],[range(x,w,u),range(y,h,v),z+d/2],color);
        line([x-w/2,range(y,h,v),range(z,d,u)],[x+w/2,range(y,h,v),range(z,d,u)],color);
      }
    }
    const byId=new Map(buildings.map(b=>[b.id,b] as const));
    for(const b of buildings){
      const c=KIND_COLOR[b.kind],base=.037;
      cuboid(b.x,base+.021,b.z,b.width*1.53,.042,b.width*1.49,c);
      cuboid(b.x,base+b.height*.43,b.z,b.width,b.height*.86,b.width*.83,c);
      cuboid(b.x,base+b.height*.906,b.z,b.width*.70,b.height*.103,b.width*.629,c);
      cuboid(b.x,base+b.height*.988,b.z,b.width*.45,b.height*.065,b.width*.399,c);
      cuboid(b.x,base+b.height*1.05,b.z,b.width*.105,b.height*.06,b.width*.105,c);
      const row=Math.max(3,Math.floor(b.height/.093));
      for(let k=1;k<row;k++){
        const y=base+(b.height*.79)*k/row;
        for(let d of [-1,1]){
          const w=b.width*.39;
          line([b.x-w,y,b.z+d*b.width*.418],[b.x-w+b.width*.21,y,b.z+d*b.width*.419],c);
          if((k+b.id.length)%4!==0)line([b.x+w-b.width*.18,y,b.z+d*b.width*.42],[b.x+w,y,b.z+d*b.width*.419],c);
          line([b.x+d*b.width*.504,y,b.z-w*.63],[b.x+d*b.width*.503,y,b.z+w*.58],c);
        }
      }
      line([b.x,base+b.height*1.066,b.z],[b.x,base+b.height*1.123,b.z],0xf1c9ff);
    }
    packed.count=i;packed.computeBoundingSphere();this.root.add(packed);
    for(const e of links){
      const a=byId.get(e.from),b=byId.get(e.to);
      if(!a||!b)continue;
      const y=.052,x=(a.x+b.x)*.64,z=(a.z+b.z)*.51;
      const q=[new T.Vector3(a.x,y,a.z),new T.Vector3(x,y,z),new T.Vector3(b.x,y,b.z)];
      this.runs.push(q);
      line([a.x,y,a.z],[x,y,z],0x6455bf);
      line([x,y,z],[b.x,y,b.z],0x7861cf);
    }
    for(let s of [-1,1]){
      for(let j=0;j<14;j++){
        let x=.173*j-1.09;
        line([x,.031,-.85],[x,.031,.85],0x392468);
        line([-1.17,.031,x*.75],[1.17,.031,x*.75],0x3b286c);
      }
      line([s*1.15,.045,-.80],[s*1.15,.045,.80],0xb692ef);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    const wire=new T.LineSegments(geometry,this.edge);wire.name='Holographic geometric tracery';wire.renderOrder=4;this.root.add(wire);
    for(let j=0;j<2;j++) {
      const g=new T.BufferGeometry(),points:T.Vector3[]=[];
      for(let k=0;k<104;k++){
        let a=k*Math.PI*2/104;
        points.push(new T.Vector3(Math.cos(a)*(1.26+j*.16),Math.sin(a)*.18,.79*Math.sin(a)));
      }
      g.setFromPoints(points);
      const m=new T.LineLoop(g,this.ring);
      m.rotation.set((j===0?.22:-.26),0,(j===0?.15:-.16));
      m.position.y=.34+j*.39;m.renderOrder=4;
      this.ribs.push(m);this.root.add(m);
    }
    const dots=new T.BufferGeometry();
    dots.setAttribute('position',new T.Float32BufferAttribute(this.runs.length*3+6,3));
    this.dots=new T.Points(dots,this.pulse);this.dots.frustumCulled=false;this.dots.renderOrder=6;this.root.add(this.dots);
  }
  update(time:number,twilight:number) {
    this.ring.opacity=.35+.19*twilight;this.shell.opacity=.38+.06*twilight;this.edge.opacity=.63+.14*twilight;
    const a=this.dots.geometry.attributes.position;
    for(let i=0;i<this.runs.length;i++){
      const run=this.runs[i];const v=(time*.44+i*.241)%1,j=v<.5?0:1, t=v*2-j;
      const u=run[j],w=run[j+1];
      a.setXYZ(i,u.x*(1-t)+w.x*t,.065,u.z*(1-t)+w.z*t);
    }
    for(let j=0;j<2;j++){
      const Q=time*(j?.33:-.31)+j*Math.PI;this.ribs[j].rotation.y=.50*Math.sin(time*.13+j);
      a.setXYZ(this.runs.length+j,Math.cos(Q)*(1.26+j*.16),.34+j*.39+Math.sin(Q)*.18,.79*Math.sin(Q));
    }
    a.needsUpdate=true;
  }
}

