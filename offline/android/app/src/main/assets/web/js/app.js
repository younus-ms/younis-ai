// =====================================================================
// ملف: public/js/app.js
// الغرض: نقطة البداية في المتصفح. يحتفظ بحالة التطبيق (S)، ويرسم الشاشة المناسبة،
// ويحمّل البيانات من الخادم عند الحاجة.
//
// أسلوب العمل: لا مكتبة واجهات. عند كل تغيير نستدعي render() فتُبنى الشاشة من جديد
// من الحالة S. (الكتابة داخل خانات النص لا تستدعي render كي لا يضيع المؤشر.)
// =====================================================================
import { h } from './dom.js';
import { api } from './api.js';
import { homeView, searchView, chatView, guideView, meta, botOf, DISCLAIMER } from './views/home.js';
import { botAdminView } from './views/botadmin.js';
import { authView, registryView } from './views/registry.js';

// ---------------- الحالة العامة ----------------
const S = {
  view: 'home',                // home | search | chat | guide | admin | registry
  q: '', sq: '', cur: '', msgs: [], ci: '', ab: '',
  llm: false, user: null, needsSetup: false, consent: false, consentInfo: null,
  tab: 'stats', msg: '',
  cases: [], open: null, detail: null, pdel: null, fq: '', fdx: '',
  draft: null, svd: null, cons: null, stats: null, users: null, audit: null,
  auth: { user: '', name: '', pw: '', pw2: '', err: '' },
  acct: { msg: '', old: '', pw: '', nu: '', nd: '', np: '' },
  adm: { edit: null, pendingDel: null, imp: '', msg: '', confirmReset: false, exportText: '' },
};
let bots = [];
const root = document.getElementById('root');

