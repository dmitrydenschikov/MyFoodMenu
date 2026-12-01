// ============================================================
//  connector.js — помощник «Меню на неделю» на сайте магазина.
//
//  Запускается закладкой «🧺 Меню на неделю» (её можно взять на странице
//  «Магазин» сайта меню) на вкладке edostavka.by или green-dostavka.by:
//   • подбирает товары магазина к списку покупок и кладёт их в корзину;
//   • обновляет цены всех продуктов и передаёт их на сайт меню.
//  Всё происходит в вашем браузере, на открытой вкладке магазина, от вашего
//  имени — так же, как если бы вы искали и добавляли товары руками.
//  Оформление и оплату заказа вы делаете сами.
// ============================================================
(function () {
  'use strict';
  if (window.__wmConnector) { window.__wmConnector.show(); return; }

  const SCRIPT = document.currentScript;
  if (!SCRIPT || !SCRIPT.src) { alert('Помощник «Меню на неделю»: не удалось определить адрес сайта меню.'); return; }
  const SITE = new URL('.', SCRIPT.src).href;            // https://…/MyFoodMenu/
  const SITE_ORIGIN = new URL(SITE).origin;
  const VERSION = '3';

  const HOST = location.hostname.replace(/^www\./, '');
  const TEST = window.__wmTest || null; // только для локальной проверки сайта меню: { store, adapter }
  const STORE_ID = TEST ? TEST.store : /(^|\.)edostavka\.by$/.test(HOST) ? 'edostavka' : /(^|\.)green-dostavka\.by$/.test(HOST) ? 'green' : null;
  if (!STORE_ID) {
    alert('Помощник «Меню на неделю» работает на сайтах магазинов:\n• edostavka.by (Евроопт)\n• green-dostavka.by (Green)\n\nОткройте один из них и нажмите закладку там.');
    return;
  }

  // ---------- общие мелочи ----------
  const NS = {};       // сюда загружаются data.js и match.js с сайта меню
  let M = null;        // WMMatch
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (v) => (Math.round(v * 100) / 100).toFixed(2).replace('.', ',') + ' р.';
  const round2 = (v) => Math.round(v * 100) / 100;
  const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };

  async function loadDeps() {
    for (const f of ['data.js', 'match.js']) {
      const url = SITE + f + '?v=' + Date.now();
      let done = false;
      try {
        const r = await fetch(url, { cache: 'no-store' });
        if (r.ok) { new Function('window', await r.text())(NS); done = true; }
      } catch (e) { /* запасной путь ниже */ }
      if (!done) {
        await new Promise((res, rej) => { const s = document.createElement('script'); s.src = url; s.onload = res; s.onerror = () => rej(new Error('Не удалось загрузить ' + f)); document.head.appendChild(s); });
        ['PRODUCTS', 'MATCH_RULES', 'STORES', 'STORE_QUERIES', 'PRODUCT_EMOJI', 'CATEGORIES', 'WMMatch'].forEach((k) => { if (window[k]) NS[k] = window[k]; });
      }
    }
    if (!NS.PRODUCTS || !NS.MATCH_RULES || !NS.WMMatch) throw new Error('Сайт меню отдал неполные данные.');
    M = NS.WMMatch;
  }

  // ============================================================
  //  Адаптеры магазинов: поиск товаров и добавление в корзину
  // ============================================================
  function walk(o, fn, d) {
    if (!o || typeof o !== 'object' || (d || 0) > 9) return;
    if (Array.isArray(o)) { o.forEach((x) => walk(x, fn, (d || 0) + 1)); return; }
    if (fn(o)) return;
    for (const k in o) walk(o[k], fn, (d || 0) + 1);
  }
  async function readJson(r) { const t = await r.text(); try { return t ? JSON.parse(t) : {}; } catch (e) { return { raw: t.slice(0, 200) }; } }
  const errMsg = (d) => (d && (d.message || d.title || d.error || (Array.isArray(d.errors) && d.errors[0] && (d.errors[0].message || d.errors[0].title)))) || '';

  const EDOSTAVKA = {
    label: 'Е-доставка', gen: 'Е-доставки', prep: 'Е-доставке',
    conc: 3,
    norm(o) {
      const q = o.quantityInfo || {}, pr = o.price || {};
      const byWeight = !!o.soldByWeight;
      const division = +q.division > 0 ? +q.division : (byWeight ? 0.1 : 1);
      const start = +q.startOrderFrom > 0 ? +q.startOrderFrom : division;
      return {
        id: o.productId, name: String(o.productName || '').replace(/[,\s]+$/, ''),
        price: +(pr.discountedPrice || pr.basePrice) || 0, byWeight, kgPrice: parseFloat(pr.measurePrice) || 0,
        step: byWeight ? division : 1, minUnits: byWeight ? Math.max(1, Math.round(start / division)) : Math.max(1, Math.ceil(start)),
        div: byWeight ? 1 : Math.max(1, Math.round(division)),
        avail: !(o.restInformation && o.restInformation.isAvailable === false),
        url: 'https://edostavka.by/product/' + o.productId,
      };
    },
    async search(q) {
      let data = null;
      const bid = (window.__NEXT_DATA__ || {}).buildId;
      if (bid) {
        try { const r = await fetch('/_next/data/' + bid + '/search.json?query=' + encodeURIComponent(q)); if (r.ok) data = await r.json(); } catch (e) { /* ниже — запасной путь */ }
      }
      if (!data) { // сайт обновился и старый buildId не подходит — читаем обычную страницу поиска
        const html = await fetch('/search?query=' + encodeURIComponent(q)).then((r) => r.text());
        const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
        if (m) data = JSON.parse(m[1]);
      }
      const out = [];
      walk(data, (o) => { if (o.productId && o.productName && o.price && typeof o.price === 'object') { out.push(EDOSTAVKA.norm(o)); return true; } return false; });
      return out;
    },
    apiQty: (it, units) => (it.byWeight ? Math.round(units * it.step * 1000) / 1000 : units),
    async addToCart(lines) {
      const H = { Accept: 'application/json', 'Content-Type': 'application/json', 'Web-User-Agent': 'SiteEdostavka/1.0.0' };
      const NEED_LOGIN = 'Е-доставка кладёт товары в корзину, только когда известно, куда доставлять. Войдите в аккаунт или укажите адрес доставки (вверху страницы), затем нажмите «Попробовать ещё раз».';
      // что уже лежит в корзине: количество в Е-доставке задаётся целиком, поэтому берём не меньше, чем есть
      const have = {};
      let cart = null;
      try {
        const r = await fetch('/api/v2?path=basket', { headers: H });
        if (r.ok) cart = await readJson(r);
      } catch (e) { /* не критично */ }
      if (cart) {
        // без получателя (вход или адрес) сайт отвечает «успешно», но ничего не добавляет
        if ('currentRecipient' in cart && !(cart.currentRecipient && cart.currentRecipient.id)) throw new Error(NEED_LOGIN);
        (cart.availableItems || []).forEach((x) => { if (x && x.productId) have[x.productId] = +(x.quantityInfo && x.quantityInfo.quantityInBasket) || 0; });
      }
      const products = lines.map((l) => ({ productId: l.it.id, quantityInBasket: Math.max(EDOSTAVKA.apiQty(l.it, l.units), have[l.it.id] || 0) }));
      const r = await fetch('/api/v2?path=basket/products', { method: 'POST', headers: H, body: JSON.stringify({ products, gtmItemListId: '', gtmItemListName: '' }) });
      const d = await readJson(r);
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) throw new Error(NEED_LOGIN);
        if (r.status === 409) throw new Error('Сейчас редактируется заказ — завершите редактирование и попробуйте снова.');
        throw new Error('Е-доставка ответила ошибкой ' + r.status + (errMsg(d) ? ': ' + errMsg(d) : '') + '. Попробуйте обновить страницу и повторить.');
      }
      const inCart = Array.isArray(d.availableItems) ? new Set(d.availableItems.map((x) => x && x.productId)) : null;
      const missing = inCart ? lines.filter((l) => !inCart.has(l.it.id)) : [];
      if (inCart && missing.length === lines.length) throw new Error(NEED_LOGIN);
      return { added: lines.length - missing.length, missing, cartUrl: '/cart', cartLabel: 'Открыть корзину →' };
    },
  };

  const GREEN = {
    label: 'Green', gen: 'Green', prep: 'Green',
    conc: 3,
    storeId() {
      const u = new URLSearchParams(location.search).get('storeId');
      let q = ((window.__NEXT_DATA__ || {}).query || {}).storeId;
      if (Array.isArray(q)) q = q[0];
      const v = +(u || q);
      return v > 0 ? v : 2;
    },
    norm(p) {
      const sp = p.storeProduct || {};
      const price = (+sp.priceWithSale || +sp.price || 0) / 100;
      const byWeight = p.unit === 'weight';
      let step = 1;
      if (byWeight) { // «фасовка: 0,35-0,5 кг» → одна упаковка ≈ 0,425 кг
        const m = M.norm(p.volume).match(/(\d+(?:[.,]\d+)?)\s*(?:кг|г)?\s*-\s*(\d+(?:[.,]\d+)?)\s*(кг|г)/);
        let lo = 0, hi = 0;
        if (m) { lo = M.num(m[1]); hi = M.num(m[2]); if (m[3] === 'г') { lo /= 1000; hi /= 1000; } }
        step = lo > 0 && hi >= lo && hi <= 10 ? (lo + hi) / 2 : (+p.weightStep > 0 ? p.weightStep / 1000 : 1);
      }
      const sz = M.parseSize(p.volume);
      const title = String(p.title || '').trim();
      const vol = String(p.volume || '').trim();
      return {
        id: p.id, name: title, label: vol && !byWeight && !M.norm(title).includes(M.norm(vol)) ? title + ', ' + vol : title,
        price, byWeight, kgPrice: 0, step, minUnits: 1, div: 1, sizeG: byWeight ? null : sz.g, pcs: sz.pcs,
        avail: sp.isActive !== false && price > 0, url: 'https://green-dostavka.by/product/' + p.slug,
      };
    },
    async search(q) {
      const r = await fetch('/api/v1/products/search/?storeId=' + GREEN.storeId() + '&limit=60&search=' + encodeURIComponent(q), { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error('Поиск Green ответил ошибкой ' + r.status);
      const j = await r.json();
      return (j.items || []).map(GREEN.norm);
    },
    apiQty: (it, units) => units,
    async addToCart(lines) {
      const H = { Accept: 'application/json', 'Content-Type': 'application/json' };
      const r0 = await fetch('/api/v1/carts/', { headers: H });
      if (r0.status === 401 || r0.status === 403) throw new Error('Войдите в аккаунт Green (кнопка «Войти» вверху страницы) и нажмите «Попробовать ещё раз». Без входа Green хранит корзину только внутри своей страницы, и снаружи в неё не добавить.');
      if (!r0.ok) throw new Error('Green не отдал корзину (ошибка ' + r0.status + ').');
      const cart = await readJson(r0);
      if (!cart || !cart.id) throw new Error('Не удалось найти корзину Green. Обновите страницу и попробуйте снова.');
      if (/edit/i.test(String(cart.status || ''))) throw new Error('Сейчас редактируется заказ — завершите редактирование и попробуйте снова.');
      const qty = {};
      for (const x of cart.cartProducts || []) {
        const pid = x && (x.productId != null ? x.productId : x.product && x.product.id);
        if (!(+pid > 0) || !(+x.quantity >= 0)) throw new Error('Не удалось разобрать текущую корзину Green — добавьте товары по ссылкам вручную.');
        qty[pid] = (qty[pid] || 0) + +x.quantity;
      }
      lines.forEach((l) => { qty[l.it.id] = Math.max(qty[l.it.id] || 0, l.units); });
      const products = Object.keys(qty).map((pid) => ({ productId: +pid, quantity: qty[pid] }));
      const r1 = await fetch('/api/v1/carts/' + cart.id + '/products', { method: 'PUT', headers: H, body: JSON.stringify({ products }) });
      if (!r1.ok) { const d = await readJson(r1); throw new Error('Green ответил ошибкой ' + r1.status + (errMsg(d) ? ': ' + errMsg(d) : '') + '.'); }
      // проверяем, что товары действительно на сервере
      let missing = [];
      try {
        const r2 = await fetch('/api/v1/carts/', { headers: H });
        if (r2.ok) {
          const c2 = await readJson(r2);
          const ids = new Set((c2.cartProducts || []).map((x) => +(x && (x.productId != null ? x.productId : x.product && x.product.id))));
          missing = lines.filter((l) => !ids.has(+l.it.id));
        }
      } catch (e) { /* проверка не удалась — не страшно */ }
      if (missing.length === lines.length) throw new Error('Green не принял товары в корзину. Обновите страницу, проверьте, что вы вошли в аккаунт, и попробуйте ещё раз.');
      // Green держит копию корзины в браузере и при загрузке страницы отправляет её на сервер.
      // Убираем эту копию, чтобы после обновления страницы сайт взял новую корзину с сервера.
      try { localStorage.removeItem('selected_prods'); } catch (e) { /* ничего */ }
      return { added: lines.length - missing.length, missing, reload: true, cartLabel: 'Обновить страницу →' };
    },
  };

  const ADAPTER = TEST && TEST.adapter ? TEST.adapter : STORE_ID === 'edostavka' ? EDOSTAVKA : GREEN;

  // поиск с кэшем: одни и те же запросы нужны и для корзины, и для цен
  const cache = new Map();
  function searchCached(q) {
    if (!cache.has(q)) cache.set(q, ADAPTER.search(q).catch((e) => { cache.delete(q); throw e; }));
    return cache.get(q);
  }
  const queryFor = (p) => (((NS.STORE_QUERIES || {})[STORE_ID] || {})[p.id]) || p.q || p.name;
  async function pool(items, n, fn, onProgress) {
    let next = 0, done = 0;
    const out = new Array(items.length);
    async function worker() {
      while (next < items.length) {
        const k = next++;
        try { out[k] = await fn(items[k], k); } catch (e) { out[k] = { error: e }; }
        done++; if (onProgress) onProgress(done, items.length);
        await sleep(120);
      }
    }
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
    return out;
  }

  // ============================================================
  //  Интерфейс (в Shadow DOM, чтобы не смешиваться со стилями магазина)
  // ============================================================
  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .wm { font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #18261e; background: #fff;
      width: min(410px, calc(100vw - 24px)); max-height: min(82vh, 760px); display: flex; flex-direction: column;
      border-radius: 18px; box-shadow: 0 18px 50px rgba(0,0,0,.28), 0 0 0 1px rgba(0,0,0,.06); overflow: hidden; }
    header { display: flex; align-items: center; gap: 8px; padding: 12px 12px 12px 16px; background: #2e8b57; color: #fff; }
    header b { font-size: 15px; white-space: nowrap; }
    header .st { background: rgba(255,255,255,.22); border-radius: 999px; padding: 2px 9px; font-size: 12px; font-weight: 700; white-space: nowrap; }
    header .sp { flex: 1; }
    header button { appearance: none; border: 0; background: rgba(255,255,255,.16); color: #fff; width: 30px; height: 30px; border-radius: 9px; font-size: 18px; line-height: 1; cursor: pointer; }
    header button:hover { background: rgba(255,255,255,.3); }
    .body { overflow: auto; padding: 12px; display: grid; gap: 10px; }
    section { border: 1px solid #e3ebe6; border-radius: 14px; padding: 12px; }
    h3 { margin: 0 0 6px; font-size: 14.5px; display: flex; align-items: center; gap: 6px; }
    p { margin: 0 0 8px; }
    .muted { color: #66756c; font-size: 12.5px; }
    .btn { appearance: none; border: 0; border-radius: 11px; padding: 10px 14px; font: inherit; font-weight: 800; cursor: pointer; background: #2e8b57; color: #fff; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
    .btn:hover { filter: brightness(1.06); }
    .btn[disabled] { opacity: .55; cursor: default; }
    .btn.ghost { background: #eef5f0; color: #18261e; }
    .btn.wide { width: 100%; }
    .bar { height: 7px; background: #e9efeb; border-radius: 99px; overflow: hidden; margin: 8px 0 4px; }
    .bar i { display: block; height: 100%; background: #2e8b57; transition: width .2s; }
    .rows { margin: 4px 0 0; }
    .row { display: grid; grid-template-columns: 18px 22px minmax(0,1fr) auto; gap: 2px 8px; align-items: start; padding: 9px 0; border-top: 1px solid #eef2ef; }
    .row:first-child { border-top: 0; }
    .row input { margin: 3px 0 0; accent-color: #2e8b57; }
    .row .e { font-size: 17px; line-height: 1.2; }
    .row .n { font-weight: 700; }
    .row .c { font-weight: 800; white-space: nowrap; text-align: right; }
    .row.off .n, .row.off .c { opacity: .45; }
    .row select { grid-column: 3 / 5; width: 100%; font: inherit; font-size: 12.5px; padding: 5px 6px; border-radius: 9px; border: 1px solid #d4ddd7; background: #fff; color: inherit; margin-top: 4px; }
    .row .miss { grid-column: 3 / 5; font-size: 12.5px; color: #a15c00; }
    .row a { color: #1f6fb2; }
    .total { display: flex; justify-content: space-between; align-items: baseline; font-weight: 800; font-size: 15px; margin: 10px 0 8px; padding-top: 10px; border-top: 2px solid #e3ebe6; }
    .msg { border-radius: 11px; padding: 9px 11px; font-size: 13px; margin: 8px 0; }
    .msg.err { background: #fff1ee; color: #9b2c17; }
    .msg.ok { background: #ebf8f0; color: #1d6a3c; }
    .msg.info { background: #f1f5ff; color: #23407a; }
    .actions { display: grid; gap: 8px; margin-top: 8px; }
    .sum-line { font-size: 15px; margin: 2px 0 8px; }
    .foot { display: flex; justify-content: space-between; font-size: 12px; color: #7b897f; padding: 0 4px; }
    .foot a { color: inherit; }
    .pill { appearance: none; border: 0; cursor: pointer; font: 800 14px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: #2e8b57; color: #fff; padding: 12px 16px; border-radius: 999px; box-shadow: 0 10px 30px rgba(0,0,0,.25); }
    details { margin-top: 6px; } summary { cursor: pointer; color: #66756c; font-size: 12.5px; }
    ul { margin: 6px 0 0; padding-left: 18px; font-size: 12.5px; color: #66756c; }
  `;

  const hostEl = document.createElement('div');
  hostEl.id = 'weekmenu-helper';
  hostEl.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483646;';
  const shadow = hostEl.attachShadow({ mode: 'open' });
  document.documentElement.appendChild(hostEl);

  const S = {
    min: false,
    loading: true, fatal: '',
    cart: 'wait',            // wait | none | nomenu | loading | auto | ready | adding | done | error
    review: false, stay: false, autoLeft: 0,
    cartMsg: '', progress: [0, 0], rows: [], result: null,
    prices: { state: 'idle', progress: [0, 0], items: null, missing: [], sent: false, at: 0 },
  };

  function needLabel(p, g) {
    if (p.piece) return Math.ceil(g / p.piece - 0.05) + ' шт';
    if (p.liquid) { const ml = g * 1000 / p.pack; return ml >= 1000 ? M.fmtNum(ml / 1000) + ' л' : Math.ceil(ml / 10) * 10 + ' мл'; }
    return g >= 1000 ? M.fmtNum(g / 1000) + ' кг' : Math.ceil(g / 10) * 10 + ' г';
  }
  const searchUrl = (p) => {
    const st = (NS.STORES || []).find((s) => s.id === STORE_ID);
    return st && st.search ? st.search.replace('{q}', encodeURIComponent(queryFor(p))) : '#';
  };
  const emoji = (p) => (NS.PRODUCT_EMOJI || {})[p.id] || '🛒';
  const optText = (o) => `${o.it.label || o.it.name} — ${money(o.it.price)}${o.it.byWeight ? '/кг' : ''} · ${o.plan.label} = ${money(o.plan.cost)}`;

  function cartHtml() {
    const st = S.cart;
    let h = `<section><h3>🛒 Список покупок → корзина</h3>`;
    if (st === 'wait') h += `<p class="muted">Запрашиваю список покупок у сайта меню…</p>`;
    if (st === 'none' || st === 'nomenu') {
      if (st === 'nomenu') h += `<div class="msg info">На сайте меню пока нет составленного меню. <a href="${esc(SITE)}index.html" target="_blank" rel="noopener">Составить меню ↗</a></div>`;
      h += `<p class="muted">Помощник возьмёт список покупок с сайта меню, подберёт товары ${esc(ADAPTER.gen)} и положит их в корзину. Оформить заказ останется вам.</p>
        <div class="actions"><button class="btn wide" data-a="load">📋 Загрузить список покупок</button></div>`;
    }
    if (st === 'loading') {
      const [d, t] = S.progress;
      h += `<p class="muted">Подбираю товары: ${d} из ${t || '…'}</p><div class="bar"><i style="width:${t ? d / t * 100 : 4}%"></i></div>`;
    }
    const on = S.rows.filter((r) => r.on && r.sel >= 0);
    const total = on.reduce((a, r) => a + r.options[r.sel].plan.cost, 0);
    const miss = S.rows.filter((r) => !r.options.length);
    const summary = `<div class="sum-line">🧺 Подобрали <b>${on.length} ${plural(on.length, 'товар', 'товара', 'товаров')}</b> на <b>${money(total)}</b></div>` +
      (miss.length ? `<p class="muted">Не нашлось в ${esc(ADAPTER.prep || ADAPTER.label)}: ${miss.map((r) => esc(r.p.name)).join(', ')}.</p>` : '');
    const res = S.result || {};
    const doneMsg = `<div class="msg ok">✅ В корзину добавлено: ${res.added} ${plural(res.added || 0, 'товар', 'товара', 'товаров')}.${res.missing && res.missing.length ? ' Не добавились: ' + res.missing.map((l) => esc(l.p.name)).join(', ') + ' — возможно, их нет в наличии.' : ''}</div>`;
    const goMsg = S.stay ? '' : `<p class="muted">${res.reload ? 'Сейчас страница обновится — корзина будет вверху справа.' : 'Открываем корзину…'}</p>`;
    const doneActs = `<div class="actions"><button class="btn wide" data-a="opencart">${esc(res.cartLabel || 'Открыть корзину →')}</button>${S.stay ? '' : '<button class="btn ghost wide" data-a="stay">Остаться на этой странице</button>'}</div>`;
    // быстрый путь: короткая сводка, отсчёт и сразу в корзину
    if (!S.review && (st === 'auto' || st === 'adding' || st === 'done' || st === 'error')) {
      h += summary;
      if (st === 'auto') h += `<div class="msg info">Кладём в корзину через <b>${S.autoLeft}</b>…</div>
        <div class="actions"><button class="btn wide" data-a="now">Положить сейчас</button><button class="btn ghost wide" data-a="review">Проверить список</button></div>`;
      if (st === 'adding') h += `<div class="actions"><button class="btn wide" disabled>Кладём в корзину…</button></div>`;
      if (st === 'error') h += `<div class="msg err">${esc(S.cartMsg)}</div><div class="actions"><button class="btn wide" data-a="add">Попробовать ещё раз</button><button class="btn ghost wide" data-a="review">Проверить список</button></div>`;
      if (st === 'done') h += doneMsg + goMsg + doneActs;
      return h + `</section>`;
    }
    if (st === 'ready' || st === 'adding' || st === 'done' || st === 'error') {
      h += `<div class="rows">` + S.rows.map((r, i) => {
        const o = r.sel >= 0 ? r.options[r.sel] : null;
        return `<div class="row ${r.on && o ? '' : 'off'}">
          <input type="checkbox" data-on="${i}" ${r.on && o ? 'checked' : ''} ${o ? '' : 'disabled'} aria-label="Брать">
          <span class="e">${emoji(r.p)}</span>
          <div><div class="n">${esc(r.p.name)}</div><div class="muted">нужно ${needLabel(r.p, r.g)}${o ? ' · ' + esc(o.plan.label) : ''}</div></div>
          <div class="c">${o ? money(o.plan.cost) : '—'}</div>
          ${o ? `<select data-sel="${i}" ${st === 'adding' || st === 'done' ? 'disabled' : ''}>${r.options.map((x, k) => `<option value="${k}" ${k === r.sel ? 'selected' : ''}>${esc(optText(x))}</option>`).join('')}</select>`
              : `<div class="miss">Не нашлось подходящего товара. <a href="${esc(searchUrl(r.p))}" target="_blank" rel="noopener">Поискать вручную ↗</a></div>`}
        </div>`;
      }).join('') + `</div>
        <div class="total"><span>Итого: ${on.length} ${plural(on.length, 'товар', 'товара', 'товаров')}</span><span>${money(total)}</span></div>`;
      if (miss.length) h += `<p class="muted">Без пары: ${miss.map((r) => esc(r.p.name)).join(', ')} — их можно найти вручную по ссылкам выше.</p>`;
      if (st === 'ready') h += `<div class="actions"><button class="btn wide" data-a="add" ${on.length ? '' : 'disabled'}>Добавить в корзину ${esc(ADAPTER.gen)}</button></div>
        <p class="muted" style="margin-top:8px">Если товар уже лежит в корзине, его количество станет не меньше нужного — ничего не задвоится.</p>`;
      if (st === 'adding') h += `<div class="actions"><button class="btn wide" disabled>Добавляю…</button></div>`;
      if (st === 'error') h += `<div class="msg err">${esc(S.cartMsg)}</div><div class="actions"><button class="btn wide" data-a="add">Попробовать ещё раз</button></div>`;
      if (st === 'done') h += doneMsg + goMsg + doneActs;
    }
    return h + `</section>`;
  }

  function pricesHtml() {
    const P = S.prices;
    let h = `<section><h3>🔄 Цены ${esc(ADAPTER.gen)} для меню</h3>`;
    if (P.state === 'idle') h += `<p class="muted">Найду актуальные цены всех ${NS.PRODUCTS ? NS.PRODUCTS.length : ''} продуктов, чтобы меню и бюджет считались по этому магазину. Займёт ${STORE_ID === 'green' ? 'около минуты' : '20–40 секунд'}.</p>
        <div class="actions"><button class="btn ghost wide" data-a="prices">Обновить цены</button></div>`;
    if (P.state === 'running') { const [d, t] = P.progress; h += `<p class="muted">Ищу цены: ${d} из ${t}</p><div class="bar"><i style="width:${t ? d / t * 100 : 4}%"></i></div>`; }
    if (P.state === 'done') {
      const n = Object.keys(P.items || {}).length, total = (NS.PRODUCTS || []).length;
      h += `<div class="msg ok">Цены найдены для ${n} из ${total} продуктов.${P.sent ? ' Они уже на сайте меню ✓' : ''}</div>`;
      if (P.missing.length) h += `<details><summary>Без цены (${P.missing.length}) — останутся примерные</summary><ul>${P.missing.map((p) => `<li>${esc(p.name)}</li>`).join('')}</ul></details>`;
      if (!P.sent) h += `<div class="actions"><a class="btn wide" href="${esc(SITE + 'prices.html#import=' + encodeURIComponent(JSON.stringify({ v: 2, store: STORE_ID, at: P.at, items: P.items })))}" target="_blank" rel="noopener">Перенести цены на сайт меню →</a></div>`;
    }
    if (P.state === 'error') h += `<div class="msg err">${esc(P.msg)}</div><div class="actions"><button class="btn ghost wide" data-a="prices">Попробовать ещё раз</button></div>`;
    return h + `</section>`;
  }

  function render() {
    if (S.min) { shadow.innerHTML = `<style>${CSS}</style><button class="pill" data-a="max">🥗 Меню на неделю</button>`; return; }
    let body;
    if (S.fatal) body = `<section><div class="msg err">${esc(S.fatal)}</div><p class="muted">Проверьте интернет и попробуйте нажать закладку ещё раз.</p></section>`;
    else if (S.loading) body = `<section><p class="muted">Загружаю базу продуктов с сайта меню…</p><div class="bar"><i style="width:30%"></i></div></section>`;
    else body = cartHtml() + pricesHtml();
    const oldBody = shadow.querySelector('.body');
    const scroll = oldBody ? oldBody.scrollTop : 0;
    shadow.innerHTML = `<style>${CSS}</style>
      <div class="wm" role="dialog" aria-label="Помощник Меню на неделю">
        <header><b>🥗 Меню на неделю</b><span class="st">${esc(ADAPTER.label)}</span><span class="sp"></span>
          <button data-a="min" title="Свернуть" aria-label="Свернуть">–</button><button data-a="close" title="Закрыть" aria-label="Закрыть">×</button></header>
        <div class="body">${body}
          <div class="foot"><a href="${esc(SITE)}shopping.html" target="_blank" rel="noopener">Сайт меню ↗</a><span>помощник v${VERSION}</span></div>
        </div>
      </div>`;
    const newBody = shadow.querySelector('.body');
    if (newBody && scroll) newBody.scrollTop = scroll;
  }
  function setProgress(kind, d, t) {
    if (kind === 'cart') S.progress = [d, t]; else S.prices.progress = [d, t];
    render();
  }

  // ---------- корзина ----------
  async function buildCart(list) {
    S.cart = 'loading'; S.rows = []; S.result = null; S.progress = [0, 0]; render();
    const byId = {}; NS.PRODUCTS.forEach((p) => { byId[p.id] = p; });
    const needs = (list.items || []).filter((x) => byId[x.id] && x.g > 0);
    const res = await pool(needs, ADAPTER.conc, async (x) => {
      const p = byId[x.id];
      const items = await searchCached(queryFor(p));
      return { p, g: x.g, fc: M.forCart(p, M.candidates(p, NS.MATCH_RULES[p.id], items), x.g) };
    }, (d, t) => setProgress('cart', d, t));
    S.rows = res.map((r, k) => {
      const p = byId[needs[k].id], g = needs[k].g;
      if (!r || r.error || !r.fc) return { p, g, options: [], sel: -1, on: false };
      const options = r.fc.options.slice(0, 15);
      return { p, g, options, sel: 0, on: true };
    });
    const cats = Object.keys(NS.CATEGORIES || {});
    S.rows.sort((a, b) => (b.options.length > 0) - (a.options.length > 0) || cats.indexOf(a.p.cat) - cats.indexOf(b.p.cat));
    S.review = false; S.stay = false;
    if (S.rows.some((r) => r.on && r.sel >= 0)) startAuto(); else { S.cart = 'ready'; S.review = true; render(); }
  }

  // отсчёт перед тем, как положить товары: можно положить сразу или сначала проверить список
  let autoTimer = null, goTimer = null;
  function startAuto() {
    S.cart = 'auto'; S.autoLeft = 3; render();
    clearInterval(autoTimer);
    autoTimer = setInterval(() => {
      S.autoLeft -= 1;
      if (S.autoLeft <= 0) { clearInterval(autoTimer); addToCart(); } else render();
    }, 1000);
  }
  function review() { clearInterval(autoTimer); S.review = true; if (S.cart === 'auto' || S.cart === 'error') S.cart = 'ready'; render(); }

  // в корзину магазина: на Е-доставке — страница корзины, на Green — обновлённая страница с корзиной в шапке
  function goToCart() {
    clearTimeout(goTimer);
    const r = S.result || {};
    const here = location.pathname.replace(/\/$/, '');
    if (r.reload || (r.cartUrl && here === r.cartUrl.replace(/\/$/, ''))) location.reload();
    else location.href = r.cartUrl || '/';
  }

  async function addToCart() {
    clearInterval(autoTimer);
    const lines = S.rows.filter((r) => r.on && r.sel >= 0).map((r) => ({ p: r.p, it: r.options[r.sel].it, units: r.options[r.sel].plan.units }));
    if (!lines.length) return;
    S.cart = 'adding'; S.stay = false; render();
    try { S.result = await ADAPTER.addToCart(lines); S.cart = 'done'; }
    catch (e) { S.cart = 'error'; S.cartMsg = (e && e.message) || String(e); }
    render();
    if (S.cart === 'done') { clearTimeout(goTimer); goTimer = setTimeout(goToCart, 1800); }
  }

  let waitTimer = null;
  function requestList() {
    // открываем страницу «Покупки» сайта меню — она передаст список в эту вкладку и закроется
    const w = window.open(SITE + 'shopping.html#wm-send=' + STORE_ID + '&o=' + encodeURIComponent(location.origin), '_blank');
    if (!w) { S.cart = 'none'; render(); alert('Браузер не дал открыть сайт меню. Разрешите всплывающие окна для этого сайта и нажмите кнопку ещё раз.'); return; }
    S.cart = 'wait'; render();
    clearTimeout(waitTimer);
    waitTimer = setTimeout(() => { if (S.cart === 'wait') { S.cart = 'none'; render(); } }, 20000);
  }

  // ---------- цены ----------
  async function updatePrices() {
    const prods = NS.PRODUCTS.filter((p) => NS.MATCH_RULES[p.id]);
    S.prices = { state: 'running', progress: [0, prods.length], items: null, missing: [], sent: false, at: 0 };
    render();
    const items = {}, missing = [];
    let errors = 0;
    await pool(prods, ADAPTER.conc, async (p) => {
      let found;
      try { found = await searchCached(queryFor(p)); } catch (e) { errors++; missing.push(p); return; }
      const cands = M.candidates(p, NS.MATCH_RULES[p.id], found);
      const pick = M.pickPrice(cands);
      if (pick) items[p.id] = { price: round2(pick.our), src: pick.it.label || pick.it.name, pid: pick.it.id, url: pick.it.url, n: cands.length, buy: M.pickBuy(p, cands, pick) };
      else missing.push(p);
    }, (d, t) => setProgress('prices', d, t));
    if (!Object.keys(items).length) {
      S.prices = { state: 'error', msg: errors ? 'Магазин не ответил на поиск. Обновите страницу и попробуйте ещё раз.' : 'Не удалось подобрать ни одного товара.', progress: [0, 0], items: null, missing: [] };
      render(); return;
    }
    S.prices = { state: 'done', progress: [0, 0], items, missing, sent: false, at: Date.now() };
    render();
    // если эту вкладку открыли с сайта меню — отправляем цены прямо туда
    if (window.opener) try { window.opener.postMessage({ wm: 1, type: 'prices', store: STORE_ID, at: S.prices.at, items }, SITE_ORIGIN); } catch (e) { /* покажем ссылку */ }
  }

  // ---------- события ----------
  shadow.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    const act = a.dataset.a;
    if (act === 'close') { hostEl.remove(); delete window.__wmConnector; }
    if (act === 'min') { S.min = true; render(); }
    if (act === 'max') { S.min = false; render(); }
    if (act === 'load') requestList();
    if (act === 'add') addToCart();
    if (act === 'prices') updatePrices();
    if (act === 'opencart') goToCart();
    if (act === 'now') addToCart();
    if (act === 'review') review();
    if (act === 'stay') { clearTimeout(goTimer); S.stay = true; render(); }
  });
  shadow.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.sel != null) { S.rows[+t.dataset.sel].sel = +t.value; render(); }
    if (t.dataset.on != null) { S.rows[+t.dataset.on].on = t.checked; render(); }
  });
  window.addEventListener('message', (e) => {
    if (e.origin !== SITE_ORIGIN || !e.data || e.data.wm !== 1) return;
    if (e.data.type === 'list') {
      clearTimeout(waitTimer);
      if (S.loading) { S.pendingList = e.data.list || null; return; }
      if (S.cart === 'loading' || S.cart === 'adding' || S.cart === 'auto') return;
      if (e.data.list && e.data.list.items && e.data.list.items.length) buildCart(e.data.list);
      else { S.cart = 'nomenu'; render(); }
    }
    if (e.data.type === 'prices-ok') { S.prices.sent = true; render(); }
  });

  window.__wmConnector = {
    show() { S.min = false; if (!document.documentElement.contains(hostEl)) document.documentElement.appendChild(hostEl); render(); },
    debug: { S, cache, NS, adapter: ADAPTER, buildCart, addToCart }, // для диагностики из консоли
  };
  render();

  // если вкладку магазина открыли кнопкой с сайта меню — сразу просим у него список
  if (window.opener) { try { window.opener.postMessage({ wm: 1, type: 'hello', store: STORE_ID, v: VERSION }, SITE_ORIGIN); } catch (e) { /* нет связи */ } }

  loadDeps().then(() => {
    S.loading = false;
    if (S.pendingList !== undefined) {
      const l = S.pendingList; delete S.pendingList;
      if (l && l.items && l.items.length) { buildCart(l); return; }
      S.cart = 'nomenu';
    } else if (S.cart === 'wait') {
      if (window.opener) waitTimer = setTimeout(() => { if (S.cart === 'wait') { S.cart = 'none'; render(); } }, 1500);
      else S.cart = 'none';
    }
    render();
  }).catch((e) => { S.loading = false; S.fatal = (e && e.message) || 'Не удалось загрузить данные сайта меню.'; render(); });
})();
