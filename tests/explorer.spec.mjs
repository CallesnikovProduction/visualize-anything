import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

const snapshot = page => page.evaluate(() => window.__visualizeQA.snapshot())
async function start(page) {
  await page.goto('/?qa=1')
  await expect.poll(async () => await page.evaluate(() => window.__visualizeQA?.snapshot().renderer.triangles ?? 0)).toBeGreaterThan(100)
}
async function enter(page) {
  await page.locator('#enter').click()
  await expect.poll(async () => (await snapshot(page)).locked).toBe(true)
}
async function quality(page, value) {
  const entry = page.locator('#entry-panel');
  await page.locator(await entry.isVisible() ? '#entry-settings' : '#settings').click()
  await page.locator('#quality').selectOption(value)
}
async function startWithQuality(page, value) {
  await quality(page, value)
  await page.locator('#resume').click()
  await expect(page.locator('#entry-panel')).toBeVisible()
  await enter(page)
}
// A real key press drives the game. At the edge, release in the same in-page
// frame so a delayed software-GPU polling round trip cannot overshoot the spur.
async function walkTo(page, key, axis, threshold, sign) {
  await page.evaluate(({key,axis,threshold,sign}) => {
    const deadline = performance.now()+45_000
    function brake(t) {
      const feet = window.__visualizeQA.snapshot().player.feet
      if ((feet[axis]-threshold)*sign>0) document.dispatchEvent(new KeyboardEvent('keyup',{code:key,bubbles:true}))
      else if (t<deadline) requestAnimationFrame(brake)
    }
    requestAnimationFrame(brake)
  },{key,axis,threshold,sign})
  try {
    await page.keyboard.down(key)
    await expect.poll(async() => (((await snapshot(page)).player.feet)[axis]-threshold)*sign, {timeout:45_000}).toBeGreaterThan(0)
  } finally { await page.keyboard.up(key) }
}
function stats(values) {
  const sorted = [...values].sort((a,b) => a-b)
  const mean = values.reduce((a,b) => a+b, 0) / values.length
  return { frames: values.length, meanFrameMs: mean, meanFPS: 1000 / mean, p50FrameMs: sorted[Math.floor(sorted.length * .5)], p95FrameMs: sorted[Math.floor(sorted.length * .95)] }
}

