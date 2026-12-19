const icons = {
  buildings: 'M1 22h22v2H1zm2-2V11h6v9zm8 0V2h7v18zm9 0v-8h3v8zM5 13v2h2v-2zm8-8v2h3V5zm0 4v2h3V9zm0 4v2h3v-2z',
  tower: 'M4 23h17v1H4zm2-2V10h4V6h3V1h2v5h3v4h2v11zm6-11v2h3v-2zm0 4v2h3v-2zm0 4v2h3v-2z',
  house: 'M1 11h2V9h2V7h2V5h2V3h2V1h2v2h2v2h2v2h2v2h2v2h2v3h-3v9H4v-9H1zm7 3v6h3v-6zm6 0v6h3v-6z',
  home: 'M1 10h2V7h2V5h2V3h4v2h2v2h2v2h2V7h2V6h2v2h2v15H2V10zm4 3v6h3v-6zm6 0v6h3v-6zm7-1v6h2v-6z',
  landscape: 'M10 1h4v2h3v3h2v3h2v5h-3v3h-4v4h4v2H6v-2h4v-4H6v-3H3V9h2V6h2V3h3z',
  road: 'M7 3h10l5 18h-4L15 6H9L6 21H2zm4 5h2v3h-2zm0 5h2v3h-2zm0 5h2v3h-2z',
  water: 'M11 2h2v3h2v3h2v3h2v3h2v4h-2v3h-3v2H8v-2H5v-3H3v-4h2v-3h2V8h2V5h2zM7 15v3h2v2h2v-2H9v-3z',
  undo: 'M5 3h3v2H6v2H4v2h11v2h4v2h2v8h-3v-6h-3v-3H4v2h2v2h2v2H5v-2H3v-2H1V7h2V5h2z',
  delete: 'M2 5h20v2H2zm6-2V1h8v2zm-4 6h2v12h12V9h2v14H4zm5 2h2v7H9zm4 0h2v7h-2z',
  check: 'M2 11h3v3h3v3h2v-3h3v-3h3V8h3V5h3v4h-3v3h-3v3h-3v3h-3v3H7v-3H4v-3H2z',
  plus: 'M3 11h8V3h2v8h8v2h-8v8h-2v-8H3z',
  minus: 'M3 11h18v2H3z',
  focus: 'M2 2h7v2H4v5H2zm13 0h7v7h-2V4h-5zM2 15h2v5h5v2H2zm18 0h2v7h-7v-2h5z',
  back: 'M8 3h3v3H8v3H5v2h16v3H5v2h3v3h3v3H8v-3H5v-3H2V9h3V6h3z',
  next: 'M8 3h3v3h3v3h3v6h-3v3h-3v3H8v-3h3v-3h3V9h-3V6H8z',
} satisfies Record<string,string>

