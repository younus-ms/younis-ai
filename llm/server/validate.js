// =====================================================================
// ملف: server/validate.js
// الغرض: التحقق من الإجابات القادمة من المتصفح قبل حفظها.
//
// لماذا نتحقق في الخادم؟ لأن أي أحد يستطيع إرسال طلب مباشر دون استخدام
// الواجهة. فالخادم لا يثق بما يصله: يقبل فقط المفاتيح المعروفة في تعريف
// الاستبيان، والقيم الموجودة ضمن الخيارات، وأطوال معقولة، ويرفض البيانات
// الشخصية في أي نص حر.
// =====================================================================
import { STEPS, ALL_Q, visible, missingReq } from '../shared/case-form-data.js';
import { SURVEYS, gk, devVisible } from '../shared/surveys.js';
import { CONSENT_VERSION, SELF, CARER, SUBS, UNDERSTAND, cSteps, cStop, cMissing } from '../shared/consent.js';
import { looksLikePII, PII_MSG, normDigits } from './security.js';

// خطأ تحقق: يحمل رسالة عربية تُعرض للمستخدم كما هي.
export class ValidationError extends Error {
  constructor(msg) { super(msg); this.status = 400; }
}
const bad = (msg) => { throw new ValidationError(msg); };

// نحوّل القيمة إلى نص بطول محدود.
const str = (v, max) => {
  if (typeof v !== 'string') bad('قيمة غير صالحة.');
  if (v.length > max) bad('النص أطول من المسموح.');
  return v;
};

// ---------------------------------------------------------------------
// تنظيف إجابات الاستبيان الصحي الأساسي.
// draft=true: مسودة، فلا نطلب الأسئلة الإلزامية.
// ---------------------------------------------------------------------
export function cleanCaseAnswers(input, draft) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) bad('إجابات غير صالحة.');
  const out = {};
  const byKey = new Map(ALL_Q.map((q) => [q.k, q]));
  for (const [k, v] of Object.entries(input)) {
    const q = byKey.get(k);
    if (!q) bad('سؤال غير معروف: ' + k.slice(0, 30));
    if (q.t === 'check') {
      if (!Array.isArray(v)) bad('إجابة غير صالحة.');
      for (const x of v) if (!q.opts.includes(x)) bad('اختيار غير موجود ضمن الخيارات.');
      if (v.length) out[k] = [...new Set(v)];
    } else if (q.t === 'num') {
      const s = normDigits(str(v, 6)).trim();
      if (s === '') continue;
      if (!/^\d{1,3}$/.test(s) || Number(s) > 120) bad('العمر يجب أن يكون رقمًا من 0 إلى 120.');
      out[k] = s;
    } else {                          // radio أو select
      const s = str(v, 300);
      if (s === '') continue;
      if (!q.opts.includes(s)) bad('اختيار غير موجود ضمن الخيارات.');
      out[k] = s;
    }
  }
  // نحذف إجابات الأسئلة التي لم تعد ظاهرة (مثلًا غيّر المستخدم إجابة سابقة).
  for (const q of ALL_Q) if (!visible(q, out)) delete out[q.k];
  if (!draft) {
    const miss = missingReq(out);
    if (miss.length) bad('أكمل الأسئلة المطلوبة: ' + miss.map((m) => m.label).join('، '));
  }
  return out;
}

// ---------------------------------------------------------------------
// تنظيف إجابات استبيان إضافي (dev, gi, heart, ...).
// ---------------------------------------------------------------------
export function cleanSurveyAnswers(sid, input) {
  const S = SURVEYS[sid];
  if (!S) bad('استبيان غير معروف.');
  if (!input || typeof input !== 'object' || Array.isArray(input)) bad('إجابات غير صالحة.');
  const qs = S.steps.flatMap((s) => s.qs);
  const out = {};
  // نبني قائمة بكل المفاتيح المسموحة: مفتاح عادي، أو مفتاح خلية في جدول k|i|col.
  const allowed = new Map();
  for (const q of qs) {
    if (q.t === 'note') continue;
    if (q.t === 'grid') {
      q.rows.forEach((_, i) => q.cols.forEach((c) => allowed.set(gk(q.k, i, c.k), { q, c })));
    } else allowed.set(q.k, { q });
  }
  for (const [k, v] of Object.entries(input)) {
    const def = allowed.get(k);
    if (!def) bad('سؤال غير معروف في الاستبيان.');
    const { q, c } = def;
    if (c) {                                        // خلية داخل جدول
      const s = str(v, 120);
      if (s === '') continue;
      if (c.kind === 'sel') { if (!c.opts.includes(s)) bad('اختيار غير موجود ضمن الخيارات.'); }
      else if (looksLikePII(s)) bad(PII_MSG);
      out[k] = s;
    } else if (q.t === 'check') {
      if (!Array.isArray(v)) bad('إجابة غير صالحة.');
      for (const x of v) if (!q.opts.includes(x)) bad('اختيار غير موجود ضمن الخيارات.');
      if (v.length) out[k] = [...new Set(v)];
    } else if (q.t === 'radio') {
      const s = str(v, 300);
      if (s === '') continue;
      if (!q.opts.includes(s)) bad('اختيار غير موجود ضمن الخيارات.');
      out[k] = s;
    } else if (q.t === 'num') {
      const s = normDigits(str(v, 8)).trim();
      if (s === '') continue;
      if (!/^\d{1,4}$/.test(s) || Number(s) > 1200) bad('أدخل رقمًا صحيحًا.');
      out[k] = s;
    } else if (q.t === 'text') {
      const s = str(v, 80);
      if (s === '') continue;
      if (looksLikePII(s)) bad(PII_MSG);
      out[k] = s;
    }
  }
  // نحذف إجابات الأسئلة المخفية حاليًا.
  for (const q of qs) {
    if (!devVisible(q, out)) {
      if (q.t === 'grid') for (const key of Object.keys(out)) { if (key.startsWith(q.k + '|')) delete out[key]; }
      else delete out[q.k];
    }
  }
  return out;
}

