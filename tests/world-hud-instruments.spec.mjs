import { expect, test } from '@playwright/test'

const snapshot = page => page.evaluate(() => window.__visualizeQA.snapshot())
const preferencesKey = 'visualize-anything.preferences.1'
const moodInk = { twilight:'rgb(228, 187, 255)',night:'rgb(175, 197, 255)',daylight:'rgb(158, 229, 255)',sunset:'rgb(255, 206, 148)' }
async function verifyGlass(page,inset){
  const surfaces=await page.locator('#hud .world-instrument').evaluateAll(nodes=>nodes.map(node=>{
    const plate=getComputedStyle(node,'::before')
    return {
      id:node.id, top:parseFloat(plate.top), bottom:parseFloat(plate.bottom),
      radius:parseFloat(plate.borderTopLeftRadius), gradient:plate.backgroundImage.includes('linear-gradient'),
      filter:plate.backdropFilter, animation:plate.animationName,
    }
  }))
  expect(surfaces).toHaveLength(3)
  for(const plate of surfaces){
    expect(plate,plate.id).toMatchObject({top:inset,bottom:inset,radius:17,gradient:true,filter:'none',animation:'none'})
  }
}
test.use({ hasTouch:true })

test('world instruments preserve focus, atmosphere actions, HUD hiding and phone layout',async({ page },info)=>{
  test.setTimeout(145_000)
  await page.emulateMedia({ reducedMotion:'reduce' })
  await page.setViewportSize({ width:1400,height:860 })
  await page.addInitScript(key=>localStorage.setItem(key,JSON.stringify({ quality:'low',atmosphere:'sunset' })),preferencesKey)
  const errors=[]
  page.on('pageerror',error=>errors.push(String(error)))
  await page.goto('/?qa=1')
  await expect(page.locator('#enter')).toBeEnabled({ timeout:60_000 })
  expect(await page.evaluate(()=>window.__visualizeQA.capture('arrival',24,true).startsWith('data:image/png'))).toBe(true)

  const settings=page.getByRole('button',{ name:'Настройки',exact:true }).filter({visible:true}).first()
  const worldSettings=page.locator('#settings')
  const mode=page.locator('#world-mode')
  await expect(worldSettings).toHaveAttribute('aria-keyshortcuts','Escape')
  await expect(worldSettings).toHaveAccessibleName('Настройки')
  await verifyGlass(page,4)
  await settings.click()
  await expect(page.getByRole('dialog',{ name:'Настройки' })).toBeVisible()
  await expect(page.locator('#settings-nav-general')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('#settings-panel')).toBeHidden()
  await expect(worldSettings).toBeFocused()

  for(const [id,label] of [['twilight','Сумерки'],['night','Ночь'],['daylight','Дневной свет'],['sunset','Закат']]){
    await mode.press('Space')
    await expect(mode).toHaveAccessibleName('Время суток: '+label)
    await expect(page.locator('#world-mode-label')).toHaveText(label)
    await expect(page.locator('#world-mode-label')).toHaveCSS('color',moodInk[id])
    await expect(mode.locator('[data-hud-mood]:visible')).toHaveCount(1)
    await expect(mode.locator('[data-hud-mood='+id+']')).toBeVisible()
    expect((await snapshot(page)).atmosphere).toBe(id)
  }

  await page.locator('#enter').click()
  await expect.poll(async()=> (await snapshot(page)).locked,{timeout:30_000}).toBe(true)
  await expect.poll(async()=> (await snapshot(page)).panel,{timeout:30_000}).toBe('none')
  await page.setViewportSize({width:320,height:680})
  const liveMap=page.locator('.minimap-compact')
  await expect(liveMap).toBeVisible()
  expect(await liveMap.evaluate(map=>{
    const a=map.getBoundingClientRect()
    return a.width>0&&a.height>0&&[...document.querySelectorAll('#hud .world-instrument')].every(instrument=>{
      const b=instrument.getBoundingClientRect()
      return a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom
    })
  })).toBe(true)
  await page.setViewportSize({width:1400,height:860})
  await page.keyboard.press('KeyH')
  await expect(page.locator('#hud')).toBeHidden()
  await expect(page.locator('#viewport canvas')).toBeVisible()
  await page.keyboard.press('KeyH')
  await expect(worldSettings).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#settings-panel')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#settings-panel')).toBeHidden()
  await expect(page.locator('#viewport')).toBeFocused()

  // The same playable ruin camera and time across all captures; no mocked background.
  const framed=()=>page.evaluate(()=>window.__visualizeQA.capture('ruins',24).startsWith('data:image/png'))
  expect(await page.evaluate(()=>window.__visualizeQA.view('ruins'))).toBe(true)
  await expect(page.locator('#region')).toHaveText('Затопленные руины')
  expect(await framed()).toBe(true)
  await verifyGlass(page,4)
  const desktopLocation=await page.locator('#world-location').evaluate(host=>{
    const plate=getComputedStyle(host,'::before')
    const label=host.querySelector('#region')
    const {width,height}=host.getBoundingClientRect()
    return { width, labelHeight:label.getBoundingClientRect().height,
      lineHeight:parseFloat(getComputedStyle(label).lineHeight),
      opticalHeight:height-parseFloat(plate.top)-parseFloat(plate.bottom) }
  })
  expect(desktopLocation.width).toBeLessThanOrEqual(190)
  expect(desktopLocation.labelHeight).toBe(desktopLocation.lineHeight)
  expect(desktopLocation.opticalHeight).toBe(36)
  await page.screenshot({ path:info.outputPath('world-hud-1400.png'),animations:'disabled' })
  await page.evaluate(()=>window.__visualizeQA.look('daylight'))

  for (const width of [390,320]) {
    await page.setViewportSize({width,height:width===390?760:680})
    expect(await framed()).toBe(true)
    await verifyGlass(page,5)
    const boxes=await page.evaluate(()=>{
      const rect=id=>document.getElementById(id).getBoundingClientRect()
      const place=rect('world-location'), clock=rect('world-mode'), settings=rect('settings')
      const heading=rect('heading'), label=document.getElementById('region')
      return { noOverflow:document.documentElement.scrollWidth<=window.innerWidth,
        touches:[clock,settings].every(box=>box.width>=44&&box.height>=44),
        placesSeparate:place.right<=clock.left,topSeparate:heading.right<=settings.left,
        locationFit:label.scrollWidth<=label.clientWidth}
    })
    expect(boxes).toEqual({ noOverflow:true,touches:true,placesSeparate:true,topSeparate:true,locationFit:true })
    await expect(worldSettings).toHaveAccessibleName('Настройки')
    await expect(mode).toHaveAccessibleName('Время суток: Дневной свет')
    await page.screenshot({ path:info.outputPath('world-hud-'+width+'.png'),animations:'disabled' })
    if(width===320){
      await expect(page.locator('.wordmark > div')).toHaveCSS('clip-path','inset(50%)')
      expect(await page.locator('.wordmark').ariaSnapshot()).toContain('VISUALIZE')
      const logo=await page.locator('.brand-rune').boundingBox(), heading=await page.locator('#heading').boundingBox()
      expect(logo.x+logo.width).toBeLessThan(heading.x)
      await mode.tap()
      await expect(mode).toHaveAccessibleName('Время суток: Закат')
      await worldSettings.tap()
      await expect(page.locator('#settings-nav-general')).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(page.locator('#viewport')).toBeFocused()
    } else {
      await expect(page.locator('.wordmark > div')).toHaveCSS('clip-path','none')
    }
  }
  expect(errors).toEqual([])
})
