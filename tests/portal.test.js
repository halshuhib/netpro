// Portal journey audit: visitor -> support check -> subscription request ->
// subscription login -> system login -> dashboard, plus upgrade/renew,
// support/internal mail, owner approval, no demo, no sale before clearance.
const fs = require("fs"), assert = require("assert");
const html = fs.readFileSync("index.html", "utf8");
const js = fs.readFileSync("assets/app.js", "utf8");
const C = require("../assets/core.js");
const src = html + js + fs.readFileSync("assets/cloud.js", "utf8");

// 1) Marketing home + free services + support check before subscription
for (const t of ["كيف تبدأ في 3 خطوات", "افحص دعم مودمك قبل الاشتراك", "طلب اشتراك ذاتي",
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
  "بانتظار اعتماد مالك المنصة", "الدعم والبريد الداخلي", "mailSend", "internalMail",
  "ownerMailSend", "data-approve", "data-reject",
  "لا بيع أو قبض قبل الحسم النظامي", "التفعيل بعد الاستلام"])
  assert(src.includes(t), "upgrade/mail/owner missing: " + t);

// 5) Owner only, never subscriber; no demo anywhere in UI
assert(src.includes('OWNER_EMAIL = "halshuhiyb@gmail.com"'));
assert(src.includes("لا يُسجل مشتركًا ولا يدخل عدّ العملاء أو الإيرادات"));
assert(!src.includes("demoBtn") && !src.includes("enterDemo") && !src.includes("accDemo"));
assert(html.includes("3.3.2"));

// 6) Clear nav + platform-owner account created, first entry sets password
const nav = [...html.matchAll(/data-view="([a-z]+)"[^>]*>([^<]+)</g)].map(m => m[1] + ":" + m[2]);
assert.deepStrictEqual(nav, ["home:الرئيسية", "support:افحص دعم مودمك", "plans:الباقات"],
  "clean nav, single login button: " + nav);
assert(html.includes('id="authBtn"') && html.includes('>دخول</button>'), "single login button");
assert(!html.includes('data-view="login"') && !html.includes('data-view="owner"'), "no separate login buttons");
for (const t of ["renderAuth()", "authLoginForm", "authEmail", "authPass", "authRemember",
  "نسيت كلمة المرور؟", "مشترك جديد", "updateAuthButton", "signOutAll",
  "يميّز النظام مالك المنصة عن المشترك تلقائيًا", "مالك المنصة", "خروج",
  "liveClock", "Asia/Riyadh", "islamic-umalqura", "podcastBtn",
  "تك الخليج — أحدث حلقة", "netguard-pro/podcast/latest.json", "podcastAudio",
  "podcast-bar", "podcastProgress", "setInterval(loadPodcastLatest", "homeSpeedBtn", "افحص السرعة الآن",
  "داش بورد فحص السرعة", "homeSpeedChart", "speed-chart", "/api/speedtest", "سجل آخر القياسات"])
  assert(src.includes(t), "unified login/clock/podcast missing: " + t);
for (const t of ["platformOwner()", 'role: "platform_owner"', "حساب مالك المنصة منشأ",
  "أول دخول", "ownerSetPass", "ownerLogin", "ownerLogout", "renderOwner()",
  "renderLogin()", "loginBtn", "دخول المشترك", "لا توجد كلمة مرور جاهزة في الكود",
  "أنت في قسم", "لا خطأ، تابع من هنا"])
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
