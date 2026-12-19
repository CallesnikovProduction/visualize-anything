import type {
  CityLot, CityStudioPort, CityStudioSnapshot,
} from '../../visualization/neon-city/CityStudioModel'
import { CITY_GRID, CITY_PALETTES } from '../../visualization/neon-city/CityStudioModel'
import { neonAsset, neonCatalog } from '../../visualization/neon-city/cityCatalog'
import type { NeonRenderLayers } from '../../visualization/neon-city/neonRenderer'
import { mountNeonRenderer, paintNeonThumbnail } from '../../visualization/neon-city/neonRenderer'
import { cityIcon, cityStudioMarkup } from './NeonCityStudioMarkup'
import './neon-city-studio.css'

export interface CityStudioView {
  readonly panel: HTMLElement
  show(): void
  hide(): void
  focus(): void
  update(elapsedSeconds:number): void
  dispose(): void
}

type CatalogCategory = typeof neonCatalog[number]['category']
type Category = 'all' | CatalogCategory
type Mode = 'draft' | 'published'
const groups: ReadonlyArray<{id: Category; title:string; icon: Parameters<typeof cityIcon>[0]}> = [
  {id:'all', title:'Все', icon:'buildings'}, {id:'tower', title:'Башни', icon:'tower'},
  {id:'house', title:'Дома', icon:'house'}, {id:'home', title:'Усадьбы', icon:'home'},
  {id:'landscape', title:'Природа', icon:'landscape'},
]
const paletteIds = new Set<string>(CITY_PALETTES)

function child<T extends HTMLElement>(panel:HTMLElement,id:string):T {
  const match=panel.querySelector<T>('#'+id)
  if(!match) throw new Error('Missing Neon City Studio control: '+id)
  return match
}

const option = (value:string,label:string):HTMLOptionElement => {
  const element=document.createElement('option')
  element.value=value
  element.textContent=label
  return element
}

/** DOM and camera lifecycle only; geometry, plan data and persistence are owned externally. */
class StudioView implements CityStudioView {
  readonly panel = document.createElement('section')
  readonly #renderer: ReturnType<typeof mountNeonRenderer>
  readonly #abort = new AbortController()
  readonly #stop: ()=>void
  readonly #observer: ResizeObserver
  readonly #lotList: HTMLSelectElement
  readonly #floors: HTMLInputElement
  readonly #emission: HTMLInputElement
  readonly #orientation: HTMLSelectElement
  readonly #palette: HTMLSelectElement
  readonly #width: HTMLSelectElement
  readonly #depth: HTMLSelectElement
  readonly #catalog: HTMLElement
  readonly #categories: HTMLElement
  readonly #draftTab: HTMLButtonElement
  readonly #publishedTab: HTMLButtonElement
  readonly #previous: HTMLButtonElement
  readonly #next: HTMLButtonElement
  readonly #status: HTMLElement
  readonly #removeButton: HTMLButtonElement
  readonly #undoButton: HTMLButtonElement
  readonly #publishButton: HTMLButtonElement
  readonly #preview: HTMLCanvasElement
  #mode: Mode = 'draft'
  #firstOpen = true
  #applying = false
  #filter: Category = 'all'
  #layers: NeonRenderLayers = { buildings:true,roads:true,nature:true,water:true }
  #publishedSelection: string|null = null
  #lotKey = ''
  #previewKey = ''
  #message: { text:string; error:boolean } | undefined

