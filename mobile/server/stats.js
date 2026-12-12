// =====================================================================
// ملف: server/stats.js
// الغرض: حساب لوحة الإحصاءات من الحالات المكتملة (المسودات مستبعدة).
//
// قاعدة الخصوصية الأساسية: أي مجموعة أقل من MIN_K (خمس حالات) لا تُعرض.
// هذا يطبَّق هنا في الخادم، فحتى لو فُتحت أدوات المطور في المتصفح لن يجد
// المستخدم أرقامًا صغيرة. الخادم يرجع بيانات جاهزة للرسم (صفوف: [اسم، عدد]).
// =====================================================================
import { db } from './db.js';
import { YES } from '../shared/case-form-data.js';
import { SURVEYS, SV_IDS, gk, CURRENT } from '../shared/surveys.js';

export const MIN_K = 5;

// تحويل القيمة إلى مصفوفة (بعض الإجابات نص وبعضها مصفوفة).
const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const num = (v) => { const n = parseFloat(String(v ?? '')); return Number.isNaN(n) ? null : n; };
const pct = (n, d) => (d ? Math.round((100 * n) / d) : 0);
const ar = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);

// ---------------------------------------------------------------------
// قراءة الحالات المكتملة من القاعدة مع استبياناتها المكتملة.
// ---------------------------------------------------------------------
function loadDone() {
  const cases = db.prepare('SELECT id, is_demo, answers FROM cases WHERE is_draft = 0').all();
  const svs = db.prepare('SELECT case_id, survey_id, answers FROM case_surveys WHERE done = 1').all();
  const byCase = new Map();
  for (const s of svs) {
    if (!byCase.has(s.case_id)) byCase.set(s.case_id, {});
    byCase.get(s.case_id)[s.survey_id] = JSON.parse(s.answers);
  }
  return cases.map((c) => ({ demo: !!c.is_demo, a: JSON.parse(c.answers), sv: byCase.get(c.id) ?? {} }));
}

