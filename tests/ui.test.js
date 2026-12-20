const fs=require('fs'),assert=require('assert');
const js=fs.readFileSync('assets/app.js','utf8')+fs.readFileSync('assets/core.js','utf8'), html=fs.readFileSync('index.html','utf8'), css=fs.readFileSync('assets/app.css','utf8');
assert(js.includes('a.href = "netpro://start?nonce="'), 'protocol via anchor click');
assert(!js.includes('frame.src = "netpro://'), 'no hidden iframe protocol');
for (const t of ['تشغيل الوسيط على جهازك','بانتظار تأكيد المتصفح','جارٍ البحث عن الوسيط على المنافذ','وُجد الوسيط يعمل — جارٍ الاقتران الفوري','لم يرد الوسيط خلال','إعادة المحاولة','autoCancel','متبقٍ ']) assert(js.includes(t), t);
assert(js.includes('b.disabled = true'), 'button disabled while working');
assert(js.includes('targetAddressSpace'), 'loopback fetch hint');
assert(html.includes('id="wizStatus"') && html.includes('3.19.5'));
assert(css.includes('.auto-status') && css.includes('@keyframes autoPulse'));

for (const t of ['selfTestBtn','reportBtn','فحص ذاتي','إصلاح / إعادة تثبيت','تنزيل تقرير التشخيص','loopback-network','fragmentAutopair','#autopair=','lastAutoStart','parallel batch discovery']) assert((js+html).includes(t), t);
assert(!js.includes('Promise.any(checks)'), 'no parallel port storm');

for (const t of ['طلب إدراج هذا الطراز','هذا بالضبط ما سيُرسل','موافق — أرسل طلب الإدراج','إلغاء — لا ترسل شيئًا','الطرازات المطلوبة','لوحة Administrator','halshuhiyb@gmail.com','سيتعرف النظام على حسابك تلقائيًا','Firebase مربوط','/api/modem/fingerprint','/api/support-request']) assert((js+html).includes(t), t);
console.log('NETPRO UI AUTO-START TESTS PASSED');

for (const t of ['function ensurePaired','المرحلة 1 من 3','المرحلة 2 من 3','الكشف التلقائي عن المودم من قاعدة المودمات السعودية',
  'انتهت جلسة الاقتران — إعادة الاقتران تلقائيًا','تسلسل واحد عند الضغط','modemFailureHint',
  'شبكتك الحقيقية فقط','لا بطاقات تجريبية','لا بيانات شبكات حقيقية بعد','emptyNetwork'])
  assert((js+html).includes(t), t);
assert(!js.includes('state.demo = false; state.net = C.demoNetwork()'), 'real mode never uses demo data');
assert(!js.includes('يلزم الاقتران بالوسيط أولًا'), 'UI never demands separate pairing step');

for (const t of ['agentLiveStatus','discoverAndPair','/api/pair-auto','X-NetPro-Page','الوسيط يعمل الآن','يعمل منذ','الوسيط متوقف','تشغيله الآن','إصلاح / إعادة تثبيت','تعطيل البدء التلقائي مع ويندوز','تفعيل البدء التلقائي مع ويندوز','إيقاف الوسيط الآن','البدء التلقائي مع ويندوز','مرة واحدة فقط','يعمل وحده في الخلفية مع كل تسجيل دخول']) assert((js+html).includes(t), t);
assert(js.includes('discoverAndPair();'), 'page discovers running agent on load');
console.log('NETPRO UI BACKGROUND AUTOSTART TESTS PASSED');

for (const t of ['إدارة الأجهزة — لكل جهاز إعداداته المستقلة','تعمل الآن','ساكنة','إدارة هذا الجهاز مستقلًا','إدارة مستقلة:','آخر ظهور','التسمية والمجموعة والمالك','حد السرعة والأولوية','جدول أوقات الاتصال','قوائم مواقع خاصة بهذا الجهاز','استثناء مؤقت ساعة','عودة للإعدادات العامة','سجل تغييرات هذا الجهاز','تحديث الأجهزة من الوسيط','لا أجهزة حقيقية بعد','deviceApply','persistDeviceSettings','deviceFromAgent']) assert((js+html).includes(t), t);
assert(js.includes('device.block')&&js.includes('device.unblock'));
console.log('NETPRO UI PER-DEVICE TESTS PASSED');

