// =====================================================================
// ملف: server/routes.js
// الغرض: كل نقاط الواجهة البرمجية (API) التي تتصل بها صفحات الموقع.
//
// طريقة العمل: جدول routes فيه (الطريقة، النمط، مستوى الصلاحية، الدالة).
// مستويات الصلاحية:
//   'public' = بلا تسجيل دخول
//   'user'   = أي مستخدم مسجّل (مدير أو مدخل بيانات)
//   'admin'  = المدير فقط
// الدالة تستقبل ctx = { user, body, params, query } وترجع كائنًا يتحول JSON.
// لرد خاص (مثل ملف CSV أو كوكي) تُرجع { raw: ..., headers: ..., status: ... }.
// =====================================================================
import { db, tx, nextCaseCode, audit } from './db.js';
import { hashPassword, verifyPassword, passwordProblem, createSession, destroySession, cookieHeader,
  isLocked, recordFailure, recordSuccess } from './security.js';
import { cleanCaseAnswers, cleanSurveyAnswers, cleanConsent, cleanUsername, cleanDisplay, cleanQa, ValidationError } from './validate.js';
import { buildStats } from './stats.js';
import { loadDemo, clearDemo } from './demo.js';
import { ALL_Q, complete } from '../shared/case-form-data.js';
import { SURVEYS, SV_IDS, devComplete, devFlat } from '../shared/surveys.js';
import { answer, cleanHistory, getSettings, saveSettings, publicSettings, testConnection, finetuneJsonl } from './llm.js';
import { looksLikePII, PII_MSG, rateLimited } from './security.js';

// خطأ يعرف رمز الحالة HTTP (403 ممنوع، 404 غير موجود ...).
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };

const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const countUsers = () => db.prepare('SELECT COUNT(*) AS c FROM users').get().c;

// ---------------------------------------------------------------------
// أدوات الوصول للحالات مع فحص الملكية:
// المدير يرى كل الحالات، ومدخل البيانات يرى حالاته فقط.
// نرجع 404 (وليس 403) حتى لا نكشف وجود حالة لا يملكها.
// ---------------------------------------------------------------------
function getCaseRow(user, id) {
  const row = db.prepare('SELECT * FROM cases WHERE id = ?').get(Number(id));
  if (!row || (user.role !== 'admin' && row.owner_id !== user.id)) fail(404, 'الحالة غير موجودة.');
  return row;
}
function surveysOf(caseId) {
  const out = {};
  for (const s of db.prepare('SELECT survey_id, answers, done FROM case_surveys WHERE case_id = ?').all(caseId)) {
    const a = JSON.parse(s.answers);
    out[s.survey_id] = { a, done: !!s.done, pct: devComplete(s.survey_id, a) };
  }
  return out;
}
function caseDto(row, withDetail) {
  const a = JSON.parse(row.answers);
  const base = { id: row.id, code: row.code, draft: !!row.is_draft, demo: !!row.is_demo, createdAt: row.created_at, pct: complete(a), sex: a.sex ?? '', age: a.age ?? '', gov: a.gov ?? '', dx: a.dx ?? '' };
  if (!withDetail) return base;
  return { ...base, a, sv: surveysOf(row.id) };
}
function requireConsent(user) {
  const c = db.prepare('SELECT 1 FROM consents WHERE user_id = ?').get(user.id);
  if (!c) fail(403, 'يجب إتمام الموافقة المستنيرة أولًا قبل إضافة الحالات.');
}

// ---------------------------------------------------------------------
// تصدير CSV: BOM في البداية ليفتح إكسل العربية بشكل صحيح، وتهريب علامات الاقتباس.
// ---------------------------------------------------------------------
const esc = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
// حماية من "حقن الصيغ" في إكسل: أي خلية تبدأ بـ = + - @ نضع قبلها علامة '
const safe = (s) => (/^[=+\-@\t\r]/.test(String(s)) ? "'" + s : s);
const csv = (rows) => '\uFEFF' + rows.map((r) => r.map((c) => esc(safe(c))).join(',')).join('\r\n');

// ---------------------------------------------------------------------
// تعريف المسارات
// ---------------------------------------------------------------------
export const routes = [];
const route = (method, pattern, level, fn) => {
  // نحوّل /api/cases/:id إلى تعبير نمطي ونحفظ أسماء المعاملات.
  const names = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, n) => { names.push(n); return '([^/]+)'; }) + '$');
  routes.push({ method, re, names, level, fn });
};

