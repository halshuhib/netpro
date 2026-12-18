# معمارية NetPro v2

## لماذا إعادة بناء؟
الكود القديم تراكم ترقيعات: حسابات مضمّنة وقيم افتراضية وادعاءات تحكم
غير مثبتة. v2 يبدأ نظيفًا بثلاث قواعد: لا حظر أجهزة، لا تنفيذ وهمي،
لا أسرار خارج جهاز العميل.

## الطبقات
- `index.html` + `assets/` واجهة ثابتة (GitHub Pages). `core.js` منطق نقي
  قابل للاختبار: مصفوفة قدرات، جدولة واي فاي، تجربة، تحقق جوال/نطاق.
- `agent/netpro_agent.py` وسيط stdlib على 127.0.0.1: اقتران لمرة واحدة
  (5 دقائق) ينتج رمز جلسة، CORS لأصل Pages وlocalhost فقط، منفذ بديل
  تلقائي، كلمة مرور مودم ذاكرة فقط وفصل يمسحها، تقرير دون أسرار،
  رسائل نافذة ASCII حتى لا تنعكس العربية في ويندوز.
- `agent/netpro_launcher.py` + `NetPro-Setup.bat` (يولّده
  `installer/build_setup.py`): زر «تشغيل الوسيط تلقائيًا» يستدعي
  بروتوكول `netpro://start?nonce=...` المسجل للمستخدم الحالي (HKCU دون
  مدير)؛ المشغّل يشغّل الوسيط أو يسلّح العامل منه بـnonce لمرة واحدة
  (دقيقتان)، والصفحة تسترده من أصلها المسموح وتكتشف المنفذ البديل.
  تأكيد ويندوز/المتصفح أول مرة حد أمني لا يُتجاوز.
- Firebase Spark لاحقًا: حسابات واشتراكات وعزل `tenantId`؛ قواعد جاهزة
  في `firestore.rules`. الدفع تحويل واعتماد مالك، لا بوابات.

## بوابة القدرات
كل إجراء كتابة (`wifi.update`, `wifi.schedule`, `dns.update`, `qos.update`,
`modem.reboot`) يمر بتحذير وتأكيد في الواجهة، ثم الوسيط يرد 409
`capability_unproven` ما لم يثبت الطراز حيًا. عند إثبات طراز نضيف محوّل
قدرات خاصًا بعائلة واجهته وبرنامجه ونرفع حالته في `core.js` إلى proven،
مع اختبار حي موثق. لا وعد شامل لكل الموديلات.

## الأدوار
دخول اشتراك مالك الشبكة (باقة/ترقية/دعم) يُقفل عند دخول النظام؛
داخل النظام: مالك/مدير، مسؤول أسرة، مشاهدة فقط. تبديل المختص لا يفتح الاشتراك.

## Background autostart (v2.4.0)
- Installer (run once) registers HKCU Run `NetProAgent` ->
  `pythonw netpro_launcher.py --background` (no admin, no window).
- Supervisor: single instance lock, starts agent, monitors, restarts on
  crash with backoff, respects pause flag (stop now) and disabled flag
  (disable autostart / uninstall). Fresh logon clears pause.
- Agent starts with no modem password stored; password is memory-only
  after explicit modem connect, wiped on disconnect/stop/disable.
- Page discovers running agent on load and pairs via `/api/pair-auto`
  from allowed origin only with `X-NetPro-Page` preflight header.