test('production HUD: first settings, focus, day/night, entry, resize and no network', async ({page}, info) => {
  test.setTimeout(165_000)
  await page.setViewportSize({width:920,height:580})
  const errors = []
  const remote = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', e => { if (e.type() === 'error' && !e.text().includes('favicon')) errors.push(e.text()) })
  page.on('request', req => { if (/^https?:/.test(req.url()) && !req.url().startsWith('http://127.0.0.1:4173/')) remote.push(req.url()) })
  await start(page)
  await expect(page.locator('#entry-title')).toHaveText(/У информации\s*есть место\./)
  await expect(page.locator('#world-mode')).toHaveAccessibleName('Время суток: Сумерки')
  await expect(page.locator('#heading')).toHaveText('N · 000°')
  // Keep an actual framed world beneath the DOM while testing pre-entry focus.
  // This stops slow software rendering from starving native click/tab delivery.
  const framedEntry = () => page.evaluate(() => window.__visualizeQA.capture('arrival',24,true).startsWith('data:image/png'))
  expect(await framedEntry()).toBe(true)
  await page.locator('#settings').click()
  await expect(page.locator('#settings-panel')).toBeVisible()
  await expect(page.locator('#settings-nav-general')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('#resume')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator('#settings-nav-general')).toBeFocused()
  await page.locator('[data-settings-mood=daylight]').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('#entry-panel')).toBeVisible()
  await expect(page.locator('#settings')).toBeFocused()
  expect((await snapshot(page)).locked).toBe(false)
  await expect(page.locator('#world-mode')).toHaveAccessibleName('Время суток: Дневной свет')
  for(const label of ['Закат','Сумерки','Ночь','Дневной свет']){
    await page.locator('#world-mode').click()
    await expect(page.locator('#world-mode-label')).toHaveText(label)
    expect(await framedEntry()).toBe(true)
  }
  expect(await framedEntry()).toBe(true)
  await page.evaluate(() => {
    const fade = document.querySelector('#fade')
    const entry = document.querySelector('#entry-panel')
    const samples = []
    const watch = new MutationObserver(() => samples.push({opacity:Number(fade.style.opacity), hidden:entry.hidden}))
    watch.observe(fade, {attributes:true, attributeFilter:['style']})
    window.__entrySamples = () => { watch.disconnect(); return samples }
  })
  await enter(page)
  // pointerLockElement may be set before the app's pointerlockchange callback.
  await expect.poll(async () => (await snapshot(page)).panel, {timeout:30_000}).toBe('none')
  await expect.poll(async () => (await snapshot(page)).entering, {timeout:30_000}).toBe(false)
  const fadeSamples = await page.evaluate(() => window.__entrySamples())
  expect(fadeSamples.some(sample => sample.opacity > 0 && sample.opacity < 1 && !sample.hidden)).toBe(true)
  expect(fadeSamples.some(sample => sample.opacity === 1 && sample.hidden)).toBe(true)
  expect(fadeSamples.at(-1)).toEqual({ opacity:0, hidden:true })
  await info.attach('entry-transition', {body:JSON.stringify(fadeSamples), contentType:'application/json'})
  expect(await page.locator('#viewport canvas').evaluate(c => getComputedStyle(c).imageRendering)).toBe('pixelated')
  expect(await page.locator('#viewport').evaluate(n => getComputedStyle(n,'::after').backgroundImage)).toContain('radial-gradient')
  const display = await page.locator('#viewport').evaluate(n => ({w:n.clientWidth,h:n.clientHeight}))
  const raster = (await snapshot(page)).renderer
  expect(display.w / raster.width).toBeCloseTo(2,1)
  expect(display.h / raster.height).toBeCloseTo(2,1)
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await snapshot(page)).locked).toBe(false)
  await expect(page.locator('#settings-panel')).toBeVisible()
  await expect(page.locator('#resume-label')).toHaveText('Вернуться в мир')
  await page.locator('[data-settings-mood=twilight]').click()
  await expect.poll(async () => (await snapshot(page)).atmosphere).toBe('twilight')
  await expect(page.locator('#world-mode-label')).toHaveText('Сумерки')
  // The second Escape closes focused settings without claiming that the browser
  // re-locks from Escape. A real canvas click can resume at the same pose.
  const paused = (await snapshot(page)).player
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await snapshot(page)).panel).toBe('none')
  await expect(page.locator('#settings-panel')).toBeHidden()
  expect((await snapshot(page)).locked).toBe(false)
  await expect(page.locator('#viewport')).toBeFocused()
  await page.locator('#viewport canvas').click()
  await expect.poll(async () => (await snapshot(page)).locked).toBe(true)
  expect((await snapshot(page)).player.feet).toEqual(paused.feet)
  expect((await snapshot(page)).player.yaw).toBeCloseTo(paused.yaw,4)
  await page.keyboard.press('Escape')
  await expect(page.locator('#settings-panel')).toBeVisible()
  expect(await framedEntry()).toBe(true)

  await page.setViewportSize({width: 420, height: 760})
  expect(await framedEntry()).toBe(true)
  await expect.poll(async () => (await snapshot(page)).renderer.height, {timeout:30_000}).toBeCloseTo(380,0)
  expect(await page.locator('#viewport').evaluate(n => n.clientHeight)).toBe(760)
  await page.reload()
  await expect.poll(async () => (await snapshot(page)).atmosphere).toBe('twilight')
  await expect(page.locator('#enter')).toBeEnabled()
  expect(await framedEntry()).toBe(true)
  const horizontal = await page.evaluate(() => ({width:window.innerWidth,scroll:document.documentElement.scrollWidth}))
  expect(horizontal.scroll).toBeLessThanOrEqual(horizontal.width)
  await page.locator('#enter').scrollIntoViewIfNeeded()
  expect((await page.locator('#enter').boundingBox()).width).toBeGreaterThan(170)
  await page.locator('#settings').click()
  await expect(page.locator('#settings-panel')).toBeVisible()
  await expect(page.locator('#settings-nav-general')).toBeFocused()
  await page.locator('#resume').click()
  await expect(page.locator('#entry-panel')).toBeVisible()
  await expect(page.locator('#settings')).toBeFocused()
  expect(errors).toEqual([])
  expect(remote).toEqual([])
  await info.attach('runtime-errors', { body: JSON.stringify({errors, remote}), contentType: 'application/json' })
})