// ====== الحالة العامة والدخول ======
route('GET', '/api/state', 'public', ({ user }) => ({
  needsSetup: countUsers() === 0,
  user: user ? { id: user.id, username: user.username, display: user.display, role: user.role } : null,
  consent: user ? !!db.prepare('SELECT 1 FROM consents WHERE user_id=?').get(user.id) : false,
  llm: getSettings().enabled,           // هل النموذج اللغوي مفعّل؟ (لإظهار شارة في المحادثة)
}));

// إنشاء أول مدير: يعمل فقط عندما لا يوجد أي مستخدم. بعدها يُغلق نهائيًا.
route('POST', '/api/setup', 'public', ({ body }) => {
  if (countUsers() > 0) fail(403, 'تم إنشاء المدير مسبقًا.');
  const username = cleanUsername(body.username);
  const display = cleanDisplay(body.display);
  const p = passwordProblem(body.password); if (p) fail(400, p);
  if (body.password !== body.password2) fail(400, 'كلمتا المرور غير متطابقتين.');
  const r = db.prepare("INSERT INTO users(username,display,role,pw_hash,created_at) VALUES(?,?, 'admin', ?, ?)")
    .run(username, display, hashPassword(body.password), Date.now());
  const user = { id: Number(r.lastInsertRowid), username };
  audit(user, 'setup', 'إنشاء المدير الأول');
  return { raw: { ok: true }, headers: { 'Set-Cookie': cookieHeader(createSession(user.id)) } };
});

route('POST', '/api/login', 'public', ({ body }) => {
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(body.username ?? '').trim());
  // رسالة واحدة لكل الأخطاء حتى لا نكشف هل اسم المستخدم موجود أم لا.
  const generic = 'اسم المستخدم أو كلمة المرور غير صحيحة.';
  if (!u) { verifyPassword('x', hashPassword('y')); fail(401, generic); }   // نضيّع نفس الوقت تقريبًا
  if (isLocked(u)) fail(429, 'تم قفل الحساب مؤقتًا بعد محاولات خاطئة كثيرة. حاول بعد 15 دقيقة.');
  if (typeof body.password !== 'string' || !verifyPassword(body.password, u.pw_hash)) {
    recordFailure(u); audit(u, 'login_failed'); fail(401, generic);
  }
  recordSuccess(u); audit(u, 'login');
  return { raw: { ok: true }, headers: { 'Set-Cookie': cookieHeader(createSession(u.id)) } };
});

route('POST', '/api/logout', 'user', ({ user }) => {
  destroySession(user.token);
  return { raw: { ok: true }, headers: { 'Set-Cookie': cookieHeader('', true) } };
});

// ====== البوتات (قراءة عامة) ======
function botsDto() {
  const bots = db.prepare('SELECT id, name FROM bots ORDER BY pos').all();
  const qa = db.prepare('SELECT id, bot_id, q, a, tags, confirm, src FROM bot_qa ORDER BY pos, id').all();
  return bots.map((b) => ({ id: b.id, name: b.name,
    qa: qa.filter((x) => x.bot_id === b.id).map((x) => ({ id: x.id, q: x.q, a: x.a, tags: x.tags, confirm: !!x.confirm, src: JSON.parse(x.src) })) }));
}
route('GET', '/api/bots', 'public', () => ({ bots: botsDto() }));

// ====== الموافقة المستنيرة ======
route('GET', '/api/consent', 'user', ({ user }) => {
  const c = db.prepare('SELECT version, who, sub, research, findings, at FROM consents WHERE user_id=?').get(user.id);
  return { consent: c ?? null };
});
route('POST', '/api/consent', 'user', ({ user, body }) => {
  const c = cleanConsent(body);
  db.prepare(`INSERT INTO consents(user_id,version,who,sub,research,findings,at) VALUES(?,?,?,?,?,?,?)
              ON CONFLICT(user_id) DO UPDATE SET version=excluded.version, who=excluded.who, sub=excluded.sub,
              research=excluded.research, findings=excluded.findings, at=excluded.at`)
    .run(user.id, c.version, c.who, c.sub, c.research, c.findings, Date.now());
  audit(user, 'consent_given');
  return { ok: true };
});
route('DELETE', '/api/consent', 'user', ({ user }) => {
  db.prepare('DELETE FROM consents WHERE user_id=?').run(user.id);
  audit(user, 'consent_withdrawn');
  return { ok: true };
});

