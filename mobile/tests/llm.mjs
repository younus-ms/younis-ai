// اختبار النموذج اللغوي بخادم وهمي متوافق مع OpenAI (لا يشغّل نموذجًا حقيقيًا).
// التشغيل:  npm run test:llm
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

let mockReply = 'رد تجريبي من النموذج.'; let mockFail = false; let lastReq = null; let calls = 0;
const mock = createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    calls++; lastReq = { auth: req.headers.authorization, body: JSON.parse(b || '{}') };
    if (mockFail) { res.writeHead(500); return res.end('boom'); }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: mockReply } }] }));
  });
});
await new Promise((ok) => mock.listen(0, '127.0.0.1', ok));
const MP = mock.address().port;

const dir = mkdtempSync(join(tmpdir(), 'younis-llm-'));
const PORT = 3600 + Math.floor(Math.random() * 300);
const base = `http://127.0.0.1:${PORT}`;
const srv = spawn(process.execPath, ['server/server.js'], { env: { ...process.env, PORT: String(PORT), YOUNIS_DB: join(dir, 't.db') }, stdio: 'pipe' });
await new Promise((ok) => srv.stdout.on('data', (d) => String(d).includes('يعمل') && ok()));
function client() {
  let cookie = '';
  return async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'younis', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, data: ct.includes('json') && !ct.includes('jsonl') ? await r.json() : await r.text(), ct };
  };
}
let passed = 0; const ok = (n) => { passed++; console.log('  ✓ ' + n); };
try {
  const admin = client(); const anon = client();
  await admin('POST', '/api/setup', { username: 'admin', display: 'المدير', password: '12345678', password2: '12345678' });
  const bots = (await anon('GET', '/api/bots')).data.bots;
  const bot = bots.find((b) => b.qa.length); const qa = bot.qa[0];

  let r = await anon('POST', '/api/chat', { bot: bot.id, message: qa.q });
  assert.equal(r.status, 200); assert.equal(r.data.mode, 'search'); assert.equal(r.data.text, qa.a); assert.equal(calls, 0);
  ok('النموذج مغلق افتراضيًا: بحث موثق بلا أي اتصال خارجي');

  for (const [m, u] of [['GET', '/api/llm'], ['PUT', '/api/llm'], ['POST', '/api/llm/test'], ['GET', '/api/llm/finetune.jsonl']]) {
    r = await anon(m, u, m === 'PUT' ? { enabled: true } : undefined); assert.ok([401, 403].includes(r.status), u);
  }
  ok('إعدادات النموذج وتصدير الضبط للمدير فقط');

  r = await admin('PUT', '/api/llm', { enabled: true, baseUrl: `http://127.0.0.1:${MP}/v1`, model: 'qwen2.5:7b', apiKey: 'sk-secret-123', temperature: 0.2, maxTokens: 300 });
  assert.equal(r.status, 200); assert.equal(r.data.settings.hasKey, true);
  assert.ok(!JSON.stringify(r.data).includes('sk-secret-123'));
  r = await admin('GET', '/api/llm'); assert.ok(!JSON.stringify(r.data).includes('sk-secret-123'));
  r = await admin('PUT', '/api/llm', { enabled: true, baseUrl: `http://127.0.0.1:${MP}/v1`, model: 'qwen2.5:7b', apiKey: '' });
  assert.equal(r.data.settings.hasKey, true); ok('المفتاح لا يعود للمتصفح، والفارغ يبقي القديم');
  r = await admin('PUT', '/api/llm', { baseUrl: 'ftp://x', model: 'm' }); assert.equal(r.status, 400);
  r = await admin('PUT', '/api/llm', { baseUrl: `http://127.0.0.1:${MP}/v1`, model: 'm', temperature: 9 }); assert.equal(r.status, 400);
  await admin('PUT', '/api/llm', { enabled: true, baseUrl: `http://127.0.0.1:${MP}/v1`, model: 'qwen2.5:7b' });
  ok('رفض عنوان أو إعدادات غير صالحة');

  r = await admin('POST', '/api/llm/test'); assert.equal(r.data.ok, true); assert.equal(lastReq.auth, 'Bearer sk-secret-123'); ok('اختبار الاتصال ينجح ويرسل المفتاح');

  mockReply = 'هذه صياغة النموذج المعتمدة على المعلومات.';
  r = await anon('POST', '/api/chat', { bot: bot.id, message: qa.q + ' لو سمحت', history: [{ role: 'user', content: 'مرحبا' }] });
  assert.equal(r.data.mode, 'llm'); assert.equal(r.data.text, mockReply); assert.ok(r.data.sources.length >= 0);
  const sys = lastReq.body.messages.map((m) => m.content).join('\n'); assert.ok(sys.includes(qa.a.slice(0, 20)));
  ok('الرد يمر عبر النموذج مع المعلومات الموثقة في السياق');

  mockReply = 'اتصل بنا على 01012345678 الآن';
  r = await anon('POST', '/api/chat', { bot: bot.id, message: qa.q });
  assert.ok(!/01012345678/.test(r.data.text)); ok('حارس: رد فيه رقم هاتف مخترع لا يصل للمستخدم');

  mockFail = true;
  r = await anon('POST', '/api/chat', { bot: bot.id, message: qa.q });
  assert.equal(r.status, 200); assert.equal(r.data.mode, 'search'); assert.equal(r.data.text, qa.a); ok('عند فشل النموذج: رجوع للإجابة الموثقة');
  mockFail = false;

  const before = calls;
  r = await anon('POST', '/api/chat', { bot: bot.id, message: 'رقمي 01012345678' }); assert.equal(r.status, 400);
  r = await anon('POST', '/api/chat', { bot: bot.id, message: '' }); assert.equal(r.status, 400);
  r = await anon('POST', '/api/chat', { bot: bot.id, message: 'ا'.repeat(501) }); assert.equal(r.status, 400);
  assert.equal(calls, before); ok('رفض البيانات الشخصية والرسائل الفارغة والطويلة قبل أي اتصال بالنموذج');

  mockReply = 'جواب عام';
  r = await anon('POST', '/api/chat', { bot: bot.id, message: 'كيف حال الطقس في المريخ غدا زززززز' });
  assert.equal(r.data.mode, 'none'); ok('سؤال بلا معلومة موثقة: لا اختراع (والوضع العام مغلق)');
  await admin('PUT', '/api/llm', { enabled: true, baseUrl: `http://127.0.0.1:${MP}/v1`, model: 'qwen2.5:7b', allowGeneral: true });
  r = await anon('POST', '/api/chat', { bot: bot.id, message: 'كيف حال الطقس في المريخ غدا زززززز' });
  assert.equal(r.data.mode, 'general'); assert.ok(r.data.note.includes('بلا مصدر')); ok('الوضع العام يظهر بتنبيه أنه بلا مصدر');

  r = await admin('GET', '/api/llm/finetune.jsonl'); assert.equal(r.status, 200); assert.ok(r.ct.includes('jsonl'));
  const lines = r.data.trim().split('\n'); assert.ok(lines.length >= 99); const o = JSON.parse(lines[0]); assert.ok(o.messages.length === 3); ok('تصدير JSONL صالح (' + lines.length + ' سطرًا)');

  r = await anon('GET', '/api/state'); assert.equal(r.data.llm, true); ok('الحالة العامة تعرض تفعيل النموذج');
  console.log(`\nنجح ${passed} اختبارًا.`);
} catch (e) { console.error('فشل:', e); process.exitCode = 1; }
finally { srv.kill(); mock.close(); }
