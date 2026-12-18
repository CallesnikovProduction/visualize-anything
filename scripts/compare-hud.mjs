import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [url='http://127.0.0.1:4173', label='candidate', dir='test-results/cinematic'] = process.argv.slice(2)
assert.match(label, /^[\w-]+$/)
const origin = new URL(url).origin
const out=join(dir,label)
await mkdir(out,{recursive:true})
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM_EXECUTABLE,
  args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
})
try {
  const desktop={width:1440,height:764}, mobile={width:420,height:760}
  const page=await browser.newPage({viewport:desktop})
  const errors=[],remote=[],shots=[]
  page.on('pageerror', e=>errors.push(String(e)))
  page.on('console', msg=>{ if(msg.type()==='error')errors.push(msg.text()) })
  page.on('request', req=>{
    const u=new URL(req.url())
    if(['http:','https:'].includes(u.protocol)&&u.origin!==origin)remote.push(u.href)
  })
  await page.addInitScript(()=>localStorage.setItem('visualize-anything.preferences.1',JSON.stringify({atmosphere:'twilight',quality:'balanced'})))
  await page.goto(new URL('/?qa=1',url).href)
  await page.waitForFunction(()=>window.__visualizeQA?.snapshot().ready,null,{timeout:50_000})
  async function capture(name,pose='arrival',panels=true) {
    const frame=await page.evaluate(({pose,panels})=>window.__visualizeQA.capture(pose,24,panels),{pose,panels})
    assert.ok(frame.startsWith('data:image/png;base64,'),'Expected actual WebGL pixels for '+pose)
    const snapshot=await page.evaluate(()=>window.__visualizeQA.snapshot())
    const viewport=page.viewportSize()
    if(!panels)await page.locator('#hud').evaluate(node=>{node.style.visibility='hidden'})
    try { await page.screenshot({path:join(out,name+'.png'),scale:'css',timeout:30_000}) }
    finally { if(!panels)await page.locator('#hud').evaluate(node=>{node.style.visibility=''}) }
    shots.push({name,pose,seconds:24,viewport,panel:snapshot.panel,mode:snapshot.atmosphere,renderer:snapshot.renderer})
  }
  await capture('desktop-entry')
  await page.locator('#entry-settings').click()
  await capture('desktop-settings')
  await page.setViewportSize(mobile)
  await capture('mobile-settings')
  await page.reload()
  await page.waitForFunction(()=>window.__visualizeQA?.snapshot().ready,null,{timeout:50_000})
  await capture('mobile-entry')
  await page.setViewportSize(desktop)
  await capture('twilight-arrival','arrival',false)
  await capture('twilight-water','water',false)
  await capture('twilight-west','west-route',false)
  await page.locator('#settings').click()
  await page.locator('#atmosphere').selectOption('daylight')
  await capture('daylight-arrival','arrival',false)
  await writeFile(join(out,'facts.json'),JSON.stringify({label,shots,errors,remote},null,2)+'\n')
  assert.deepEqual(errors,[])
  assert.deepEqual(remote,[])
  console.log(label, shots.map(shot=>shot.name).join(', '))
} finally { await browser.close() }
