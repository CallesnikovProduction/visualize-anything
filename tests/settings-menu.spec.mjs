import { expect, test } from '@playwright/test'
const key=(page,section)=>page.locator('[data-settings-section='+section+']')
const card=(page,mood)=>page.locator('[data-settings-mood='+mood+']')
const state=page=>page.evaluate(()=>window.__visualizeQA.snapshot())
const focus=page=>page.evaluate(()=>document.activeElement.id)
const shot=(page,info,name)=>page.screenshot({path:info.outputPath(name),animations:'disabled'})
const frozenWorld=page=>page.evaluate(()=>window.__visualizeQA.capture('arrival',24,true))
async function verifyTheme(page,dialog,mood){
  const chosen=card(page,mood)
  await expect(dialog).toHaveAttribute('data-settings-theme',mood)
  await expect(dialog.locator('[data-settings-mood][aria-pressed="true"]')).toHaveCount(1)
  await expect(chosen).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('#atmosphere')).toHaveValue(mood)
  await expect.poll(async()=>(await state(page)).atmosphere).toBe(mood)
  const phase=mood==='daylight'?'day':mood
  const art='./art/settings-stage/'+phase
  const thumbnail=chosen.locator('.settings-look-frame img')
  await expect(thumbnail).toHaveAttribute('src',art+'-card.webp')
  await expect.poll(()=>thumbnail.evaluate(img=>img.complete&&img.naturalWidth>0&&img.naturalWidth/img.naturalHeight===16/9)).toBe(true)
  const stage=dialog.locator('.settings-stage')
  const scene=stage.locator('.settings-scene')
  await expect(scene).toHaveAttribute('src',art+'.webp')
  await expect(stage).toHaveAttribute('aria-hidden','true')
  await expect.poll(()=>scene.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true)
  const surface=await stage.evaluate(node=>{
    const image=node.querySelector('img')
    const controls=node.nextElementSibling
    const artBox=node.getBoundingClientRect()
    const controlBox=controls.getBoundingClientRect()
    const css=getComputedStyle(image)
    const stageCss=getComputedStyle(node)
    const controlCss=getComputedStyle(controls)
    return {
      sharp:css.imageRendering==='pixelated'&&css.filter==='none',
      inert:stageCss.pointerEvents==='none',
      faded:stageCss.maskImage.includes('gradient'),
      independent:controls.classList.contains('settings-card')&&!controls.contains(image),
      spaced:artBox.width>controlBox.width&&artBox.height>100,
      unboxed:controlCss.backgroundColor==='rgba(0, 0, 0, 0)'&&controlCss.borderTopWidth==='0px'&&controlCss.boxShadow==='none',
    }
  })
  expect(surface).toEqual({sharp:true,inert:true,faded:true,independent:true,spaced:true,unboxed:true})
}

