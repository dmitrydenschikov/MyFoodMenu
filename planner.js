(function () {
  'use strict';
  const C = window.Core;
  const { $, $$, esc } = C;
  C.renderChrome('planner');

  // ---------- построение формы ----------
  $('#stores').innerHTML = C.storePickerHtml();
  const LIKE_ICONS = { porridge: '🥣', soup: '🍲', chicken: '🍗', meat: '🥩', fish: '🐟', veg: '🥦', potato: '🥔', pasta: '🍝', dairy: '🧀', eggs: '🥚', bakery: '🥞' };
  $('#likes').innerHTML = window.LIKES.map((l) =>
    `<label class="chip"><input type="checkbox" value="${l.id}"><span>${LIKE_ICONS[l.id] || ''} ${esc(l.label)}</span></label>`).join('');
  $('#dislikes').innerHTML = window.DISLIKES.map((l) =>
    `<label class="chip"><input type="checkbox" value="${l.id}"><span>${esc(l.label)}</span></label>`).join('');
  const groups = {};
  window.PRODUCTS.forEach((p) => { (groups[p.cat] = groups[p.cat] || []).push(p); });
  $('#pantry').innerHTML = Object.entries(window.CATEGORIES).map(([cat, label]) => groups[cat] ? `
    <div class="pantry-group"><h3>${window.CATEGORY_EMOJI[cat] || ''} ${esc(label)}</h3><div class="chips">
      ${groups[cat].map((p) => `<label class="chip"><input type="checkbox" value="${p.id}"><span>${p.emoji} ${esc(C.shortName(p))}</span></label>`).join('')}
    </div></div>` : '').join('');

  // ---------- чтение / запись ----------
  const checked = (sel) => $$(sel + ' input:checked').map((i) => i.value);
  // поля формы поверх сохранённых настроек — чтобы не потерять план похудения и прочее
  function read() {
    return Object.assign(C.loadSettings(), {
      budget: +$('#budget').value || 80,
      people: C.clamp(+$('#people').value || 1, 1, 8),
      store: ($('input[name=store]:checked') || { value: C.storeId }).value,
      meals: checked('#meals'),
      kcalMode: $('input[name=kcalMode]:checked').value,
      kcalValue: +$('#kcalValue').value || 2000,
      sex: $('#sex').value, age: +$('#age').value || 30, height: +$('#height').value || 170, weight: +$('#weight').value || 70,
      activity: +$('#activity').value, goal: +$('#goal').value,
      likes: checked('#likes'), dislikes: checked('#dislikes'), pantry: checked('#pantry'),
      level: +($('input[name=level]:checked') || { value: 2 }).value,
      weekendHard: $('#weekendHard').checked,
      maxTime: +$('#maxTime').value,
    });
  }
  function write(s) {
    const setChecks = (sel, vals) => $$(sel + ' input').forEach((i) => { i.checked = vals.includes(i.value); });
    $('#budget').value = s.budget; $('#people').value = s.people;
    $$('input[name=store]').forEach((i) => { i.checked = i.value === s.store; });
    setChecks('#meals', s.meals);
    $$('input[name=kcalMode]').forEach((i) => { i.checked = i.value === s.kcalMode; });
    $$('input[name=level]').forEach((i) => { i.checked = +i.value === +s.level; });
    $('#weekendHard').checked = !!s.weekendHard; $('#maxTime').value = String(s.maxTime || 0);
    $('#kcalValue').value = s.kcalValue; $('#sex').value = s.sex; $('#age').value = s.age;
    $('#height').value = s.height; $('#weight').value = s.weight;
    $('#activity').value = String(s.activity); $('#goal').value = String(s.goal);
    setChecks('#likes', s.likes); setChecks('#dislikes', s.dislikes); setChecks('#pantry', s.pantry);
  }

  function refresh() {
    const s = read();
    $('#kcalManual').hidden = s.kcalMode !== 'manual';
    $('#kcalCalc').hidden = s.kcalMode !== 'calc';
    const target = C.targetKcal(s);
    if (s.kcalMode === 'manual') {
      $('#kcalResult').innerHTML = `<div class="big">${target} <small>ккал/день</small></div>`;
    } else if (s.kcalMode === 'plan') {
      const lp = C.lossPlan(s);
      $('#kcalResult').innerHTML = `<div class="big">${lp.target} <small>ккал/день</small></div>
        <div class="meta">По плану похудения: белки ${lp.protein} · жиры ${lp.fat} · углеводы ${lp.carbs} г${lp.tw.sessions.length ? ` · учтено ${lp.tw.sessions.length} ${C.plural(lp.tw.sessions.length, 'тренировка', 'тренировки', 'тренировок')} в неделю` : ''}<br>
        <a href="loss.html">Изменить план →</a></div>`;
    } else {
      const k = C.calcKcal(s);
      $('#kcalResult').innerHTML = `<div class="big">${k.target} <small>ккал/день</small></div>
        <div class="meta">ИМТ ${k.bmi.toFixed(1)} — ${C.bmiLabel(k.bmi)}<br>базовый обмен ${Math.round(k.bmr)} · с активностью ${Math.round(k.tdee)}</div>`;
    }
    if (s.store !== C.storeId) { C.setActiveStore(s.store); C.updatePill(); }
    const ps = C.priceStatus();
    $('#storeHint').innerHTML = !ps.store.live ? 'Цены примерные, заказ — по ссылкам на поиск.'
      : ps.n ? `Цены ${esc(ps.store.gen)} от ${C.fmtDate(ps.at)} · <a href="prices.html">обновить</a>`
      : `Цены пока примерные · <a href="prices.html#helper">подтянуть из ${esc(ps.store.gen)}</a>`;
    const lv = window.LEVELS[s.level].label.toLowerCase();
    $('#actionSum').innerHTML = `<b>${s.budget} р.</b> на ${s.people} ${C.plural(s.people, 'человека', 'человек', 'человек')} · ${target} ккал/день · ${s.meals.length} ${C.plural(s.meals.length, 'приём', 'приёма', 'приёмов')} · ${lv}`;
    C.saveSettings(s);
  }

  write(C.loadSettings());
  refresh();
  $('#settings').addEventListener('input', refresh);
  $('#settings').addEventListener('change', refresh);
  $('#budgetPresets').addEventListener('click', (e) => { if (e.target.dataset.v) { $('#budget').value = e.target.dataset.v; refresh(); } });
  $('#pantryTypical').addEventListener('click', () => { $$('#pantry input').forEach((i) => { if (C.TYPICAL_PANTRY.includes(i.value)) i.checked = true; }); refresh(); });
  $('#pantryClear').addEventListener('click', () => { $$('#pantry input').forEach((i) => { i.checked = false; }); refresh(); });

  $('#generate').addEventListener('click', () => {
    const s = read();
    if (!s.meals.length) { C.toast('Выберите хотя бы один приём пищи'); return; }
    const btn = $('#generate');
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Подбираем блюда…';
    setTimeout(() => {
      const res = C.generateMenu(s);
      if (res.error) { C.toast(res.error); btn.disabled = false; btn.textContent = 'Составить меню →'; return; }
      location.href = 'menu.html';
    }, 30);
  });
})();
