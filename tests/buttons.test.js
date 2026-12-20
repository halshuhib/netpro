// Button audit: every button template in index.html + app.js must have a
// handler binding, and the universal feedback system must cover all clicks.
const fs = require("fs"), assert = require("assert"), vm = require("vm");
const html = fs.readFileSync("index.html", "utf8");
const js = fs.readFileSync("assets/app.js", "utf8");
const css = fs.readFileSync("assets/app.css", "utf8");
const consoleJs = fs.readFileSync("assets/console.js", "utf8");
const bindings = js + consoleJs;
const src = html + js;
// A single syntax error kills every handler (v3.12.6 regression): parse
// each shipped script exactly as the browser would before auditing.
for (const f of ["assets/core.js", "assets/cloud.js", "assets/app.js"])
  new vm.Script(fs.readFileSync(f, "utf8"), { filename: f });

const buttons = [...src.matchAll(/<button[^>]*>/g)].map(m => m[0]);
const downloadLinks = [...src.matchAll(/<a[^>]*class="btn[^>]*>/g)].map(m => m[0]);
assert(buttons.length >= 85, "button templates inventoried: " + buttons.length);
assert(downloadLinks.length >= 6, "download .btn links inventoried");
for (const a of downloadLinks) assert(
  (a.includes('href="NetPro-Setup.bat"') && a.includes("download")) || a.includes("https://wa.me/") || a.includes("http://127.0.0.1:8765/#support") || a.includes("https://halshuhib.github.io/netpro/#support") || a.includes("https://halshuhib.github.io/hawwala/"),
  "no dead download link: " + a);

let audited = 0;
for (const b of buttons) {
  const id = (b.match(/id="([A-Za-z0-9_-]+)"/) || [])[1];
  const data = [...b.matchAll(/\s(data-[a-z-]+)=/g)].map(m => m[1]);
  const inline = b.includes("onclick=");
  assert(id || data.length || inline, "button with no id/data/onclick (unbindable): " + b);
  if (id) assert(
    js.includes('$("#' + id + '")') || js.includes('getElementById("' + id + '")') ||
    js.includes('querySelector("#' + id + '")') || bindings.includes('"' + id + '"'),
    "button #" + id + " has no handler binding");
  for (const d of data) {
    const bound =
      js.includes("[" + d + "]") || js.includes("[" + d + "^=") ||
      (d === "data-view" && js.includes("#mainNav button")) ||
      (d === "data-tab" && js.includes("#dashTabs button")) ||
      (d === "data-mobile-target" && js.includes("dataset.mobileTarget"));
    assert(bound, "button " + d + " has no handler binding: " + b);
  }
  audited++;
}

// Universal feedback: immediate working state + clear Arabic result.
for (const t of ["universal button feedback: no silent buttons", "actionStatus", "setActionStatus",
  "جارٍ تنفيذ", "بانتظار تأكيدك", "بدأ تنزيل", "ولم تظهر نتيجة", "لم نعتبره ناجحًا",
  "قيد الإثبات على مودمك", 'el.setAttribute("aria-busy", "true")', "aria-live"])
  assert((src).includes(t), "feedback missing: " + t);
assert(css.includes(".action-status") && css.includes('button[aria-busy="true"]'), "feedback CSS");

// Previously silent / broken buttons now respond explicitly.
for (const t of ["renderSupportForm(v.cap)", "نُزّل تقرير التشخيص",
  "نُزّل التقرير الأسبوعي", "تنبيهات مقروءة", "لا تنبيهات غير مقروءة أصلًا",
  "تم تغيير الثيم", "freeGuestBtn", "تعذر فصل جلسة المودم", "تعذر إيقاف الوسيط",
  "جارٍ إرسال طلب الإدراج", "جارٍ قراءة ملف النسخة الاحتياطية", "aria-pressed"])
  assert(js.includes(t), "silent-button fix missing: " + t);
assert(html.includes("3.20.0") && js.includes("toastOk"));
assert(!html.includes("onclick=\"document.getElementById('toastModal')"), "toast button has real handler");

console.log("NETPRO BUTTON AUDIT PASSED: " + audited + " button templates + " +
  downloadLinks.length + " download links, every one bound with visible feedback");

assert(!src.includes("demoBtn") && !src.includes("enterDemo") && !src.includes("accDemo"), "no demo entry in UI");
assert(src.includes("halshuhiyb@gmail.com") && src.includes("ownerLogin") && src.includes("ownerSetPass") && src.includes("plansSave"), "owner panel present");
console.log("NETPRO NO-DEMO OWNER UI TESTS PASSED");
// v3.20.0: podcast never enters generic waiting watcher; spinner/status
// clears immediately on click and on actual playing; clock actually starts.
assert(js.includes('el.id === "podcastBtn"'), "podcast exempt from waiting watcher");
assert(js.includes("audio.onplaying") && js.includes('hideActionStatus(); pBtn.disabled = false'), "podcast indicator clears on playing");
assert(js.includes("startClock();"), "live clock started");
assert(html.includes('id="versionBadge"') && html.includes("الإصدار v3.20.0"), "visible version badge");
console.log("NETPRO V3.20.0 PODCAST/CLOCK TESTS PASSED");
