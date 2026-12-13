<div dir="rtl">

# يونس AI

</div>

# Younis AI

> **مساعد عربي لمتلازمة داون: بوتات موضوعية بمصادر، وسجل حالات.**
>
> An Arabic assistant for Down syndrome: topic bots with sources, and a case registry.

<div dir="rtl">

## عن المشروع

واجهة عربية (ويب وموبايل) لمساعد ذكي حول متلازمة داون: ١١ بوتًا موضوعيًا (ماسجوتوفا، التدخل المبكر، العلاج المائي الحسي، الوراثة، القلب، الغدة الدرقية، البلع، النطق، بحث) مع إجابات من مصادر متعددة ومراجع، وأدلة تمارين منزلية مصوّرة، وسجل حالات على غرار DS-Connect بحساب ودخول واستبيانات وإحصاءات وخصوصية (أكواد مجهولة بدون اسم أو هاتف). موجّه لأسر الأطفال وذويهم وللمختصين.

</div>

## About

An Arabic web and mobile interface for an assistant about Down syndrome: 11 topic bots (Masgutova, early intervention, aquatic sensory therapy, genetics, heart, thyroid, swallowing, speech, search) answering from multiple cited sources, illustrated home-exercise guides, and a DS-Connect-style case registry with accounts, surveys, statistics and privacy (anonymous case codes with no name or phone). For families and specialists.

<div dir="rtl">

## لقطات من التطبيق

</div>

<table>
<tr><td align="center"><img src="docs/screenshots/01-home.png" width="440" alt="Home and bots"><br><sub>الصفحة الرئيسية والبوتات · Home and bots</sub></td><td align="center"><img src="docs/screenshots/02-registry.png" width="440" alt="Case registry"><br><sub>سجل الحالات · Case registry</sub></td></tr>
<tr><td align="center"><img src="docs/screenshots/03-stats.png" width="440" alt="Statistics"><br><sub>الإحصاءات · Statistics</sub></td><td align="center"><img src="docs/screenshots/04-mobile.png" width="440" alt="Mobile view"><br><sub>على الموبايل · Mobile view</sub></td></tr>
</table>

<div dir="rtl">

## المزايا

- ١١ بوتًا موضوعيًا بإجابات ومراجع
- أدلة تمارين منزلية مصوّرة
- سجل حالات بحساب ودخول واستبيانات وإحصاءات
- خصوصية: أكواد حالات مجهولة بدون اسم أو هاتف
- نسخ متعددة: ويب، موبايل، أوفلاين، ووردبريس، ومحرك LLM
- تنبيه دائم أن الإجابات ليست استشارة طبية

</div>

## Features

- 11 topic bots with cited answers
- Illustrated home-exercise guides
- Case registry with accounts, surveys and statistics
- Privacy: anonymous case codes with no name or phone
- Several builds: web, mobile, offline, WordPress, and an LLM service
- A standing notice that answers are not medical advice

<div dir="rtl">

## التشغيل

</div>

```bash
# واجهة الويب
cd llm && PORT=3000 node server/server.js
# ثم افتح http://localhost:3000
```

<div dir="rtl">

نسخة الأوفلاين في `offline/` تفتح كملف واحد بدون سيرفر.

</div>

The offline build in `offline/` opens as a single file with no server.

## Tech stack

Node.js, SQLite, HTML/CSS/JavaScript, Android WebView builds

---

<div dir="rtl">

التوثيق التفصيلي السابق (واجهات API، الأمان، تفاصيل البناء) محفوظ كما هو في [`docs/README-full.md`](docs/README-full.md).

</div>

**Full previous documentation** (API, security notes, build details) is preserved in [`docs/README-full.md`](docs/README-full.md).

---

<div dir="rtl">

الملفات التنفيذية الجاهزة (APK / HTML مبني / ZIP) تُطلب من صاحب المشروع.

</div>
