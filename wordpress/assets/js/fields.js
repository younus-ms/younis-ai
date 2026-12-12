// =====================================================================
// ملف: public/js/fields.js
// الغرض: رسم سؤال واحد من تعريف الاستبيان (radio, check, num, select, text, grid, note).
// يُستعمل في نموذج الحالة الأساسي وفي الاستبيانات الإضافية معًا، لأن تعريفاتهما
// بنفس الشكل (انظر shared/case-form-data.js و shared/surveys.js).
//
// الدالة تستقبل:
//   q        تعريف السؤال
//   a        كائن الإجابات الحالي (يُعدَّل مباشرة)
//   onChange دالة تُستدعى عند تغيير يحتاج إعادة رسم (اختيار/قائمة) لأن ظهور
//            أسئلة أخرى قد يتغير. الكتابة في خانة نص لا تعيد الرسم كي لا يضيع المؤشر.
//   p        بادئة لمعرّفات العناصر (لربط التسمية بالحقل لقارئات الشاشة)
// =====================================================================
import { h, arr } from './dom.js';
import { gk } from '../shared/surveys.js';

export function renderQuestion(q, a, onChange, p) {
  const id = p + q.k;
  if (q.t === 'note') return h('div', { class: 'rg-warn' }, q.label);
  const set = (v) => { a[q.k] = v; };
  const label = h('div', { class: 'rg-ql', id }, q.label, q.req ? h('span', { class: 'rg-req' }, ' *') : null);
  const hint = q.hint ? h('div', { class: 'rg-hint' }, q.hint) : null;
  let body;

  if (q.t === 'num') {
    body = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 1200, class: 'rg-num', 'aria-labelledby': id,
      value: a[q.k] ?? '', onchange: (e) => { set(e.target.value); onChange(); }, oninput: (e) => set(e.target.value) });
  } else if (q.t === 'text') {
    body = h('input', { class: 'rg-num', maxlength: 80, autocomplete: 'off', 'aria-labelledby': id, value: a[q.k] ?? '',
      oninput: (e) => set(e.target.value) });
  } else if (q.t === 'select') {
    body = h('select', { class: 'rg-num', 'aria-labelledby': id, onchange: (e) => { set(e.target.value); onChange(); } },
      h('option', { value: '' }, 'اختر...'),
      q.opts.map((o) => h('option', { value: o, selected: a[q.k] === o }, o)));
  } else if (q.t === 'radio') {
    body = h('div', { class: 'rg-opts', role: 'radiogroup', 'aria-labelledby': id },
      q.opts.map((o) => h('label', { class: 'rg-o' + (a[q.k] === o ? ' on' : '') },
        h('input', { type: 'radio', name: id, checked: a[q.k] === o, onchange: () => { set(o); onChange(); } }), h('span', {}, o))));
  } else if (q.t === 'check') {
    const cur = arr(a[q.k]);
    body = h('div', { class: 'rg-opts', role: 'group', 'aria-labelledby': id },
      q.opts.map((o) => { const on = cur.includes(o);
        return h('label', { class: 'rg-o' + (on ? ' on' : '') },
          h('input', { type: 'checkbox', checked: on, onchange: () => { set(on ? cur.filter((x) => x !== o) : [...cur, o]); onChange(); } }), h('span', {}, o)); }));
  } else if (q.t === 'grid') {
    // الجدول يُعرض كبطاقات: بطاقة لكل صف، وفيها حقل لكل عمود (أنسب للهاتف).
    body = h('div', { class: 'rg-gridq', role: 'group', 'aria-labelledby': id },
      q.rows.map((row, i) => h('div', { class: 'rg-gr' }, h('div', { class: 'rg-gl' }, row),
        h('div', { class: 'rg-gc' }, q.cols.map((c) => {
          const kk = gk(q.k, i, c.k);
          return h('label', { class: 'rg-gf' }, h('span', {}, c.head),
            c.kind === 'sel'
              ? h('select', { onchange: (e) => { a[kk] = e.target.value; } }, h('option', { value: '' }, 'اختر...'),
                  c.opts.map((o) => h('option', { value: o, selected: a[kk] === o }, o)))
              : h('input', { maxlength: 120, autocomplete: 'off', placeholder: 'اكتب باختصار', value: a[kk] ?? '', oninput: (e) => { a[kk] = e.target.value; } }));
        })))));
  }
  return h('div', { class: 'rg-q' }, label, hint, body);
}