// ---------------- الرسم ----------------
function render() {
  const y = window.scrollY;
  const active = document.activeElement;
  const keep = active && active.dataset ? active.dataset.keep : null;
  let body;
  if (S.view === 'home') body = homeView(ctx);
  else if (S.view === 'search') body = searchView(ctx);
  else if (S.view === 'chat') body = chatView(ctx);
  else if (S.view === 'guide') body = guideView(ctx);
  else if (S.view === 'admin') body = botAdminView(ctx);
  else body = S.user ? registryView(ctx) : authView(ctx);

  const nav = (v, icon, label, on) => h('button', { type: 'button', class: on ? 'on' : '', onclick: () => go(v) }, h('i', {}, icon), label);
  root.replaceChildren(h('div', { class: 'yn', dir: 'rtl', lang: 'ar' },
    h('div', { class: 'yn-head' }, h('img', { src: '/logo.png', alt: 'شعار يونس AI: وجه طفل مبتسم' }), h('div', {}, h('h1', {}, 'يونس AI'), h('div', {}, 'مساعدك الذكي لأسرة متلازمة داون'))),
    h('div', { class: 'yn-ribbon' }, 'نسخة محلية على الهاتف، بلا خادم إلزامي. '+DISCLAIMER),
    h('div', { class: 'yn-body' }, body),
    h('div', { class: 'yn-nav' },
      nav('home', '⌂', 'الرئيسية', ['home', 'chat', 'guide'].includes(S.view)),
      nav('search', '⌕', 'بحث', S.view === 'search'),
      nav('registry', '▦', 'السجل', S.view === 'registry'),
      nav('admin', '⚙', 'الإعدادات', S.view === 'admin'))));
  window.scrollTo(0, y);
  if (keep) { const el = root.querySelector(`[data-keep="${keep}"]`); if (el) { el.focus(); } }
}
// إعادة رسم مع الحفاظ على التركيز في خانة بحث (تُستعمل لخانة بحث الحالات).
function renderKeep(name) {
  render();
  const el = root.querySelector('.rg-filter input');
  if (el && name === 'fq') { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
}

// ---------------- التنقل ----------------
function go(v) {
  S.view = v;
  if (v === 'search') S.sq = S.q;
  if (v === 'registry') { enterRegistry(); return; }
  if (v === 'admin') loadBots().then(() => {});
  render(); window.scrollTo(0, 0);
}
function openChat(id) {
  S.cur = id;
  S.msgs = [{ welcome: true, who: 'b', text: `أهلاً بك في بوت «${meta(id)?.name ?? botOf(ctx, id).name}». اكتب سؤالك أو اختر من الأسئلة المقترحة.` }];
  go('chat');
}

// ---------------- التحميل من الخادم ----------------
async function loadBots() { bots = (await api('GET', '/api/bots')).bots; ctx.bots = bots; if (!S.ab && bots[0]) S.ab = bots[0].id; if (!S.cur && bots[0]) S.cur = bots[0].id; }
async function refreshState() {
  const st = await api('GET', '/api/state');
  S.llm = !!st.llm; S.needsSetup = st.needsSetup; S.user = st.user; S.consent = st.consent;
  if (!st.user) { S.cases = []; S.stats = null; S.consentInfo = null; render(); }
  else { render(); }
}
async function loadCases() { S.cases = (await api('GET', '/api/cases')).cases; if (S.open) { try { S.detail = (await api('GET', '/api/cases/' + S.open)).case; } catch { S.open = null; } } S.stats = null; render(); if (S.tab === 'stats') loadStats(); }
async function loadStats() { try { S.stats = await api('GET', '/api/stats'); } catch (e) { S.msg = e.message; } render(); }
async function loadUsers() { S.users = (await api('GET', '/api/users')).users; render(); }
async function loadConsentInfo() { S.consentInfo = (await api('GET', '/api/consent')).consent; S.consent = !!S.consentInfo; }

// الدخول إلى قسم السجل: نحمّل كل ما يلزم حسب الصلاحية.
async function enterRegistry(keepTab) {
  S.view = 'registry';
  await refreshState();
  if (!S.user) return;
  if (!keepTab) S.tab = 'stats';
  await loadConsentInfo();
  await loadCases();
  if (S.user.role === 'admin') await loadUsers();
  render(); window.scrollTo(0, 0);
}
function enterTab(k) {
  if (k === 'stats') { S.stats = null; render(); loadStats(); }
  else if (k === 'acct') { loadConsentInfo().then(() => (S.user.role === 'admin' ? loadUsers() : render())); }
  else render();
}

// بدء إضافة حالة: إن لم توجد موافقة نعرض الموافقة أولًا.
async function startNew() {
  await loadConsentInfo();
  S.msg = S.msg && S.consent ? S.msg : '';
  if (!S.consent) { S.cons = { step: 0, a: {}, tried: false, err: '' }; S.tab = 'consent'; render(); window.scrollTo(0, 0); return; }
  S.draft = { id: null, a: {}, step: 0, tried: false, err: '' }; S.tab = 'new'; render(); window.scrollTo(0, 0);
}
async function loadDemo() {
  try {
    if (!S.consent) { await startNew(); return; }
    const r = await api('POST', '/api/demo');
    S.msg = `تمت إضافة ${r.added} حالة وهمية للتجربة فقط.`; await loadCases(); if (S.user.role === 'admin') await loadUsers();
  } catch (e) { S.msg = e.message; render(); }
}

// كائن مشترك تستعمله كل الشاشات.
const ctx = { S, bots, render, renderKeep, go, openChat, loadBots, loadCases, loadUsers, refreshState, enterRegistry, enterTab, startNew, loadDemo };

// ---------------- التشغيل ----------------
(async () => {
  try {
    await loadBots();
    await refreshState();
    if (S.user) { await loadConsentInfo(); await loadCases(); if (S.user.role === 'admin') await loadUsers(); }
  } catch (e) {
    root.replaceChildren(h('div', { class: 'yn-loading' }, e.message));
    return;
  }
  render();
})();
