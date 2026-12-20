// Portal journey audit: visitor -> support check -> subscription request ->
// subscription login -> system login -> dashboard, plus upgrade/renew,
// support/internal mail, owner approval, no demo, no sale before clearance.
const fs = require("fs"), assert = require("assert");
const html = fs.readFileSync("index.html", "utf8");
const js = fs.readFileSync("assets/app.js", "utf8");
const C = require("../assets/core.js");
const src = html + js + fs.readFileSync("assets/cloud.js", "utf8");

// 1) Marketing home + free services + support check before subscription
for (const t of ["كيف تبدأ في 3 خطوات", "التحقق والربط — شاشة واحدة", "طلب اشتراك ذاتي",
  "دخول نظام الشبكة", "لماذا نت برو؟", "خدمات مجانية محدودة", "داش بورد ديناميكي",
  "renderSupportForm(v.cap)", "الطرازات المطلوبة"])
  assert(src.includes(t), "home/support missing: " + t);

// 2) Plans + 14-day trial + mandatory username/mobile/email + marketing consent
for (const t of ["platformPlans", "renderPlans", "تجربة مجانية 14 يومًا",
  "اسم المستخدم *", "رقم الجوال *", "البريد الإلكتروني *", "accMarketing",
  "أوافق على رسائل الترويج", "normalizeSaudiMobile", "trialState"])
  assert(src.includes(t), "subscription request missing: " + t);
assert.strictEqual(C.trialState(Date.now(), Date.now()).daysLeft, 14);
assert.strictEqual(C.normalizeSaudiMobile("0500000011"), "+966500000011");

// 3) Two-stage login: subscription then system per specialist
for (const t of ["حساب الاشتراك", "دخول نظام الشبكة", "من يدخل الآن؟",
  "مالك الشبكة / المدير", "مسؤول الأسرة", "مشاهدة فقط", "openDash"])
  assert(src.includes(t), "two-stage login missing: " + t);

// 4) Upgrade/renew/support/internal mail + owner approval, no sale yet
for (const t of ["الترقية والتجديد", "data-upgrade", "data-renew", "addSubRequest",
  "بانتظار اعتماد Administrator", "الدعم والبريد الداخلي", "mailSend", "internalMail",
  "ownerMailSend", "data-approve", "data-reject",
  "لا بيع أو قبض قبل الحسم النظامي", "التفعيل بعد الاستلام"])
  assert(src.includes(t), "upgrade/mail/owner missing: " + t);

// 5) Owner only, never subscriber; no demo anywhere in UI
assert(src.includes('OWNER_EMAIL = "halshuhiyb@gmail.com"'));
assert(!src.includes("حسابك منفصل تمامًا") && src.includes("سيتعرف النظام على حسابك تلقائيًا"));
assert(!src.includes("demoBtn") && !src.includes("enterDemo") && !src.includes("accDemo"));
assert(html.includes("3.13.12"));

// 6) Clear nav + platform-owner account created, first entry sets password
const nav = [...html.matchAll(/data-view="([a-z]+)"[^>]*>([^<]+)</g)].map(m => m[1] + ":" + m[2]);
assert.deepStrictEqual(nav, ["home:الرئيسية", "support:التحقق والربط", "plans:الباقات"],
  "clean nav, single login button: " + nav);
assert(html.includes('id="authBtn"') && html.includes('>دخول</button>'), "single login button");
assert(!html.includes('data-view="login"') && !html.includes('data-view="owner"'), "no separate login buttons");
for (const t of ["renderAuth()", "authLoginForm", "authEmail", "authPass", "authRemember",
  "نسيت كلمة المرور؟", "مشترك جديد", "updateAuthButton", "signOutAll",
  "يميّز النظام Administrator عن المشترك تلقائيًا", "Administrator", "خروج",
  "liveClock", "Asia/Riyadh", "islamic-umalqura", "podcastBtn",
  "تك الخليج — أحدث حلقة", "netguard-pro/podcast/latest.json", "podcastAudio",
  "podcast-bar", "podcastProgress", "setInterval(loadPodcastLatest", "homeSpeedBtn", "افحص السرعة الآن",
  "داش بورد فحص السرعة", "homeSpeedChart", "speed-chart", "/api/speedtest", "سجل آخر القياسات"])
  assert(src.includes(t), "unified login/clock/podcast missing: " + t);
for (const t of ["platformOwner()", 'role: "platform_owner"', "حساب Administrator منشأ",
  "أول دخول", "ownerSetPass", "ownerLogin", "ownerLogout", "renderOwner()",
  "renderLogin()", "loginBtn", "دخول المشترك", "لا توجد كلمة مرور جاهزة في الكود",
  "Silent navigation"])
  assert(src.includes(t), "owner/login/nav missing: " + t);
assert(!src.includes("ownerCardHtml") && !src.includes('show("account")'), "no buried owner card");
const rules = fs.readFileSync("docs/firestore.rules", "utf8");
assert(rules.includes("isPlatformOwner") && rules.includes("halshuhiyb@gmail.com")
  && rules.includes("/platform/pricing") && rules.includes("subscriptionRequests"), "firestore owner rules");

