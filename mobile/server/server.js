// =====================================================================
// ملف: server/server.js
// الغرض: نقطة تشغيل البرنامج. خادم HTTP صغير يقوم بثلاثة أشياء:
//   1) يقدّم ملفات الواجهة (مجلد public) والبيانات المشتركة (مجلد shared).
//   2) يستقبل طلبات /api/... وينفذها عبر routes.js.
//   3) يضيف رؤوس الأمان ويحدّ المعدل ويفحص الطلبات المعدِّلة للبيانات.
//
// التشغيل:  node server/server.js   (أو npm start)
// متغيرات اختيارية: PORT (3000)، HOST (127.0.0.1)، YOUNIS_DB (مسار الملف)
// =====================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { routes, HttpError } from './routes.js';
import { userFromRequest, rateLimited } from './security.js';
import { ValidationError } from './validate.js';
import { LlmInputError } from './llm.js';
import { DB_PATH } from './db.js';

const here = dirname(fileURLToPath(import.meta.url));
const PUBLIC = resolve(here, '..', 'public');
const SHARED = resolve(here, '..', 'shared');
const PORT = Number(process.env.PORT || 3000);
// 127.0.0.1 = متاح من هذا الجهاز فقط (الأكثر أمانًا). لفتحه على الشبكة: HOST=0.0.0.0
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

// رؤوس الأمان: تمنع تحميل سكربتات من خارج الموقع، وتمنع وضع الموقع داخل إطار موقع آخر،
// وتمنع تخزين الصفحات الحساسة في ذاكرة المتصفح.
const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY, ...headers });
  res.end(body);
}
const sendJson = (res, status, obj, headers = {}) =>
  send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', ...headers });

// قراءة جسم الطلب كـ JSON بحد أقصى 2 ميجابايت.
function readBody(req) {
  return new Promise((ok, no) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 2_000_000) { no(new HttpError(413, 'الطلب كبير جدًا.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return ok({});
      try { ok(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { no(new HttpError(400, 'صيغة JSON غير صالحة.')); }
    });
    req.on('error', no);
  });
}

// ---------------- معالجة طلبات الـ API ----------------
async function handleApi(req, res, url) {
  const method = req.method;
  const mutating = method !== 'GET' && method !== 'HEAD';
  // حماية CSRF: الطلبات المعدِّلة لازم تحمل هذا الرأس، والمتصفح لا يسمح لموقع آخر
  // بإضافته دون موافقة (CORS) -- مع SameSite=Strict يمنع هذا انتحال طلبات المستخدم.
  if (mutating && req.headers['x-requested-with'] !== 'younis') return sendJson(res, 403, { error: 'طلب مرفوض.' });
  // نفحص أيضًا أن Origin (إن وُجد) يطابق Host.
  const origin = req.headers.origin;
  if (mutating && origin && new URL(origin).host !== req.headers.host) return sendJson(res, 403, { error: 'طلب مرفوض.' });

  const r = routes.find((x) => x.method === method && x.re.test(url.pathname));
  if (!r) return sendJson(res, 404, { error: 'غير موجود.' });
  const user = userFromRequest(req);
  if (r.level !== 'public' && !user) return sendJson(res, 401, { error: 'سجّل الدخول أولًا.' });
  if (r.level === 'admin' && user.role !== 'admin') return sendJson(res, 403, { error: 'هذه العملية للمدير فقط.' });

  const m = url.pathname.match(r.re);
  const params = Object.fromEntries(r.names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
  const body = mutating ? await readBody(req) : {};
  const out = await r.fn({ user, body, params, query: url.searchParams, req });

  if (out.csvText !== undefined) {   // ملف CSV للتنزيل
    return send(res, 200, out.csvText, { 'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${out.filename}"` });
  }
  if (out.fileText !== undefined) {  // ملف نصي آخر للتنزيل (JSONL)
    return send(res, 200, out.fileText, { 'Content-Type': out.contentType, 'Content-Disposition': `attachment; filename="${out.filename}"` });
  }
  if (out.raw) return sendJson(res, 200, out.raw, out.headers);
  return sendJson(res, 200, out);
}

// ---------------- تقديم الملفات الثابتة ----------------
async function serveStatic(res, url) {
  let p = decodeURIComponent(url.pathname);
  let base = PUBLIC;
  if (p.startsWith('/shared/')) { base = SHARED; p = p.slice('/shared'.length); }
  if (p === '/' ) p = '/index.html';
  // منع الخروج من المجلد (../) -- نطبّع المسار ونتأكد أنه داخل المجلد المسموح.
  const file = normalize(join(base, p));
  if (!file.startsWith(base + '/') && file !== base) return send(res, 403, 'ممنوع');
  try {
    const data = await readFile(file);
    send(res, 200, data, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
  } catch {
    // أي مسار غير موجود يعيد الصفحة الرئيسية (الواجهة تعمل بنظام صفحة واحدة).
    if (extname(p)) return send(res, 404, 'غير موجود');
    send(res, 200, await readFile(join(PUBLIC, 'index.html')), { 'Content-Type': MIME['.html'] });
  }
}

const server = createServer(async (req, res) => {
  try {
    const ip = req.socket.remoteAddress || '?';
    if (rateLimited(ip)) return sendJson(res, 429, { error: 'طلبات كثيرة، انتظر قليلًا.' });
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'غير مسموح');
    return await serveStatic(res, url);
  } catch (e) {
    // أخطاؤنا المعروفة تعرض رسالتها العربية، وأي خطأ آخر لا نكشف تفاصيله للمستخدم.
    if (e instanceof HttpError || e instanceof ValidationError || e instanceof LlmInputError) return sendJson(res, e.status, { error: e.message });
    console.error('خطأ غير متوقع:', e);
    return sendJson(res, 500, { error: 'حدث خطأ في الخادم.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  يونس AI يعمل الآن');
  console.log(`  افتح المتصفح على:  http://localhost:${PORT}`);
  console.log(`  ملف البيانات:      ${DB_PATH}`);
  if (HOST !== '127.0.0.1') console.log('  تنبيه: الخادم مفتوح على الشبكة (HOST=' + HOST + '). اقرأ قسم الأمان في README.');
  console.log('  لإيقافه اضغط Ctrl+C');
  console.log('');
});
