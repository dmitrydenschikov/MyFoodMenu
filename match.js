// ============================================================
//  match.js — подбор товара магазина к продукту из нашей базы.
//  Общий модуль: им пользуется помощник на сайте магазина (connector.js).
//
//  Товар магазина приводится к общему виду (это делает connector.js):
//  { id, name, price, byWeight, kgPrice, step, minUnits, div, sizeG, pcs, avail, url }
//    byWeight — продаётся на вес: price — за 1 кг, покупка кратна step (кг)
//    иначе    — price за штуку/упаковку; sizeG — вес или объём упаковки (г / мл),
//               pcs — штук в упаковке (яйца); kgPrice — цена за кг/л, если магазин её даёт
// ============================================================
(function (root) {
  'use strict';

  const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  const num = (s) => parseFloat(String(s).replace(',', '.'));
  const fmtNum = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

  // «700 г», «0,9 л», «500мл», «1кг», «10 шт» → { g: граммы или миллилитры, pcs: штук }
  function parseSize(text) {
    const t = norm(text);
    const m = t.match(/(\d+(?:[.,]\d+)?)\s*(кг|гр|г|мл|л)(?![а-яa-z])/);
    let g = null;
    if (m) { const v = num(m[1]); g = m[2] === 'кг' || m[2] === 'л' ? v * 1000 : v; }
    const k = t.match(/(\d+)\s*шт/);
    return { g: g > 0 ? g : null, pcs: k && +k[1] > 0 ? +k[1] : null };
  }

  const basePrice = (p) => (p.basePrice != null ? p.basePrice : p.price);

  // Цена для сравнения товаров: за 1 кг (или 1 л), для штучного продукта (яйца) — за 10 шт
  function perUnit(it, prod) {
    if (!(it.price > 0)) return null;
    if (prod.piece) {
      if (it.byWeight) return null;
      const n = it.pcs || parseSize(it.name).pcs || 10; // яйца без количества в названии — десяток
      return it.price / n * 10;
    }
    if (it.byWeight) return it.price;
    const g = it.sizeG || parseSize(it.name).g;
    if (g) return it.price / g * 1000;
    return it.kgPrice > 0 ? it.kgPrice : null;
  }

  // Перевод в единицы нашей базы: за кг / за л / за упаковку из data.js
  function toOurPrice(prod, per) {
    if (prod.piece) return per * (prod.pack / prod.piece) / 10;
    if (prod.loose || prod.liquid) return per;
    return per * prod.pack / 1000;
  }

  // Все подходящие товары: правило из MATCH_RULES (m — все выражения должны совпасть,
  // x — исключения), без наборов «5×80 г», цена в разумных пределах от базовой.
  function candidates(prod, rule, items) {
    if (!rule || !items) return [];
    const ms = rule.m.map((s) => new RegExp(s));
    const x = rule.x ? new RegExp(rule.x) : null;
    const base = basePrice(prod);
    const seen = new Set();
    const out = [];
    items.forEach((it) => {
      if (!it || it.avail === false || seen.has(it.id)) return;
      const n = norm(it.name);
      if (!ms.every((re) => re.test(n)) || (x && x.test(n))) return;
      if (/\d\s*[хx×*]\s*\d/.test(n)) return;
      const per = perUnit(it, prod);
      if (!(per > 0)) return;
      const our = toOurPrice(prod, per);
      const ratio = our / base;
      if (ratio > 3.2 || ratio < 0.4) return;
      seen.add(it.id);
      out.push({ it, per, our });
    });
    return out.sort((a, b) => a.per - b.per);
  }

  // Цена для планирования меню: «недорогой, но типичный» товар — 25-й перцентиль
  function pickPrice(cands) {
    if (!cands || !cands.length) return null;
    const s = cands.slice().sort((a, b) => a.our - b.our);
    return s[Math.floor((s.length - 1) * 0.25)];
  }

  // Сколько взять товара, чтобы хватило на needG граммов продукта
  // (для жидкостей needG — граммы по нашей базе, пересчитываем в мл через вес литра).
  function plan(prod, it, needG) {
    const tol = 0.03; // недостача до 3% — не повод брать лишнюю упаковку
    if (it.byWeight) {
      const step = it.step > 0 ? it.step : 0.1;
      const units = Math.max(1, it.minUnits || 1, Math.ceil(needG / 1000 / step - tol));
      const kg = units * step;
      return { units, cost: kg * it.price, label: '≈' + fmtNum(kg) + ' кг', ok: true };
    }
    let need, size;
    if (prod.piece) {
      need = Math.ceil(needG / prod.piece - 0.05);
      size = it.pcs || parseSize(it.name).pcs || 10;
    } else {
      need = prod.liquid ? needG * 1000 / prod.pack : needG;
      size = it.sizeG || parseSize(it.name).g || (it.kgPrice > 0 ? it.price / it.kgPrice * 1000 : null);
    }
    let units = size ? Math.ceil(need / size - tol) : 1;
    units = Math.max(1, it.minUnits || 1, units);
    if (it.div > 1) units = Math.ceil(units / it.div) * it.div;
    return { units, cost: units * it.price, label: units + ' шт', ok: !!size };
  }

  // Варианты для корзины, от самого выгодного по итоговой сумме.
  // Товары с неизвестной фасовкой (ok: false) — в конце: для них нельзя точно посчитать количество.
  function forCart(prod, cands, needG) {
    if (!cands || !cands.length) return null;
    const options = cands.map((c) => Object.assign({}, c, { plan: plan(prod, c.it, needG) }));
    options.sort((a, b) => (b.plan.ok - a.plan.ok) || a.plan.cost - b.plan.cost || a.per - b.per);
    return { best: options[0], options };
  }

  // Как товар продаётся — чтобы сайт меню считал покупку по реальной фасовке магазина
  // (в единицах нашей базы):  развесной продукт → { stepKg }, остальные → { packG, packPrice }
  const r2 = (v) => Math.round(v * 100) / 100;
  function buyUnit(prod, it) {
    if (it.byWeight) {
      const step = it.step > 0 ? it.step : 0.1;
      if (prod.loose) return { stepKg: Math.round(step * 1000) / 1000 };
      return { packG: Math.round(step * 1000), packPrice: r2(step * it.price) };
    }
    let g = null;
    if (prod.piece) {
      g = (it.pcs || parseSize(it.name).pcs || 10) * prod.piece;
    } else {
      const size = it.sizeG || parseSize(it.name).g || (it.kgPrice > 0 ? it.price / it.kgPrice * 1000 : null);
      if (size) g = prod.liquid ? size * prod.pack / 1000 : size;
    }
    if (!(g > 0)) return null;
    if (prod.loose) return { stepKg: Math.round(g) / 1000 };
    return { packG: Math.round(g), packPrice: r2(it.price) };
  }
  // Фасовка для расчёта бюджета: среди товаров не дороже выбранного более чем на 15% (за кг)
  // берём самую мелкую — меньше лишнего впрок.
  function pickBuy(prod, cands, pick) {
    if (!pick) return null;
    let best = null, bestQ = Infinity;
    cands.filter((c) => c.per <= pick.per * 1.15 + 1e-9).forEach((c) => {
      const b = buyUnit(prod, c.it);
      if (!b) return;
      const q = b.stepKg ? b.stepKg * 1000 : b.packG;
      if (q < bestQ) { bestQ = q; best = b; }
    });
    return best;
  }

  root.WMMatch = { norm, num, fmtNum, parseSize, perUnit, toOurPrice, candidates, pickPrice, plan, forCart, buyUnit, pickBuy };
})(typeof window !== 'undefined' ? window : globalThis);