for (const t of ["مركز التواصل", "تواصل جماعي", "الموافقون على الترويج فقط", "wa.me/",
  "أرشفة المشترك", "استعادة من الأرشفة", "الإحالات", "اعتماد الإحالة (+10 أيام للطرفين)",
  "إشعاراتي", "تحديد مقروء", "خدمات مجانية محدودة", "FREE_LIMITS", "useFree",
  "حد الخدمة المجانية اليومي", "مجاني محدود: فحصا سرعة يوميًا",
  "الإدارة المالية والفوترة", "إثبات سداد التحويل", "قيد مزدوج", "سجل القيود والتدقيق",
  "إشعار دائن", "عكس موثق بدل حذف", "تصدير التقرير المالي CSV",
  "طباعة / PDF الفاتورة", "مشاركة الفاتورة", "ليست فوترة ZATCA معتمدة",
  "الرقم الضريبي", "لا ضريبة عليك حاليًا", "بيانات السجل الضريبي", "ضريبة 15% إجبارية",
  "السعر شامل وتُستخرج منه", "شامل ضريبة القيمة المضافة", "دون أي إضافة فوق السعر المعلن", "invoiceQrData", "لا ضريبة إطلاقًا ولا تفعيل يدوي"])
  assert(src.includes(t), "hisn-compatible/finance/free-limit missing: " + t);
const rules2 = fs.readFileSync("docs/firestore.rules", "utf8");
for (const t of ["/referrals/{id}", "/notifications/{id}", "/financeLedger/{id}", "allow update, delete: if false"])
  assert(rules2.includes(t), "firestore rule missing: " + t);
console.log("NETPRO PORTAL JOURNEY TESTS PASSED: visitor->support->subscribe->login->dashboard + owner account");

// v3.13.12 owner current plan + subscriber extend/upgrade/expired + sidebar
for (const s of ["باقتي الحالية","Administrator","لا باقة اشتراك تشتريها","تمديد باقتي الحالية",
 "بعد انتهاء الفترة يحق لك اختيار أي باقة","side-nav","قائمة بوابة إدارة الشبكة المنزلية الذكية","قائمة Administrator Super Admin",
 "إدارة الباقات والاشتراكات","الدعم الفني","الخدمات السريعة","data-owner-jump"])
  assert(src.includes(s), "v3.4 portal missing: " + s);
const basic={id:"basic",name:"الأساسية",price:19}, family={id:"family",name:"العائلية",price:39};
assert.strictEqual(C.planActionState({isOwner:true}).canSubscribe,false);
assert.strictEqual(C.planActionFor({isOwner:true},basic,basic).action,"owner");
assert.strictEqual(C.planActionFor({status:"active",currentPlanId:"basic"},basic,basic).action,"extend");
assert.strictEqual(C.planActionFor({status:"active",currentPlanId:"basic"},family,basic).action,"upgrade");
assert.strictEqual(C.planActionFor({status:"active",currentPlanId:"family"},basic,family).disabled,true);
assert.strictEqual(C.planActionFor({status:"active",currentPlanId:"family",expired:true},basic,family).action,"choose");
assert.strictEqual(C.planActionFor({status:"trial",currentPlanId:"basic"},family,basic).action,"choose");

for (const s of ["كامل مواصفات أعلى باقة","دون حدود مجانية ودون اشتراك","استخدم كل خدمات أعلى باقة",
 "إدارة البوابة — Administrator","ownerEnterSystem","topPlan()"])
  assert(src.includes(s), "owner top-plan missing: " + s);
for(const s of ["Administrator","Super Admin","إدارة المشتركين","إدارة الباقات","الاشتراكات","المدفوعات والفواتير","الشبكات والراوترات","إدارة الخدمات","إدارة الخصومات","المستخدمون والصلاحيات RBAC","الإشعارات","التقارير","إعدادات النظام","سجل العمليات","إنشاء باقة جديدة","إعدادات الفترة التجريبية","منع تكرار التجربة","التفعيل بعد تأكيد الدفع","MRR / ARR","لا قيم وهمية","staffRoles","auditLogs","loginLogs"])
 assert(src.includes(s)||rules.includes(s),"SaaS missing: "+s);
assert(!src.includes("فُعّلت باقتك.\" :"),"approval must not activate");
console.log("NETPRO SAAS PORTAL TESTS PASSED");
for(const s of ["businessRecords","businessSectionHtml","مركز التقارير التنفيذية","businessCsvBtn","السياسات الـ17","data-biz-add","data-biz-archive"]) assert(src.includes(s)||rules.includes(s),"central business missing: "+s);
console.log("NETPRO CENTRAL BUSINESS PORTAL TESTS PASSED");
assert(!html.includes('<h3>المجانية</h3>') && html.includes('لا توجد باقة مجانية دائمة') && html.includes('تجربة 14 يومًا بالخدمات الأساسية'));
assert(js.includes('إلغاء التجديد فقط') && js.includes('اشتراكك المدفوع مستمر حتى'));