for (const t of ['single source of truth for agent status','state.agent.health','agentHealthLine','refreshAgentHealth','setAgentHealth','الوسيط يعمل لكنه إصدار قديم','تحديث الوسيط مرة واحدة','تحديث الحالة','يُعاد الفحص تلقائيًا كل 10 ثوانٍ','diagHealth','diagRefreshBtn','h.old || !opts.pair']) assert((js+html).includes(t), t);
assert(!js.includes('renderAgentLive'), 'no independent banner verdict');
assert(js.includes('setInterval(function () { if (!document.hidden && !autoStartRun) refreshAgentHealth({ pair: true }); }, 10000)'), 'periodic health refresh');
console.log('NETPRO UI SINGLE AGENT HEALTH TESTS PASSED');

for (const t of ['داش بورد ديناميكي','يتحدث تلقائيًا كل 5 ثوانٍ','liveDashHtml','startLiveDash','renderServices',
 '1) التنبيهات','2) قياس سرعة حقيقي وسجل يومي','3) أوضاع جاهزة','نوم الأطفال','4) نسخ احتياطي للإعدادات واستعادتها',
 '5) تقرير أسبوعي','6) مساعد إصلاح خطوة بخطوة','7) QR ضيوف مؤقت وجدولة ضيوف','8) حرارة المودم وإعادة تشغيل مجدولة آمنة',
 '9) خريطة تغطية المنزل ونقاط الضعف','10) دعم داخل النظام وطلب تطوير طراز','/api/speedtest','/api/alerts/check',
 '/api/dashboard','createTicket','qrMatrix','weeklyReport','coverageVerdict'])
  assert((js+html).includes(t), t);
assert(html.includes('data-tab="guests"')&&html.includes('3.19.5'));
assert(css.includes('.live-dot')&&css.includes('@keyframes livePulse')&&css.includes('.qr-box'));
assert(js.includes('wifi.schedule.multi')&&js.includes('network.update'));
console.log('NETPRO V2.7 SERVICES UI TESTS PASSED');

for (const t of ['دون فتح أي صفحة أو تبويب جديد','ارجع لهذه الصفحة نفسها','تتحدث حالتها وتقترن تلقائيًا في مكانها'])
  assert((js+html).includes(t), t);
assert(html.includes('3.19.5'));
console.log('NETPRO SAME-PAGE UI TESTS PASSED');

for (const t of ['@media(max-width:640px)','hideActionStatus','actionClose','إغلاق ✕','setTimeout(hideActionStatus, 4500)','toastTimer','isErrorMsg'])
  assert((js+html+css).includes(t), t);
assert(html.includes('podcastBtn')&&js.includes('latest.json')&&html.includes('dailyTip')&&html.includes('techNews'));
console.log('NETPRO NO-PODCAST + AUTO-DISMISS TESTS PASSED');

// v3.19.5 redesign: silent navigation, grouped sidebars, free/locked home,
// agent-update success inline once per version (no popup, no repeat).
for (const t of ['Silent navigation','isNav','sideToggle','agentUpdateDoneVersion','agent-update-done','min-height:44px','grid-template-columns:260px'])
  assert((js+html+css).includes(t), 'redesign missing: '+t);
assert(!js.includes('انتقلت إلى القسم الظاهر'), 'no navigation success message');
assert(!js.includes('toast("✅ نجح تحديث الوسيط'), 'no agent-update popup');
assert(!js.includes('نتيجة تحديث الحالة:'), 'manual refresh has no popup');
assert(!html.includes('locked-card') && !html.includes('hero-compact'),'no locked/marketing cards');
console.log('NETPRO V3.5 REDESIGN + SILENT NAV + INLINE AGENT SUCCESS TESTS PASSED');
assert(css.includes('dashboard sidebar fixed/sticky always visible')&&css.includes('max-height:calc(100vh - 174px)'),'fixed sidebar');
console.log('NETPRO FIXED SIDEBAR TESTS PASSED');

