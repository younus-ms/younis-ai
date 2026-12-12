// =====================================================================
// ملف: server/db.js
// الغرض: فتح قاعدة البيانات (SQLite) وإنشاء الجداول وتعبئة البوتات الأولية.
//
// نستخدم الوحدة المدمجة في Node.js اسمها node:sqlite، لذلك لا نحتاج
// تثبيت أي حزمة خارجية (لا npm install). قاعدة البيانات كلها ملف واحد
// اسمه data/younis.db، ويكفي نسخ هذا الملف لعمل نسخة احتياطية كاملة.
// =====================================================================
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEED } from '../shared/bots-data.js';

const here = dirname(fileURLToPath(import.meta.url));

// مسار ملف القاعدة. يمكن تغييره بمتغير البيئة YOUNIS_DB (مفيد للاختبار).
export const DB_PATH = process.env.YOUNIS_DB
  ? resolve(process.env.YOUNIS_DB)
  : resolve(here, '..', 'data', 'younis.db');

// ننشئ مجلد data إن لم يكن موجودًا.
mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

// WAL: وضع كتابة أسرع وأكثر أمانًا عند انقطاع الكهرباء.
// foreign_keys: لتعمل قواعد الحذف المتسلسل (حذف حالة يحذف استبياناتها).
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

// ---------------------------------------------------------------------
// تعريف الجداول. نستعمل CREATE TABLE IF NOT EXISTS فلا يضر تشغيله كل مرة.
// ---------------------------------------------------------------------
db.exec(`
-- المستخدمون: مدير واحد على الأقل، ومستخدمو إدخال بيانات ينشئهم المدير.
CREATE TABLE IF NOT EXISTS users (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  username    TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display     TEXT NOT NULL DEFAULT '',
  role        TEXT NOT NULL CHECK (role IN ('admin','entry')),
  pw_hash     TEXT NOT NULL,           -- scrypt: ملح + بصمة، لا نخزن كلمة المرور نفسها أبدًا
  failed      INTEGER NOT NULL DEFAULT 0,   -- عدد محاولات الدخول الخاطئة المتتالية
  locked_until INTEGER NOT NULL DEFAULT 0,  -- وقت انتهاء القفل (مللي ثانية)
  created_at  INTEGER NOT NULL
);

-- الجلسات: نخزن بصمة (SHA-256) الرمز وليس الرمز نفسه، فلو تسرّب الملف لا تُسرق الجلسات.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  INTEGER NOT NULL
);

-- الموافقة المستنيرة: صف واحد لكل مستخدم. لا نخزن الأحرف الأولى من الاسم إطلاقًا.
CREATE TABLE IF NOT EXISTS consents (
  user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  version     TEXT NOT NULL,
  who         TEXT NOT NULL,
  sub         TEXT,
  research    TEXT,
  findings    TEXT,
  at          INTEGER NOT NULL
);

-- الحالات: كل حالة لها رمز مجهول (DS-0001) فقط، ولا توجد أي خانة اسم أو هاتف.
CREATE TABLE IF NOT EXISTS cases (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL UNIQUE,
  owner_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_draft    INTEGER NOT NULL DEFAULT 1,
  is_demo     INTEGER NOT NULL DEFAULT 0,
  answers     TEXT NOT NULL DEFAULT '{}',   -- JSON: إجابات الاستبيان الصحي الأساسي
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cases_owner ON cases(owner_id);

-- الاستبيانات الإضافية (التطور، الهضمي، القلب، ...). كل حالة لها صف لكل استبيان.
CREATE TABLE IF NOT EXISTS case_surveys (
  case_id     INTEGER NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  survey_id   TEXT NOT NULL,
  answers     TEXT NOT NULL DEFAULT '{}',
  done        INTEGER NOT NULL DEFAULT 0,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (case_id, survey_id)
);

-- سجل التدقيق: من فعل ماذا ومتى (بدون أي محتوى طبي).
CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  at          INTEGER NOT NULL,
  user_id     INTEGER,
  username    TEXT,
  action      TEXT NOT NULL,
  detail      TEXT NOT NULL DEFAULT ''
);

-- عدادات عامة (مثل رقم آخر حالة) حتى لا يتكرر رمز حالة محذوفة.
CREATE TABLE IF NOT EXISTS meta (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);

-- البوتات وأسئلتها وإجاباتها: يعدلها المدير من لوحة التدريب.
CREATE TABLE IF NOT EXISTS bots (
  id    TEXT PRIMARY KEY,
  name  TEXT NOT NULL,
  pos   INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS bot_qa (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  bot_id    TEXT NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
  q         TEXT NOT NULL,
  a         TEXT NOT NULL,
  tags      TEXT NOT NULL DEFAULT '',
  confirm   INTEGER NOT NULL DEFAULT 0,    -- 1 = تحتاج تأكيد معلومات التواصل بالاتصال
  src       TEXT NOT NULL DEFAULT '[]',    -- JSON: [{name,url}]
  pos       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_qa_bot ON bot_qa(bot_id);
`);

// ---------------------------------------------------------------------
// تنفيذ عملية داخل معاملة (transaction): إما تنجح كلها أو لا يُحفظ شيء.
// ---------------------------------------------------------------------
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// ---------------------------------------------------------------------
// رمز الحالة التالي: DS-0001, DS-0002 ... من عداد عام لا يعود للوراء.
// ---------------------------------------------------------------------
export function nextCaseCode() {
  const row = db.prepare("SELECT v FROM meta WHERE k='case_seq'").get();
  const n = (row ? Number(row.v) : 0) + 1;
  db.prepare("INSERT INTO meta(k,v) VALUES('case_seq',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(String(n));
  return 'DS-' + String(n).padStart(4, '0');
}

// ---------------------------------------------------------------------
// تعبئة البوتات الأولية من shared/bots-data.js عند أول تشغيل فقط.
// بعد ذلك تصبح البيانات في القاعدة هي المرجع، وتعديلات المدير تبقى.
// ---------------------------------------------------------------------
export function seedBots() {
  const has = db.prepare('SELECT COUNT(*) AS c FROM bots').get().c;
  if (has) return;
  tx(() => {
    const insBot = db.prepare('INSERT INTO bots(id,name,pos) VALUES(?,?,?)');
    const insQa = db.prepare('INSERT INTO bot_qa(bot_id,q,a,tags,confirm,src,pos) VALUES(?,?,?,?,?,?,?)');
    SEED.forEach((b, bi) => {
      insBot.run(b.id, b.name, bi);
      b.qa.forEach((x, qi) => {
        insQa.run(b.id, x.q, x.a, x.tags ?? '', x.confirm ? 1 : 0, JSON.stringify(x.src ?? []), qi);
      });
    });
  });
}
seedBots();

// تسجيل حدث في سجل التدقيق.
export function audit(user, action, detail = '') {
  db.prepare('INSERT INTO audit_log(at,user_id,username,action,detail) VALUES(?,?,?,?,?)')
    .run(Date.now(), user?.id ?? null, user?.username ?? null, action, detail);
}
