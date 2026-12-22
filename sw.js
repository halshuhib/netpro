// NetPro service worker v3.28.55 — network-first app shell; never cache account/API data.
var CACHE = "netpro-shell-v3.28.55";
var SHELL = ["./", "./index.html", "./manifest.webmanifest", "./health.json",
  "./assets/core.js?v=32855", "./assets/cloud.js?v=32855",
  "./assets/hussein-design.js?v=32855", "./assets/services-plus.js?v=32855",
  "./assets/finance-plus.js?v=32855", "./assets/finance-pro.js?v=32855",
  "./assets/icons/icon-192.png", "./assets/icons/icon-512.png"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); })
    .catch(function () {}).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Network-first with no-cache: a new deploy always wins over any shell copy.
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(function (res) {
    if (res && res.ok) { var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(e.request, { ignoreSearch: true }); }));
});