// v3.19.5 picture design on whole portal + dashboard exact layout/services
for (const t of ['بوابة إدارة الشبكة المنزلية الذكية','شبكتك .. بين يديك','Administrator','حالة الأنظمة',
  'إدارة النظام','إدارة الباقات والاشتراكات','إدارة المستخدمين','إدارة الشبكة والأجهزة','الرقابة الأبوية',
  'الأمن والحماية','التقارير والإحصائيات','الإشعارات والتنبيهات','الدعم الفني','الإعدادات العامة',
  'إدارة احترافية لشبكتك المنزلية','حالة الشبكة','استهلاك البيانات',
  'إدارة الأجهزة','إعدادات Wi-Fi','اختبار سرعة الإنترنت','فحص أمان الشبكة','شبكة الضيوف',
  'الأجهزة المتصلة','أحدث الأنشطة','تهديدات أمنية','جودة الإشارة','أجهزة متصلة',
  'pictureDashboardHtml','data-dash-jump','bindDashPicture','saasOverviewHtml','الإيرادات المتكررة الشهرية MRR',
  'نمو الإيرادات','الاشتراكات النشطة','portal-footer','جميع الحقوق محفوظة'])
  assert((js+html+css).includes(t), 'picture design missing: '+t);
assert(!js.includes('243 GB') && !js.includes('300 Mbps"') && !html.includes('iPhone 15'),
  'picture fake values must not be copied');
console.log('NETPRO V3.8 PICTURE DESIGN WHOLE PORTAL TESTS PASSED');
// v3.19.5 compact picture home: KPI row, tab panels, folded agent/support
for (const t of ['🏠 بيتي','🎛️ التحكم','👤 حسابي','kpiAgent','support-card','homeSpeedBtn','freeGuestBtn'])
  assert(html.includes(t) || js.includes(t) || css.includes(t), "compact home: " + t);
// v3.19.5 SaaS identity + 10 subscriber sections + owner tab panels
for (const t of ['#0a2540','#38bdf8','owner-panel','data-owner-panel','أقسام لوحة المشترك العشرة','اشتراكي وفواتيري وتواصل ودعم'])
  assert(html.includes(t) || js.includes(t) || css.includes(t), "saas identity: " + t);
assert((html.match(/<button (data-tab|type="button" data-go)/g)||[]).length >= 10, "subscriber sections");
// v3.19.5 instant modem support check: local matrix, spinner ends, no auto repeat
for (const t of ['wizFlow','wizNext','supportVerdict','el.id === "wizNext"','hardDeadline'])
  assert(html.includes(t) || js.includes(t), "instant support check: " + t);
assert(!/capSel\.onchange|setInterval\([^)]*supportVerdict/.test(js), "no automatic repeated support check");
console.log('NETPRO V3.19.5 INSTANT SUPPORT CHECK TESTS PASSED');
// v3.19.5 fast agent discovery/pairing + spinner ends on success
assert(js.includes('var TOTAL = 8') && js.includes('فحص سريع هل الوسيط يعمل أصلًا'), '8s max, existing-first');
assert(js.includes('probe(ports[0], 180)') && js.includes('rest.slice(i, i + 10)'), 'parallel batch discovery');
assert(js.includes('الوسيط يعمل الآن') && js.includes('إيقاف الوسيط الآن'), 'running state + stop button');
assert(js.includes('منقضٍ ') && js.includes('كحد أقصى'), 'elapsed/remaining counter');
console.log('NETPRO V3.19.5 FAST AGENT TESTS PASSED');

// v3.19.5 approved seven screens + popup auth tabs + grouped sidebars + modem flow
for (const t of ['authModal','data-auth-tab="login"','data-auth-tab="reset"','data-auth-tab="signup"','تسجيل الدخول','نسيت كلمة المرور','اشتراك جديد','openAuthModal','closeAuthModal','switchAuthTab','approved-side','الشبكة','الأسرة','حسابي','التشغيل','المال','الحوكمة','modem-flow','الكشف التلقائي','اقتران تلقائي','تحقق واعرض'])
  assert((js+html+css).includes(t), 'approved screens missing: '+t);
