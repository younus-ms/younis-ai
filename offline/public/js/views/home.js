// =====================================================================
// ملف: public/js/views/home.js
// الغرض: الشاشات العامة (بدون تسجيل دخول): الرئيسية، نتائج البحث، محادثة البوت، الدليل المصوّر.
// البيانات: أسماء وألوان وأيقونات البوتات والأدلة من shared/bots-data.js (ثابتة)،
// أما الأسئلة والإجابات فتأتي من الخادم (GET /api/bots) لأن المدير يعدّلها.
// =====================================================================
import { h } from '../dom.js';
import { api } from '../api.js';
import { META, GUIDES } from '/shared/bots-data.js';
import { score } from '../search.js';

export const DISCLAIMER = 'النتائج استرشادية فقط ولا تغني عن دور الطبيب';
const meta = (id) => META.find((m) => m.id === id);
const botOf = (ctx, id) => ctx.bots.find((b) => b.id === id) ?? ctx.bots[0];

// قائمة المصادر تحت كل إجابة. الروابط تُفتح في تبويب جديد بدون تمرير المرجع (noopener).
function sources(list, confirm) {
  if (!list || !list.length) return null;
  return h('div', { class: 'yn-srcs' }, h('b', {}, 'المصادر:'),
    h('ul', {}, list.map((s) => h('li', {}, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.name)))),
    confirm ? h('div', { class: 'yn-confirm' }, 'معلومات التواصل والعناوين تحتاج تأكيدًا بالاتصال قبل الاعتماد عليها.') : null);
}

// ---------------- الرئيسية ----------------
export function homeView(ctx) {
  const input = h('input', { placeholder: 'ابحث في كل المواضيع...', 'aria-label': 'بحث', value: ctx.S.q,
    oninput: (e) => { ctx.S.q = e.target.value; },
    onkeydown: (e) => { if (e.key === 'Enter') doSearch(); } });
  const doSearch = () => { if (ctx.S.q.trim()) { ctx.S.sq = ctx.S.q; ctx.go('search'); } };
  return h('div', {},
    h('div', { class: 'yn-hello' }, 'أهلاً بك', h('small', {}, 'اختر البوت المناسب لسؤالك، أو ابحث مباشرة في كل المواضيع. كل إجابة معها مصدرها.')),
    h('div', { class: 'yn-search' }, input, h('button', { type: 'button', class: 'yn-btn', onclick: doSearch }, 'بحث')),
    h('h2', {}, 'البوتات المتخصصة'),
    h('div', { class: 'yn-grid' }, META.map((m) => h('button', { type: 'button', class: 'yn-card', style: 'background:' + m.color, onclick: () => ctx.openChat(m.id) },
      h('span', { html: m.icon }), h('b', {}, m.name), h('small', {}, GUIDES[m.id] ? 'مع دليل مصوّر' : 'ابدأ المحادثة')))),
    h('button', { type: 'button', class: 'yn-reg', onclick: () => ctx.go('registry') }, h('span', { class: 'yn-regi' }, '▦'),
      h('span', {}, h('b', {}, 'سجل الحالات والإحصاءات'), h('small', {}, 'سجّل حالات برموز مجهولة، وأضف استبيانات تفصيلية، وشاهد لوحة الإحصاءات.'))),
    h('div', { class: 'yn-disc' }, h('b', {}, 'تنبيه مهم: '), DISCLAIMER + '. المعلومات للتوعية ومبنية على مصادر مذكورة تحت كل إجابة، وراجع طبيبك أو الأخصائي قبل أي قرار علاجي.'));
}

// ---------------- نتائج البحث ----------------
export function searchView(ctx) {
  // نحسب درجة كل سؤال في كل البوتات، ونعرض الأعلى (فوق 0.3) بحد أقصى 20 نتيجة.
  const res = [];
  ctx.bots.forEach((b) => b.qa.forEach((x) => { const s = score(ctx.S.sq, x); if (s > 0.3) res.push({ b, x, s }); }));
  res.sort((a, b) => b.s - a.s);
  return h('div', {},
    h('div', { class: 'yn-top' }, h('button', { type: 'button', class: 'yn-btn sec', onclick: () => ctx.go('home') }, 'رجوع'), h('h2', {}, 'نتائج البحث عن: ', ctx.S.sq)),
    res.length
      ? res.slice(0, 20).map((o) => h('div', { class: 'yn-res' }, h('div', { class: 'yn-bn' }, meta(o.b.id)?.name ?? o.b.name), h('b', {}, o.x.q),
          h('div', { class: 'yn-ans' }, o.x.a), sources(o.x.src, o.x.confirm), h('div', { class: 'yn-dl' }, DISCLAIMER)))
      : h('div', { class: 'yn-res' }, 'لا توجد نتائج مطابقة في إجابات البوتات.'));
}