// ====== الحالات ======
route('GET', '/api/cases', 'user', ({ user }) => {
  const rows = user.role === 'admin'
    ? db.prepare('SELECT * FROM cases ORDER BY id DESC').all()
    : db.prepare('SELECT * FROM cases WHERE owner_id = ? ORDER BY id DESC').all(user.id);
  return { cases: rows.map((r) => caseDto(r, false)) };
});
route('GET', '/api/cases/:id', 'user', ({ user, params }) => ({ case: caseDto(getCaseRow(user, params.id), true) }));

route('POST', '/api/cases', 'user', ({ user, body }) => {
  requireConsent(user);
  const draft = !!body.draft;
  const a = cleanCaseAnswers(body.answers, draft);
  const now = Date.now();
  const id = tx(() => Number(db.prepare('INSERT INTO cases(code,owner_id,is_draft,is_demo,answers,created_at,updated_at) VALUES(?,?,?,0,?,?,?)')
    .run(nextCaseCode(), user.id, draft ? 1 : 0, JSON.stringify(a), now, now).lastInsertRowid));
  audit(user, 'case_create', 'id=' + id);
  return { case: caseDto(getCaseRow(user, id), true) };
});
route('PUT', '/api/cases/:id', 'user', ({ user, params, body }) => {
  const row = getCaseRow(user, params.id);
  const draft = !!body.draft;
  const a = cleanCaseAnswers(body.answers, draft);
  db.prepare('UPDATE cases SET answers=?, is_draft=?, updated_at=? WHERE id=?').run(JSON.stringify(a), draft ? 1 : 0, Date.now(), row.id);
  audit(user, 'case_update', 'id=' + row.id);
  return { case: caseDto(getCaseRow(user, row.id), true) };
});
route('DELETE', '/api/cases/:id', 'user', ({ user, params }) => {
  const row = getCaseRow(user, params.id);
  db.prepare('DELETE FROM cases WHERE id=?').run(row.id);     // الاستبيانات تُحذف تلقائيًا (ON DELETE CASCADE)
  audit(user, 'case_delete', row.code);
  return { ok: true };
});

route('PUT', '/api/cases/:id/surveys/:sid', 'user', ({ user, params, body }) => {
  const row = getCaseRow(user, params.id);
  if (!SV_IDS.includes(params.sid)) fail(404, 'استبيان غير موجود.');
  const a = cleanSurveyAnswers(params.sid, body.answers);
  db.prepare(`INSERT INTO case_surveys(case_id,survey_id,answers,done,updated_at) VALUES(?,?,?,?,?)
              ON CONFLICT(case_id,survey_id) DO UPDATE SET answers=excluded.answers, done=excluded.done, updated_at=excluded.updated_at`)
    .run(row.id, params.sid, JSON.stringify(a), body.done ? 1 : 0, Date.now());
  audit(user, 'survey_save', `${row.code}/${params.sid}`);
  return { case: caseDto(getCaseRow(user, row.id), true) };
});

// ====== الإحصاءات (مجمّعة، تُحجب تحت 5 حالات) ======
route('GET', '/api/stats', 'user', () => buildStats());

// ====== الحساب ======
route('POST', '/api/account/password', 'user', ({ user, body }) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
  if (!verifyPassword(String(body.old ?? ''), u.pw_hash)) fail(401, 'كلمة المرور الحالية غير صحيحة.');
  const p = passwordProblem(body.password); if (p) fail(400, p);
  db.prepare('UPDATE users SET pw_hash=? WHERE id=?').run(hashPassword(body.password), user.id);
  audit(user, 'password_change');
  return { ok: true };
});
// حذف الحساب وكل حالاته: لمدخل البيانات فقط (المدير يُحذف فقط بأن تمسح ملف القاعدة).
route('DELETE', '/api/account', 'user', ({ user }) => {
  if (user.role === 'admin') fail(400, 'لا يمكن حذف حساب المدير من هنا.');
  audit(user, 'account_delete');
  db.prepare('DELETE FROM users WHERE id=?').run(user.id);
  return { raw: { ok: true }, headers: { 'Set-Cookie': cookieHeader('', true) } };
});