// ---------------------------------------------------------------------
// التحقق من نموذج الموافقة. نستخدم نفس دوال الخطوات المشتركة مع الواجهة،
// فالخادم يتأكد أن كل خطوة مطلوبة أُجيبت ولا توجد خطوة "إيقاف".
// الأحرف الأولى (init) تُفحص ثم تُهمل، ولا تُخزَّن.
// ---------------------------------------------------------------------
export function cleanConsent(input) {
  if (!input || typeof input !== 'object') bad('بيانات الموافقة غير صالحة.');
  const a = {};
  for (const k of ['who', 'sub', 'explained', 'assent', 'perm', 'custody', 'other', 'terms', 'research', 'findings', 'init']) {
    if (input[k] !== undefined) a[k] = str(input[k], 400);
  }
  if (input.und !== undefined) {
    if (!Array.isArray(input.und)) bad('بيانات الموافقة غير صالحة.');
    a.und = input.und.filter((x) => UNDERSTAND.includes(x));
  }
  if (![SELF, CARER].includes(a.who)) bad('اختر من الذي يريد الانضمام.');
  if (a.who === CARER && !SUBS.includes(a.sub)) bad('اختر صفتك كولي أمر أو مقدم رعاية.');
  for (const step of cSteps(a)) {
    const stop = cStop(step, a);
    if (stop) bad(stop);
    if (cMissing(step, a)) bad('أكمل كل خطوات الموافقة.');
  }
  return { version: CONSENT_VERSION, who: a.who, sub: a.who === CARER ? a.sub : null, research: a.research, findings: a.findings };
}

// ---------------------------------------------------------------------
// اسم المستخدم وكلمة المرور والاسم الظاهر.
// ---------------------------------------------------------------------
export function cleanUsername(u) {
  const s = str(u ?? '', 32).trim();
  if (!/^[A-Za-z0-9_.-]{3,32}$/.test(s)) bad('اسم المستخدم: من 3 إلى 32 حرفًا إنجليزيًا أو أرقامًا (يسمح بـ _ . -).');
  return s;
}
export function cleanDisplay(d) {
  const s = str(d ?? '', 40).trim();
  if (looksLikePII(s)) bad(PII_MSG);
  return s;
}

// ---------------------------------------------------------------------
// سؤال وجواب للبوت (من لوحة التدريب).
// ---------------------------------------------------------------------
export function cleanQa(b) {
  if (!b || typeof b !== 'object') bad('بيانات غير صالحة.');
  const q = str(b.q ?? '', 400).trim();
  const a = str(b.a ?? '', 6000).trim();
  if (!q || !a) bad('السؤال والإجابة مطلوبان.');
  const tags = str(b.tags ?? '', 300);
  const src = [];
  for (const s of Array.isArray(b.src) ? b.src : []) {
    const name = str(s?.name ?? '', 200).trim();
    const url = str(s?.url ?? '', 500).trim();
    if (!name && !url) continue;
    // نقبل فقط روابط http أو https (لمنع روابط javascript: الخبيثة).
    if (!/^https?:\/\//i.test(url) || !name) bad('كل مصدر يحتاج اسمًا ورابطًا يبدأ بـ http أو https.');
    src.push({ name, url });
  }
  return { q, a, tags, confirm: b.confirm ? 1 : 0, src };
}

export { STEPS };