// ---------------- محادثة بوت ----------------
export function chatView(ctx) {
  const S = ctx.S; const bot = botOf(ctx, S.cur); const guide = GUIDES[S.cur];
  // الرد: أفضل سؤال مطابق بدرجة >= 0.4، وإلا نقول بصدق إنه لا توجد إجابة موثقة.
  // سؤال من الأسئلة المقترحة: الإجابة الموثقة مباشرة (فورية، بلا نموذج).
  const ask = (text) => {
    if (!text.trim()) return;
    let best = null; let bs = 0;
    for (const x of bot.qa) { const s = score(text, x); if (s > bs) { bs = s; best = x; } }
    S.msgs.push({ who: 'u', text });
    S.msgs.push(best && bs >= 0.4 ? { who: 'b', text: best.a, qa: best }
      : { who: 'b', text: 'لا توجد إجابة موثقة على هذا السؤال في هذا البوت بعد. جرّب كلمات أخرى أو اسأل طبيبك، ويمكن للمدير إضافة إجابة من واجهة التحكم.' });
    S.ci = ''; ctx.render();
  };
  // سؤال مكتوب: يذهب للخادم (/api/chat) الذي يستعمل النموذج اللغوي إن كان مفعّلًا،
  // ويرجع للبحث الموثق إن لم يكن. نرسل آخر رسائل المحادثة كسياق.
  const busy = S.msgs.some((m) => m.pending);
  const askLlm = async (text) => {
    text = text.trim();
    if (!text || S.msgs.some((m) => m.pending)) return;
    const history = S.msgs.filter((m) => !m.pending && !m.err && (m.who === 'u' || m.who === 'b') && !m.welcome)
      .map((m) => ({ role: m.who === 'u' ? 'user' : 'assistant', content: m.text }));
    S.msgs.push({ who: 'u', text });
    const ph = { who: 'b', text: S.llm ? 'جارٍ التفكير... (قد يستغرق النموذج المحلي بعض الوقت)' : 'جارٍ البحث...', pending: true };
    S.msgs.push(ph); S.ci = ''; ctx.render();
    try {
      const r = await api('POST', '/api/chat', { bot: S.cur, message: text, history });
      Object.assign(ph, { pending: false, text: r.text, src: r.sources, confirm: r.confirm, mode: r.mode, note: r.note });
    } catch (e) { Object.assign(ph, { pending: false, err: true, text: e.message }); }
    ctx.render();
  };
  const input = h('input', { placeholder: 'اكتب سؤالك...', 'aria-label': 'سؤالك', value: S.ci, oninput: (e) => { S.ci = e.target.value; },
    onkeydown: (e) => { if (e.key === 'Enter') askLlm(S.ci); } });
  return h('div', {},
    h('div', { class: 'yn-top' }, h('button', { type: 'button', class: 'yn-btn sec', onclick: () => ctx.go('home') }, 'رجوع'), h('h2', {}, meta(S.cur)?.name ?? bot.name),
      guide ? h('button', { type: 'button', class: 'yn-btn blue', onclick: () => ctx.go('guide') }, 'الدليل المصوّر') : null),
    S.llm ? h('div', { class: 'yn-llm' }, 'الردود المكتوبة يصيغها نموذج لغوي اختياري خارجي من الإجابات الموثقة فقط. قد يخطئ، فراجع المصدر والطبيب.') : null,
    h('div', { class: 'yn-msgs' }, S.msgs.map((m) => h('div', { class: 'yn-m ' + m.who }, h('div', { class: 'yn-ans' }, m.text),
      m.note ? h('div', { class: 'yn-confirm' }, m.note) : null,
      m.qa ? [sources(m.qa.src, m.qa.confirm), h('div', { class: 'yn-dl' }, DISCLAIMER)] : null,
      m.mode && m.mode !== 'none' ? [sources(m.src, m.confirm), h('div', { class: 'yn-dl' }, (m.mode === 'llm' ? 'صياغة نموذج لغوي اختياري خارجي من المصادر أعلاه. ' : '') + DISCLAIMER)] : null))),
    h('div', { class: 'yn-chips' }, bot.qa.slice(0, 6).map((x) => h('button', { type: 'button', class: 'yn-chip', onclick: () => ask(x.q) }, x.q))),
    h('div', { class: 'yn-inp' }, input, h('button', { type: 'button', class: 'yn-btn', onclick: () => askLlm(S.ci), disabled: busy }, 'إرسال')));
}

// ---------------- الدليل المصوّر ----------------
export function guideView(ctx) {
  const g = GUIDES[ctx.S.cur];
  return h('div', {},
    h('div', { class: 'yn-top' }, h('button', { type: 'button', class: 'yn-btn sec', onclick: () => ctx.go('chat') }, 'رجوع للمحادثة'), h('h2', {}, g.title)),
    h('div', { class: 'yn-warn' }, g.intro),
    h('div', { class: 'yn-steps' }, g.steps.map((s, i) => h('div', { class: 'yn-step' }, h('div', { class: 'yn-art', html: s.svg }),
      h('div', {}, h('h3', {}, 'الخطوة ' + (i + 1) + ': ' + s.t), h('p', {}, s.d))))),
    sources(g.src),
    h('div', { class: 'yn-disc' }, DISCLAIMER + '. استشر الطبيب أو أخصائي العلاج الطبيعي قبل تطبيق أي تمرين.'));
}

export { botOf, meta, sources };
