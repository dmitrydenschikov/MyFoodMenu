(function () {
  'use strict';
  const C = window.Core;
  const { $, $$, esc } = C;
  C.renderChrome('loss');

  const nf = (v, d = 0) => Number(v).toLocaleString('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d });
  const kg = (v) => nf(Math.round(v * 10) / 10, Math.round(v * 10) % 10 ? 1 : 0);
  const dateTxt = (dt) => dt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

  const GROUPS = [
    { title: 'Белок — в каждый приём', icon: '💪', note: 'сытость надолго, сохраняет мышцы', cls: 'g-protein', ids: ['chicken_fillet', 'fish_white', 'tvorog', 'eggs', 'kefir', 'beef'] },
    { title: 'Овощи — сколько хочется', icon: '🥦', note: 'объём почти без калорий', cls: 'g-veg', ids: ['cabbage', 'cucumber', 'tomato', 'zucchini', 'pepper', 'mushrooms'] },
    { title: 'Крупы и хлеб — в меру', icon: '🍚', note: 'порция — с кулак', cls: 'g-carb', ids: ['buckwheat', 'oats', 'lentils', 'rice', 'potato', 'bread'] },
    { title: 'Реже', icon: '⚠️', note: 'много калорий в маленьком объёме', cls: 'g-less', ids: ['sugar', 'butter', 'oil', 'sausages', 'baton', 'cheese'] },
  ];
  const SHORT = { fish_white: 'Минтай, хек', cabbage: 'Капуста', pepper: 'Перец', chicken_fillet: 'Куриное филе' };
  const SNACKS = [['🥛', 'Стакан кефира', 100], ['🍎', 'Яблоко', 80], ['🧀', 'Творог, 100 г', 120], ['🥚', 'Яйцо', 80], ['🥒', 'Огурец и помидор', 35]];

  // ---------- форма (рисуется один раз, чтобы не сбивать фокус при вводе) ----------
  function formHtml(s) {
    const chips = (name, list, cur) => `<div class="chips tight">${list.map((o) => `<label class="chip"><input type="radio" name="${name}" value="${o.v}" ${+cur === +o.v ? 'checked' : ''}><span>${o.label}<small>${o.hint}</small></span></label>`).join('')}</div>`;
    return `<section class="card">
      <h2 class="card-title">📏 Ваши данные</h2>
      <div class="row">
        <label class="field"><span>Пол</span><select id="sex"><option value="f" ${s.sex === 'f' ? 'selected' : ''}>Женский</option><option value="m" ${s.sex === 'm' ? 'selected' : ''}>Мужской</option></select></label>
        <label class="field"><span>Возраст</span><input type="number" id="age" min="14" max="99" inputmode="numeric" value="${s.age}"></label>
        <label class="field"><span>Рост, см</span><input type="number" id="height" min="120" max="230" inputmode="numeric" value="${s.height}"></label>
      </div>
      <div class="row">
        <label class="field"><span>Вес сейчас, кг</span><input type="number" id="weight" min="35" max="250" step="0.1" inputmode="decimal" value="${s.weight}"></label>
        <label class="field"><span>Цель, кг</span><input type="number" id="target" min="35" max="250" step="0.5" inputmode="decimal" value="${s.loss.target || ''}" placeholder="например, ${Math.round(s.weight * 0.9)}"></label>
      </div>
      <div class="lbl">Темп</div>${chips('pace', C.PACES, s.loss.pace)}
      <div class="lbl">Образ жизни без учёта тренировок</div>${chips('life', C.LIFESTYLE, s.loss.life)}
      <div class="row" style="margin-top:12px">
        <label class="field"><span>☀️ Подъём</span><input type="time" id="wake" value="${esc(s.loss.wake)}"></label>
        <label class="field"><span>😴 Отбой</span><input type="time" id="sleep" value="${esc(s.loss.sleep)}"></label>
      </div>
    </section>`;
  }

  // ---------- результат ----------
  function resultHtml(s, t, lp) {
    const tw = lp.tw;
    const mP = lp.protein * 4, mF = lp.fat * 9, mC = lp.carbs * 4, sum = mP + mF + mC || 1;
    const warn = [];
    if (lp.warn.includes('underweight')) warn.push(`ИМТ ${nf(lp.bmi, 1)} — ниже нормы. Худеть не нужно: план держит вес и помогает набрать мышцы.`);
    if (lp.warn.includes('goal-low')) warn.push(`Цель ниже здорового веса для вашего роста. Нижняя граница нормы — около ${kg(C.weightAtBmi(s, 18.5))} кг.`);
    if (lp.warn.includes('limited')) warn.push(`Чтобы не опускаться ниже безопасных ${nf(lp.floor)} ккал, темп снижен до ≈${nf(lp.pace, 2)} кг в неделю. Больше шагов и тренировок — и можно быстрее.`);
    const goalLine = lp.goal
      ? (lp.weeks ? `−${kg(lp.toLose)} кг к <b>${dateTxt(lp.date)}</b> · ${lp.weeks} ${C.plural(lp.weeks, 'неделя', 'недели', 'недель')}` : 'темп слишком мал, чтобы назвать срок')
      : 'укажите цель — посчитаем срок';
    const saved = C.loadMenu();
    let menuLine = '';
    if (saved && saved.ctx.s.kcalMode === 'plan') {
      const wk = C.weekStats(saved.ctx, saved.menu);
      menuLine = `<div class="lr-menu">Текущее меню: <b>${nf(wk.kcal)} ккал</b>, белок <b>${nf(wk.p)} г</b> из ${lp.protein}${wk.p < lp.protein - 8 ? ' — добавьте на перекус творог, кефир или яйца' : ' ✓'}.</div>`;
    }
    const plan = s.kcalMode === 'plan';
    return `<section class="card loss-result">
      <div class="lr-top">
        <div class="lr-kcal"><b>${nf(lp.target)}</b><span>ккал в день</span></div>
        <div class="lr-sub">Расход ≈ ${nf(lp.tdee)} ккал${lp.deficit ? ` · дефицит ${nf(lp.deficit)}` : ''}<br>≈ ${nf(lp.pace, 2)} кг в неделю · ${goalLine}</div>
      </div>
      <div class="macro-pills">
        <div class="mp p"><span>🍗</span><b>${lp.protein} г</b><small>белки</small></div>
        <div class="mp f"><span>🥑</span><b>${lp.fat} г</b><small>жиры</small></div>
        <div class="mp c"><span>🍚</span><b>${lp.carbs} г</b><small>углеводы</small></div>
      </div>
      <div class="macro-bar big"><i style="width:${mP / sum * 100}%"></i><i style="width:${mF / sum * 100}%"></i><i style="width:${mC / sum * 100}%"></i></div>
      <ul class="lr-facts">
        <li><span>🏋️</span><div>${tw.set && tw.sessions.length
          ? `${tw.sessions.length} ${C.plural(tw.sessions.length, 'тренировка', 'тренировки', 'тренировок')} ≈ ${nf(tw.gross)} ккал в неделю — уже учтено. <a href="training.html">План тренировок</a>`
          : `Тренировки не заданы. <a href="training.html">Настроить</a> — норма станет точнее и выше.`}</div></li>
        <li><span>💧</span><div>Вода — ${nf(lp.water, 1)} л в день${tw.sessions.length ? ', в день тренировки +0,5 л' : ''}</div></li>
        <li><span>🚶</span><div>8–10 тыс. шагов — самый лёгкий способ тратить больше</div></li>
      </ul>
      ${warn.map((w) => `<div class="alert warn">${esc(w)}</div>`).join('')}
      ${menuLine}
      <label class="switch"><input type="checkbox" id="usePlan" ${plan ? 'checked' : ''}> Считать меню по этому плану</label>
      <div class="lr-actions"><button class="btn btn-primary btn-lg" id="makeMenu">🍽 Составить меню под план →</button></div>
    </section>`;
  }

  // ---------- режим дня ----------
  // Сутки кругом: 0:00 сверху, по часовой. Сон и зал — дуги, приёмы пищи — точки,
  // «не едим» — серая дуга от последнего приёма до сна. В центре — окно еды.
  function ringSvg(sch) {
    const T = C.fmtTime;
    const cx = 100, cy = 100, R = 76;
    const pt = (m, r = R) => { const a = ((m % 1440) / 1440) * 2 * Math.PI - Math.PI / 2; return [(cx + r * Math.cos(a)).toFixed(2), (cy + r * Math.sin(a)).toFixed(2)]; };
    // дуга от from до to по часовой; концы чуть укорочены — между соседними дугами остаётся зазор
    const arc = (from, to, cls, label) => {
      let span = to - from; while (span <= 0) span += 1440;
      const a = from + 4, b = from + span - 4;
      if (b - a < 6) return '';
      const [x1, y1] = pt(a), [x2, y2] = pt(b);
      return `<path class="${cls}" d="M${x1} ${y1} A${R} ${R} 0 ${b - a > 720 ? 1 : 0} 1 ${x2} ${y2}"><title>${label}</title></path>`;
    };
    const meals = [[sch.meals.b, 'Завтрак'], [sch.meals.l, 'Обед'], [sch.meals.s, 'Перекус'], [sch.meals.d, 'Ужин']];
    if (sch.pre != null) meals.push([sch.pre, 'Перекус до зала']);
    meals.sort((a, b) => a[0] - b[0]);
    const first = meals[0][0], last = meals[meals.length - 1][0];
    const win = last - first;
    const winTxt = `${Math.floor(win / 60)} ч${win % 60 >= 5 ? ' ' + Math.round(win % 60 / 5) * 5 + ' мин' : ''}`;
    // «не едим» — как в списке: с последнего приёма по режиму (за 3 часа до сна), а после позднего ужина — через полчаса после него
    const stopFrom = sch.lateDinner ? last + 30 : Math.max(sch.last, last + 30);
    const ticks = [0, 6, 12, 18].map((h) => {
      const [x1, y1] = pt(h * 60, R - 11), [x2, y2] = pt(h * 60, R - 16), [tx, ty] = pt(h * 60, R - 26);
      return `<line class="rg-tick" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><text class="rg-hour" x="${tx}" y="${ty}" dy="0.35em">${h}</text>`;
    }).join('');
    const label = `Сон ${T(sch.sleep)}–${T(sch.wake)}; еда ${meals.map((m) => `${m[1].toLowerCase()} в ${T(m[0])}`).join(', ')}` +
      (sch.train ? `; зал ${T(sch.train.at)}–${T(sch.train.end)}` : '') + (sch.sleep > stopFrom ? `; после ${T(stopFrom)} не едим` : '');
    return `<figure class="ring">
      <svg viewBox="0 0 200 200" role="img" aria-label="${esc(label)}">
        <circle class="rg-track" cx="${cx}" cy="${cy}" r="${R}"/>
        ${arc(sch.sleep, sch.wake, 'rg-sleep', `Сон ${T(sch.sleep)}–${T(sch.wake)}`)}
        ${sch.sleep - stopFrom >= 20 ? arc(stopFrom, sch.sleep, 'rg-stop', `Не едим ${T(stopFrom)}–${T(sch.sleep)}`) : ''}
        ${sch.train ? arc(sch.train.at, sch.train.end, 'rg-train', `Тренировка ${T(sch.train.at)}–${T(sch.train.end)}`) : ''}
        ${ticks}
        ${meals.map(([m, n]) => { const [x, y] = pt(m); return `<circle class="rg-meal" cx="${x}" cy="${y}" r="6"><title>${n} ${T(m)}</title></circle>`; }).join('')}
        <text class="rg-big${winTxt.length > 5 ? ' long' : ''}" x="100" y="94">${winTxt}</text>
        <text class="rg-sub" x="100" y="112">окно еды</text>
        <text class="rg-sub" x="100" y="126">${T(first)}–${T(last)}</text>
      </svg>
      <figcaption class="ring-legend"><span><i class="rg-k-sleep"></i>сон</span><span><i class="rg-k-meal"></i>еда</span>${sch.train ? '<span><i class="rg-k-train"></i>зал</span>' : ''}<span><i class="rg-k-stop"></i>не едим</span></figcaption>
    </figure>`;
  }

  function timeline(sch, title, sub) {
    const T = C.fmtTime;
    const it = [];
    it.push([sch.wake, '☀️', 'Подъём', 'стакан воды']);
    if (sch.pre != null) it.push([sch.pre, '🍌', 'Лёгкий перекус', 'банан или кефир до тренировки']);
    it.push([sch.meals.b, '🥣', 'Завтрак', sch.notes.b === 'post' ? 'после тренировки: белок + крупа' : 'белок + крупа: омлет, творог, каша']);
    it.push([sch.meals.l, '🍲', 'Обед', sch.notes.l === 'post' ? 'после тренировки: самый плотный приём' : 'самый плотный приём дня']);
    it.push([sch.meals.s, '🍏', 'Перекус', sch.notes.s === 'pre' ? 'за 1–1,5 часа до зала: кефир, фрукт, хлебец' : 'до 150 ккал — по желанию']);
    if (sch.train) it.push([sch.train.at, '🏋️', 'Тренировка', `${T(sch.train.at)}–${T(sch.train.end)}`, 'train']);
    it.push([sch.meals.d, '🌙', 'Ужин', sch.notes.d === 'late' ? 'сразу после зала, лёгкий белковый: творог, рыба, курица с овощами — без каши' : sch.notes.d === 'post' ? 'после тренировки: белок + овощи' : 'лёгкий: белок + овощи']);
    if (!sch.lateDinner) it.push([sch.last, '🚫', `После ${T(sch.last)} — не едим`, 'только вода и чай без сахара', 'stop']);
    it.push([sch.sleep, '😴', 'Сон', '7–8 часов — меньше тяги к сладкому']);
    it.sort((a, b) => a[0] - b[0]);
    return `<div class="tl"><div class="tl-h"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>
      ${ringSvg(sch)}
      <ol>${it.map(([m, ic, name, note, cls]) => `<li class="${cls || ''}"><time>${T(m)}</time><span class="ic">${ic}</span><div><b>${esc(name)}</b><small>${esc(note)}</small></div></li>`).join('')}</ol></div>`;
  }
  function scheduleHtml(s, t) {
    const tw = C.trainingWeek(s, t);
    const days = tw.sessions.map((x) => x.day);
    const rest = [0, 1, 2, 3, 4, 5, 6].find((d) => !days.includes(d));
    let html = '';
    if (days.length) {
      const d0 = days[0];
      html += timeline(C.daySchedule(s, d0, t), 'В день тренировки', days.map((d) => C.DAYS_SHORT[d]).join(', ') + ' · ' + t.days[d0]);
    }
    html += timeline(C.daySchedule(s, rest != null ? rest : 6, t), days.length ? 'В день отдыха' : 'Обычный день', '');
    return `<section class="card" id="schedule"><h2 class="card-title">🕒 Когда есть</h2>
      <p class="hint">Последний приём — за 3 часа до сна. Время приёмов пищи видно и в меню, когда оно составлено по плану.</p>
      <div class="tl-grid">${html}</div></section>`;
  }

  // ---------- тарелка и продукты ----------
  function plateHtml() {
    return `<section class="card plate-card"><h2 class="card-title">🍽 Тарелка для похудения</h2>
      <div class="plate-wrap">
        <svg viewBox="0 0 160 160" class="plate" role="img" aria-label="Половина тарелки — овощи, четверть — белок, четверть — крупы">
          <circle cx="80" cy="80" r="76" class="pl-rim"/>
          <path d="M80 80 L80 14 A66 66 0 0 1 80 146 Z" class="pl-veg"/>
          <path d="M80 80 L80 146 A66 66 0 0 1 14 80 Z" class="pl-carb"/>
          <path d="M80 80 L14 80 A66 66 0 0 1 80 14 Z" class="pl-prot"/>
          <text class="t-veg" x="112" y="88" font-size="24" text-anchor="middle">🥦</text>
          <text class="t-carb" x="50" y="116" font-size="20" text-anchor="middle">🍚</text>
          <text class="t-prot" x="50" y="60" font-size="20" text-anchor="middle">🍗</text>
        </svg>
        <ul class="plate-legend">
          <li><i class="pl-veg"></i><b>½ — овощи</b><small>свежие, тушёные, суп</small></li>
          <li><i class="pl-prot"></i><b>¼ — белок</b><small>порция с ладонь</small></li>
          <li><i class="pl-carb"></i><b>¼ — крупы, картофель</b><small>порция с кулак</small></li>
        </ul>
      </div>
      <div class="snacks"><div class="lbl">Перекусы до 150 ккал</div>${SNACKS.map(([e, n, k]) => `<span class="snack">${e} ${esc(n)} <small>≈${k}</small></span>`).join('')}</div>
    </section>`;
  }
  function productsHtml() {
    return `<section class="card"><h2 class="card-title">🛒 Что есть чаще, а что реже</h2>
      ${GROUPS.map((g) => `<div class="pg ${g.cls}"><div class="pg-h"><span>${g.icon}</span><b>${g.title}</b><small>${g.note}</small></div>
        <div class="pg-tiles">${g.ids.map((id) => C.P[id]).filter(Boolean).map((p) => `<div class="pt"><span class="pe">${p.emoji}</span><b>${esc(SHORT[p.id] || C.shortName(p))}</b><small>${Math.round(p.kcal)} ккал · Б ${nf(p.p, p.p < 10 ? 1 : 0)}</small></div>`).join('')}</div></div>`).join('')}
      <p class="hint">ккал и белок — на 100 г.</p></section>`;
  }

  // ---------- дневник веса ----------
  function chartSvg(log, s, lp) {
    if (!log.length) return '<div class="chart-empty">Запишите вес — здесь появится график и линия плана.</div>';
    const W = 640, H = 200, padL = 36, padR = 12, padT = 12, padB = 26;
    const t0 = new Date(log[0].d).getTime();
    const lastT = new Date(log[log.length - 1].d).getTime();
    const tEnd = Math.max(lastT + 14 * 864e5, t0 + 56 * 864e5);
    const pace = lp.pace || 0;
    const planAt = (tm) => log[0].w - pace * (tm - t0) / (7 * 864e5);
    const goal = lp.goal;
    let ys = log.map((x) => x.w).concat([planAt(tEnd)]);
    if (goal) ys.push(goal);
    const yMin = Math.floor(Math.min(...ys) - 1), yMax = Math.ceil(Math.max(...ys) + 1);
    const X = (tm) => padL + (tm - t0) / (tEnd - t0) * (W - padL - padR);
    const Y = (w) => padT + (yMax - w) / (yMax - yMin || 1) * (H - padT - padB);
    let g = '';
    const step = Math.max(1, Math.round((yMax - yMin) / 4));
    for (let w = yMin; w <= yMax; w += step) g += `<line class="ch-grid" x1="${padL}" x2="${W - padR}" y1="${Y(w)}" y2="${Y(w)}"/><text class="ch-ax" x="${padL - 6}" y="${Y(w) + 4}" text-anchor="end">${w}</text>`;
    const fmtD = (tm) => new Date(tm).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    g += `<text class="ch-ax" x="${padL}" y="${H - 6}">${fmtD(t0)}</text><text class="ch-ax" x="${W - padR}" y="${H - 6}" text-anchor="end">${fmtD(tEnd)}</text>`;
    if (goal && goal >= yMin) g += `<line class="ch-goal" x1="${padL}" x2="${W - padR}" y1="${Y(goal)}" y2="${Y(goal)}"/><text class="ch-ax goal" x="${W - padR}" y="${Y(goal) - 5}" text-anchor="end">цель ${kg(goal)}</text>`;
    if (pace > 0) g += `<line class="ch-plan" x1="${X(t0)}" y1="${Y(log[0].w)}" x2="${X(tEnd)}" y2="${Y(Math.max(planAt(tEnd), goal || -Infinity))}"/>`;
    const pts = log.map((x) => [X(new Date(x.d).getTime()), Y(x.w)]);
    g += `<polyline class="ch-line" points="${pts.map((p) => p.join(',')).join(' ')}"/>` + pts.map((p) => `<circle class="ch-dot" cx="${p[0]}" cy="${p[1]}" r="4"/>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="График веса">${g}</svg>`;
  }
  function progressHtml(s, lp) {
    const log = C.loadWeights();
    const first = log[0], last = log[log.length - 1];
    const diff = first && last && log.length > 1 ? last.w - first.w : 0;
    const fmtD = (d) => new Date(d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    return `<section class="card" id="progress"><h2 class="card-title">📉 Прогресс</h2>
      <div class="wlog">
        <label class="field"><span>Дата</span><input type="date" id="wDate" value="${C.isoDay()}" max="${C.isoDay()}"></label>
        <label class="field"><span>Вес, кг</span><input type="number" id="wVal" step="0.1" min="30" max="300" inputmode="decimal" value="${last ? last.w : s.weight}"></label>
        <button class="btn btn-primary" id="wAdd">Записать</button>
      </div>
      ${log.length > 1 ? `<p class="wsum">${diff <= 0 ? '📉' : '📈'} <b>${diff <= 0 ? '−' : '+'}${kg(Math.abs(diff))} кг</b> с ${fmtD(first.d)}${lp.goal ? ` · до цели ${kg(Math.max(0, last.w - lp.goal))} кг` : ''}</p>` : ''}
      ${chartSvg(log, s, lp)}
      ${log.length ? `<div class="wlist">${log.slice(-6).reverse().map((x) => `<span>${fmtD(x.d)} — <b>${kg(x.w)}</b><button class="x" data-del="${x.d}" aria-label="Удалить запись">×</button></span>`).join('')}</div>` : ''}
      <p class="hint">Взвешивайтесь утром натощак 1–2 раза в неделю: вес за день колеблется на 0,5–1 кг. Последняя запись становится вашим текущим весом во всех расчётах.</p>
    </section>`;
  }

  // ---------- сборка ----------
  function renderAll() {
    const s = C.loadSettings();
    $('#root').innerHTML = `
      <div class="page-head"><div><div class="eyebrow">План похудения</div><h1>Худеем без голода</h1>
        <p>Норма калорий, белки-жиры-углеводы и время еды считаются по вашим данным и тренировкам. План сразу работает в меню и списке покупок.</p></div></div>
      <div class="loss-grid">${formHtml(s)}<div id="result"></div></div>
      <div id="schedule-box"></div>
      <div class="loss-grid">${plateHtml()}${productsHtml()}</div>
      <div id="progress-box"></div>
      <p class="footer">Это общие рекомендации, а не медицинская консультация. При хронических заболеваниях, беременности и кормлении грудью план питания стоит обсудить с врачом.</p>`;
    renderResults();
  }
  function renderResults() {
    const s = C.loadSettings();
    const t = C.loadTraining();
    const lp = C.lossPlan(s, t);
    $('#result').innerHTML = resultHtml(s, t, lp);
    $('#schedule-box').innerHTML = scheduleHtml(s, t);
    $('#progress-box').innerHTML = progressHtml(s, lp);
  }

  // ---------- изменения ----------
  function update(fn) {
    const s = C.loadSettings();
    fn(s);
    C.saveSettings(s);
    C.updatePill();
    renderResults();
  }
  const num = (v) => parseFloat(String(v).replace(',', '.'));
  $('#root').addEventListener('input', (e) => {
    const el = e.target, v = num(el.value);
    if (el.id === 'age' && v >= 14 && v <= 99) update((s) => { s.age = Math.round(v); });
    if (el.id === 'height' && v >= 120 && v <= 230) update((s) => { s.height = Math.round(v); });
    if (el.id === 'weight' && v >= 35 && v <= 250) update((s) => { s.weight = Math.round(v * 10) / 10; });
    if (el.id === 'target') update((s) => { s.loss.target = v >= 35 && v <= 250 ? Math.round(v * 10) / 10 : 0; });
  });
  $('#root').addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'sex') update((s) => { s.sex = el.value; });
    if (el.name === 'pace') update((s) => { s.loss.pace = +el.value; });
    if (el.name === 'life') update((s) => { s.loss.life = +el.value; });
    if (el.id === 'wake' && el.value) update((s) => { s.loss.wake = el.value; });
    if (el.id === 'sleep' && el.value) update((s) => { s.loss.sleep = el.value; });
    if (el.id === 'usePlan') {
      update((s) => { s.kcalMode = el.checked ? 'plan' : 'calc'; });
      C.toast(el.checked ? 'Меню будет считаться по плану похудения' : 'Меню считается по параметрам планировщика');
    }
  });
  $('#root').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'makeMenu') {
      const s = C.loadSettings();
      s.kcalMode = 'plan';
      if (!s.meals.length) s.meals = ['b', 'l', 'd'];
      C.saveSettings(s);
      b.disabled = true; b.innerHTML = '<span class="spinner"></span> Подбираем блюда…';
      setTimeout(() => {
        const res = C.generateMenu(s);
        if (res.error) { C.toast(res.error); b.disabled = false; b.textContent = '🍽 Составить меню под план →'; return; }
        location.href = 'menu.html';
      }, 30);
    }
    if (b.id === 'wAdd') {
      const d = $('#wDate').value || C.isoDay();
      const w = num($('#wVal').value);
      if (!(w >= 30 && w <= 300)) { C.toast('Введите вес от 30 до 300 кг'); return; }
      C.logWeight(d, w);
      const s = C.loadSettings();
      const wi = $('#weight'); if (wi && document.activeElement !== wi) wi.value = s.weight;
      renderResults();
      C.updatePill();
      C.toast('Вес записан');
    }
    if (b.dataset.del) {
      C.logWeight(b.dataset.del, 0);
      renderResults();
      C.toast('Запись удалена');
    }
  });
  C.onExternalChange(() => renderAll());
  renderAll();
  if (location.hash === '#schedule' || location.hash === '#progress') { const el = $(location.hash); if (el) el.scrollIntoView({ block: 'start' }); }
})();