type IconName = keyof typeof icons
/** Closed icon vocabulary drawn in a 24 px grid; decorative only. */
export function cityIcon(icon: IconName, mirror = false): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill-rule="evenodd"${mirror?' transform="translate(24) scale(-1 1)"':''} d="${icons[icon]}"/></svg>`
}

const control = (id: string, action: string, label: string, icon: IconName, text = '', mirror = false): string =>
  `<button id="${id}" type="button" class="nc-key" data-city-action="${action}" aria-label="${label}" title="${label}">${cityIcon(icon,mirror)}${text ? `<span>${text}</span>` : ''}</button>`

export function cityStudioMarkup(): string {
  return `<div class="nc-instrument">
    <i class="nc-corner nw" aria-hidden="true"></i><i class="nc-corner ne" aria-hidden="true"></i><i class="nc-corner sw" aria-hidden="true"></i><i class="nc-corner se" aria-hidden="true"></i>
    <header class="nc-header">
      <div class="nc-heading"><p class="nc-kicker">Святилище <b aria-hidden="true">/</b> Планировочная станция</p><h2 id="city-studio-title">Neon City Studio</h2></div>
      <div class="nc-mode-rail" role="group" aria-label="Слой города">
        <button type="button" id="city-studio-draft" class="nc-mode" data-city-action="draft" aria-pressed="true"><span>Черновик</span></button>
        <button type="button" id="city-studio-published" class="nc-mode" data-city-action="published" aria-pressed="false" disabled><span>Опубликовано</span></button>
      </div>
      ${control('city-studio-return','return','Назад к предыдущему экрану','back','Назад')}
    </header>
    <p id="city-studio-description" class="nc-description">Соберите город из участков. Изменения в черновике не затрагивают город на алтаре до подтверждения.</p>
    <div class="nc-workspace">
      <nav class="nc-categories" aria-label="Категории строительных объектов">
        <p class="nc-eyebrow" aria-hidden="true">Каталог</p>
        <div id="city-studio-categories" class="nc-category-list"></div>
        <fieldset class="nc-layers">
          <legend class="nc-eyebrow">Слои вида</legend>
          <label class="nc-layer">${cityIcon('buildings')}<span>Здания</span><input type="checkbox" data-city-layer="buildings" checked></label>
          <label class="nc-layer">${cityIcon('road')}<span>Дороги</span><input type="checkbox" data-city-layer="roads" checked></label>
          <label class="nc-layer">${cityIcon('landscape')}<span>Природа</span><input type="checkbox" data-city-layer="nature" checked></label>
          <label class="nc-layer">${cityIcon('water')}<span>Вода</span><input type="checkbox" data-city-layer="water" checked></label>
        </fieldset>
      </nav>
      <section class="nc-optics" aria-labelledby="city-studio-view-title">
        <div class="nc-aperture-header">
          <h3 id="city-studio-view-title">План города</h3><span aria-hidden="true" class="nc-notch-scale"></span><span id="city-studio-count"></span>
        </div>
        <div class="nc-scene">
          <div id="neon-studio-viewport" data-neon-viewport aria-hidden="true"></div>
          <div class="nc-zoom" role="group" aria-label="Масштаб плана">
            ${control('city-studio-zoom-in','zoom-in','Увеличить план','plus')}
            ${control('city-studio-zoom-out','zoom-out','Уменьшить план','minus')}
            ${control('city-studio-zoom-reset','zoom-reset','Сбросить вид плана','focus')}
          </div>
          <div class="nc-axis" aria-hidden="true"><span>Z</span><i></i><span>X</span></div>
          <p id="city-studio-empty" class="nc-scene-note" hidden>Выберите первый объект в каталоге.</p>
        </div>
      </section>
      <aside class="nc-inspector" aria-labelledby="city-inspector-title">
        <div class="nc-plate"><h3 id="city-inspector-title">Участок</h3><i aria-hidden="true"></i></div>
        <label class="nc-control" for="city-lot-select">
          <span>Выбранный участок</span><select id="city-lot-select"></select>
        </label>
        <div id="city-lot-info" class="nc-lot-info" hidden>
          <canvas id="city-lot-preview" width="128" height="96" aria-hidden="true"></canvas>
          <div><h4 id="city-lot-name"></h4><p id="city-lot-details"></p></div>
        </div>
        <p id="city-lot-empty" class="nc-lot-empty"></p>
        <div id="city-lot-controls" class="nc-lot-controls" hidden>
          <label for="city-lot-floors" class="nc-control nc-dial">
            <span>Этажи</span><output id="city-lot-floors-value" for="city-lot-floors"></output>
            <input id="city-lot-floors" type="range" min="1" max="8" step="1">
          </label>
          <label for="city-lot-emission" class="nc-control nc-dial">
            <span>Свечение</span><output id="city-lot-emission-value" for="city-lot-emission"></output>
            <input id="city-lot-emission" type="range">
          </label>
          <label for="city-lot-orientation" class="nc-control">
            <span>Разворот</span><select id="city-lot-orientation"><option value="0">0°</option><option value="1">90°</option><option value="2">180°</option><option value="3">270°</option></select>
          </label>
          <div class="nc-control">
            <label for="city-lot-palette">Цвет подсветки</label>
            <select id="city-lot-palette">
              <option value="violet">Фиолетовый</option><option value="cyan">Бирюзовый</option><option value="magenta">Розовый</option><option value="amber">Янтарный</option>
            </select>
          </div>
          <details class="nc-footprint">
            <summary>Пятно застройки</summary>
            <div class="nc-dimensions">
              <label class="nc-control" for="city-lot-width"><span>Ширина</span><select id="city-lot-width"><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></label>
              <label class="nc-control" for="city-lot-depth"><span>Глубина</span><select id="city-lot-depth"><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></label>
            </div>
          </details>
        </div>
        <div class="nc-commit">
          ${control('city-studio-remove','remove','Удалить выбранный участок','delete')}
          ${control('city-studio-undo','undo','Отменить последнее изменение','undo')}
          ${control('city-studio-publish','publish','Опубликовать город на алтаре','check','Подтвердить')}
        </div>
        <p id="city-studio-status" class="nc-publication" role="status" aria-live="polite"></p>
      </aside>
      <section class="nc-stock" aria-labelledby="city-catalog-title">
        <div class="nc-stock-heading"><h3 id="city-catalog-title">Объекты</h3><p id="city-stock-hint">Объект добавится к выбранному или последнему участку.</p></div>
        <div class="nc-stock-rail">
          ${control('city-stock-prev','catalog-prev','Предыдущие объекты','next','',true)}
          <div id="city-stock-list" class="nc-stock-list" aria-label="Объекты каталога" tabindex="0"></div>
          ${control('city-stock-next','catalog-next','Следующие объекты','next')}
        </div>
      </section>
    </div>
    <footer class="nc-footer"><span>План сохраняется в этом браузере.</span><span aria-hidden="true">СВЯТИЛИЩЕ <b>◆</b> ГОРОДСКОЙ АРХИВ</span></footer>
  </div>`
}
