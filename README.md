# يونس AI / Younis AI

![screenshot](docs/screenshot.png)

---

## العربية

### ما هو المشروع

مساعد عربي ذكي لأسرة طفل متلازمة داون: بوتات متخصصة لكل موضوع (القلب، الوراثة، العلاج الحسي المائي، التدخل المبكر، ماسجوتوفا، التغذية، الأسنان، التخاطب، البلع، الغدة الدرقية، وغيرها)، مع بحث في المواضيع، وسجل حالات، ولوحة تحكم.

الصورة اللي فوق من التشغيل الفعلي: الصفحة الرئيسية بالبوتات المتخصصة وبحث في كل المواضيع، وتحت تنبيه إن النتائج استرشادية مش بديل عن الطبيب.

### اللي في المستودع

- `llm/`: نسخة السيرفر والواجهة مع نموذج لغوي محلي اختياري (`llm/server/server.js`، `llm/public/`، بيانات في `llm/data/younis.db`).
- `mobile/`: نسخة الموبايل بسيرفرها وواجهتها.
- `llm/docs/`: دليل النموذج اللغوي.

### اللي بيعمل

- شبكة بوتات متخصصة، كل بوت بيدخل محادثة في موضوعه.
- بحث في كل المواضيع، ونتائجه استرشادية مع تنبيه واضح إنها مش نصيحة طبية.
- سجل حالات ولوحة تحكم من التبويبات السفلية.
- عربي افتراضي، وقاعدة بيانات SQLite محلية.

### التشغيل

```bash
cd llm
node server/server.js            # ثم افتح http://localhost:3000
PORT=3001 node server/server.js
```

المتطلب: Node.js 18 أو أحدث. قاعدة البيانات بتتعمل تلقائيًا في `llm/data/younis.db`.

### اللي اتجرّب واللي ما اتجرّبش

اتجرّب هنا في 12 ديسمبر 2026 على Node 22.24 لينكس:

- تشغيل `node server/server.js` من مجلد `llm` على بورت 3001، وقاعدة البيانات اتعملت، والصفحة الرئيسية ظهرت بالبوتات. الصورة فوق من الجلسة دي.

ما اتجرّبش:

- مافيش موديل لغوي محلي ولا مفتاح مزود في بيئة التشغيل، فما اتجربتش إجابة من موديل. الردود دي محتاجة نموذج شغال.
- نسخة الموبايل ونسخة ووردبريس ما اتشغّلوش هنا.
- سجل الحالات ما اتملاش ولا اتصدّر.
- المحتوى الطبي محتاج مراجعة مختص قبل أي استخدام حقيقي، وده مكتوب جوه التطبيق نفسه.

### الملفات الجاهزة على Drive

https://drive.google.com/drive/folders/1QHgcjqXiT-oX1EaI0jGibowozLniZRCT

- `younis-ai-llm.zip` نسخة السيرفر مع النموذج المحلي
- `younis-ai-mobile.zip` نسخة الموبايل
- `younis-ai-wordpress.zip` نسخة ووردبريس
- `younis-ai-offline-source.zip` نسخة أوفلاين

---

## English

### What this is

An Arabic assistant for families of a child with Down syndrome: specialised bots per topic (heart, genetics, aquatic sensory therapy, early intervention, Masgutova, nutrition, teeth, speech, swallowing, thyroid and more), topic search, a case registry, and a control panel.

The image above is a real run: the home page with the specialised bots and the search box, with the notice underneath that answers are guidance and not a substitute for a doctor.

### What is in the repository

- `llm/`: the server and interface build with an optional local language model (`llm/server/server.js`, `llm/public/`, data in `llm/data/younis.db`).
- `mobile/`: the mobile build with its own server and interface.
- `llm/docs/`: the language model guide.

### What works

- A grid of specialised bots, each opening a conversation on its topic.
- Search across all topics, with results labelled as guidance and an explicit notice that this is not medical advice.
- A case registry and a control panel from the bottom tabs.
- Arabic by default, with a local SQLite database.

### How to run

```bash
cd llm
node server/server.js            # then open http://localhost:3000
PORT=3001 node server/server.js
```

Requirement: Node.js 18 or newer. The database is created automatically at `llm/data/younis.db`.

### What was tested and what was not

Tested here on December 12, 2026, on Node 22.24 on Linux:

- Ran `node server/server.js` from the `llm` folder on port 3001, the database was created, and the home page with the bots rendered. The image above is that session.

Not tested:

- There is no local language model and no provider key in this environment, so no model answer was produced. The answers need a running model.
- The mobile build and the WordPress build were not run here.
- The case registry was not filled in or exported.
- The medical content needs specialist review before any real use, and the app itself says so.

### Files on Drive

https://drive.google.com/drive/folders/1QHgcjqXiT-oX1EaI0jGibowozLniZRCT

- `younis-ai-llm.zip`: the server build with the local model
- `younis-ai-mobile.zip`: the mobile build
- `younis-ai-wordpress.zip`: the WordPress build
- `younis-ai-offline-source.zip`: the offline build
