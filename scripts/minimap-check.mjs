import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'

const origin=process.env.QA_ORIGIN??'http://127.0.0.1:4173/'
const out=resolve(process.argv[2]??'test-results/minimap')
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
const results={errors:[],remote:[],stops:[],profile:{},art:{},lookResources:{}}
const countResources=s=>({geometries:s.renderer.geometries,textures:s.renderer.textures,gradeColorBytes:s.renderer.gradeColorBytes,gradePasses:s.renderer.gradePasses})
const pixelInk=page=>page.locator('[data-map-panel=compact] canvas').evaluate(c=>{
  const x=c.getContext('2d')
  const median=(fx,fy)=>{
    const p=x.getImageData(Math.floor(c.width*fx)-2,Math.floor(c.height*fy)-2,5,5).data
    return [0,1,2].map(channel=>Array.from({length:25},(_,i)=>p[i*4+channel]).sort((a,b)=>a-b)[12])
  }
  return {sky:median(.49,.77),water:median(.55,.32)}
})
await mkdir(out,{recursive:true})

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))

async function newRun(width,height,settings) {
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'})
  page.setDefaultTimeout(20_000)
  page.on('pageerror',error=>results.errors.push(String(error)))
  page.on('console',message=>{if(message.type()==='error'&&!message.text().includes('favicon'))results.errors.push(message.text())})
  page.on('request',request=>{if(/^https?:/.test(request.url())&&!request.url().startsWith(origin))results.remote.push(request.url())})
  await page.addInitScript(pref=>{
    // Browser input is real. Only frame cadence is controlled, to avoid racing a
    // long SwiftShader repaint while observing physics and interactive windows.
    if(pref&&!sessionStorage.getItem('map-qa-seeded')){
      localStorage.setItem('visualize-anything.preferences.1',JSON.stringify(pref))
      sessionStorage.setItem('map-qa-seeded','true')
    }
    let time=0, id=0
    const pending=new Map()
    window.requestAnimationFrame=callback=>{pending.set(++id,callback);return id}
    window.cancelAnimationFrame=token=>pending.delete(token)
    window.__minimapTick=(ms=225)=>{
      const callbacks=[...pending.values()];pending.clear();time=(time||performance.now())+ms
      for(const callback of callbacks) callback(time)
      return window.__visualizeQA?.snapshot()
    }
  },settings)
  await page.goto(origin+'?qa=1')
  await page.waitForFunction(()=>!!window.__visualizeQA,undefined,{polling:100,timeout:20_000})
  const snapshot=()=>page.evaluate(()=>window.__visualizeQA.snapshot())
  const tick=(ms=225)=>page.evaluate(ms=>window.__minimapTick(ms),ms)
  const until=async(predicate,frames=10)=>{
    let state
    for(let i=0;i<frames;i++){state=await tick();if(predicate(state))return state}
    throw Error('Browser state did not reach requested step: '+JSON.stringify(state))
  }
  const click=async selector=>{
    const action=page.locator(selector)
    const box=await action.boundingBox()
    assert.ok(box,'Missing visible control '+selector)
    await page.mouse.click(box.x+box.width/2,box.y+box.height/2)
  }
  const capture=async name=>{
    const cdp=await page.context().newCDPSession(page)
    try {
      const shot=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true})
      await writeFile(resolve(out,name+'.png'),Buffer.from(shot.data,'base64'))
    } finally {await cdp.detach()}
  }
  await until(s=>s.ready,4)
  return {page,snapshot,tick,until,click,capture}
}

const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length*.5)]

