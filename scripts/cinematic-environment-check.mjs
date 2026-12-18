import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [url='http://127.0.0.1:4173', stage='final', dir='test-results/cinematic-environment']=process.argv.slice(2)
const origin=new URL(url).origin, output=join(dir,stage)
await mkdir(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
const baseline=stage==='baseline'
const samples=[
  ['day-north','azimuth-0','daylight'],
  ['day-y90','azimuth-90','daylight'],
  ['day-y180','azimuth-180','daylight'],
  ['day-y270','azimuth-270','daylight'],
  ['water-24','water','daylight'],
  ['twilight-north','azimuth-0','twilight'],
  ...(baseline? [
    ['mapper-agx-day','azimuth-0','daylight',24,'agx'],
    ['mapper-agx-twilight','azimuth-0','twilight',24,'agx'],
  ]:[
    ['sunset-north','azimuth-0','sunset'],['night-north','azimuth-0','night'],
    ['water-25','water','daylight',25.25],
  ]),
]
try{
  const eyes=[],errors=[],remote=[]
  async function createPage(atmosphere,quality,{width,height}){
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'})
    page.on('pageerror',e=>errors.push(String(e)))
    page.on('console',e=>{if(e.type()==='error'&&!e.text().includes('favicon'))errors.push(e.text())})
    page.on('request',r=>{const q=new URL(r.url());if(/^https?:$/.test(q.protocol)&&q.origin!==origin)remote.push(q.href)})
    await page.addInitScript(settings=>{
      localStorage.setItem('visualize-anything.preferences.1',JSON.stringify(settings))
      let cb,id=0
      window.requestAnimationFrame=f=>{cb=f;return ++id}
      window.cancelAnimationFrame=token=>{if(token===id)cb=undefined}
      window.__stepScene=(t=performance.now())=>{const next=cb;cb=undefined;next?.(t)}
    },{atmosphere,quality})
    await page.goto(origin+'/?qa=1',{waitUntil:'domcontentloaded',timeout:60_000})
    await page.waitForFunction(()=>!!window.__visualizeQA,undefined,{polling:90,timeout:60_000})
    return page
  }
  const dimensions={width:1240,height:744}, quality='balanced'
  let page
  for(const [name,pose,atmosphere,t=24,mapper] of samples){
    if(baseline||!page){
      if(page)await page.close()
      page=await createPage(atmosphere,quality,dimensions)
    }
    const cdp=await page.context().newCDPSession(page)
    const rendered=await page.evaluate(({pose,t,mapper,atmosphere})=>{
      window.__visualizeQA.look?.(atmosphere)
      if(mapper)window.__visualizeQA.toneMapper(mapper)
      const pixels=window.__visualizeQA.capture(pose,t,false)
      document.querySelector('#hud').style.visibility='hidden'
      document.querySelector('#minimap-root').style.visibility='hidden'
      const snapshot=window.__visualizeQA.snapshot()
      return {ok:pixels.startsWith('data:image/png;base64,'),render:snapshot.renderer,mode:snapshot.atmosphere}
    },{pose,t,mapper,atmosphere})
    assert.ok(rendered.ok,name);assert.equal(rendered.mode,atmosphere)
    const frame=await cdp.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})
    await cdp.detach()
    await writeFile(join(output,name+'.png'),Buffer.from(frame.data,'base64'))
    eyes.push({name,pose,atmosphere,t,quality:'balanced',mapper:mapper??rendered.render.mapper??'aces',fov:66,dimensions,...rendered.render})
    console.log(stage,name,rendered.render.calls,rendered.render.triangles)
  }
  if(page)await page.close()
  const perf={}
  const saveFacts=()=>writeFile(join(output,'facts.json'),JSON.stringify({stage,eyes,perf,errors,remote},null,2)+'\n')
  await saveFacts()
  assert.deepEqual(errors,[])
  for(const atmosphere of baseline?['daylight']:['daylight','night']){
    page=await createPage(atmosphere,'low',{width:540,height:400})
    await page.evaluate(()=>window.__stepScene())
    perf[atmosphere]=await page.evaluate(()=>{
      const {ready}=window.__visualizeQA.snapshot()
      if(!ready)throw Error('No frame ready')
      window.__visualizeQA.view('water')
      const bench=[],wall=[]
      const canvas=document.querySelector('#viewport canvas')
      const gl=canvas.getContext('webgl2')
      const renderer=gl.getExtension('WEBGL_debug_renderer_info')
      let t=performance.now()
      for(let i=0;i<17;i++){
        const start=performance.now()
        window.__stepScene(t+=40)
        const submit=performance.now()-start
        // Force completion of the same-WebGL workload. Not an FPS metric.
        gl.finish()
        if(i>=5){bench.push(submit);wall.push(performance.now()-start)}
      }
      return {jsSubmit:bench,softwareSynchronized:wall,render:window.__visualizeQA.snapshot().renderer,
        adapter:renderer?gl.getParameter(renderer.UNMASKED_RENDERER_WEBGL):null}
    })
    await page.close()
    await saveFacts()
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(remote,[])
}finally{await browser.close()}
