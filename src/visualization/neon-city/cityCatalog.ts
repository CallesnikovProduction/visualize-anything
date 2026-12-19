/** Semantic, axis-aligned design voxels shared by the 2D studio and world model. */
export type NeonMaterial='stone'|'side'|'edge'|'glass'|'light'|'water'|'green'|'metal'
export interface NeonBlock {
  /** Bottom-centre in the XZ plane, vertical base y. */
  readonly x:number; readonly y:number; readonly z:number
  readonly w:number; readonly h:number; readonly d:number
  readonly material:NeonMaterial
}
export type NeonCategory='house'|'tower'|'home'|'landscape'
export interface NeonAsset {
  readonly id:string
  readonly label:string
  readonly category:NeonCategory
  readonly footprint:readonly [width:number,depth:number]
  readonly floors:number
  readonly blocks:readonly NeonBlock[]
}
export const neonPalettes={
  violet:{stone:'#443c62',side:'#382855',edge:'#bb81fb',glass:'#433168',light:'#ead4ff',water:'#21cbe4',green:'#607e67',metal:'#61637d'},
  cyan:{stone:'#394f62',side:'#1e384f',edge:'#62dff0',glass:'#184e66',light:'#bdf9fd',water:'#31ddf0',green:'#607e67',metal:'#536877'},
  magenta:{stone:'#553957',side:'#442641',edge:'#eb7ac6',glass:'#693154',light:'#ffd0ed',water:'#39d5e0',green:'#607e67',metal:'#69506f'},
  amber:{stone:'#544151',side:'#4f303b',edge:'#f5ad69',glass:'#724049',light:'#ffe3a7',water:'#39d8de',green:'#697d5a',metal:'#775d62'},
} as const
export function neonBlockColor(palette:string,material:NeonMaterial):string{
  return (Object.hasOwn(neonPalettes,palette)?neonPalettes[palette as keyof typeof neonPalettes]:neonPalettes.violet)[material]
}

type Tier=readonly [w:number,h:number,d:number,x?:number,z?:number]
type Roof='needle'|'slab'|'stepped'|'saw'|'beacon'|'garden'|'twin'|'deck'|'gable'
interface Design {
  readonly label:string; readonly tier:readonly Tier[]; readonly roof:Roof
  readonly trim:'band'|'pillar'|'panel'|'stagger'; readonly seed:number
  readonly wing?:readonly [x:number,z:number,w:number,h:number,d:number]
}
const voxel=(x:number,y:number,z:number,w:number,h:number,d:number,material:NeonMaterial):NeonBlock=>({x,y,z,w,h,d,material})
function entry(id:string,category:NeonCategory,footprint:NeonAsset['footprint'],floors:number,label:string,blocks:NeonBlock[]):NeonAsset{
  return {id,category,footprint,floors,label,blocks}
}