test('reduced motion, input, eastern expansion footing and a real fall recovery', async ({page}, info) => {
  test.setTimeout(150_000)
  await page.setViewportSize({width:660,height:475})
  await page.emulateMedia({reducedMotion:'reduce'})
  await start(page)
  await startWithQuality(page, 'low')
  await expect.poll(async () => (await snapshot(page)).panel).toBe('none')
  await expect(page.locator('#entry-panel')).toBeHidden()
  expect((await snapshot(page)).entering).toBe(false)
  expect(await page.locator('#fade').evaluate(node => Number(node.style.opacity))).toBe(0)
  const feet = async () => (await snapshot(page)).player.feet
  async function pulse(key, axis, direction) {
    const start = (await feet())[axis]
    await page.keyboard.down(key)
    await expect.poll(async () => (((await feet())[axis] ?? 0) - (start ?? 0)) * direction).toBeGreaterThan(.18)
    await page.keyboard.up(key)
  }
  await pulse('KeyW', 2, -1)
  await pulse('KeyS', 2, 1)
  await pulse('KeyA', 0, -1)
  await pulse('KeyD', 0, 1)
  const crouchHeight = (await snapshot(page)).player.eye[1]
  await page.keyboard.down('Control')
  await expect.poll(async() => (await snapshot(page)).player.crouched).toBe(true)
  await expect.poll(async() => (await snapshot(page)).player.eye[1]).toBeLessThan(crouchHeight - .2)
  await page.keyboard.up('Control')
  await expect.poll(async() => (await snapshot(page)).player.crouched).toBe(false)
  await page.keyboard.down('Space')
  await expect.poll(async() => (await snapshot(page)).player.grounded, {intervals:[40,60,100]}).toBe(false)
  await page.keyboard.up('Space')
  await expect.poll(async() => (await snapshot(page)).player.grounded).toBe(true)
  expect((await snapshot(page)).player.yaw).toBeCloseTo(0,3)
  // The east spur joins the old floor within a fixed z band.
  if ((await feet())[2] > 10.18) await walkTo(page,'KeyW',2,10.18,-1)
  await walkTo(page,'KeyD',0,9.45,1)
  const onSpur = await snapshot(page)
  expect(onSpur.player.grounded).toBe(true)
  expect(onSpur.player.feet[1]).toBeCloseTo(0,2)
  expect(onSpur.respawns).toBe(0)
  await info.attach('east-extension',{body:JSON.stringify(onSpur.player),contentType:'application/json'})
  try {
    await page.keyboard.down('KeyD')
    await expect.poll(async() => (await snapshot(page)).respawns, {timeout:35_000}).toBe(1)
  } finally { await page.keyboard.up('KeyD') }
  await expect.poll(async() => (await snapshot(page)).recovery).toBe(false)
  expect((await feet())[2]).toBeCloseTo(10.7, 1)
  expect(Math.abs((await snapshot(page)).player.verticalVelocity)).toBeLessThan(.1)
  await page.keyboard.press('Escape')
  await expect(page.locator('#settings-panel')).toBeVisible()
  await expect.poll(async () => (await snapshot(page)).locked).toBe(false)
})


