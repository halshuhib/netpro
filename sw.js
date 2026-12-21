// NetPro service worker v3.16.1 — app-shell cache only; never cache account/API data.
var CACHE = "netpro-shell-v3.28.23";
var SHELL = ["./", "./index.html", "./manifest.webmanifest",
  "./assets/app.css?v=3161", "./assets/core.js?v=3200",
  "./assets/insights.js?v=3161", "./assets/cloud.js?v=3171", "./assets/app.js?v=3200", "./assets/console.css?v=3200", "./assets/console.js?v=3200", "./assets/console-data.js?v=3200",
  "./assets/icons/icon-192.png", "./assets/icons/icon-512.png"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return; // network only for Firebase/agent/APIs
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(function (res) {
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
    return res;
  }).catch(function () { return caches.match(e.request); }));
});