async function benchmark(enabled){
  const b=await newRun(540,400,{quality:'low',atmosphere:'daylight',minimap:{enabled}})
  try{
    await b.click('#enter')
    await b.until(s=>s.locked&&!s.entering)
    const stats=await b.page.evaluate(()=>{
      const canvas=document.querySelector('#viewport canvas')
      const gl=canvas.getContext('webgl2')
      const tag=gl.getExtension('WEBGL_debug_renderer_info')
      const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
      const results=[]
      const queries=[]
      const turn=(movementX)=>document.dispatchEvent(new MouseEvent('mousemove',{movementX,movementY:0}))
      for(let i=0;i<4;i++){turn(i%2?5:-5);window.__minimapTick(50)}
      window.__visualizeQA.mapProfile(true)
      for(let j=0;j<24;j++){
        turn(j%2?6:-6)
        const query=timer?gl.createQuery():null
        if(query)gl.beginQuery(timer.TIME_ELAPSED_EXT,query)
        const t=performance.now()
        const s=window.__minimapTick(50)
        results.push(performance.now()-t)
        if(query){gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push(query)}
        if(j===23)window.__minimapSeries={gl,timer,queries,state:s}
      }
      return {mapCpu:window.__visualizeQA.mapProfile(false),frameSubmit:results,
        adapter:tag?gl.getParameter(tag.UNMASKED_RENDERER_WEBGL):null,gpuTimer:!!timer}
    })
    let gpu=[],state
    for(let i=0;i<6;i++){
      const poll=await b.page.evaluate(()=>{
        const {gl,timer,queries,state}=window.__minimapSeries
        const valid=timer&&!gl.getParameter(timer.GPU_DISJOINT_EXT)
        return {state,gpu:valid?queries.filter(q=>gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))
          .map(q=>gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6):[]}
      })
      state=poll.state;gpu=poll.gpu
      if(!stats.gpuTimer||gpu.length===stats.frameSubmit.length)break
      await pause(300)
    }
    assert.equal(state.minimap.presentation,enabled?'play':'hidden')
    return {...stats,state:{renderer:state.renderer,map:state.minimap},gpu,
      medianMapCpu:median(stats.mapCpu),medianFrameSubmit:median(stats.frameSubmit)}
  }finally{await b.page.close()}
}

