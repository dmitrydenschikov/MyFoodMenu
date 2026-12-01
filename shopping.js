(function () {
  'use strict';
  const C = window.Core;
  const { $, esc, money } = C;

  // ---------- вкладку открыл помощник на сайте магазина: передаём ему список ----------
  // Вкладка остаётся открытой, пока собирается корзина: сюда помощник пришлёт цены магазина
  // и, если корзина выйдет дороже бюджета, попросит подобрать меню дешевле. Потом закроется сама.
  if (location.hash.startsWith('#wm-send=')) {
    const params = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', location.pathname);
    const origin = params.get('o') || '';
    const st = C.storeByOrigin(origin);
    let ok = false;
    if (st && st.id === params.get('wm-send') && window.opener) {
      C.trackHelperTab(window.opener, 'cart', st.id);
      try { window.opener.postMessage(C.listMessage(st, 'cart'), origin); ok = true; } catch (e) { ok = false; }
    }
    document.body.innerHTML = `<main class="wrap"><div class="empty sent">
      <div class="big">${ok ? '✅' : '⚠️'}</div>
      <h2>${ok ? `Список покупок передан в ${esc(st.acc)}` : 'Не получилось передать список'}</h2>
      <p>${ok ? 'Возвращайтесь во вкладку магазина — там уже подбираются товары. Эту вкладку не закрывайте: через неё помощник сверяет цены с бюджетом. Она закроется сама, когда корзина будет готова.' : 'Откройте сайт магазина кнопкой «Собрать корзину» на странице покупок и нажмите закладку ещё раз.'}</p>
      <a class="btn btn-lg" href="shopping.html">К списку покупок</a></div></main>`;
    if (ok) C.onHelperDone(() => setTimeout(() => { try { window.close(); } catch (e) { /* вкладку закроет пользователь */ } }, 1500));
    return;
  }

  C.renderChrome('shop');
  let saved = C.loadMenu();
  let checked = C.store.get(C.LS.checked, {});

  function linksHtml(p) {
    const st = C.activeStore();
    const live = C.liveOf(p.id);
    const exact = live && live.url ? `<a class="main" href="${esc(live.url)}" target="_blank" rel="noopener" title="Товар, по которому взята цена">🎯 ${esc(live.src.length > 38 ? live.src.slice(0, 38) + '…' : live.src)}</a>` : '';
    return exact + `<a class="${exact ? '' : 'main'}" href="${esc(C.storeLink(st, p))}" target="_blank" rel="noopener">найти в ${esc(st.prep)} ↗</a>`;
  }

  function cartCtaHtml(toBuyCount) {
    const st = C.activeStore();
    if (!st.cart) {
      return `<section class="cart-cta muted-cta"><div class="cc-head"><span class="store-logo" style="--c:${st.color};--ci:${st.ink || '#fff'}">${esc(st.letter)}</span>
        <div><h2>${esc(st.label)}: заказ по ссылкам</h2><p>Сайт этого магазина не даёт положить список в корзину автоматически. Ищите продукты по ссылкам «найти» или скопируйте список. Автоматическая корзина есть у Е-доставки и Green.</p></div></div></section>`;
    }
    const ps = C.priceStatus();
    const ext = C.extVersion();
    const steps = ext
      ? `<div class="cc-ext">🧩 Расширение установлено — закладка не нужна</div>
      <ol class="cc-steps two">
        <li>Нажмите кнопку ниже — откроется ${esc(st.cartUrl ? 'корзина ' + st.gen : 'сайт ' + st.gen)}</li>
        <li>Помощник сверит цены ${esc(st.gen)} с бюджетом и сам положит товары в корзину. Если выйдет дороже бюджета — сначала предложит подобрать меню дешевле</li>
      </ol>
      ${C.extOutdated() ? `<p class="cc-tip">🧩 Есть новая версия расширения — <a href="prices.html#ext">обновите его</a>: помощник будет надёжнее запускаться сам.</p>` : ''}`
      : `<ol class="cc-steps">
        <li>Один раз перетащите эту кнопку на панель закладок:<br>${C.bmButtonHtml()}<small class="bm-hint">Панели не видно? Ctrl+Shift+B (на Mac — ⌘+Shift+B)</small></li>
        <li>Нажмите кнопку ниже — откроется сайт ${esc(st.gen)}</li>
        <li>Там нажмите закладку «🧺 Меню на неделю» — помощник сверит цены с бюджетом, положит товары в корзину и откроет её</li>
      </ol>
      ${C.bmPhoneHtml()}
      <p class="cc-tip">💡 На компьютере можно без закладки: <a href="prices.html#ext">поставьте расширение для Chrome</a> — тогда хватит одной кнопки.</p>`;
    return `<section class="cart-cta">
      <div class="cc-head"><span class="store-logo" style="--c:${st.color};--ci:${st.ink || '#fff'}">${esc(st.letter)}</span>
        <div><h2>Собрать корзину в ${esc(st.prep)}</h2>
        <p>Помощник подберёт товары под ваш список (${toBuyCount} ${C.plural(toBuyCount, 'позиция', 'позиции', 'позиций')}) и положит их в корзину магазина. Заказ и оплату вы оформляете сами на сайте магазина.</p></div></div>
      ${steps}
      <div class="cc-actions">
        <button class="btn btn-primary btn-lg" id="openStore">🛒 Открыть ${esc(st.acc)} и собрать корзину</button>
        <small>${esc(st.cartNote || '')}${ps.n ? '' : ' · цены пока примерные — помощник сначала узнает настоящие'}</small>
      </div>
    </section>`;
  }

  // ---------- куда уходят деньги: одна полоса по отделам и бюджет ----------
  // Порядок отделов в полосе постоянный (цвета проверены на различимость именно в этом соседстве).
  const SPEND_ORDER = ['veg', 'dairy', 'meat', 'bakery', 'grain', 'other'];
  function spendHtml(rows, total, budget) {
    if (!(total > 0)) return '';
    const sums = {};
    rows.forEach((r) => { sums[r.p.cat] = (sums[r.p.cat] || 0) + r.b.cost; });
    const cats = SPEND_ORDER.filter((c) => sums[c] > 0.004);
    const over = budget > 0 && total > budget;
    const scale = Math.max(total, budget || 0);
    const pct = (v) => Math.round(v / total * 100);
    const segs = cats.map((c) => {
      const v = sums[c], name = window.CATEGORIES[c];
      const tip = `${name} — ${money(v)} · ${pct(v)}%`;
      // доля внутри блока — только если блок достаточно широкий
      return `<span class="sp-seg c-${c}" style="flex:${(v / scale).toFixed(4)}" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}">${v / scale >= 0.11 ? `<em>${pct(v)}%</em>` : ''}</span>`;
    }).join('');
    const left = budget - total;
    const rest = !over && left > 0.005 ? `<span class="sp-rest" style="flex:${(left / scale).toFixed(4)}" data-tip="Остаётся от бюджета — ${money(left)}">${left / scale >= 0.2 ? `<em>осталось ${money(left)}</em>` : ''}</span>` : '';
    // бюджет меньше суммы — отметка на полосе там, где он кончается
    const bx = budget / scale * 100;
    const mark = over ? `<span class="sp-budget${bx > 70 ? ' r' : bx < 30 ? ' l' : ''}" style="left:${bx.toFixed(2)}%"><small>бюджет ${money(budget)}</small></span>` : '';
    return `<section class="spend no-print${over ? ' is-over' : ''}">
      <div class="sp-h"><b>Куда уходят деньги</b><span class="muted">${money(total)} из ${money(budget)}${over ? ` · <span class="sp-over">⚠ больше на ${money(total - budget)}</span>` : ''}</span></div>
      <div class="sp-bar" aria-label="Расходы по отделам">${segs}${rest}${mark}</div>
      <ul class="sp-legend">${cats.map((c) => `<li><i class="c-${c}"></i>${esc(window.CATEGORIES[c])} <b>${money(sums[c])}</b></li>`).join('')}</ul>
    </section>`;
  }
  // подсказка при наведении (и при фокусе с клавиатуры или касании) на блок полосы
  const tipEl = document.createElement('div');
  tipEl.className = 'sp-tip'; tipEl.hidden = true; tipEl.setAttribute('role', 'tooltip');
  document.body.appendChild(tipEl);
  function showTip(el) {
    const r = el.getBoundingClientRect();
    tipEl.textContent = el.dataset.tip; tipEl.hidden = false;
    const half = tipEl.offsetWidth / 2;
    const x = Math.min(Math.max(r.left + r.width / 2, half + 8), document.documentElement.clientWidth - half - 8);
    tipEl.style.left = x + scrollX + 'px'; tipEl.style.top = r.top + scrollY - 8 + 'px';
  }
  ['mouseover', 'focusin'].forEach((ev) => $('#root').addEventListener(ev, (e) => { const s = e.target.closest('.sp-bar [data-tip]'); if (s) showTip(s); }));
  ['mouseout', 'focusout'].forEach((ev) => $('#root').addEventListener(ev, (e) => { if (e.target.closest('.sp-bar [data-tip]')) tipEl.hidden = true; }));

  function render() {
    tipEl.hidden = true;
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
    const ps = C.priceStatus();

    let html = `
      <div class="page-head">
        <div><h1>Список покупок</h1><p>${toBuy.length} ${C.plural(toBuy.length, 'позиция', 'позиции', 'позиций')} на неделю для ${ctx.s.people} ${C.plural(ctx.s.people, 'человека', 'человек', 'человек')}. Соль, специи и вода не учитываются.</p></div>
        <div class="toolbar">
          <button class="btn" id="copy">📋 Скопировать</button>
          <button class="btn btn-ghost" onclick="print()">🖨 Печать</button>
          ${done ? '<button class="btn btn-ghost" id="uncheck">↺ Снять отметки</button>' : ''}
        </div>
      </div>
      <div class="no-print store-line"><span class="muted">Магазин:</span>${C.storePickerHtml(true)}</div>
      <div class="no-print">${cartCtaHtml(toBuy.length - done)}</div>
      <div class="shop-progress no-print">
        <b>${done} / ${toBuy.length}</b>
        <div class="bar"><i style="width:${toBuy.length ? done / toBuy.length * 100 : 0}%"></i></div>
        <span class="muted">${money(doneSum)} из ${money(ev.cost)}</span>
      </div>
      <div class="shop-total"><span>Итого к покупке</span><span style="color:${ev.cost > ctx.s.budget ? 'var(--danger)' : 'var(--primary)'}">${money(ev.cost)} <small class="muted">/ ${money(ctx.s.budget)}</small></span></div>
      ${spendHtml(toBuy, ev.cost, ctx.s.budget)}
      ${C.activeStore().live && !ps.n ? `<div class="alert warn no-print">Сумма посчитана по примерным ценам и развесу по 100 г. В ${esc(C.activeStore().prep)} мясо, овощи и фрукты продаются лотками, пакетами и штуками, поэтому настоящая корзина может выйти заметно дороже. Перед корзиной помощник сам узнает цены магазина и, если не уложится в бюджет, предложит подобрать меню дешевле. <a href="prices.html#helper">Обновить цены сейчас</a></div>` : ''}
      <div class="shop-cols">`;

    for (const [cat, label] of Object.entries(window.CATEGORIES)) {
      const items = toBuy.filter((r) => r.p.cat === cat).sort((a, b) => b.b.cost - a.b.cost);
      if (!items.length) continue;
      const sum = items.reduce((a, r) => a + r.b.cost, 0);
      html += `<section class="shop-group"><h3><i class="cat-key c-${cat}" aria-hidden="true"></i><span class="ce">${window.CATEGORY_EMOJI[cat]}</span>${esc(label)}<small>${money(sum)}</small></h3>`;
      items.forEach((r) => {
        const left = r.b.buyG - r.g;
        const showLeft = r.p.loose ? r.b.stepKg > 0.1 && left >= 100 : left > (r.p.piece || 30);
        const leftTxt = showLeft ? ` · останется ~${C.fmtAmount(r.p, left)}` : '';
        html += `<div class="item ${checked[r.p.id] ? 'done' : ''}">
          <input class="cb" type="checkbox" data-check="${r.p.id}" ${checked[r.p.id] ? 'checked' : ''} aria-label="Куплено">
          <span class="pe">${r.p.emoji}</span>
          <div><div class="iname">${esc(r.p.name)}</div>
            <div class="imeta">нужно ${C.fmtAmount(r.p, r.g)} · купить ${C.fmtBuy(r.p, r.b)}${leftTxt}</div></div>
          <div class="isum">${money(r.b.cost)}</div>
          <div class="links">${linksHtml(r.p)}</div>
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
    const priceNote = !ps.store.live
      ? `Цены примерные: для ${esc(ps.store.gen)} они не обновляются автоматически, но их можно поправить на странице <a href="prices.html">«Магазин»</a>.`
      : ps.n
        ? `Цены ${esc(ps.store.gen)} на ${C.fmtDate(ps.at)} (${ps.n} из ${ps.total} продуктов), остальные примерные. Отмеченные «куплено» продукты в корзину не попадут.`
        : `Цены примерные. Актуальные цены ${esc(ps.store.gen)} можно подтянуть на странице <a href="prices.html">«Магазин»</a>.`;
    html += `</div><p class="footer">${priceNote}</p>`;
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
        const q = r.p.loose ? `${String(Math.round(r.b.qty * 100) / 100).replace('.', ',')} кг` : `${r.b.qty} уп.${r.b.packG ? ' по ' + C.fmtAmount(r.p, r.b.packG) : ''}`;
        txt += `${checked[r.p.id] ? '☑' : '☐'} ${r.p.name} — ${q} (~${money(r.b.cost)})\n`;
      });
      txt += '\n';
    }
    C.copyText(txt).then((ok) => C.toast(ok ? 'Список скопирован — можно вставить в мессенджер' : 'Не удалось скопировать'));
  }

  function openStore() {
    const st = C.activeStore();
    // Открываем без noopener: так помощник на сайте магазина сможет сразу получить список с этой страницы.
    // Е-доставку — сразу на странице корзины: после добавления товаров вы увидите готовую корзину.
    // С расширением добавляем метку #wm-auto: расширение увидит её и само запустит помощника.
    const ext = C.extVersion();
    const w = C.openHelperTab(st, 'cart');
    if (!w) { C.toast('Браузер не дал открыть новую вкладку — разрешите всплывающие окна'); return; }
    C.toast(ext ? `Открыли ${st.acc} — помощник запустится сам. Если панели нет 10 секунд — нажмите значок расширения` : `Открыли ${st.acc}. Нажмите там закладку «🧺 Меню на неделю»`);
  }

  $('#root').addEventListener('change', (e) => {
    if (e.target.name === 'store') {
      C.setActiveStore(e.target.value); saved = C.loadMenu(); C.updatePill(); render();
      C.toast(`Магазин: ${C.activeStore().label}. Цены и ссылки обновлены`);
      return;
    }
    const id = e.target.dataset.check; if (!id) return;
    checked[id] = e.target.checked; C.store.set(C.LS.checked, checked);
    render();
  });
  $('#root').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'copy') copyList();
    if (b.id === 'uncheck') { checked = {}; C.store.set(C.LS.checked, checked); render(); }
    if (b.id === 'openStore') openStore();
  });
  C.onExternalChange(() => { saved = C.loadMenu(); checked = C.store.get(C.LS.checked, {}); C.updatePill(); render(); });
  render();
})();