test('real LEFT approach, left-click Focused View, shared demo data and safe return', async ({page}, info) => {
  test.setTimeout(230_000)
  await page.setViewportSize({width: 580, height: 395})
  // The production HUD tests the full entry fade separately. This route
  // isolates navigation from software-render timing during that fade.
  await page.emulateMedia({reducedMotion:'reduce'})
  await start(page)
  await startWithQuality(page, 'low')
  await expect.poll(async () => (await snapshot(page)).panel).toBe('none')
  await expect.poll(async () => (await snapshot(page)).entering).toBe(false)
  const initial = await snapshot(page)
  expect(initial.player.yaw).toBeCloseTo(0, 3)
  expect(initial.focused).toBeNull()
  const track = [{leg:'spawn', feet: initial.player.feet, yaw: initial.player.yaw}]
  const walk = async (key, label, axis, threshold, sign) => {
    try {
      await walkTo(page,key,axis,threshold,sign)
    } catch (error) {
      await info.attach('route-failure',{body:JSON.stringify({label,track,at:await snapshot(page)}),contentType:'application/json'})
      throw error
    }
    const now = await snapshot(page)
    expect(now.locked).toBe(true)
    expect(now.respawns).toBe(0)
    track.push({leg:label,feet:now.player.feet,yaw:now.player.yaw,target:now.focused})
  }
  // Brake at the inner edge of each lane; the faster player can still travel
  // on a long software-GPU frame before the release event, then briefly coast.
  await walk('KeyA', 'left from daylight spawn', 0, -5.20, -1)
  expect(Math.abs(track.at(-1).feet[2] - initial.player.feet[2])).toBeLessThan(.13)
  await walk('KeyW', 'west bank to the stairs', 2, 4.48, -1)
  await walk('KeyA', 'left through the west entrance', 0, -15.25, -1)
  await expect(page.locator('#region')).toHaveText('AI City Sanctuary')
  expect((await snapshot(page)).player.feet[1]).toBeCloseTo(.48, 2)
  // Relative DOM motion passes through the production locked mouse handler. The position
  // itself is reached with actual A/W keyboard controls, never through a QA teleport.
  await page.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', {movementX:-731, movementY:-30})))
  await expect.poll(async () => (await snapshot(page)).player.yaw).toBeCloseTo(Math.PI / 2, 2)
  await expect(page.locator('#heading')).toHaveText('W · 270°')
  await expect.poll(async () => (await snapshot(page)).focused).toBe('city-table')
  await info.attach('walk-record',{body:JSON.stringify(track),contentType:'application/json'})
  await expect(page.locator('#context')).toContainText('ЛКМ')
  await page.mouse.down({button:'left'})
  await page.mouse.up({button:'left'})
  await expect(page.locator('#city-panel')).toBeVisible()
  await expect(page.locator('#city-return')).toBeFocused()
  await expect.poll(async () => (await snapshot(page)).locked).toBe(false)
  await expect(page.locator('#city-node option')).toHaveCount(16)
  await page.locator('#city-node').selectOption('gateway')
  await expect(page.locator('#city-details')).toContainText('Core')
  const before = await snapshot(page)
  await expect(page.locator('#agents-panel, #settings-agents, #city-agents')).toHaveCount(0)
  await page.locator('#city-open-studio').click()
  await expect(page.locator('#city-studio-panel')).toBeVisible()
  await expect(page.locator('#city-studio-draft')).toBeFocused()
  expect((await snapshot(page)).locked).toBe(false)
  expect((await snapshot(page)).player.feet).toEqual(before.player.feet)
  await page.keyboard.press('Escape')
  await expect(page.locator('#city-panel')).toBeVisible()
  await expect(page.locator('#city-open-studio')).toBeFocused()
  await expect(page.locator('#city-node')).toHaveValue('gateway')
  expect((await snapshot(page)).player.yaw).toBe(before.player.yaw)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(350)
  await page.keyboard.up('KeyW')
  expect((await snapshot(page)).player.feet).toEqual(before.player.feet)
  await page.locator('#city-return').click()
  await expect.poll(async () => (await snapshot(page)).locked).toBe(true)
  await expect(page.locator('#city-panel')).toBeHidden()
  const after = await snapshot(page)
  expect(Math.hypot(...after.player.feet.map((v,i) => v-before.player.feet[i]))).toBeLessThan(.12)
  await info.attach('altar', {body:JSON.stringify({before,after}),contentType:'application/json'})
})

test('record actual software-rendered canvas time and draw stats', async ({page}, info) => {
  await start(page)
  const result = {}
  const environment = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2')
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    return { userAgent: navigator.userAgent, adapter: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null }
  })
  for (const qualityName of ['balanced','low']) {
    await quality(page, qualityName)
    await page.evaluate(() => window.__visualizeQA.view('sanctuary'))
    // Let shader compilation/settling pass; measure real viewport, no synthetic scaling.
    await page.waitForTimeout(1800)
    const measured = await page.evaluate(() => new Promise(resolve => {
      let t0, last
      const samples = []
      function step(t) {
        if (t0 === undefined) t0 = t
        if (last !== undefined) samples.push(t - last)
        last = t
        if ((samples.length >= 8 && t - t0 >= 3000) || t - t0 >= 11000) resolve(samples)
        else requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    }))
    expect(measured.length).toBeGreaterThan(0)
    result[qualityName] = { ...stats(measured), graphics: (await snapshot(page)).renderer }
  }
  const metadata = { runtime: 'headless Chromium/software SwiftShader (not desktop GPU)', viewport: [1120, 700], view: 'sanctuary stationary', environment, sample: result }
  await writeFile('test-results/performance.json', JSON.stringify(metadata, null, 2) + '\n')
  await info.attach('performance', { body: JSON.stringify(metadata), contentType: 'application/json' })
})
