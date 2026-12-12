// =====================================================================
// ملف: server/security.js
// الغرض: كل ما يخص الأمان الأساسي: كلمات المرور، الجلسات، القفل بعد
// المحاولات الخاطئة، تحديد معدل الطلبات، وفحص البيانات الشخصية.
//
// تنبيه صريح: هذه حماية أساسية مناسبة للتجربة المحلية. قبل استخدام بيانات
// طبية حقيقية يلزم مراجعة أمنية مستقلة (راجع قسم الحدود في README).
// =====================================================================
import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { db } from './db.js';

// ---------------- كلمات المرور ----------------
// scrypt دالة تجزئة بطيئة عمدًا، فتُصعّب تخمين كلمات المرور لو سُرق الملف.
export function hashPassword(pw) {
  const salt = randomBytes(16);                       // ملح عشوائي لكل مستخدم
  const h = scryptSync(pw, salt, 64);
  return salt.toString('hex') + ':' + h.toString('hex');
}
export function verifyPassword(pw, stored) {
  const [saltHex, hashHex] = stored.split(':');
  const h = scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  // timingSafeEqual: مقارنة بزمن ثابت حتى لا يمكن استنتاج الحروف من سرعة الرد.
  return timingSafeEqual(h, Buffer.from(hashHex, 'hex'));
}
// قواعد كلمة المرور: 8 أحرف على الأقل. نعيد رسالة خطأ أو null.
export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'كلمة المرور يجب ألا تقل عن 8 أحرف.';
  if (pw.length > 200) return 'كلمة المرور طويلة جدًا.';
  return null;
}

// ---------------- الجلسات ----------------
const SESSION_MS = 8 * 60 * 60 * 1000; // 8 ساعات ثم يلزم الدخول من جديد
export const COOKIE = 'yn_session';
const sha = (s) => createHash('sha256').update(s).digest('hex');

export function createSession(userId) {
  const token = randomBytes(32).toString('hex');      // الرمز الذي يذهب للمتصفح
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)')
    .run(sha(token), userId, Date.now() + SESSION_MS);
  return token;
}
export function destroySession(token) {
  db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token));
}
// نقرأ الكوكي ونرجع المستخدم الحالي (أو null).
export function userFromRequest(req) {
  const cookie = req.headers.cookie || '';
  const m = cookie.match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([a-f0-9]{64})'));
  if (!m) return null;
  const row = db.prepare(
    `SELECT u.id, u.username, u.display, u.role, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`).get(sha(m[1]));
  if (!row) return null;
  if (row.expires_at < Date.now()) { destroySession(m[1]); return null; }
  return { id: row.id, username: row.username, display: row.display, role: row.role, token: m[1] };
}
export function cookieHeader(token, clear = false) {
  // HttpOnly: لا يقرأه JavaScript في الصفحة. SameSite=Strict: لا يُرسل من مواقع أخرى.
  const base = `${COOKIE}=${clear ? '' : token}; Path=/; HttpOnly; SameSite=Strict`;
  return clear ? base + '; Max-Age=0' : base + `; Max-Age=${SESSION_MS / 1000}`;
}

// ---------------- القفل بعد المحاولات الخاطئة ----------------
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
export function isLocked(u) { return u.locked_until > Date.now(); }
export function recordFailure(u) {
  const f = u.failed + 1;
  if (f >= MAX_FAILS) db.prepare('UPDATE users SET failed=0, locked_until=? WHERE id=?').run(Date.now() + LOCK_MS, u.id);
  else db.prepare('UPDATE users SET failed=? WHERE id=?').run(f, u.id);
}
export function recordSuccess(u) {
  db.prepare('UPDATE users SET failed=0, locked_until=0 WHERE id=?').run(u.id);
}

// ---------------- تحديد معدل الطلبات (في الذاكرة) ----------------
// نسمح بعدد محدود من الطلبات في الدقيقة لكل عنوان. يحمي من التخمين الآلي.
const hits = new Map();
export function rateLimited(ip, limit = 300) {
  const now = Date.now();
  const rec = hits.get(ip) ?? { t: now, n: 0 };
  if (now - rec.t > 60_000) { rec.t = now; rec.n = 0; }
  rec.n++;
  hits.set(ip, rec);
  return rec.n > limit;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (now - v.t > 120_000) hits.delete(k); }, 120_000).unref();

// ---------------- فحص البيانات الشخصية في النص الحر ----------------
// الفكرة: أي حقل نصي حر قد يكتب فيه المستخدم رقم هاتف أو رقمًا قوميًا
// أو بريدًا إلكترونيًا. نحوّل الأرقام العربية والفارسية إلى لاتينية ثم نرفض
// النص إن احتوى 9 أرقام فأكثر، أو شكل بريد/رابط. هذا فحص مساعد وليس ضمانًا كاملًا.
export function normDigits(s) {
  return String(s)
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
}
export function looksLikePII(s) {
  const t = normDigits(s);
  const digits = t.replace(/[\s\-.()+]/g, '');           // نشيل المسافات والشرطات داخل الأرقام
  if (/\d{9,}/.test(digits)) return true;                // هاتف أو رقم قومي
  if (/\S+@\S+\.\S+/.test(t)) return true;               // بريد إلكتروني
  if (/https?:\/\//i.test(t)) return true;               // رابط
  return false;
}
export const PII_MSG = 'لا تكتب أرقام هواتف أو أرقامًا قومية أو بريدًا أو روابط. هذا النظام لا يقبل بيانات تعريفية.';
