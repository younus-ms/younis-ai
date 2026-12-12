# بناء تطبيق أندرويد (للمطورين)

غلاف WebView بسيط (Java بدون مكتبات خارجية) في `app/src/main/java/ai/younis/app/MainActivity.java`.

## المتطلبات
JDK 17، Android SDK (platform 34 وbuild-tools 34)، Gradle 8.7.

## البناء
1. أنشئ ملف `local.properties` فيه: `sdk.dir=/مسار/الـSDK`
2. أنشئ مفتاح توقيع خاصًا بك (احفظه وكلمته، لا ترفعهما في أي مكان):
   `keytool -genkeypair -keystore younis.jks -alias younis -keyalg RSA -keysize 2048 -validity 10000`
3. ابنِ:
   `YOUNIS_KEYSTORE=$PWD/younis.jks YOUNIS_KS_PASS=كلمة_المرور gradle assembleRelease`
4. الناتج: `app/build/outputs/apk/release/app-release.apk`

(بدون المتغيرين يخرج APK غير موقّع ولا يُثبَّت.)

## ملاحظات
- `usesCleartextTraffic=true` ليسمح بعناوين الشبكة المحلية `http://192.168.x.x`. إن كان خادمك HTTPS فقط، اجعلها false.
- التطبيق يحفظ عنوان الخادم في SharedPreferences فقط.
