/* service worker بسيط: بيخلي الموقع قابل للتثبيت كتطبيق،
   وبيخزن هيكل الصفحة والأيقونات عشان يفتح بسرعة لو النت ضعيف.
   بيانات الشيت مش بتتخزن — لازم تكون لايف دايمًا. */
var CACHE = "iso-building-v2";
var SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./config.js",
  "./data.js",
  "./iso.js",
  "./app.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
  "./icons/apple-touch-icon-180.png"
];

self.addEventListener("install", function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(SHELL.map(function (u) {
      return c.add(new Request(u, { cache: "reload" })).catch(function () {});
    }));
  }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  var sameOrigin = url.origin === self.location.origin;
  var isSheet = /docs\.google\.com|googleusercontent\.com|gstatic\.com/.test(url.hostname);
  if (isSheet || !sameOrigin) return;              // بيانات الشيت: دايمًا من الشبكة
  var isAsset = /\.(css|js|png|svg|json|webmanifest)$/.test(url.pathname) || url.pathname === "/";
  if (!isAsset) return;
  e.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok) caches.open(CACHE).then(function (c) { c.put(req, res.clone()); });
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
