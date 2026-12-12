// =====================================================================
// ملف: tests/smoke.mjs
// الغرض: اختبار سريع آلي للخادم: يشغّل نسخة على قاعدة بيانات مؤقتة ثم
// يجرّب أهم السيناريوهات (إنشاء المدير، الموافقة، الحالات، الاستبيانات،
// حجب الإحصاءات تحت 5 حالات، فصل صلاحيات المستخدمين، رفض البيانات الشخصية).
// التشغيل:  npm test
// =====================================================================
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { SELF } from '../shared/consent.js';

const dir = mkdtempSync(join(tmpdir(), 'younis-'));
const PORT = 3100 + Math.floor(Math.random() * 500);
const base = `http://127.0.0.1:${PORT}`;
const srv = spawn(process.execPath, ['server/server.js'], { env: { ...process.env, PORT: String(PORT), YOUNIS_DB: join(dir, 't.db') }, stdio: 'pipe' });
await new Promise((ok) => srv.stdout.on('data', (d) => String(d).includes('يعمل') && ok()));

// عميل صغير يحتفظ بالكوكي مثل المتصفح.
function client() {
  let cookie = '';
  return async (method, path, body, extra = {}) => {
    const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'younis', ...(cookie ? { Cookie: cookie } : {}), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, data: ct.includes('json') ? await r.json() : await r.text() };
  };
}
let passed = 0;
const ok = (name) => { passed++; console.log('  ✓ ' + name); };

