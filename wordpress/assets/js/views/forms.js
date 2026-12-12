// =====================================================================
// ملف: public/js/views/forms.js
// الغرض: ثلاثة نماذج متعددة الخطوات:
//   1) الموافقة المستنيرة  2) الاستبيان الصحي الأساسي (تسجيل حالة)  3) الاستبيانات الإضافية.
// منطق الخطوات (ما الذي يظهر؟ ما المطلوب؟ متى نوقف المستخدم؟) موجود في ملفات shared/
// وهو نفسه الذي يتحقق منه الخادم، فلا يختلف سلوك الواجهة عن سلوك الخادم.
// الحفظ فعليًا يتم في الخادم؛ الواجهة هنا تجمع الإجابات فقط.
// =====================================================================
import { h, ar, bdi, arr } from '../dom.js';
import { api } from '../api.js';
import { renderQuestion } from '../fields.js';
import { STEPS, visible, missingReq } from '../../shared/case-form-data.js';
import { SURVEYS, devVisible } from '../../shared/surveys.js';
import { SELF, CARER, SUBS, UNDERSTAND, INFO, cSteps, cStop, cMissing, TERMS, RESEARCH_NOTE } from '../../shared/consent.js';

const progress = (pct, label) => [
  h('div', { class: 'rg-prog', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': label }, h('div', { style: 'width:' + Math.max(pct, 3) + '%' })),
  h('div', { class: 'rg-pn' }, ar(pct) + '٪'),
];
const top = () => window.scrollTo(0, 0);

// =====================================================================
// 1) الموافقة المستنيرة
// الحالة: S.cons = { step, a, tried }
// =====================================================================
export function consentView(ctx) {
  const C = ctx.S.cons; const a = C.a;
  const steps = cSteps(a); const idx = Math.min(C.step, steps.length - 1); const cur = steps[idx];
  const stop = cStop(cur, a); const miss = cMissing(cur, a);
  const setA = (k, v) => { a[k] = v; C.tried = false; ctx.render(); };

  // سؤال اختيار واحد (radio) بتنسيق موحّد.
  const radio = (k, label, opts) => h('div', { class: 'rg-q' }, h('div', { class: 'rg-ql', id: 'c-' + k }, label, h('span', { class: 'rg-req' }, ' *')),
    h('div', { class: 'rg-opts', role: 'radiogroup', 'aria-labelledby': 'c-' + k }, opts.map((o) => h('label', { class: 'rg-o' + (a[k] === o ? ' on' : '') },
      h('input', { type: 'radio', name: 'c' + k, checked: a[k] === o, onchange: () => setA(k, o) }), h('span', {}, o)))));

  const last = idx === steps.length - 1;
  const pct = Math.round((100 * (idx + 1)) / (steps.length + 1));
  const finish = async () => {
    try { await api('POST', '/api/consent', a); ctx.S.cons = null; ctx.S.consent = true; ctx.S.msg = 'تم تسجيل الموافقة. يمكنك الآن إضافة حالة.'; await ctx.startNew(); }
    catch (e) { C.err = e.message; ctx.render(); }
  };

  const und = Array.isArray(a.und) ? a.und : [];
  return h('div', { class: 'rg-card' },
    h('div', { class: 'rg-step' }, 'الموافقة على الانضمام إلى السجل'), progress(pct, 'تقدم الموافقة'),
    cur === 'info' ? [h('div', { class: 'rg-warn' }, 'نسخة تجريبية: لا توجد جهة بحثية أو لجنة أخلاقيات خلف هذا السجل، ولا تُدخل بيانات حقيقية قبل استكمال المتطلبات القانونية.'),
      h('div', { class: 'rg-consent' }, INFO.map((p) => h('p', { class: p.strong ? 'strong' : '' }, p.t)))] : null,
    cur === 'who' ? [radio('who', 'من الذي يريد الانضمام إلى السجل؟', [SELF, CARER]), a.who === CARER ? radio('sub', 'أنا...', SUBS) : null] : null,
    cur === 'assent' ? [h('div', { class: 'rg-hint' }, 'موافقة الطفل: اشرح للطفل بكلمات بسيطة ما هو السجل، ثم أجب عن السؤالين.'),
      radio('explained', 'شرحتُ هذا السجل لطفلي، وطفلي يفهم الغرض منه.', ['نعم', 'لا']),
      radio('assent', 'طفلي يوافق على الانضمام إلى السجل.', ['نعم، يوافق', 'لا، لا يوافق'])] : null,
    cur === 'permit' ? [
      h('div', { class: 'rg-q' }, h('div', { class: 'rg-ql', id: 'c-und' }, 'أقرّ بما يلي (اختر الكل للمتابعة)', h('span', { class: 'rg-req' }, ' *')),
        h('div', { class: 'rg-opts', role: 'group', 'aria-labelledby': 'c-und' }, UNDERSTAND.map((u) => { const on = und.includes(u);
          return h('label', { class: 'rg-o' + (on ? ' on' : '') }, h('input', { type: 'checkbox', checked: on, onchange: () => setA('und', on ? und.filter((x) => x !== u) : [...und, u]) }), h('span', {}, u)); }))),
      radio('perm', a.sub === SUBS[2] ? 'أعطي إذني بمشاركة هذا الشخص في السجل.' : 'أعطي إذني بمشاركة طفلي في السجل.', ['نعم', 'لا']),
      radio('custody', 'أتشارك الحضانة القانونية، بما فيها اتخاذ القرارات الطبية، مع طرف آخر (مثل اتفاق حضانة أو حكم محكمة بعد انفصال أو طلاق).', ['نعم', 'لا', 'لا ينطبق']),
      h('div', { class: 'rg-hint' }, 'إذا كنتَ الأب أو الأم البيولوجي ومتزوجًا من الطرف الآخر فاختر «لا ينطبق».'),
      a.custody === 'نعم' ? [radio('other', 'هل أبلغتَ الوالد أو الوصي الآخر (صاحب الحضانة المشتركة) بهذا السجل ووافق على المشاركة؟', ['نعم', 'لا']),
        h('div', { class: 'rg-hint' }, 'في سجل حقيقي يُطلب اسم الطرف الآخر وبريده وهاتفه للتواصل معه. هنا لا نجمع أي بيانات تعريفية، فاكتفينا بهذا الإقرار.')] : null] : null,
    cur === 'terms' ? [
      h('div', { class: 'rg-q' }, h('div', { class: 'rg-ql' }, 'الشروط والأحكام'), h('details', { class: 'rg-terms' }, h('summary', {}, 'عرض الشروط والأحكام'), TERMS.map((t) => h('p', {}, t)))),
      radio('terms', 'أوافق على الشروط والأحكام.', ['نعم', 'لا']),
      radio('research', 'هل ترغب في أن نتواصل معك بشأن فرص بحثية إضافية؟', ['نعم', 'لا']), h('div', { class: 'rg-hint' }, RESEARCH_NOTE),
      radio('findings', 'إذا اكتشف الباحثون شيئًا مهمًا عن حالتك، هل تريد أن نتواصل معك بهذه المعلومة؟', ['نعم', 'لا']),
      h('div', { class: 'rg-hint' }, 'في هذه النسخة لا يوجد تواصل فعلي مع أحد، ويُحفظ اختيارك فقط.')] : null,
    cur === 'sign' ? h('div', { class: 'rg-q' }, h('label', { class: 'rg-ql', for: 'c-init' }, 'اكتب الأحرف الأولى من اسمك (الأول والأوسط إن وُجد والأخير) لتأكيد أنك قرأت هذه الموافقة، ثم اختر «المتابعة».', h('span', { class: 'rg-req' }, ' *')),
      h('input', { id: 'c-init', class: 'rg-num', maxlength: 8, autocomplete: 'off', value: a.init ?? '', oninput: (e) => { a.init = e.target.value; } }),
      h('div', { class: 'rg-hint' }, 'لا نحفظ هذه الأحرف إطلاقًا، ويُسجَّل فقط أنك أكملت الموافقة. لا تكتب اسمك الكامل.')) : null,
    stop ? h('div', { class: 'rg-err', role: 'alert' }, stop) : null,
    C.tried && miss && !stop ? h('div', { class: 'rg-err', role: 'alert' }, 'أكمل الأسئلة المطلوبة للمتابعة.') : null,
    C.err ? h('div', { class: 'rg-err', role: 'alert' }, C.err) : null,
    h('div', { class: 'yn-row rg-nav' },
      idx > 0 ? h('button', { type: 'button', class: 'yn-btn sec', onclick: () => { C.step = idx - 1; C.tried = false; ctx.render(); top(); } }, 'السابق') : null,
      h('button', { type: 'button', class: 'yn-btn' + (last ? '' : ' blue'), disabled: !!stop, onclick: () => {
        if (cur === 'sign') a.init = String(a.init ?? '');
        if (cMissing(cur, a)) { C.tried = true; ctx.render(); return; }
        if (last) finish(); else { C.step = idx + 1; C.tried = false; ctx.render(); top(); } } }, last ? 'المتابعة إلى يونس AI' : 'التالي'),
      h('button', { type: 'button', class: 'yn-btn sec', onclick: () => { ctx.S.cons = null; ctx.S.tab = 'cases'; ctx.render(); } }, 'إلغاء')));
}

// =====================================================================
// 2) الاستبيان الصحي الأساسي (تسجيل أو تعديل حالة)
// الحالة: S.draft = { id (null للجديدة), a, step, tried, err }
// =====================================================================
export function caseFormView(ctx) {
  const D = ctx.S.draft; const step = STEPS[D.step];
  const miss = missingReq(D.a, D.step);
  const pct = Math.round((100 * D.step) / STEPS.length);
  // الحفظ في الخادم. draft=true يحفظ مسودة بلا فحص الأسئلة المطلوبة.
  const persist = async (isDraft) => {
    try {
      const path = D.id ? '/api/cases/' + D.id : '/api/cases';
      await api(D.id ? 'PUT' : 'POST', path, { answers: D.a, draft: isDraft });
      ctx.S.msg = isDraft ? 'تم حفظ المسودة.' : 'تم حفظ الحالة بنجاح.';
      ctx.S.draft = null; ctx.S.tab = 'cases'; await ctx.loadCases();
    } catch (e) { D.err = e.message; ctx.render(); }
  };
  return h('div', { class: 'rg-card' },
    h('div', { class: 'rg-step' }, `الخطوة ${ar(D.step + 1)} من ${ar(STEPS.length)}: ${step.title}`), progress(pct, 'تقدم الاستبيان'),
    h('div', { class: 'rg-hint' }, (D.id ? 'تعديل حالة موجودة.' : 'سيُعطى رمز مجهول تلقائيًا عند الحفظ.') + ' الأسئلة المعلّمة بنجمة مطلوبة.'),
    step.qs.filter((q) => visible(q, D.a)).map((q) => renderQuestion(q, D.a, () => { D.tried = false; ctx.render(); }, 'q-')),
    D.tried && miss.length ? h('div', { class: 'rg-err', role: 'alert' }, 'أكمل الأسئلة المطلوبة: ' + miss.map((m) => m.label).join('، ')) : null,
    D.err ? h('div', { class: 'rg-err', role: 'alert' }, D.err) : null,
    h('div', { class: 'yn-row rg-nav' },
      h('button', { type: 'button', class: 'yn-btn sec', onclick: () => persist(true) }, 'حفظ كمسودة'),
      D.step > 0 ? h('button', { type: 'button', class: 'yn-btn sec', onclick: () => { D.tried = false; D.step--; ctx.render(); top(); } }, 'السابق') : null,
      D.step < STEPS.length - 1 ? h('button', { type: 'button', class: 'yn-btn blue', onclick: () => { if (missingReq(D.a, D.step).length) { D.tried = true; ctx.render(); return; } D.tried = false; D.step++; ctx.render(); top(); } }, 'التالي') : null,
      D.step === STEPS.length - 1 ? h('button', { type: 'button', class: 'yn-btn', onclick: () => { if (missingReq(D.a).length) { D.tried = true; ctx.render(); return; } persist(false); } }, 'إرسال وحفظ') : null,
      h('button', { type: 'button', class: 'yn-btn sec', onclick: () => { ctx.S.draft = null; ctx.S.tab = 'cases'; ctx.render(); } }, 'إلغاء')));
}

// =====================================================================
// 3) الاستبيانات الإضافية (التطور، الهضمي، القلب ...)
// الحالة: S.svd = { cid, code, sid, a, step, err }
// كل الأسئلة اختيارية هنا. الخطوات التي لا يظهر فيها أي سؤال تُتخطى.
// =====================================================================
export function surveyFormView(ctx) {
  const V = ctx.S.svd; const S = SURVEYS[V.sid]; const stp = S.steps[V.step];
  const vis = S.steps.map((_, i) => i).filter((i) => S.steps[i].qs.some((q) => devVisible(q, V.a)));
  const pos = Math.max(0, vis.indexOf(V.step)); const n = vis.length;
  const pct = Math.round((100 * pos) / n); const lastStep = pos === n - 1;
  const persist = async (done) => {
    try {
      await api('PUT', `/api/cases/${V.cid}/surveys/${V.sid}`, { answers: V.a, done });
      ctx.S.msg = done ? 'تم حفظ ' + S.name + '.' : 'تم حفظ المسودة.';
      ctx.S.svd = null; ctx.S.open = V.cid; ctx.S.tab = 'cases'; await ctx.loadCases();
    } catch (e) { V.err = e.message; ctx.render(); }
  };
  const back = () => { ctx.S.svd = null; ctx.S.open = V.cid; ctx.S.tab = 'cases'; ctx.render(); };
  return h('div', { class: 'rg-card' },
    h('div', { class: 'rg-step' }, S.name + ' · حالة ', bdi(V.code, 'ltr')),
    h('div', { class: 'rg-step' }, `الخطوة ${ar(pos + 1)} من ${ar(n)}: ${stp.title}`), progress(pct, 'تقدم الاستبيان'),
    h('div', { class: 'rg-hint' }, 'كل الأسئلة اختيارية في هذا الاستبيان. اترك ما لا تعرفه فارغًا. لا تكتب أسماء أو أرقام هواتف.'),
    stp.qs.filter((q) => devVisible(q, V.a)).map((q) => renderQuestion(q, V.a, () => ctx.render(), 's-')),
    V.err ? h('div', { class: 'rg-err', role: 'alert' }, V.err) : null,
    h('div', { class: 'yn-row rg-nav' },
      h('button', { type: 'button', class: 'yn-btn sec', onclick: () => persist(false) }, 'حفظ كمسودة'),
      pos > 0 ? h('button', { type: 'button', class: 'yn-btn sec', onclick: () => { V.step = vis[pos - 1]; ctx.render(); top(); } }, 'السابق') : null,
      !lastStep ? h('button', { type: 'button', class: 'yn-btn blue', onclick: () => { V.step = vis[pos + 1]; ctx.render(); top(); } }, 'التالي') : null,
      lastStep ? h('button', { type: 'button', class: 'yn-btn', onclick: () => persist(true) }, 'إرسال وحفظ') : null,
      h('button', { type: 'button', class: 'yn-btn sec', onclick: back }, 'إلغاء')));
}
void arr;
