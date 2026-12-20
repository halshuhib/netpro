// Firebase/Firestore integration audit (v3.13.11): cloud config, owner
// primary+verified, pricing single source, coupons, free vs locked home.
const fs = require("fs"), assert = require("assert");
const html = fs.readFileSync("index.html", "utf8");
const js = fs.readFileSync("assets/app.js", "utf8");
const cloud = fs.readFileSync("assets/cloud.js", "utf8");
const rules = fs.readFileSync("docs/firestore.rules", "utf8");
const src = html + js + cloud;

for (const t of ["netpro-a4814", "netpro-a4814.firebaseapp.com", "80379275640",
  "firebase-app-compat.js", "firebase-auth-compat.js", "firebase-firestore-compat.js",
  "assets/cloud.js?v=31311", "createUserWithEmailAndPassword", "signInWithEmailAndPassword",
  "sendEmailVerification", "sendPasswordResetEmail"])
  assert(src.includes(t), "firebase wiring missing: " + t);

// Owner primary sole + verified, never subscriber, cannot read tenants
assert(rules.includes("halshuhiyb@gmail.com") && rules.includes("email_verified == true"));
assert(rules.includes("match /tenants/{tenantId}") && rules.includes("notOwner()"));
assert(js.includes("Administrator الأساسي الوحيد"));
assert(!js.includes("passHash: hash") && !cloud.includes("passHash"), "no local password hashes");

// Pricing single source + trial + coupon default none + annual rule
for (const t of ["platform/pricing", "annualDiscountPercent", "بلا خصم", "couponApply",
  "يمكن منح كود خصم للاشتراك السنوي", "trialEndsAt", "تنبيه: متبقي من تجربتك",
  "بانتظار اعتماد Administrator", "لا بيع أو قبض قبل الحسم النظامي"])
  assert(src.includes(t), "pricing/subscription missing: " + t);
assert(rules.includes("match /platform/pricing") && rules.includes("allow read: if true"));
assert(rules.includes("match /coupons/{code}"));
assert(rules.includes("match /subscriptionRequests/{id}"));
assert(rules.includes("match /subscribers/{uid}"));
assert(rules.includes("match /modelRequests/{id}"));
assert(rules.includes("match /supportTickets/{id}"));
assert(rules.includes("match /internalMail/{id}"));
assert(rules.includes("allow read, write: if false"), "default deny");

// Rich free homepage + locked subscription services
for (const t of ["خدمات مجانية محدودة", "freeSchedBtn", "freeCovBtn", "freeDnsBtn",
  "freeGuestBtn", "freeDiagBtn", "خدمات الاشتراك — مقفلة حتى تشترك",
  "يشترط الاشتراك", "اشترك وافتحها", "locked-card"])
  assert(src.includes(t), "free/locked home missing: " + t);
assert((html.match(/locked-card/g) || []).length >= 6, "six locked cards");
assert(html.includes("3.13.11"));
assert(js.includes("Cloud.savePricing({ plans: defaultPlans()"), "owner first verified login seeds pricing");
// Remember-me + browser password save + forgot password (v3.13.11)
for (const t of ["تذكرني على هذا الجهاز", "ownerRemember", "loginRemember", "accRemember",
  "setPersistence", "Auth.Persistence", "P.LOCAL", "P.SESSION",
  'id="ownerLoginForm"', 'id="loginForm"', 'id="subscribeForm"',
  'name="username"', 'name="password"', 'autocomplete="current-password"',
  'autocomplete="new-password"', "نسيت كلمة المرور؟", "requestPasswordReset",
  "RESET_COOLDOWN_MS = 60000", "RESET_TIMEOUT_MS = 15000",
  "passwordResetCooldown", "مُسحت جلستك من هذا الجهاز", "data-eye"])
  assert(src.includes(t), "remember/forgot missing: " + t);
assert(!/localStorage\.setItem\([^)]*pass/i.test(js) &&
       !js.includes('store.set("password"') && !cloud.includes("password:"),
  "password must never be stored in localStorage/Firestore");
assert(js.includes('store.set("rememberMe", c.checked)'),
  "only the remember boolean is kept locally");

console.log("NETPRO CLOUD TESTS PASSED: Firebase Auth/Firestore, owner primary, pricing, coupons, free+locked home, remember-me + forgot password");
assert(js.includes('billingScope') && js.includes('couponScope') && js.includes('الاشتراك السنوي'));
assert(rules.includes("'autoRenew'") && rules.includes('request.resource.data.autoRenew == false'));
