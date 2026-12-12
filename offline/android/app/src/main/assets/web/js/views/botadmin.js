// =====================================================================
// ملف: public/js/views/botadmin.js
// الغرض: لوحة تدريب البوتات (للمدير فقط): إضافة/تعديل/حذف سؤال وإجابة بمصدر،
// وتصدير/استيراد ملف JSON، وإعادة الإجابات الأصلية.
// كل تغيير يُحفظ في قاعدة البيانات عبر الخادم فورًا، ويراه كل المستخدمين.
// =====================================================================
import { h } from '../dom.js';
import { api } from '../api.js';
import { ar } from '../dom.js';
import { meta, sources } from './home.js';

export function botAdminView(ctx) {
  const S = ctx.S;
  if (!S.user) return h('div', { class: 'rg-card' }, h('b', {}, 'لوحة التدريب للمدير فقط'), h('p', {}, 'سجّل الدخول بحساب المدير من قسم السجل ثم ارجع هنا.'),
    h('button', { type: 'button', class: 'yn-btn blue', onclick: () => ctx.go('registry') }, 'تسجيل الدخول'));
  if (S.user.role !== 'admin') return h('div', { class: 'rg-card' }, 'هذه اللوحة للمدير فقط.');

  const bot = ctx.bots.find((b) => b.id === S.ab) ?? ctx.bots[0];
  const A = S.adm;      // حالة اللوحة: { edit, pendingDel, imp, msg, confirmReset, exportText }
  // بعد أي تغيير نعيد تحميل البوتات من الخادم ثم نرسم من جديد.
  const act = async (fn, okMsg) => {
    try { await fn(); A.msg = okMsg ?? ''; await ctx.loadBots(); } catch (e) { A.msg = e.message; }
    ctx.render();
  };
  const save = () => {
    const e = A.edit;
    const body = { q: e.q, a: e.a, tags: '', confirm: e.confirm, src: e.sn.trim() || e.su.trim() ? [{ name: e.sn, url: e.su }] : [] };
    act(async () => { if (e.id) await api('PUT', '/api/qa/' + e.id, body); else await api('POST', `/api/bots/${bot.id}/qa`, body); A.edit = null; }, 'تم الحفظ.');
  };
  const form = () => h('div', { class: 'yn-form' },
    h('label', {}, 'السؤال'), h('input', { value: A.edit.q, oninput: (e) => { A.edit.q = e.target.value; } }),
    h('label', {}, 'الإجابة الصحيحة'), h('textarea', { rows: 5, oninput: (e) => { A.edit.a = e.target.value; } }, A.edit.a),
    h('label', {}, 'اسم المصدر'), h('input', { value: A.edit.sn, oninput: (e) => { A.edit.sn = e.target.value; } }),
    h('label', {}, 'رابط المصدر (يبدأ بـ https)'), h('input', { dir: 'ltr', value: A.edit.su, oninput: (e) => { A.edit.su = e.target.value; } }),
    h('div', { class: 'yn-row' }, h('button', { type: 'button', class: 'yn-btn blue', onclick: save }, 'حفظ'),
      h('button', { type: 'button', class: 'yn-btn sec', onclick: () => { A.edit = null; ctx.render(); } }, 'إلغاء')));

  const doExport = async () => { try { A.exportText = JSON.stringify(await api('GET', '/api/bots-export'), null, 2); A.msg = ''; } catch (e) { A.msg = e.message; } ctx.render(); };
  const doImport = () => act(async () => { await api('POST', '/api/bots-import', JSON.parse(A.imp)); A.imp = ''; }, 'تم الاستيراد.');

  // ---- إعدادات النموذج اللغوي: نحمّلها مرة عند أول عرض ----
  if (A.llm === undefined) {
    A.llm = null;
    api('GET', '/api/llm').then((r) => { A.llm = r.settings; A.lf = { ...r.settings, apiKey: '' }; ctx.render(); }).catch((e) => { A.llm = null; A.msg = e.message; });
  }
  const L = A.lf;
  const saveLlm = async () => {
    try {
      const r = await api('PUT', '/api/llm', { enabled: L.enabled, baseUrl: L.baseUrl, model: L.model, apiKey: L.apiKey, clearKey: L.clearKey,
        temperature: Number(L.temperature), maxTokens: Number(L.maxTokens), allowGeneral: L.allowGeneral });
      A.llm = r.settings; A.lf = { ...r.settings, apiKey: '' }; A.llmMsg = 'تم حفظ إعدادات النموذج.'; await ctx.refreshState();
    } catch (e) { A.llmMsg = e.message; }
    ctx.render();
  };
  const testLlm = async () => {
    A.llmMsg = 'جارٍ الاختبار... (أول مرة قد تستغرق دقيقة حتى يُحمَّل النموذج)'; ctx.render();
    try { const r = await api('POST', '/api/llm/test'); A.llmMsg = r.ok ? `نجح الاتصال (${ar((r.ms / 1000).toFixed(1))} ثانية). رد النموذج: ${r.reply}` : 'فشل الاتصال: ' + r.error; }
    catch (e) { A.llmMsg = e.message; }
    ctx.render();
  };
  const fld = (label, key, attrs = {}) => [h('label', {}, label), h('input', { dir: 'ltr', value: L[key], oninput: (e) => { L[key] = e.target.value; }, ...attrs })];
  const chk = (label, key) => h('label', { class: 'yn-chk' }, h('input', { type: 'checkbox', checked: !!L[key], onchange: (e) => { L[key] = e.target.checked; } }), ' ' + label);
  const llmCard = () => h('div', { class: 'yn-form' },
    h('div', { class: 'yn-disc' }, 'التطبيق يعمل دون هذا الاتصال. عند تفعيل النموذج يُرسل سؤالك ومقتطف من الإجابات إلى عنوان النموذج الذي تختاره، وليس سجل الحالات. النموذج قد يخطئ أو يضيف معلومات غير صحيحة، فراجع المصادر والطبيب. عند تعذر الاتصال يرجع التطبيق للمحتوى المحلي.'),
    !L ? h('div', {}, 'جارٍ التحميل...') : [
      chk('أوافق على إرسال أسئلتي ومقتطفات الإجابات إلى خادم النموذج الذي أحدده (اختياري)', 'enabled'),
      fld('عنوان خادم النموذج، مثل https://your-server/v1 (localhost يعني هذا الهاتف)', 'baseUrl'),
      fld('اسم النموذج (مثل qwen2.5:7b)', 'model'),
      fld(A.llm?.hasKey ? 'مفتاح API (محفوظ، اتركه فارغًا ليبقى كما هو)' : 'مفتاح API اختياري، يُحفظ على الهاتف بلا تشفير إضافي، استخدم مفتاحًا محدود الصلاحية', 'apiKey', { type: 'password', autocomplete: 'off' }),
      fld('درجة الحرارة (0 إلى 1، الأقل أدق)', 'temperature', { type: 'number', step: '0.1' }),
      fld('أقصى طول للرد (Tokens)', 'maxTokens', { type: 'number' }),

      h('div', { class: 'yn-row' }, h('button', { type: 'button', class: 'yn-btn blue', onclick: saveLlm }, 'حفظ'),
        h('button', { type: 'button', class: 'yn-btn sec', onclick: testLlm }, 'اختبار الاتصال'),
        h('a', { class: 'yn-btn sec', href: '/api/llm/finetune.jsonl', download: '' }, 'تنزيل بيانات الضبط الدقيق (JSONL)')),
      A.llmMsg ? h('div', { class: 'rg-ok', role: 'status' }, A.llmMsg) : null]);

  return h('div', {},
    h('h2', {}, 'الإعدادات والمحتوى المحلي'),
    h('h2', {}, 'اتصال النموذج اللغوي (اختياري)'),
    llmCard(),
    h('div', { class: 'yn-disc' }, 'التعديلات محفوظة داخل هذا التطبيق على الهاتف فقط. كل سؤال يجب أن يحمل مصدره (اسم ورابط). للنسخ الاحتياطي: صدّر JSON واحتفظ به.'),
    A.msg ? h('div', { class: 'rg-ok', role: 'status' }, A.msg) : null,
    h('div', { class: 'yn-adm' },
      h('div', { class: 'yn-bl' }, ctx.bots.map((b) => h('button', { type: 'button', class: b.id === bot.id ? 'on' : '', onclick: () => { S.ab = b.id; A.edit = null; A.pendingDel = null; ctx.render(); } }, (meta(b.id)?.name ?? b.name) + ' (' + b.qa.length + ')'))),
      h('div', {},
        h('div', { class: 'yn-top' }, h('h2', {}, meta(bot.id)?.name ?? bot.name), h('button', { type: 'button', class: 'yn-btn', onclick: () => { A.edit = { id: null, q: '', a: '', sn: '', su: '', confirm: false }; ctx.render(); } }, '+ إضافة سؤال')),
        A.edit ? form() : null,
        bot.qa.length ? bot.qa.map((x) => h('div', { class: 'yn-qa' }, h('div', { class: 'yn-qq' }, x.q), h('div', { class: 'yn-qaa' }, x.a), sources(x.src),
          h('div', { class: 'yn-row' },
            h('button', { type: 'button', class: 'yn-btn sec s', onclick: () => { A.edit = { id: x.id, q: x.q, a: x.a, sn: x.src?.[0]?.name ?? '', su: x.src?.[0]?.url ?? '', confirm: x.confirm }; ctx.render(); } }, 'تعديل'),
            A.pendingDel === x.id
              ? [h('button', { type: 'button', class: 'yn-btn red s', onclick: () => act(async () => { await api('DELETE', '/api/qa/' + x.id); A.pendingDel = null; }, 'تم الحذف.') }, 'تأكيد الحذف'),
                 h('button', { type: 'button', class: 'yn-btn sec s', onclick: () => { A.pendingDel = null; ctx.render(); } }, 'إلغاء')]
              : h('button', { type: 'button', class: 'yn-btn red s', onclick: () => { A.pendingDel = x.id; ctx.render(); } }, 'حذف'))))
          : h('div', { class: 'yn-res' }, 'لا توجد أسئلة بعد.'))),
    h('h2', {}, 'تصدير واستيراد التدريب'),
    h('div', { class: 'yn-form' },
      h('div', { class: 'yn-row' }, h('button', { type: 'button', class: 'yn-btn blue', onclick: doExport }, 'عرض JSON الحالي للنسخ')),
      A.exportText ? h('textarea', { readOnly: true, rows: 6, dir: 'ltr' }, A.exportText) : null,
      h('label', {}, 'استيراد: الصق نص JSON هنا (يستبدل أسئلة البوتات المذكورة فيه)'),
      h('textarea', { rows: 4, dir: 'ltr', oninput: (e) => { A.imp = e.target.value; } }, A.imp),
      h('div', { class: 'yn-row' }, h('button', { type: 'button', class: 'yn-btn blue', onclick: doImport }, 'استيراد')),
      h('div', { class: 'yn-row' }, A.confirmReset
        ? [h('button', { type: 'button', class: 'yn-btn red', onclick: () => act(async () => { await api('POST', '/api/bots-reset'); A.confirmReset = false; }, 'تمت إعادة الإجابات الأصلية.') }, 'تأكيد إعادة الإجابات الأصلية (يحذف تعديلاتك)'),
           h('button', { type: 'button', class: 'yn-btn sec', onclick: () => { A.confirmReset = false; ctx.render(); } }, 'إلغاء')]
        : h('button', { type: 'button', class: 'yn-btn red', onclick: () => { A.confirmReset = true; ctx.render(); } }, 'إعادة الإجابات الأصلية'))),
    h('div', { class: 'rg-hint' }, 'الإعدادات في أعلى الصفحة. حفظ المحتوى هنا محلي على هذا الهاتف فقط.'));
}