// ====== التصدير (للمدير فقط، ويُسجَّل في التدقيق) ======
route('GET', '/api/export/cases.csv', 'admin', ({ user }) => {
  const rows = db.prepare('SELECT code, answers FROM cases WHERE is_draft=0 ORDER BY id').all();
  audit(user, 'export', 'cases');
  const out = [['الرمز', ...ALL_Q.map((q) => q.label)],
    ...rows.map((r) => { const a = JSON.parse(r.answers); return [r.code, ...ALL_Q.map((q) => arr(a[q.k]).join(' | '))]; })];
  return { csvText: csv(out), filename: 'younis-cases.csv' };
});
route('GET', '/api/export/survey/:sid.csv', 'admin', ({ user, params }) => {
  if (!SV_IDS.includes(params.sid)) fail(404, 'استبيان غير موجود.');
  const rows = db.prepare(`SELECT c.code, s.answers FROM case_surveys s JOIN cases c ON c.id=s.case_id
                           WHERE s.survey_id=? AND s.done=1 AND c.is_draft=0 ORDER BY c.id`).all(params.sid)
    .map((r) => ({ code: r.code, f: devFlat(params.sid, JSON.parse(r.answers)) }));
  const keys = [...new Set(rows.flatMap((x) => Object.keys(x.f)))];
  audit(user, 'export', 'survey ' + params.sid);
  return { csvText: csv([['الرمز', ...keys], ...rows.map((x) => [x.code, ...keys.map((k) => x.f[k] ?? '')])]), filename: `younis-${params.sid}.csv` };
});

// ====== إدارة المستخدمين (للمدير) ======
route('GET', '/api/users', 'admin', () => ({
  users: db.prepare(`SELECT u.id, u.username, u.display, u.role, u.created_at AS createdAt,
      (SELECT COUNT(*) FROM cases c WHERE c.owner_id=u.id) AS cases FROM users u ORDER BY u.id`).all(),
}));
route('POST', '/api/users', 'admin', ({ user, body }) => {
  const username = cleanUsername(body.username);
  const display = cleanDisplay(body.display);
  const p = passwordProblem(body.password); if (p) fail(400, p);
  if (db.prepare('SELECT 1 FROM users WHERE username=?').get(username)) fail(409, 'اسم المستخدم مستخدم من قبل.');
  db.prepare("INSERT INTO users(username,display,role,pw_hash,created_at) VALUES(?,?, 'entry', ?, ?)")
    .run(username, display, hashPassword(body.password), Date.now());
  audit(user, 'user_create', username);
  return { ok: true };
});
route('POST', '/api/users/:id/password', 'admin', ({ user, params, body }) => {
  const p = passwordProblem(body.password); if (p) fail(400, p);
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(Number(params.id));
  if (!u) fail(404, 'المستخدم غير موجود.');
  db.prepare('UPDATE users SET pw_hash=?, failed=0, locked_until=0 WHERE id=?').run(hashPassword(body.password), u.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);      // نُخرجه من كل الجلسات
  audit(user, 'password_reset', u.username);
  return { ok: true };
});
route('DELETE', '/api/users/:id', 'admin', ({ user, params }) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(Number(params.id));
  if (!u) fail(404, 'المستخدم غير موجود.');
  if (u.role === 'admin') fail(400, 'لا يمكن حذف المدير.');
  db.prepare('DELETE FROM users WHERE id=?').run(u.id);              // يحذف حالاته أيضًا (CASCADE)
  audit(user, 'user_delete', u.username);
  return { ok: true };
});
route('GET', '/api/audit', 'admin', () => ({
  log: db.prepare('SELECT at, username, action, detail FROM audit_log ORDER BY id DESC LIMIT 200').all(),
}));

// ====== البيانات التجريبية (للمدير) ======
route('POST', '/api/demo', 'admin', ({ user }) => {
  requireConsent(user);
  const n = loadDemo(user.id);
  audit(user, 'demo_load', String(n));
  return { ok: true, added: n };
});
route('DELETE', '/api/demo', 'admin', ({ user }) => {
  const n = clearDemo();
  audit(user, 'demo_clear', String(n));
  return { ok: true, removed: n };
});

