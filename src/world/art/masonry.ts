import type {P,Tint} from './fabrication';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {BoxSpec} from '../../core/contracts';
import {cool,soil,moss,random,Fabrication} from './fabrication';

export function floor(f:Fabrication,b:BoxSpec,seed:number) {
  const [x,y,z]=b.center,[w,h,d]=b.size,top=y+h/2,r= random(seed);
  const nx=Math.ceil(w/(w<1?.48:1.17)),nz=Math.ceil(d/(d<1?.46:1.17)),dx=w/nx,dz=d/nz;
  const dark=top<-.25;
  f.block([x,top-.29,z],[w,.56,d],dark?'#3b5857':'#69655f',0,0,0,dark?f.earth:f.stone);
  for(let j=0;j<nz;j++){
    const offset=(j%2)*dx*.21;
    const breaks=[0,...Array.from({length:nx-1},(_,i)=>(i+1)*dx+offset+(r()-.5)*dx*.16),w];
    for(let i=0;i<nx;i++){
      const sx=breaks[i+1]-breaks[i],a=x-w/2+breaks[i]+sx*.5;
      const p:P=[a,top-.119-r()*.021,z-d/2+dz*(j+.5)];
      f.block(p,[Math.max(.016,sx-.021),.225,Math.max(.016,dz-.027)],(dark?soil:cool)[r()*(dark?soil.length:cool.length)|0],(r()-.5)*.012,0,0,dark?f.earth:f.stone);
      // Sparse embedded chips add a shallow construction layer without changing the route.
      if(!dark&&sx>.34&&dz>.32&&r()<.18){
        const u=(r()-.5)*sx*.68,v=(r()-.5)*dz*.66,k=.07+r()*.11;
        f.rock([p[0]+u,top+.005,p[2]+v],[k,.021+r()*.035,k*.71],cool[(i+j+1)%cool.length],r()*Math.PI);
      }
      if(!dark&&r()<.22){
        const c=moss[r()*moss.length|0];
        for(let n=0;n<5;n++){
          const u=(r()-.48)*sx*.62,v=(r()-.5)*dz*.8;
          f.add(f.box,f.leaf,[p[0]+u,top+.009+r()*.01,p[2]+v],[.13+r()*.12,.026,.07+r()*.08],c,r()*Math.PI,0,0,false);
        }
      }
    }
  }
}

export function pillar(f:Fabrication,x:number,y:number,z:number,w:number,h:number,seed:number,yaw=0) {
  const r=random(seed),first=h*.078,dash=h*.073, n=Math.max(4,Math.round(h/.5)),d=(h-first*2)/n;
  // A recessed masonry core closes the erosion joints and supports the capital.
  f.add(f.box,f.stone,[x,y+h*.49,z],[w*.56,h*.98,w*.56],'#4c514b',yaw);
  f.block([x,y+first*.28,z],[w*1.06,first*.56,w*1.06],'#514e56',yaw);
  f.block([x,y+first*.8,z],[w*.93,first*.55,w*.93],'#9e9385',yaw);
  for(let i=0;i<n;i++){
    const yy=y+first+d*(i+.5),ww=(.70+(n-i)/n*.11)*w;
    f.block([x+(r()-.5)*.037,yy,z+(r()-.5)*.037],[ww,d*.976,ww],cool[(r()*cool.length)|0],yaw+(r()-.5)*.055);
    if(i%3===1){
      f.block([x,yy,z],[ww*1.07,.12,ww*1.07],'#635d64',yaw);
      for(let s of [-1,1]){
        f.block([x+s*(ww*.49),yy-h*.022,z],[.065,d*.46,ww*.27],'#958a7b',yaw);
        f.block([x,yy-h*.022,z+s*(ww*.48)],[ww*.27,d*.46,.065],'#9d9180',yaw);
      }
    }
  }
  for(let [i,a] of [1.02,1.23,1.36].entries())f.block([x,y+h+(i-1)*dash*.39,z],[w*a,dash*.42,w*a],cool[(i+3)%cool.length],yaw);
}

function wedge(r:number,a:number,b:number,t:number,d:number,chipped=false) {
  const s=new T.Shape();
  s.moveTo(r*Math.cos(a),r*Math.sin(a));s.absarc(0,0,r,a,b,false);
  s.lineTo((r+t)*Math.cos(b),(r+t)*Math.sin(b));
  if(chipped){
    const p=(k:number,v:number)=>[(r+t-v)*Math.cos(a+(b-a)*k),(r+t-v)*Math.sin(a+(b-a)*k)] as const;
    s.lineTo(...p(.71,.018));s.lineTo(...p(.58,Math.min(.145,t*.27)));
    s.lineTo(...p(.36,Math.min(.095,t*.20)));s.lineTo(...p(.20,.006));s.lineTo(...p(0,0));
  }else s.absarc(0,0,r+t,b,a,true);
  s.closePath();
  return new T.ExtrudeGeometry(s,{steps:1,depth:d,bevelEnabled:true,bevelSize:.024,bevelThickness:.024,bevelSegments:1,curveSegments:2});
}

