import { expect, test } from '@playwright/test'

const snapshot = page => page.evaluate(() => window.__visualizeQA.snapshot())
const preferencesKey = 'visualize-anything.preferences.1'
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
    await expect(mode.locator('[data-hud-mood]:visible')).toHaveCount(1)
    await expect(mode.locator('[data-hud-mood='+id+']')).toBeVisible()
    expect((await snapshot(page)).atmosphere).toBe(id)
  }

  await page.locator('#enter').click()
  await expect.poll(async()=> (await snapshot(page)).locked,{timeout:30_000}).toBe(true)
  await expect.poll(async()=> (await snapshot(page)).panel,{timeout:30_000}).toBe('none')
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
  await page.screenshot({ path:info.outputPath('world-hud-1400.png'),animations:'disabled' })
  await page.evaluate(()=>window.__visualizeQA.look('daylight'))

  for (const width of [390,320]) {
    await page.setViewportSize({width,height:width===390?760:680})
    expect(await framed()).toBe(true)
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
