(function () {
  'use strict';
  const C = window.Core;
  const { $, esc } = C;
  C.renderChrome('prices');
  const importRes = C.processImport();

  function render() {
    const live = C.livePrices, manual = C.priceOverrides;
    const total = window.PRODUCTS.length;
    const have = window.PRODUCTS.filter((p) => live[p.id]).length;
    const last = Math.max(0, ...Object.values(live).map((v) => v.at || 0));
    const saved = C.loadMenu();
    let missing = [];
    if (saved) {
      const g = C.totalGrams(saved.ctx, saved.menu);
      missing = Object.keys(g).filter((id) => !saved.ctx.pantry.has(id) && !live[id]).map((id) => C.P[id]);
    }
    const edost = C.storeById('edostavka');
    let resHtml = '';
    if (importRes) {
      if (importRes.error) resHtml = `<div class="alert warn">Не удалось прочитать данные из Е-доставки.</div>`;
      else if (importRes.updated.length) resHtml = `<div class="alert ok">✅ Со страницы получено товаров: ${importRes.total}. Обновлены цены: <b>${importRes.updated.map((id) => esc(C.shortName(C.P[id]))).join(', ')}</b>.</div>`;
      else resHtml = `<div class="alert warn">Со страницы получено товаров: ${importRes.total}, но ни один не подошёл к продуктам из базы. Откройте поиск конкретного продукта.</div>`;
    }

    let html = `
      <div class="page-head"><div><h1>Цены</h1><p>Приоритет: ваша ручная правка → цена из Е-доставки → примерная цена. Всё хранится только в этом браузере.</p></div></div>
      ${resHtml}
      <section class="edo-panel">
        <h2>🔄 Актуальные цены из Е-доставки</h2>
        ${location.protocol === 'file:' ? `<div class="alert warn">Сайт открыт как файл. Чтобы закладка работала, запустите его через локальный сервер (см. README) или GitHub Pages.</div>` : ''}
        <ol class="edo-steps">
          <li><b>①</b>Перетащите кнопку на панель закладок браузера:<br><a class="bm" href="${C.bookmarkletHref()}" id="bm">📥 Цены → Меню</a></li>
          <li><b>②</b>Откройте на <a href="https://edostavka.by" target="_blank" rel="noopener">edostavka.by</a> поиск или раздел каталога. Ссылки «найти ↗» ниже ведут прямо на поиск.</li>
          <li><b>③</b>Нажмите закладку — эта страница откроется и подхватит цены подходящих товаров.</li>
        </ol>
        <div class="edo-stat"><span>Обновлено: <b>${have}</b> из ${total} продуктов${last ? ' · последнее — ' + C.fmtDate(last) : ''}</span>
          ${have ? `<button class="link-btn" id="resetLive">Забыть цены Е-доставки</button>` : ''}</div>
        ${missing.length ? `<div class="edo-missing">Для вашего списка покупок ещё нет цен: ${missing.map((p) => `<a href="${esc(C.storeLink(edost, p))}" target="_blank" rel="noopener">${esc(C.shortName(p))}</a>`).join(', ')}</div>` : ''}
      </section>
      <div class="toolbar" style="margin-bottom:12px">${Object.keys(manual).length ? `<button class="btn btn-sm" id="resetManual">↺ Сбросить ручные правки (${Object.keys(manual).length})</button>` : ''}</div>
      <table class="price-table"><thead><tr><th>Продукт</th><th class="hide-m">Единица</th><th>Цена, р.</th><th>Источник</th></tr></thead><tbody>`;
    for (const [cat, label] of Object.entries(window.CATEGORIES)) {
      html += `<tr><td class="cat" colspan="4">${window.CATEGORY_EMOJI[cat]} ${esc(label)}</td></tr>`;
      window.PRODUCTS.filter((p) => p.cat === cat).forEach((p) => {
        const unit = p.loose ? 'за 1 кг' : p.piece ? `за ${Math.round(p.pack / p.piece)} шт` : p.liquid ? 'за 1 л' : `за ${p.pack} г`;
        const lv = live[p.id];
        let src;
        if (manual[p.id] != null) src = `<span class="src manual">✏️ вручную</span>`;
        else if (lv) src = `<a class="src live" href="${C.productUrl(lv.pid)}" target="_blank" rel="noopener" title="Подходящих товаров: ${lv.n}">Е-доставка, ${C.fmtDate(lv.at)} ↗</a><div class="src-name">${esc(lv.src)}</div>`;
        else src = `<span class="src">примерная</span> · <a href="${esc(C.storeLink(edost, p))}" target="_blank" rel="noopener">найти ↗</a>`;
        html += `<tr><td>${p.emoji} ${esc(p.name)}</td><td class="hide-m">${unit}</td>
          <td><input type="number" step="0.05" min="0" inputmode="decimal" data-price="${p.id}" value="${p.price}" class="${manual[p.id] != null ? 'changed' : lv ? 'live' : ''}"></td>
          <td>${src}</td></tr>`;
      });
    }
    html += `</tbody></table>`;
    $('#root').innerHTML = html;
    $('#bm').addEventListener('click', (e) => { e.preventDefault(); C.toast('Эту кнопку нужно перетащить на панель закладок, а нажимать — на сайте Е-доставки'); });
  }

  $('#root').addEventListener('change', (e) => {
    const id = e.target.dataset.price; if (!id) return;
    const v = parseFloat(String(e.target.value).replace(',', '.'));
    if (!(v >= 0)) return;
    C.setPrice(id, v);
    C.updatePill(); render();
    C.toast('Цена сохранена');
  });
  $('#root').addEventListener('click', (e) => {
    if (e.target.id === 'resetLive') { C.clearLive(); C.updatePill(); render(); C.toast('Цены Е-доставки удалены'); }
    if (e.target.id === 'resetManual') { C.clearOverrides(); C.updatePill(); render(); C.toast('Ручные правки сброшены'); }
  });
  window.addEventListener('hashchange', () => { location.reload(); });
  C.onExternalChange(() => { C.updatePill(); render(); });
  render();
  if (importRes && !importRes.error) C.toast(importRes.updated.length ? `Обновлено цен: ${importRes.updated.length}` : 'Подходящих товаров не найдено');
})();
