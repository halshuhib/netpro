// Portal view audit (v3.13.12): no blank section, owner form visible at top,
// footer pinned to page bottom, cache-busted assets (stale JS caused the
// blank owner page in v3.1.0: old app.js hid every view then threw).
const fs = require("fs"), assert = require("assert");
const html = fs.readFileSync("index.html", "utf8");
const js = fs.readFileSync("assets/app.js", "utf8");
const css = fs.readFileSync("assets/app.css", "utf8");

// 1) Cache-busting: index and assets always move together.
for (const t of ['assets/app.css?v=31311', 'assets/core.js?v=31311', 'assets/app.js?v=31311'])
  assert(html.includes(t), "asset not cache-busted: " + t);
assert(html.includes("3.13.12"), "version label");

// 2) Every portal view ships visible, non-empty static content.
const views = ["home", "support", "plans", "auth", "subscribe", "login", "owner", "system", "dash"];
for (const v of views) {
  const start = html.indexOf('id="view-' + v + '"');
  assert(start !== -1, "missing view " + v);
  const rest = html.slice(start);
  const next = rest.slice(10).search(/id="view-|<footer>/);
  const chunk = next === -1 ? rest : rest.slice(0, next + 10);
  const text = chunk.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  assert(text.length > 40, "view " + v + " is blank/too thin: " + text.length);
}

// 3) Owner section: first-login password form is in the static HTML itself,
//    so it appears immediately even before/without JS rendering.
const ownerStart = html.indexOf('id="view-owner"');
const ownerChunk = html.slice(ownerStart, html.indexOf('id="view-system"'));
for (const t of ["حساب Administrator منشأ", "أول دخول", "halshuhiyb@gmail.com",
  'id="ownerEmail"', 'id="ownerPass1"', 'id="ownerPass2"', 'id="ownerSetPass"',
  "ضبط كلمة المرور وتوثيق البريد", "owner-first-card"])
  assert(ownerChunk.includes(t), "owner static form missing: " + t);

// 4) Footer always at the bottom (flex column + margin-top:auto).
for (const t of ["min-height:100vh", "flex-direction:column", "main.wrap{flex:1",
  "footer{margin-top:auto"])
  assert(css.includes(t), "sticky-footer CSS missing: " + t);
assert(css.includes('scroll-margin-top:150px'), "section scroll margin");

// 5) show(): renders before revealing, guards missing views, verifies
//    content, scrolls to the section, and deep-links via #view.
for (const t of ["ensureViewContent", "Render BEFORE revealing",
  'if (view === "owner") renderOwner()', "scrollIntoView",
  "history.replaceState", "initialView", "location.hash"])
  assert(js.includes(t), "show() guard missing: " + t);
assert(js.indexOf('if (view === "owner") renderOwner()') <
       js.indexOf('el.classList.toggle("hidden", v !== view)'),
       "owner renders before reveal");

console.log("NETPRO VIEW AUDIT PASSED: " + views.length +
  " portal sections non-empty, owner form static-visible, footer pinned, assets cache-busted");