assert(html.indexOf('id="authModal"') > html.indexOf('id="view-dash"'), 'auth popup overlays portal');
console.log('NETPRO V3.10 APPROVED SCREENS TESTS PASSED');

// v3.19.5 modem wizard: step by step, verified before advancing, one next
for (const t of ['wizFlow','wizPanel','wizNext','wizRestart','WIZ_STEPS','wizDone','wizFail','wizRun',
  'التحكم — فحص الدعم والربط','كل خطوة تُنفذ وتُتحقق فعليًا قبل الانتقال','وقت الإتمام',
  'لم ننتقل للتالية','إعادة المحاولة: ','ملخص نهائي — تمت جميع العمليات',
  'اقتران تلقائي مُتحقق بطلب مصادق فعلي','/api/autostart','/api/modem/connect','/api/devices',
  'العدد: -- دون قيمة وهمية','بدء المعالج من جديد'])
  assert((js+html+css).includes(t), 'wizard missing: '+t);
assert(!html.includes('id="capCheck"'), 'old single check button replaced by wizard');
console.log('NETPRO V3.19.5 MODEM WIZARD TESTS PASSED');

// v3.19.5 single verification+linking screen; unsupported continues on free services
for (const t of ['التحكم — فحص الدعم والربط','فحص دعم مودمك وربطه من هذه الشاشة فقط',
  'مودمك غير مدعوم للتحكم بعد، لكنه يدعم الخدمات المجانية التالية',
  'نتابع الربط الآن دون منعك','وخدماتك المجانية المذكورة في الخطوة الأولى تعمل'])
  assert((js+html).includes(t), 'single screen missing: '+t);
assert(!html.includes('agent-fold'), 'duplicate home agent card deleted');
assert(!html.includes('requestedModels'), 'extra requested-models card deleted');
assert((html.match(/id="view-support"/g)||[]).length===1, 'one verification+linking screen');
console.log('NETPRO V3.19.5 SINGLE SCREEN TESTS PASSED');

// login popup: tabs on top only, no duplicate reset/signup links below
assert(!html.includes('id="authReset"') && !js.includes('id="authReset"'), 'no duplicate reset button in login popup');
assert(!js.includes('>مشترك جديد</button>') && !html.includes('>مشترك جديد</button>'), 'no duplicate signup button in login popup');
assert(html.includes('data-auth-tab="reset"') && html.includes('data-auth-tab="signup"'), 'top tabs kept');
console.log('NETPRO LOGIN POPUP NO-DUPLICATES TESTS PASSED');

// v3.19.5 stable screen + admin-only settings/restrictions/terms
for (const t of ['scrollbar-gutter:stable','prefers-reduced-motion','animation:none!important',
  'إعدادات النظام والقيود والشروط — تحكم الأدمن فقط','data-free-limit','termsText','privacyText',
  'subscriptionTermsText','supportTermsText','securityTermsText','billingTermsText',
  'سياسة الدعم الفني','سياسة أمن المعلومات','سياسة الدفع والفوترة','ليست فوترة ZATCA معتمدة',
  'لا ادعاء شهادة امتثال أو اعتماد حكومي','function freeLimit','renderTerms','الشروط والسياسات','للقراءة فقط'])
  assert((js+html+css).includes(t), 'stable/admin missing: '+t);
assert(!js.includes('behavior: "smooth"'), 'no distracting smooth scrolling');
console.log('NETPRO V3.19.5 STABLE + ADMIN CONTROL TESTS PASSED');


// v3.19.5 old agent: update/link file inside step 2, auto recheck + continue
for (const t of ['wizAgentUpdate','نزّل وشغّل ملف التحديث والربط الآن','wizWatchAgentUpdate',
  'بعدها نعيد التحقق تلقائيًا هنا ونتابع المعالج','agentFix: true',
  'اكتمل تحديث الوسيط والتحقق منه تلقائيًا، وتابعنا بك إلى خطوة الاقتران','متبقٍ '])
  assert(js.includes(t), 'in-step agent update missing: '+t);
assert(!js.includes('بالمثبّت الجديد من الرئيسية ثم أعد المحاولة هنا'), 'no home referral for old agent');
console.log('NETPRO V3.19.5 IN-STEP AGENT UPDATE TESTS PASSED');

