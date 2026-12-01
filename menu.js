(function () {
  'use strict';
  const C = window.Core;
  const { $, $$, esc, money } = C;
  C.renderChrome('menu');

  let saved = C.loadMenu();
  let dayFilter = 'all';

  // ---------- «Сегодня»: что есть сегодня и что дальше ----------
  // Время — по режиму дня из «Похудения» (подъём, отбой, тренировка); вне плана похудения — примерное (~).
  function todayHtml(ctx, menu, today, tr, planMode) {
    const times = C.mealTimes(ctx.s, today, tr);
    const dayItems = (d) => menu.map((it, i) => ({ it, i, sl: ctx.slots[i] })).filter((x) => x.sl.day === d)
      .sort((a, b) => C.toMin(times[a.sl.meal]) - C.toMin(times[b.sl.meal]));
    const items = dayItems(today);
    if (!items.length) return '';
    const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
    const at = (x) => C.toMin(times[x.sl.meal]);
    const next = items.find((x) => at(x) + 45 >= nowMin);
    const trainAt = tr.days && tr.days[today] ? tr.days[today] : null;
    let note = '';
    if (!next) {
      const first = dayItems((today + 1) % 7)[0];
      note = `<p class="today-note">На сегодня всё${first ? `. Завтра на ${C.MEAL_NAMES[first.sl.meal].toLowerCase()} — ${esc(first.it.r.name)}` : ''}.</p>`;
    }
    return `<section class="today-card no-print" aria-label="Сегодня">
      <div class="today-h">
        <div><div class="eyebrow">Сегодня</div><b>${C.DAYS[today]}</b></div>
        ${trainAt ? `<a class="today-train" href="training.html">🏋️ Зал в ${esc(trainAt)}</a>` : ''}
      </div>
      <div class="today-row">${items.map((x) => {
        const t = times[x.sl.meal];
        const past = at(x) + 45 < nowMin;
        const tag = x === next ? (nowMin >= at(x) ? 'сейчас' : 'дальше') : '';
        return `<button class="td-meal m-${x.sl.meal}${x === next ? ' next' : ''}${past ? ' past' : ''}" data-open="${x.i}">
          ${C.dishPic(x.it.r, 'sm')}
          <span class="td-t"><small>${planMode ? '' : '~'}${t} · ${C.MEAL_NAMES[x.sl.meal]}${tag ? ` · <em>${tag}</em>` : ''}</small><b>${esc(x.it.r.name)}</b></span>
        </button>`;
      }).join('')}</div>
      ${note}
    </section>`;
  }

  function render() {
    if (!saved) {
      $('#root').innerHTML = `
        <div class="page-head"><div><h1>Меню на неделю</h1></div></div>
        <div class="empty"><div class="big">📅</div><h2>Меню ещё не составлено</h2>
          <p>Укажите бюджет, предпочтения и сложность готовки — и получите рацион на 7 дней.</p>
          <a class="btn btn-primary btn-lg" href="index.html">Перейти к планировщику</a></div>`;
      return;
    }
    const { ctx, menu } = saved;
    const ev = C.evaluate(ctx, menu);
    const wk = C.weekStats(ctx, menu);
    const B = ctx.s.budget;
    const over = ev.cost > B;
    const kOk = Math.abs(wk.kcal - ctx.target) / ctx.target < 0.1;
    const macroSum = wk.p * 4 + wk.f * 9 + wk.c * 4 || 1;
    let timeSum = 0; menu.forEach((it) => { timeSum += it.r.time; });

    const alerts = [];
    if (over) alerts.push(`Меню выходит за бюджет ${money(B)} на ${money(ev.cost - B)} — если цены магазина только что обновились, нажмите «🔀 Другой вариант»: меню пересоберётся под новые цены и фасовки. Ещё помогает увеличить бюджет, убрать часть исключений, отметить продукты, которые есть дома, или выбрать блюда подешевле через ▾.`);
    if (!kOk) alerts.push(`Средняя калорийность (${Math.round(wk.kcal)}) отличается от цели (${ctx.target}) больше чем на 10% — порции ограничены разумными размерами. Можно включить «Перекус».`);
    if (ctx.relaxed.size) alerts.push(`Для «${[...ctx.relaxed].map((m) => C.MEAL_NAMES[m]).join(', ')}» не хватило блюд выбранной сложности — добавлены и более сложные.`);

    const planMode = ctx.s.kcalMode === 'plan';
    const tr = C.loadTraining();
    const today = (new Date().getDay() + 6) % 7; // 0 — понедельник

    let html = `
      <div class="page-head">
        <div><div class="eyebrow">Составлено ${C.fmtDate(saved.at)}</div><h1>Меню на неделю</h1></div>
        <div class="toolbar">
          <button class="btn" id="regen">🔀 Другой вариант</button>
          <a class="btn" href="index.html">⚙️ Параметры</a>
          <button class="btn btn-ghost" onclick="print()">🖨 Печать</button>
          <a class="btn btn-primary" href="shopping.html">🛒 Список покупок →</a>
        </div>
      </div>
      ${alerts.map((t) => `<div class="alert warn">⚠️ ${esc(t)}</div>`).join('')}
      ${todayHtml(ctx, menu, today, tr, planMode)}
      <div class="stats">
        <div class="stat ${over ? 'bad' : 'ok'}">
          <div class="label">Покупки на неделю</div><div class="value">${money(ev.cost)}</div>
          <div class="extra">из ${money(B)} · ${over ? 'превышение ' + money(ev.cost - B) : 'остаётся ' + money(B - ev.cost)}</div>
          <div class="bar"><i style="width:${C.clamp(ev.cost / B * 100, 2, 100)}%"></i></div>
        </div>
        <div class="stat ${kOk ? 'ok' : ''}">
          <div class="label">Калорий в день</div><div class="value">${Math.round(wk.kcal)}</div>
          <div class="extra">цель ${ctx.target} ккал на человека</div>
        </div>
        <div class="stat">
          <div class="label">Белки · жиры · углеводы</div><div class="value" style="font-size:20px">${Math.round(wk.p)} · ${Math.round(wk.f)} · ${Math.round(wk.c)} г</div>
          <div class="macro-bar"><i style="width:${wk.p * 4 / macroSum * 100}%"></i><i style="width:${wk.f * 9 / macroSum * 100}%"></i><i style="width:${wk.c * 4 / macroSum * 100}%"></i></div>
          ${ctx.protein ? `<div class="extra">белок ${Math.round(wk.p)} из ${ctx.protein} г по <a href="loss.html">плану</a></div>` : ''}
        </div>
        <div class="stat">
          <div class="label">У плиты в день</div><div class="value">~${Math.round(timeSum / 7)} мин</div>
          <div class="extra">${money(ev.cost / 7 / ctx.s.people)} в день на человека</div>
        </div>
      </div>
      <div class="day-chips" id="dayChips">
        <button data-day="all" class="${dayFilter === 'all' ? 'active' : ''}">Вся неделя</button>
        ${C.DAYS_SHORT.map((d, i) => `<button data-day="${i}" class="${String(dayFilter) === String(i) ? 'active' : ''}${i === today ? ' today' : ''}"${i === today ? ' title="Сегодня"' : ''}>${d}</button>`).join('')}
      </div>
      <div class="days">`;

    // в плане похудения показываем, когда есть, и дни тренировок
    for (let d = 0; d < 7; d++) {
      if (dayFilter !== 'all' && +dayFilter !== d) continue;
      const st = C.dayStats(ctx, menu, d);
      const times = planMode ? C.mealTimes(ctx.s, d, tr) : null;
      const trainAt = tr.days && tr.days[d] ? tr.days[d] : null;
      html += `<article class="day${d === today ? ' today' : ''}" id="day-${d}"><div class="day-head"><h3>${C.DAYS[d]}${d === today ? '<span class="we now">сегодня</span>' : d >= 5 ? '<span class="we">выходной</span>' : ''}${trainAt ? `<a class="we tr" href="training.html" title="Тренировка">🏋️ ${esc(trainAt)}</a>` : ''}</h3>
        <span class="kc">${Math.round(st.kcal)} ккал</span></div>`;
      menu.forEach((it, i) => {
        const sl = ctx.slots[i];
        if (sl.day !== d) return;
        const r = it.r;
        html += `<div class="meal m-${sl.meal}">
          ${C.dishPic(r)}
          <div class="meal-main" data-open="${i}">
            <div class="mt">${C.MEAL_ICONS[sl.meal]} ${C.MEAL_NAMES[sl.meal]}${times ? ` · <time>${times[sl.meal]}</time>` : ''}</div>
            <div class="mn">${esc(r.name)}</div>
            <div class="badges">${C.timeBadge(r.time)}${C.levelBadge(r.level)}<span class="badge">${Math.round(r.kcal1 * it.f)} ккал</span>${C.isLiked(ctx, r) ? '<span class="badge like">★ любимое</span>' : ''}</div>
          </div>
          <div class="meal-act">
            <button class="icon-btn" data-pick="${i}" title="Выбрать блюдо из списка">▾</button>
            <button class="icon-btn" data-swap="${i}" title="Случайная замена">🎲</button>
          </div>
        </div>`;
      });
      html += `<div class="day-foot"><span>Б ${Math.round(st.p)} · Ж ${Math.round(st.f)} · У ${Math.round(st.c)}</span><span>⏱ ~${st.time} мин готовки</span></div></article>`;
    }
    html += `</div>`;
    $('#root').innerHTML = html;
  }

  function persist(msg) {
    C.saveMenu(saved.ctx, saved.menu);
    C.updatePill();
    render();
    if (msg) C.toast(msg);
  }

  function setSlot(i, r) {
    saved.menu[i] = C.makeItem(r, saved.ctx.slots[i]);
    persist('В меню: ' + r.name);
  }

  function randomSwap(i) {
    const opts = C.slotOptions(saved.ctx, saved.menu, i).filter((o) => !o.current);
    const sl = saved.ctx.slots[i];
    const pool = opts.filter((o) => sl.cands.includes(o.r)).slice(0, 5);
    const list = pool.length ? pool : opts.slice(0, 5);
    if (!list.length) return C.toast('Нет других подходящих блюд');
    setSlot(i, list[Math.floor(Math.random() * list.length)].r);
  }

  // ---------- выпадающий список блюд ----------
  function openPicker(i) {
    const { ctx, menu } = saved;
    const sl = ctx.slots[i];
    const opts = C.slotOptions(ctx, menu, i);
    const state = { q: '', level: 0, sort: 'best' };
    const body = C.openModal(`
      <div class="picker-head">
        <div class="eyebrow">${C.DAYS[sl.day]} · ${C.MEAL_ICONS[sl.meal]} ${C.MEAL_NAMES[sl.meal]}</div>
        <h2>Выберите блюдо</h2>
        <div class="filters" style="margin-bottom:8px">
          <div class="search"><input class="input" id="pq" placeholder="Поиск блюда…" autocomplete="off"></div>
          <select class="input" id="psort" style="flex:0 0 auto">
            <option value="best">Лучшие для меню</option>
            <option value="fast">Сначала быстрые</option>
            <option value="cheap">Сначала дешёвые</option>
            <option value="name">По алфавиту</option>
          </select>
        </div>
        <div class="chips" id="plevel">
          <label class="chip"><input type="radio" name="pl" value="0" checked><span>Все</span></label>
          ${[1, 2, 3].map((l) => `<label class="chip"><input type="radio" name="pl" value="${l}"><span>${window.LEVELS[l].label}</span></label>`).join('')}
        </div>
      </div>
      <div class="picker-list" id="plist"></div>`, 'wide');

    function draw() {
      let list = opts.filter((o) => (!state.level || o.r.level === state.level) && (!state.q || o.r.name.toLowerCase().includes(state.q)));
      if (state.sort === 'fast') list = list.slice().sort((a, b) => a.r.time - b.r.time);
      if (state.sort === 'cheap') list = list.slice().sort((a, b) => a.dCost - b.dCost);
      if (state.sort === 'name') list = list.slice().sort((a, b) => a.r.name.localeCompare(b.r.name, 'ru'));
      const item = (o) => {
        const d = o.dCost;
        const delta = o.current ? '<b>сейчас</b>' : Math.abs(d) < 0.005 ? '<b>±0 р.</b>' : `<b class="${d > 0 ? 'delta-up' : 'delta-down'}">${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(2).replace('.', ',')} р.</b>`;
        return `<button class="opt ${o.current ? 'current' : ''}" data-r="${o.r.id}">
          ${C.dishPic(o.r, 'sm')}
          <span class="o-main"><span class="o-name">${esc(o.r.name)}</span>
            <span class="badges">${C.timeBadge(o.r.time)}${C.levelBadge(o.r.level)}${C.isLiked(ctx, o.r) ? '<span class="badge like">★</span>' : ''}</span></span>
          <span class="o-side">${delta}${Math.round(o.r.kcal1 * o.f)} ккал</span>
        </button>`;
      };
      let html = '';
      if (state.sort === 'best' && !state.q && !state.level) {
        const top = list.slice(0, 5);
        html += `<div class="opt-group">⭐ Лучше всего подходят</div>` + top.map(item).join('');
        [1, 2, 3].forEach((l) => {
          const g = list.slice(5).filter((o) => o.r.level === l);
          if (g.length) html += `<div class="opt-group">${window.LEVELS[l].label}</div>` + g.map(item).join('');
        });
      } else {
        html = list.map(item).join('') || '<p class="muted">Ничего не найдено</p>';
      }
      $('#plist', body).innerHTML = html;
    }
    draw();
    $('#pq', body).addEventListener('input', (e) => { state.q = e.target.value.trim().toLowerCase(); draw(); });
    $('#psort', body).addEventListener('change', (e) => { state.sort = e.target.value; draw(); });
    $('#plevel', body).addEventListener('change', (e) => { state.level = +e.target.value; draw(); });
    $('#plist', body).addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      C.closeModal();
      setSlot(i, C.R[b.dataset.r]);
    });
    if (window.innerWidth > 600) $('#pq', body).focus();
  }

  function openRecipe(i) {
    const { ctx, menu } = saved;
    const it = menu[i], sl = ctx.slots[i];
    const body = C.openModal(C.recipeDetailHtml(it.r, {
      f: it.f, people: ctx.s.people, pantry: ctx.pantry,
      subtitle: `${C.DAYS[sl.day]} · ${C.MEAL_NAMES[sl.meal]}`,
      extra: `<div class="toolbar" style="margin-top:14px"><button class="btn" data-act="pick">▾ Выбрать другое</button><button class="btn btn-ghost" data-act="swap">🎲 Случайная замена</button></div>`,
    }));
    body.addEventListener('click', (e) => {
      const a = e.target.dataset.act; if (!a) return;
      C.closeModal();
      if (a === 'pick') openPicker(i); else randomSwap(i);
    });
  }

  $('#root').addEventListener('click', (e) => {
    const t = e.target.closest('[data-pick],[data-swap],[data-open],[data-day],#regen');
    if (!t) return;
    if (t.id === 'regen') {
      t.disabled = true; t.innerHTML = '<span class="spinner"></span> Подбираем…';
      setTimeout(() => { const res = C.generateMenu(saved.ctx.s); if (!res.error) { saved = C.loadMenu(); C.updatePill(); } render(); C.toast('Новый вариант меню готов'); }, 30);
    } else if (t.dataset.pick != null) openPicker(+t.dataset.pick);
    else if (t.dataset.swap != null) randomSwap(+t.dataset.swap);
    else if (t.dataset.open != null) openRecipe(+t.dataset.open);
    else if (t.dataset.day != null) { dayFilter = t.dataset.day; render(); }
  });

  C.onExternalChange(() => { saved = C.loadMenu(); C.updatePill(); render(); });
  render();
})();
