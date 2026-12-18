import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [url='http://127.0.0.1:4173', label='candidate', dir='test-results/environment'] = process.argv.slice(2)
const origin=new URL(url).origin, out=join(dir,label)
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage({viewport:{width:1240,height:744},reducedMotion:'reduce'})
  const shots=[],errors=[],remote=[]
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('console',e=>{if(e.type()==='error'&&!e.text().includes('favicon'))errors.push(e.text())})
  page.on('request',r=>{const u=new URL(r.url());if(/^https?:$/.test(u.protocol)&&u.origin!==origin)remote.push(u.href)})
  // Freeze the test clock between probes so a software-composited browser
  // does not queue unobserved scene frames before the fixed-time capture.
  await page.addInitScript(()=>{
    let tick,id=0
    window.requestAnimationFrame=callback=>{tick=callback;return ++id}
    window.cancelAnimationFrame=token=>{if(token===id)tick=undefined}
    window.__environmentStep=()=>{const next=tick;tick=undefined;next?.(performance.now())}
  })
  const cdp=await page.context().newCDPSession(page)
  for(const [name,pose,atmosphere,seconds=24] of [
    ['floor-day','floor-inspection','daylight'],['arrival-day','arrival','daylight'],['water-day','water','daylight'],
    ['arrival-twilight','arrival','twilight'],['west-twilight','west-route','twilight'],
    ['water-motion','water','daylight',25.25],
  ]){
    const did=await page.evaluate(data=>{try{localStorage.setItem('visualize-anything.preferences.1',JSON.stringify(data));return true}catch{return false}}, {atmosphere,quality:'balanced'})
    if(!did) {
      await page.goto(origin+'/?qa=1')
      await page.evaluate(data=>localStorage.setItem('visualize-anything.preferences.1',JSON.stringify(data)), {atmosphere,quality:'balanced'})
    }
    await page.goto(origin+'/?qa=1')
    await page.waitForFunction(()=>!!window.__visualizeQA,null,{timeout:55_000,polling:100})
    await page.evaluate(()=>window.__environmentStep())
    assert.equal(await page.evaluate(()=>window.__visualizeQA.snapshot().ready),true)
    const webgl=await page.evaluate(({pose,seconds})=>window.__visualizeQA.capture(pose,seconds,false),{pose,seconds})
    assert.ok(webgl.startsWith('data:image/png;base64,'),name)
    const info=await page.evaluate(()=>{
      document.querySelector('#hud').style.visibility='hidden'
      document.querySelector('#minimap-root').style.visibility='hidden'
      const state=window.__visualizeQA.snapshot()
      const canvas=document.querySelector('#viewport canvas'), gl=canvas.getContext('webgl2')
      const ext=gl?.getExtension('WEBGL_debug_renderer_info')
      return {atmosphere:state.atmosphere,quality:state.quality,webgl:state.renderer,
        adapter:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,frameTimes:state.frameTimes}
    })
    const snap=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true})
    await writeFile(join(out,name+'.png'),Buffer.from(snap.data,'base64'))
    shots.push({name,pose,seconds,viewport:page.viewportSize(),...info})
    console.log(label,name,info.webgl.calls,info.webgl.triangles)
  }
  await writeFile(join(out,'art-facts.json'),JSON.stringify({label,shots,errors,remote},null,2)+'\n')
  assert.deepEqual(errors,[])
  assert.deepEqual(remote,[])
} finally{await browser.close()}
