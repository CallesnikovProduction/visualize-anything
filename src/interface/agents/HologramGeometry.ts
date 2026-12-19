import type { AgentId } from './HologramPreferences.ts'

type Vec = readonly [x: number, y: number, z: number]
interface Mesh { vertices: readonly Vec[]; faces: readonly number[][]; accents?: readonly Vec[][] }
const box: Mesh = {
  vertices: [[-.65,.70,.65],[.65,.70,.65],[.65,-.70,.65],[-.65,-.70,.65],[-.65,.70,-.65],[.65,.70,-.65],[.65,-.70,-.65],[-.65,-.70,-.65]],
  faces: [[0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[0,3,7,4],[1,5,6,2]],
  accents: [[[-.40,.43,.66],[0,.16,.66],[.40,.43,.66]],[[0,.16,.66],[0,-.39,.66]]],
}
const navigation: Mesh = {
  vertices: [[0,1.08,0],[-.82,0,0],[0,0,.82],[.82,0,0],[0,0,-.82],[0,-.95,0]],
  faces: [[0,1,2],[0,2,3],[0,3,4],[0,4,1],[5,2,1],[5,3,2],[5,4,3],[5,1,4]],
  accents: [[[0,1.08,0],[0,0,.85],[0,-.95,0]], [[-.82,0,0],[0,0,.85],[.82,0,0]]],
}
const ring = (levels: number[]): Vec[] => levels.flatMap(y => Array.from({length:6}, (_, i) => {
  const phase = i * Math.PI / 3
  return [Math.sin(phase)*.72,y,Math.cos(phase)*.72] as const
}))
const analysis: Mesh = {
  vertices: ring([.59,-.60]),
  faces: [[0,1,2,3,4,5],[6,11,10,9,8,7],...Array.from({length:6},(_,i) => [i,(i+1)%6,(i+1)%6+6,i+6])],
  accents: [
    [[0,.61,.73],[.31,.10,.55],[0,-.59,.73],[-.31,-.10,.55],[0,.61,.73]],
    [[-.63,.46,.39],[.63,-.43,.39]],
  ],
}
const crest: readonly [number, number][] = [[0,.98],[.68,.66],[.62,-.22],[.36,-.62],[0,-.90],[-.36,-.62],[-.62,-.22],[-.68,.66]]
const verification: Mesh = {
  vertices: [.34,-.34].flatMap(z => crest.map(([x,y]): Vec => [x,y,z])),
  faces: [[0,1,2,3,4,5,6,7],[15,14,13,12,11,10,9,8],...Array.from({length:8},(_,i) => [i,(i+1)%8,(i+1)%8+8,i+8])],
  accents: [[[-.31,.03,.35],[-.075,-.25,.35],[.37,.33,.35]]],
}
interface Part {
  mesh: Mesh
  tone: 'core' | 'trim' | 'plinth'
  center: Vec
  size: Vec
}

const profile = (levels: readonly (readonly [y: number, radius: number])[], sides: number, phase = 0): Mesh => {
  const vertices = levels.flatMap(([y,radius]) => Array.from({length:sides}, (_,i): Vec => {
    const angle = phase+2*Math.PI*i/sides
    return [Math.sin(angle)*radius,y,Math.cos(angle)*radius]
  }))
  const row=Array.from({length:sides},(_,i)=>i)
  const faces = [row.slice().reverse(), row.map(i=>i+(levels.length-1)*sides)]
  for(let level=0;level<levels.length-1;level++){
    const from=level*sides, to=from+sides
    for(const i of row){
      const next=(i+1)%sides
      faces.push([from+i,from+next,to+next,to+i])
    }
  }
  return {vertices,faces}
}
const spindle = profile([[-1,.28],[-.5,1],[.5,1],[1,.28]],4,Math.PI/4)
const lens = profile([[-.95,.32],[-.55,1],[.55,1],[.95,.32]],6)
const mount = profile([[-1,.82],[-.61,1],[.49,1],[1,.70]],8,Math.PI/8)
const part = (mesh: Mesh, center: Vec, size: Vec, tone: Part['tone']='trim'): Part => ({mesh,center,size,tone})
const foot = (x:number,z:number):Part => part(spindle,[x,-1.13,z],[.16,.11,.16],'plinth')
const projector = [
  part(mount,[0,-1.22,0],[1.44,.115,1.44],'plinth'),
  part(mount,[0,-1.05,0],[1.20,.067,1.20],'plinth'),
  part(lens,[0,-.965,0],[.58,.045,.58]),
  foot(-.91,.56),foot(.91,.56),foot(0,-1.05),
]
const meshes: Readonly<Record<AgentId, readonly Part[]>> = {
  navigator:[
    part(navigation,[0,.15,0],[.81,.81,.81],'core'),
    part(lens,[0,-.76,0],[.42,.09,.42]),
    part(spindle,[-.95,.26,-.32],[.16,.48,.16]),
    part(spindle,[.98,.30,.39],[.14,.36,.15]),
    part(spindle,[0,.82,-.68],[.14,.18,.14]),
  ],
  analyst:[
    part(analysis,[0,.13,0],[.81,.85,.81],'core'),
    part(lens,[0,-.50,0],[.73,.11,.73]),
    part(lens,[0,.76,0],[.42,.10,.42]),
    part(spindle,[-.85,.03,.24],[.14,.38,.14]),
    part(spindle,[.85,.34,-.24],[.14,.42,.14]),
  ],
  maker:[
    part(box,[0,.08,0],[.77,.67,.67],'core'),
    part(mount,[0,-.47,0],[.67,.17,.67]),
    part(mount,[0,.60,0],[.57,.14,.57]),
    part(spindle,[.37,.91,-.16],[.09,.47,.09]),
    part(spindle,[-.79,.04,.32],[.20,.63,.24]),
    part(spindle,[.76,-.15,-.34],[.24,.49,.21]),
    part(spindle,[-.50,-.62,-.51],[.27,.14,.18]),
    part(spindle,[.50,-.62,.50],[.27,.14,.18]),
  ],
  reviewer:[
    part(verification,[0,.15,0],[.83,.77,1.05],'core'),
    part(mount,[0,-.66,0],[.78,.17,.78]),
    part(spindle,[-.80,-.08,-.24],[.17,.54,.22]),
    part(spindle,[.82,-.08,-.24],[.17,.54,.22]),
    part(spindle,[0,.90,-.43],[.38,.096,.22]),
  ],
}
const calibration: Readonly<Record<AgentId, readonly Vec[][]>> = {
  navigator:[
    [[-1.10,-.27,-.32],[-.95,-.13,-.32],[-.40,-.13,-.32],[0,.09,0]],
    [[0,.09,0],[.41,-.09,.39],[.98,-.09,.39],[1.09,.04,.39]],
    [[0,.80,-.03],[0,.82,-.68]],
  ],
  analyst:[
    [[-.80,-.54,.20],[-.98,-.29,.34],[-.98,.38,.34],[-.71,.59,.22]],
    [[.74,-.45,-.23],[.99,-.21,-.37],[.99,.63,-.37],[.67,.80,-.18]],
  ],
  maker:[
    [[-.80,-.54,.32],[-.65,-.66,.47],[.50,-.66,.50],[.78,-.47,.34]],
    [[-.74,.58,.33],[-.50,.77,.33],[.34,.77,.33],[.52,.62,.28]],
  ],
  reviewer:[
    [[-.83,.45,-.23],[-.93,.62,-.38],[-.44,.62,-.52],[0,.90,-.46]],
    [[.83,.45,-.23],[.93,.62,-.38],[.44,.62,-.52],[0,.90,-.46]],
  ],
}
const digits = (number: number): number => Math.round(number * 100) / 100
type Projected = {point:string; depth:number}
const transform=([x,y,z]:Vec,{center:c,size:s}:Part):Vec=>[c[0]+x*s[0],c[1]+y*s[1],c[2]+z*s[2]]

/** Project distinct artifacts and a stationary stepped emitter into a shared camera space. */
export function projectHologram(id: AgentId, yaw: number, zoom: number) {
  const angle = yaw * Math.PI / 180
  const cos = Math.cos(angle), sin = Math.sin(angle)
  // Magnify the suspended artifact, not its stationary emitter. Shift the optical
  // center slightly at close range to give the tall antenna enough headroom.
  const projection = (magnification:number, centerY:number) => ([x,y,z]:Vec):Projected => {
    const horizontal=x*cos+z*sin, radial=-x*sin+z*cos
    const vertical=.94*y-.342*radial, depth=.342*y+.94*radial
    const scale=68*magnification/(1-.13*depth)
    return { point:`${digits(180+horizontal*scale)},${digits(centerY-vertical*scale)}`, depth }
  }
  const project = projection(1+(zoom-1)*.86,124+Math.max(0,zoom-1)*61)
  const surfaces = (parts:readonly Part[], lens:(v:Vec)=>Projected) => parts.flatMap(item=>{
    const screen = item.mesh.vertices.map(v=>lens(transform(v,item)))
    return item.mesh.faces.map(face => {
      const projected = face.map(index => screen[index])
      return { points: projected.map(v => v.point).join(' '), depth: projected.reduce((sum,v) => sum+v.depth,0)/face.length, tone:item.tone }
    })
  }).sort((a,b) => a.depth-b.depth)
  const accents = meshes[id].flatMap(item=>(item.mesh.accents??[]).map(line=>line.map(v=>transform(v,item))))
  const projectLine=(line:readonly Vec[])=>line.map(project).map(p=>p.point).join(' ')
  return {faces:surfaces(meshes[id],project), emitter:surfaces(projector,projection(1,124)), accents:accents.map(projectLine), paths:calibration[id].map(projectLine)}
}
