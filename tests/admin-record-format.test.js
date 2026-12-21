// v3.28.38: NP-DB-02 on Hussein's screen — subscriber management and
// admin counters failed to render while finance worked. Root cause:
// planAr was declared in a narrower scope, so those sections threw
// "planAr is not defined". Records also arrive with mixed field types
// (numeric phone, Timestamp dates, map/array/empty fields); one bad
// record must never take down the section or pop a blocking error.
const fs = require("fs"), assert = require("assert");
const hd = fs.readFileSync("assets/hussein-design.js", "utf8");
const fin = fs.readFileSync("finance.html", "utf8");

// planAr in top scope, before loadAdmin/renderSubscriberManager use it
assert(hd.indexOf("window.planAr=planAr") > 0 &&
  hd.indexOf("window.planAr=planAr") < hd.indexOf("function loadAdmin()"),
  "planAr must be defined in top scope before loadAdmin");
for (const t of ["function npText", "function npList", "function npNum",
  "window._adminIncomplete", "subMgrNotice", "تنبيه داخل القسم"])
  assert(hd.includes(t), "record-format resilience missing: " + t);
assert(!hd.includes('toast("وصلت بيانات الإدارة، لكن تعذر عرض قسم'),
  "record-format failure must not pop a blocking error");
// per-record isolation in manager + counters
assert(hd.includes("سجل ناقص الصيغة — بقية المشتركين ظاهرون طبيعيًا"),
  "per-row isolation missing");
// finance list tolerates numeric/map fields; sync button stays,
// the two buttons Hussein asked to remove are gone
assert(fin.includes("function finText") && fin.includes("function finDateText"),
  "finance record-format helpers missing");
assert(fin.includes("تحديث / مزامنة من السحابة"), "sync button must stay");
assert(!fin.includes("طلب اشتراك / فاتورة"), "order button must be removed");
assert(!fin.includes(">مشترك جديد<") && !fin.includes("<span>مشترك جديد</span>"),
  "new subscriber button must be removed");
console.log("ADMIN RECORD FORMAT TESTS PASSED: planAr top scope, mixed-type records, inline notice, buttons removed");