try {
  const b=await newRun(1040,650,{quality:'low',atmosphere:'daylight'})
  await b.click('#enter')
  const started=await b.until(s=>s.locked&&!s.entering&&s.minimap.presentation==='play')
  assert.equal(started.minimap.levelId,'plaza')
  assert.equal(started.player.yaw,0)
  assert.deepEqual(started.minimap.center,[0,10.7])
  assert.equal(await b.page.locator('[data-map-panel=compact]').evaluate(n=>getComputedStyle(n).pointerEvents),'none')
  await b.capture('Minimap-Dnevnoj')
  results.art.daylight=await pixelInk(b.page)
  results.lookResources.daylight=countResources(await b.snapshot())
  await b.page.keyboard.press('KeyH')
  const clean=await b.until(s=>s.locked&&s.hudHidden&&s.minimap.presentation==='hidden')
  assert.equal(await b.page.locator('#hud').evaluate(e=>getComputedStyle(e).visibility),'hidden')
  const old=clean.minimap.dynamicDraws
  await b.tick()
  assert.equal((await b.snapshot()).minimap.dynamicDraws,old)
  await b.capture('World-Only')
  await b.page.keyboard.press('KeyH')
  await b.until(s=>s.locked&&!s.hudHidden&&s.minimap.presentation==='play')
  console.log('actual daylight minimap captured')
  const initialZoom=started.minimap.settings.zoom
  await b.page.keyboard.press('Equal')
  assert.ok((await b.snapshot()).minimap.settings.zoom>initialZoom)
  await b.page.keyboard.press('Minus')
  await b.page.keyboard.press('KeyM')
  await b.until(s=>!s.locked&&s.panel==='map'&&s.minimap.presentation==='compact')
  assert.equal(await b.page.locator(':focus').getAttribute('data-map-action'),'close')
  await b.click('[data-map-panel=compact] [data-map-action=orientation]')
  assert.equal((await b.snapshot()).minimap.settings.orientation,'heading')
  await b.click('[data-map-panel=compact] [data-map-action=filter]')
  await b.click('[data-map-panel=compact] [data-map-category=station]')
  assert.ok(!(await b.snapshot()).minimap.settings.categories.includes('station'))
  await b.click('[data-map-panel=compact] [data-map-category=station]')
  await b.click('[data-map-panel=compact] [data-map-action=open-full]')
  const full=await b.until(s=>s.minimap.presentation==='full')
  assert.ok(full.minimap.center[0]<-5&&full.minimap.center[1]<0)
  assert.equal(full.player.yaw,started.player.yaw)
  assert.equal(full.player.pitch,started.player.pitch)
  assert.equal(await b.page.locator('[data-map-poi=city-table]').count(),1)
  await b.click('[data-map-poi=city-table]')
  assert.equal((await b.snapshot()).minimap.targetId,'city-table')
  assert.match(await b.page.locator('[data-map-target]').textContent(),/Sanctuary.*м/)
  await b.capture('Minimap-Polnaja')
  console.log('actual full map & station marker captured')
  await b.click('[data-map-panel=full] [data-map-action=center]')
  await b.click('[data-map-panel=full] [data-map-action=place-center]')
  assert.equal((await b.snapshot()).minimap.targetId,'user-waypoint')
  const position=(await b.snapshot()).player.feet
  await b.page.keyboard.down('KeyW');await b.tick();await b.page.keyboard.up('KeyW')
  assert.deepEqual((await b.snapshot()).player.feet,position)
  await b.click('[data-map-poi=city-table]')
  await b.click('[data-map-panel=full] [data-map-action=close]')
  const returned=await b.until(s=>s.locked&&s.panel==='none'&&s.minimap.presentation==='play')
  assert.equal(returned.player.yaw,started.player.yaw)
  await b.page.keyboard.press('Escape')
  await b.until(s=>!s.locked&&s.panel==='settings')
  await b.page.locator('#atmosphere').selectOption('twilight')
  // Explicitly settle the same authored atmosphere at the starting camera
  // without making up a third scene or adding mock objects to the map.
  await b.page.evaluate(()=>window.__visualizeQA.capture('arrival',24,true))
  await b.click('#resume')
  await b.until(s=>s.locked&&s.panel==='none'&&s.atmosphere==='twilight')
  await b.page.keyboard.press('Equal')
  await b.page.keyboard.press('Equal')
  const inTwilight=await b.tick()
  assert.equal(inTwilight.player.yaw,started.player.yaw)
  assert.equal(inTwilight.player.pitch,started.player.pitch)
  await b.capture('Minimap-Sumerki')
  results.art.twilight=await pixelInk(b.page)
  results.lookResources.twilight=countResources(await b.snapshot())
  assert.notDeepEqual(results.art.daylight.sky,results.art.twilight.sky)
  assert.notDeepEqual(results.art.daylight.sky,results.art.daylight.water)
  assert.notDeepEqual(results.art.twilight.sky,results.art.twilight.water)
  for(const mode of ['sunset','night']){
    await b.page.keyboard.press('Escape')
    await b.until(s=>!s.locked&&s.panel==='settings')
    await b.page.locator('#atmosphere').selectOption(mode)
    await b.page.evaluate(()=>window.__visualizeQA.capture('arrival',24,true))
    await b.click('#resume')
    await b.until(s=>s.locked&&s.atmosphere===mode&&s.minimap.presentation==='play')
    results.art[mode]=await pixelInk(b.page)
    results.lookResources[mode]=countResources(await b.snapshot())
    await b.capture(mode==='sunset'?'Minimap-Sunset':'Minimap-Night')
  }
  assert.equal(new Set(Object.values(results.art).map(item=>item.sky.join(','))).size,4)
  const lookResources=Object.values(results.lookResources)
  assert.equal(new Set(lookResources.map(item=>item.gradeColorBytes)).size,1)
  assert.equal(new Set(lookResources.map(item=>item.gradePasses)).size,1)
  assert.ok(Math.max(...lookResources.map(item=>item.textures))-Math.min(...lookResources.map(item=>item.textures))<=2)
  console.log('four actual atmospheric palettes, off-screen West target captured')
  await b.page.setViewportSize({width:536,height:395})
  const path=[
    ['KeyA',0,-5.68,-1,'left from spawn'],
    ['KeyW',2,3.62,-1,'west bank'],
    ['KeyA',0,-15.25,-1,'west sanctuary'],
  ]
  for(const [key,axis,target,sign,stop] of path){
    await b.page.keyboard.down(key)
    let s
    try{s=await b.until(a=>(a.player.feet[axis]-target)*sign>0,25)}finally{await b.page.keyboard.up(key)}
    assert.equal(s.locked,true);assert.equal(s.respawns,0)
    results.stops.push({stop,feet:s.player.feet,level:s.minimap.levelId,center:s.minimap.center,staticBuilds:s.minimap.staticBuilds})
    assert.deepEqual(s.minimap.center,[s.player.feet[0],s.player.feet[2]])
  }
  assert.equal(results.stops.at(-1).level,'sanctuary')
  assert.equal((await b.snapshot()).tipsDismissed,true)
  await b.page.evaluate(()=>document.dispatchEvent(new MouseEvent('mousemove',{movementX:-731,movementY:-30})))
  await b.until(s=>s.focused==='city-table')
  assert.equal(await b.page.locator('#heading').textContent(),'W · 270°')
  await b.page.mouse.down({button:'left'})
  await b.page.mouse.up({button:'left'})
  await b.until(s=>s.panel==='city'&&!s.locked&&s.minimap.presentation==='hidden')
  await b.click('#city-return')
  await b.until(s=>s.locked&&s.panel==='none'&&s.minimap.presentation==='play')
  console.log('west steps/level/compass and existing inspector preserved')
  await b.page.close()

  const phone=await newRun(420,760,{quality:'low',atmosphere:'twilight'})
  await phone.click('#settings')
  await phone.click('.map-preferences summary')
  await phone.page.locator('#map-size').selectOption('large')
  await phone.page.locator('#map-enabled').uncheck()
  await phone.page.locator('#map-orientation').selectOption('heading')
  await phone.page.locator('#atmosphere').selectOption('night')
  await phone.page.locator('#open-map').scrollIntoViewIfNeeded()
  await phone.click('#open-map')
  await phone.until(s=>!s.locked&&s.minimap.presentation==='full')
  assert.equal(await phone.page.locator(':focus').getAttribute('data-map-action'),'close')
  assert.equal(await phone.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await phone.capture('Minimap-Mobile')
  await phone.page.keyboard.press('Escape')
  await phone.until(s=>s.panel==='settings')
  assert.equal(await phone.page.locator(':focus').getAttribute('id'),'open-map')
  await phone.page.reload()
  await phone.until(s=>s.ready)
  const stored=await phone.snapshot()
  assert.equal(stored.atmosphere,'night')
  const saved=stored.minimap.settings
  assert.equal(saved.size,'large');assert.equal(saved.orientation,'heading');assert.equal(saved.enabled,false)
  await phone.click('#enter')
  await phone.until(s=>s.locked&&s.minimap.presentation==='hidden')
  await phone.page.close()
  console.log('mobile layout, focus, preferences reload and disable passed')

  results.profile.off=await benchmark(false)
  results.profile.on=await benchmark(true)
  const a=results.profile.off.state.renderer,bx=results.profile.on.state.renderer
  assert.equal(a.calls,bx.calls);assert.equal(a.triangles,bx.triangles)
  assert.equal(results.profile.off.state.map.staticBuilds,0)
  assert.equal(results.profile.on.state.map.staticBuilds,1)
  assert.ok(results.profile.on.state.map.dynamicDraws>12)
  assert.deepEqual(results.errors,[]);assert.deepEqual(results.remote,[])
  results.status='passed'
  console.log('minimap isolated profile',JSON.stringify({off:results.profile.off.medianMapCpu,on:results.profile.on.medianMapCpu,drawCalls:bx.calls,triangles:bx.triangles,staticBytes:results.profile.on.state.map.staticBytes}))
} catch(error) {
  results.status='failed';results.failure=String(error.stack??error);throw error
} finally {
  await writeFile(resolve(out,'minimap-results.json'),JSON.stringify(results,null,2)+'\n')
  await browser.close()
}
