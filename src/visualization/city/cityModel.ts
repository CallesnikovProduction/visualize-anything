export interface DemoBuilding {
  readonly id:string
  readonly label:string
  readonly kind:'core'|'observability'|'process'|'storage'
  readonly x:number
  readonly z:number
  readonly width:number
  readonly height:number
}
export interface DemoLink { readonly from:string; readonly to:string }
export const DEMO_BUILDINGS: readonly DemoBuilding[] = [
  {id:'core',label:'Core',kind:'core',x:.025,z:-.16,width:.27,height:1.32},
  {id:'workers',label:'Workers',kind:'process',x:.47,z:-.395,width:.17,height:.91},
  {id:'gateway',label:'Gateway',kind:'process',x:-.38,z:-.31,width:.18,height:.85},
  {id:'jobs',label:'Jobs',kind:'process',x:.47,z:.155,width:.14,height:.62},
  {id:'metrics',label:'Metrics',kind:'observability',x:-.64,z:.11,width:.13,height:.64},
  {id:'logs',label:'Logs',kind:'observability',x:.83,z:.123,width:.14,height:.66},
  {id:'traces',label:'Traces',kind:'observability',x:-.87,z:-.32,width:.12,height:.59},
  {id:'index',label:'Index',kind:'storage',x:.77,z:-.36,width:.13,height:.62},
  {id:'cache',label:'Cache',kind:'storage',x:-.88,z:.42,width:.13,height:.29},
  {id:'archive',label:'Archive',kind:'storage',x:-.36,z:.45,width:.15,height:.41},
  {id:'store',label:'Object Store',kind:'storage',x:.53,z:.47,width:.13,height:.38},
  {id:'queue',label:'Queue',kind:'process',x:.01,z:.47,width:.17,height:.67},
  {id:'router',label:'Routing',kind:'process',x:-.40,z:-.666,width:.129,height:.51},
  {id:'policy',label:'Policy',kind:'process',x:.08,z:-.619,width:.14,height:.37},
  {id:'export',label:'Exporter',kind:'observability',x:1.04,z:-.19,width:.14,height:.47},
  {id:'registry',label:'Registry',kind:'storage',x:-.98,z:-.030,width:.15,height:.38},
];
export const DEMO_LINKS: readonly DemoLink[]=DEMO_BUILDINGS.filter(b=>b.id!=='core').map(b=>({from:'core',to:b.id}));

