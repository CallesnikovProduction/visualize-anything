import { expect,test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const snapshot=page=>page.evaluate(()=>window.__visualizeQA.snapshot().cityProjection)
const screenshot=(page,name,info)=>page.screenshot({path:info.outputPath(name),animations:'disabled'})
const worldFrame=page=>page.evaluate(()=>window.__visualizeQA.capture('city',24,true))
const writeFrame=(frame,path)=>writeFile(path,Buffer.from(frame.split(',')[1],'base64'))
const digest=frame=>createHash('sha256').update(frame).digest('hex')
const altarDifference=(page,frames)=>page.evaluate(async sources=>{
  const data=await Promise.all(sources.map(async source=>{
    const image=new Image()
    image.src=source
    await image.decode()
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true})
    canvas.width=image.width; canvas.height=image.height
    ctx.drawImage(image,0,0)
    return ctx.getImageData(Math.round(image.width*.41),Math.round(image.height*.346),Math.round(image.width*.136),Math.round(image.height*.228)).data
  }))
  const baseline=data[0]
  return data.slice(1).map(next=>{
    let total=0
    for(let i=0;i<baseline.length;i++) if(i%4!==3) total+=Math.abs(next[i]-baseline[i])
    return total/(baseline.length*.75)
  })
},frames)

const studio=page=>page.locator('#city-studio-panel')
const lotSelect=page=>page.locator('#city-lot-select')
async function settings(page){
  await page.locator('#entry-settings').click()
  await page.locator('#quality').selectOption('low')
}
async function boot(page){
  await page.goto('/?qa=1')
  await expect(page.locator('#enter')).toBeEnabled({timeout:60_000})
}
async function openStudio(page){
  await page.locator('#settings-city-studio').click()
  await expect(studio(page)).toBeVisible()
  await expect(page.locator('#neon-studio-viewport canvas')).toBeVisible()
}
async function putLot(page){
  const lot=lotSelect(page)
  const before=await lot.inputValue()
  await page.locator('[data-city-action="add"][data-catalog-id]:visible').first().click()
  await expect.poll(()=>lot.inputValue()).not.toBe(before)
  return lot.inputValue()
}

test('studio draft and publication are distinct; approved pixels reach the existing altar',async({page},info)=>{
  test.setTimeout(180_000)
  await page.setViewportSize({width:1344,height:820})
  await page.emulateMedia({reducedMotion:'reduce'})
  const errors=[], external=[]
  page.on('pageerror',error=>errors.push(String(error)))
  page.on('request',req=>{if(/^https?:/.test(req.url())&&new URL(req.url()).hostname!=='127.0.0.1') external.push(req.url())})
  await boot(page); await settings(page)
  const original=await snapshot(page)
  expect(original).toMatchObject({mode:'default',revision:0,attached:true})
  const before=await worldFrame(page)
  expect(before).toMatch(/^data:image\/png;base64,/)
  await writeFrame(before,info.outputPath('neon-altar-before.png'))
  await openStudio(page)
  await screenshot(page,'neon-studio.png',info)
  for(const [category,count] of [['tower',10],['house',15],['home',10],['landscape',4]]){
    await page.locator('[data-city-category="'+category+'"]').click()
    await expect(page.locator('[data-city-action="add"][data-catalog-id]')).toHaveCount(count)
  }
  await page.locator('[data-city-category="home"]').click()
  await lotSelect(page).selectOption('')
  const first=await putLot(page)
  expect(first).toBeTruthy()
  const second=await putLot(page)
  expect(second).toBeTruthy()
  expect(second).not.toBe(first)
  const floors=page.locator('#city-lot-floors')
  const min=await floors.getAttribute('min')
  const max=await floors.getAttribute('max')
  const prior=await floors.inputValue()
  if(min!==null&&max!==null&&min!==max){
    const changed=prior===max?min:max
    await floors.press(changed===max?'End':'Home')
    await floors.blur()
    await lotSelect(page).selectOption(first)
    await lotSelect(page).selectOption(second)
    await expect(floors).toHaveValue(changed)
  }
  await page.locator('#city-lot-palette').selectOption('cyan')
  await page.locator('#city-lot-orientation').selectOption('1')
  const persisted=await page.evaluate(()=>JSON.parse(localStorage.getItem('visualize-anything.city-studio.v1')))
  const a=persisted.draft.lots.find(lot=>lot.id===first),b=persisted.draft.lots.find(lot=>lot.id===second)
  expect(b.palette).toBe('cyan')
  expect(b.orientation).toBe(1)
  expect(Math.abs(a.x-b.x)+Math.abs(a.z-b.z)).toBe(1)
  expect(persisted.published).toBeNull()
  expect(await snapshot(page)).toEqual(original)
  expect(digest(await worldFrame(page))).toBe(digest(before))
  await page.locator('#city-studio-publish').click()
  await expect.poll(()=>snapshot(page)).not.toEqual(original)
  const approved=await snapshot(page)
  expect(approved).toMatchObject({mode:'published',revision:1,attached:true,lotCount:persisted.draft.lots.length})
  expect(approved.blockCount).toBeGreaterThan(original.blockCount)
  await info.attach('altar-geometry',{body:JSON.stringify({before:original,after:approved}),contentType:'application/json'})
  const after=await worldFrame(page)
  expect(after).toMatch(/^data:image\/png;base64,/)
  expect(digest(after)).not.toBe(digest(before))
  await writeFrame(after,info.outputPath('neon-altar-published.png'))
  if(!await studio(page).isVisible()){
    if(!await page.locator('#settings-city-studio').isVisible()) await settings(page)
    await openStudio(page)
  }
  await page.locator('#city-studio-published').click()
  await expect(page.locator('[data-city-action="add"][data-catalog-id]').first()).toBeDisabled()
  await page.locator('#city-studio-draft').click()
  const unpublished=await putLot(page)
  expect(unpublished).toBeTruthy()
  expect(await snapshot(page)).toEqual(approved)
  await page.reload()
  await expect(page.locator('#enter')).toBeEnabled({timeout:60_000})
  await settings(page)
  expect(await snapshot(page)).toEqual(approved)
  const reloaded=await worldFrame(page)
  // Surrounding light can still be settling on the first frame after reload.
  // Check real pixels on the city as well as exact live instance count/matrix/colors.
  const [unpublishedContrast, reloadContrast]=await altarDifference(page,[after,before,reloaded])
  expect(unpublishedContrast).toBeGreaterThan(20)
  expect(reloadContrast).toBeLessThan(unpublishedContrast*.15)
  await info.attach('altar-pixel-continuity',{body:JSON.stringify({unpublishedContrast,reloadContrast}),contentType:'application/json'})
  await openStudio(page)
  await lotSelect(page).selectOption(unpublished)
  await expect(lotSelect(page)).toHaveValue(unpublished)
  await page.keyboard.press('Escape')
  await expect(studio(page)).toBeHidden()
  await expect(page.locator('#settings-city-studio')).toBeFocused()
  expect(errors).toEqual([])
  expect(external).toEqual([])
})
