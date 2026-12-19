import { expect, test } from '@playwright/test'

const asset='**/art/settings-layers/sunset/foreground.webp'
const mood=(page,name)=>page.locator('[data-settings-mood="'+name+'"]')

test('Sunset uses the old stage if a layer fails and does not paint late over Night',async({page})=>{
  // Delay the genuine static asset once, then drop one request entirely.
  let release, started
  const gate=new Promise(resolve=>{release=resolve})
  const firstRequest=new Promise(resolve=>{started=resolve})
  let attempts=0
  await page.route(asset,async route=>{
    if(route.request().method()!=='GET') return route.continue()
    if(++attempts===1){
      started()
      await gate
      await route.continue()
    }else await route.abort()
  })
  await page.goto('/?qa=1')
  await expect(page.locator('#enter')).toBeEnabled({timeout:60_000})
  await page.locator('#entry-settings').click()
  const dialog=page.getByRole('dialog',{name:'Настройки'})
  const stage=dialog.locator('.settings-stage')
  const fallback=stage.locator('.settings-scene')
  const plates=stage.locator('.settings-scenic-planes')
  await mood(page,'sunset').click()
  await firstRequest
  try {
    await expect(fallback).toBeVisible()
    await mood(page,'night').click()
    await expect(dialog).toHaveAttribute('data-settings-theme','night')
  } finally {
    release()
  }
  // The actual PNG-independent WebP decode completed: the late group exists
  // but remains hidden behind Night's pre-existing illustration.
  await expect(plates).toHaveCount(1)
  await expect(plates).toBeHidden()
  await expect(fallback).toHaveAttribute('src','./art/settings-stage/night.webp')
  await mood(page,'sunset').click()
  await expect(stage).toHaveAttribute('data-scenery','layered')
  await expect(plates).toBeVisible()
  const visible=await plates.locator('img').evaluateAll(async images=>Promise.all(images.map(async image=>{
    const response=await fetch(image.currentSrc,{method:'HEAD'})
    return [image.dataset.plane,response.status,response.headers.get('content-type'),image.naturalWidth,image.naturalHeight]
  })))
  expect(visible).toEqual([
    ['sky',200,'image/webp',704,452],
    ['distance',200,'image/webp',704,452],
    ['foreground',200,'image/webp',704,452],
  ])

  // Fresh document: force the missing-layer path without the in-memory cache.
  const failed=page.waitForEvent('requestfailed',{predicate:request=>request.url().endsWith('/art/settings-layers/sunset/foreground.webp')})
  await page.reload()
  await expect(page.locator('#enter')).toBeEnabled({timeout:60_000})
  await page.locator('#entry-settings').click()
  await expect(dialog).toHaveAttribute('data-settings-theme','sunset')
  await failed
  expect(attempts).toBeGreaterThanOrEqual(2)
  await expect(fallback).toBeVisible()
  await expect(fallback).toHaveAttribute('src','./art/settings-stage/sunset.webp')
  await expect.poll(()=>fallback.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true)
  await expect(plates).toHaveCount(0)
  await mood(page,'night').click()
  await expect(dialog).toHaveAttribute('data-settings-theme','night')
  await expect(dialog.locator('#resume')).toBeEnabled()
})