test('compact settings open over the world, theme previews are live and sections show only real actions',async({page},info)=>{
  test.setTimeout(145_000)
  await page.setViewportSize({width:1120,height:760})
  await page.goto('/?qa=1')
  await expect(page.locator('#enter')).toBeEnabled({timeout:60_000})
  // Use the game's actual scene at a fixed viewpoint for screenshots, not a mock background.
  const before=await frozenWorld(page)
  expect(before.startsWith('data:image/png')).toBe(true)
  await page.locator('#entry-settings').click()
  const dialog=page.getByRole('dialog',{name:'Настройки'})
  await expect(dialog).toBeVisible()
  await expect.poll(()=>focus(page)).toBe('settings-nav-general')
  await expect(page.locator('[data-settings-mood]')).toHaveCount(4)
  await expect.poll(()=>dialog.locator('.settings-look img').evaluateAll(images=>images.every(image=>image.complete&&image.naturalWidth>0))).toBe(true)
  await verifyTheme(page,dialog,'twilight')
  expect(await frozenWorld(page)).toBe(before)
  const ink=await dialog.locator('[data-settings-mood]').evaluateAll(items=>items.map(node=>getComputedStyle(node).color))
  expect(new Set(ink).size).toBe(4)
  expect(await dialog.evaluate(node=>getComputedStyle(node).backdropFilter)).toContain('blur')
  const composition=await dialog.evaluate(panel=>{
    const nav=panel.querySelector('.settings-menu').getBoundingClientRect()
    const content=panel.querySelector('.settings-content-frame').getBoundingClientRect()
    const heading=panel.querySelector('.settings-heading').getBoundingClientRect()
    const layout=panel.querySelector('.settings-card').getBoundingClientRect()
    return {width:layout.width,navPortion:nav.width/layout.width,gutter:content.left-nav.right,air:Math.min(content.top,nav.top)-heading.bottom}
  })
  expect(composition.width).toBeLessThan(1010)
  expect(composition.navPortion).toBeGreaterThan(.21)
  expect(composition.navPortion).toBeLessThan(.27)
  expect(composition.gutter).toBeGreaterThanOrEqual(12)
  expect(composition.air).toBeGreaterThanOrEqual(15)
  expect(await dialog.locator('.settings-aura').evaluate(node=>getComputedStyle(node,'::before').animationName)).toBe('settings-aura')
  await shot(page,info,'settings-desktop.png')

  for(const mood of ['daylight','night','sunset']){
    await card(page,mood).click()
    await verifyTheme(page,dialog,mood)
    expect((await frozenWorld(page)).startsWith('data:image/png')).toBe(true)
    await shot(page,info,'settings-desktop-'+mood+'.png')
  }
  await expect(card(page,'twilight')).toHaveAttribute('aria-pressed','false')
  await page.setViewportSize({width:1200,height:800})
  expect((await frozenWorld(page)).startsWith('data:image/png')).toBe(true)
  await shot(page,info,'settings-wide-sunset.png')
  await key(page,'graphics').click()
  await expect(card(page,'sunset')).toBeHidden()
  await expect(page.locator('#quality')).toBeVisible()
  await page.locator('#quality').selectOption('low')
  await page.locator('#hide-hud').check()
  await expect(page.locator('#app')).toHaveAttribute('data-hud-hidden','true')
  await key(page,'controls').click()
  await expect(page.locator('#settings-controls')).toContainText('Прыжок')
  await expect(page.locator('#quality')).toBeHidden()
  await key(page,'minimap').click()
  await expect(page.locator('#map-enabled')).toBeVisible()
  await expect(page.locator('#open-map')).toBeVisible()
  await expect(dialog.getByRole('button',{name:'Мастерская города'})).toBeVisible()
  await expect(dialog.getByText('Голограммы агентов',{exact:true})).toHaveCount(0)

  await key(page,'general').click()
  await page.emulateMedia({reducedMotion:'reduce'})
  expect(await dialog.locator('.settings-aura').evaluate(node=>getComputedStyle(node,'::before').animationName)).toBe('none')
  for(const width of [390,320]){
    await page.setViewportSize({width,height:width===390?760:680})
    expect((await frozenWorld(page)).startsWith('data:image/png')).toBe(true)
    await verifyTheme(page,dialog,'sunset')
    const bounds=await dialog.evaluate(panel=>{
      const card=panel.querySelector('.settings-card')
      const all=[...panel.querySelectorAll('.settings-nav-key,.settings-look,#resume')].map(node=>[node.offsetWidth,node.offsetHeight])
      return { viewport:window.innerWidth,scroll:panel.scrollWidth,card:card.offsetWidth,touch:all.every(([w,h])=>w>=44&&h>=44) }
    })
    expect(bounds.scroll).toBeLessThanOrEqual(bounds.viewport)
    expect(bounds.card).toBeLessThan(bounds.viewport)
    expect(bounds.touch).toBe(true)
    await shot(page,info,'settings-'+width+'.png')
  }
  await card(page,'night').scrollIntoViewIfNeeded()
  await card(page,'night').click()
  await verifyTheme(page,dialog,'night')
  const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('visualize-anything.preferences.1')))
  expect(stored.atmosphere).toBe('night')
  await page.locator('#quality').scrollIntoViewIfNeeded()
  await page.locator('#quality').selectOption('balanced')
  await expect.poll(async()=>(await state(page)).quality).toBe('balanced')
  await page.locator('#hide-hud').uncheck()
  await expect(page.locator('#app')).toHaveAttribute('data-hud-hidden','false')
  await expect(page.locator('#resume')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect.poll(()=>focus(page)).toBe('entry-settings')
  await page.locator('#entry-settings').click()
  await expect(dialog).toBeVisible()
  await verifyTheme(page,dialog,'night')
  await page.locator('#resume').click()
  await expect(dialog).toBeHidden()
  await expect.poll(()=>focus(page)).toBe('entry-settings')
})