try {
  const admin = client();
  let r = await admin('GET', '/api/state');
  assert.equal(r.data.needsSetup, true); ok('أول تشغيل يطلب إنشاء المدير');

  r = await admin('POST', '/api/setup', { username: 'admin', display: 'المدير', password: '12345678', password2: '12345678' });
  assert.equal(r.status, 200);
  r = await admin('POST', '/api/setup', { username: 'x', password: '12345678', password2: '12345678' });
  assert.equal(r.status, 403); ok('إنشاء المدير مرة واحدة فقط');

  r = await fetch(base + '/api/cases', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 403); ok('رفض الطلب بدون رأس الحماية');

  r = await admin('POST', '/api/cases', { answers: {}, draft: true });
  assert.equal(r.status, 403); ok('لا حالات قبل الموافقة');

  const consent = { who: SELF, terms: 'نعم', research: 'لا', findings: 'لا', init: 'م س' };
  r = await admin('POST', '/api/consent', { ...consent, terms: 'لا' });
  assert.equal(r.status, 400);
  r = await admin('POST', '/api/consent', consent);
  assert.equal(r.status, 200); ok('الموافقة المستنيرة (ورفض عدم الموافقة على الشروط)');

  r = await admin('POST', '/api/cases', { answers: { sex: 'ذكر' }, draft: false });
  assert.equal(r.status, 400); ok('رفض حالة ناقصة غير مسودة');
  r = await admin('POST', '/api/cases', { answers: { sex: 'ذكر', hack: '1' }, draft: true });
  assert.equal(r.status, 400); ok('رفض مفتاح غير معروف');
  r = await admin('POST', '/api/cases', { answers: { sex: 'ذكر' }, draft: true });
  assert.equal(r.data.case.code, 'DS-0001'); ok('حفظ مسودة برمز مجهول DS-0001');

  // لا حقول اسم/هاتف في تعريف الاستبيان.
  const { ALL_Q } = await import('../shared/case-form-data.js');
  assert.ok(!ALL_Q.some((q) => /(اسم|هاتف|موبايل|رقم قومي|بطاقة|عنوان)/.test(q.label.replace('بدون عنوان تفصيلي', ''))));
  ok('لا توجد خانات اسم أو هاتف أو رقم قومي في النموذج');

  // نص حر فيه رقم هاتف يُرفض.
  const cid = r.data.case.id;
  const { SURVEYS } = await import('../shared/surveys.js');
  const sid = Object.keys(SURVEYS).find((s) => SURVEYS[s].steps.some((st) => st.qs.some((q) => q.t === 'text')));
  const tq = SURVEYS[sid].steps.flatMap((s) => s.qs).find((q) => q.t === 'text');
  r = await admin('PUT', `/api/cases/${cid}/surveys/${sid}`, { answers: { [tq.k]: '٠١٠٠٧٢١٦٦٦٢' }, done: false });
  assert.equal(r.status, 400); ok('رفض رقم هاتف (حتى بالأرقام العربية) في النص الحر');
  r = await admin('PUT', `/api/cases/${cid}/surveys/${sid}`, { answers: { [tq.k]: 'نص عادي' }, done: false });
  assert.equal(r.status, 200); ok('حفظ نص عادي في استبيان');

  r = await admin('GET', '/api/stats'); assert.equal(r.data.ok, false); ok('الإحصاءات محجوبة تحت 5 حالات مكتملة');

  r = await admin('POST', '/api/demo'); assert.equal(r.data.added, 36);
  r = await admin('GET', '/api/stats');
  assert.equal(r.data.ok, true); assert.ok(r.data.n >= 36);
  const small = JSON.stringify(r.data).match(/\[\"[^\"]+\",([1-4])\]/);
  assert.equal(small, null); ok('تحميل 36 حالة وهمية وظهور الإحصاءات بدون أي مجموعة أقل من 5');
  assert.equal(r.data.surveys.length, 7); ok('إحصاءات الاستبيانات السبعة');

  // مدخل بيانات: يرى حالاته فقط.
  r = await admin('POST', '/api/users', { username: 'entry1', display: 'مدخل', password: 'abcdefgh' }); assert.equal(r.status, 200);
  const e = client();
  r = await e('POST', '/api/login', { username: 'entry1', password: 'bad' }); assert.equal(r.status, 401);
  r = await e('POST', '/api/login', { username: 'entry1', password: 'abcdefgh' }); assert.equal(r.status, 200);
  r = await e('GET', '/api/cases'); assert.equal(r.data.cases.length, 0);
  r = await e('GET', `/api/cases/${cid}`); assert.equal(r.status, 404);
  r = await e('GET', '/api/export/cases.csv'); assert.equal(r.status, 403);
  r = await e('POST', '/api/demo'); assert.equal(r.status, 403);
  r = await e('GET', '/api/users'); assert.equal(r.status, 403); ok('مدخل البيانات لا يرى حالات غيره ولا ينفذ عمليات المدير');

  // قفل الحساب بعد 5 محاولات.
  const l = client();
  for (let i = 0; i < 5; i++) await l('POST', '/api/login', { username: 'entry1', password: 'wrong' + i });
  r = await l('POST', '/api/login', { username: 'entry1', password: 'abcdefgh' }); assert.equal(r.status, 429); ok('قفل الحساب بعد 5 محاولات خاطئة');

  r = await admin('GET', '/api/export/cases.csv');
  assert.equal(r.status, 200); assert.ok(r.data.includes('DS-0002')); ok('تصدير CSV (للمدير)');
  r = await admin('GET', '/api/export/survey/dev.csv'); assert.equal(r.status, 200);

  r = await admin('GET', '/api/audit'); assert.ok(r.data.log.length > 5); ok('سجل التدقيق يعمل');

  r = await admin('GET', '/api/bots'); assert.ok(r.data.bots.length >= 7 && r.data.bots[0].qa.length > 0);
  const bid = r.data.bots[0].id;
  r = await admin('POST', `/api/bots/${bid}/qa`, { q: 'سؤال اختبار', a: 'إجابة', src: [{ name: 'x', url: 'javascript:alert(1)' }] }); assert.equal(r.status, 400);
  r = await admin('POST', `/api/bots/${bid}/qa`, { q: 'سؤال اختبار', a: 'إجابة', src: [{ name: 'مصدر', url: 'https://example.org' }] }); assert.equal(r.status, 200);
  const pub = client(); r = await pub('GET', '/api/bots'); assert.ok(JSON.stringify(r.data).includes('سؤال اختبار')); ok('تدريب البوت (وقراءة عامة، ورفض روابط javascript:)');

  r = await admin('DELETE', '/api/demo'); assert.equal(r.data.removed, 36);
  r = await admin('GET', '/api/stats'); assert.equal(r.data.ok, false); ok('حذف البيانات الوهمية فقط');

  const idx = await fetch(base + '/'); assert.equal(idx.status, 200);
  const trav = await fetch(base + '/shared/../server/db.js'); assert.notEqual(trav.status, 200); ok('منع الخروج من مجلد الملفات');

  console.log(`\nنجح ${passed} اختبارًا.`);
} catch (e) {
  console.error('فشل الاختبار:', e);
  process.exitCode = 1;
} finally {
  srv.kill(); rmSync(dir, { recursive: true, force: true });
}
