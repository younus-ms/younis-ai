// =====================================================================
// ملف: public/js/views/stats.js
// الغرض: رسم لوحة الإحصاءات من بيانات الخادم الجاهزة (GET /api/stats).
// الخادم هو الذي يحجب المجموعات الصغيرة (أقل من 5)؛ هذه الواجهة فقط ترسم ما وصلها.
// =====================================================================
import { h, ar, bdi } from '../dom.js';

const PAL = ['#3B82C4', '#F59E3B', '#5BB5A0', '#C96FA8', '#8B7BD8', '#E36A5D', '#9AA7B5'];
const pct = (n, d) => (d ? Math.round((100 * n) / d) : 0);

// أشرطة أفقية: كل صف (الاسم، العدد، النسبة من المجموع).
const bar = (rows, total, color) => h('div', { class: 'rg-bars' }, rows.map(([l, v]) => h('div', { class: 'rg-bar' },
  h('div', { class: 'rg-bl' }, h('span', {}, l), h('b', {}, bdi(ar(v)), ' · ', bdi(ar(pct(v, total)) + '٪'))),
  h('div', { class: 'rg-bt' }, h('div', { style: `width:${pct(v, total)}%;background:${color}` })))));

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };

// رسم دائري (donut) لتوزيع التشخيص.
function donut(rows, n) {
  const R = 52; const C = 2 * Math.PI * R; let off = 0; const sum = rows.reduce((p, c) => p + c[1], 0) || 1;
  const root = svg('svg', { viewBox: '0 0 140 140', role: 'img', 'aria-label': 'رسم دائري لتوزيع نوع التشخيص' });
  const g = svg('g', { transform: 'rotate(-90 70 70)' }); root.append(g);
  rows.forEach(([, v], i) => { const len = (v / sum) * C;
    g.append(svg('circle', { cx: 70, cy: 70, r: R, fill: 'none', stroke: PAL[i % PAL.length], 'stroke-width': 22, 'stroke-dasharray': `${len} ${C - len}`, 'stroke-dashoffset': -off })); off += len; });
  const t = svg('text', { x: 70, y: 76, 'text-anchor': 'middle', 'font-size': 22, 'font-weight': 700, fill: '#24456B' }); t.textContent = ar(n); root.append(t);
  return root;
}

export function statsView(ctx) {
  const st = ctx.S.stats;
  if (!st) return h('div', { class: 'yn-loading' }, 'جارٍ التحميل...');
  if (!st.ok) return h('div', { class: 'rg-card' }, h('b', {}, 'الإحصاءات غير متاحة بعد'),
    h('p', {}, `حماية للخصوصية، لا تُعرض الإحصاءات إلا عند وجود ${ar(st.minK)} حالات مكتملة على الأقل (لدينا الآن ${ar(st.n)}). أضف حالات` + (ctx.S.user.role === 'admin' ? '، أو حمّل بيانات تجريبية وهمية لرؤية اللوحة.' : '.')),
    h('div', { class: 'yn-row' }, h('button', { type: 'button', class: 'yn-btn', onclick: () => ctx.startNew() }, '+ إضافة حالة'),
      ctx.S.user.role === 'admin' ? h('button', { type: 'button', class: 'yn-btn blue', onclick: () => ctx.loadDemo() }, 'تحميل بيانات تجريبية وهمية') : null));

  const ageMax = Math.max(...st.ageBars.map((x) => x[1] ?? 0), 1);
  const small = h('span', { class: 'rg-hint' }, 'أقل من ' + ar(st.minK));
  return h('div', {},
    h('div', { class: 'rg-kpis' }, st.kpis.map((k) => h('div', { class: 'rg-kpi' }, h('b', {}, k.v), h('span', {}, k.l)))),
    h('div', { class: 'rg-card' }, h('h3', {}, 'أبرز ما تقوله البيانات'), h('ul', { class: 'rg-ins' }, st.insights.map((t) => h('li', {}, t))),
      h('div', { class: 'rg-note' }, 'تحليل وصفي بسيط لأغراض العرض، وليس استنتاجًا طبيًا. ' + (st.hasDemo ? 'البيانات تشمل حالات وهمية للتجربة.' : ''))),
    h('div', { class: 'rg-grid2' },
      h('div', { class: 'rg-card' }, h('h3', {}, 'توزيع التشخيص'), h('div', { class: 'rg-donut' }, donut(st.dx.rows, st.n),
        h('ul', { class: 'rg-leg' }, st.dx.rows.map(([l, v], i) => h('li', {}, h('i', { style: 'background:' + PAL[i % PAL.length] }), l, h('b', {}, ar(v)))))),),
      h('div', { class: 'rg-card' }, h('h3', {}, 'الفئات العمرية'),
        h('div', { class: 'rg-cols', role: 'img', 'aria-label': 'أعمدة الفئات العمرية' }, st.ageBars.map(([l, v]) => h('div', { class: 'rg-col' },
          v === null ? small : h('b', {}, ar(v)), h('div', { style: `height:${((v ?? 0) / ageMax) * 110 + 4}px` }), h('span', {}, l)))),
        st.sex ? h('div', { class: 'rg-sex' }, h('div', { style: `flex:${st.sex.male};background:#3B82C4` }, 'ذكور ' + ar(st.sex.male)), h('div', { style: `flex:${st.sex.female};background:#C96FA8` }, 'إناث ' + ar(st.sex.female))) : null)),
    st.charts.filter((c) => c.wide).map((c) => h('div', { class: 'rg-card' }, h('h3', {}, c.title), bar(c.rows, c.total, c.color))),
    h('div', { class: 'rg-grid2' }, st.charts.filter((c) => !c.wide).map((c) => h('div', { class: 'rg-card' }, h('h3', {}, c.title), bar(c.rows, c.total, c.color)))),
    st.surveys.map((s) => s.suppressed
      ? h('div', { class: 'rg-card' }, h('h3', {}, s.name), h('div', { class: 'rg-hint' }, `لا تُعرض إحصاءات هذا الاستبيان قبل اكتمال ${ar(st.minK)} استبيانات على الأقل (لدينا الآن ${ar(s.n)}).`))
      : h('div', {}, h('div', { class: 'rg-grid2' }, s.charts.map((c) => h('div', { class: 'rg-card' }, h('h3', {}, c.title), bar(c.rows, c.total, c.color)))), h('div', { class: 'rg-note' }, s.note))),
    h('div', { class: 'rg-note' }, `لا تُعرض مجموعات أقل من ${ar(st.minK)} حالات حماية للخصوصية. الإحصاءات تُحسب فقط من الحالات المكتملة (المسودات مستبعدة) ومن كل المستخدمين معًا، وهي مجمّعة ولا تكشف أي حالة بعينها.`));
}
