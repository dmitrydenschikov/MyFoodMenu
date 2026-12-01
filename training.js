(function () {
  'use strict';
  const C = window.Core, X = window.Exercises;
  const { $, $$, esc } = C;
  C.renderChrome('train');

  // ---------- шаблоны тренировочных дней ----------
  const TPL = {
    legs:   { title: 'Ноги и ягодицы', short: 'Ноги', icon: '🦵', ex: ['leg_press', 'goblet_squat', 'rdl', 'leg_curl', 'leg_ext', 'glute_bridge'] },
    back:   { title: 'Спина и бицепс', short: 'Спина', icon: '🧗', ex: ['lat_pulldown', 'seated_row', 'db_row', 'back_ext', 'biceps_curl', 'rdl'] },
    chest:  { title: 'Грудь, плечи, трицепс', short: 'Грудь', icon: '💪', ex: ['chest_press', 'shoulder_press', 'incline_press', 'triceps_pushdown', 'front_raise', 'db_bench'] },
    fullA:  { title: 'Всё тело · А', short: 'Всё тело', icon: '🏋️', ex: ['leg_press', 'lat_pulldown', 'chest_press', 'rdl', 'seated_row', 'shoulder_press'] },
    fullB:  { title: 'Всё тело · Б', short: 'Всё тело', icon: '🏋️', ex: ['goblet_squat', 'seated_row', 'db_bench', 'leg_curl', 'lat_pulldown', 'triceps_pushdown'] },
    fullC:  { title: 'Всё тело · В', short: 'Всё тело', icon: '🏋️', ex: ['lunge', 'db_row', 'incline_press', 'glute_bridge', 'lat_pulldown', 'biceps_curl'] },
    upper:  { title: 'Верх тела', short: 'Верх', icon: '💪', ex: ['lat_pulldown', 'chest_press', 'seated_row', 'shoulder_press', 'biceps_curl', 'triceps_pushdown'] },
    lower:  { title: 'Низ тела', short: 'Низ', icon: '🦵', ex: ['leg_press', 'rdl', 'lunge', 'leg_curl', 'glute_bridge', 'calf_raise'] },
    upperB: { title: 'Верх тела · Б', short: 'Верх', icon: '💪', ex: ['seated_row', 'db_bench', 'lat_pulldown', 'incline_press', 'triceps_pushdown', 'biceps_curl'] },
    lowerB: { title: 'Низ тела · Б', short: 'Низ', icon: '🦵', ex: ['goblet_squat', 'lunge', 'leg_curl', 'glute_bridge', 'leg_ext', 'calf_raise'] },
    cardio: { title: 'Кардио и пресс', short: 'Кардио', icon: '🚶', ex: [] },
  };
  const CORE_ROT = [['plank', 'crunch'], ['leg_raise', 'plank'], ['crunch', 'leg_raise']];
  function splitFor(n, scheme) {
    if (n <= 0) return [];
    if (n === 1) return ['fullA'];
    if (n === 2) return ['fullA', 'fullB'];
    if (n === 3) return scheme === 'full' ? ['fullA', 'fullB', 'fullC'] : ['legs', 'back', 'chest'];
    if (n === 4) return ['lower', 'upper', 'lowerB', 'upperB'];
    const five = scheme === 'full' ? ['fullA', 'fullB', 'fullC', 'lower', 'upper'] : ['legs', 'back', 'chest', 'lowerB', 'upperB'];
    return five.concat(Array(n - 5).fill('cardio'));
  }
  function dose(ex, level) {
    const nw = level === 'new';
    if (ex.kind === 'compound') return { sets: nw ? 3 : 4, reps: nw ? '12' : '10–12', rest: 75 };
    if (ex.kind === 'isolation') return { sets: 3, reps: '12–15', rest: 60 };
    if (ex.kind === 'hold') return { sets: 3, reps: nw ? '30 сек' : '45 сек', rest: 45 };
    return { sets: 3, reps: nw ? '12' : '15', rest: 45 };
  }
  const doseTxt = (d) => `${d.sets} × ${d.reps} · отдых ${d.rest} сек`;

  // ---------- состояние ----------
  let t = C.loadTraining();
  let firstVisit = false;
  if (!t.days) { // впервые: предлагаем Пн, Ср, Пт в 19:00 — пользователь сразу может поменять
    t.days = { 0: '19:00', 2: '19:00', 4: '19:00' };
    C.saveTraining(t);
    firstVisit = true;
  }
  const trainDays = () => Object.keys(t.days).filter((d) => t.days[d]).map(Number).sort((a, b) => a - b);
  function plan() {
    const s = C.loadSettings();
    const days = trainDays();
    const keys = splitFor(days.length, t.scheme);
    const parts = C.sessionParts(t.dur);
    const byDay = {};
    days.forEach((d, k) => {
      const key = keys[k];
      const tpl = TPL[key];
      const ex = tpl.ex.slice(0, parts.ex).map((id, i) => {
        const sw = t.swaps[d + ':' + i];
        return sw && X.byId[sw] ? sw : id;
      });
      const core = CORE_ROT[k % CORE_ROT.length];
      const cs = t.swaps[d + ':cardio'];
      const cardio = cs && X.byId[cs] ? cs : (k % 2 ? 'bike' : 'treadmill');
      const start = C.toMin(t.days[d]);
      byDay[d] = { d, k, key, tpl, ex, core, cardio, parts, start, end: start + t.dur, kcal: C.sessionKcal(t.dur, s.weight) };
    });
    return { s, days, byDay, parts };
  }
  const todayIdx = (new Date().getDay() + 6) % 7;
  let sel = null;

  // ---------- рисование ----------
  function setupHtml(P) {
    const w = C.trainingWeek(P.s, t);
    const lp = C.lossPlan(P.s, t);
    const dayPills = C.DAYS_SHORT.map((dn, d) => {
      const on = !!t.days[d];
      return `<label class="tr-day ${on ? 'on' : ''}"><input type="checkbox" data-day="${d}" ${on ? 'checked' : ''}><b>${dn}</b>
        ${on ? `<input type="time" class="tr-time" data-time="${d}" value="${esc(t.days[d])}" step="900" aria-label="Время, ${C.DAYS[d]}">` : '<span class="tr-off">—</span>'}</label>`;
    }).join('');
    const chips = (name, opts, cur) => `<div class="chips tight">${opts.map(([v, l]) => `<label class="chip"><input type="radio" name="${name}" value="${v}" ${String(cur) === String(v) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
    return `<section class="card tr-setup">
      <h2 class="card-title">📅 Когда вы ходите в зал</h2>
      <div class="tr-days">${dayPills}</div>
      <div class="tr-opts">
        <div><div class="lbl">Длительность</div>${chips('dur', [[45, '45 мин'], [60, '60 мин'], [75, '75 мин']], t.dur)}</div>
        <div><div class="lbl">Опыт</div>${chips('level', [['new', 'Новичок'], ['mid', 'Уже занимаюсь']], t.level)}</div>
        ${P.days.length === 3 || P.days.length >= 5 ? `<div><div class="lbl">Схема</div>${chips('scheme', [['split', 'По группам мышц'], ['full', 'Всё тело']], t.scheme)}</div>` : ''}
      </div>
      <div class="tr-sum">${P.days.length
        ? `<b>${P.days.length} ${C.plural(P.days.length, 'тренировка', 'тренировки', 'тренировок')}</b> по ${t.dur} мин · ≈ ${w.gross.toLocaleString('ru-RU')} ккал в неделю.
           Учтено в норме калорий: <a href="loss.html"><b>${lp.target.toLocaleString('ru-RU')} ккал/день</b></a>`
        : 'Отметьте хотя бы один день — составим план.'}</div>
    </section>`;
  }

  function stripHtml(P) {
    return `<div class="week-strip" role="tablist">${C.DAYS_SHORT.map((dn, d) => {
      const S = P.byDay[d];
      const cls = `wd ${S ? 'train' : 'rest'} ${sel === d ? 'active' : ''} ${d === todayIdx ? 'today' : ''}`;
      return S
        ? `<button class="${cls}" data-sel="${d}" role="tab"><span class="d">${dn}</span><span class="i">${S.tpl.icon}</span><span class="t">${esc(S.tpl.short)}</span><span class="tm">${esc(t.days[d])}</span></button>`
        : `<button class="${cls}" data-sel="${d}" role="tab"><span class="d">${dn}</span><span class="i">😌</span><span class="t">Отдых</span><span class="tm">&nbsp;</span></button>`;
    }).join('')}</div>`;
  }

  function exCard(id, i, d, level) {
    const ex = X.byId[id];
    const ds = dose(ex, level);
    return `<article class="ex-card" data-ex="${id}">
      <button class="ex-fig" data-how="${id}" aria-label="Как делать: ${esc(ex.name)}"><span data-fig="${id}"></span></button>
      <div class="ex-body">
        <div class="ex-n">${i != null ? `<span class="ex-num">${i + 1}</span>` : ''}${esc(ex.name)}${ex.machine ? ' <span class="badge">тренажёр</span>' : ''}</div>
        <div class="ex-dose">${doseTxt(ds)}</div>
        <div class="ex-mus">${ex.muscles.slice(0, 3).map(esc).join(' · ')}</div>
        <div class="ex-act"><button class="btn btn-sm" data-how="${id}">Как делать</button>${i != null && d != null ? `<button class="btn btn-sm btn-ghost" data-swap="${d}:${i}" title="Заменить упражнение">⇄ Заменить</button>` : ''}</div>
      </div>
    </article>`;
  }

  // ---------- карта мышц: силуэт спереди и сзади ----------
  // Названия мышц из exercises.js → области на силуэте
  const MUSCLE_REGIONS = {
    'квадрицепсы': ['quads'], 'ягодицы': ['glutes'], 'задняя поверхность бедра': ['hams'], 'икроножные': ['calves'],
    'ноги': ['quads', 'hams', 'glutes', 'calves'],
    'мышцы кора': ['abs'], 'пресс': ['abs'], 'прямая мышца живота': ['abs'], 'нижняя часть пресса': ['abs'],
    'разгибатели спины': ['lowback'], 'широчайшие': ['lats'], 'середина спины': ['midback'], 'верх спины': ['traps'], 'осанка': ['traps'],
    'грудные': ['chest'], 'верх груди': ['chest'], 'передние дельты': ['delts'], 'плечи (дельты)': ['delts', 'rdelts'], 'задние дельты': ['rdelts'],
    'бицепс': ['biceps'], 'трицепс': ['triceps'],
  };
  const NOT_MUSCLE = new Set(['кардио', 'осанка']);
  // для подписи: близкие названия — одним словом
  const SHOW_AS = { 'нижняя часть пресса': 'пресс', 'прямая мышца живота': 'пресс', 'мышцы кора': 'пресс', 'верх груди': 'грудные', 'плечи (дельты)': 'плечи', 'передние дельты': 'плечи' };
  // Силуэт 100×210: [область или '' для нейтральной части, фигура]. Правая половина — зеркало левой.
  const mirror = (shape) => shape.replace(/\{(-?[\d.]+)\}/g, (m, x) => String(100 - +x)).replace(/rotate\((-?[\d.]+) /, (m, a) => `rotate(${-a} `);
  const sym = (shape) => [shape.replace(/\{(-?[\d.]+)\}/g, '$1'), mirror(shape)];
  const BODY_BASE = [
    '<circle cx="50" cy="15" r="10"/>', '<rect x="45.5" y="23" width="9" height="9" rx="3"/>',
    '<path d="M31 33 Q50 28 69 33 L71 46 Q69 74 64 102 L66 115 L34 115 L36 102 Q31 74 29 46 Z"/>',
    ...sym('<rect x="{16}" y="74" width="9" height="30" rx="4.5" transform="rotate(8 {20.5} 89)"/>'),
    ...sym('<circle cx="{17.5}" cy="109" r="4.2"/>'),
    ...sym('<rect x="{38}" y="160" width="10" height="40" rx="5"/>'),
    ...sym('<ellipse cx="{42.5}" cy="203" rx="6" ry="3.2"/>'),
  ];
  const fixRect = (s) => s.replace(/<rect x="(-?[\d.]+)" y="([\d.]+)" width="([\d.]+)"/, (m, x, y, w) => (+x > 50 ? `<rect x="${+x - +w}" y="${y}" width="${w}"` : m));
  const BODY = {
    front: [
      ...sym('<ellipse cx="{30}" cy="40" rx="7.5" ry="7"/>').map((s) => ['delts', s]),
      ['chest', '<path d="M49 36 L38 36 Q33 39 34 47 Q36 55 44 55.5 Q49 55 49 51 Z"/>'],
      ['chest', '<path d="M51 36 L62 36 Q67 39 66 47 Q64 55 56 55.5 Q51 55 51 51 Z"/>'],
      ['abs', '<rect x="42.5" y="58" width="15" height="40" rx="6"/>'],
      ['', '<path class="mm-line" d="M43 68.5h14M43 78.5h14M43 88.5h14M50 59v38"/>'],
      ...sym('<rect x="{21}" y="45" width="10" height="28" rx="5" transform="rotate(8 {26} 59)"/>').map((s) => ['biceps', fixRect(s)]),
      ...sym('<rect x="{36}" y="114" width="13" height="46" rx="6.5" transform="rotate(3 {42.5} 137)"/>').map((s) => ['quads', fixRect(s)]),
    ],
    back: [
      ['traps', '<path d="M44 27 L56 27 L68 35 Q60 42 50 50 Q40 42 32 35 Z"/>'],
      ...sym('<ellipse cx="{30}" cy="40" rx="7.5" ry="7"/>').map((s) => ['rdelts', s]),
      ['lats', '<path d="M34 45 Q36 64 44 82 L47 75 L46 52 Z"/>'], ['lats', '<path d="M66 45 Q64 64 56 82 L53 75 L54 52 Z"/>'],
      ['midback', '<path d="M46.5 51 L53.5 51 L53.5 68 L46.5 68 Z"/>'],
      ['lowback', '<rect x="44.5" y="72" width="4.5" height="27" rx="2.2"/>'], ['lowback', '<rect x="51" y="72" width="4.5" height="27" rx="2.2"/>'],
      ...sym('<rect x="{21}" y="45" width="10" height="28" rx="5" transform="rotate(8 {26} 59)"/>').map((s) => ['triceps', fixRect(s)]),
      ...sym('<ellipse cx="{43}" cy="112" rx="8" ry="9"/>').map((s) => ['glutes', s]),
      ...sym('<rect x="{36}" y="122" width="13" height="38" rx="6.5" transform="rotate(3 {42.5} 141)"/>').map((s) => ['hams', fixRect(s)]),
      ...sym('<ellipse cx="{43}" cy="176" rx="5.6" ry="12"/>').map((s) => ['calves', s]),
    ],
  };
  function bodySvg(view, hi) {
    const parts = BODY[view].map(([r, s]) => (r ? s.replace(/^<(\w+)/, `<$1 class="mm-m${hi[r] === 1 ? ' on1' : hi[r] === 2 ? ' on2' : ''}"`) : s)).join('');
    return `<figure class="mm-fig"><svg viewBox="0 0 100 210" aria-hidden="true"><g class="mm-b">${BODY_BASE.map(fixRect).join('')}</g>${parts}</svg>
      <figcaption>${view === 'front' ? 'спереди' : 'сзади'}</figcaption></figure>`;
  }
  // Основные мышцы — первая в списке у каждого упражнения основной части; остальные и пресс — «помогают»
  function muscleMapHtml(S) {
    const hi = {}, main = [], help = [];
    const add = (name, lvl) => {
      (MUSCLE_REGIONS[name] || []).forEach((r) => { if (!hi[r] || lvl < hi[r]) hi[r] = lvl; });
      if (NOT_MUSCLE.has(name)) return;
      name = SHOW_AS[name] || name;
      if (lvl === 1 && !main.includes(name)) { main.push(name); const k = help.indexOf(name); if (k >= 0) help.splice(k, 1); }
      if (lvl === 2 && !main.includes(name) && !help.includes(name)) help.push(name);
    };
    S.ex.forEach((id) => { const m = (X.byId[id] || {}).muscles || []; m.forEach((n, k) => add(n, k === 0 ? 1 : 2)); });
    S.core.forEach((id) => ((X.byId[id] || {}).muscles || []).forEach((n) => add(n, 2)));
    if (!main.length && !help.length) return '';
    return `<div class="mm" aria-label="Работают сегодня: ${esc(main.concat(help).join(', '))}">
      <div class="mm-figs">${bodySvg('front', hi)}${bodySvg('back', hi)}</div>
      <div class="mm-text">
        <b>Сегодня работают</b>
        ${main.length ? `<div class="mm-row"><span class="mm-lbl"><i class="mm-k on1"></i>основные</span>${main.map((n) => `<span class="mm-pill on1">${esc(n)}</span>`).join('')}</div>` : ''}
        ${help.length ? `<div class="mm-row"><span class="mm-lbl"><i class="mm-k on2"></i>помогают</span>${help.map((n) => `<span class="mm-pill on2">${esc(n)}</span>`).join('')}</div>` : ''}
      </div>
    </div>`;
  }

  function hrZone(age) {
    const max = Math.round(208 - 0.7 * age);
    return [Math.round(max * 0.6), Math.round(max * 0.7), max];
  }

  function dayHtml(P) {
    const S = P.byDay[sel];
    const s = P.s;
    if (!S) {
      const next = P.days.find((d) => d > sel) ?? P.days[0];
      return `<section class="day-plan rest-plan">
        <div class="dp-head"><div><div class="eyebrow">${C.DAYS[sel]}</div><h2>😌 День отдыха</h2></div></div>
        <p class="muted">Мышцы растут и восстанавливаются именно в отдыхе. Чтобы худеть быстрее, просто больше двигайтесь:</p>
        <div class="rest-tips">
          <div><span>🚶</span><b>8–10 тыс. шагов</b><small>≈ 250–350 ккал без усталости</small></div>
          <div><span>🧘</span><b>Растяжка 10 минут</b><small>спина, бёдра, плечи</small></div>
          <div><span>💤</span><b>Сон 7–8 часов</b><small>меньше тяги к сладкому</small></div>
        </div>
        ${next != null && P.byDay[next] ? `<p class="hint">Следующая тренировка — ${C.DAYS[next].toLowerCase()}, ${esc(t.days[next])}: ${esc(P.byDay[next].tpl.title.toLowerCase())}.</p>` : ''}
      </section>`;
    }
    const [z1, z2] = hrZone(s.age);
    const p = S.parts;
    const cardioMin = S.key === 'cardio' ? Math.max(30, t.dur - p.core - p.warm) : p.cardio;
    const cx = X.byId[S.cardio];
    return `<section class="day-plan">
      <div class="dp-head">
        <div><div class="eyebrow">${C.DAYS[sel]} · ${C.fmtTime(S.start)}–${C.fmtTime(S.end)}</div><h2>${S.tpl.icon} ${esc(S.tpl.title)}</h2></div>
        <div class="dp-kcal"><b>≈ ${S.kcal.gross}</b><small>ккал за тренировку</small></div>
      </div>
      ${muscleMapHtml(S)}
      <div class="dp-step warm"><span>🔥</span><div><b>Разминка · ${p.warm} мин</b><small>Дорожка или эллипс в спокойном темпе, затем вращения в плечах, тазе, коленях.</small></div></div>
      ${S.ex.length ? `<h3 class="dp-h">Основная часть · ${S.ex.length} ${C.plural(S.ex.length, 'упражнение', 'упражнения', 'упражнений')}</h3>
      <div class="ex-grid">${S.ex.map((id, i) => exCard(id, i, sel, t.level)).join('')}</div>` : ''}
      <h3 class="dp-h">Пресс · ${p.core} мин</h3>
      <div class="ex-grid">${S.core.map((id) => exCard(id, null, null, t.level)).join('')}</div>
      <h3 class="dp-h">Кардио в конце · ${cardioMin} мин</h3>
      <div class="ex-grid one">
        <article class="ex-card wide">
          <button class="ex-fig" data-how="${cx.id}" aria-label="${esc(cx.name)}"><span data-fig="${cx.id}"></span></button>
          <div class="ex-body">
            <div class="ex-n">${esc(cx.name)}</div>
            <div class="ex-dose">${cardioMin} мин · пульс <b>${z1}–${z2}</b> уд/мин</div>
            <div class="ex-mus">Зона жиросжигания: можно говорить, но не петь. После силовых жир расходуется активнее.</div>
            <div class="ex-act"><button class="btn btn-sm" data-how="${cx.id}">Как делать</button><button class="btn btn-sm btn-ghost" data-cardio="${S.cardio === 'bike' ? 'treadmill' : 'bike'}">⇄ ${S.cardio === 'bike' ? 'Дорожка' : 'Велотренажёр'}</button></div>
          </div>
        </article>
      </div>
      <div class="dp-step cool"><span>🧘</span><div><b>Заминка · ${p.cool} мин</b><small>Растяжка мышц, которые работали сегодня. Пульс должен успокоиться.</small></div></div>
    </section>`;
  }

  function tipsHtml(P) {
    const [z1, z2, mx] = hrZone(P.s.age);
    return `<section class="tips-grid">
      <div class="tip"><span>📈</span><b>Прогрессия</b><p>Если во всех подходах получается верхняя граница повторов — в следующий раз добавьте 5% веса. Последние 2 повтора должны даваться тяжело, но без потери техники.</p></div>
      <div class="tip"><span>❤️</span><b>Пульс</b><p>Ваш максимум ≈ ${mx} уд/мин. Кардио для жиросжигания — ${z1}–${z2}. Отдых между подходами — пока дыхание не восстановится.</p></div>
      <div class="tip"><span>🍽</span><b>Питание в день тренировки</b><p>Перекус за 1–1,5 часа до зала, после — ужин с белком. Время приёмов пищи — на странице <a href="loss.html#schedule">«Похудение»</a>.</p></div>
    </section>
    <p class="footer">Тренируйтесь без боли: если что-то болит — остановитесь и уменьшите вес. При болезнях суставов, сердца и давления сначала посоветуйтесь с врачом.</p>`;
  }

  function render() {
    const P = plan();
    if (sel == null) sel = P.byDay[todayIdx] ? todayIdx : (P.days.find((d) => d >= todayIdx) ?? P.days[0] ?? todayIdx);
    $('#root').innerHTML = `
      <div class="page-head"><div><div class="eyebrow">Силовые + кардио под похудение</div><h1>Тренировки</h1>
        <p>Отметьте, в какие дни и во сколько ходите в зал, — план подстроится. Расход калорий сам попадает в норму на странице «Похудение», а время еды — в меню.</p></div></div>
      ${setupHtml(P)}
      ${P.days.length ? stripHtml(P) + dayHtml(P) : ''}
      ${tipsHtml(P)}`;
    $$('[data-fig]').forEach((el) => X.mount(el, el.dataset.fig));
  }

  // ---------- подсказка по упражнению ----------
  function openHow(id) {
    const ex = X.byId[id];
    const lvl = t.level;
    const ds = ex.kind === 'cardio' ? null : dose(ex, lvl);
    const alts = (ex.alt || []).map((a) => X.byId[a]).filter(Boolean);
    const body = C.openModal(`
      <div class="how-fig" data-fig-big="${id}"></div>
      <div class="eyebrow">${esc(X.GROUPS[ex.group] || '')}${ex.machine ? ' · тренажёр' : ''}</div>
      <h2>${esc(ex.name)}</h2>
      <div class="chips static">${ex.muscles.map((m) => `<span class="chip-s">${esc(m)}</span>`).join('')}</div>
      ${ds ? `<p class="how-dose">${doseTxt(ds)}</p>` : ''}
      ${ex.setup ? `<div class="how-setup">⚙️ ${esc(ex.setup)}</div>` : ''}
      <h3>Как делать</h3>
      <ol class="steps">${ex.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${ex.mistakes && ex.mistakes.length ? `<h3>Частые ошибки</h3><ul class="mistakes">${ex.mistakes.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
      ${alts.length ? `<h3>Если тренажёр занят</h3><div class="alt-row">${alts.map((a) => `<button class="alt" data-how="${a.id}"><span data-fig-mini="${a.id}"></span>${esc(a.name)}</button>`).join('')}</div>` : ''}`, 'how');
    X.mount($('[data-fig-big]', body), id);
    $$('[data-fig-mini]', body).forEach((el) => X.mount(el, el.dataset.figMini, { still: true }));
  }

  // ---------- замена упражнения ----------
  let swapCtx = null; // { key, base } — какое упражнение сейчас меняем
  function openSwap(key) {
    const [d, i] = key.split(':').map(Number);
    const P = plan();
    const S = P.byDay[d];
    if (!S) return;
    const cur = X.byId[S.ex[i]];
    const base = X.byId[S.tpl.ex[i]];
    const used = new Set(S.ex);
    const alts = new Set([].concat(cur.alt || [], base.alt || []));
    const pool = X.LIST.filter((x) => x.kind !== 'cardio' && x.group !== 'core' &&
      (x.id === cur.id || (!used.has(x.id) && (x.group === base.group || alts.has(x.id)))));
    swapCtx = { key, base: base.id };
    const body = C.openModal(`
      <h2>Заменить «${esc(cur.name)}»</h2>
      <p class="muted">Упражнения на ту же группу мышц:</p>
      <div class="swap-list">${pool.map((x) => `<button class="swap-opt ${x.id === cur.id ? 'cur' : ''}" data-pick="${x.id}"><span data-fig-mini="${x.id}"></span><b>${esc(x.name)}</b><small>${x.muscles.slice(0, 2).map(esc).join(' · ')}</small></button>`).join('')}</div>
      ${t.swaps[key] ? '<button class="link-btn go" data-reset>↺ Вернуть как было</button>' : ''}`);
    $$('[data-fig-mini]', body).forEach((el) => X.mount(el, el.dataset.figMini, { still: true }));
  }
  function applySwap(pick) {
    if (!swapCtx) return;
    const { key, base } = swapCtx;
    if (!pick || pick === base) delete t.swaps[key]; else t.swaps[key] = pick;
    swapCtx = null;
    C.saveTraining(t);
    C.closeModal();
    render();
    C.toast(pick && pick !== base ? 'Упражнение заменено' : 'Вернули исходное упражнение');
  }

  // ---------- события ----------
  function save(msg) { C.saveTraining(t); render(); if (msg) C.toast(msg); }
  $('#root').addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.day != null) {
      const d = +el.dataset.day;
      if (el.checked) t.days[d] = t.days[d] || '19:00'; else delete t.days[d];
      t.swaps = {}; // раскладка по дням поменялась — замены сбрасываем
      if (el.checked) sel = d;
      else if (sel === d) sel = null;
      return save();
    }
    if (el.dataset.time != null) { if (el.value) { t.days[+el.dataset.time] = el.value; save('Время сохранено'); } return; }
    if (el.name === 'dur') { t.dur = +el.value; return save(); }
    if (el.name === 'level') { t.level = el.value; return save(); }
    if (el.name === 'scheme') { t.scheme = el.value; t.swaps = {}; return save(); }
  });
  $('#root').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sel],[data-how],[data-swap],[data-cardio]');
    if (!b) return;
    if (b.dataset.sel != null) { sel = +b.dataset.sel; render(); return; }
    if (b.dataset.how) { openHow(b.dataset.how); return; }
    if (b.dataset.swap) { openSwap(b.dataset.swap); return; }
    // кардио можно сменить на этот день: храним как замену с ключом «день:cardio»
    if (b.dataset.cardio) { if (plan().byDay[sel]) { t.swaps[sel + ':cardio'] = b.dataset.cardio; save(); } }
  });
  // клики внутри модального окна: другое упражнение, выбор замены
  document.addEventListener('click', (e) => {
    const how = e.target.closest('#modal [data-how]');
    if (how) { e.stopPropagation(); openHow(how.dataset.how); return; }
    const pick = e.target.closest('#modal [data-pick]');
    if (pick) { e.stopPropagation(); applySwap(pick.dataset.pick); return; }
    if (e.target.closest('#modal [data-reset]')) { e.stopPropagation(); applySwap(null); }
  }, true);
  C.onExternalChange(() => { t = C.loadTraining(); render(); });

  render();
  if (firstVisit) C.toast('Предложили Пн, Ср и Пт в 19:00 — поменяйте под себя');
})();
