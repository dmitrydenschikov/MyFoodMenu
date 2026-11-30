// ============================================================
//  Общий модуль: данные, цены, подбор меню, хранение, общие UI-элементы.
//  Используется всеми страницами сайта (window.Core).
// ============================================================
(function () {
  'use strict';

  // ---------- утилиты ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (v) => v.toFixed(2).replace('.', ',') + ' р.';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const shortName = (p) => p.name.replace(/\s*\(.*?\)\s*/g, ' ').trim();
  const fmtDate = (t) => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return (m === 1 && h !== 11) ? a : (m >= 2 && m <= 4 && (h < 10 || h >= 20)) ? b : c; };

  const store = {
    get(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* приватный режим */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* */ } },
  };
  const LS = {
    settings: 'weekmenu_settings_v1',
    prices: 'weekmenu_prices_v1',
    live: 'weekmenu_edostavka_v1',
    checked: 'weekmenu_checked_v1',
    menu: 'weekmenu_menu_v2',
  };

  const DAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
  const DAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const MEAL_NAMES = { b: 'Завтрак', l: 'Обед', d: 'Ужин', s: 'Перекус' };
  const MEAL_ICONS = { b: '☀️', l: '🍲', d: '🌙', s: '🍏' };
  const MEAL_ORDER = ['b', 's', 'l', 'd'];
  const MEAL_SHARE = { b: 0.28, l: 0.38, d: 0.30, s: 0.10 };
  const TYPICAL_PANTRY = ['potato', 'milk', 'bread', 'buckwheat', 'rice', 'pasta', 'oil', 'sugar', 'flour', 'onion'];

  const DEFAULT_SETTINGS = {
    budget: 80, people: 1, store: 'edostavka', meals: ['b', 'l', 'd'],
    kcalMode: 'calc', kcalValue: 2000, sex: 'f', age: 30, height: 168, weight: 65, activity: 1.375, goal: 1,
    likes: [], dislikes: [], pantry: [],
    level: 2, weekendHard: true, maxTime: 0,
  };

  // ---------- продукты и цены ----------
  const P = {};
  window.PRODUCTS.forEach((p) => { p.basePrice = p.price; p.emoji = (window.PRODUCT_EMOJI || {})[p.id] || '🛒'; P[p.id] = p; });

  let priceOverrides = store.get(LS.prices, {});
  let livePrices = store.get(LS.live, {});
  function applyPrices() {
    window.PRODUCTS.forEach((p) => {
      const live = livePrices[p.id];
      p.autoPrice = live ? live.price : p.basePrice;
      p.price = priceOverrides[p.id] != null ? priceOverrides[p.id] : p.autoPrice;
    });
  }
  applyPrices();
  function reloadPrices() { priceOverrides = store.get(LS.prices, {}); livePrices = store.get(LS.live, {}); applyPrices(); }
  function setPrice(id, v) {
    if (Math.abs(v - P[id].autoPrice) < 1e-9) delete priceOverrides[id]; else priceOverrides[id] = v;
    store.set(LS.prices, priceOverrides); applyPrices();
  }
  function clearOverrides() { priceOverrides = {}; store.set(LS.prices, priceOverrides); applyPrices(); }
  function clearLive() { livePrices = {}; store.set(LS.live, livePrices); applyPrices(); }

  // ---------- рецепты ----------
  const R = {};
  window.RECIPES.forEach((r) => {
    let kcal = 0, p = 0, f = 0, c = 0;
    const tags = new Set(r.kind);
    for (const [pid, g] of Object.entries(r.ing)) {
      const pr = P[pid];
      if (!pr) { console.warn('Нет продукта', pid, 'в рецепте', r.id); continue; }
      kcal += pr.kcal * g / 100; p += pr.p * g / 100; f += pr.f * g / 100; c += pr.c * g / 100;
      pr.tags.forEach((t) => tags.add(t));
    }
    Object.assign(r, { kcal1: kcal, p1: p, f1: f, c1: c, allTags: tags });
    R[r.id] = r;
  });
  function portionCost(r, factor = 1) {
    let sum = 0;
    for (const [pid, g] of Object.entries(r.ing)) {
      const p = P[pid];
      sum += (p.loose ? p.price / 1000 : p.price / p.pack) * g * factor;
    }
    return sum;
  }

  // ---------- настройки ----------
  function loadSettings() { return Object.assign({}, DEFAULT_SETTINGS, store.get(LS.settings, {})); }
  function saveSettings(s) { store.set(LS.settings, s); }

  // ---------- калории ----------
  function calcKcal(s) {
    const bmi = s.weight / Math.pow(s.height / 100, 2);
    const bmr = 10 * s.weight + 6.25 * s.height - 5 * s.age + (s.sex === 'm' ? 5 : -161);
    const tdee = bmr * s.activity;
    const target = Math.round((tdee * s.goal) / 10) * 10;
    return { bmi, bmr, tdee, target };
  }
  function bmiLabel(b) {
    if (b < 18.5) return 'недостаточный вес';
    if (b < 25) return 'норма';
    if (b < 30) return 'избыточный вес';
    return 'ожирение';
  }
  const targetKcal = (s) => (s.kcalMode === 'manual' ? s.kcalValue : calcKcal(s).target);

  // ============================================================
  //  Подбор меню
  // ============================================================
  function buildContext(s) {
    const target = targetKcal(s);
    const meals = MEAL_ORDER.filter((m) => s.meals.includes(m));
    const shareSum = meals.reduce((a, m) => a + MEAL_SHARE[m], 0);
    const dis = (type) => new Set(s.dislikes.filter((d) => window.DISLIKES.find((x) => x.id === d && x.type === type)));
    const tagDis = dis('tag'), kindDis = dis('kind');
    const allowed = window.RECIPES.filter((r) => {
      for (const t of r.allTags) if (tagDis.has(t)) return false;
      for (const k of r.kind) if (kindDis.has(k)) return false;
      return true;
    });
    const mealCands = {};
    meals.forEach((m) => { mealCands[m] = allowed.filter((r) => r.meals.includes(m)); });

    const slots = [];
    const relaxed = new Set();
    for (let d = 0; d < 7; d++) {
      const weekend = d >= 5 && s.weekendHard;
      const maxLevel = weekend ? 3 : s.level;
      const maxTime = weekend ? 0 : +s.maxTime;
      meals.forEach((m) => {
        let cands = mealCands[m].filter((r) => r.level <= maxLevel && (!maxTime || r.time <= maxTime));
        if (cands.length < 2) { cands = mealCands[m]; relaxed.add(m); }
        slots.push({ day: d, meal: m, target: target * MEAL_SHARE[m] / shareSum, cands });
      });
    }
    return { s, target, meals, mealCands, slots, relaxed, likes: new Set(s.likes), pantry: new Set(s.pantry) };
  }

  function factorFor(r, slot) {
    const maxF = r.batch ? 1.6 : 2.0;
    return Math.round(clamp(slot.target / r.kcal1, 0.6, maxF) * 20) / 20;
  }
  const makeItem = (r, slot) => ({ r, f: factorFor(r, slot) });

  function totalGrams(ctx, menu) {
    const grams = {};
    menu.forEach((it) => {
      for (const [pid, g] of Object.entries(it.r.ing)) grams[pid] = (grams[pid] || 0) + g * it.f * ctx.s.people;
    });
    return grams;
  }
  function buyInfo(p, grams) {
    if (p.loose) {
      const kg = Math.ceil(grams / 100 - 1e-9) / 10;
      return { qty: kg, cost: kg * p.price, buyG: kg * 1000 };
    }
    const packs = Math.max(1, Math.ceil(grams / p.pack - 0.03));
    return { qty: packs, cost: packs * p.price, buyG: packs * p.pack };
  }
  const isLiked = (ctx, r) => ctx.likes.size > 0 && (r.kind.some((k) => ctx.likes.has(k)) || [...ctx.likes].some((l) => r.allTags.has(l)));

  function evaluate(ctx, menu) {
    const grams = totalGrams(ctx, menu);
    let cost = 0;
    for (const [pid, g] of Object.entries(grams)) if (!ctx.pantry.has(pid)) cost += buyInfo(P[pid], g).cost;
    const B = ctx.s.budget;
    let loss = 0;
    if (cost > B) loss += (cost - B) * 12;
    loss += cost * 0.08; // в пределах бюджета важнее разнообразие и вкус

    let kdev = 0;
    menu.forEach((it, i) => { kdev += Math.abs(it.r.kcal1 * it.f - ctx.slots[i].target) / ctx.slots[i].target; });
    loss += kdev * 6;

    if (ctx.likes.size) menu.forEach((it) => { if (isLiked(ctx, it.r)) loss -= 2.2; });

    const counts = {};
    menu.forEach((it) => { counts[it.r.id] = (counts[it.r.id] || 0) + 1; });
    loss -= Object.keys(counts).length * 0.6;
    for (const [id, n] of Object.entries(counts)) {
      const r = R[id];
      const allowedRepeats = r.batch ? 3 : 2; // суп варится на 2–3 дня
      if (n > allowedRepeats) loss += (n - allowedRepeats) * (n - allowedRepeats) * 6;
      else if (n === 2 && !r.batch) loss += 0.8;
    }
    const byDay = {};
    menu.forEach((it, i) => { const sl = ctx.slots[i]; (byDay[sl.day] = byDay[sl.day] || []).push({ it, sl }); });
    for (let d = 0; d < 7; d++) {
      const ids = (byDay[d] || []).map((x) => x.it.r.id);
      if (new Set(ids).size < ids.length) loss += 8;
      // обед и ужин одного типа (макароны+макароны, картошка+картошка) — однообразно
      const mains = (byDay[d] || []).filter((x) => x.sl.meal === 'l' || x.sl.meal === 'd');
      if (mains.length === 2) {
        const k1 = mains[0].it.r.kind, k2 = mains[1].it.r.kind;
        if (['pasta', 'potato', 'porridge'].some((k) => k1.includes(k) && k2.includes(k))) loss += 2;
      }
      if (d > 0) {
        (byDay[d] || []).forEach((x) => {
          const prev = (byDay[d - 1] || []).find((y) => y.sl.meal === x.sl.meal);
          if (prev && prev.it.r.id === x.it.r.id && !x.it.r.batch) loss += 3;
        });
      }
    }
    return { loss, cost, grams };
  }

  function optimize(ctx) {
    let best = null, bestEval = null;
    const restarts = 4, iters = 3500;
    for (let rs = 0; rs < restarts; rs++) {
      const menu = ctx.slots.map((sl) => makeItem(sl.cands[Math.floor(Math.random() * sl.cands.length)], sl));
      let ev = evaluate(ctx, menu);
      for (let k = 0; k < iters; k++) {
        const T = 4 * Math.pow(0.02 / 4, k / iters);
        const i = Math.floor(Math.random() * menu.length);
        const sl = ctx.slots[i];
        const r = sl.cands[Math.floor(Math.random() * sl.cands.length)];
        if (r === menu[i].r) continue;
        const old = menu[i];
        menu[i] = makeItem(r, sl);
        const ev2 = evaluate(ctx, menu);
        const d = ev2.loss - ev.loss;
        if (d < 0 || Math.random() < Math.exp(-d / T)) ev = ev2; else menu[i] = old;
      }
      if (!best || ev.loss < bestEval.loss) { best = menu.slice(); bestEval = ev; }
    }
    return best;
  }

  // Варианты для одного приёма пищи (для выпадающего списка): все разрешённые блюда, лучшие — выше
  function slotOptions(ctx, menu, i) {
    const sl = ctx.slots[i];
    const base = evaluate(ctx, menu);
    return ctx.mealCands[sl.meal].map((r) => {
      const m = menu.slice(); m[i] = makeItem(r, sl);
      const ev = evaluate(ctx, m);
      // блюда сложнее выбранного уровня — ниже в списке
      const fit = sl.cands.includes(r);
      return { r, f: m[i].f, loss: ev.loss + (fit ? 0 : 5), fit, dCost: ev.cost - base.cost, cost: ev.cost, current: r === menu[i].r };
    }).sort((a, b) => a.loss - b.loss);
  }

  // ---------- сохранение меню ----------
  function saveMenu(ctx, menu) {
    store.set(LS.menu, { s: ctx.s, items: menu.map((it) => [it.r.id, it.f]), at: Date.now() });
  }
  function loadMenu() {
    const m = store.get(LS.menu, null);
    if (!m || !m.s || !Array.isArray(m.items)) return null;
    const s = Object.assign({}, DEFAULT_SETTINGS, m.s);
    const ctx = buildContext(s);
    if (m.items.length !== ctx.slots.length || m.items.some(([id]) => !R[id])) return null;
    const menu = m.items.map(([id, f]) => ({ r: R[id], f }));
    return { ctx, menu, at: m.at };
  }
  function generateMenu(s) {
    const ctx = buildContext(s);
    const empty = ctx.meals.filter((m) => !ctx.mealCands[m].length);
    if (empty.length) return { error: 'Слишком много исключений: нет блюд для «' + empty.map((m) => MEAL_NAMES[m]).join(', ') + '»' };
    const menu = optimize(ctx);
    saveMenu(ctx, menu);
    return { ctx, menu };
  }

  function dayStats(ctx, menu, d) {
    let kcal = 0, p = 0, f = 0, c = 0, time = 0;
    menu.forEach((it, i) => {
      if (ctx.slots[i].day !== d) return;
      kcal += it.r.kcal1 * it.f; p += it.r.p1 * it.f; f += it.r.f1 * it.f; c += it.r.c1 * it.f; time += it.r.time;
    });
    return { kcal, p, f, c, time };
  }
  function weekStats(ctx, menu) {
    const t = { kcal: 0, p: 0, f: 0, c: 0 };
    for (let d = 0; d < 7; d++) { const st = dayStats(ctx, menu, d); t.kcal += st.kcal / 7; t.p += st.p / 7; t.f += st.f / 7; t.c += st.c / 7; }
    return t;
  }

  function shopRows(ctx, grams) {
    return Object.entries(grams).map(([pid, g]) => {
      const p = P[pid];
      return ctx.pantry.has(pid) ? { p, g, home: true } : { p, g, home: false, b: buyInfo(p, g) };
    });
  }

  // ---------- форматирование ----------
  function fmtAmount(p, g) {
    if (p.piece) return Math.ceil(g / p.piece - 0.05) + ' шт';
    const big = (v, u) => (v / 1000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',') + ' ' + u;
    if (p.liquid) return g >= 1000 ? big(g, 'л') : Math.ceil(g / 10) * 10 + ' мл';
    return g >= 1000 ? big(g, 'кг') : Math.ceil(g / 10) * 10 + ' г';
  }
  function fmtBuy(p, b) {
    if (p.loose) return `${b.qty.toFixed(1).replace('.', ',')} кг × ${money(p.price)}/кг`;
    return `${b.qty} уп. × ${money(p.price)}`;
  }
  const fmtFactor = (f) => '×' + f.toFixed(2).replace(/0$/, '').replace('.', ',');

  function levelBadge(level) {
    const L = window.LEVELS[level];
    return `<span class="badge lvl lvl-${level}" title="${esc(L.hint)}"><i></i><i></i><i></i>${esc(L.label)}</span>`;
  }
  const timeBadge = (t) => `<span class="badge time">⏱ ${t < 60 ? t + ' мин' : Math.floor(t / 60) + ' ч' + (t % 60 ? ' ' + (t % 60) + ' мин' : '')}</span>`;
  const kindClass = (r) => 'k-' + (r.kind.find((k) => ['soup', 'porridge', 'chicken', 'meat', 'fish', 'veg', 'potato', 'pasta', 'dairy', 'eggs', 'bakery', 'salad'].includes(k)) || 'other');
  const dishPic = (r, size = '') => `<span class="pic ${kindClass(r)} ${size}" aria-hidden="true">${r.emoji}</span>`;

  // ---------- ссылки на магазины ----------
  const storeLink = (st, p) => st.url.replace('{q}', encodeURIComponent(p.q || shortName(p)));
  const storeById = (id) => window.STORES.find((s) => s.id === id) || window.STORES[0];
  const liveOf = (id) => livePrices[id];
  const productUrl = (pid) => `https://edostavka.by/product/${encodeURIComponent(pid)}`;

  // ============================================================
  //  Импорт цен с Е-доставки (данные приносит закладка из браузера)
  //  Товар: [productId, название, цена, цена за кг/л, на развес(1/0), в наличии(1/0)]
  // ============================================================
  const norm = (s) => String(s).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
  function edoPerUnit(item, prod) {
    const [, name, price, measure, byWeight] = item;
    if (!(price > 0)) return null;
    if (prod.piece) {
      const m = name.match(/(\d+)\s*шт/);
      const n = m ? +m[1] : 10;
      return n > 0 ? price / n * 10 : null;
    }
    if (byWeight) return price;
    if (measure > 0) return measure;
    const m = norm(name).match(/(\d+(?:[.,]\d+)?)\s*(кг|гр|г|л|мл)(?![а-я])/);
    if (m) {
      const v = parseFloat(m[1].replace(',', '.'));
      const kg = (m[2] === 'кг' || m[2] === 'л') ? v : v / 1000;
      if (kg > 0) return price / kg;
    }
    return null;
  }
  function edoToOurPrice(prod, perUnit) {
    if (prod.piece) return perUnit * (prod.pack / prod.piece) / 10;
    if (prod.loose || prod.liquid) return perUnit; // за кг / наши жидкости — 1 л
    return perUnit * prod.pack / 1000;
  }
  function importEdostavka(items) {
    const rules = window.EDO_RULES || {};
    const updated = [];
    window.PRODUCTS.forEach((prod) => {
      const rule = rules[prod.id];
      if (!rule) return;
      const ms = rule.m.map((s) => new RegExp(s));
      const x = rule.x ? new RegExp(rule.x) : null;
      const cands = [];
      items.forEach((it) => {
        if (!Array.isArray(it) || it[5] === 0) return;
        const n = norm(it[1]);
        if (!ms.every((re) => re.test(n)) || (x && x.test(n))) return;
        if (/\d\s*[хx×]\s*\d/.test(n)) return; // порционные пакетики
        const per = edoPerUnit(it, prod);
        if (per == null) return;
        const our = edoToOurPrice(prod, per);
        const ratio = our / prod.basePrice;
        if (ratio > 2.6 || ratio < 0.4) return; // явно не тот товар / фасовка
        cands.push({ it, our });
      });
      if (!cands.length) return;
      cands.sort((a, b) => a.our - b.our);
      const pick = cands[Math.floor((cands.length - 1) * 0.25)]; // «недорогой, но типичный»
      livePrices[prod.id] = { price: Math.round(pick.our * 100) / 100, src: pick.it[1].replace(/,\s*$/, ''), pid: pick.it[0], n: cands.length, at: Date.now() };
      updated.push(prod.id);
    });
    store.set(LS.live, livePrices);
    applyPrices();
    return updated;
  }
  function processImport() {
    const h = location.hash;
    if (!h.startsWith('#import=')) return null;
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const items = JSON.parse(decodeURIComponent(h.slice(8)));
      if (!Array.isArray(items)) throw new Error('bad');
      return { total: items.length, updated: importEdostavka(items) };
    } catch (e) { return { error: true }; }
  }
  function bookmarkletHref() {
    const target = new URL('prices.html', location.href).href.replace(/#.*$/, '');
    const code = `(function(){var T=${JSON.stringify(target)};` +
      `if(!/(^|\\.)edostavka\\.by$/.test(location.hostname)){alert('Откройте страницу Е-доставки (поиск, раздел каталога или товар) и нажмите эту закладку там.');return}` +
      `var pp=null;try{var r=window.next.router;pp=r.components[r.route].props.pageProps}catch(e){}` +
      `if(!pp){try{pp=JSON.parse(document.getElementById('__NEXT_DATA__').textContent).props.pageProps}catch(e){}}` +
      `var out=[],seen={};(function w(o,d){if(!o||typeof o!=='object'||d>8)return;if(Array.isArray(o)){for(var i=0;i<o.length;i++)w(o[i],d+1);return}` +
      `if(o.productId&&o.productName&&o.price&&typeof o.price==='object'){if(!seen[o.productId]){seen[o.productId]=1;` +
      `out.push([o.productId,o.productName,o.price.discountedPrice||o.price.basePrice,parseFloat(o.price.measurePrice)||0,o.soldByWeight?1:0,o.restInformation&&o.restInformation.isAvailable===false?0:1])}return}` +
      `for(var k in o)w(o[k],d+1)})(pp,0);` +
      `if(!out.length){alert('На этой странице не найдено товаров. Откройте поиск или раздел каталога.');return}` +
      `var win=window.open(T+'#import='+encodeURIComponent(JSON.stringify(out)),'weekmenu');` +
      `if(!win)alert('Браузер заблокировал новое окно. Разрешите всплывающие окна для edostavka.by.')})();`;
    return 'javascript:' + encodeURIComponent(code);
  }

  // ============================================================
  //  Общие элементы интерфейса
  // ============================================================
  const NAV = [
    { id: 'planner', href: 'index.html', icon: '🧮', label: 'Планировщик' },
    { id: 'menu', href: 'menu.html', icon: '📅', label: 'Меню' },
    { id: 'shop', href: 'shopping.html', icon: '🛒', label: 'Покупки' },
    { id: 'recipes', href: 'recipes.html', icon: '📖', label: 'Рецепты' },
    { id: 'prices', href: 'prices.html', icon: '💰', label: 'Цены' },
  ];

  function pillHtml() {
    const saved = loadMenu();
    if (!saved) return '<span class="budget-pill-slot"></span>';
    const ev = evaluate(saved.ctx, saved.menu);
    const over = ev.cost > saved.ctx.s.budget;
    return `<a class="budget-pill ${over ? 'over' : ''}" href="shopping.html" title="Покупки на неделю / бюджет">
        <span>${money(ev.cost)}</span><small>из ${Math.round(saved.ctx.s.budget)} р.</small></a>`;
  }
  function updatePill() {
    const el = $('.site-header .budget-pill, .site-header .budget-pill-slot');
    if (el) el.outerHTML = pillHtml();
  }

  function renderChrome(active) {
    // старые закладки могли вести на главную — переправляем импорт на страницу цен
    if (location.hash.startsWith('#import=') && active !== 'prices') { location.replace('prices.html' + location.hash); return; }
    const pill = pillHtml();
    const links = NAV.map((n) => `<a href="${n.href}" class="${n.id === active ? 'active' : ''}"><span class="ni">${n.icon}</span><span class="nl">${n.label}</span></a>`).join('');
    const header = document.createElement('header');
    header.className = 'site-header';
    header.innerHTML = `<div class="wrap hdr">
        <a class="logo" href="index.html"><span class="logo-mark">🥗</span><span>Меню<b>на неделю</b></span></a>
        <nav class="top-nav">${links}</nav>
        ${pill}
      </div>`;
    document.body.prepend(header);
    const bottom = document.createElement('nav');
    bottom.className = 'bottom-nav';
    bottom.innerHTML = links;
    document.body.appendChild(bottom);

    const modal = document.createElement('div');
    modal.className = 'modal'; modal.id = 'modal'; modal.hidden = true;
    modal.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true"><button class="close" aria-label="Закрыть">×</button><div class="modal-body"></div></div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', (e) => { if (e.target === modal || e.target.classList.contains('close')) closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

    const t = document.createElement('div');
    t.className = 'toast'; t.id = 'toast'; t.hidden = true;
    document.body.appendChild(t);
  }

  function openModal(html, cls = '') {
    const m = $('#modal');
    $('.modal-body', m).innerHTML = html;
    $('.modal-box', m).className = 'modal-box ' + cls;
    m.hidden = false;
    document.body.classList.add('no-scroll');
    return $('.modal-body', m);
  }
  function closeModal() { const m = $('#modal'); if (m) { m.hidden = true; document.body.classList.remove('no-scroll'); } }

  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // Карточка рецепта в модальном окне
  function recipeDetailHtml(r, opts = {}) {
    const f = opts.f || 1;
    const people = opts.people || 1;
    const pantry = opts.pantry || new Set();
    const rows = Object.entries(r.ing).map(([pid, g]) => {
      const p = P[pid];
      const per = g * f;
      const home = pantry.has(pid) ? ' <span class="tag-home">есть дома</span>' : '';
      return `<li><span class="ing-e">${p.emoji}</span><span class="ing-n">${esc(shortName(p))}${home}</span><span class="ing-q">${fmtAmount(p, per)}${people > 1 ? ' × ' + people : ''}</span></li>`;
    }).join('');
    return `
      <div class="rd-head">
        ${dishPic(r, 'xl')}
        <div>
          ${opts.subtitle ? `<div class="eyebrow">${esc(opts.subtitle)}</div>` : ''}
          <h2>${esc(r.name)}</h2>
          <div class="badges">${timeBadge(r.time)}${levelBadge(r.level)}${r.batch ? '<span class="badge">🍲 на 2–3 дня</span>' : ''}</div>
        </div>
      </div>
      <div class="macro">
        <div><b>${Math.round(r.kcal1 * f)}</b><span>ккал</span></div>
        <div><b>${Math.round(r.p1 * f)}</b><span>белки, г</span></div>
        <div><b>${Math.round(r.f1 * f)}</b><span>жиры, г</span></div>
        <div><b>${Math.round(r.c1 * f)}</b><span>углеводы, г</span></div>
        <div><b>≈${portionCost(r, f).toFixed(2).replace('.', ',')}</b><span>р. / порция</span></div>
      </div>
      <h3>Продукты <small>${f !== 1 ? 'на порцию ' + fmtFactor(f) : 'на 1 порцию'}</small></h3>
      <ul class="ing-list">${rows}</ul>
      <h3>Как готовить</h3>
      <ol class="steps">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${opts.extra || ''}`;
  }

  async function copyText(txt) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(txt); return true; }
    } catch (e) { /* fallback */ }
    const ta = document.createElement('textarea');
    ta.value = txt; document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  // Синхронизация между вкладками
  function onExternalChange(cb) {
    window.addEventListener('storage', (e) => {
      if (![LS.live, LS.prices, LS.menu, LS.checked].includes(e.key)) return;
      reloadPrices(); cb(e.key);
    });
  }

  window.Core = {
    $, $$, esc, money, clamp, shortName, fmtDate, plural, store, LS,
    DAYS, DAYS_SHORT, MEAL_NAMES, MEAL_ICONS, MEAL_ORDER, TYPICAL_PANTRY, DEFAULT_SETTINGS,
    P, R, applyPrices, reloadPrices, setPrice, clearOverrides, clearLive,
    get priceOverrides() { return priceOverrides; }, get livePrices() { return livePrices; },
    portionCost, loadSettings, saveSettings, calcKcal, bmiLabel, targetKcal,
    buildContext, makeItem, evaluate, optimize, slotOptions, isLiked,
    saveMenu, loadMenu, generateMenu, dayStats, weekStats, shopRows, totalGrams, buyInfo,
    fmtAmount, fmtBuy, fmtFactor, levelBadge, timeBadge, dishPic, kindClass,
    storeLink, storeById, liveOf, productUrl,
    importEdostavka, processImport, bookmarkletHref,
    renderChrome, updatePill, openModal, closeModal, toast, recipeDetailHtml, copyText, onExternalChange,
  };
})();
