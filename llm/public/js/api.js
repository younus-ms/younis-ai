// =====================================================================
// ملف: public/js/api.js
// الغرض: دالة واحدة للتحدث مع الخادم. تضيف رأس الحماية X-Requested-With
// (يطلبه الخادم في كل طلب معدِّل) وترمي خطأ برسالة عربية جاهزة للعرض.
// الكوكي (الجلسة) يديره المتصفح تلقائيًا، ولا يقرؤه JavaScript إطلاقًا (HttpOnly).
// =====================================================================
export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'younis' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('تعذر الاتصال بالخادم. تأكد أن البرنامج يعمل.');
  }
  let data = {};
  try { data = await res.json(); } catch { /* الرد ليس JSON */ }
  if (!res.ok) {
    const e = new Error(data.error || 'حدث خطأ غير متوقع.');
    e.status = res.status;
    throw e;
  }
  return data;
}
