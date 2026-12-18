import type { MapCategory } from '../../minimap/contracts'

const glyphs: Readonly<Record<MapCategory, readonly string[]>> = {
  altar: ['...X...', '..XXX..', '...X...', '.XXXXX.', '...X...', '..XXX..', '.XXXXX.'],
  station: ['...X...', '..X.X..', '.X.X.X.', 'X.XXX.X', '.X.X.X.', '..X.X..', '...X...'],
  portal: ['..XXX..', '.XX.XX.', 'XX...XX', 'XX.X.XX', 'XX...XX', 'XX...XX', '.X...X.'],
  spawn: ['...X...', '..XXX..', '.XXXXX.', 'XX.X.XX', '...X...', '...X...', '..XXX..'],
  landmark: ['.X...X.', '.XXXXX.', '.X.X.X.', '.X.X.X.', '.XXXXX.', '.X...X.', 'XXXXXXX'],
  interactive: ['..XXX..', '.X...X.', '...XX..', '...X...', '.......', '...X...', '.......'],
  transition: ['.......', '.X...X.', 'XX.X.XX', '.XXXXX.', 'XX.X.XX', '.X...X.', '.......'],
  custom: ['.XXXXX.', '.XX.XX.', '.X...X.', '.XX.XX.', '..XXX..', '...X...', '...X...'],
  target: ['...X...', '..XXX..', '.X...X.', 'XX.X.XX', '.X...X.', '..XXX..', '...X...'],
}

const cues: Readonly<Record<MapCategory, string>> = {
  altar: '#f0d4ac', station: '#c0a1ff', portal: '#76ffed', spawn: '#f4e4ca',
  landmark: '#e8e8de', interactive: '#a1efe4', transition: '#c7e5db',
  custom: '#f4b782', target: '#fff',
}

/** Draw one semantic icon at integer map texels; all paths share one outline. */
export function mapGlyph(ctx:CanvasRenderingContext2D,kind:MapCategory,x:number,y:number,scale=1):void {
  const rows=glyphs[kind],left=Math.round(x-3.5*scale),top=Math.round(y-3.5*scale)
  for (const outline of [true,false]) {
    ctx.fillStyle=outline?'#07181d':cues[kind]
    for(let row=0;row<7;row++)for(let col=0;col<7;col++)if(rows[row][col]==='X'){
      const pad=outline?1:0
      ctx.fillRect(left+col*scale-pad,top+row*scale-pad,scale+pad*2,scale+pad*2)
    }
  }
}
