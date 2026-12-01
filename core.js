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
    live: 'weekmenu_live_v2',          // { магазин: { продукт: цена } }
    liveOld: 'weekmenu_edostavka_v1',  // старый формат: только Е-доставка
    checked: 'weekmenu_checked_v1',
    menu: 'weekmenu_menu_v2',
    train: 'weekmenu_training_v1',     // расписание тренировок
    weights: 'weekmenu_weights_v1',    // дневник веса
  };

  const DAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
  const DAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const MEAL_NAMES = { b: 'Завтрак', l: 'Обед', d: 'Ужин', s: 'Перекус' };
  const MEAL_ICONS = { b: '☀️', l: '🍲', d: '🌙', s: '🍏' };
  const MEAL_ORDER = ['b', 's', 'l', 'd'];
  const MEAL_SHARE = { b: 0.28, l: 0.38, d: 0.30, s: 0.10 };
  const MEAL_SHARE_LOSS = { b: 0.30, l: 0.38, d: 0.24, s: 0.08 }; // при похудении: плотнее утром, легче вечером
  const TYPICAL_PANTRY = ['potato', 'milk', 'bread', 'buckwheat', 'rice', 'pasta', 'oil', 'sugar', 'flour', 'onion'];

  const DEFAULT_SETTINGS = {
    budget: 80, people: 1, store: 'edostavka', meals: ['b', 'l', 'd'],
    kcalMode: 'calc', kcalValue: 2000, sex: 'f', age: 30, height: 168, weight: 65, activity: 1.375, goal: 1,
    likes: [], dislikes: [], pantry: [],
    level: 2, weekendHard: true, maxTime: 0,
    // план похудения: цель (кг), темп (кг в неделю), образ жизни без тренировок, подъём и отбой
    loss: { target: 0, pace: 0.5, life: 1.2, wake: '07:00', sleep: '23:00' },
  };

  // ---------- продукты и цены ----------
  const P = {};
  window.PRODUCTS.forEach((p) => { p.basePrice = p.price; p.emoji = (window.PRODUCT_EMOJI || {})[p.id] || '🛒'; P[p.id] = p; });

  // ---------- магазины ----------
  const STORE_IDS = window.STORES.map((s) => s.id);
  const storeById = (id) => window.STORES.find((s) => s.id === id) || window.STORES[0];
  const validStore = (id) => (STORE_IDS.includes(id) ? id : STORE_IDS[0]);
  let curStore = validStore((store.get(LS.settings, {}) || {}).store);
  const activeStore = () => storeById(curStore);

  // ---------- цены: ручная правка → цена выбранного магазина → примерная ----------
  function loadLive() {
    let all = store.get(LS.live, null);
    if (!all) { // перенос цен из прежней версии сайта (там была только Е-доставка)
      all = {};
      const old = store.get(LS.liveOld, null);
      if (old && typeof old === 'object') {
        all.edostavka = {};
        Object.entries(old).forEach(([id, v]) => {
          if (P[id] && v && v.price > 0) all.edostavka[id] = Object.assign({}, v, { url: v.pid ? 'https://edostavka.by/product/' + encodeURIComponent(v.pid) : '' });
        });
        store.set(LS.live, all);
      }
    }
    return all && typeof all === 'object' ? all : {};
  }
  let priceOverrides = store.get(LS.prices, {});
  let allLive = loadLive();
  const liveFor = (st) => allLive[st || curStore] || {};
  function applyPrices() {
    const live = liveFor(curStore);
    window.PRODUCTS.forEach((p) => {
      const lv = live[p.id];
      const manual = priceOverrides[p.id] != null;
      p.autoPrice = lv ? lv.price : p.basePrice;
      p.price = manual ? priceOverrides[p.id] : p.autoPrice;
      p.buy = !manual && lv && lv.buy ? lv.buy : null; // как продаётся в выбранном магазине
    });
  }
  applyPrices();
  function reloadPrices() {
    priceOverrides = store.get(LS.prices, {});
    allLive = loadLive();
    curStore = validStore((store.get(LS.settings, {}) || {}).store);
    applyPrices();
  }
  function setPrice(id, v) {
    if (Math.abs(v - P[id].autoPrice) < 1e-9) delete priceOverrides[id]; else priceOverrides[id] = v;
    store.set(LS.prices, priceOverrides); applyPrices();
  }
  function clearOverrides() { priceOverrides = {}; store.set(LS.prices, priceOverrides); applyPrices(); }
  function clearLive(st) { delete allLive[st || curStore]; store.set(LS.live, allLive); applyPrices(); }
  // Выбор магазина: цены и ссылки переключаются сразу, меню пересчитывается по новым ценам
  function setActiveStore(id) {
    if (!STORE_IDS.includes(id)) return;
    curStore = id;
    const s = Object.assign({}, DEFAULT_SETTINGS, store.get(LS.settings, {}), { store: id });
    store.set(LS.settings, s);
    const m = store.get(LS.menu, null);
    if (m && m.s) { m.s.store = id; store.set(LS.menu, m); }
    applyPrices();
  }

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
  function normSettings(raw) {
    const s = Object.assign({}, DEFAULT_SETTINGS, raw || {});
    s.loss = Object.assign({}, DEFAULT_SETTINGS.loss, (raw && raw.loss) || {});
    s.store = validStore(s.store);
    if (!['calc', 'manual', 'plan'].includes(s.kcalMode)) s.kcalMode = 'calc';
    return s;
  }
  function loadSettings() { return normSettings(store.get(LS.settings, {})); }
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
  // ============================================================
  //  Тренировки: расписание и расход (общие для «Тренировок», «Похудения» и меню)
  // ============================================================
  const DEFAULT_TRAIN = { days: null, dur: 60, level: 'new', scheme: 'split', swaps: {} };
  // Из чего состоит занятие, минуты: разминка, силовые упражнения (штук), пресс, кардио, заминка
  const SESSION = {
    45: { warm: 5, ex: 4, core: 5, cardio: 10, cool: 3 },
    60: { warm: 7, ex: 5, core: 6, cardio: 15, cool: 4 },
    75: { warm: 8, ex: 6, core: 7, cardio: 22, cool: 5 },
  };
  const sessionParts = (dur) => SESSION[dur] || SESSION[60];
  function loadTraining() {
    const t = Object.assign({}, DEFAULT_TRAIN, store.get(LS.train, {}));
    if (!SESSION[t.dur]) t.dur = 60;
    if (!t.days || typeof t.days !== 'object') t.days = null;
    if (!t.swaps || typeof t.swaps !== 'object') t.swaps = {};
    return t;
  }
  function saveTraining(t) { store.set(LS.train, t); }
  // Расход за занятие по МЕТ: gross — всего; net — сверх покоя (только он добавляется к норме)
  function sessionKcal(dur, weight) {
    const p = sessionParts(dur);
    const strength = dur - p.warm - p.core - p.cardio - p.cool;
    const k = (met, min) => met * weight * min / 60;
    const gross = k(3.5, p.warm) + k(4.5, strength) + k(3.8, p.core) + k(6.5, p.cardio) + k(2.5, p.cool);
    return { gross: Math.round(gross), net: Math.round(gross - weight * dur / 60) };
  }
  function trainingWeek(s, t) {
    t = t || loadTraining();
    if (!t.days) return { set: false, sessions: [], gross: 0, net: 0 };
    const sessions = Object.keys(t.days).filter((d) => t.days[d] && +d >= 0 && +d <= 6)
      .map((d) => Object.assign({ day: +d, time: t.days[d], dur: t.dur }, sessionKcal(t.dur, s.weight)))
      .sort((a, b) => a.day - b.day);
    return { set: true, sessions, gross: sessions.reduce((a, x) => a + x.gross, 0), net: sessions.reduce((a, x) => a + x.net, 0) };
  }

  // ============================================================
  //  План похудения: норма с дефицитом, БЖУ, срок
  // ============================================================
  const LIFESTYLE = [
    { v: 1.2, label: 'Сидячий', hint: 'офис, мало хожу' },
    { v: 1.3, label: 'Умеренный', hint: 'хожу пешком, дела' },
    { v: 1.45, label: 'Подвижный', hint: 'весь день на ногах' },
  ];
  const PACES = [
    { v: 0.25, label: 'Мягко', hint: '−0,25 кг/нед' },
    { v: 0.5, label: 'Оптимально', hint: '−0,5 кг/нед' },
    { v: 0.75, label: 'Быстрее', hint: '−0,75 кг/нед' },
  ];
  const weightAtBmi = (s, bmi) => bmi * Math.pow(s.height / 100, 2);
  function lossPlan(raw, t) {
    const s = normSettings(raw);
    const L = s.loss;
    const k = calcKcal(s);
    const tw = trainingWeek(s, t);
    const trainDay = tw.net / 7;
    const life = +L.life || 1.2;
    const tdee = k.bmr * life + trainDay;
    // не ниже безопасного минимума и не больше 25% дефицита
    const floor = Math.max(s.sex === 'm' ? 1500 : 1200, Math.round(k.bmr * 0.9 / 10) * 10);
    const wanted = (+L.pace || 0.5) * 7700 / 7;
    const underweight = k.bmi < 18.5;
    const deficit0 = underweight ? 0 : Math.max(0, Math.min(wanted, tdee * 0.25, tdee - floor));
    const target = Math.round((tdee - deficit0) / 10) * 10;
    const deficit = Math.max(0, Math.round(tdee - target));
    const pace = deficit * 7 / 7700;
    const goal = +L.target > 0 && +L.target < s.weight ? +L.target : 0;
    const toLose = goal ? s.weight - goal : 0;
    const weeks = goal && pace >= 0.05 ? Math.ceil(toLose / pace) : 0;
    const date = weeks ? new Date(Date.now() + weeks * 7 * 864e5) : null;
    // белок 1,6 г на кг целевого (но разумного) веса — сохраняет мышцы на дефиците
    const ref = clamp(goal || s.weight, weightAtBmi(s, 18.5), weightAtBmi(s, 27));
    const protein = Math.round(clamp(1.6 * ref, 60, 190));
    let fat = Math.round(Math.max(0.8 * ref, target * 0.25 / 9));
    let carbs = Math.round((target - protein * 4 - fat * 9) / 4);
    if (carbs < 100) {
      fat = Math.round(Math.max(0.6 * ref, (target - protein * 4 - 400) / 9));
      carbs = Math.round((target - protein * 4 - fat * 9) / 4);
    }
    const warn = [];
    if (underweight) warn.push('underweight');
    if (goal && goal < weightAtBmi(s, 18.5)) warn.push('goal-low');
    if (!underweight && deficit < wanted - 20) warn.push('limited');
    return {
      s, bmi: k.bmi, bmr: Math.round(k.bmr), life, tdee: Math.round(tdee), trainDay: Math.round(trainDay), tw, floor,
      wanted: Math.round(wanted), target, deficit, pace, goal, toLose, weeks, date, protein, fat, carbs,
      water: Math.round(s.weight * 0.3) / 10, warn,
    };
  }
  const targetKcal = (s) => (s.kcalMode === 'manual' ? s.kcalValue : s.kcalMode === 'plan' ? lossPlan(s).target : calcKcal(s).target);

  // ---------- режим дня: когда есть (с учётом тренировки) ----------
  const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  const fmtTime = (m) => { const x = ((Math.round(m / 5) * 5) % 1440 + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
  function daySchedule(raw, day, t) {
    const s = normSettings(raw);
    t = t || loadTraining();
    const wake = toMin(s.loss.wake) != null ? toMin(s.loss.wake) : 420;
    let sleep = toMin(s.loss.sleep) != null ? toMin(s.loss.sleep) : 1380;
    if (sleep <= wake) sleep += 1440; // отбой после полуночи
    const last = sleep - 180;         // последний приём — за 3 часа до сна
    let b = wake + 30;
    let d = Math.min(last, Math.max(b + 600, 1140));
    let l = b + (d - b) * 0.45;
    let sn = l + (d - l) / 2;
    const notes = {};
    let pre = null, post = null;
    const ta = t.days && t.days[day] ? toMin(t.days[day]) : null;
    let train = null;
    if (ta != null) {
      const end = ta + (t.dur || 60);
      train = { at: ta, end };
      if (ta >= 960) {                 // вечером: перекус за 1,5 часа, ужин после
        sn = Math.max(l + 90, ta - 90);
        notes.s = 'pre';
        d = end + 30;
        notes.d = d > last ? 'late' : 'post';
      } else if (ta < 660) {           // утром: лёгкий перекус до, завтрак после
        if (ta - wake >= 40) pre = Math.max(wake + 10, ta - 45);
        b = end + 30; notes.b = 'post';
        l = Math.max(b + 240, l);
        sn = l + (d - l) / 2;
      } else {                         // днём: обед после тренировки
        if (ta - b >= 150) pre = ta - 90;
        l = end + 30; notes.l = 'post';
        sn = l + (d - l) / 2;
      }
    }
    return { wake, sleep, last, train, pre, post, notes, meals: { b, l, s: sn, d }, lateDinner: d > last };
  }
  function mealTimes(raw, day, t) {
    const sch = daySchedule(raw, day, t);
    const out = {};
    Object.keys(sch.meals).forEach((m) => { out[m] = fmtTime(sch.meals[m]); });
    return out;
  }

  // ---------- дневник веса ----------
  function loadWeights() {
    const a = store.get(LS.weights, []);
    return (Array.isArray(a) ? a : []).filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(x.d) && +x.w > 20 && +x.w < 400)
      .map((x) => ({ d: x.d, w: +x.w })).sort((a2, b2) => a2.d.localeCompare(b2.d));
  }
  function logWeight(d, w) {
    const a = loadWeights().filter((x) => x.d !== d);
    if (w) a.push({ d, w: Math.round(w * 10) / 10 });
    a.sort((x, y) => x.d.localeCompare(y.d));
    store.set(LS.weights, a);
    // самая свежая запись — текущий вес во всех расчётах сайта
    const lastW = a[a.length - 1];
    if (lastW) { const s = loadSettings(); if (s.weight !== lastW.w) { s.weight = lastW.w; saveSettings(s); } }
    return a;
  }
  const isoDay = (dt) => { const x = dt || new Date(); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };

  // ============================================================
  //  Подбор меню
  // ============================================================
  function buildContext(s) {
    const plan = s.kcalMode === 'plan' ? lossPlan(s) : null;
    const target = plan ? plan.target : targetKcal(s);
    const SHARE = plan ? MEAL_SHARE_LOSS : MEAL_SHARE;
    const meals = MEAL_ORDER.filter((m) => s.meals.includes(m));
    const shareSum = meals.reduce((a, m) => a + SHARE[m], 0);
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
        slots.push({ day: d, meal: m, target: target * SHARE[m] / shareSum, cands });
      });
    }
    return { s, target, meals, mealCands, slots, relaxed, likes: new Set(s.likes), pantry: new Set(s.pantry), protein: plan ? plan.protein : 0 };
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
  // Сколько купить: по фасовке выбранного магазина, если она известна, иначе по нашей базе
  function buyInfo(p, grams) {
    if (p.loose) {
      const step = p.buy && p.buy.stepKg > 0 ? p.buy.stepKg : 0.1;
      const n = Math.max(1, Math.ceil(grams / 1000 / step - (step > 0.1 ? 0.03 : 1e-9)));
      const kg = Math.round(n * step * 1000) / 1000;
      return { qty: kg, cost: kg * p.price, buyG: kg * 1000, stepKg: step };
    }
    const own = p.buy && p.buy.packG > 0;
    const packG = own ? p.buy.packG : p.pack;
    const packPrice = own ? p.buy.packPrice : p.price;
    const packs = Math.max(1, Math.ceil(grams / packG - 0.03));
    return { qty: packs, cost: packs * packPrice, buyG: packs * packG, packG: own ? packG : 0, packPrice };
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

    if (ctx.protein) { // план похудения: добираем белок в каждый день
      const pd = [0, 0, 0, 0, 0, 0, 0];
      menu.forEach((it, i) => { pd[ctx.slots[i].day] += it.r.p1 * it.f; });
      pd.forEach((p) => { if (p < ctx.protein) loss += (ctx.protein - p) / ctx.protein * 8; });
      // ужин полегче: блюда, где углеводы дают больше половины калорий, — реже
      menu.forEach((it, i) => {
        if (ctx.slots[i].meal !== 'd') return;
        const c = it.r.c1 * 4 / (it.r.kcal1 || 1);
        if (c > 0.5) loss += (c - 0.5) * 10;
      });
    }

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
    const s = normSettings(m.s);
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
    if (p.loose) return `${String(Math.round(b.qty * 100) / 100).replace('.', ',')} кг × ${money(p.price)}/кг`;
    return `${b.qty} уп.${b.packG ? ' по ' + fmtAmount(p, b.packG) : ''} × ${money(b.packPrice)}`;
  }
  const fmtFactor = (f) => '×' + f.toFixed(2).replace(/0$/, '').replace('.', ',');

  function levelBadge(level) {
    const L = window.LEVELS[level];
    return `<span class="badge lvl lvl-${level}" title="${esc(L.hint)}"><i></i><i></i><i></i>${esc(L.label)}</span>`;
  }
  const timeBadge = (t) => `<span class="badge time">⏱ ${t < 60 ? t + ' мин' : Math.floor(t / 60) + ' ч' + (t % 60 ? ' ' + (t % 60) + ' мин' : '')}</span>`;
  const kindClass = (r) => 'k-' + (r.kind.find((k) => ['soup', 'porridge', 'chicken', 'meat', 'fish', 'veg', 'potato', 'pasta', 'dairy', 'eggs', 'bakery', 'salad'].includes(k)) || 'other');
  const dishPic = (r, size = '') => `<span class="pic ${kindClass(r)} ${size}" aria-hidden="true"><i>${r.emoji}</i></span>`;

  // ---------- ссылки на магазины ----------
  const queryFor = (st, p) => (((window.STORE_QUERIES || {})[st.id] || {})[p.id]) || p.q || shortName(p);
  const storeLink = (st, p) => (st.search ? st.search.replace('{q}', encodeURIComponent(queryFor(st, p))) : st.home);
  const liveOf = (id, st) => liveFor(st)[id];
  // Магазин по адресу страницы (для сообщений от помощника на сайте магазина)
  function storeByOrigin(origin) {
    try {
      const u = new URL(origin);
      if (u.protocol !== 'https:') return null;
      const h = u.hostname.replace(/^www\./, '');
      return window.STORES.find((st) => st.live && (h === st.host || h.endsWith('.' + st.host))) || null;
    } catch (e) { return null; }
  }
  function safeStoreUrl(st, url) {
    try { const u = new URL(url); const h = u.hostname.replace(/^www\./, ''); return u.protocol === 'https:' && (h === st.host || h.endsWith('.' + st.host)) ? u.href : ''; } catch (e) { return ''; }
  }

  // ============================================================
  //  Цены из магазина. Их приносит помощник с сайта магазина (connector.js):
  //  { продукт: { price — в единицах нашей базы, src — название товара, pid, url, n — сколько товаров подошло } }
  // ============================================================
  function importPrices(storeId, items, at) {
    const st = window.STORES.find((x) => x.id === storeId && x.live);
    if (!st || !items || typeof items !== 'object') throw new Error('bad payload');
    const t = +at > 0 ? Math.min(+at, Date.now()) : Date.now();
    const next = {};
    Object.entries(items).forEach(([id, v]) => {
      const p = P[id];
      if (!p || !v || typeof v !== 'object') return;
      const price = +v.price;
      if (!(price > 0 && price < 1000) || price / p.basePrice > 5) return;
      next[id] = { price: Math.round(price * 100) / 100, src: String(v.src || '').slice(0, 160), pid: String(v.pid || '').slice(0, 40), url: safeStoreUrl(st, v.url), n: Math.max(1, Math.round(+v.n || 1)), at: t };
      const b = v.buy;
      if (b && p.loose && +b.stepKg > 0 && +b.stepKg <= 10) next[id].buy = { stepKg: +b.stepKg };
      else if (b && !p.loose && +b.packG > 0 && +b.packG <= 20000 && +b.packPrice > 0 && +b.packPrice < 1000) next[id].buy = { packG: Math.round(+b.packG), packPrice: Math.round(+b.packPrice * 100) / 100 };
    });
    const updated = Object.keys(next);
    if (updated.length) { allLive[storeId] = Object.assign({}, allLive[storeId], next); store.set(LS.live, allLive); applyPrices(); }
    return { store: storeId, updated };
  }
  function processImport() {
    const h = location.hash;
    if (!h.startsWith('#import=')) return null;
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const data = JSON.parse(decodeURIComponent(h.slice(8)));
      if (Array.isArray(data)) return { legacy: true };
      if (!data || data.v !== 2) throw new Error('bad');
      const res = importPrices(data.store, data.items, data.at);
      return Object.assign(res, { total: Object.keys(data.items || {}).length });
    } catch (e) { return { error: true }; }
  }

  // Список покупок для корзины магазина: что купить (без запасов дома и уже купленного), в граммах
  function cartList() {
    const saved = loadMenu();
    if (!saved) return null;
    const checked = store.get(LS.checked, {});
    const grams = totalGrams(saved.ctx, saved.menu);
    const items = Object.entries(grams)
      .filter(([id, g]) => g > 0 && !saved.ctx.pantry.has(id) && !checked[id])
      .map(([id, g]) => ({ id, g: Math.round(g) }));
    return { items, people: saved.ctx.s.people, budget: saved.ctx.s.budget, at: saved.at };
  }

  // Карточки выбора магазина (планировщик, «Магазин», «Покупки»)
  function storePickerHtml(compact) {
    return `<div class="store-cards${compact ? ' compact' : ''}" role="radiogroup" aria-label="Магазин">` + window.STORES.map((st) => `
      <label class="store-card"><input type="radio" name="store" value="${st.id}" ${st.id === curStore ? 'checked' : ''}>
        <div><span class="store-logo" style="--c:${st.color};--ci:${st.ink || '#fff'}">${esc(st.letter)}</span>
          <span class="sc-t"><b>${esc(st.label)}</b><small>${st.cart ? 'цены и корзина' : 'только ссылки'}</small></span></div></label>`).join('') + `</div>`;
  }
  // Насколько свежие цены выбранного магазина
  function priceStatus(st) {
    const id = st || curStore;
    const live = liveFor(id);
    const n = Object.keys(live).filter((k) => P[k]).length;
    const at = Math.max(0, ...Object.values(live).map((v) => v.at || 0));
    return { n, total: window.PRODUCTS.length, at, store: storeById(id) };
  }

  // Закладка: подгружает помощника connector.js с этого сайта на открытую вкладку магазина
  function bookmarkletHref() {
    const src = new URL('connector.js', location.href).href.replace(/[?#].*$/, '');
    const code = `(function(){var s=document.createElement('script');s.src=${JSON.stringify(src)}+'?v='+Date.now();` +
      `s.onerror=function(){alert('Не удалось загрузить помощника «Меню на неделю». Проверьте интернет и попробуйте ещё раз.')};` +
      `document.documentElement.appendChild(s)})();`;
    return 'javascript:' + encodeURIComponent(code);
  }

  // Установка закладки: на компьютере кнопку перетаскивают на панель закладок,
  // на телефоне копируют код и сохраняют его как закладку
  // Версия установленного расширения «Меню на неделю» (его скрипт ставит метку на страницу) или ''
  const extVersion = () => document.documentElement.dataset.wmExt || '';
  // последняя версия расширения (папка extension/): старым показываем, что стоит обновить
  const EXT_LATEST = '1.2.0';
  const verNum = (v) => String(v || '').split('.').reduce((a, x) => a * 1000 + (+x || 0), 0);
  const extOutdated = () => !!extVersion() && verNum(extVersion()) < verNum(EXT_LATEST);
  const bmButtonHtml = () => `<a class="bm" href="${bookmarkletHref()}" data-bm title="Перетащите на панель закладок">🧺 Меню на неделю</a>`;
  const bmPhoneHtml = () => `<details class="bm-phone"><summary>📱 Как добавить закладку на телефоне</summary>
      <button type="button" class="btn btn-sm" data-bm-copy>📋 Скопировать код закладки</button>
      <ol>
        <li><b>Android, Chrome.</b> Добавьте любую страницу в закладки (☆), нажмите «Изменить», назовите закладку <b>Меню</b> и вставьте код вместо адреса. На сайте магазина наберите в адресной строке «Меню» и выберите закладку из подсказок.</li>
        <li><b>iPhone, Safari.</b> «Поделиться» → «Добавить закладку». Затем «Закладки» → «Изменить» → откройте эту закладку, назовите <b>Меню</b> и вставьте код вместо адреса. На сайте магазина откройте закладки и нажмите «Меню».</li>
      </ol></details>`;
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-bm]')) { e.preventDefault(); toast('Эту кнопку нужно перетащить на панель закладок, а нажимать — на сайте магазина'); return; }
    if (e.target.closest('[data-bm-copy]')) copyText(bookmarkletHref()).then((ok) => toast(ok ? 'Код скопирован — сохраните его как закладку' : 'Не удалось скопировать'));
  });

  // ---------- помощник на вкладке магазина ----------
  // Вкладки магазина, открытые кнопками сайта, и что пользователь хотел там сделать:
  // 'cart' — собрать корзину («Покупки»), 'prices' — обновить цены («Магазин»).
  // Помощник спрашивает об этом (hello) и делает это сам один раз; дальше — только по кнопкам в его панели.
  const helperJobs = new Map();
  const helperDoneCbs = [];
  function trackHelperTab(w, mode, storeId) { if (w) helperJobs.set(w, { mode, store: storeId, done: false }); }
  function openHelperTab(st, mode) {
    const base = mode === 'cart' ? (st.cartUrl || st.home) : st.home;
    // метка #wm-auto — для расширения: увидев её, оно само запустит помощника
    const w = window.open(base + (extVersion() ? '#wm-auto' : ''), '_blank'); // без noopener: помощнику нужна связь с этой вкладкой
    trackHelperTab(w, mode, st.id);
    return w;
  }
  // Насколько полны и свежи цены магазина на сайте: по ним помощник решает, обновить ли их перед корзиной
  function pricesInfo(storeId) {
    const live = liveFor(storeId);
    const ids = Object.keys(live).filter((k) => P[k]);
    return { n: ids.length, total: Object.keys(window.MATCH_RULES || {}).length, at: Math.max(0, ...ids.map((k) => live[k].at || 0)) };
  }
  const listMessage = (st, mode, extra) => Object.assign({ wm: 1, type: 'list', list: cartList(), mode, prices: pricesInfo(st.id) }, extra || {});

  const externalCbs = [];
  window.addEventListener('message', (e) => {
    const st = storeByOrigin(e.origin);
    const d = e.data;
    if (!st || !d || d.wm !== 1) return;
    const job = helperJobs.get(e.source);
    const reply = (msg) => { try { e.source.postMessage(msg, e.origin); } catch (x) { /* вкладка закрыта */ } };
    if (d.type === 'hello') reply(listMessage(st, job && !job.done && job.store === st.id ? job.mode : 'idle'));
    if (d.type === 'prices' && d.store === st.id) {
      let res;
      try { res = importPrices(st.id, d.items, d.at); } catch (x) { return; }
      if (job && job.mode === 'prices') job.done = true;
      reply({ wm: 1, type: 'prices-ok', updated: res.updated.length });
      externalCbs.forEach((cb) => cb(LS.live));
      updatePill();
      toast(`Цены ${st.gen} обновлены: ${res.updated.length} ${plural(res.updated.length, 'продукт', 'продукта', 'продуктов')}`);
    }
    // помощник насчитал корзину дороже бюджета, и пользователь попросил подобрать меню дешевле
    if (d.type === 'replan' && d.store === st.id) {
      if (st.id !== curStore) setActiveStore(st.id);
      const r = generateMenu(loadSettings());
      if (r.error) { reply({ wm: 1, type: 'replan-fail', msg: r.error }); return; }
      externalCbs.forEach((cb) => cb(LS.menu));
      updatePill();
      toast(`Меню пересобрано под цены ${st.gen}`);
      reply(listMessage(st, 'cart', { replanned: true }));
    }
    if (d.type === 'cart-done' && d.store === st.id) {
      if (job) job.done = true;
      toast(`✅ Корзина ${st.gen} собрана`);
      helperDoneCbs.forEach((cb) => cb(st));
    }
  });

  // ============================================================
  //  Общие элементы интерфейса
  // ============================================================
  const NAV = [
    { id: 'planner', href: 'index.html', icon: '🧮', label: 'Планировщик', short: 'Подбор' },
    { id: 'menu', href: 'menu.html', icon: '📅', label: 'Меню', short: 'Меню' },
    { id: 'shop', href: 'shopping.html', icon: '🛒', label: 'Покупки', short: 'Покупки' },
    { id: 'recipes', href: 'recipes.html', icon: '📖', label: 'Рецепты', short: 'Рецепты' },
    { id: 'loss', href: 'loss.html', icon: '⚖️', label: 'Похудение', short: 'Вес' },
    { id: 'train', href: 'training.html', icon: '🏋️', label: 'Тренировки', short: 'Спорт' },
    { id: 'prices', href: 'prices.html', icon: '🏪', label: 'Магазин', short: 'Магазин' },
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
    const link = (n, text) => `<a href="${n.href}" class="${n.id === active ? 'active' : ''}" title="${n.label}"><span class="ni">${n.icon}</span><span class="nl">${text}</span></a>`;
    const links = NAV.map((n) => link(n, n.label)).join('');
    const shortLinks = NAV.map((n) => link(n, n.short)).join('');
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
    bottom.innerHTML = shortLinks;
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

  // Синхронизация между вкладками и с помощником на сайте магазина
  function onExternalChange(cb) {
    externalCbs.push(cb);
    window.addEventListener('storage', (e) => {
      if (![LS.live, LS.prices, LS.menu, LS.checked, LS.settings, LS.train, LS.weights].includes(e.key)) return;
      reloadPrices(); cb(e.key);
    });
  }

  window.Core = {
    $, $$, esc, money, clamp, shortName, fmtDate, plural, store, LS,
    DAYS, DAYS_SHORT, MEAL_NAMES, MEAL_ICONS, MEAL_ORDER, TYPICAL_PANTRY, DEFAULT_SETTINGS,
    P, R, applyPrices, reloadPrices, setPrice, clearOverrides, clearLive, setActiveStore, activeStore, storeById, liveFor,
    get priceOverrides() { return priceOverrides; }, get livePrices() { return liveFor(curStore); }, get storeId() { return curStore; },
    portionCost, loadSettings, saveSettings, normSettings, calcKcal, bmiLabel, targetKcal,
    loadTraining, saveTraining, sessionParts, sessionKcal, trainingWeek, LIFESTYLE, PACES, weightAtBmi, lossPlan,
    toMin, fmtTime, daySchedule, mealTimes, loadWeights, logWeight, isoDay,
    buildContext, makeItem, evaluate, optimize, slotOptions, isLiked,
    saveMenu, loadMenu, generateMenu, dayStats, weekStats, shopRows, totalGrams, buyInfo,
    fmtAmount, fmtBuy, fmtFactor, levelBadge, timeBadge, dishPic, kindClass,
    storeLink, liveOf, storeByOrigin, importPrices, processImport, cartList, bookmarkletHref, storePickerHtml, priceStatus, bmButtonHtml, bmPhoneHtml, extVersion, EXT_LATEST, extOutdated,
    openHelperTab, trackHelperTab, listMessage, onHelperDone: (cb) => helperDoneCbs.push(cb),
    renderChrome, updatePill, openModal, closeModal, toast, recipeDetailHtml, copyText, onExternalChange,
  };
})();