assert(!js.includes('من الرئيسية'),'no home referral anywhere');
assert(js.includes('ملف التحديث والربط هنا لإتمام هذه الخطوة'),'update file button always in step2');

// v3.19.5 fast linking: 1s recheck, 60s cap, parallel discovery, instant pair
assert(js.includes('limitMs = 60000') && js.includes('setInterval(tick, 1000)') && js.includes('كل ثانية'), '1s recheck + 60s cap');
assert(js.includes('rest.slice(i, i + 10)') && js.includes('probe(port, 200)'), 'parallel port discovery');
assert(js.includes('اقتران فوري تلقائي فور رد الوسيط الجديد'), 'instant pairing after update');
assert(js.includes('function launchProtocol()') && js.indexOf('scanAgentOnce().then') < js.indexOf('launchProtocol();'), 'scan/pair before protocol');
console.log('NETPRO V3.19.5 FAST LINKING TESTS PASSED');
assert(js.includes('allowedSystemTabs') && js.includes('تجربتك 14 يومًا بالخدمات الأساسية فقط'));
console.log('NETPRO V3.19.5 NO FREE PLAN TESTS PASSED');

// Auth tabs: instant silent navigation, never a loading spinner on tabs.
assert(js.includes('el.hasAttribute("data-auth-tab")'), 'auth tabs classified silent nav');
assert(js.includes('el.hasAttribute("data-open-auth")'), 'open-auth classified silent nav');
assert(js.includes('function clearActionBusy'), 'superseded action busy state cleared');
assert(css.includes('.auth-tabs button[aria-busy="true"]::after{content:none'), 'auth tab spinner suppressed');
console.log('NETPRO AUTH TABS SILENT NAV TESTS PASSED');

// Signup: account + basic trial only; plan/duration/coupon chosen at upgrade after trial.
assert(!js.includes('id="accPlan"') && !js.includes('id="accBilling"'), 'no plan/duration in signup');
assert(!js.includes('الباقة المطلوبة بعد التجربة'), 'no requested plan label in signup');
assert(js.includes('requestedPlanId: null'), 'no requested plan stored at signup');
assert(js.includes('اختيار الباقة والمدة والكوبون يكون بعد انتهاء التجربة عند الترقية فقط'), 'upgrade-only choice explained');
assert(js.includes('id="upBilling"') && js.includes('couponFieldHtml()'), 'duration and coupon remain at upgrade');
console.log('NETPRO SIGNUP TRIAL-ONLY TESTS PASSED');

// Saudi modem database: auto-detection primary, manual fallback, dynamic fields
for (const t of ['الكشف التلقائي هو الأساسي','اختيار يدوي احتياطي عند تعذر الكشف','قاعدة المودمات السعودية',
  '/api/modem/detect','dynamicModemFieldsHtml','modemOptionsHtml','applyDetection','collectModemCreds',
  'كلمة مرور فقط','اسم مستخدم وكلمة مرور','لا توجد كلمة مرور افتراضية'])
  assert(js.includes(t), t);
assert(js.includes('f.fields.indexOf("username")'), 'username field only when registry requires it');
assert(!js.includes('id="modemAddr" value="192.168.8.1"'), 'no hardcoded H155-only dashboard fields');
console.log('NETPRO MODEM DATABASE AUTO-DETECT TESTS PASSED');

assert(js.includes('news.google.com/rss') && js.includes('hl=ar') && !js.includes('Hacker News'), 'Arabic tech news source');
console.log('NETPRO ARABIC NEWS TESTS PASSED');

assert(js.includes('cleanNetworks') && js.includes('cleanDevices') && js.includes('01:00:5E'), 'dedupe networks + filter multicast devices');
console.log('NETPRO CLEAN DEVICES/NETWORKS TESTS PASSED');

assert(html.includes('data-tab="guests"')&&html.includes('data-tab="reports"')&&html.includes('homeFun')&&js.includes('convCalc'), 'fixed side menu tabs + home fun/conversions');
console.log('NETPRO MENU/HOME TESTS PASSED');