export function arch(f:Fabrication,center:P, radius:number,rise:number,depth:number,yaw:number,seed:number, count=16,
                     ornate=true, incomplete=false) {
  const [x,y,z]=center,C=Math.cos(yaw),S=Math.sin(yaw),R=random(seed);
  const P=(u:number,v:number,w:number):P=>[x+C*u+S*w,y+v,z-S*u+C*w];
  const parts:T.BufferGeometry[]=[];
  function place(part:T.BufferGeometry,origin:P,color:Tint){
    part.scale(1,rise/radius,1);part.rotateY(yaw);part.translate(...origin);
    const arr = new Float32Array(part.attributes.position.count*3),c=new T.Color(color);
    for(let j=0;j<arr.length;j+=3)c.toArray(arr,j);
    part.setAttribute('color',new T.Float32BufferAttribute(arr,3));parts.push(part);
  }
  for(let i=0;i<count;i++){
    if(incomplete&&i>=count*.50&&i<=count*.79)continue;
    const a=i*Math.PI/count+.004,b=(i+1)*Math.PI/count-.005;
    place(wedge(radius-.24,a,b,.55+R()*.11,depth,i%5===1||i%7===4),P(0,0,-depth*.5),cool[R()*cool.length|0]);
    if(!ornate)continue;
    for(let side of [-1,1]){
      const r=radius-.36+(i%2)*.034;
      place(wedge(r,a,b,.14+R()*.022,.14),P(0,0,side*(depth*.5+.031)),side===1?'#a2988d':'#948486');
    }
  }
  const mesh=f.object(mergeGeometries(parts), f.voussoirs,[0,0,0]);mesh.name='Measured voussoir arch';
  parts.forEach(g=>g.dispose());
  // Capitals and a two-sided crown stone articulate the arch curvature.
  if(!incomplete) f.block(P(0,rise+(.55*rise/radius)*.28,0),[.55,.57,depth*1.35],'#a89a88',yaw);
}

export function glyph(f:Fabrication,anchor:P,yaw:number,color:Tint){
  const [x,y,z]=anchor,C=Math.cos(yaw),S=Math.sin(yaw),R=.55;
  for(let j=0;j<4;j++){
    const theta=(j+.5)*Math.PI*.5, u=R*Math.cos(theta),v=R*Math.sin(theta);
    f.glowBox([x+C*u,y+v,z-S*u],[.037,.776,.038],color,yaw,theta);
  }
}

export function lantern(f:Fabrication,anchor:P,size=1) {
  const [x,y,z]=anchor,h=.64*size,w=.28*size;
  f.block([x,y+.06*size,z],[w*1.42,.138*size,w*1.42],'#573f3f');
  f.add(f.box,f.metal,[x,y+.185*size,z],[w*1.2,.12*size,w*1.2],0x594b42);
  f.glowBox([x,y+.37*size,z],[w*.75,h*.48,w*.75],0xffbb52);
  f.glowBox([x,y+.37*size,z],[w*.58,h*.56,w*.58],0xffd16f,Math.PI/4);
  for(let a of [-1,1])for(let b of [-1,1])f.add(f.box,f.metal,[x+a*w/2,y+.383*size,z+b*w/2],[.045*size,h*.60,.045*size],0x4c392d);
  f.add(f.blocks,f.metal,[x,y+h*.937,z],[w*1.42,.132*size,w*1.42],0x5d4636);
  f.add(f.nugget,f.metal,[x,y+h*1.07,z],[w*.54,h*.19,w*.54],0x7d5b3e);
}

export function perch(f:Fabrication,anchor:P,size:number) {
  const [x,y,z]=anchor;
  for(let i=0;i<3;i++)f.block([x,y+.071+(.126*i)*size,z],[(.86-i*.11)*size,.15*size,(.86-i*.11)*size],cool[i]);
  lantern(f,[x,y+.38*size,z],size*.85);
}

export function cityPlinth(f:Fabrication,anchor:P) {
  const [x,y,z]=anchor; // Deck centre, at surface level.
  const top=1.06;
  const layers:Array<[number,number,number,Tint]>=[
    [.14,1.66,1.12,'#4f445e'],[.27,1.5,1.02,'#625969'],
    [.86,1.66,1.12,'#706075'],[.94,1.75,1.19,'#968779'],[top-.044,1.63,1.073,'#4a4765']
  ];
  for(const [h,w,d,col] of layers){
    const g=new T.CylinderGeometry(1,1.015,.116,12);g.rotateY(Math.PI/12);
    f.add(g,f.stone,[x,y+h,z],[w,1,d],col);
  }
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,p=.99*Math.cos(a),q=.68*Math.sin(a);
    f.block([x+p,y+.54,z+q],[.32,.56,.31],cool[i%cool.length],-a);
    f.glowBox([x+1.632*Math.cos(a),y+.961,z+1.12*Math.sin(a)],[.07,.039,.07],0xa66df7,-a);
  }
  f.glowBox([x,y+.545,z+1.01],[.084,.44,.04],0xd2a6ff);
}