/** Four architectural families produce true silhouettes, not alternate window textures. */
function architecture(id:string,category:NeonCategory,footprint:NeonAsset['footprint'],floors:number,design:Design):NeonAsset{
  const {tier,roof,trim,seed,wing}=design, b:NeonBlock[]=[]
  const add=(...args:Parameters<typeof voxel>)=>b.push(voxel(...args))
  const [fw,fd]=footprint
  const windows=(x:number,y:number,z:number,w:number,h:number,d:number,index:number)=>{
    const rows=Math.floor(h/.29), across=Math.max(2,Math.min(5,Math.round(w/.32))), deep=Math.max(2,Math.min(5,Math.round(d/.31)))
    const spacing=.29, base=y+Math.max(.15,(h-rows*spacing)*.5)
    for(let n=0;n<rows;n++){
      const yy=base+n*spacing, lens=trim==='panel'?.17:.11
      for(let j=0;j<across;j++){
        if((j+seed+n*13+index*5)%9===3)continue
        const local=(j+.75)/(across+.5)-.5
        const pixel=(n*31+j*17+seed*3)%11
        const m:NeonMaterial=pixel<3?'glass':pixel<8?'edge':'light'
        add(x+local*w*.94,yy,z+d*.500+.015,lens,.12,.021,m)
        if((j+n+seed)%3!==0)add(x-local*w*.94,yy,z-d*.500-.015,lens,.12,.021,pixel%3?'glass':'edge')
      }
      for(let j=0;j<deep;j++){
        if((j+n*17+seed)%9===6)continue
        const local=(j+.65)/(deep+.3)-.5
        const m:NeonMaterial=(n*13+j*23+seed)%7<3?'edge':(n+j)%3?'glass':'light'
        add(x+w*.5+.015,yy,z+local*d*.94,.021,.12,lens,m)
        if((j+n*5)%4!==2)add(x-w*.5-.015,yy,z-local*d*.94,.021,.12,lens,m==='light'?'edge':m)
      }
    }
  }
  add(0,0,0,fw*.75,.10,fd*.75,'stone')
  add(0,.10,0,fw*.64,.075,fd*.63,'metal')
  let y=.175, last:Tier=tier[0]
  tier.forEach((s,i)=>{
    const [w,h,d,x=0,z=0]=s
    add(x,y,z,w,h,d,'side')
    windows(x,y,z,w,h,d,i)
    if(i===0){
      add(x,y,z+d*.50+.027,Math.min(.31,w*.40),.24,.037,'glass')
      add(x,y+.24,z+d*.50+.045,Math.min(.36,w*.50),.048,.072,'light')
    }
    if(trim==='pillar'||trim==='panel'){
      for(const sx of [-1,1])for(const sz of [-1,1])
        add(x+sx*(w*.5-.017),y+.025,z+sz*(d*.5-.017),.07,h-.05,.06,i%2?'edge':'metal')
    } else if(trim==='band'){
      add(x,y+h*.61,z,w+.055,.057,d+.055,'edge')
    }
    add(x,y+h-.056,z,w+.092,.056,d+.089,'metal')
    if((i+seed)%3!==1) add(x,y+h-.014,z,w+.102,.028,d+.095,'edge')
    y+=h;last=s
  })
  const [w,_h,d,x=0,z=0]=last
  if(wing){
    const [ex,ez,ew,eh,ed]=wing
    add(ex,.12,ez,ew,eh,ed,'stone')
    windows(ex,.12,ez,ew,eh,ed,5)
    add(ex,eh+.12,ez,ew+.058,.13,ed+.052,'metal')
    add(ex,eh+.246,ez,ew*.66,.031,ed*.69,'edge')
  }
  if(roof==='needle'){
    add(x,y,z,w*.63,.21,d*.64,'metal');add(x,y+.21,z,w*.44,.19,d*.43,'edge')
    add(x,y+.40,z,.075,.39,.075,'metal');add(x,y+.77,z,.065,.09,.065,'light')
  }else if(roof==='beacon'){
    add(x,y,z,w*.73,.16,d*.73,'glass');add(x,y+.16,z,w*.45,.09,d*.43,'light')
    add(x+w*.19,y+.25,z,.046,.33,.046,'edge')
  }else if(roof==='twin'){
    for(const a of [-1,1]){
      add(x+a*w*.22,y,z,w*.28,.23+a*.12,d*.62,'metal')
      add(x+a*w*.22,y+.23+a*.12,z,w*.25,.051,d*.54,'edge')
      add(x+a*w*.22,y+.28+a*.12,z,.046,.23,.046,'light')
    }
  }else if(roof==='saw'){
    for(let j=0;j<3;j++){
      const a=j-1,h=.10+j*.076
      add(x+a*w*.30,y,z,w*.25,h,d*.86,'metal')
      add(x+a*w*.30,y+h,z,w*.20,.030,d*.77,j%2?'light':'edge')
    }
  }else if(roof==='garden'){
    add(x,y,z,w*.80,.045,d*.79,'green')
    for(let j=0;j<3;j++)add(x+(j-1)*w*.22,y+.04,z+(j%2-.5)*d*.39,.13,.16+j%2*.055,.13,'green')
    add(x-w*.32,y+.03,z-d*.29,.064,.26,.064,'edge')
  }else if(roof==='deck'){
    add(x,y,z,w*.84,.059,d*.84,'glass')
    add(x-w*.30,y+.06,z,.045,.095,d*.74,'edge');add(x+w*.30,y+.06,z,.045,.095,d*.74,'edge')
    add(x,y+.058,z-d*.31,w*.62,.061,.035,'edge')
  }else if(roof==='stepped'||roof==='gable'){
    for(let j=0;j<4;j++)add(x,y+j*.078,z,w*(1-j*.17),.083,roof==='gable'?d: d*(1-j*.14),j===3?'edge':'stone')
  }else{
    add(x,y,z,w+.095,.095,d+.09,'metal')
    add(x-w*.16,y+.095,z+d*.14,w*.38,.10,d*.24,'glass')
  }
  return entry(id,category,footprint,floors,design.label,b)
}
const towers:readonly Design[]=[
  {label:'Северный шпиль',tier:[[1.63,2.38,1.56],[1.28,1.05,1.26],[.86,.75,.91],[.54,.48,.56]],roof:'needle',trim:'pillar',seed:19},
  {label:'Врата прилива',tier:[[1.48,1.16,1.57],[1.12,2.83,1.12,-.17,.20],[.81,.49,.79,-.17,.20]],wing:[.60,-.48,.65,2.75,.65],roof:'twin',trim:'stagger',seed:22},
  {label:'Башня Меридиана',tier:[[1.76,.66,1.63],[1.30,2.88,.96],[.90,1.10,.74,.15]],roof:'beacon',trim:'band',seed:12},
  {label:'Стеклянный клин',tier:[[1.55,1.11,1.28],[1.30,1.39,1.10,.17,-.16],[.99,1.23,.86,.27,-.28],[.62,.65,.65,.39,-.31]],roof:'deck',trim:'panel',seed:27},
  {label:'Каскад Астры',tier:[[1.68,1.23,1.58],[1.37,1.13,1.35],[1.10,1.03,1.04],[.79,.54,.73]],roof:'garden',trim:'band',seed:31},
  {label:'Кобальтовый маяк',tier:[[1.18,3.54,1.18],[1.54,.46,1.50],[.96,.29,.88]],roof:'needle',trim:'panel',seed:35},
  {label:'Надземный вокзал',tier:[[1.75,1.29,1.09],[1.48,1.95,.81,-.12],[1.63,.37,1.14]],wing:[-.2,.56,1.2,.72,.48],roof:'saw',trim:'stagger',seed:41},
  {label:'Соты рассвета',tier:[[1.66,1.44,1.46],[1.43,1.32,1.26],[1.55,.54,1.38],[.71,.62,.68]],roof:'twin',trim:'pillar',seed:47},
  {label:'Шлюз звёзд',tier:[[1.78,.74,1.57],[1.16,2.63,1.15,.22,-.09],[1.37,.34,1.19,.10]],wing:[-.62,.22,.46,1.88,.77],roof:'beacon',trim:'stagger',seed:52},
  {label:'Сад зенита',tier:[[1.77,.52,1.75],[1.38,1.82,1.25,-.14],[1.58,.44,1.4],[.88,1.02,.91,.20]],roof:'garden',trim:'panel',seed:62},
]
const houses:readonly Design[]=[
  {label:'Палата тумана',tier:[[1.39,1.43,1.17],[.91,.54,.82]],roof:'deck',trim:'panel',seed:6},
  {label:'Лунное бюро',tier:[[1.45,.78,1.03],[1.25,.78,.85,.13,-.17]],roof:'slab',trim:'band',seed:7},
  {label:'Обсерватория',tier:[[1.27,1.31,1.24],[.69,.34,.63,.03,.18]],roof:'beacon',trim:'pillar',seed:9},
  {label:'Атласовый дом',tier:[[1.38,1.23,.96]],wing:[.35,.59,.65,.62,.50],roof:'gable',trim:'panel',seed:10},
  {label:'Городской архив',tier:[[1.55,1.12,1.32],[1.34,.34,1.14]],roof:'saw',trim:'pillar',seed:11},
  {label:'Бюро горизонта',tier:[[1.25,1.68,1.10],[1.47,.24,1.23]],roof:'twin',trim:'band',seed:13},
  {label:'Тихий павильон',tier:[[1.45,.82,1.30],[1.21,.34,.96]],roof:'garden',trim:'stagger',seed:14},
  {label:'Портовые ворота',tier:[[1.52,.68,1.22],[.88,1.06,1.06,-.22]],wing:[.52,-.30,.42,1.21,.62],roof:'slab',trim:'panel',seed:16},
  {label:'Школа ветра',tier:[[1.49,1.02,1.31]],wing:[-.50,.48,.53,.73,.60],roof:'saw',trim:'stagger',seed:18},
  {label:'Террасы Оникса',tier:[[1.63,.96,1.34],[1.24,.46,1.06,.12],[.73,.34,.77,.24]],roof:'garden',trim:'band',seed:21},
  {label:'Ступенчатый форум',tier:[[1.26,1.19,1.51],[1.09,.52,.73,0,-.38]],roof:'stepped',trim:'stagger',seed:23},
  {label:'Мастерская Зари',tier:[[1.46,.92,1.30],[.96,.70,.85,-.22,.16]],wing:[.50,.36,.44,.55,.49],roof:'needle',trim:'panel',seed:25},
  {label:'Дом трёх огней',tier:[[1.45,1.32,1.15]],roof:'twin',trim:'pillar',seed:28},
  {label:'Речной таможенный пост',tier:[[1.33,.68,1.38],[1.45,.39,.98],[.69,.64,.65,.38]],roof:'beacon',trim:'stagger',seed:30},
  {label:'Сигнальная станция',tier:[[1.12,1.60,1.27],[.78,.36,1.05]],wing:[-.63,-.11,.57,.53,.65],roof:'deck',trim:'pillar',seed:33},
]
const homes:readonly Design[]=[
  {label:'Дом лестника',tier:[[.75,.59,.72]],roof:'gable',trim:'panel',seed:3},
  {label:'Садовая будка',tier:[[.76,.47,.74]],roof:'garden',trim:'stagger',seed:4},
  {label:'Каменный флигель',tier:[[.66,.61,.56],[.56,.23,.52]],roof:'slab',trim:'pillar',seed:6},
  {label:'Будка сигнальщика',tier:[[.65,.42,.71],[.53,.28,.52,.08,.08]],roof:'beacon',trim:'stagger',seed:8},
  {label:'Нижний киоск',tier:[[.81,.42,.60]],wing:[-.27,.24,.31,.29,.27],roof:'deck',trim:'band',seed:11},
  {label:'Лодочный сарай',tier:[[.67,.51,.80]],roof:'saw',trim:'panel',seed:15},
  {label:'Дом с мезонином',tier:[[.78,.42,.68],[.46,.26,.52,.14]],roof:'gable',trim:'stagger',seed:18},
  {label:'Сторожка воды',tier:[[.73,.48,.74]],wing:[.30,-.24,.27,.39,.30],roof:'twin',trim:'pillar',seed:21},
  {label:'Лесной приют',tier:[[.76,.55,.63],[.58,.25,.49,-.05,-.10]],roof:'stepped',trim:'band',seed:26},
  {label:'Малая станция',tier:[[.65,.62,.66]],wing:[-.26,.22,.27,.25,.31],roof:'needle',trim:'panel',seed:27},
]
function landscape(id:string,label:string,footprint:NeonAsset['footprint'],blocks:NeonBlock[]):NeonAsset{
  return entry(id,'landscape',footprint,1,label,blocks)
}
const parks:NeonAsset[]=[
  landscape('well','Колодец',[1,1],[
    voxel(0,0,0,.81,.11,.80,'stone'),voxel(0,.11,0,.52,.048,.52,'water'),
    ...[-1,1].flatMap(s=>[voxel(s*.30,.11,0,.13,.20,.71,'metal'),voxel(0,.11,s*.30,.47,.20,.13,'metal'),
      voxel(s*.25,.31,0,.070,.41,.068,'side'),voxel(s*.26,.70,0,.34,.068,.40,'stone')]),
    voxel(0,.73,0,.64,.082,.45,'edge'),voxel(0,.43,0,.095,.15,.095,'metal'),
  ]),
  landscape('pond','Пруд',[2,1],[
    voxel(0,0,0,1.51,.10,.76,'stone'),voxel(0,.10,0,1.43,.055,.67,'water'),
    ...[-1,1].flatMap(s=>[voxel(0,.11,s*.34,1.51,.080,.067,'metal'),voxel(s*.73,.11,0,.06,.080,.65,'metal')]),
    voxel(.44,.16,.17,.23,.037,.14,'green'),voxel(-.38,.16,-.16,.19,.037,.17,'green'),
    voxel(-.40,.17,-.17,.046,.051,.041,'light'),voxel(.18,.16,-.14,.28,.018,.036,'edge'),
  ]),
  landscape('tree','Дерево',[1,1],[
    voxel(0,0,0,.57,.08,.62,'green'),voxel(-.02,.08,.03,.14,.53,.14,'metal'),
    voxel(-.12,.33,.02,.30,.15,.13,'metal'),voxel(.19,.42,-.14,.33,.18,.18,'green'),
    voxel(-.17,.48,.13,.51,.24,.46,'green'),voxel(.10,.56,-.11,.62,.25,.52,'green'),
    voxel(-.09,.75,.10,.40,.22,.42,'green'),voxel(.06,.91,-.06,.27,.095,.26,'green'),
    voxel(-.32,.62,.28,.07,.07,.069,'light'),voxel(.23,.77,.05,.062,.060,.060,'edge'),
  ]),
  landscape('lantern','Фонарь',[1,1],[
    voxel(0,0,0,.42,.10,.42,'stone'),voxel(0,.10,0,.25,.068,.24,'metal'),
    voxel(0,.168,0,.085,.43,.087,'side'),voxel(0,.60,0,.28,.082,.27,'metal'),
    voxel(0,.68,0,.19,.19,.19,'light'),
    ...[-1,1].flatMap(x=>[-1,1].map(z=>voxel(x*.096,.68,z*.096,.036,.19,.037,'metal'))),
    voxel(0,.87,0,.32,.073,.33,'metal'),voxel(0,.944,0,.18,.057,.18,'edge'),
  ]),
]
const construct=(family:readonly Design[],category:Exclude<NeonCategory,'landscape'>,dims:NeonAsset['footprint'],floors:number)=>
  family.map((d,i)=>architecture(category+'-'+String(i+1).padStart(2,'0'),category,dims,floors,d))
