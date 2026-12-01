(function () {
  'use strict';
  const C = window.Core;
  const { $, $$, esc } = C;
  C.renderChrome('recipes');

  const KIND_FILTERS = [
    ['', 'Все типы'], ['porridge', '🥣 Каши'], ['soup', '🍲 Супы'], ['chicken', '🍗 Курица'], ['meat', '🥩 Мясо'], ['fish', '🐟 Рыба'],
    ['veg', '🥦 Овощи'], ['potato', '🥔 Картофель'], ['pasta', '🍝 Макароны'], ['dairy', '🧀 Творог'], ['eggs', '🥚 Яйца'], ['bakery', '🥞 Выпечка'],
  ];
  const state = Object.assign({ q: '', meal: '', level: 0, time: 0, kind: '', sort: 'time' }, C.store.get('weekmenu_recipe_filters', {}));
  state.q = '';

  $('#root').innerHTML = `
    <div class="page-head"><div><h1>Рецепты</h1>
      <p>${window.RECIPES.length} простых домашних блюд из продуктов, которые есть в любом супермаркете. Нажмите на карточку — увидите продукты, шаги и сможете поставить блюдо в меню.</p></div></div>
    <div class="card" style="margin-bottom:16px">
      <div class="filters">
        <div class="search"><input class="input" id="q" placeholder="Найти блюдо или продукт: гречка, курица…" autocomplete="off"></div>
        <select class="input" id="meal"><option value="">Любой приём пищи</option><option value="b">☀️ Завтрак</option><option value="l">🍲 Обед</option><option value="d">🌙 Ужин</option><option value="s">🍏 Перекус</option></select>
        <select class="input" id="kind">${KIND_FILTERS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
        <select class="input" id="time"><option value="0">Любое время</option><option value="15">до 15 мин</option><option value="30">до 30 мин</option><option value="60">до 1 часа</option></select>
        <select class="input" id="sort"><option value="time">Сначала быстрые</option><option value="level">Сначала простые</option><option value="cheap">Сначала дешёвые</option><option value="kcal">По калориям</option><option value="name">По алфавиту</option></select>
      </div>
      <div class="chips" id="level">
        <label class="chip"><input type="radio" name="lv" value="0"><span>Любая сложность</span></label>
        ${[1, 2, 3].map((l) => `<label class="chip"><input type="radio" name="lv" value="${l}"><span>${['', '⚡', '👌', '👨‍🍳'][l]} ${window.LEVELS[l].label}</span></label>`).join('')}
      </div>
    </div>
    <p class="count-line" id="count"></p>
    <div class="recipe-grid" id="grid"></div>`;

  ['meal', 'kind', 'time', 'sort'].forEach((k) => { $('#' + k).value = String(state[k]); });
  $$('#level input').forEach((i) => { i.checked = +i.value === +state.level; });

  function matches(r) {
    if (state.meal && !r.meals.includes(state.meal)) return false;
    if (state.level && r.level !== state.level) return false;
    if (state.time && r.time > state.time) return false;
    if (state.kind && !r.allTags.has(state.kind)) return false;
    if (state.q) {
      const q = state.q;
      const inIng = Object.keys(r.ing).some((pid) => C.P[pid].name.toLowerCase().includes(q));
      if (!r.name.toLowerCase().includes(q) && !inIng) return false;
    }
    return true;
  }

  function draw() {
    C.store.set('weekmenu_recipe_filters', { meal: state.meal, level: state.level, time: state.time, kind: state.kind, sort: state.sort });
    let list = window.RECIPES.filter(matches);
    const cost = (r) => C.portionCost(r);
    const sorters = {
      time: (a, b) => a.time - b.time || a.level - b.level,
      level: (a, b) => a.level - b.level || a.time - b.time,
      cheap: (a, b) => cost(a) - cost(b),
      kcal: (a, b) => a.kcal1 - b.kcal1,
      name: (a, b) => a.name.localeCompare(b.name, 'ru'),
    };
    const snackLast = (r) => (!state.meal && r.meals.length === 1 && r.meals[0] === 's' ? 1 : 0);
    list = list.slice().sort((a, b) => snackLast(a) - snackLast(b) || sorters[state.sort](a, b));
    $('#count').textContent = `Найдено: ${list.length} ${C.plural(list.length, 'блюдо', 'блюда', 'блюд')}`;
    $('#grid').innerHTML = list.map((r) => `
      <button class="rcard" data-r="${r.id}">
        ${C.dishPic(r, 'lg')}
        <div class="rc-body">
          <div class="rc-name">${esc(r.name)}</div>
          <div class="badges">${C.timeBadge(r.time)}${C.levelBadge(r.level)}</div>
          <div class="rc-meta"><span>${r.meals.map((m) => C.MEAL_ICONS[m]).join(' ')} ${Math.round(r.kcal1)} ккал</span><span>≈${C.portionCost(r).toFixed(2).replace('.', ',')} р.</span></div>
        </div>
      </button>`).join('') || `<div class="empty span-2" style="grid-column:1/-1"><div class="big">🤷</div><h2>Ничего не нашлось</h2><p>Попробуйте убрать часть фильтров.</p></div>`;
  }

  function openRecipe(r) {
    const saved = C.loadMenu();
    let extra = '';
    if (saved) {
      const slotsForRecipe = saved.ctx.slots.map((sl, i) => ({ sl, i })).filter(({ sl }) => r.meals.includes(sl.meal));
      if (slotsForRecipe.length) {
        const days = [...new Set(slotsForRecipe.map(({ sl }) => sl.day))];
        const meals = [...new Set(slotsForRecipe.map(({ sl }) => sl.meal))];
        extra = `<div class="put-menu"><b>📅 Поставить в меню:</b>
          <select id="pd">${days.map((d) => `<option value="${d}">${C.DAYS[d]}</option>`).join('')}</select>
          <select id="pm">${meals.map((m) => `<option value="${m}">${C.MEAL_NAMES[m]}</option>`).join('')}</select>
          <button class="btn btn-primary btn-sm" id="put">Поставить</button></div>`;
      } else {
        extra = `<p class="hint" style="margin-top:14px">В вашем меню нет подходящего приёма пищи для этого блюда.</p>`;
      }
    } else {
      extra = `<p class="hint" style="margin-top:14px">Составьте меню в <a href="index.html">планировщике</a>, чтобы ставить блюда в конкретный день.</p>`;
    }
    const body = C.openModal(C.recipeDetailHtml(r, { subtitle: r.meals.map((m) => C.MEAL_NAMES[m]).join(' · '), extra }));
    const put = $('#put', body);
    if (put) put.addEventListener('click', () => {
      const s2 = C.loadMenu();
      const d = +$('#pd', body).value, m = $('#pm', body).value;
      const i = s2.ctx.slots.findIndex((sl) => sl.day === d && sl.meal === m);
      if (i < 0) return;
      s2.menu[i] = C.makeItem(r, s2.ctx.slots[i]);
      C.saveMenu(s2.ctx, s2.menu);
      C.updatePill();
      C.closeModal();
      C.toast(`${r.name} → ${C.DAYS[d]}, ${C.MEAL_NAMES[m].toLowerCase()}`);
    });
  }

  $('#q').addEventListener('input', (e) => { state.q = e.target.value.trim().toLowerCase(); draw(); });
  ['meal', 'kind', 'sort'].forEach((k) => $('#' + k).addEventListener('change', (e) => { state[k] = e.target.value; draw(); }));
  $('#time').addEventListener('change', (e) => { state.time = +e.target.value; draw(); });
  $('#level').addEventListener('change', (e) => { state.level = +e.target.value; draw(); });
  $('#grid').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) openRecipe(C.R[b.dataset.r]); });
  C.onExternalChange(() => { C.updatePill(); draw(); });
  draw();
})();