// ====== تدريب البوتات (للمدير) ======
route('POST', '/api/bots/:id/qa', 'admin', ({ user, params, body }) => {
  if (!db.prepare('SELECT 1 FROM bots WHERE id=?').get(params.id)) fail(404, 'بوت غير موجود.');
  const x = cleanQa(body);
  const pos = db.prepare('SELECT COALESCE(MAX(pos),0)+1 AS p FROM bot_qa WHERE bot_id=?').get(params.id).p;
  db.prepare('INSERT INTO bot_qa(bot_id,q,a,tags,confirm,src,pos) VALUES(?,?,?,?,?,?,?)')
    .run(params.id, x.q, x.a, x.tags, x.confirm, JSON.stringify(x.src), pos);
  audit(user, 'qa_add', params.id);
  return { ok: true };
});
route('PUT', '/api/qa/:id', 'admin', ({ user, params, body }) => {
  const x = cleanQa(body);
  const r = db.prepare('UPDATE bot_qa SET q=?, a=?, tags=?, confirm=?, src=? WHERE id=?')
    .run(x.q, x.a, x.tags, x.confirm, JSON.stringify(x.src), Number(params.id));
  if (!r.changes) fail(404, 'السؤال غير موجود.');
  audit(user, 'qa_edit', params.id);
  return { ok: true };
});
route('DELETE', '/api/qa/:id', 'admin', ({ user, params }) => {
  db.prepare('DELETE FROM bot_qa WHERE id=?').run(Number(params.id));
  audit(user, 'qa_delete', params.id);
  return { ok: true };
});
route('GET', '/api/bots-export', 'admin', () => ({ app: 'younis-ai', version: 3, bots: botsDto().map((b) => ({ id: b.id, name: b.name, qa: b.qa.map(({ q, a, tags, confirm, src }) => ({ q, a, tags, confirm, src })) })) }));
// الاستيراد يستبدل أسئلة البوتات الموجودة بالمستورد (البوت غير المذكور يبقى كما هو).
route('POST', '/api/bots-import', 'admin', ({ user, body }) => {
  const bots = Array.isArray(body) ? body : body?.bots;
  if (!Array.isArray(bots)) fail(400, 'ملف غير صالح.');
  const cleaned = bots.map((b) => {
    if (!b || typeof b.id !== 'string' || !Array.isArray(b.qa)) fail(400, 'ملف غير صالح.');
    if (!db.prepare('SELECT 1 FROM bots WHERE id=?').get(b.id)) fail(400, 'بوت غير معروف في الملف: ' + b.id.slice(0, 30));
    return { id: b.id, qa: b.qa.map(cleanQa) };
  });
  tx(() => {
    for (const b of cleaned) {
      db.prepare('DELETE FROM bot_qa WHERE bot_id=?').run(b.id);
      b.qa.forEach((x, i) => db.prepare('INSERT INTO bot_qa(bot_id,q,a,tags,confirm,src,pos) VALUES(?,?,?,?,?,?,?)')
        .run(b.id, x.q, x.a, x.tags, x.confirm, JSON.stringify(x.src), i));
    }
  });
  audit(user, 'bots_import', String(cleaned.length));
  return { ok: true };
});
// إعادة كل البوتات إلى الإجابات الأصلية المرفقة مع البرنامج.
route('POST', '/api/bots-reset', 'admin', async ({ user }) => {
  db.prepare('DELETE FROM bots').run();                              // CASCADE يحذف الأسئلة
  const { seedBots } = await import('./db.js');
  seedBots();
  audit(user, 'bots_reset');
  return { ok: true };
});

// ====== المحادثة بالنموذج اللغوي (عامة، بلا تسجيل دخول مثل بقية البوتات) ======
// تحدّ أشد من الحد العام لأن كل طلب يستهلك موارد جهازك: 20 سؤالًا في الدقيقة لكل عنوان.
route('POST', '/api/chat', 'public', async ({ body, req }) => {
  if (rateLimited('chat:' + (req?.socket?.remoteAddress ?? '?'), 20)) fail(429, 'أسئلة كثيرة، انتظر قليلًا.');
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 500) fail(400, 'اكتب سؤالًا من 1 إلى 500 حرف.');
  if (looksLikePII(message)) fail(400, PII_MSG);        // نفس قاعدة الخصوصية: لا هواتف ولا بريد ولا روابط
  const botId = typeof body.bot === 'string' ? body.bot : '';
  return await answer({ bots: botsDto(), botId, message, history: cleanHistory(body.history) });
});

// ====== إعدادات النموذج اللغوي (للمدير) ======
route('GET', '/api/llm', 'admin', () => ({ settings: publicSettings() }));
route('PUT', '/api/llm', 'admin', ({ user, body }) => {
  const s = saveSettings(body);
  audit(user, 'llm_settings', `${s.enabled ? 'on' : 'off'} ${s.model}`.slice(0, 80));   // لا نسجّل المفتاح
  return { settings: publicSettings(s) };
});
route('POST', '/api/llm/test', 'admin', async ({ user }) => {
  const r = await testConnection();
  audit(user, 'llm_test', r.ok ? 'ok' : 'fail');
  return r;
});
route('GET', '/api/llm/finetune.jsonl', 'admin', ({ user }) => {
  audit(user, 'export', 'finetune');
  return { fileText: finetuneJsonl(botsDto()), filename: 'younis-finetune.jsonl', contentType: 'application/jsonl; charset=utf-8' };
});

export { HttpError, ValidationError };
