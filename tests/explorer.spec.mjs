import { expect, test } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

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
function stats(values) {
  const sorted = [...values].sort((a,b) => a-b)
  const mean = values.reduce((a,b) => a+b, 0) / values.length
  return { frames: values.length, meanFrameMs: mean, meanFPS: 1000 / mean, p50FrameMs: sorted[Math.floor(sorted.length * .5)], p95FrameMs: sorted[Math.floor(sorted.length * .95)] }
}

test('production: settings, resize, named art views, reload and no network', async ({page}, info) => {
  const errors = []
  const remote = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', e => { if (e.type() === 'error' && !e.text().includes('favicon')) errors.push(e.text()) })
  page.on('request', req => { if (/^https?:/.test(req.url()) && !req.url().startsWith('http://127.0.0.1:4173/')) remote.push(req.url()) })
  await start(page)
  await expect(page.locator('#entry-title')).toHaveText(/У информации\s*есть место\./)
  await mkdir('test-results/frames', { recursive: true })
  await page.screenshot({ path: 'test-results/frames/00-entry.png' })
  const views = ['arrival','water','ruins','abyss','sanctuary','city']
  async function capture(name, label) {
    const data = await page.evaluate(n => window.__visualizeQA.capture(n), name)
    expect(data.startsWith('data:image/png;base64,')).toBe(true)
    const bytes = Buffer.from(data.split(',')[1], 'base64')
    expect(bytes.length).toBeGreaterThan(9000)
    await writeFile('test-results/frames/' + label + '.png', bytes)
  }
  for (const name of views) await capture(name, 'daylight-' + name)

  await page.locator('#settings').click()
  await page.locator('#atmosphere').selectOption('twilight')
  await expect.poll(async () => (await snapshot(page)).atmosphere).toBe('twilight')
  await expect(page.locator('#world-mode')).toHaveText('Сумерки')
  for (const name of ['arrival', 'sanctuary', 'city']) await capture(name, 'twilight-' + name)

  await page.setViewportSize({width: 420, height: 760})
  await expect.poll(async () => (await snapshot(page)).renderer.height).toBeGreaterThanOrEqual(720)
  await capture('city', 'mobile-view')
  await page.reload()
  await expect.poll(async () => (await snapshot(page)).atmosphere).toBe('twilight')
  expect(errors).toEqual([])
  expect(remote).toEqual([])
  await info.attach('runtime-errors', { body: JSON.stringify({errors, remote}), contentType: 'application/json' })
})

test('captured mouse/keyboard, four directions, jump, crouch, fall recovery', async ({page}) => {
  await start(page)
  await quality(page, 'low')
  await page.locator('#resume').click()
  await expect.poll(async () => (await snapshot(page)).locked).toBe(true)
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
  await page.keyboard.down('KeyS')
  await expect.poll(async() => (await snapshot(page)).respawns, {timeout:20_000}).toBe(1)
  await page.keyboard.up('KeyS')
  await expect.poll(async() => (await snapshot(page)).recovery).toBe(false)
  expect((await feet())[2]).toBeCloseTo(10.7, 1)
  expect(Math.abs((await snapshot(page)).player.verticalVelocity)).toBeLessThan(.1)
  await page.keyboard.press('Escape')
  await expect(page.locator('#settings-panel')).toBeVisible()
  await expect.poll(async () => (await snapshot(page)).locked).toBe(false)
})


test('real approach, left-click Focused View, shared demo data and safe return', async ({page}, info) => {
  test.setTimeout(165_000)
  await page.setViewportSize({width: 660, height: 475})
  await start(page)
  await quality(page, 'low')
  await page.locator('#resume').click()
  await expect.poll(async () => (await snapshot(page)).locked).toBe(true)
  // Wait for pointerlockchange to finish clearing stale keys before the long hold.
  await expect.poll(async () => (await snapshot(page)).panel).toBe('none')
  const track = []
  try {
    for (let i=0; i<25; i++) {
      await page.keyboard.down('KeyW')
      await page.waitForTimeout(1900)
      const now = await snapshot(page)
      track.push({i,feet:now.player.feet,locked:now.locked,target:now.focused})
      if (now.focused === 'city-table') break
    }
  } finally { await page.keyboard.up('KeyW') }
  await info.attach('walk-record',{body:JSON.stringify(track),contentType:'application/json'})
  expect(track.at(-1)?.target, JSON.stringify(track)).toBe('city-table')
  await expect(page.locator('#context')).toContainText('ЛКМ')
  await page.mouse.down({button:'left'})
  await page.mouse.up({button:'left'})
  await expect(page.locator('#city-panel')).toBeVisible()
  await expect.poll(async () => (await snapshot(page)).locked).toBe(false)
  await expect(page.locator('#city-node option')).toHaveCount(16)
  await page.locator('#city-node').selectOption('gateway')
  await expect(page.locator('#city-details')).toContainText('Core')
  const before = await snapshot(page)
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
