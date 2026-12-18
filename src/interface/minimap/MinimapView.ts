import type { MapCategory, MapLevel, MapModel, MapPoi, MapPoint, MinimapActions, MinimapFrame } from '../../minimap/contracts'
import { mapCategories, mapCategoryLabels } from '../../minimap/contracts'
import { connectedLevels, MapRenderer } from './MapRenderer'
import './minimap.css'

interface Drag { start:MapPoint; center:MapPoint; id:number; moved:boolean }

const menu=`
  <div class="minimap-compact" data-map-panel="compact" hidden>
    <div class="minimap-disc">
      <i class="minimap-rim" aria-hidden="true"></i>
      <canvas class="minimap-canvas" data-map-canvas="compact" width="120" height="120" role="img" aria-label="Миникарта островов"></canvas>
      <span class="minimap-north" aria-hidden="true">N</span>
    </div>
    <div class="minimap-actions" aria-label="Управление миникартой" hidden>
      <button class="minimap-tool" type="button" data-map-action="close" title="Закрыть миникарту (Esc)" aria-label="Закрыть миникарту">×</button>
      <button class="minimap-tool" type="button" data-map-action="center" title="Ориентировать на игрока" aria-label="Центрировать на игроке">◆</button>
      <button class="minimap-tool" type="button" data-map-action="orientation" title="Ориентация карты" aria-label="Ориентация карты">N</button>
      <button class="minimap-tool" type="button" data-map-action="filter" aria-expanded="false" aria-controls="map-compact-filters" title="Фильтры карты" aria-label="Фильтры карты">≡</button>
      <button class="minimap-tool" type="button" data-map-action="open-full" title="Открыть полную карту" aria-label="Открыть полную карту">▣</button>
    </div>
    <div id="map-compact-filters" class="minimap-filter" hidden>
      <div class="minimap-map-tools" aria-label="Масштаб">
        <button class="minimap-tool" type="button" data-map-action="zoom-out" aria-label="Уменьшить масштаб">−</button>
        <button class="minimap-tool" type="button" data-map-action="zoom-in" aria-label="Увеличить масштаб">+</button>
      </div>
      <div class="minimap-filter-list" data-map-filters></div>
    </div>
    <output class="minimap-tooltip" data-map-hover="compact" hidden></output>
  </div>
  <section class="minimap-dialog" data-map-panel="full" role="dialog" aria-modal="true" aria-labelledby="map-full-title" hidden>
    <div class="minimap-dialog-card">
      <header>
        <div><h2 id="map-full-title">Карта островов</h2><p data-map-level></p></div>
        <button class="minimap-control" type="button" data-map-action="close">Закрыть <kbd>Esc</kbd></button>
      </header>
      <div class="minimap-map-columns">
        <div class="minimap-map-pane">
          <div class="minimap-map-paper">
            <canvas class="minimap-canvas" data-map-canvas="full" width="336" height="252" role="img" aria-label="Полная семантическая карта островов"></canvas>
            <span class="minimap-north" aria-hidden="true">N</span>
            <output class="minimap-tooltip" data-map-hover="full" hidden></output>
          </div>
          <div class="minimap-map-tools" aria-label="Управление полной картой">
            <button class="minimap-tool" type="button" data-map-action="zoom-out" aria-label="Уменьшить масштаб">−</button>
            <button class="minimap-tool" type="button" data-map-action="zoom-in" aria-label="Увеличить масштаб">+</button>
            <button class="minimap-control" type="button" data-map-action="center">К игроку</button>
            <button class="minimap-control" type="button" data-map-action="orientation">Север сверху</button>
            <button class="minimap-control" type="button" data-map-action="place-center">Отметка в центре</button>
          </div>
          <p data-map-help class="minimap-help">Выбери обозначение или поставь отметку щелчком по земле. Перетаскивай карту для обзора.</p>
        </div>
        <div class="minimap-legend">
          <div class="minimap-active-target">
            <p class="minimap-target" data-map-target></p>
            <button class="minimap-control" type="button" data-map-action="clear-target" hidden>Снять цель</button>
          </div>
          <strong>Ориентиры</strong>
          <ul class="minimap-points" data-map-list aria-label="Доступные ориентиры"></ul>
          <details>
            <summary>Категории</summary>
            <div class="minimap-filter-list" data-map-filters></div>
          </details>
          <p data-map-notice role="status" aria-live="polite"></p>
        </div>
      </div>
    </div>
  </section>`