// ---------------------------------------------------------------------
// الإحصاءات الرئيسية.
// ---------------------------------------------------------------------
export function buildStats() {
  const done = loadDone();
  const n = done.length;
  const total = db.prepare('SELECT COUNT(*) AS c FROM cases').get().c;
  if (n < MIN_K) return { ok: false, n, total, minK: MIN_K };

  // عدد الحالات التي اختارت قيمة معينة في سؤال.
  const cnt = (key, val) => done.filter((c) => arr(c.a[key]).includes(val)).length;
  // تجميع تكرار كل قيمة. نُسقط أي قيمة أقل من MIN_K (قاعدة الخصوصية).
  const tally = (key, opts) => {
    const m = new Map();
    done.forEach((c) => arr(c.a[key]).forEach((x) => m.set(x, (m.get(x) ?? 0) + 1)));
    return [...m.entries()].filter(([k]) => !opts || opts.includes(k)).sort((a, b) => b[1] - a[1]);
  };
  const keepK = (rows) => rows.filter(([, v]) => v >= MIN_K);

  const ages = done.map((c) => num(c.a.age)).filter((x) => x !== null);
  const mean = ages.length ? ages.reduce((p, c) => p + c, 0) / ages.length : 0;
  const groups = [
    ['أقل من سنة', (x) => x < 1], ['١ إلى ٤', (x) => x >= 1 && x < 5], ['٥ إلى ١٢', (x) => x >= 5 && x < 13],
    ['١٣ إلى ١٧', (x) => x >= 13 && x < 18], ['١٨ فأكثر', (x) => x >= 18],
  ];
  // الفئة العمرية الصغيرة (أقل من 5) تظهر بقيمة null ويكتب الواجهة "أقل من ٥".
  const ageBars = groups.map(([l, fn]) => { const v = ages.filter(fn).length; return [l, v >= MIN_K ? v : null]; });

  // توزيع التشخيص: المجموعات الصغيرة تُدمج في بند "أخرى (مجموعات صغيرة)".
  const dxAll = tally('dx');
  const dxBig = dxAll.filter(([, v]) => v >= MIN_K);
  const dxSmall = dxAll.filter(([, v]) => v < MIN_K).reduce((p, [, v]) => p + v, 0);
  const dxRows = dxSmall >= MIN_K ? [...dxBig, ['أخرى (مجموعات صغيرة)', dxSmall]] : dxBig;

  const bad = (arrv, ok) => arrv.some((x) => !ok.includes(x));
  const cond = [
    ['عيب خلقي في القلب', cnt('chd', YES)], ['مشكلة في الغدة الدرقية', cnt('thyroid', YES)],
    ['مشكلة هضمية', cnt('gi', YES)], ['مشكلة في النوم', cnt('sleep', YES)], ['نوبات صرع', cnt('seiz', YES)],
    ['مشكلة سمع (غير "لا توجد")', done.filter((c) => bad(arr(c.a.hearing), ['لا توجد', 'غير متأكد']) && arr(c.a.hearing).length).length],
    ['مشكلة بصر (غير "لا توجد")', done.filter((c) => bad(arr(c.a.vision), ['لا توجد', 'غير متأكد']) && arr(c.a.vision).length).length],
  ].sort((a, b) => b[1] - a[1]);

  const male = cnt('sex', 'ذكر'); const female = cnt('sex', 'أنثى');
  const chdYes = cnt('chd', YES);
  const thyYes = cnt('thyroid', YES);

  // متوسط العمر لمن لديهم عيب قلب مقابل غيرهم (يُعرض فقط لو كل مجموعة >= MIN_K).
  const grp = (yes) => done.filter((c) => (c.a.chd === YES) === yes).map((c) => num(c.a.age)).filter((x) => x !== null);
  const avg = (x) => (x.length ? x.reduce((p, c) => p + c, 0) / x.length : 0);
  const gy = grp(true); const gn = grp(false);

  const insights = [];
  if (dxAll[0]) insights.push(`أكثر تشخيص شيوعًا: ${dxAll[0][0]} (${ar(pct(dxAll[0][1], n))}٪ من الحالات).`);
  if (chdYes >= MIN_K) insights.push(`${ar(pct(chdYes, n))}٪ من الحالات لديها عيب خلقي في القلب، وهو قريب من النسبة المرجعية المعروفة (حوالي النصف تقريبًا) في المراجع الطبية.`);
  if (gy.length >= MIN_K && gn.length >= MIN_K) insights.push(`متوسط العمر في مجموعة عيوب القلب ${ar(avg(gy).toFixed(1))} سنة مقابل ${ar(avg(gn).toFixed(1))} سنة لباقي الحالات.`);
  const topAge = [...ageBars].filter((x) => x[1] !== null).sort((a, b) => b[1] - a[1])[0];
  if (topAge) insights.push(`أكثر الأعمار تمثيلًا: ${topAge[0]}.`);

  const kpis = [
    { v: ar(n), l: 'حالة مكتملة' },
    { v: ar(mean.toFixed(1)), l: 'متوسط العمر (سنة)' },
    { v: chdYes >= MIN_K ? ar(pct(chdYes, n)) + '٪' : '-', l: 'عيب خلقي في القلب' },
    { v: thyYes >= MIN_K ? ar(pct(thyYes, n)) + '٪' : '-', l: 'مشكلة في الغدة الدرقية' },
  ];

  // الرسوم الجانبية العامة. كل رسم: عنوان، صفوف، المقام، اللون.
  const charts = [
    { title: `نسبة الحالات المصاحبة (من ${ar(n)} حالة)`, rows: keepK(cond), total: n, color: '#F59E3B', wide: true },
    { title: 'أنواع عيوب القلب', rows: keepK(tally('chdTypes')), total: chdYes || 1, color: '#E36A5D' },
    { title: 'أنواع مشاكل الغدة الدرقية', rows: keepK(tally('thyroidTypes')), total: thyYes || 1, color: '#5BB5A0' },
    { title: 'أكثر المحافظات تمثيلًا', rows: keepK(tally('gov')).slice(0, 6), total: n, color: '#3B82C4' },
    { title: 'العلاجات الحالية', rows: keepK(tally('therapy').filter(([k]) => k !== 'لا شيء')), total: n, color: '#8B7BD8' },
  ].filter((c) => c.rows.length);

  // -------------------------------------------------------------------
  // إحصاءات الاستبيانات الإضافية. كل استبيان له قائمة رسوم معرّفة بالبيانات:
  //  kind: 'tally'  = عدّ اختيارات سؤال (مع قائمة استبعاد اختيارية)
  //  kind: 'grid'   = عدّ الصفوف التي اختير لها قيمة معينة في عمود الحالة 's'
  //  kind: 'flags'  = عدّ حالات "نعم" في عدة أسئلة (لوكيميا)
  // -------------------------------------------------------------------
  const SV_CHARTS = {
    dev: [
      { t: 'العلاجات الحالية', kind: 'tally', k: 'therNow', skip: ['لا شيء', 'غير متأكد'], c: '#8B7BD8' },
      { t: 'حالات سلوكية ونفسية حالية', kind: 'grid', k: 'beh', val: CURRENT, c: '#C96FA8' },
      { t: 'مشكلات التعلم الحالية', kind: 'grid', k: 'learn', val: CURRENT, c: '#F59E3B' },
      { t: 'النوبات', kind: 'tally', k: 'seiz', c: '#E36A5D' },
    ],
    gi: [
      { t: 'مشكلات هضمية حالية', kind: 'grid', k: 'cond', val: CURRENT, c: '#5BB5A0' },
      { t: 'الفحوصات المُجراة', kind: 'tally', k: 'tests', skip: ['لم تُجرَ فحوصات', 'غير متأكد'], c: '#3B82C4' },
      { t: 'دخول المستشفى (آخر 12 شهرًا)', kind: 'tally', k: 'hosp12', c: '#E36A5D' },
    ],
    heart: [
      { t: 'عيوب القلب الخلقية الحالية', kind: 'grid', k: 'chd', val: CURRENT, c: '#E36A5D' },
      { t: 'الفحوصات المُجراة', kind: 'tally', k: 'tests', skip: ['لم تُجرَ فحوصات للقلب', 'غير متأكد'], c: '#3B82C4' },
      { t: 'دخول المستشفى بسبب القلب', kind: 'tally', k: 'hosp', c: '#F59E3B' },
    ],
    leuk: [
      { t: 'الحالات المشخّصة', kind: 'flags', c: '#C96FA8',
        flags: [['اللوكيميا', 'leuk'], ['اضطراب التكاثر النقوي العابر (TMD)', 'tmd'], ['الاستجابة الشبيهة باللوكيميا', 'lr']] },
      { t: 'دخول المستشفى', kind: 'tally', k: 'lhosp', c: '#F59E3B' },
    ],
    birth: [
      { t: 'طريقة الولادة', kind: 'tally', k: 'del', c: '#3B82C4' },
      { t: 'العناية المركزة لحديثي الولادة', kind: 'tally', k: 'nicu', c: '#F59E3B' },
      { t: 'مشكلات السنة الأولى', kind: 'tally', k: 'prob', skip: ['لا شيء من هذه المشكلات', 'غير متأكد'], c: '#E36A5D' },
    ],
    sib: [{ t: 'وجود إخوة', kind: 'tally', k: 'has', c: '#3B82C4' }],
    sleep: [
      { t: 'انقطاع النفس أثناء النوم المشخّص', kind: 'tally', k: 'apnea', c: '#3B82C4' },
      { t: 'العلاجات', kind: 'tally', k: 'ther', c: '#5BB5A0' },
    ],
  };

  const surveys = SV_IDS.map((sid) => {
    const S = SURVEYS[sid];
    const cs = done.filter((c) => c.sv[sid]);
    const nn = cs.length;
    if (nn < MIN_K) return { id: sid, name: S.name, n: nn, suppressed: true };
    // عدّ كل قيمة مرة واحدة لكل حالة (Set)، ثم إسقاط ما دون MIN_K.
    const tallyFn = (pick) => {
      const m = {};
      cs.forEach((c) => new Set(pick(c.sv[sid])).forEach((l) => { m[l] = (m[l] ?? 0) + 1; }));
      return Object.entries(m).filter(([, v]) => v >= MIN_K).sort((x, y) => y[1] - x[1]).slice(0, 8);
    };
    const q = (k) => S.steps.flatMap((s) => s.qs).find((x) => x.k === k);
    const out = SV_CHARTS[sid].map((d) => {
      let rows;
      if (d.kind === 'tally') rows = tallyFn((a) => arr(a[d.k]).filter((x) => !(d.skip ?? []).includes(x)));
      else if (d.kind === 'grid') {
        const gq = q(d.k);
        rows = tallyFn((a) => gq.rows.filter((_, i) => a[gk(d.k, i, 's')] === d.val).map((x) => x.split(' (')[0]));
      } else rows = d.flags.map(([l, key]) => [l, cs.filter((c) => c.sv[sid][key] === YES).length]).filter(([, v]) => v >= MIN_K);
      return { title: `${S.name}: ${d.t}`, rows, total: nn, color: d.c };
    }).filter((c) => c.rows.length);
    const extra = sid === 'leuk' ? ' نسب هذه الحالات في البيانات الوهمية مبالغ فيها لأغراض العرض فقط.' : '';
    return { id: sid, name: S.name, n: nn, suppressed: false, charts: out,
      note: `من ${ar(nn)} استبيانًا مكتملًا. لا تُعرض مجموعات أقل من ${ar(MIN_K)}.${extra}` };
  });

  return {
    ok: true, n, total, minK: MIN_K, hasDemo: done.some((c) => c.demo),
    kpis, insights, dx: { rows: dxRows, total: n }, ageBars,
    sex: male >= MIN_K && female >= MIN_K ? { male, female } : null,
    charts, surveys,
  };
}
