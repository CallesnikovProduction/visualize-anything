import { expect, test } from '@playwright/test'

const asset=phase=>'**/art/settings-layers/'+phase+'/foreground.webp'
const card=(page,name)=>page.locator('[data-settings-mood="'+name+'"]')
const assetsPath='/art/settings-layers/'

async function openSettings(page,beforeOpen=()=>{}){
  await page.goto('/?qa=1')
  await expect(page.locator('#enter')).toBeEnabled({timeout:60_000})
  await beforeOpen()
  await page.locator('#entry-settings').click()
  const dialog=page.getByRole('dialog',{name:'Настройки'})
  await expect(dialog).toBeVisible()
  const stage=dialog.locator('.settings-stage')
  return { dialog,stage,plates:stage.locator('.settings-scenic-planes'),fallback:stage.locator('.settings-scene') }
}

async function expectLayered(view,mood,folder=mood){
  const {dialog,stage,plates,fallback}=view
  await expect(dialog).toHaveAttribute('data-settings-theme',mood)
  await expect(stage).toHaveAttribute('data-scenery','layered')
  await expect(plates).toHaveCount(1)
  await expect(plates).toHaveAttribute('data-settings-scene-mood',mood)
  await expect(plates).toBeVisible()
  await expect(fallback).toBeHidden()
  const visible=await plates.locator('img').evaluateAll(async images=>Promise.all(images.map(async image=>{
    const response=await fetch(image.currentSrc,{method:'HEAD'})
    return [image.dataset.plane,response.status,response.headers.get('content-type'),image.naturalWidth,image.naturalHeight,new URL(image.currentSrc).pathname]
  })))
  expect(visible).toEqual(['sky','distance','foreground'].map(plane=>[plane,200,'image/webp',704,452,assetsPath+folder+'/'+plane+'.webp']))
}

test('a failed phase leaves the existing art visible and selection can recover',async({page})=>{
  // These fixtures drop real requests. They do not enable a production test mode.
  let allowNight=false
  await page.route(asset('night'),route=>allowNight ? route.continue() : route.abort())
  await page.route(asset('sunset'),route=>route.abort())
  const view=await openSettings(page)
  await expectLayered(view,'twilight')
  for(const phase of ['sunset','night']){
    const failed=page.waitForEvent('requestfailed',{predicate:req=>req.url().endsWith(assetsPath+phase+'/foreground.webp')})
    await card(page,phase).click()
    await failed
    await expect(view.dialog).toHaveAttribute('data-settings-theme',phase)
    await expect(view.fallback).toBeVisible()
    await expect(view.fallback).toHaveAttribute('src','./art/settings-stage/'+phase+'.webp')
    await expect.poll(()=>view.fallback.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true)
    await expect(view.plates).toHaveCount(0)
    await expect(view.dialog.locator('#resume')).toBeEnabled()
  }
  allowNight=true
  await card(page,'twilight').click()
  await expectLayered(view,'twilight')
  await card(page,'night').click()
  await expectLayered(view,'night')
})

test('scenery is lazy and an out-of-order decode never replaces the current phase',async({page})=>{
  const requests=[]
  page.on('request',request=>{
    if(request.method()==='GET'&&request.url().includes(assetsPath)) requests.push(new URL(request.url()).pathname)
  })
  const held=Promise.withResolvers()
  const release=Promise.withResolvers()
  await page.route(asset('day'),async route=>{
    if(route.request().method()!=='GET') return route.continue()
    held.resolve()
    await release.promise
    await route.continue()
  })
  const view=await openSettings(page,()=>expect(requests).toEqual([]))
  await expectLayered(view,'twilight')
  expect(new Set(requests.map(url=>url.split('/')[3]))).toEqual(new Set(['twilight']))
  await card(page,'daylight').click()
  await held.promise
  let dayLoaded
  try {
    await expect(view.fallback).toBeVisible()
    await card(page,'night').click()
    await expectLayered(view,'night')
    dayLoaded=page.waitForEvent('requestfinished',{predicate:req=>req.url().endsWith(assetsPath+'day/foreground.webp')})
  } finally { release.resolve() }
  await dayLoaded
  await expectLayered(view,'night')
  const dayRequests=requests.filter(url=>url.includes(assetsPath+'day/')).length
  await card(page,'daylight').click()
  await expectLayered(view,'daylight','day')
  expect(requests.filter(url=>url.includes(assetsPath+'day/'))).toHaveLength(dayRequests)
  await card(page,'sunset').click()
  await expectLayered(view,'sunset')
  await page.keyboard.press('Escape')
  await expect(view.dialog).toBeHidden()
  await page.locator('#entry-settings').click()
  await expectLayered(view,'sunset')
})