  constructor(host:HTMLElement,private readonly port:CityStudioPort,onClose:()=>void) {
    this.panel.id='city-studio-panel'
    this.panel.className='city-studio-screen'
    this.panel.hidden=true
    this.panel.setAttribute('role','dialog')
    this.panel.setAttribute('aria-modal','true')
    this.panel.setAttribute('aria-labelledby','city-studio-title')
    this.panel.setAttribute('aria-describedby','city-studio-description')
    this.panel.innerHTML=cityStudioMarkup()
    host.append(this.panel)

    const widget=<T extends HTMLElement>(id:string)=>child<T>(this.panel,id)
    const scene=widget('neon-studio-viewport')
    this.#renderer=mountNeonRenderer(scene)
    this.#lotList=widget('city-lot-select')
    this.#floors=widget('city-lot-floors')
    this.#emission=widget('city-lot-emission')
    this.#orientation=widget('city-lot-orientation')
    this.#palette=widget('city-lot-palette')
    this.#width=widget('city-lot-width')
    this.#depth=widget('city-lot-depth')
    this.#preview=widget('city-lot-preview')
    this.#catalog=widget('city-stock-list')
    this.#categories=widget('city-studio-categories')
    this.#draftTab=widget('city-studio-draft')
    this.#publishedTab=widget('city-studio-published')
    this.#previous=widget('city-stock-prev')
    this.#next=widget('city-stock-next')
    this.#status=widget('city-studio-status')
    this.#removeButton=widget('city-studio-remove')
    this.#undoButton=widget('city-studio-undo')
    this.#publishButton=widget('city-studio-publish')
    this.#floors.max=String(CITY_GRID.maxFloors)
    this.#emission.min='0'
    this.#emission.max='100'
    this.#emission.step='1'

    const events={signal:this.#abort.signal}
    for(const input of this.panel.querySelectorAll<HTMLInputElement>('input[data-city-layer]')){
      input.addEventListener('change',()=>{
        const layer=input.dataset.cityLayer
        if(layer==='buildings'||layer==='roads'||layer==='nature'||layer==='water'){
          this.#layers={...this.#layers,[layer]:input.checked}
          this.refresh()
        }
      },events)
    }
    const button=(id:string,action:()=>void)=>widget(id).addEventListener('click',action,events)
    button('city-studio-return',onClose)
    button('city-studio-draft',()=>this.switchTo('draft'))
    button('city-studio-published',()=>this.switchTo('published'))
    button('city-studio-zoom-in',()=>this.#renderer.zoom(1.16))
    button('city-studio-zoom-out',()=>this.#renderer.zoom(1/1.16))
    button('city-studio-zoom-reset',()=>this.#renderer.resetView())
    button('city-stock-prev',()=>this.scrollCatalog(-1))
    button('city-stock-next',()=>this.scrollCatalog(1))
    button('city-studio-remove',()=>this.remove())
    button('city-studio-undo',()=>this.perform('Отменено последнее изменение.','Нет изменений для отмены.',()=>this.port.undo()))
    button('city-studio-publish',()=>this.perform('Город опубликован на алтаре.','Не удалось опубликовать город.',()=>this.port.publish()))

    scene.addEventListener('click',event=>{
      const id=this.#renderer.pick(event.clientX,event.clientY)
      if(id) this.select(id)
    },events)
    this.#categories.addEventListener('click',event=>{
      const button=(event.target instanceof Element) ? event.target.closest<HTMLButtonElement>('[data-city-category]') : null
      const filter=groups.find(group=>group.id===button?.dataset.cityCategory)?.id
      if(!filter || filter===this.#filter) return
      this.#filter=filter
      this.renderCatalog()
    },events)
    this.#catalog.addEventListener('click',event=>{
      const button=(event.target instanceof Element) ? event.target.closest<HTMLButtonElement>('[data-catalog-id]') : null
      const entry=button && neonAsset(button.dataset.catalogId ?? '')
      if(!entry || this.#mode!=='draft') return
      this.perform('Участок добавлен к плану.','Рядом нет места для этого участка.',()=>this.port.add(entry.id))
    },events)
    this.#catalog.addEventListener('scroll',()=>this.syncCatalogArrows(),{...events,passive:true})
    this.#lotList.addEventListener('change',()=>this.select(this.#lotList.value||null),events)
    this.#floors.addEventListener('input',()=>this.dial(this.#floors,'city-lot-floors-value'),events)
    this.#emission.addEventListener('input',()=>this.dial(this.#emission,'city-lot-emission-value','%'),events)
    this.#floors.addEventListener('change',()=>this.edit({floors:this.#floors.valueAsNumber}),events)
    this.#emission.addEventListener('change',()=>this.edit({emission:this.#emission.valueAsNumber}),events)
    this.#palette.addEventListener('change',()=>{
      if(paletteIds.has(this.#palette.value)) this.edit({palette:this.#palette.value as CityLot['palette']})
    },events)
    this.#width.addEventListener('change',()=>this.edit({width:Number(this.#width.value)}),events)
    this.#depth.addEventListener('change',()=>this.edit({depth:Number(this.#depth.value)}),events)
    this.#orientation.addEventListener('change',()=>{
      const orientation=Number(this.#orientation.value)
      if(orientation===0||orientation===1||orientation===2||orientation===3) this.edit({orientation})
    },events)
    this.#observer=new ResizeObserver(()=>this.syncCatalogArrows())
    this.#observer.observe(this.#catalog)
    this.#stop=port.subscribe(()=>{ if(!this.#applying&&!this.panel.hidden) this.refresh() })
    this.renderCategories()
    this.renderCatalog()
  }

  show():void {
    this.#mode='draft'
    this.#message=undefined
    this.panel.hidden=false
    this.panel.scrollTop=0
    if(this.#firstOpen){
      this.#firstOpen=false
      const state=this.port.snapshot()
      const tallest=state.draft.lots.reduce<CityLot|undefined>((top,lot)=>!top||lot.floors>top.floors?lot:top,undefined)
      if(!state.selectedId&&tallest) this.apply(()=>this.port.select(tallest.id))
    }
    this.refresh()
    this.focus()
  }
  hide():void { this.panel.hidden=true }
  focus():void { this.#draftTab.focus({preventScroll:true}) }
  update(elapsedSeconds:number):void {
    if(!this.panel.hidden) this.#renderer.tick(elapsedSeconds)
  }
  dispose():void {
    this.#abort.abort()
    this.#stop()
    this.#observer.disconnect()
    this.#renderer.dispose()
    this.panel.remove()
  }

  private switchTo(mode:Mode):void {
    if(mode==='published'&&!this.port.snapshot().published) return
    this.#mode=mode
    this.#message=undefined
    this.refresh()
  }

  private select(id:string|null):void {
    this.#message=undefined
    if(this.#mode==='published'){
      this.#publishedSelection=id
      this.refresh()
    }else{
      this.apply(()=>this.port.select(id))
      this.refresh()
    }
  }

  private remove():void {
    const id=this.port.snapshot().selectedId
    if(id) this.perform('Участок удалён.','Не удалось удалить этот участок.',()=>this.port.remove(id))
  }

  private edit(patch: Partial<Pick<CityLot,'floors'|'emission'|'orientation'|'palette'|'width'|'depth'>>):void {
    const id=this.port.snapshot().selectedId
    if(!id) return
    this.perform('Участок изменён в черновике.','Текущая конфигурация участка не допускает это изменение.',()=>this.port.modify(id,patch))
  }

  private perform(success:string,failure:string,action:()=>boolean):void {
    if(this.#mode!=='draft') return
    const accepted=this.apply(action)
    const detail=this.port.snapshot().status
    this.#message={text:detail||(accepted?success:failure),error:!accepted}
    this.refresh()
  }

  private apply<T>(action:()=>T):T {
    this.#applying=true
    try { return action() }
    finally { this.#applying=false }
  }

  private renderCategories():void {
    for(const entry of groups.filter(group=>group.id==='all'||neonCatalog.some(tile=>tile.category===group.id))){
      const button=document.createElement('button')
      button.type='button'
      button.className='nc-category'
      button.dataset.cityCategory=entry.id
      button.dataset.cityAction='category'
      button.innerHTML=cityIcon(entry.icon)
      const label=document.createElement('span')
      label.textContent=entry.title
      button.append(label)
      this.#categories.append(button)
    }
  }
  private renderCatalog():void {
    for(const button of this.#categories.querySelectorAll('button')){
      button.setAttribute('aria-pressed',String(button.dataset.cityCategory===this.#filter))
    }
    const readonly=this.#mode==='published'
    this.#catalog.replaceChildren(...neonCatalog.filter(tile=>this.#filter==='all'||tile.category===this.#filter).map(tile=>{
      const button=document.createElement('button')
      button.type='button'
      button.className='nc-stock-card'
      button.dataset.catalogId=tile.id
      button.dataset.cityAction='add'
      button.setAttribute('aria-label','Добавить '+tile.label)
      button.disabled=readonly
      const miniature=document.createElement('canvas')
      miniature.width=94
      miniature.height=64
      miniature.setAttribute('aria-hidden','true')
      const label=document.createElement('strong')
      label.textContent=tile.label
      const color=tile.category==='tower'?'violet':tile.category==='house'?'cyan':tile.category==='home'?'magenta':'cyan'
      paintNeonThumbnail(miniature,tile.id,color)
      button.append(miniature,label)
      return button
    }))
    this.#catalog.scrollLeft=0
    this.syncCatalogArrows()
  }
  private scrollCatalog(sign:-1|1):void {
    const distance=Math.max(94,this.#catalog.clientWidth*.82)
    this.#catalog.scrollBy({left:sign*distance,behavior:'auto'})
    this.syncCatalogArrows()
  }
  private syncCatalogArrows():void {
    this.#previous.disabled=this.#catalog.scrollLeft<=1
    this.#next.disabled=this.#catalog.scrollWidth-this.#catalog.clientWidth-this.#catalog.scrollLeft<=1
  }
  private dial(input:HTMLInputElement,id:string,suffix=''):void {
    child<HTMLOutputElement>(this.panel,id).textContent=input.value+suffix
  }

  private refresh():void {
    const state=this.port.snapshot()
    const readonly=this.#mode==='published' && state.published!==null
    if(!readonly) this.#mode='draft'
    const lots=readonly ? state.published!.lots : state.draft.lots
    const selectedId=readonly ? this.#publishedSelection : state.selectedId
    const selected=lots.find(lot=>lot.id===selectedId)
    this.#renderer.render({lots,layers:this.#layers,selectedId:selected?.id,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches})
    this.#draftTab.setAttribute('aria-pressed',String(!readonly))
    this.#publishedTab.setAttribute('aria-pressed',String(readonly))
    this.#publishedTab.disabled=state.published===null
    this.panel.dataset.cityStudioMode=this.#mode
    child(this.panel,'city-studio-count').textContent='Участков: '+lots.length
    child(this.panel,'city-studio-empty').hidden=lots.length>0 || readonly
    child(this.panel,'city-stock-hint').textContent=readonly
      ? 'Добавление доступно в черновике.'
      : 'Объект добавится к выбранному или последнему участку.'
    for(const button of this.#catalog.querySelectorAll('button')) button.disabled=readonly
    this.refreshLotList(lots,selected?.id)
    this.refreshInspector(selected,readonly)
    this.#removeButton.disabled=readonly||!selected
    this.#undoButton.disabled=readonly||!state.canUndo
    this.#publishButton.disabled=readonly||(!state.dirty&&state.published!==null)
    this.refreshStatus(state,readonly)
    this.syncCatalogArrows()
  }

  private refreshLotList(lots:readonly CityLot[],selected?:string):void {
    const key=lots.map(lot=>lot.id+':'+lot.catalogId).join('|')
    if(key!==this.#lotKey||this.#lotList.options.length===0){
      this.#lotKey=key
      const first=option('',lots.length?'Выберите участок':'Нет участков')
      this.#lotList.replaceChildren(first,...lots.map((lot,index)=>option(lot.id,`${index+1}. ${neonAsset(lot.catalogId)?.label ?? 'Участок'}`)))
    }
    this.#lotList.value=selected??''
    this.#lotList.disabled=lots.length===0
  }

  private refreshInspector(lot:CityLot|undefined,readonly:boolean):void {
    child(this.panel,'city-lot-info').hidden=!lot
    child(this.panel,'city-lot-controls').hidden=!lot
    const note=child(this.panel,'city-lot-empty')
    note.hidden=Boolean(lot)
    note.textContent=readonly ? 'Выберите участок, чтобы увидеть его параметры.' : 'Нажмите на здание или выберите его в списке.'
    if(!lot) return
    this.#floors.value=String(lot.floors)
    this.#emission.value=String(lot.emission)
    this.#palette.value=lot.palette
    this.#orientation.value=String(lot.orientation)
    this.#width.value=String(lot.width)
    this.#depth.value=String(lot.depth)
    this.#floors.disabled=readonly || neonAsset(lot.catalogId)?.category==='landscape'
    this.#emission.disabled=readonly
    this.#palette.disabled=readonly
    this.#orientation.disabled=readonly
    this.#width.disabled=readonly
    this.#depth.disabled=readonly
    this.dial(this.#floors,'city-lot-floors-value')
    this.dial(this.#emission,'city-lot-emission-value','%')
    child(this.panel,'city-lot-name').textContent=neonAsset(lot.catalogId)?.label??'Участок'
    child(this.panel,'city-lot-details').textContent=`${lot.width} × ${lot.depth} · X ${lot.x} / Z ${lot.z}`
    const previewKey=lot.catalogId+':'+lot.palette
    if(previewKey!==this.#previewKey) {
      this.#previewKey=previewKey
      paintNeonThumbnail(this.#preview,lot.catalogId,lot.palette)
    }
  }
  private refreshStatus(state:CityStudioSnapshot,readonly:boolean):void {
    const baseline=readonly ? 'Опубликованная версия. Только просмотр.'
      : state.published===null ? 'Черновик ещё не опубликован.'
      : state.dirty ? 'Черновик изменён; на алтаре пока прежняя версия.'
      : 'На алтаре показана эта версия.'
    this.#status.textContent=this.#message ? this.#message.text+' '+baseline : baseline
    this.#status.dataset.error=String(this.#message?.error??false)
  }
}

export function mountNeonCityStudio(host:HTMLElement,port:CityStudioPort,onClose:()=>void):CityStudioView {
  return new StudioView(host,port,onClose)
}
