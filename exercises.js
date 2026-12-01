// ============================================================
//  exercises.js — упражнения и их анимации.
//  Человечек-пиктограмма рисуется в SVG (вид сбоку, лицом вправо) и
//  двигается между ключевыми позами. Поза задаётся углами частей тела
//  (в градусах: 0 — вправо, 90 — вниз, -90 — вверх) или точками суставов.
// ============================================================
(function (root) {
  'use strict';

  const L = { torso: 38, neck: 4, headR: 7.5, upper: 21, fore: 19, thigh: 28, shin: 27, foot: 10 };
  const RAD = Math.PI / 180;
  const at = (p, a, len) => [p[0] + Math.cos(a * RAD) * len, p[1] + Math.sin(a * RAD) * len];
  const angleOf = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD;
  // Две кости между точками a и b; bend = 1 или -1 — в какую сторону сгибается сустав
  function ik(a, b, l1, l2, bend) {
    let dx = b[0] - a[0], dy = b[1] - a[1];
    let d = Math.hypot(dx, dy);
    const max = l1 + l2 - 0.01;
    if (d > max) { dx *= max / d; dy *= max / d; d = max; }
    const base = Math.atan2(dy, dx);
    const c = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d || 1)));
    const th = base + (bend || 1) * Math.acos(c);
    return { mid: [a[0] + Math.cos(th) * l1, a[1] + Math.sin(th) * l1], end: [a[0] + dx, a[1] + dy] };
  }

  // ---------- расчёт скелета по позе ----------
  function solve(p, anchor, anchorAt) {
    const hip = p.hip ? p.hip.slice() : [100, 85];
    const torso = p.torso != null ? p.torso : -90;
    const sh = at(hip, torso, L.torso);
    const hd = at(sh, torso + (p.neck || 0), L.neck + L.headR + 1);
    function leg(sfx) {
      const T = p['thigh' + sfx], S = p['shin' + sfx], A = p['an' + sfx], F = p['foot' + sfx];
      if (T == null && A == null) return null;
      let kn, an;
      if (A) { const r = ik(hip, A, L.thigh, L.shin, p['kb' + sfx] || -1); kn = r.mid; an = r.end; }
      else { kn = at(hip, T, L.thigh); an = at(kn, S != null ? S : 90, L.shin); }
      const shinA = angleOf(kn, an);
      const toe = at(an, F != null ? F : shinA - 90, L.foot);
      return { kn, an, toe };
    }
    const legs = { n: leg(''), f: leg('2') };
    const pts = { hip, sh, hd, legs };
    // руки по углам считаем до привязки, руки по точкам — после
    function armAngles(sfx) {
      const A = p['arm' + sfx], AR = p['armR' + sfx], Fo = p['fore' + sfx], FR = p['foreR' + sfx];
      if (A == null && AR == null) return null;
      const a1 = A != null ? A : torso + AR;
      const el = at(sh, a1, L.upper);
      const a2 = Fo != null ? Fo : FR != null ? torso + FR : a1;
      return { el, wr: at(el, a2, L.fore) };
    }
    const arms = { n: armAngles(''), f: armAngles('2') };
    // привязка: какая точка тела стоит на месте (стопа, носок, локоть, плечо)
    if (anchor && anchorAt) {
      let ref = null;
      if (anchor === 'an') ref = legs.n && legs.n.an;
      if (anchor === 'toe') ref = legs.n && legs.n.toe;
      if (anchor === 'sh') ref = sh;
      if (anchor === 'el') ref = arms.n && arms.n.el;
      if (ref) {
        const dx = anchorAt[0] - ref[0], dy = anchorAt[1] - ref[1];
        const mv = (q) => { if (q) { q[0] += dx; q[1] += dy; } };
        [hip, sh, hd].forEach(mv);
        ['n', 'f'].forEach((k) => { if (legs[k]) { mv(legs[k].kn); mv(legs[k].an); mv(legs[k].toe); } if (arms[k]) { mv(arms[k].el); mv(arms[k].wr); } });
      }
    }
    function armPoints(sfx, prev) {
      const E = p['el' + sfx], W = p['wr' + sfx];
      if (E && W) return { el: E.slice(), wr: W.slice() };
      if (W) { const r = ik(sh, W, L.upper, L.fore, p['eb' + sfx] || 1); return { el: r.mid, wr: r.end }; }
      return prev;
    }
    pts.arms = { n: armPoints('', arms.n), f: armPoints('2', arms.f) };
    return pts;
  }

  // ---------- позы во времени ----------
  const lerpA = (a, b, t) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;
  function lerpPose(A, B, t) {
    const o = {};
    Object.keys(A).forEach((k) => {
      const a = A[k], b = B[k] != null ? B[k] : a;
      if (Array.isArray(a)) o[k] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      else if (typeof a === 'number') o[k] = /^(kb|eb)/.test(k) ? a : lerpA(a, b, t);
    });
    Object.keys(B).forEach((k) => { if (o[k] == null) o[k] = B[k]; });
    return o;
  }
  function poseAt(ex, phase) {
    if (ex.fn) return ex.fn(phase);
    const P = ex.poses;
    if (ex.cycle) {
      const x = phase * P.length, i = Math.floor(x) % P.length, f = x - Math.floor(x);
      const e = (1 - Math.cos(f * Math.PI)) / 2;
      return lerpPose(P[i], P[(i + 1) % P.length], e);
    }
    const e = (1 - Math.cos(phase * 2 * Math.PI)) / 2; // 0 → 1 → 0
    return lerpPose(P[0], Object.assign({}, P[0], P[1]), e);
  }
  const easeOf = (ex, phase) => (ex.cycle || ex.fn ? phase : (1 - Math.cos(phase * 2 * Math.PI)) / 2);

  // ---------- рисование ----------
  const f1 = (v) => Math.round(v * 10) / 10;
  const P2 = (q) => f1(q[0]) + ' ' + f1(q[1]);
  const path = (...pts) => 'M' + pts.filter(Boolean).map(P2).join('L');
  function dumbbell(c, vertical) {
    const [x, y] = c;
    return vertical
      ? `<rect class="wt" x="${f1(x - 5)}" y="${f1(y - 9)}" width="10" height="5" rx="1.5"/><rect class="wt" x="${f1(x - 5)}" y="${f1(y + 4)}" width="10" height="5" rx="1.5"/><line class="gl" x1="${f1(x)}" y1="${f1(y - 5)}" x2="${f1(x)}" y2="${f1(y + 5)}"/>`
      : `<circle class="wt" cx="${f1(x)}" cy="${f1(y)}" r="6"/><circle class="gh" cx="${f1(x)}" cy="${f1(y)}" r="2"/>`;
  }
  function dynamic(ex, sk, e) {
    const N = sk.legs.n, A = sk.arms.n, out = { back: '', front: '' };
    (ex.dyn || []).forEach((d) => {
      let s = '';
      const wr = A && A.wr;
      if (d.t === 'cable' && wr) s = `<line class="cable" x1="${d.from[0]}" y1="${d.from[1]}" x2="${f1(wr[0])}" y2="${f1(wr[1])}"/>`;
      if (d.t === 'bar' && wr) s = `<line class="bar" x1="${f1(wr[0] - 10)}" y1="${f1(wr[1])}" x2="${f1(wr[0] + 10)}" y2="${f1(wr[1])}"/>`;
      if (d.t === 'handle' && wr) s = `<line class="bar" x1="${f1(wr[0])}" y1="${f1(wr[1] - 5)}" x2="${f1(wr[0])}" y2="${f1(wr[1] + 5)}"/>`;
      if (d.t === 'db' && wr) s = dumbbell(wr, d.v);
      if (d.t === 'db2' && sk.arms.f) s = dumbbell(sk.arms.f.wr, d.v);
      if (d.t === 'stack') { const y = d.y - d.travel * e; s = `<line class="cable" x1="${d.x + d.w / 2}" y1="${d.top}" x2="${d.x + d.w / 2}" y2="${f1(y)}"/><rect class="wt" x="${d.x}" y="${f1(y)}" width="${d.w}" height="${d.h}" rx="2"/>`; }
      if (d.t === 'lever' && wr) s = `<line class="gl" x1="${d.from[0]}" y1="${d.from[1]}" x2="${f1(wr[0])}" y2="${f1(wr[1])}"/>`;
      if (d.t === 'pad' && N) {
        const sa = angleOf(N.kn, N.an);
        const c = at(at(N.kn, sa, L.shin * 0.82), sa + d.side, 5.5);
        s = `<line class="gl" x1="${f1(N.kn[0])}" y1="${f1(N.kn[1])}" x2="${f1(c[0])}" y2="${f1(c[1])}"/><circle class="pad" cx="${f1(c[0])}" cy="${f1(c[1])}" r="5.5"/>`;
      }
      if (d.t === 'platform' && N) {
        // платформа вдоль подошвы, за ней — каретка с блинами (с дальней от человека стороны)
        const fa = angleOf(N.an, N.toe), a1 = at(N.an, fa + 180, 6), a2 = at(N.toe, fa, 8);
        const m = [(a1[0] + a2[0]) / 2, (a1[1] + a2[1]) / 2], plate = at(m, fa + 90, 12);
        s = `<line class="gl" x1="${f1(m[0])}" y1="${f1(m[1])}" x2="${f1(plate[0])}" y2="${f1(plate[1])}"/><circle class="wt" cx="${f1(plate[0])}" cy="${f1(plate[1])}" r="8"/><line class="plat" x1="${f1(a1[0])}" y1="${f1(a1[1])}" x2="${f1(a2[0])}" y2="${f1(a2[1])}"/>`;
      }
      if (d.t === 'kneepad' && N) { // платформа гравитрона под коленями, едет вместе с человеком
        const k = N.kn;
        s = `<line class="gl" x1="${d.x}" y1="${f1(k[1] + 8)}" x2="${d.x}" y2="140"/><rect class="gear" x="${f1(k[0] - 24)}" y="${f1(k[1] + 4)}" width="34" height="6" rx="3"/>`;
      }
      if (d.t === 'disc') { const c = [sk.hip[0] + d.off[0], sk.hip[1] + d.off[1]]; s = `<rect class="wt" x="${f1(c[0] - 9)}" y="${f1(c[1] - 3)}" width="18" height="6" rx="2"/>`; }
      if (d.t === 'crank' && N) {
        const f = sk.legs.f;
        s = (f ? `<line class="gl far-g" x1="${d.c[0]}" y1="${d.c[1]}" x2="${f1(f.an[0])}" y2="${f1(f.an[1])}"/>` : '') +
          `<circle class="gear" cx="${d.c[0]}" cy="${d.c[1]}" r="4"/><line class="gl" x1="${d.c[0]}" y1="${d.c[1]}" x2="${f1(N.an[0])}" y2="${f1(N.an[1])}"/>`;
      }
      if (d.t === 'belt') { s = `<line class="belt" x1="${d.x1}" y1="${d.y}" x2="${d.x2}" y2="${d.y}" stroke-dashoffset="${f1(-e * 24)}"/>`; }
      out[d.front ? 'front' : 'back'] += s;
    });
    return out;
  }
  function frameSvg(ex, phase) {
    const pose = poseAt(ex, phase);
    const sk = solve(pose, ex.anchor, ex.at);
    const e = easeOf(ex, phase);
    const dyn = dynamic(ex, sk, e);
    const N = sk.legs.n, F = sk.legs.f, A = sk.arms.n, B = sk.arms.f;
    const far = (F ? `<path class="bd far" d="${path(sk.hip, F.kn, F.an, F.toe)}"/>` : '') + (B ? `<path class="bd far" d="${path(sk.sh, B.el, B.wr)}"/>` : '');
    const body = (N ? `<path class="bd" d="${path(sk.hip, N.kn, N.an, N.toe)}"/>` : '') +
      `<path class="bd torso" d="${path(sk.hip, sk.sh)}"/>` +
      `<circle class="head" cx="${f1(sk.hd[0])}" cy="${f1(sk.hd[1])}" r="${L.headR}"/>` +
      (A ? `<path class="bd" d="${path(sk.sh, A.el, A.wr)}"/>` : '');
    return `<line class="ground" x1="6" y1="140.5" x2="194" y2="140.5"/>${ex.back || ''}${dyn.back}${far}${body}${dyn.front}${ex.front || ''}`;
  }

  // ---------- оборудование (статичное) ----------
  const G = {
    seat: (x1, x2, y) => `<line class="gp" x1="${x1}" y1="${y}" x2="${x2}" y2="${y}"/><line class="gl" x1="${(x1 + x2) / 2}" y1="${y + 3}" x2="${(x1 + x2) / 2}" y2="140"/>`,
    back: (x1, y1, x2, y2) => `<line class="gp" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`,
    bench: (x1, x2, y) => `<rect class="gear" x="${x1}" y="${y}" width="${x2 - x1}" height="6" rx="3"/><line class="gl" x1="${x1 + 6}" y1="${y + 6}" x2="${x1 + 6}" y2="140"/><line class="gl" x1="${x2 - 6}" y1="${y + 6}" x2="${x2 - 6}" y2="140"/>`,
    post: (x, y1, y2) => `<line class="gl" x1="${x}" y1="${y1}" x2="${x}" y2="${y2}"/>`,
    line: (x1, y1, x2, y2) => `<line class="gl" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`,
    pulley: (x, y) => `<circle class="gear" cx="${x}" cy="${y}" r="3.5"/>`,
    mat: (x1, x2) => `<rect class="mat" x="${x1}" y="137" width="${x2 - x1}" height="3.5" rx="1.5"/>`,
    padR: (x, y, w, h) => `<rect class="pad" x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>`,
  };

  // ============================================================
  //  Упражнения
  //  kind: compound — базовое, isolation — изолирующее, hold — удержание,
  //        reps — пресс на повторы, cardio — кардио
  // ============================================================
  const LIST = [
    // ---------------- ноги и ягодицы ----------------
    {
      id: 'leg_press', name: 'Жим ногами', group: 'legs', kind: 'compound', machine: true,
      muscles: ['квадрицепсы', 'ягодицы', 'задняя поверхность бедра'],
      setup: 'Спинка — так, чтобы внизу колени сгибались примерно до 90°. Стопы на ширине плеч в середине платформы.',
      steps: ['Снимите платформу с упоров, ноги почти прямые — но не «в замок».', 'На вдохе медленно опускайте платформу, пока колени не согнутся примерно до прямого угла.', 'На выдохе выжмите платформу пятками, поясница прижата к спинке.'],
      mistakes: ['Колени сводятся внутрь — держите их над стопами.', 'Колени выпрямляются до щелчка в верхней точке.'],
      alt: ['goblet_squat', 'lunge'], tempo: 3.4,
      poses: [
        { hip: [80, 104], torso: -145, neck: 18, arm: 52, fore: 14, an: [102, 82], kb: -1, foot: -135 },
        { an: [118, 66] },
      ],
      back: G.back(78, 112, 40, 86) + G.line(68, 116, 68, 140) + G.line(40, 140, 175, 140) + G.line(104, 104, 168, 40) + G.line(150, 58, 150, 140),
      dyn: [{ t: 'platform', front: true }],
    },
    {
      id: 'goblet_squat', name: 'Приседания с гантелью (гоблет)', group: 'legs', kind: 'compound',
      muscles: ['квадрицепсы', 'ягодицы', 'мышцы кора'],
      steps: ['Держите гантель вертикально у груди, стопы чуть шире плеч, носки слегка врозь.', 'Отводя таз назад, опуститесь до параллели бёдер с полом. Спина прямая, грудь вперёд.', 'Встаньте, толкаясь всей стопой.'],
      mistakes: ['Пятки отрываются от пола.', 'Спина округляется внизу.'],
      alt: ['leg_press', 'lunge'], tempo: 3.2, anchor: 'an', at: [100, 140],
      poses: [
        { torso: -90, arm: 70, fore: -72, thigh: 90, shin: 90, foot: 0 },
        { torso: -58, neck: -18, arm: 76, fore: -46, thigh: 12, shin: 112 },
      ],
      dyn: [{ t: 'db', v: true, front: true }],
    },
    {
      id: 'leg_ext', name: 'Разгибание ног в тренажёре', group: 'legs', kind: 'isolation', machine: true,
      muscles: ['квадрицепсы'],
      setup: 'Ось тренажёра — напротив колена, валик — над голеностопом.',
      steps: ['Сядьте плотно, держитесь за ручки.', 'Разогните ноги почти до прямых и задержитесь на секунду.', 'Медленно опустите — 2–3 секунды.'],
      mistakes: ['Рывки и отрыв таза от сиденья.'],
      alt: ['goblet_squat', 'leg_press'], tempo: 3,
      poses: [
        { hip: [86, 102], torso: -97, arm: 100, fore: 40, thigh: -4, shin: 88 },
        { thigh: -6, shin: -8 },
      ],
      back: G.back(80, 106, 73, 62) + G.seat(66, 112, 107),
      dyn: [{ t: 'pad', side: -90, front: true }],
    },
    {
      id: 'leg_curl', name: 'Сгибание ног сидя', group: 'legs', kind: 'isolation', machine: true,
      muscles: ['задняя поверхность бедра'],
      setup: 'Ось — напротив колена, нижний валик — сзади над пяткой, верхний плотно прижимает бёдра.',
      steps: ['Сядьте, прижмите бёдра верхним валиком.', 'Согните ноги, подтягивая валик под сиденье, задержитесь на секунду.', 'Медленно вернитесь, не бросая вес.'],
      mistakes: ['Бёдра отрываются от сиденья.'],
      alt: ['rdl', 'glute_bridge'], tempo: 3,
      poses: [
        { hip: [86, 102], torso: -100, arm: 100, fore: 40, thigh: -4, shin: -6 },
        { shin: 96 },
      ],
      back: G.back(80, 106, 72, 62) + G.seat(66, 112, 107),
      front: G.padR(100, 88, 16, 6),
      dyn: [{ t: 'pad', side: 90, front: true }],
    },
    {
      id: 'glute_bridge', name: 'Ягодичный мостик', group: 'legs', kind: 'compound',
      muscles: ['ягодицы', 'задняя поверхность бедра'],
      steps: ['Лягте на спину, стопы на ширине бёдер, колени согнуты. Можно положить на таз блин или гантель.', 'Поднимите таз, сжимая ягодицы, до прямой линии «плечи — колени».', 'Задержитесь на 1–2 секунды и плавно опустите.'],
      mistakes: ['Прогиб в пояснице вместо работы ягодиц.'],
      alt: ['rdl', 'leg_curl'], tempo: 3,
      poses: [
        { hip: [98, 132], torso: 180, neck: 0, arm: 2, fore: 0, an: [122, 138], kb: -1, foot: 0 },
        { hip: [97, 120], torso: 161.5, neck: 18.5 },
      ],
      back: G.mat(30, 150),
      dyn: [{ t: 'disc', off: [0, -9], front: true }],
    },
    {
      id: 'rdl', name: 'Румынская тяга с гантелями', group: 'legs', kind: 'compound',
      muscles: ['задняя поверхность бедра', 'ягодицы', 'разгибатели спины'],
      steps: ['Встаньте прямо, гантели перед бёдрами, колени чуть согнуты.', 'Отводите таз назад и наклоняйтесь с прямой спиной, гантели скользят вдоль ног.', 'Опуститесь до середины голени или пока не почувствуете растяжение сзади бедра, затем вернитесь, подавая таз вперёд.'],
      mistakes: ['Округлённая спина.', 'Приседание вместо наклона.'],
      alt: ['glute_bridge', 'back_ext'], tempo: 3.4, anchor: 'an', at: [100, 140],
      poses: [
        { torso: -90, arm: 92, fore: 90, thigh: 90, shin: 90, foot: 0 },
        { torso: -20, neck: -14, arm: 92, fore: 90, thigh: 65, shin: 100 },
      ],
      dyn: [{ t: 'db', front: true }],
    },
    {
      id: 'lunge', name: 'Выпады на месте с гантелями', group: 'legs', kind: 'compound',
      muscles: ['квадрицепсы', 'ягодицы'],
      steps: ['Сделайте шаг вперёд, корпус прямо, гантели в опущенных руках.', 'Опуститесь, пока заднее колено почти не коснётся пола.', 'Поднимитесь, толкаясь пяткой передней ноги. Сделайте все повторы и смените ногу.'],
      mistakes: ['Переднее колено заваливается внутрь.'],
      alt: ['goblet_squat', 'leg_press'], tempo: 3.2,
      poses: [
        { hip: [100, 87], torso: -88, arm: 92, fore: 90, an: [121, 139], kb: -1, foot: 0, an2: [66, 133], kb2: -1, foot2: 140 },
        { hip: [96, 107], torso: -86, an2: [62, 133] },
      ],
      dyn: [{ t: 'db', front: true }],
    },
    {
      id: 'calf_raise', name: 'Подъёмы на носки', group: 'legs', kind: 'isolation',
      muscles: ['икроножные'],
      steps: ['Встаньте носками на край степа или блина, можно держаться за опору.', 'Поднимитесь на носки как можно выше и задержитесь.', 'Медленно опустите пятки ниже уровня опоры.'],
      mistakes: ['Быстрые пружинящие движения без паузы.'],
      alt: ['leg_press'], tempo: 2.6, anchor: 'toe', at: [116, 128],
      poses: [
        { torso: -90, arm: 92, fore: 90, thigh: 90, shin: 90, foot: -22 },
        { foot: 42 },
      ],
      back: '<rect class="gear" x="108" y="128" width="40" height="12" rx="2"/>',
      dyn: [{ t: 'db', front: true }],
    },

    // ---------------- спина и бицепс ----------------
    {
      id: 'lat_pulldown', name: 'Тяга верхнего блока', group: 'back', kind: 'compound', machine: true,
      muscles: ['широчайшие', 'середина спины', 'бицепс'],
      setup: 'Валики плотно прижимают бёдра, хват чуть шире плеч.',
      steps: ['Выпрямите руки вверх и слегка отклонитесь назад.', 'Тяните рукоять к верхней части груди, сводя лопатки и опуская локти вниз.', 'Медленно отпустите вверх до прямых рук.'],
      mistakes: ['Тяга за голову.', 'Раскачивание корпусом.'],
      alt: ['seated_row', 'db_row'], tempo: 3.2,
      poses: [
        { hip: [92, 100], torso: -98, neck: -6, el: [91, 42], wr: [93, 23], thigh: -2, shin: 92, foot: 0 },
        { torso: -104, neck: 2, el: [80, 84], wr: [89, 67] },
      ],
      back: G.line(88, 6, 172, 6) + G.post(170, 6, 140) + G.pulley(96, 9) + G.line(96, 9, 157, 9) + G.seat(72, 112, 104) + G.padR(110, 86, 18, 6),
      dyn: [{ t: 'stack', x: 148, y: 104, w: 18, h: 24, travel: 18, top: 9 }, { t: 'cable', from: [96, 9] }, { t: 'bar', front: true }],
    },
    {
      id: 'seated_row', name: 'Тяга горизонтального блока', group: 'back', kind: 'compound', machine: true,
      muscles: ['середина спины', 'широчайшие', 'бицепс'],
      steps: ['Сядьте, стопы на упоре, колени слегка согнуты, спина прямая.', 'Тяните рукоять к животу, отводя локти назад и сводя лопатки.', 'Вытяните руки вперёд, не округляя спину.'],
      mistakes: ['Раскачиваетесь корпусом взад-вперёд.'],
      alt: ['lat_pulldown', 'db_row'], tempo: 3.2,
      poses: [
        { hip: [64, 112], torso: -55, neck: -10, el: [107, 84], wr: [126, 85], thigh: -16, shin: 14, foot: -76 },
        { torso: -95, neck: 0, el: [51, 93], wr: [70, 94] },
      ],
      back: G.bench(30, 112, 115) + '<rect class="gear" x="121" y="94" width="5" height="30" rx="2"/>' + G.post(172, 60, 140) + G.pulley(170, 110),
      dyn: [{ t: 'cable', from: [170, 110] }, { t: 'handle', front: true }],
    },
    {
      id: 'db_row', name: 'Тяга гантели в наклоне', group: 'back', kind: 'compound',
      muscles: ['широчайшие', 'середина спины', 'бицепс'],
      steps: ['Обопритесь рукой и коленом о скамью, спина параллельна полу.', 'Тяните гантель к поясу, локоть идёт вдоль корпуса.', 'Опустите до прямой руки. Сделайте подход и смените сторону.'],
      mistakes: ['Корпус скручивается вслед за гантелью.'],
      alt: ['seated_row', 'lat_pulldown'], tempo: 3,
      poses: [
        { hip: [70, 86], torso: -6, neck: 12, arm: 96, fore: 90, thigh: 96, shin: 86, foot: 0, arm2: 60, fore2: 80 },
        { arm: 200, fore: 92 },
      ],
      back: G.bench(112, 172, 119),
      dyn: [{ t: 'db', front: true }],
    },
    {
      id: 'gravitron', name: 'Подтягивания в гравитроне', group: 'back', kind: 'compound', machine: true,
      muscles: ['широчайшие', 'бицепс', 'середина спины'],
      setup: 'Чем больше вес противовеса, тем легче. Подберите такой, чтобы получалось 8–12 чистых повторов.',
      steps: ['Встаньте коленями на платформу, возьмитесь за рукояти чуть шире плеч.', 'Подтянитесь, пока подбородок не окажется над рукоятями, сводя лопатки.', 'Плавно опуститесь до почти прямых рук.'],
      mistakes: ['Рывки и раскачка вместо работы спины.'],
      alt: ['lat_pulldown', 'seated_row'], tempo: 3.2,
      poses: [
        { hip: [96, 98], torso: -92, neck: 0, wr: [103, 24], eb: 1, thigh: 95, shin: 182, foot: 172 },
        { hip: [96, 80] },
      ],
      back: G.post(132, 10, 140) + G.line(98, 18, 134, 18) + G.line(60, 140, 140, 140),
      dyn: [{ t: 'kneepad', x: 82 }, { t: 'handle', front: true }],
    },
    {
      id: 'face_pull', name: 'Тяга каната к лицу', group: 'back', kind: 'isolation', machine: true,
      muscles: ['задние дельты', 'верх спины', 'осанка'],
      setup: 'Блок — на уровне лица, рукоять — канат.',
      steps: ['Возьмите канат, отойдите на шаг, руки вытянуты к блоку.', 'Тяните канат к лицу, разводя локти в стороны на уровне плеч.', 'Задержитесь на секунду и плавно вернитесь.'],
      mistakes: ['Тянете к груди и опускаете локти — работает не та часть спины.'],
      alt: ['seated_row'], tempo: 3, anchor: 'an', at: [86, 140],
      poses: [
        { torso: -90, neck: 0, el: [107, 47], wr: [126, 46], thigh: 90, shin: 90, foot: 0 },
        { el: [82, 43], wr: [97, 35] },
      ],
      back: G.post(168, 8, 140) + G.pulley(160, 44),
      dyn: [{ t: 'cable', from: [160, 44] }, { t: 'handle', front: true }],
    },
    {
      id: 'back_ext', name: 'Гиперэкстензия', group: 'back', kind: 'isolation', machine: true,
      muscles: ['разгибатели спины', 'ягодицы'],
      setup: 'Верхний край валика — на уровне таза, чтобы можно было свободно наклониться.',
      steps: ['Скрестите руки на груди, корпус прямой.', 'Наклонитесь вниз с прямой спиной.', 'Поднимитесь до прямой линии с ногами — не выше.'],
      mistakes: ['Переразгибание в пояснице в верхней точке.'],
      alt: ['rdl', 'glute_bridge'], tempo: 3.2,
      poses: [
        { hip: [100, 84], torso: 82, neck: -35, armR: 150, foreR: 10, thigh: 172, shin: 176, foot: 100 },
        { torso: -8, neck: 0 },
      ],
      back: G.padR(88, 88, 24, 8) + G.line(100, 96, 84, 140) + '<circle class="pad" cx="46" cy="96" r="5"/>' + G.line(46, 101, 70, 140) + G.line(60, 140, 120, 140),
    },
    {
      id: 'biceps_curl', name: 'Сгибание рук с гантелями', group: 'back', kind: 'isolation',
      muscles: ['бицепс'],
      steps: ['Встаньте прямо, локти прижаты к бокам.', 'Согните руки, поднимая гантели к плечам, ладони смотрят вверх.', 'Медленно опустите до прямых рук.'],
      mistakes: ['Помогаете корпусом и выносите локти вперёд.'],
      alt: ['seated_row'], tempo: 2.8, anchor: 'an', at: [100, 140],
      poses: [
        { torso: -90, arm: 92, fore: 90, thigh: 90, shin: 90, foot: 0 },
        { fore: -72 },
      ],
      dyn: [{ t: 'db', front: true }],
    },

    // ---------------- грудь, плечи, трицепс ----------------
    {
      id: 'chest_press', name: 'Жим от груди в тренажёре', group: 'chest', kind: 'compound', machine: true,
      muscles: ['грудные', 'передние дельты', 'трицепс'],
      setup: 'Сиденье — так, чтобы рукояти были на уровне середины груди.',
      steps: ['Сядьте, прижмите спину и лопатки к спинке.', 'Выжмите рукояти вперёд до почти прямых рук.', 'Медленно верните, не бросая вес.'],
      mistakes: ['Плечи поднимаются к ушам.'],
      alt: ['db_bench', 'incline_press'], tempo: 3,
      poses: [
        { hip: [80, 113], torso: -96, el: [57, 80], wr: [75, 77], thigh: -2, shin: 90, foot: 0 },
        { el: [97, 76], wr: [116, 76] },
      ],
      back: G.back(76, 118, 68, 70) + G.seat(60, 106, 118) + G.post(54, 24, 140) + G.line(54, 24, 68, 24),
      dyn: [{ t: 'lever', from: [64, 26] }, { t: 'handle', front: true }],
    },
    {
      id: 'db_bench', name: 'Жим гантелей лёжа', group: 'chest', kind: 'compound',
      muscles: ['грудные', 'передние дельты', 'трицепс'],
      steps: ['Лягте на скамью, стопы на полу, гантели над грудью.', 'Опустите гантели к груди, локти под углом около 45° к корпусу.', 'Выжмите гантели вверх.'],
      mistakes: ['Поясница отрывается от скамьи.'],
      alt: ['chest_press', 'incline_press'], tempo: 3,
      poses: [
        { hip: [112, 101], torso: 180, neck: 0, el: [70, 115], wr: [73, 97], an: [136, 139], kb: -1, foot: 0 },
        { el: [74, 81], wr: [74, 62] },
      ],
      back: G.bench(46, 126, 105),
      dyn: [{ t: 'db', front: true }],
    },
    {
      id: 'incline_press', name: 'Жим гантелей на наклонной скамье', group: 'chest', kind: 'compound',
      muscles: ['верх груди', 'передние дельты', 'трицепс'],
      setup: 'Наклон спинки — около 30°.',
      steps: ['Лягте на наклонную скамью, гантели у верха груди.', 'Выжмите гантели вверх над плечами.', 'Медленно опустите к груди.'],
      mistakes: ['Слишком крутой наклон — работают в основном плечи.'],
      alt: ['chest_press', 'db_bench'], tempo: 3,
      poses: [
        { hip: [100, 114], torso: -150, neck: 12, el: [62, 108], wr: [75, 92], thigh: -4, shin: 90, foot: 0 },
        { el: [72, 76], wr: [73, 57] },
      ],
      back: G.back(104, 120, 62, 96) + G.seat(84, 112, 120),
      dyn: [{ t: 'db', front: true }],
    },
    {
      id: 'shoulder_press', name: 'Жим гантелей сидя', group: 'chest', kind: 'compound',
      muscles: ['плечи (дельты)', 'трицепс'],
      steps: ['Сядьте на скамью со спинкой, гантели у плеч.', 'Выжмите вверх до почти прямых рук.', 'Опустите до уровня ушей.'],
      mistakes: ['Прогиб в пояснице — прижмите спину к спинке.'],
      alt: ['front_raise', 'chest_press'], tempo: 3,
      poses: [
        { hip: [90, 113], torso: -90, el: [84, 95], wr: [88, 77], thigh: 0, shin: 90, foot: 0 },
        { el: [89, 55], wr: [90, 36] },
      ],
      back: G.back(83, 118, 83, 64) + G.seat(70, 110, 118),
      dyn: [{ t: 'db', front: true }],
    },
    {
      id: 'front_raise', name: 'Подъём гантелей перед собой', group: 'chest', kind: 'isolation',
      muscles: ['передние дельты'],
      steps: ['Встаньте прямо, гантели у бёдер.', 'Поднимите прямые руки вперёд до уровня плеч.', 'Медленно опустите.'],
      mistakes: ['Раскачка корпусом.'],
      alt: ['shoulder_press'], tempo: 3, anchor: 'an', at: [96, 140],
      poses: [
        { torso: -90, arm: 86, fore: 88, thigh: 90, shin: 90, foot: 0 },
        { arm: -2, fore: -2 },
      ],
      dyn: [{ t: 'db', front: true }],
    },
    {
      id: 'triceps_pushdown', name: 'Разгибание рук на блоке', group: 'chest', kind: 'isolation', machine: true,
      muscles: ['трицепс'],
      steps: ['Встаньте лицом к блоку, локти прижаты к бокам.', 'Разогните руки вниз до прямых.', 'Верните до прямого угла в локтях — локти неподвижны.'],
      mistakes: ['Локти уходят вперёд.'],
      alt: ['chest_press'], tempo: 2.8, anchor: 'an', at: [88, 140],
      poses: [
        { torso: -84, neck: -4, arm: 86, fore: -62, thigh: 90, shin: 90, foot: 0 },
        { fore: 84 },
      ],
      back: G.line(118, 6, 140, 6) + G.post(138, 6, 140) + G.pulley(124, 10),
      dyn: [{ t: 'cable', from: [124, 10] }, { t: 'handle', front: true }],
    },

    // ---------------- пресс ----------------
    {
      id: 'plank', name: 'Планка', group: 'core', kind: 'hold',
      muscles: ['пресс', 'мышцы кора'],
      steps: ['Упор на предплечья, локти под плечами.', 'Тело — прямая линия от головы до пяток, живот подтянут.', 'Дышите ровно и держите заданное время.'],
      mistakes: ['Провисает поясница или таз задран вверх.'],
      alt: ['crunch', 'leg_raise'], tempo: 3.6, anchor: 'el', at: [128, 136],
      poses: [
        { torso: -12, neck: 6, arm: 90, fore: 0, thigh: 168, shin: 168, foot: 165 },
        { torso: -10, thigh: 170, shin: 169 },
      ],
      back: G.mat(20, 160),
    },
    {
      id: 'crunch', name: 'Скручивания', group: 'core', kind: 'reps',
      muscles: ['прямая мышца живота'],
      steps: ['Лягте на спину, колени согнуты, руки у висков.', 'На выдохе оторвите лопатки от пола, скручивая корпус.', 'Медленно опуститесь.'],
      mistakes: ['Тянете голову руками.'],
      alt: ['plank', 'leg_raise'], tempo: 2.8,
      poses: [
        { hip: [104, 132], torso: 180, neck: 0, armR: 35, foreR: -124, an: [128, 138], kb: -1, foot: 0 },
        { torso: 205, neck: -12 },
      ],
      back: G.mat(34, 150),
    },
    {
      id: 'leg_raise', name: 'Подъём ног лёжа', group: 'core', kind: 'reps',
      muscles: ['нижняя часть пресса'],
      steps: ['Лягте на спину, руки вдоль тела, поясница прижата к полу.', 'Поднимите прямые или слегка согнутые ноги до вертикали.', 'Медленно опустите, не касаясь пола.'],
      mistakes: ['Поясница отрывается от пола.'],
      alt: ['crunch', 'plank'], tempo: 3,
      poses: [
        { hip: [98, 132], torso: 180, neck: 0, arm: 2, fore: 0, thigh: -8, shin: -8 },
        { thigh: -86, shin: -80 },
      ],
      back: G.mat(30, 160),
    },

    // ---------------- кардио ----------------
    {
      id: 'treadmill', name: 'Ходьба в горку на дорожке', group: 'cardio', kind: 'cardio', machine: true,
      muscles: ['кардио', 'ноги', 'ягодицы'],
      setup: 'Наклон 6–10%, скорость 5–6 км/ч.',
      steps: ['Идите широким шагом, не держась за поручни.', 'Держите пульс в зоне жиросжигания — можно говорить, но не петь.', 'Если тяжело, уменьшите наклон, а не скорость.'],
      mistakes: ['Висеть на поручнях — расход калорий падает почти вдвое.'],
      alt: ['bike'], tempo: 1.15, cycle: true,
      poses: [
        { hip: [92, 81], torso: -84, neck: 0, thigh: 68, shin: 82, foot: -8, thigh2: 112, shin2: 116, foot2: 32, arm: 110, fore: 78, arm2: 72, fore2: 30 },
        { thigh: 90, shin: 94, foot: 0, thigh2: 82, shin2: 128, foot2: 40, arm: 92, fore: 70, arm2: 90, fore2: 60 },
        { thigh: 112, shin: 116, foot: 32, thigh2: 68, shin2: 82, foot2: -8, arm: 72, fore: 30, arm2: 110, fore2: 78 },
        { thigh: 82, shin: 128, foot: 40, thigh2: 90, shin2: 94, foot2: 0, arm: 90, fore: 60, arm2: 92, fore2: 70 },
      ],
      back: '<rect class="gear" x="44" y="136" width="110" height="7" rx="3.5"/>' + G.line(150, 136, 160, 64) + G.line(150, 62, 168, 62),
      dyn: [{ t: 'belt', x1: 48, x2: 150, y: 139.5 }],
    },
    {
      id: 'bike', name: 'Велотренажёр', group: 'cardio', kind: 'cardio', machine: true,
      muscles: ['кардио', 'ноги'],
      setup: 'Сиденье — на уровне тазовой кости: в нижней точке нога почти прямая.',
      steps: ['Крутите педали в темпе 70–90 оборотов в минуту.', 'Сопротивление умеренное, пульс в зоне жиросжигания.', 'Спина прямая, плечи расслаблены.'],
      mistakes: ['Слишком низкое сиденье — нагрузка уходит в колени.'],
      alt: ['treadmill'], tempo: 1.1,
      fn(phase) {
        const c = [118, 120], r = 12, th = phase * 2 * Math.PI;
        return {
          hip: [86, 82], torso: -52, neck: -16, wr: [142, 66], eb: 1,
          an: [c[0] + Math.cos(th) * r, c[1] + Math.sin(th) * r], kb: -1, foot: 12,
          an2: [c[0] - Math.cos(th) * r, c[1] - Math.sin(th) * r], kb2: -1, foot2: 12,
        };
      },
      back: '<rect class="gp-r" x="72" y="84" width="26" height="6" rx="3"/>' + G.line(86, 90, 98, 128) + G.line(98, 128, 118, 120) + G.line(118, 120, 140, 70) + G.line(134, 66, 150, 66) +
        '<circle class="gear" cx="150" cy="118" r="13"/>' + G.line(60, 140, 170, 140) + G.line(98, 128, 92, 140) + G.line(150, 131, 156, 140),
      dyn: [{ t: 'crank', c: [118, 120], front: true }],
    },
  ];

  const byId = {};
  LIST.forEach((x) => { byId[x.id] = x; });

  const GROUPS = {
    legs: 'Ноги и ягодицы', back: 'Спина и бицепс', chest: 'Грудь, плечи, трицепс', core: 'Пресс', cardio: 'Кардио',
  };

  // ============================================================
  //  Анимация на странице: одна петля requestAnimationFrame на все фигуры
  // ============================================================
  const live = new Set();
  let raf = 0;
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function tick(now) {
    raf = 0;
    live.forEach((f) => {
      if (!f.svg.isConnected) { live.delete(f); return; }
      if (f.paused) return;
      const phase = ((now - f.t0) / 1000 / f.ex.tempo) % 1;
      f.svg.innerHTML = frameSvg(f.ex, phase);
    });
    if (live.size && !reduced) raf = requestAnimationFrame(tick);
  }
  // Вставляет анимированную фигуру в контейнер. opts.still — без анимации (кадр «в движении»)
  function mount(el, id, opts) {
    const ex = byId[id];
    if (!el || !ex) return null;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 200 150');
    svg.setAttribute('class', 'exfig');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', ex.name);
    svg.innerHTML = frameSvg(ex, 0.25);
    el.innerHTML = '';
    el.appendChild(svg);
    if ((opts && opts.still) || reduced) return { svg, ex };
    const f = { svg, ex, t0: performance.now() - Math.random() * 400, paused: false };
    live.add(f);
    if (!raf) raf = requestAnimationFrame(tick);
    return f;
  }

  root.Exercises = { LIST, byId, GROUPS, frameSvg, mount, solve, poseAt, L };
})(typeof window !== 'undefined' ? window : globalThis);
