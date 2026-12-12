// =====================================================================
// ملف: public/js/views/registry.js
// الغرض: قسم السجل: شاشة الدخول/إنشاء المدير، الإطار والتبويبات، قائمة الحالات
// وتفاصيلها، وتبويب «الحساب والخصوصية» (ومعه إدارة المستخدمين وسجل التدقيق للمدير).
// =====================================================================
import { h, ar, bdi, arr } from '../dom.js';
import { api } from '../api.js';
import { statsView } from './stats.js';
import { consentView, caseFormView, surveyFormView } from './forms.js';
import { STEPS, DX, visible } from '/shared/case-form-data.js';
import { SURVEYS, SV_IDS, devVisible, devAnswered, devRows } from '/shared/surveys.js';
import { CARER } from '/shared/consent.js';

const MIN_K = 5;

// شريط التنبيه الدائم (لا يُحذف): نسخة تجريبية، ولا بيانات حقيقية.
export const banner = () => h('div', { class: 'rg-warn' }, h('b', {}, 'نسخة تجريبية: '),
  'لا تُدخل أي بيانات مرضى حقيقية هنا. لا توجد خانات للاسم أو العنوان أو الهاتف عمدًا، وكل حالة تُسجَّل برمز مجهول (مثل DS-0001). البيانات تُحفظ في ملف على هذا الجهاز ولا تُرسل إلى أي جهة خارجية.');

