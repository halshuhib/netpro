// v3.28.29: stale tab must not keep old build; publish verifies cloud;
// account logos (uploaded or initials badge) in admin card + payment form.
const fs=require("fs"),assert=require("assert");
const idx=fs.readFileSync("index.html","utf8");
const hd=fs.readFileSync("assets/hussein-design.js","utf8");
const fin=fs.readFileSync("finance.html","utf8");
const sw=fs.readFileSync("sw.js","utf8");
const health=JSON.parse(fs.readFileSync("health.json","utf8"));
assert.strictEqual(health.version,"3.28.29","health version");
assert(idx.includes('window.__NP_PAGE_VERSION=PAGE')&&idx.includes("np-force-update"),
  "forced update guard missing");
assert(idx.includes("updateViaCache:'none'")&&idx.includes("controllerchange"),
  "SW update wiring missing");
assert(idx.includes("assets/hussein-design.js?v=32829")&&idx.includes("finance.html?v=3319"),
  "asset cache-bust missing");
assert(sw.includes("netpro-shell-v3.28.29")&&sw.includes("ignoreSearch"),
  "SW shell stale");
assert(hd.includes("npDiag")&&hd.includes("رمز السبب"),
  "named diagnostics missing");
assert(hd.includes("return cloud().getPricing();")&&hd.includes("لم تصل الحسابات إلى المستند السحابي"),
  "publish must verify by re-read");
assert(!hd.includes('if(localStorage.getItem("netpro-accounts-published")===hash)return;'),
  "local published flag must not skip cloud compare");
assert(hd.includes("payLogoHtml")&&hd.includes("logo:a.logo||\"\""),
  "payment form logo missing");
assert(fin.includes("bankLogoHtml")&&fin.includes("onBankLogoFile")&&
       fin.includes("removeBankLogo")&&fin.includes("logo:b.logo||''"),
  "finance logo upload/remove/publish missing");
const banksSeg=fin.slice(fin.indexOf("function renderBanks"),fin.indexOf("function openBankModal"));
assert(!banksSeg.includes("fa-building-columns")&&banksSeg.includes("bankLogoHtml(b,44)"),
  "empty-square icon must be gone from bank cards");
// initials badge behaviour, extracted live
const seg=hd.slice(hd.indexOf("function payLogoHtml"),hd.indexOf("function payAccountKey"));
const esc=x=>String(x==null?"":x);
const payLogoHtml=new Function("esc","window",seg+";return payLogoHtml;")(esc,{});
const badge=payLogoHtml({provider:"برق"},40);
assert(badge.includes("ب")&&badge.includes("hsl("),"initials badge");
const img=payLogoHtml({provider:"STCPay",logo:"data:image/png;base64,AAAA"},40);
assert(img.startsWith("<img"),"uploaded logo img");
const bad=payLogoHtml({provider:"STCPay",logo:"javascript:alert(1)"},40);
assert(!bad.includes("javascript:"),"non-image logo rejected");
console.log("FORCE-UPDATE + LOGO TESTS PASSED");
