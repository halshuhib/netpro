// v3.28.32 (NP-PAY-03 screenshot): Administrator is not a subscriber.
// loadAccount must branch on owner BEFORE any getSubscriber call, publish
// payment accounts independently of admin load, and isolate every source
// so one failure is named correctly instead of "تعذر جلب اشتراكك".
const fs = require("fs"), assert = require("assert");
const hd = fs.readFileSync("assets/hussein-design.js", "utf8");
const cloud = fs.readFileSync("assets/cloud.js", "utf8");
const idx = fs.readFileSync("index.html", "utf8");

const start = hd.indexOf("function loadAccount(u){");
const end = hd.indexOf("// ===== إدارة الباقات", start);
assert(start > 0 && end > start, "loadAccount not found");
const fn = hd.slice(start, end);

const ownerBranch = fn.indexOf("if(owner){");
const firstGetSub = fn.indexOf("getSubscriber");
assert(ownerBranch > 0 && firstGetSub > ownerBranch,
  "owner branch must precede any getSubscriber call");
const ownerBlock = fn.slice(ownerBranch, fn.indexOf("function renderSub"));
assert(!ownerBlock.includes("getSubscriber") && !ownerBlock.includes("myRequests"),
  "owner must never fetch a subscription or own requests");
assert(ownerBlock.includes("publishPaymentAccountsToCloud"),
  "owner sign-in must publish payment accounts immediately");
assert(ownerBlock.indexOf("publishPaymentAccountsToCloud") <
       ownerBlock.indexOf("loadAdmin()"),
  "publishing must not wait for admin load");
assert(ownerBlock.includes("تعذر تحميل بيانات الإدارة"),
  "admin failure must be named as admin, not subscription");
assert(fn.includes("createSubscriber") && fn.includes('status:"trial"'),
  "missing subscriber record must be created as trial only");
assert(fn.includes("تعذر جلب سجل اشتراكك من قاعدة البيانات"),
  "subscriber failure must name its source");
assert(!fn.includes('toast("تعذر جلب اشتراكك: "'),
  "old generic mislabelled toast must be gone");
assert(hd.includes("Object.assign({},doc.finance||{},data)"),
  "saving finance settings must preserve published accounts");
assert(cloud.includes('replace(/^firestore\\//, "")'),
  "errAr must strip firestore/ code prefix");
assert(idx.includes("v3.28.32") && idx.includes("finance.html?v=3322"),
  "version/cache bump missing");
console.log("OWNER NO-SUBSCRIPTION TESTS PASSED: owner skips subscription fetch, sources isolated, publish independent");

// Two active wallets sharing one mobile: default Barq + STCPay.
// Both must appear, default first and labelled; dedupe by provider+number.
const segStart = hd.indexOf("function payLogoHtml(a,size){");
const segEnd = hd.indexOf("// Admin: publish local finance accounts", segStart);
assert(segStart > 0 && segEnd > segStart, "payment accounts segment missing");
const store = {
  netpro_finance_accounts: JSON.stringify([
    { id: "w-stc", type: "wallet", provider: "STCPay", holder: "حسين", accNumber: "05xxxxxxxx", active: true, isDefault: false },
    { id: "w-barq", type: "wallet", provider: "برق", holder: "حسين", accNumber: "05xxxxxxxx", active: true, isDefault: true }
  ]),
  netpro_zatca_finance_v2: "{}"
};
const sandboxWindow = {};
const fnFactory = new Function("window", "localStorage", "finPublic", "esc",
  hd.slice(segStart, segEnd) + ";return window;");
const escFn = x => String(x == null ? "" : x);
const w = fnFactory(sandboxWindow,
  { getItem: k => store[k] || null }, () => ({}), escFn);
const st = w.paymentAccountStatus();
assert.strictEqual(st.options.length, 2, "both wallets must appear");
assert.strictEqual(st.options[0].provider, "برق", "default wallet first");
assert.strictEqual(st.options[0].isDefault, true);
assert(st.options[0].html.includes("افتراضي"), "default labelled");
assert.strictEqual(st.options[1].provider, "STCPay");
assert(hd.includes("name='ord-pay'") && hd.includes("paymentProvider:paySel"),
  "form must offer choice and record it in the request");
assert(hd.includes("isDefault:!!a.isDefault"),
  "cloud publish must carry isDefault");
console.log("TWO-WALLET TESTS PASSED: default Barq first+labelled, STCPay present, choice recorded");

// Single pricing authority: portal admin publishes planSettings to cloud,
// finance.html reads it read-only and cannot edit packages.
const fin = fs.readFileSync("finance.html", "utf8");
assert(cloud.includes("publishPlanSettings"), "cloud publish missing");
assert(hd.includes("syncPlanSettingsFromCloud") && hd.includes("publicPlanSettings"),
  "portal pricing sync missing");
assert(!hd.includes("coupons:planSettings.coupons"),
  "coupon codes must never be published publicly");
assert(fin.includes("syncPackagesFromPortal") && fin.includes("قراءة فقط"),
  "finance must read portal pricing read-only");
assert(!fin.includes("onclick=\"openPackageModal(") && !fin.includes("onclick=\"deletePackage("),
  "finance package edit/delete buttons must be gone");
console.log("SINGLE PRICING AUTHORITY TESTS PASSED: portal edits, finance reads");