// ---------------------------------------------------------------------
// شاشة الدخول، أو إنشاء المدير في أول تشغيل.
// ---------------------------------------------------------------------
export function authView(ctx) {
  const S = ctx.S; const setup = S.needsSetup; const f = S.auth;
  const submit = async () => {
    f.err = ''; ctx.render();
    try {
      if (setup) await api('POST', '/api/setup', { username: f.user, display: f.name, password: f.pw, password2: f.pw2 });
      else await api('POST', '/api/login', { username: f.user, password: f.pw });
      S.auth = { user: '', name: '', pw: '', pw2: '', err: '' };
      await ctx.refreshState(); ctx.S.tab = 'stats'; await ctx.enterRegistry();
    } catch (e) { f.err = e.message; ctx.render(); }
  };
  const field = (id, label, key, attrs = {}) => [h('label', { for: id }, label),
    h('input', { id, dir: 'ltr', value: f[key], oninput: (e) => { f[key] = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') submit(); }, ...attrs })];
  return h('div', { class: 'rg' },
    h('h2', {}, 'سجل الحالات'),
    h('div', { class: 'rg-intro' }, 'قسم لإدخال وعرض وتحليل بيانات حالات متلازمة داون وإحصائياتها، مستوحى من سجل ', bdi('DS-Connect'), '.'),
    banner(),
    h('div', { class: 'rg-card rg-auth' },
      h('h3', {}, setup ? 'أول تشغيل: أنشئ حساب المدير' : 'تسجيل الدخول'),
      setup ? h('div', { class: 'rg-hint' }, 'هذا الحساب يتحكم في كل شيء: ينشئ مستخدمي إدخال البيانات، ويحمّل البيانات التجريبية، ويدرّب البوتات، ويصدّر البيانات. احفظ كلمة المرور في مكان آمن، فلا توجد خاصية استعادة.') : null,
      setup ? field('rg-n', 'الاسم الظاهر (اختياري، لا تكتب اسمك الكامل)', 'name', { dir: 'rtl', autocomplete: 'off' }) : null,
      field('rg-u', 'اسم المستخدم (بالإنجليزية)', 'user', { autocomplete: 'username' }),
      field('rg-p', setup ? 'كلمة المرور (8 أحرف على الأقل)' : 'كلمة المرور', 'pw', { type: 'password', autocomplete: setup ? 'new-password' : 'current-password' }),
      setup ? field('rg-p2', 'تأكيد كلمة المرور', 'pw2', { type: 'password', autocomplete: 'new-password' }) : null,
      f.err ? h('div', { class: 'rg-err', role: 'alert' }, f.err) : null,
      h('button', { type: 'button', class: 'yn-btn blue rg-wide', onclick: submit }, setup ? 'إنشاء المدير' : 'دخول'),
      h('div', { class: 'rg-note' }, setup ? '' : 'لا يوجد تسجيل ذاتي: المدير هو من ينشئ حسابات إدخال البيانات. بعد 5 محاولات خاطئة يُقفل الحساب 15 دقيقة.')));
}

// ---------------------------------------------------------------------
// تفاصيل حالة واحدة (تظهر عند فتح الحالة في القائمة).
// ---------------------------------------------------------------------
function detail(ctx, c) {
  const S = ctx.S;
  return h('div', { class: 'rg-detail' },
    STEPS.map((s) => { const rows = s.qs.filter((q) => visible(q, c.a) && arr(c.a[q.k]).length); if (!rows.length) return null;
      return h('div', {}, h('h4', {}, s.title), rows.map((q) => h('div', { class: 'rg-dr' }, h('span', {}, q.label), h('b', {}, arr(c.a[q.k]).join('، ')))));
    }),
    h('h4', {}, 'استبيانات إضافية'),
    SV_IDS.map((sid) => {
      const e = c.sv[sid]; const SV = SURVEYS[sid];
      const rows = e ? SV.steps.flatMap((s) => s.qs).filter((q) => devVisible(q, e.a) && devAnswered(q, e.a)) : [];
      return h('div', { class: 'rg-svc' },
        h('div', { class: 'rg-svh' }, h('b', {}, SV.name), h('span', { class: 'rg-chip' }, !e ? 'لم يبدأ' : e.done ? 'مكتمل ' + ar(e.pct) + '٪' : 'مسودة'),
          h('button', { type: 'button', class: 'yn-btn blue s', onclick: () => { S.svd = { cid: c.id, code: c.code, sid, a: { ...(e?.a ?? {}) }, step: 0, err: '' }; S.tab = 'sv'; ctx.render(); window.scrollTo(0, 0); } }, !e ? 'ابدأ' : e.done ? 'تعديل' : 'أكمل')),
        rows.length ? h('details', { class: 'rg-terms' }, h('summary', {}, 'عرض الإجابات'),
          rows.map((q) => h('div', { class: 'rg-dr' }, h('span', {}, q.label),
            h('b', {}, q.t === 'grid' ? devRows(q, e.a).map(([x, y]) => x + ': ' + y).join('؛ ') : arr(e.a[q.k]).join('، '))))) : null);
    }),
    h('div', { class: 'yn-row' },
      h('button', { type: 'button', class: 'yn-btn blue s', onclick: () => { S.draft = { id: c.id, a: { ...c.a }, step: 0, tried: false, err: '' }; S.tab = 'new'; ctx.render(); window.scrollTo(0, 0); } }, 'تعديل'),
      S.pdel === c.id
        ? [h('button', { type: 'button', class: 'yn-btn red s', onclick: async () => { try { await api('DELETE', '/api/cases/' + c.id); S.msg = 'تم حذف الحالة.'; S.pdel = null; S.open = null; await ctx.loadCases(); } catch (e) { S.msg = e.message; ctx.render(); } } }, 'تأكيد الحذف النهائي'),
           h('button', { type: 'button', class: 'yn-btn sec s', onclick: () => { S.pdel = null; ctx.render(); } }, 'إلغاء')]
        : h('button', { type: 'button', class: 'yn-btn sec s', onclick: () => { S.pdel = c.id; ctx.render(); } }, 'حذف')));
}

// ---------------------------------------------------------------------
// تبويب الحالات.
// الحالة المفتوحة تُحمَّل تفاصيلها عند الفتح (GET /api/cases/:id).
// ---------------------------------------------------------------------
function casesTab(ctx) {
  const S = ctx.S;
  const list = S.cases.filter((c) => (!S.fq || c.code.toLowerCase().includes(S.fq.trim().toLowerCase())) && (!S.fdx || c.dx === S.fdx));
  const open = async (c) => {
    if (S.open === c.id) { S.open = null; ctx.render(); return; }
    S.open = c.id; S.detail = null; ctx.render();
    try { S.detail = (await api('GET', '/api/cases/' + c.id)).case; } catch (e) { S.msg = e.message; }
    ctx.render();
  };
  return h('div', {},
    h('div', { class: 'rg-filter' },
      h('input', { placeholder: 'ابحث برمز الحالة', 'aria-label': 'بحث برمز الحالة', value: S.fq, oninput: (e) => { S.fq = e.target.value; ctx.renderKeep('fq'); } }),
      h('select', { 'aria-label': 'تصفية حسب التشخيص', onchange: (e) => { S.fdx = e.target.value; ctx.render(); } }, h('option', { value: '' }, 'كل التشخيصات'), DX.map((d) => h('option', { value: d, selected: S.fdx === d }, d)))),
    !S.cases.length ? h('div', { class: 'rg-card' }, h('b', {}, 'لا توجد حالات بعد'), h('p', {}, 'ابدأ بإضافة حالة بالاستبيان الصحي' + (S.user.role === 'admin' ? '، أو حمّل بيانات تجريبية وهمية لتجربة العرض والإحصاءات.' : '.')),
      h('div', { class: 'yn-row' }, h('button', { type: 'button', class: 'yn-btn', onclick: () => ctx.startNew() }, '+ إضافة حالة'),
        S.user.role === 'admin' ? h('button', { type: 'button', class: 'yn-btn blue', onclick: () => ctx.loadDemo() }, 'تحميل بيانات تجريبية وهمية') : null)) : null,
    S.cases.length && !list.length ? h('div', { class: 'rg-card' }, 'لا توجد حالات مطابقة.') : null,
    list.map((c) => h('div', { class: 'rg-case' },
      h('button', { type: 'button', class: 'rg-ch', 'aria-expanded': S.open === c.id, onclick: () => open(c) },
        h('b', { dir: 'ltr' }, c.code), h('span', {}, `${c.sex || '-'} · ${c.age ? ar(c.age) + ' سنة' : '-'} · ${c.gov || '-'}`),
        h('span', { class: 'rg-chip' }, c.draft ? 'مسودة' : 'مكتملة ' + ar(c.pct) + '٪'), c.demo ? h('span', { class: 'rg-chip demo' }, 'وهمية') : null),
      S.open === c.id ? (S.detail && S.detail.id === c.id ? detail(ctx, S.detail) : h('div', { class: 'yn-loading' }, 'جارٍ التحميل...')) : null)));
}

// ---------------------------------------------------------------------
// تبويب الحساب والخصوصية (+ أدوات المدير).
// ---------------------------------------------------------------------
function accountTab(ctx) {
  const S = ctx.S; const A = S.acct; const admin = S.user.role === 'admin';
  const run = async (fn, okMsg) => { try { await fn(); A.msg = okMsg; } catch (e) { A.msg = e.message; } ctx.render(); };
  const confirmBtn = (key, label, confirmLabel, fn) => S.pdel === key
    ? h('div', { class: 'yn-row' }, h('button', { type: 'button', class: 'yn-btn red s', onclick: fn }, confirmLabel), h('button', { type: 'button', class: 'yn-btn sec s', onclick: () => { S.pdel = null; ctx.render(); } }, 'إلغاء'))
    : h('button', { type: 'button', class: 'yn-btn sec s', onclick: () => { S.pdel = key; ctx.render(); } }, label);
  const cons = S.consentInfo;

  return h('div', {},
    A.msg ? h('div', { class: 'rg-ok', role: 'status' }, A.msg) : null,
    h('div', { class: 'rg-card' }, h('h3', {}, 'كيف نحمي الخصوصية'), h('ul', { class: 'rg-ins' },
      h('li', {}, 'لا توجد خانات للاسم أو العنوان أو الهاتف أو الرقم القومي. كل حالة لها رمز مجهول فقط، والخادم يرفض النصوص التي تشبه رقم هاتف أو بريدًا أو رابطًا.'),
      h('li', {}, 'العمر يُسجَّل بالسنوات والموقع بالمحافظة فقط، لتقليل إمكانية التعرف على الشخص.'),
      h('li', {}, `الإحصاءات لا تظهر إلا عند وجود ${ar(MIN_K)} حالات مكتملة على الأقل، ولا تُعرض مجموعة أقل من ${ar(MIN_K)}.`),
      h('li', {}, 'مدخل البيانات يرى حالاته فقط. المدير يرى كل الحالات، ويُسجَّل في سجل التدقيق كل تصدير وحذف وتغيير.'))),
    h('div', { class: 'rg-card rg-limit' }, h('h3', {}, 'حدود هذه النسخة'), h('ul', { class: 'rg-ins' },
      h('li', {}, 'هذه نسخة تجريبية تعمل على جهازك. الحماية فيها أساسية وليست كافية للبيانات الطبية الحقيقية. قبل أي استخدام حقيقي يلزم مراجعة أمنية مستقلة، وتشفير، وموافقة جهة بحثية ولجنة أخلاقيات، وسياسة خصوصية، وفق قانون حماية البيانات الشخصية في مصر.'),
      h('li', {}, 'الصياغة الطبية العربية تحتاج مراجعة طبيب مختص قبل الاعتماد عليها.'))),
    h('div', { class: 'rg-card' }, h('h3', {}, 'الموافقة المستنيرة'), cons
      ? [h('p', {}, `تمت الموافقة بتاريخ ${new Date(cons.at).toLocaleDateString('ar-EG')}. الموافقة من: ${cons.who === CARER ? 'ولي أمر أو مقدم رعاية' : 'الشخص نفسه'}${cons.sub ? ': ' + cons.sub : ''}.`),
         h('p', { class: 'rg-hint' }, `التواصل بشأن فرص بحثية: ${cons.research ?? '-'}. التواصل بنتائج مهمة: ${cons.findings ?? '-'}.`),
         confirmBtn('cons', 'سحب الموافقة', 'تأكيد سحب الموافقة', () => run(async () => { await api('DELETE', '/api/consent'); S.pdel = null; await ctx.refreshState(); await ctx.enterRegistry(true); }, 'تم سحب الموافقة. لن تستطيع إضافة حالات جديدة حتى توافق من جديد.'))]
      : [h('p', {}, 'لم تُسجَّل موافقة بعد. تُطلب الموافقة قبل إضافة أول حالة.'), h('button', { type: 'button', class: 'yn-btn blue s', onclick: () => ctx.startNew() }, 'بدء الموافقة')]),
    h('div', { class: 'rg-card' }, h('h3', {}, 'تغيير كلمة المرور'),
      h('label', { for: 'pw-old' }, 'كلمة المرور الحالية'), h('input', { id: 'pw-old', type: 'password', dir: 'ltr', autocomplete: 'current-password', oninput: (e) => { A.old = e.target.value; } }),
      h('label', { for: 'pw-new' }, 'كلمة المرور الجديدة (8 أحرف على الأقل)'), h('input', { id: 'pw-new', type: 'password', dir: 'ltr', autocomplete: 'new-password', oninput: (e) => { A.pw = e.target.value; } }),
      h('div', { class: 'yn-row' }, h('button', { type: 'button', class: 'yn-btn blue s', onclick: () => run(() => api('POST', '/api/account/password', { old: A.old, password: A.pw }), 'تم تغيير كلمة المرور.') }, 'تغيير'))),
    admin ? adminTools(ctx, run) : null,
    !admin ? h('div', { class: 'rg-card' }, h('h3', {}, 'حذف الحساب'), confirmBtn('acct', 'حذف الحساب وكل بياناته', 'تأكيد حذف الحساب وكل حالاته',
      () => run(async () => { await api('DELETE', '/api/account'); await ctx.refreshState(); S.tab = 'stats'; }, ''))) : null);
}

// أدوات المدير: تصدير، بيانات تجريبية، مستخدمون، سجل تدقيق.
function adminTools(ctx, run) {
  const S = ctx.S; const A = S.acct;
  return h('div', {},
    h('div', { class: 'rg-card' }, h('h3', {}, 'تصدير البيانات المجهولة (للمدير)'), h('p', { class: 'rg-hint' }, 'ملفات CSV بالحالات المكتملة (بالرموز فقط) تُفتح في إكسل. كل تصدير يُسجَّل في سجل التدقيق.'),
      h('div', { class: 'yn-row' }, h('a', { class: 'yn-btn blue s', href: '/api/export/cases.csv', download: '' }, 'تنزيل الاستبيان الصحي'),
        SV_IDS.map((sid) => h('a', { class: 'yn-btn blue s', href: `/api/export/survey/${sid}.csv`, download: '' }, SURVEYS[sid].name)))),
    h('div', { class: 'rg-card' }, h('h3', {}, 'البيانات التجريبية'), h('div', { class: 'yn-row' },
      h('button', { type: 'button', class: 'yn-btn blue s', onclick: () => ctx.loadDemo() }, 'تحميل 36 حالة وهمية'),
      h('button', { type: 'button', class: 'yn-btn sec s', onclick: () => run(async () => { const r = await api('DELETE', '/api/demo'); await ctx.loadCases(); A.msg = `تم حذف ${ar(r.removed)} حالة وهمية.`; }, '') }, 'حذف الحالات الوهمية'))),
    h('div', { class: 'rg-card' }, h('h3', {}, 'المستخدمون'),
      h('div', { class: 'rg-hint' }, 'أنشئ حسابات لمن سيدخلون البيانات. لا يوجد تسجيل ذاتي.'),
      (S.users ?? []).map((u) => h('div', { class: 'rg-dr' }, h('span', {}, h('bdi', { dir: 'ltr' }, u.username), ' ', u.display ? '(' + u.display + ')' : '', ' · ', u.role === 'admin' ? 'مدير' : 'مدخل بيانات'), h('b', {}, ar(u.cases) + ' حالة',
        u.role === 'admin' ? null : [' ',
          h('button', { type: 'button', class: 'yn-btn sec s', onclick: () => { const pw = prompt('كلمة مرور جديدة للمستخدم (8 أحرف على الأقل):'); if (pw) run(async () => { await api('POST', `/api/users/${u.id}/password`, { password: pw }); }, 'تم تغيير كلمة المرور.'); } }, 'كلمة مرور جديدة'), ' ',
          h('button', { type: 'button', class: 'yn-btn red s', onclick: () => { if (confirm('حذف هذا المستخدم وكل حالاته نهائيًا؟')) run(async () => { await api('DELETE', '/api/users/' + u.id); await ctx.loadUsers(); }, 'تم حذف المستخدم.'); } }, 'حذف')]))),
      h('label', { for: 'nu-u' }, 'اسم مستخدم جديد (إنجليزي)'), h('input', { id: 'nu-u', dir: 'ltr', value: A.nu, oninput: (e) => { A.nu = e.target.value; } }),
      h('label', { for: 'nu-d' }, 'الاسم الظاهر (اختياري)'), h('input', { id: 'nu-d', value: A.nd, oninput: (e) => { A.nd = e.target.value; } }),
      h('label', { for: 'nu-p' }, 'كلمة المرور (8 أحرف على الأقل)'), h('input', { id: 'nu-p', dir: 'ltr', type: 'password', autocomplete: 'new-password', value: A.np, oninput: (e) => { A.np = e.target.value; } }),
      h('div', { class: 'yn-row' }, h('button', { type: 'button', class: 'yn-btn blue s', onclick: () => run(async () => { await api('POST', '/api/users', { username: A.nu, display: A.nd, password: A.np }); A.nu = A.nd = A.np = ''; await ctx.loadUsers(); }, 'تم إنشاء المستخدم.') }, 'إضافة مستخدم'))),
    h('div', { class: 'rg-card' }, h('h3', {}, 'سجل التدقيق (آخر 200 حدث)'),
      h('button', { type: 'button', class: 'yn-btn sec s', onclick: async () => { S.audit = (await api('GET', '/api/audit')).log; ctx.render(); } }, S.audit ? 'تحديث' : 'عرض السجل'),
      S.audit ? h('div', { class: 'rg-audit' }, S.audit.map((l) => h('div', { class: 'rg-dr' }, h('span', {}, new Date(l.at).toLocaleString('ar-EG')), h('b', {}, bdi((l.username ?? '-') + ' · ' + l.action + (l.detail ? ' · ' + l.detail : ''), 'ltr')))) ) : null));
}

// ---------------------------------------------------------------------
// الإطار العام لقسم السجل بعد الدخول.
// ---------------------------------------------------------------------
export function registryView(ctx) {
  const S = ctx.S;
  const tabs = [['stats', 'الإحصاءات'], ['cases', 'الحالات (' + ar(S.cases.length) + ')'], ['new', 'إضافة حالة'], ['acct', 'الحساب والخصوصية']];
  return h('div', { class: 'rg' },
    h('div', { class: 'rg-top' }, h('h2', {}, 'سجل الحالات'), h('div', { class: 'rg-who' }, 'مرحبًا ', S.user.display || S.user.username, ' ',
      h('button', { type: 'button', class: 'yn-btn sec s', onclick: async () => { await api('POST', '/api/logout'); S.draft = S.svd = S.cons = null; await ctx.refreshState(); } }, 'تسجيل الخروج'))),
    banner(),
    h('div', { class: 'rg-tabs big', role: 'tablist' }, tabs.map(([k, l]) => h('button', { type: 'button', role: 'tab', 'aria-selected': S.tab === k, class: S.tab === k ? 'on' : '',
      onclick: () => { if (k === 'new') { if (!S.draft) ctx.startNew(); else { S.tab = 'new'; ctx.render(); } } else { S.tab = k; S.msg = ''; ctx.enterTab(k); } } }, l))),
    S.msg ? h('div', { class: 'rg-ok', role: 'status' }, S.msg) : null,
    S.tab === 'consent' && S.cons ? consentView(ctx) : null,
    S.tab === 'stats' ? statsView(ctx) : null,
    S.tab === 'cases' ? casesTab(ctx) : null,
    S.tab === 'new' && S.draft ? caseFormView(ctx) : null,
    S.tab === 'sv' && S.svd ? surveyFormView(ctx) : null,
    S.tab === 'acct' ? accountTab(ctx) : null);
}
