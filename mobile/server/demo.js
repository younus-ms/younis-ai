// =====================================================================
// ملف: server/demo.js
// الغرض: تحميل وحذف البيانات التجريبية الوهمية (36 حالة).
// البيانات مولَّدة عشوائيًا بقيم ثابتة (seed) ولا تخص أي شخص حقيقي.
// كل حالة وهمية تُعلَّم is_demo=1 ليسهل حذفها دون المساس بالحقيقية.
// =====================================================================
import { db, tx, nextCaseCode } from './db.js';
import { demoCases } from '../shared/case-form-data.js';
import { demoSurvey } from '../shared/surveys.js';

const DAY = 86_400_000;

export function loadDemo(ownerId) {
  const cases = demoCases();
  return tx(() => {
    const insCase = db.prepare('INSERT INTO cases(code,owner_id,is_draft,is_demo,answers,created_at,updated_at) VALUES(?,?,0,1,?,?,?)');
    const insSv = db.prepare('INSERT INTO case_surveys(case_id,survey_id,answers,done,updated_at) VALUES(?,?,?,1,?)');
    cases.forEach((d, di) => {
      const at = Date.now() - d.days * DAY;
      const r = insCase.run(nextCaseCode(), ownerId, JSON.stringify(d.a), at, at);
      const id = Number(r.lastInsertRowid);
      // أي استبيانات إضافية تُملأ لكل حالة؟ نوزعها بقاعدة di % 10 كي تتفاوت النسب:
      // الحالات التي رقمها (di % 10) من 7 إلى 9 بلا استبيانات إضافية أصلًا،
      // والاستبيان الهضمي ينقص منه الرقم 6 أيضًا.
      const m = di % 10;
      const final = [];
      if (m < 7) final.push('dev');
      if (m < 6) final.push('gi');
      if (m < 7) final.push('heart', 'leuk', 'birth', 'sib', 'sleep');
      for (const sid of final) insSv.run(id, sid, JSON.stringify(demoSurvey(sid, di)), at);
    });
    return cases.length;
  });
}

// حذف الحالات الوهمية فقط (الحقيقية لا تُمس).
export function clearDemo() {
  const r = db.prepare('DELETE FROM cases WHERE is_demo = 1').run();
  return Number(r.changes);
}
