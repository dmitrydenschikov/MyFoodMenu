(function () {
  'use strict';
  const C = window.Core;
  const { $, esc, money } = C;
  C.renderChrome('shop');

  let saved = C.loadMenu();
  let checked = C.store.get(C.LS.checked, {});

  function linksHtml(ctx, p) {
    const main = C.storeById(ctx.s.store);
    const others = window.STORES.filter((s) => s !== main && ['yandex', 'google', 'edostavka'].includes(s.id));
    const live = C.liveOf(p.id);
    const exact = live ? `<a class="main" href="${C.productUrl(live.pid)}" target="_blank" rel="noopener" title="Товар, по которому взята цена">🎯 ${esc(live.src.length > 38 ? live.src.slice(0, 38) + '…' : live.src)}</a>` : '';
    return exact + `<a class="${exact ? '' : 'main'}" href="${esc(C.storeLink(main, p))}" target="_blank" rel="noopener">${esc(main.label)} ↗</a>` +
      others.map((s) => `<a href="${esc(C.storeLink(s, p))}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join('');
  }

  function render() {
    if (!saved) {
      $('#root').innerHTML = `<div class="page-head"><div><h1>Список покупок</h1></div></div>
        <div class="empty"><div class="big">🛒</div><h2>Сначала составьте меню</h2><p>Список покупок собирается автоматически из меню на неделю.</p>
        <a class="btn btn-primary btn-lg" href="index.html">К планировщику</a></div>`;
      return;
    }
    const { ctx, menu } = saved;
    const ev = C.evaluate(ctx, menu);
    const rows = C.shopRows(ctx, ev.grams);
    const toBuy = rows.filter((r) => !r.home);
    const home = rows.filter((r) => r.home);
    const done = toBuy.filter((r) => checked[r.p.id]).length;
    const doneSum = toBuy.filter((r) => checked[r.p.id]).reduce((a, r) => a + r.b.cost, 0);

    let html = `
      <div class="page-head">
        <div><h1>Список покупок</h1><p>${toBuy.length} ${C.plural(toBuy.length, 'позиция', 'позиции', 'позиций')} на неделю для ${ctx.s.people} ${C.plural(ctx.s.people, 'человека', 'человек', 'человек')}. Соль, специи и вода не учитываются.</p></div>
        <div class="toolbar">
          <button class="btn" id="copy">📋 Скопировать</button>
          <button class="btn btn-ghost" onclick="print()">🖨 Печать</button>
          ${done ? '<button class="btn btn-ghost" id="uncheck">↺ Снять отметки</button>' : ''}
        </div>
      </div>
      <div class="shop-progress no-print">
        <b>${done} / ${toBuy.length}</b>
        <div class="bar"><i style="width:${toBuy.length ? done / toBuy.length * 100 : 0}%"></i></div>
        <span class="muted">${money(doneSum)} из ${money(ev.cost)}</span>
      </div>
      <div class="shop-total"><span>Итого к покупке</span><span style="color:${ev.cost > ctx.s.budget ? 'var(--danger)' : 'var(--primary)'}">${money(ev.cost)} <small class="muted">/ ${money(ctx.s.budget)}</small></span></div>
      <div class="shop-cols">`;

    for (const [cat, label] of Object.entries(window.CATEGORIES)) {
      const items = toBuy.filter((r) => r.p.cat === cat).sort((a, b) => b.b.cost - a.b.cost);
      if (!items.length) continue;
      const sum = items.reduce((a, r) => a + r.b.cost, 0);
      html += `<section class="shop-group"><h3><span class="ce">${window.CATEGORY_EMOJI[cat]}</span>${esc(label)}<small>${money(sum)}</small></h3>`;
      items.forEach((r) => {
        const left = r.b.buyG - r.g;
        const leftTxt = !r.p.loose && left > (r.p.piece || 30) ? ` · останется ~${C.fmtAmount(r.p, left)}` : '';
        html += `<div class="item ${checked[r.p.id] ? 'done' : ''}">
          <input class="cb" type="checkbox" data-check="${r.p.id}" ${checked[r.p.id] ? 'checked' : ''} aria-label="Куплено">
          <span class="pe">${r.p.emoji}</span>
          <div><div class="iname">${esc(r.p.name)}</div>
            <div class="imeta">нужно ${C.fmtAmount(r.p, r.g)} · купить ${C.fmtBuy(r.p, r.b)}${leftTxt}</div></div>
          <div class="isum">${money(r.b.cost)}</div>
          <div class="links">${linksHtml(ctx, r.p)}</div>
        </div>`;
      });
      html += `</section>`;
    }
    if (home.length) {
      html += `<section class="shop-group home-group"><h3><span class="ce">🏠</span>Из домашних запасов<small>проверьте, хватит ли</small></h3>`;
      home.sort((a, b) => a.p.name.localeCompare(b.p.name, 'ru')).forEach((r) => {
        html += `<div class="item"><span></span><span class="pe">${r.p.emoji}</span><div><div class="iname">${esc(r.p.name)}</div>
          <div class="imeta">понадобится ${C.fmtAmount(r.p, r.g)}</div></div><div></div></div>`;
      });
      html += `</section>`;
    }
    html += `</div><p class="footer">Цены ориентировочные. Актуальные можно подтянуть из Е-доставки на странице <a href="prices.html">«Цены»</a>.</p>`;
    $('#root').innerHTML = html;
  }

  function copyList() {
    const { ctx, menu } = saved;
    const ev = C.evaluate(ctx, menu);
    const rows = C.shopRows(ctx, ev.grams).filter((r) => !r.home);
    let txt = `🛒 Список покупок на неделю (${money(ev.cost)} из ${money(ctx.s.budget)})\n\n`;
    for (const [cat, label] of Object.entries(window.CATEGORIES)) {
      const items = rows.filter((r) => r.p.cat === cat);
      if (!items.length) continue;
      txt += `${window.CATEGORY_EMOJI[cat]} ${label.toUpperCase()}\n`;
      items.forEach((r) => {
        const q = r.p.loose ? `${r.b.qty.toFixed(1).replace('.', ',')} кг` : `${r.b.qty} уп.`;
        txt += `${checked[r.p.id] ? '☑' : '☐'} ${r.p.name} — ${q} (~${money(r.b.cost)})\n`;
      });
      txt += '\n';
    }
    C.copyText(txt).then((ok) => C.toast(ok ? 'Список скопирован — можно вставить в мессенджер' : 'Не удалось скопировать'));
  }

  $('#root').addEventListener('change', (e) => {
    const id = e.target.dataset.check; if (!id) return;
    checked[id] = e.target.checked; C.store.set(C.LS.checked, checked);
    render();
  });
  $('#root').addEventListener('click', (e) => {
    if (e.target.id === 'copy') copyList();
    if (e.target.id === 'uncheck') { checked = {}; C.store.set(C.LS.checked, checked); render(); }
  });
  C.onExternalChange(() => { saved = C.loadMenu(); checked = C.store.get(C.LS.checked, {}); C.updatePill(); render(); });
  render();
})();
