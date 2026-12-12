// =====================================================================
// ملف: assets/js/api.js
// الغرض: دالة واحدة للتحدث مع الخادم (واجهة REST الخاصة بووردبريس).
// نحوّل المسارات القديمة /api/... إلى /wp-json/younis/v1/...
// وكل طلب يحمل الرأس X-WP-Nonce (رمز يصدره ووردبريس للمستخدم الحالي لمنع CSRF)،
// والكوكي (الجلسة) يديره المتصفح تلقائيًا ولا تقرؤه الجافاسكربت (HttpOnly).
// الإعدادات تأتي من window.YOUNIS التي تطبعها الإضافة في الصفحة.
// =====================================================================
export const cfg = window.YOUNIS || {};

// يبني العنوان الكامل. يعمل مع الروابط الدائمة العادية (?rest_route=) أيضًا.
export function url(path, extra) {
  const sub = path.replace(/^\/api/, '');
  let u = cfg.rest + sub;
  if (extra) u += (u.includes('?') ? '&' : '?') + extra;
  return u;
}
// رابط تنزيل ملف (CSV): ووردبريس يقبل الـ nonce في الرابط لطلبات GET.
export const dl = (path) => url(path, '_wpnonce=' + encodeURIComponent(cfg.nonce));

export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(url(path), {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': cfg.nonce },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('تعذر الاتصال بالموقع. تأكد أن ووردبريس يعمل.');
  }
  let data = {};
  try { data = await res.json(); } catch { /* الرد ليس JSON */ }
  if (!res.ok) {
    const e = new Error(data.error || data.message || 'حدث خطأ غير متوقع.');
    e.status = res.status;
    throw e;
  }
  return data;
}
