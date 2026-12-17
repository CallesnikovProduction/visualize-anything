import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [site='http://127.0.0.1:4173', label='candidate', output='test-results/art'] = process.argv.slice(2)
const origin = new URL(site).origin
assert.match(label, /^[\w-]+$/)
if (process.env.ART_EXTRA) assert.match(process.env.ART_EXTRA, /^[\w-]+$/)
const path = join(output, label)
await mkdir(path, { recursive:true })
const viewport = { width:1120, height:700 }
const shots = [
  { id:'arrival-day', pose:'arrival', mode:'daylight', quality:'balanced', seconds:24 },
  { id:'water-day', pose:'water', mode:'daylight', quality:'balanced', seconds:24 },
  { id:'water-day-shift', pose:'water', mode:'daylight', quality:'balanced', seconds:25.25 },
  { id:'arrival-texels', pose:'arrival', mode:'daylight', quality:'high', seconds:24 },
  { id:'west-day', pose:'west-route', mode:'daylight', quality:'balanced', seconds:24 },
  { id:'city-dusk', pose:'city', mode:'twilight', quality:'balanced', seconds:24 },
  ...(process.env.ART_EXTRA ? [{ id:process.env.ART_EXTRA, pose:process.env.ART_EXTRA, mode:'daylight', quality:'balanced', seconds:24 }] : []),
]
const browser = await chromium.launch({
  executablePath:process.env.CHROMIUM_EXECUTABLE,
  args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport })
  const errors=[], external=[]
  page.on('pageerror', err => errors.push(String(err)))
  page.on('console', msg => { if (msg.type()==='error') errors.push(msg.text()) })
  page.on('request', req => {
    const url = new URL(req.url())
    if (['http:','https:'].includes(url.protocol) && url.origin !== origin) external.push(req.url())
  })
  await page.goto(new URL('/?qa=1',site).href)
  await page.waitForFunction(() => window.__visualizeQA?.snapshot().ready, null, { timeout:50_000 })
  const snapshot = () => page.evaluate(() => window.__visualizeQA.snapshot())
  const hardware = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return { userAgent:navigator.userAgent, adapter:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null }
  })
  const data=[]
  const selected = process.env.ART_ONLY ? new Set(process.env.ART_ONLY.split(',')) : null
  for (const shot of shots.filter(shot=>!selected || selected.has(shot.id))) {
    const current = await snapshot()
    if (current.atmosphere !== shot.mode || current.quality !== shot.quality) {
      await page.locator(current.panel==='entry' ? '#entry-settings' : '#settings').click()
      await page.locator('#atmosphere').selectOption(shot.mode)
      await page.locator('#quality').selectOption(shot.quality)
    }
    const frame = await page.evaluate(({pose,seconds}) => window.__visualizeQA.capture(pose,seconds), shot)
    assert.ok(frame.startsWith('data:image/png;base64,'), 'Cannot capture ' + shot.pose)
    const renderer = (await snapshot()).renderer
    await writeFile(join(path,shot.id+'-native.png'), Buffer.from(frame.split(',')[1],'base64'))
    if (!shot.id.endsWith('-shift')) {
      await page.locator('#hud').evaluate(n => { n.style.visibility='hidden' })
      try { await page.screenshot({path:join(path,shot.id+'.png'),scale:'css',timeout:30_000}) }
      finally { await page.locator('#hud').evaluate(n => { n.style.visibility='' }) }
    }
    data.push({...shot,renderer})
    console.log(label, shot.id, renderer.calls, renderer.triangles)
  }
  let timing=null
  if (process.env.ART_TIMING==='1') {
    await page.locator('#settings').click()
    await page.locator('#atmosphere').selectOption('daylight')
    await page.locator('#quality').selectOption('balanced')
    assert.ok(await page.evaluate(() => window.__visualizeQA.view('water')))
    const intervals = await page.evaluate(() => new Promise(resolve => {
      let first, last
      const measured=[]
      function tick(t) {
        first ??= t
        if (last !== undefined && t-first > 1250) measured.push(t-last)
        last=t
        if (measured.length >= 9 || t-first>18_000) resolve(measured)
        else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }))
    assert.ok(intervals.length>=3, 'not enough real timing samples')
    const sorted=[...intervals].sort((a,b)=>a-b)
    timing={pose:'water',quality:'balanced',intervals,medianMs:sorted[Math.floor(sorted.length/2)]}
  }
  await writeFile(join(path,'facts.json'),JSON.stringify({label,viewport,hardware,data,timing,errors,external},null,2)+'\n')
  assert.deepEqual(errors,[])
  assert.deepEqual(external,[])
} finally { await browser.close() }
