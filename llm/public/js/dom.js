// =====================================================================
// ملف: public/js/dom.js
// الغرض: دوال صغيرة لبناء عناصر الصفحة بدون أي مكتبة (بديل مبسّط لـ React).
//
// h('div', { class: 'x', onclick: fn }, 'نص', عنصر_آخر)
//   - الخصائص التي تبدأ بـ on تُربط كأحداث.
//   - النصوص تُضاف بـ textContent (آمنة من حقن HTML). لا نستعمل innerHTML
//     إلا للرسوم SVG القادمة من ملفاتنا نحن (shared/bots-data.js) وليس من المستخدم.
// =====================================================================
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'readOnly') el[k] = !!v;
    else if (k === 'html') el.innerHTML = v;            // للـ SVG الموثوق فقط
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
// تحويل الأرقام اللاتينية إلى هندية (٠١٢٣) للعرض.
export const ar = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
// نص لاتيني داخل جملة عربية: نغلّفه بـ <bdi> حتى لا يختلط ترتيب الاتجاهات.
export const bdi = (t, dir) => h('bdi', dir ? { dir } : {}, t);
// مصفوفة من قيمة (بعض الإجابات نص وبعضها قائمة).
export const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []);
