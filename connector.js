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
  const VERSION = '4';
  // Метка расширения «вкладку открыли кнопкой сайта меню» (переживает перезагрузку страницы магазина).
  // Помощник снимает её, когда сделал своё или ждёт решения пользователя, — чтобы не запускаться снова.
  const AUTO_KEY = 'weekmenu-auto';
  const clearAutoFlag = () => { try { sessionStorage.removeItem(AUTO_KEY); } catch (e) { /* ничего */ } };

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

  // Магазин перестал отвечать на поиск (ответ 403/429 или страница-проверка вместо результатов).
  // Дальше запросы не шлём: повторять — только злить защиту сайта.
  class LimitError extends Error {}
  let limited = false;
  // запрос с ограничением по времени: зависший ответ не должен останавливать всё остальное
  async function getT(url, opts, ms) {
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    const t = ac ? setTimeout(() => ac.abort(), ms || 20000) : 0;
    try { return await fetch(url, Object.assign({}, opts, ac ? { signal: ac.signal } : {})); }
    finally { clearTimeout(t); }
  }
  const errMsg = (d) => (d && (d.message || d.title || d.error || (Array.isArray(d.errors) && d.errors[0] && (d.errors[0].message || d.errors[0].title)))) || '';

  const EDOSTAVKA = {
    label: 'Е-доставка', gen: 'Е-доставки', prep: 'Е-доставке',
    conc: 2, gap: 250, // Е-доставка ограничивает частые запросы — ищем по два товара с паузами
    needLogin: 'Е-доставка кладёт товары в корзину, только когда известно, куда доставлять. Войдите в аккаунт или укажите адрес доставки (вверху страницы), затем нажмите «Попробовать ещё раз».',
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
        let r = null;
        try { r = await getT('/_next/data/' + bid + '/search.json?query=' + encodeURIComponent(q)); } catch (e) { /* ниже — запасной путь */ }
        if (r && (r.status === 403 || r.status === 429)) throw new LimitError();
        if (r && r.ok) { try { data = await r.json(); } catch (e) { data = null; } }
      }
      if (!data) { // сайт обновился и старый buildId не подходит — читаем обычную страницу поиска
        const r = await getT('/search?query=' + encodeURIComponent(q));
        if (r.status === 403 || r.status === 429) throw new LimitError();
        const m = (await r.text()).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
        if (!m) throw new LimitError(); // вместо результатов — проверка «вы не робот» или другая страница
        data = JSON.parse(m[1]);
      }
      const out = [];
      walk(data, (o) => { if (o.productId && o.productName && o.price && typeof o.price === 'object') { out.push(EDOSTAVKA.norm(o)); return true; } return false; });
      return out;
    },
    apiQty: (it, units) => (it.byWeight ? Math.round(units * it.step * 1000) / 1000 : units),
    H: { Accept: 'application/json', 'Content-Type': 'application/json', 'Web-User-Agent': 'SiteEdostavka/1.0.0' },
    // Перед тем как класть: можно ли (вошёл ли пользователь) и сколько товаров уже в корзине
    async peekCart() {
      const r = await getT('/api/v2?path=basket', { headers: EDOSTAVKA.H }, 15000);
      if (!r.ok) return null;
      const cart = await readJson(r);
      if ('currentRecipient' in cart && !(cart.currentRecipient && cart.currentRecipient.id)) return { login: false };
      return { n: (cart.availableItems || []).filter((x) => x && x.productId).length };
    },
    async addToCart(lines) {
      const H = EDOSTAVKA.H;
      const NEED_LOGIN = EDOSTAVKA.needLogin;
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
    conc: 3, gap: 120,
    needLogin: 'Войдите в аккаунт Green (кнопка «Войти» вверху страницы) и нажмите «Попробовать ещё раз». Без входа Green хранит корзину только внутри своей страницы, и снаружи в неё не добавить.',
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
      const r = await getT('/api/v1/products/search/?storeId=' + GREEN.storeId() + '&limit=60&search=' + encodeURIComponent(q), { headers: { Accept: 'application/json' } });
      if (r.status === 403 || r.status === 429) throw new LimitError();
      if (!r.ok) throw new Error('Поиск Green ответил ошибкой ' + r.status);
      let j;
      try { j = await r.json(); } catch (e) { throw new LimitError(); } // вместо данных — страница-проверка
      return (j.items || []).map(GREEN.norm);
    },
    apiQty: (it, units) => units,
    async peekCart() {
      const r = await getT('/api/v1/carts/', { headers: { Accept: 'application/json' } }, 15000);
      if (r.status === 401 || r.status === 403) return { login: false };
      if (!r.ok) return null;
      const cart = await readJson(r);
      return { n: (cart.cartProducts || []).filter((x) => x && +x.quantity > 0).length };
    },
    async addToCart(lines) {
      const H = { Accept: 'application/json', 'Content-Type': 'application/json' };
      const r0 = await fetch('/api/v1/carts/', { headers: H });
      if (r0.status === 401 || r0.status === 403) throw new Error(GREEN.needLogin);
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
      while (next < items.length && !limited) {
        const k = next++;
        try { out[k] = await fn(items[k], k); } catch (e) { out[k] = { error: e }; if (e instanceof LimitError) limited = true; }
        done++; if (onProgress) onProgress(done, items.length);
        await sleep(ADAPTER.gap || 120);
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
    .msg.warn { background: #fff6e5; color: #7a4a00; }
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
    // wait | none | nomenu | prices (шаг 1: цены) | loading (подбор) | confirm (ждём решения) | replan | auto | ready | adding | done | error
    cart: 'wait',
    review: false, stay: false, autoLeft: 0,
    cartMsg: '', progress: [0, 0], rows: [], result: null,
    job: '', list: null, pi: null, budget: 0, total: 0, have: 0, over: false, replanned: false,
    pricesStep: false, pricesWhy: '', pricesDone: false, siteOk: false, retry: '', note: '',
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
    const G = esc(ADAPTER.gen);
    let h = `<section><h3>🛒 Список покупок → корзина</h3>`;
    if (st === 'wait') h += `<p class="muted">Запрашиваю список покупок у сайта меню…</p>`;
    if (st === 'nomenu') h += `<div class="msg info">На сайте меню пока нет составленного меню. <a href="${esc(SITE)}index.html" target="_blank" rel="noopener">Составить меню ↗</a></div>`;
    if (st === 'none' && S.list) {
      h += `<p class="muted">Список покупок с сайта меню: ${S.list.items.length} ${plural(S.list.items.length, 'позиция', 'позиции', 'позиций')}${S.budget ? ` (бюджет ${money(S.budget)})` : ''}. Помощник сверит цены ${G} с бюджетом и положит товары в корзину.</p>
        <div class="actions"><button class="btn wide" data-a="build">🛒 Собрать корзину</button></div>`;
    } else if (st === 'none' || st === 'nomenu') {
      h += `<p class="muted">Помощник возьмёт список покупок с сайта меню, подберёт товары ${G} и положит их в корзину. Оформить заказ останется вам.</p>
        <div class="actions"><button class="btn wide" data-a="load">📋 Загрузить список покупок</button></div>`;
    }
    if (st === 'prices') {
      const [d, t] = S.prices.progress;
      h += `<p class="muted"><b>Шаг 1 из 2.</b> ${S.pricesWhy === 'stale' ? `Цены ${G} на сайте меню устарели` : `На сайте меню ещё нет цен ${G}`} — узнаю их, чтобы проверить бюджет: ${d} из ${t || '…'}</p>
        <div class="bar"><i style="width:${t ? d / t * 100 : 4}%"></i></div>
        <p class="muted">Многие продукты здесь продаются лотками, пакетами и штуками — сверю, сколько корзина будет стоить на самом деле.</p>`;
    }
    if (st === 'loading') {
      const [d, t] = S.progress;
      h += `<p class="muted">${S.pricesStep ? '<b>Шаг 2 из 2.</b> ' : ''}Подбираю товары: ${d} из ${t || '…'}</p><div class="bar"><i style="width:${t ? d / t * 100 : 4}%"></i></div>`;
    }
    if (st === 'replan') h += `<p class="muted">Подбираю на сайте меню новое меню под бюджет ${money(S.budget)} по ценам ${G}…</p><div class="bar"><i style="width:60%"></i></div>`;
    if (st === 'error' && !S.rows.length) {
      h += `<div class="msg err">${esc(S.cartMsg)}</div><div class="actions"><button class="btn wide" data-a="retry">Попробовать ещё раз</button></div>`;
      return h + `</section>`;
    }
    const on = S.rows.filter((r) => r.on && r.sel >= 0);
    const total = on.reduce((a, r) => a + r.options[r.sel].plan.cost, 0);
    const miss = S.rows.filter((r) => !r.options.length);
    const summary = `<div class="sum-line">🧺 Подобрали <b>${on.length} ${plural(on.length, 'товар', 'товара', 'товаров')}</b> на <b>${money(total)}</b>${S.budget ? `<span class="muted"> · бюджет ${money(S.budget)}</span>` : ''}</div>` +
      (S.replanned ? `<div class="msg ok">Меню на сайте пересобрано под цены ${G}.</div>` : '') +
      (miss.length ? `<p class="muted">Не нашлось в ${esc(ADAPTER.prep || ADAPTER.label)}: ${miss.map((r) => esc(r.p.name)).join(', ')}.</p>` : '');
    const res = S.result || {};
    const doneMsg = `<div class="msg ok">✅ В корзину добавлено: ${res.added} ${plural(res.added || 0, 'товар', 'товара', 'товаров')}.${res.missing && res.missing.length ? ' Не добавились: ' + res.missing.map((l) => esc(l.p.name)).join(', ') + ' — возможно, их нет в наличии.' : ''}</div>`;
    const goMsg = S.stay ? '' : `<p class="muted">${res.reload ? 'Сейчас страница обновится — корзина будет вверху справа.' : 'Открываем корзину…'}</p>`;
    const doneActs = `<div class="actions"><button class="btn wide" data-a="opencart">${esc(res.cartLabel || 'Открыть корзину →')}</button>${S.stay ? '' : '<button class="btn ghost wide" data-a="stay">Остаться на этой странице</button>'}</div>`;
    // корзина дороже бюджета или в ней уже что-то лежит: ничего не кладём, пока пользователь не решит
    const canReplan = S.over && !S.replanned && S.siteOk && !!siteWin();
    const overMsg = S.over ? `<div class="msg warn">Корзина дороже бюджета (${money(S.budget)})${S.replanned
      ? `, а дешевле по ценам ${G} подобрать не получилось — уберите лишнее в «Проверить список» или поднимите бюджет на сайте меню.`
      : `: ${G} продаёт мясо, овощи и фрукты лотками, пакетами и штуками, а меню считалось по примерным ценам и развесу по 100 г.`}</div>` : '';
    const haveMsg = S.have ? `<div class="msg info">В корзине ${G} уже есть ${S.have} ${plural(S.have, 'товар', 'товара', 'товаров')} — они останутся: помощник ничего не убирает. Если собираете корзину заново, сначала очистите её на сайте магазина.</div>` : '';
    const confirmActs = `<div class="actions">
        ${canReplan ? `<button class="btn wide" data-a="replan">🔀 Подобрать меню под бюджет</button>` : ''}
        <button class="btn ${canReplan ? 'ghost ' : ''}wide" data-a="add">Положить в корзину · ${money(total)}</button>
        <button class="btn ghost wide" data-a="review">Проверить список</button></div>
      ${canReplan ? `<p class="muted" style="margin-top:8px">«Подобрать меню» заменит меню на сайте более дешёвым с теми же настройками — по настоящим ценам и упаковкам ${G}.</p>` : ''}`;
    // быстрый путь: короткая сводка и кнопки
    if (!S.review && S.rows.length && ['confirm', 'auto', 'adding', 'done', 'error'].includes(st)) {
      h += summary;
      if (st === 'confirm') h += overMsg + haveMsg + (S.note ? `<div class="msg info">${esc(S.note)}</div>` : '') + confirmActs;
      if (st === 'auto') h += `<div class="msg info">Кладём в корзину через <b>${S.autoLeft}</b>…</div>
        <div class="actions"><button class="btn wide" data-a="now">Положить сейчас</button><button class="btn ghost wide" data-a="review">Проверить список</button></div>`;
      if (st === 'adding') h += `<div class="actions"><button class="btn wide" disabled>Кладём в корзину…</button></div>`;
      if (st === 'error') h += `<div class="msg err">${esc(S.cartMsg)}</div><div class="actions"><button class="btn wide" data-a="retry">Попробовать ещё раз</button><button class="btn ghost wide" data-a="review">Проверить список</button></div>`;
      if (st === 'done') h += doneMsg + goMsg + doneActs;
      return h + `</section>`;
    }
    if (['ready', 'adding', 'done', 'error'].includes(st) && S.rows.length) {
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
      if (S.budget && total > S.budget) h += `<p class="muted">Бюджет ${money(S.budget)} — снимите галочки с лишнего или выберите варианты подешевле.</p>`;
      if (miss.length) h += `<p class="muted">Без пары: ${miss.map((r) => esc(r.p.name)).join(', ')} — их можно найти вручную по ссылкам выше.</p>`;
      if (st === 'ready') h += `<div class="actions"><button class="btn wide" data-a="add" ${on.length ? '' : 'disabled'}>Добавить в корзину ${G}</button></div>
        <p class="muted" style="margin-top:8px">Если товар уже лежит в корзине, его количество станет не меньше нужного — ничего не задвоится.</p>`;
      if (st === 'adding') h += `<div class="actions"><button class="btn wide" disabled>Добавляю…</button></div>`;
      if (st === 'error') h += `<div class="msg err">${esc(S.cartMsg)}</div><div class="actions"><button class="btn wide" data-a="retry">Попробовать ещё раз</button></div>`;
      if (st === 'done') h += doneMsg + goMsg + doneActs;
    }
    return h + `</section>`;
  }

  function pricesHtml() {
    if (S.cart === 'prices') return ''; // цены сейчас ищутся для корзины — ход виден выше
    const P = S.prices;
    const total = NS.PRODUCTS ? NS.PRODUCTS.filter((p) => NS.MATCH_RULES[p.id]).length : 0;
    let h = `<section><h3>🔄 Цены ${esc(ADAPTER.gen)} для меню</h3>`;
    if (P.state === 'idle') h += `<p class="muted">Найду актуальные цены ${total} продуктов, чтобы меню и бюджет считались по этому магазину. Займёт ${STORE_ID === 'green' ? 'около минуты' : 'около полуминуты'}.</p>
        <div class="actions"><button class="btn ghost wide" data-a="prices">Обновить цены</button></div>`;
    if (P.state === 'running') { const [d, t] = P.progress; h += `<p class="muted">Ищу цены: ${d} из ${t}</p><div class="bar"><i style="width:${t ? d / t * 100 : 4}%"></i></div>`; }
    if (P.state === 'done') {
      const n = Object.keys(P.items || {}).length;
      h += `<div class="msg ok">Цены найдены для ${n} из ${total} продуктов.${P.sent ? ' Они уже на сайте меню ✓' : ''}</div>`;
      if (P.missing.length) h += `<details><summary>Без цены (${P.missing.length}) — останутся примерные</summary><ul>${P.missing.map((p) => `<li>${esc(p.name)}</li>`).join('')}</ul></details>`;
      if (!P.sent) h += `<div class="actions"><a class="btn wide" href="${esc(SITE + 'prices.html#import=' + encodeURIComponent(JSON.stringify({ v: 2, store: STORE_ID, at: P.at, items: P.items })))}" target="_blank" rel="noopener">Перенести цены на сайт меню →</a></div>`;
      else if (S.job === 'prices') h += `<p class="muted">Эту вкладку можно закрыть.</p>`;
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

  // ---------- связь с сайтом меню ----------
  // Сайт меню — вкладка, открывшая эту (кнопка «Собрать корзину» или «Обновить цены»),
  // или вкладка «Покупки», которую открыла кнопка «Загрузить список» в панели.
  let sendWin = null;
  function siteWin() {
    try { if (window.opener && !window.opener.closed) return window.opener; } catch (e) { /* ничего */ }
    return sendWin && !sendWin.closed ? sendWin : null;
  }
  function toSite(msg) {
    const w = siteWin();
    if (!w) return false;
    try { w.postMessage(Object.assign({ wm: 1, store: STORE_ID }, msg), SITE_ORIGIN); return true; } catch (e) { return false; }
  }
  const limitMsg = () => `Сайт ${ADAPTER.gen} временно перестал отвечать на поиск — так он защищается от частых запросов. Подождите 5–10 минут и нажмите «Попробовать ещё раз».`;

  // ---------- корзина ----------
  // Цен магазина на сайте меню нет или они старше 3 дней — сначала узнаём их:
  // меню и бюджет должны считаться по настоящим ценам и упаковкам магазина, а не по примерным.
  function pricesWhy(pi) {
    if (!pi || !(pi.total > 0)) return ''; // старый сайт меню не присылает сведений о ценах — как раньше
    if (pi.n < pi.total * 0.8) return 'missing';
    if (!(pi.at > 0) || Date.now() - pi.at > 3 * 864e5) return 'stale';
    return '';
  }

  async function startCart() {
    if (!S.list) return;
    clearInterval(autoTimer); clearTimeout(goTimer);
    S.job = 'cart'; S.review = false; S.stay = false; S.note = ''; S.retry = '';
    limited = false;
    const why = S.pricesDone ? '' : pricesWhy(S.pi);
    S.pricesStep = !!why;
    if (why) {
      S.pricesWhy = why; S.cart = 'prices'; render();
      const ok = await updatePrices();
      if (!ok) { S.cart = 'error'; S.cartMsg = S.prices.msg || 'Не удалось узнать цены магазина.'; S.retry = 'cart'; S.rows = []; clearAutoFlag(); render(); return; }
    }
    await buildCart(S.list);
  }

  async function buildCart(list) {
    S.cart = 'loading'; S.rows = []; S.result = null; S.progress = [0, 0]; render();
    const byId = {}; NS.PRODUCTS.forEach((p) => { byId[p.id] = p; });
    const needs = (list.items || []).filter((x) => byId[x.id] && x.g > 0);
    const res = await pool(needs, ADAPTER.conc, async (x) => {
      const p = byId[x.id];
      const items = await searchCached(queryFor(p));
      return { p, g: x.g, fc: M.forCart(p, M.candidates(p, NS.MATCH_RULES[p.id], items), x.g) };
    }, (d, t) => setProgress('cart', d, t));
    if (limited) { S.cart = 'error'; S.cartMsg = limitMsg(); S.retry = 'cart'; S.rows = []; clearAutoFlag(); render(); return; }
    S.rows = res.map((r, k) => {
      const p = byId[needs[k].id], g = needs[k].g;
      if (!r || r.error || !r.fc) return { p, g, options: [], sel: -1, on: false };
      return { p, g, options: r.fc.options.slice(0, 15), sel: 0, on: true };
    });
    const cats = Object.keys(NS.CATEGORIES || {});
    S.rows.sort((a, b) => (b.options.length > 0) - (a.options.length > 0) || cats.indexOf(a.p.cat) - cats.indexOf(b.p.cat));
    await decide();
  }

  // Класть сразу (отсчёт 3 секунды) или сначала спросить: корзина дороже бюджета больше чем на 10%
  // или в корзине магазина уже что-то лежит. Заодно проверяем вход в аккаунт — до отсчёта, а не после.
  async function decide() {
    const on = S.rows.filter((r) => r.on && r.sel >= 0);
    if (!on.length) { S.cart = 'ready'; S.review = true; clearAutoFlag(); render(); return; }
    S.total = on.reduce((a, r) => a + r.options[r.sel].plan.cost, 0);
    let peek = null;
    try { peek = ADAPTER.peekCart ? await ADAPTER.peekCart() : null; } catch (e) { peek = null; }
    if (peek && peek.login === false) { S.cart = 'error'; S.cartMsg = ADAPTER.needLogin; S.retry = 'check'; clearAutoFlag(); render(); return; }
    S.have = peek && peek.n > 0 ? peek.n : 0;
    S.over = S.budget > 0 && S.total > S.budget * 1.1;
    if (S.over || S.have) { S.cart = 'confirm'; clearAutoFlag(); render(); return; }
    startAuto();
  }

  // отсчёт перед тем, как положить товары: можно положить сразу или сначала проверить список
  let autoTimer = null, goTimer = null, replanTimer = null;
  function startAuto() {
    S.cart = 'auto'; S.autoLeft = 3; render();
    clearInterval(autoTimer);
    autoTimer = setInterval(() => {
      S.autoLeft -= 1;
      if (S.autoLeft <= 0) { clearInterval(autoTimer); addToCart(); } else render();
    }, 1000);
  }
  function review() { clearInterval(autoTimer); S.review = true; if (['auto', 'error', 'confirm'].includes(S.cart)) S.cart = 'ready'; clearAutoFlag(); render(); }

  // корзина вышла дороже бюджета: просим сайт меню подобрать меню дешевле по уже известным ценам магазина
  function replan() {
    const fail = 'Откройте «Меню» на сайте и нажмите «🔀 Другой вариант», затем соберите корзину заново.';
    if (!toSite({ type: 'replan' })) { S.note = 'Нет связи с сайтом меню. ' + fail; render(); return; }
    S.cart = 'replan'; S.note = ''; render();
    clearTimeout(replanTimer);
    replanTimer = setTimeout(() => { if (S.cart === 'replan') { S.cart = 'confirm'; S.note = 'Сайт меню не ответил. ' + fail; render(); } }, 20000);
  }

  function retry() {
    limited = false;
    if (S.retry === 'add') addToCart();
    else if (S.retry === 'check') decide();
    else startCart();
  }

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
    const chosen = S.rows.filter((r) => r.on && r.sel >= 0);
    const lines = chosen.map((r) => ({ p: r.p, it: r.options[r.sel].it, units: r.options[r.sel].plan.units }));
    if (!lines.length) return;
    S.cart = 'adding'; S.stay = false; render();
    try { S.result = await ADAPTER.addToCart(lines); S.cart = 'done'; }
    catch (e) { S.cart = 'error'; S.cartMsg = (e && e.message) || String(e); S.retry = 'add'; }
    clearAutoFlag();
    if (S.cart === 'done') toSite({ type: 'cart-done', added: S.result.added, total: round2(chosen.reduce((a, r) => a + r.options[r.sel].plan.cost, 0)) });
    render();
    if (S.cart === 'done') { clearTimeout(goTimer); goTimer = setTimeout(goToCart, 1800); }
  }

  let waitTimer = null;
  function requestList() {
    // открываем страницу «Покупки» сайта меню — она передаст список в эту вкладку
    const w = window.open(SITE + 'shopping.html#wm-send=' + STORE_ID + '&o=' + encodeURIComponent(location.origin), '_blank');
    if (!w) { S.cart = 'none'; render(); alert('Браузер не дал открыть сайт меню. Разрешите всплывающие окна для этого сайта и нажмите кнопку ещё раз.'); return; }
    sendWin = w;
    S.cart = 'wait'; render();
    clearTimeout(waitTimer);
    waitTimer = setTimeout(() => { if (S.cart === 'wait') { S.cart = 'none'; render(); } }, 20000);
  }

  // ---------- цены ----------
  // Все продукты с правилами подбора. Результаты поиска остаются в кэше — корзина потом собирается без новых запросов.
  let pricesRun = null, pricesOk = null;
  function updatePrices() {
    if (pricesRun) return pricesRun;
    pricesRun = (async () => {
      try {
        limited = false;
        const prods = NS.PRODUCTS.filter((p) => NS.MATCH_RULES[p.id]);
        S.prices = { state: 'running', progress: [0, prods.length], items: null, missing: [], sent: false, at: 0 };
        render();
        const items = {}, missing = [];
        let errors = 0;
        await pool(prods, ADAPTER.conc, async (p) => {
          let found;
          try { found = await searchCached(queryFor(p)); } catch (e) { if (e instanceof LimitError) throw e; errors++; missing.push(p); return; }
          const cands = M.candidates(p, NS.MATCH_RULES[p.id], found);
          const pick = M.pickPrice(cands);
          if (pick) items[p.id] = { price: round2(pick.our), src: pick.it.label || pick.it.name, pid: pick.it.id, url: pick.it.url, n: cands.length, buy: M.pickBuy(p, cands, pick) };
          else missing.push(p);
        }, (d, t) => setProgress('prices', d, t));
        if (limited) { S.prices = { state: 'error', msg: limitMsg(), progress: [0, 0], items: null, missing: [] }; render(); return false; }
        if (!Object.keys(items).length) {
          S.prices = { state: 'error', msg: errors ? 'Магазин не ответил на поиск. Обновите страницу и попробуйте ещё раз.' : 'Не удалось подобрать ни одного товара.', progress: [0, 0], items: null, missing: [] };
          render(); return false;
        }
        S.prices = { state: 'done', progress: [0, 0], items, missing, sent: false, at: Date.now() };
        S.pricesDone = true;
        render();
        // на сайт меню — и ждём подтверждения (нет связи — в панели останется ссылка «Перенести цены»)
        if (toSite({ type: 'prices', at: S.prices.at, items })) await new Promise((res) => { pricesOk = res; setTimeout(res, 5000); });
        pricesOk = null;
        if (S.job === 'prices') clearAutoFlag();
        return true;
      } catch (e) {
        S.prices = { state: 'error', msg: (e && e.message) || 'Не удалось обновить цены.', progress: [0, 0], items: null, missing: [] };
        render(); return false;
      } finally { pricesRun = null; }
    })();
    return pricesRun;
  }

  // ---------- события ----------
  shadow.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    const act = a.dataset.a;
    if (act === 'close') { clearInterval(autoTimer); clearTimeout(goTimer); clearAutoFlag(); hostEl.remove(); delete window.__wmConnector; }
    if (act === 'min') { S.min = true; render(); }
    if (act === 'max') { S.min = false; render(); }
    if (act === 'load') requestList();
    if (act === 'build') startCart();
    if (act === 'add' || act === 'now') addToCart();
    if (act === 'retry') retry();
    if (act === 'replan') replan();
    if (act === 'prices') updatePrices();
    if (act === 'opencart') goToCart();
    if (act === 'review') review();
    if (act === 'stay') { clearTimeout(goTimer); S.stay = true; render(); }
  });
  shadow.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.sel != null) { S.rows[+t.dataset.sel].sel = +t.value; render(); }
    if (t.dataset.on != null) { S.rows[+t.dataset.on].on = t.checked; render(); }
  });

  // Сайт меню прислал список покупок и сказал, что от помощника ждут:
  // 'cart' — собрать корзину, 'prices' — обновить цены, 'idle' — ничего само, только кнопки.
  function onList(d) {
    const list = d.list && Array.isArray(d.list.items) && d.list.items.length ? d.list : null;
    S.list = list; S.pi = d.prices || null;
    S.budget = list ? +list.budget || 0 : 0;
    S.replanned = !!d.replanned;
    if (d.replanned) clearTimeout(replanTimer);
    const mode = d.mode || 'cart'; // старый сайт меню без mode — как раньше: сразу корзина
    if (mode === 'cart') {
      if (['prices', 'loading', 'adding', 'auto'].includes(S.cart)) return; // уже собираем
      S.job = 'cart';
      if (!list) { S.cart = 'nomenu'; clearAutoFlag(); render(); return; }
      startCart();
      return;
    }
    S.job = mode;
    if (['wait', 'none', 'nomenu'].includes(S.cart)) S.cart = list ? 'none' : 'nomenu';
    render();
    if (mode === 'prices') updatePrices();
    else clearAutoFlag();
  }
  window.addEventListener('message', (e) => {
    if (e.origin !== SITE_ORIGIN || !e.data || e.data.wm !== 1) return;
    const d = e.data;
    S.siteOk = true;
    if (d.type === 'list') {
      clearTimeout(waitTimer);
      if (S.loading) { S.pending = d; return; }
      onList(d);
    }
    if (d.type === 'prices-ok') { S.prices.sent = true; if (pricesOk) pricesOk(d); render(); }
    if (d.type === 'replan-fail') {
      clearTimeout(replanTimer);
      if (S.cart === 'replan') { S.cart = 'confirm'; S.note = 'Сайт меню не смог подобрать новое меню: ' + (d.msg || 'неизвестная ошибка') + '.'; render(); }
    }
  });

  window.__wmConnector = {
    show() { S.min = false; if (!document.documentElement.contains(hostEl)) document.documentElement.appendChild(hostEl); render(); },
    debug: { S, cache, NS, adapter: ADAPTER, buildCart, addToCart, startCart, decide, onList }, // для диагностики из консоли
  };
  render();

  // если вкладку магазина открыли кнопкой с сайта меню — спрашиваем у него список и что делать
  if (window.opener) { try { window.opener.postMessage({ wm: 1, type: 'hello', store: STORE_ID, v: VERSION }, SITE_ORIGIN); } catch (e) { /* нет связи */ } }

  loadDeps().then(() => {
    S.loading = false;
    if (S.pending) { const d = S.pending; delete S.pending; onList(d); return; }
    if (S.cart === 'wait') {
      if (window.opener) waitTimer = setTimeout(() => { if (S.cart === 'wait') { S.cart = 'none'; clearAutoFlag(); render(); } }, 1500);
      else { S.cart = 'none'; clearAutoFlag(); }
    }
    render();
  }).catch((e) => { S.loading = false; S.fatal = (e && e.message) || 'Не удалось загрузить данные сайта меню.'; clearAutoFlag(); render(); });
})();
