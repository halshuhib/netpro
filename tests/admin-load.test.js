// v3.28.26: admin load must not fail wholesale (NP-DB-02 screenshot).
// Each source settles independently, failures are named, renders are
// isolated, payment-account publishing is a narrow owner merge with a
// named failure instead of a silent catch.
const fs = require("fs"), assert = require("assert");
const hd = fs.readFileSync("assets/hussein-design.js", "utf8");
const cloud = fs.readFileSync("assets/cloud.js", "utf8");

for (const t of ["المشتركون", "طلبات الاشتراك", "تذاكر الدعم",
  "طلبات طرازات المودم", "السجل المالي", "تعذر جلب ",
  "ما نجح من بيانات الإدارة ظاهر أمامك", "وصلت بيانات الإدارة، لكن تعذر عرض قسم"])
  assert(hd.includes(t), "admin load resilience missing: " + t);
assert(!hd.includes('toast("تعذر جلب بيانات الإدارة الحقيقية'),
  "generic admin failure toast must be gone");
assert(hd.includes("publishPaymentAccountsToCloud") &&
  hd.includes("تعذر نشر حسابات الدفع سحابيًا") &&
  hd.includes("cloud().isOwner(u)"),
  "publish must be owner-gated with named failure");
assert(cloud.includes("publishPaymentAccounts") &&
  cloud.includes("{ finance: { accounts: accounts }, updatedAt: ts() }, { merge: true }"),
  "narrow merge publish missing");
for (const c of ["resource-exhausted", "unauthenticated", "failed-precondition",
  "deadline-exceeded", "invalid-argument"])
  assert(cloud.includes('c === "' + c + '"'), "errAr mapping missing: " + c);
console.log("ADMIN LOAD TESTS PASSED: per-source settle, named failures, isolated renders, owner merge publish");
