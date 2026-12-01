(function () {
  'use strict';
  const C = window.Core;
  const { $, esc } = C;
  C.renderChrome('prices');
  const importRes = C.processImport();
  if (importRes && !importRes.error && !importRes.legacy) {
    if (importRes.store !== C.storeId) C.setActiveStore(importRes.store);
    C.updatePill(); // шапка нарисована до импорта — пересчитываем бюджет по новым ценам
  }

  // Расширение для браузера: корзина собирается без закладки
  function extHtml() {
    const v = C.extVersion();
    return `<section class="card ext-card" id="ext">
      <h2 class="card-title">🧩 Расширение: корзина в один клик</h2>
      ${v && C.extOutdated() ? `<div class="alert warn">Установлена версия ${esc(v)}, есть новая — ${esc(C.EXT_LATEST)}: помощник надёжнее запускается сам, даже если магазин перезагрузит страницу. Скачайте архив ниже, распакуйте поверх старой папки и нажмите «↻» у расширения на странице расширений.</div>` : ''}
      ${v ? `<div class="alert ok">✅ Расширение установлено (версия ${esc(v)}). Кнопка «Собрать корзину» на странице <a href="shopping.html">«Покупки»</a> всё сделает сама, а значок расширения в панели браузера заменяет закладку.</div>`
        : `<p class="hint">С расширением закладка не нужна: нажимаете «Собрать корзину» в «Покупках» — магазин открывается, товары сами ложатся в корзину и открывается корзина. Работает на компьютере в Chrome, Яндекс.Браузере и Edge. Ставится один раз, минуты за две.</p>`}
      <ol class="ext-steps">
        <li><a class="btn btn-sm btn-primary" href="weekmenu-extension.zip" download>⬇️ Скачать расширение</a> и распакуйте архив — получится папка <b>weekmenu-extension</b>.</li>
        <li>Откройте страницу расширений: наберите в адресной строке <code>chrome://extensions</code><span class="muted"> (Яндекс.Браузер — <code>browser://extensions</code>, Edge — <code>edge://extensions</code>)</span>.</li>
        <li>Включите <b>«Режим разработчика»</b> — переключатель в правом верхнем углу.</li>
        <li>Нажмите <b>«Загрузить распакованное расширение»</b> и выберите папку <b>weekmenu-extension</b>.</li>
        <li>Обновите эту страницу — здесь появится ✅.</li>
      </ol>
      <p class="hint">Расширение ничего не читает и не отправляет само: оно только запускает помощника «Меню на неделю» на сайтах Е-доставки и Green — того же, что и закладка. Если есть копия проекта (<code>git clone</code>), можно выбрать папку <code>MyFoodMenu/extension</code>, а после <code>git pull</code> нажать у расширения «↻».</p>
    </section>`;
  }

  function render() {
    const st = C.activeStore();
    const live = C.livePrices, manual = C.priceOverrides;
    const ps = C.priceStatus();
    const saved = C.loadMenu();
    let missing = [];
    if (saved && st.live) {
      const g = C.totalGrams(saved.ctx, saved.menu);
      missing = Object.keys(g).filter((id) => !saved.ctx.pantry.has(id) && !live[id]).map((id) => C.P[id]);
    }

    let resHtml = '';
    if (importRes) {
      if (importRes.legacy) resHtml = `<div class="alert warn">Эта закладка устарела. Перетащите на панель закладок новую кнопку «🧺 Меню на неделю» ниже — она умеет сама обновлять все цены и собирать корзину.</div>`;
      else if (importRes.error) resHtml = `<div class="alert warn">Не удалось прочитать цены из ссылки.</div>`;
      else resHtml = `<div class="alert ok">✅ Цены ${esc(C.storeById(importRes.store).gen)} обновлены: ${importRes.updated.length} ${C.plural(importRes.updated.length, 'продукт', 'продукта', 'продуктов')}.</div>`;
    }
    if (saved) {
      const ev = C.evaluate(saved.ctx, saved.menu), B = saved.ctx.s.budget;
      if (ev.cost > B) resHtml += `<div class="alert warn">Меню по ценам ${esc(st.gen)} стоит ${C.money(ev.cost)} при бюджете ${C.money(B)} — <a href="menu.html">откройте меню</a> и нажмите «🔀 Другой вариант»: оно пересоберётся под эти цены и фасовки.</div>`;
    }

    const liveStores = window.STORES.filter((s) => s.live);
    let html = `
      <div class="page-head"><div><h1>Магазин и цены</h1><p>Выберите, где заказываете продукты: меню и бюджет считаются по ценам этого магазина, а список покупок можно переложить в его корзину. Всё хранится только в этом браузере.</p></div></div>
      ${resHtml}
      <section class="card" style="margin-bottom:16px">
        <h2 class="card-title">Где заказываете</h2>
        ${C.storePickerHtml()}
        <p class="hint" style="margin:10px 0 0">${st.live
          ? `Цены ${esc(st.gen)}: ${ps.n ? `<b>${ps.n} из ${ps.total}</b> продуктов, обновлены ${C.fmtDate(ps.at)}` : '<b>ещё не загружались</b> — сейчас используются примерные.'}`
          : `Для ${esc(st.gen)} цены автоматически не загружаются — используются примерные, их можно поправить в таблице ниже.`}</p>
      </section>

      <section class="edo-panel" id="helper">
        <h2>🧺 Помощник для магазина</h2>
        <p class="hint">Помощник работает на сайтах ${liveStores.map((s) => esc(s.gen)).join(' и ')}: узнаёт цены всех продуктов и кладёт список покупок в корзину. Работает в вашем браузере, от вашего имени; заказ оформляете вы.</p>
        ${location.protocol === 'file:' ? `<div class="alert warn">Сайт открыт как файл. Чтобы закладка работала, откройте его через GitHub Pages или локальный сервер (см. README).</div>` : ''}
        ${C.extVersion() ? `<p class="hint">🧩 Расширение установлено — закладка не нужна: ${st.live ? 'кнопка ниже откроет магазин, помощник запустится сам, и цены придут сюда через полминуты' : `выберите выше ${liveStores.map((s) => esc(s.acc)).join(' или ')} — появится кнопка обновления цен`}.</p>` : `<ol class="edo-steps">
          <li><b>①</b>Перетащите кнопку на панель закладок браузера (один раз):<br>${C.bmButtonHtml()}
            <small class="bm-hint">Панели не видно? Ctrl+Shift+B (на Mac — ⌘+Shift+B).</small></li>
          <li><b>②</b>Откройте магазин: ${liveStores.map((s) => `<button class="link-btn go" data-open="${s.id}">${esc(s.label)} ↗</button>`).join(' · ')}</li>
          <li><b>③</b>Нажмите закладку на сайте магазина — помощник сам обновит цены и пришлёт их сюда. Корзину собирайте кнопкой на странице <a href="shopping.html">«Покупки»</a>.</li>
        </ol>
        ${C.bmPhoneHtml()}`}
        ${st.live ? `<div class="edo-stat">
          <button class="btn btn-sm" data-open="${st.id}">🔄 Открыть ${esc(st.acc)} и обновить цены</button>
          ${ps.n ? `<button class="link-btn" id="resetLive">Забыть цены ${esc(st.gen)}</button>` : ''}</div>` : ''}
        ${missing.length ? `<div class="edo-missing">Для вашего списка покупок ещё нет цен ${esc(st.gen)}: ${missing.map((p) => `<a href="${esc(C.storeLink(st, p))}" target="_blank" rel="noopener">${esc(C.shortName(p))}</a>`).join(', ')}</div>` : ''}
      </section>

      ${extHtml()}

      <div class="toolbar" style="margin-bottom:12px">${Object.keys(manual).length ? `<button class="btn btn-sm" id="resetManual">↺ Сбросить ручные правки (${Object.keys(manual).length})</button>` : ''}</div>
      <table class="price-table"><thead><tr><th>Продукт</th><th class="hide-m">Единица</th><th>Цена, р.</th><th>Источник</th></tr></thead><tbody>`;
    for (const [cat, label] of Object.entries(window.CATEGORIES)) {
      html += `<tr><td class="cat" colspan="4">${window.CATEGORY_EMOJI[cat]} ${esc(label)}</td></tr>`;
      window.PRODUCTS.filter((p) => p.cat === cat).forEach((p) => {
        const unit = p.loose ? 'за 1 кг' : p.piece ? `за ${Math.round(p.pack / p.piece)} шт` : p.liquid ? 'за 1 л' : `за ${p.pack} г`;
        const lv = live[p.id];
        let src;
        if (manual[p.id] != null) src = `<span class="src manual">✏️ вручную</span>`;
        else if (lv) {
          const name = `${esc(st.label)}, ${C.fmtDate(lv.at)}`;
          src = (lv.url ? `<a class="src live" href="${esc(lv.url)}" target="_blank" rel="noopener" title="Подходящих товаров: ${lv.n}">${name} ↗</a>` : `<span class="src live">${name}</span>`) + `<div class="src-name">${esc(lv.src)}</div>`;
        } else src = `<span class="src">примерная</span> · <a href="${esc(C.storeLink(st, p))}" target="_blank" rel="noopener">найти ↗</a>`;
        html += `<tr><td>${p.emoji} ${esc(p.name)}</td><td class="hide-m">${unit}</td>
          <td><input type="number" step="0.05" min="0" inputmode="decimal" data-price="${p.id}" value="${p.price}" class="${manual[p.id] != null ? 'changed' : lv ? 'live' : ''}"></td>
          <td>${src}</td></tr>`;
      });
    }
    html += `</tbody></table>`;
    $('#root').innerHTML = html;
  }

  function openStore(id) {
    const st = C.storeById(id);
    if (id !== C.storeId) { C.setActiveStore(id); C.updatePill(); render(); }
    // помощник на сайте магазина сам обновит цены и пришлёт их прямо в эту вкладку
    const w = C.openHelperTab(st, 'prices');
    if (!w) C.toast('Браузер не дал открыть новую вкладку — разрешите всплывающие окна');
    else C.toast(C.extVersion() ? `Открыли ${st.acc} — цены обновятся сами примерно за полминуты` : `Открыли ${st.acc}. Нажмите там закладку «🧺 Меню на неделю» — цены обновятся сами`);
  }

  $('#root').addEventListener('change', (e) => {
    if (e.target.name === 'store') { C.setActiveStore(e.target.value); C.updatePill(); render(); C.toast(`Магазин: ${C.activeStore().label}`); return; }
    const id = e.target.dataset.price; if (!id) return;
    const v = parseFloat(String(e.target.value).replace(',', '.'));
    if (!(v >= 0)) return;
    C.setPrice(id, v);
    C.updatePill(); render();
    C.toast('Цена сохранена');
  });
  $('#root').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.open) openStore(t.dataset.open);
    if (t.id === 'resetLive') { const l = C.activeStore().gen; C.clearLive(); C.updatePill(); render(); C.toast(`Цены ${l} удалены`); }
    if (t.id === 'resetManual') { C.clearOverrides(); C.updatePill(); render(); C.toast('Ручные правки сброшены'); }
  });
  window.addEventListener('hashchange', () => { if (location.hash.startsWith('#import=')) location.reload(); });
  C.onExternalChange(() => { C.updatePill(); render(); });
  render();
  if (location.hash === '#helper' || location.hash === '#ext') { const h = $(location.hash); if (h) h.scrollIntoView({ block: 'start' }); }
  if (importRes && !importRes.error && !importRes.legacy) C.toast(`Обновлено цен: ${importRes.updated.length}`);
})();
