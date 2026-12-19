import { chromium } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const target=process.argv[2]
if(!target) throw new Error('Usage: node rasterize-svg.mjs <private staging directory>')
await mkdir(target,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--disable-dev-shm-usage','--disable-gpu']})
try {
  for(const [kind,width,height] of [['distance',704,452],['card',320,180]]){
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
    for(const theme of ['day','twilight','night']){
      const stem=theme+'-'+kind
      const svg=await readFile(new URL(stem+'.svg',import.meta.url),'utf8')
      await page.setContent('<style>html,body{margin:0;overflow:hidden;background:transparent}svg{display:block}</style>'+svg)
      await page.screenshot({omitBackground:true,path:resolve(target,stem+'.png')})
    }
    await page.close()
  }
} finally { await browser.close() }