export const neonCatalog:readonly NeonAsset[]=[
  ...construct(houses,'house',[2,2],4),
  ...construct(towers,'tower',[2,2],8),
  ...construct(homes,'home',[1,1],2),
  ...parks,
]
const catalogById=new Map(neonCatalog.map(r=>[r.id,r]))
export const neonAsset=(id:string)=>catalogById.get(id)

export interface NeonPlacement {
  readonly width:number;readonly depth:number;readonly floors:number;readonly orientation:0|1|2|3
}
/** Fit the native envelope into the unrotated lot, then rotate axes around its centre. */
export function placeNeonBlocks(id:string,lot:NeonPlacement):readonly NeonBlock[]{
  const asset=neonAsset(id)
  if(!asset)return []
  const w=lot.width/asset.footprint[0],d=lot.depth/asset.footprint[1]
  const h=asset.category==='landscape'?1:(.60+.40*lot.floors/asset.floors)
  return asset.blocks.map(b=>{
    const x=b.x*w,z=b.z*d,odd=lot.orientation%2===1
    const [qx,qz]=lot.orientation===1?[z,-x]:lot.orientation===2?[-x,-z]:lot.orientation===3?[-z,x]:[x,z]
    return voxel(qx,b.y*h,qz,odd?b.d*d:b.w*w,b.h*h,odd?b.w*w:b.d*d,b.material)
  })
}
