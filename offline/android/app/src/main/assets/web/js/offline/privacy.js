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