const at=<T extends HTMLElement>(parent:HTMLElement,selector:string):T=>parent.querySelector<T>(selector)!

/** Visual and accessible map surfaces. The application remains the input owner. */
export class MinimapView {
  readonly #abort=new AbortController()
  readonly #root=document.createElement('div')
  readonly #compact:HTMLElement
  readonly #full:HTMLElement
  readonly #toolbar:HTMLElement
  readonly #filters:HTMLElement
  readonly #disc:HTMLElement
  readonly #compactCanvas:HTMLCanvasElement
  readonly #fullCanvas:HTMLCanvasElement
  readonly #smallRender:MapRenderer
  readonly #bigRender:MapRenderer
  readonly #list:HTMLElement
  readonly #target:HTMLElement
  readonly #notice:HTMLElement
  readonly #northSmall:HTMLElement
  readonly #northFull:HTMLElement
  readonly #buttons=new Map<string,HTMLButtonElement>()
  readonly #filterInputs=new Map<MapCategory,HTMLInputElement[]>()
  readonly #orientationControls:readonly HTMLButtonElement[]
  readonly #clearTarget:HTMLButtonElement
  #frame:MinimapFrame|undefined
  #drag:Drag|undefined
  #filtersOpen=false
  #northSmallLast=NaN
  #northFullLast=NaN
  #listKey=''
  #lastSize:MinimapFrame['preferences']['size']|undefined
  #lastOpacity=NaN
  #lastPreferences:MinimapFrame['preferences']|undefined
  #filterSource:MinimapFrame|undefined
  #lastDisplayLevel:MapLevel|undefined
  #visiblePoints:readonly MapPoi[]=[]
  constructor(host:HTMLElement,readonly model:MapModel,readonly actions:MinimapActions){
    this.#root.className='minimap-root'
    this.#root.dataset.mapPresentation='hidden'
    this.#root.innerHTML=menu
    host.append(this.#root)
    this.#compact=at(this.#root,'[data-map-panel="compact"]')
    this.#full=at(this.#root,'[data-map-panel="full"]')
    this.#toolbar=at(this.#compact,'.minimap-actions')
    this.#filters=at(this.#compact,'#map-compact-filters')
    this.#disc=at(this.#compact,'.minimap-disc')
    this.#compactCanvas=at(this.#compact,'canvas')
    this.#fullCanvas=at(this.#full,'canvas')
    this.#smallRender=new MapRenderer(model,true,this.#compactCanvas)
    this.#bigRender=this.#smallRender.pair(this.#fullCanvas)
    this.#list=at(this.#full,'[data-map-list]')
    this.#target=at(this.#full,'[data-map-target]')
    this.#notice=at(this.#full,'[data-map-notice]')
    this.#northSmall=at(this.#compact,'.minimap-north')
    this.#northFull=at(this.#full,'.minimap-north')
    this.#orientationControls=Array.from(this.#root.querySelectorAll('[data-map-action="orientation"]'))
    this.#clearTarget=at(this.#root,'[data-map-action="clear-target"]')
    for(const root of this.#root.querySelectorAll('[data-map-filters]')){
      for(const cat of mapCategories){
        const label=document.createElement('label'),input=document.createElement('input')
        input.type='checkbox';input.dataset.mapCategory=cat
        label.append(input,' '+mapCategoryLabels[cat]);root.append(label)
        const refs=this.#filterInputs.get(cat)??[]
        refs.push(input);this.#filterInputs.set(cat,refs)
      }
    }
    const opts={signal:this.#abort.signal}
    this.#root.addEventListener('click',this.onClick,opts)
    this.#root.addEventListener('change',this.onChange,opts)
    this.#root.addEventListener('keydown',this.trapFocus,opts)
    this.#fullCanvas.addEventListener('pointerdown',this.beginDrag,opts)
    this.#fullCanvas.addEventListener('pointermove',this.moveDrag,opts)
    this.#fullCanvas.addEventListener('pointerup',this.endDrag,opts)
    this.#fullCanvas.addEventListener('pointercancel',this.cancelDrag,opts)
    this.#fullCanvas.addEventListener('lostpointercapture',this.cancelDrag,opts)
    for(const [canvas,renderer,panel] of [[this.#compactCanvas,this.#smallRender,this.#compact],[this.#fullCanvas,this.#bigRender,this.#full]] as const){
      const tooltip=at<HTMLOutputElement>(panel,'.minimap-tooltip')
      canvas.addEventListener('pointermove',event=>{
        const info=this.#frame
        if(!info||info.presentation==='play'||info.presentation==='hidden'||this.#drag?.moved){tooltip.hidden=true;return}
        const marker=renderer.hit(renderer.pointer(event))
        tooltip.hidden=!marker
        if(marker)this.text(tooltip,this.description(marker,info))
      },opts)
      canvas.addEventListener('pointerleave',()=>{tooltip.hidden=true},opts)
      canvas.addEventListener('wheel',event=>{
        if(this.#frame?.presentation!=='compact'&&this.#frame?.presentation!=='full')return
        event.preventDefault();if(event.deltaY!==0)actions.zoom(event.deltaY>0?-.2:.2)
      },{...opts,passive:false})
    }
    this.#compactCanvas.addEventListener('click',event=>{
      if(this.#frame?.presentation!=='compact')return
      const point=this.#smallRender.pointer(event),poi=this.#smallRender.hit(point)
      if(poi)actions.select(poi.id)
      else {
        const world=this.#smallRender.positionAt(point)
        if(world)actions.place(world)
      }
    },opts)
  }

  render(frame:MinimapFrame):void {
    const previous=this.#frame
    this.#frame=frame
    const {presentation,preferences}=frame
    if(previous?.presentation!==presentation){
      this.#root.dataset.mapPresentation=presentation
      this.#compact.hidden=presentation!=='play'&&presentation!=='compact'
      this.#full.hidden=presentation!=='full'
      const interactive=presentation==='compact'
      this.#compact.dataset.mapInteractive=String(interactive)
      this.#toolbar.hidden=!interactive
      this.#compactCanvas.tabIndex=-1
      this.revealFilters(false)
      this.#drag=undefined
    }
    if(presentation==='hidden')return
    if(this.#lastSize!==preferences.size){
      this.#lastSize=preferences.size;this.#root.dataset.mapSize=preferences.size
    }
    if(this.#lastOpacity!==preferences.opacity){
      this.#lastOpacity=preferences.opacity;this.#disc.style.setProperty('--map-opacity',String(preferences.opacity))
    }
    const filtered=this.points(frame)
    if(presentation==='full'){
      this.#bigRender.draw(frame,filtered)
      this.updateNorth(frame,false)
      this.renderList(frame,filtered)
      this.text(at(this.#full,'[data-map-level]'),frame.level?.label??'Обзор островов')
      this.text(this.#target,frame.target?this.description(frame.target,frame):'Цель не выбрана')
      this.#clearTarget.hidden=!frame.target
      this.text(this.#notice,frame.notice??'')
    }else {
      this.#smallRender.draw(frame,filtered)
      this.updateNorth(frame,true)
      if(presentation==='compact'){
        const status=at<HTMLOutputElement>(this.#compact,'[data-map-hover]')
        if(frame.notice&&frame.notice!==previous?.notice){status.hidden=false;this.text(status,frame.notice)}
      }
    }
    if(preferences!==this.#lastPreferences||previous?.presentation!==presentation){
      this.#lastPreferences=preferences
      for(const control of this.#orientationControls){
        const heading=preferences.orientation==='heading', label=heading?'По направлению игрока':'Север сверху'
        control.setAttribute('aria-label','Ориентация карты: '+label)
        control.setAttribute('aria-pressed',String(heading))
        this.text(control,control.classList.contains('minimap-tool')?(heading?'↑':'N'):label)
      }
      for(const [cat,inputs] of this.#filterInputs)for(const input of inputs)input.checked=preferences.categories.includes(cat)
    }
  }

  focus():void {
    const panel=this.#frame?.presentation==='full'?this.#full:this.#compact
    if(!panel.hidden)at<HTMLButtonElement>(panel,'[data-map-action="close"]').focus({preventScroll:true})
  }

  diagnostics(){return this.#smallRender.diagnostics()}

  dispose():void {
    this.#abort.abort()
    this.#smallRender.dispose();this.#bigRender.dispose()
    this.#root.remove();this.#buttons.clear();this.#filterInputs.clear()
  }

  private text(node:HTMLElement,text:string):void {if(node.textContent!==text)node.textContent=text}
  private description(poi:MapPoi,frame:MinimapFrame):string {
    const d=Math.round(Math.hypot(poi.position[0]-frame.player.feet[0],poi.position[2]-frame.player.feet[2]))
    const height=poi.position[1]-frame.player.feet[1]
    const otherLevel=frame.level&&poi.levelId!==frame.level.id?this.model.levels.find(level=>level.id===poi.levelId):undefined
    const vertical=otherLevel&&Math.abs(height)>=.12?(height>0?' · выше':' · ниже'):''
    return `${poi.label} · ${d} м${vertical}${otherLevel?' · '+otherLevel.label:''}`
  }

  private updateNorth(frame:MinimapFrame,small:boolean):void {
    const a=frame.preferences.orientation==='heading'?frame.player.yaw:0
    const deg=Math.round(a*180/Math.PI)
    if((small?this.#northSmallLast:this.#northFullLast)===deg)return
    if(small)this.#northSmallLast=deg;else this.#northFullLast=deg
    const node=small?this.#northSmall:this.#northFull
    const x=Math.sin(a),y=-Math.cos(a)
    if(small){
      node.style.left=`${50+x*48}%`;node.style.top=`${50+y*48}%`
    } else {
      node.style.left=`${50+x*46}%`;node.style.top=`${50+y*43}%`
    }
  }

  private points(frame:MinimapFrame):readonly MapPoi[] {
    const cached=this.#filterSource
    if(cached?.points!==frame.points||cached?.preferences.categories!==frame.preferences.categories||cached?.level!==frame.level){
      if(frame.level)this.#lastDisplayLevel=frame.level
      const levels=connectedLevels(this.model,frame.level??this.#lastDisplayLevel??this.model.levels[0])
      this.#visiblePoints=frame.points.filter(poi=>levels.has(poi.levelId)&&frame.preferences.categories.includes(poi.kind))
      this.#filterSource=frame
    }
    return this.#visiblePoints
  }

  private renderList(frame:MinimapFrame,points:readonly MapPoi[]):void {
    const key=points.map(p=>p.id).join('\u001f')
    if(key!==this.#listKey){
      this.#listKey=key
      const found=new Set(points.map(p=>p.id))
      for(const [id,button] of this.#buttons)if(!found.has(id)){
        button.parentElement?.remove();this.#buttons.delete(id)
      }
      for(const poi of points){
        let button=this.#buttons.get(poi.id)
        if(!button){
          const li=document.createElement('li')
          button=document.createElement('button');button.type='button';button.dataset.mapPoi=poi.id
          const name=document.createElement('span'),distance=document.createElement('small')
          button.append(name,distance);li.append(button);this.#buttons.set(poi.id,button)
        }
        this.#list.append(button.parentElement!)
      }
    }
    for(const poi of points){
      const button=this.#buttons.get(poi.id)!
      this.text(button.children[0] as HTMLElement,poi.label)
      const info=this.description(poi,frame).slice(poi.label.length+3)
      this.text(button.children[1] as HTMLElement,info)
      const pressed=String(poi.id===frame.target?.id)
      if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed)
    }
  }

  private revealFilters(open:boolean):void {
    this.#filtersOpen=open;this.#filters.hidden=!open
    at(this.#compact,'[data-map-action="filter"]').setAttribute('aria-expanded',String(open))
  }

  private readonly onClick=(event:MouseEvent)=>{
    if((this.#frame?.presentation!=='compact'&&this.#frame?.presentation!=='full')||!(event.target instanceof Element))return
    const button=event.target.closest<HTMLButtonElement>('button')
    if(!button||!this.#root.contains(button))return
    const id=button.dataset.mapPoi
    if(id){this.actions.select(id);return}
    switch(button.dataset.mapAction){
      case 'close': this.actions.close();break
      case 'open-full': this.actions.openFull();break
      case 'center': this.actions.recenter();break
      case 'orientation': this.actions.toggleOrientation();break
      case 'zoom-in': this.actions.zoom(.2);break
      case 'zoom-out': this.actions.zoom(-.2);break
      case 'filter': this.revealFilters(!this.#filtersOpen);break
      case 'clear-target': this.actions.clearTarget();break
      case 'place-center': if(this.#frame)this.actions.place(this.#frame.center);break
    }
  }
  private readonly onChange=(event:Event)=>{
    if(!(event.target instanceof HTMLInputElement))return
    const id=event.target.dataset.mapCategory as MapCategory|undefined
    if(id&&this.#filterInputs.has(id))this.actions.toggleFilter(id)
  }
  private readonly beginDrag=(event:PointerEvent)=>{
    if(event.button!==0||this.#frame?.presentation!=='full')return
    this.#drag={start:this.#bigRender.pointer(event),center:this.#frame.center,id:event.pointerId,moved:false}
    this.#fullCanvas.setPointerCapture(event.pointerId)
  }
  private readonly moveDrag=(event:PointerEvent)=>{
    const drag=this.#drag
    if(!drag||drag.id!==event.pointerId)return
    const point=this.#bigRender.pointer(event)
    if(!drag.moved&&Math.hypot(point[0]-drag.start[0],point[1]-drag.start[1])<2.8)return
    drag.moved=true
    const old=this.#bigRender.positionAt(drag.start),now=this.#bigRender.positionAt(point)
    if(old&&now)this.actions.pan([drag.center[0]+old[0]-now[0],drag.center[1]+old[1]-now[1]])
  }
  private readonly endDrag=(event:PointerEvent)=>{
    const drag=this.#drag
    if(!drag||drag.id!==event.pointerId)return
    this.#drag=undefined
    if(this.#fullCanvas.hasPointerCapture(event.pointerId))this.#fullCanvas.releasePointerCapture(event.pointerId)
    if(drag.moved)return
    const point=this.#bigRender.pointer(event),poi=this.#bigRender.hit(point)
    if(poi)this.actions.select(poi.id)
    else {
      const world=this.#bigRender.positionAt(point)
      if(world)this.actions.place(world)
    }
  }
  private readonly cancelDrag=()=>{this.#drag=undefined}
  private readonly trapFocus=(event:KeyboardEvent)=>{
    if(event.key!=='Tab'||this.#frame?.presentation!=='full')return
    const elements=Array.from(this.#full.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),summary')).filter(el=>el.getClientRects().length>0)
    const first=elements[0],last=elements.at(-1)
    if(!first||!last)return
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
  }
}
