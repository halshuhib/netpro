const fs = require('fs'), assert = require('assert');
const html = fs.readFileSync('index.html', 'utf8');
const css = fs.readFileSync('assets/app.css', 'utf8').replace(/\r\n/g, '\n');
const js = fs.readFileSync('assets/app.js', 'utf8');
const core = fs.readFileSync('assets/core.js', 'utf8');

// Version
assert(html.includes('3.18.0') && core.includes('"3.18.0"'), 'version 3.18.0');
assert(!html.includes('مالك المنصة') && !js.includes('مالك المنصة'), 'Administrator label only');

// PWA: manifest + service worker exist and are linked
assert(fs.existsSync('manifest.webmanifest'), 'manifest exists');
assert(fs.existsSync('sw.js'), 'service worker exists');
const manifest = JSON.parse(fs.readFileSync('manifest.webmanifest', 'utf8'));
assert(manifest.display === 'standalone' && manifest.icons.length >= 2, 'manifest standalone + icons');
for (const icon of manifest.icons) assert(fs.existsSync(icon.src), 'icon file ' + icon.src);
assert(fs.existsSync('assets/icons/apple-touch-icon.png'), 'apple touch icon exists');
assert(html.includes('rel="manifest"') && html.includes('manifest.webmanifest'), 'manifest linked');
assert(html.includes('apple-touch-icon') && html.includes('apple-mobile-web-app-capable'), 'apple meta');
assert(html.includes('theme-color') && html.includes('viewport-fit=cover'), 'theme-color + safe viewport');
assert(js.includes('serviceWorker.register("sw.js")'), 'sw registered');
assert(js.includes('beforeinstallprompt') && js.includes('mobileInstallBtn'), 'install prompt wired');
const sw = fs.readFileSync('sw.js', 'utf8');
assert(sw.includes('netpro-shell-v3.18.0') && sw.includes('url.origin !== self.location.origin'), 'sw shell-only cache');

// Mobile bottom nav + mobile services present and wired
assert(html.includes('mobile-bottom-nav'), 'bottom nav present');
for (const t of ['بيتي', 'التحكم', 'حسابي']) assert(html.includes(t), 'bottom nav ' + t);
assert(html.indexOf('mobile-bottom-nav') < html.indexOf('assets/app.js'), 'bottom nav parsed before app.js binds its buttons');
assert(!html.includes('mobile-services'), 'no mobile services clutter');
for (const t of ['فحص سرعة الإنترنت الحقيقي', 'QR واي فاي الضيوف'])
  assert(html.includes(t), 'home service ' + t);

// No notification clutter in simplified portal
assert(!js.includes('mobileNotify'), 'notification clutter removed');

// Desktop unaffected: mobile UI hidden by default and above 820px; mobile rules scoped
assert(css.includes('.mobile-only,.mobile-bottom-nav{display:none}'), 'mobile UI hidden by default');
assert(css.includes('@media(min-width:821px){.mobile-only,.mobile-bottom-nav{display:none!important}}'), 'desktop hides mobile UI');
const mobileBlock = css.slice(css.indexOf('@media(max-width:820px){\n  body{font-size:17px'));
assert(mobileBlock.includes('.mobile-bottom-nav{display:flex;position:fixed'), 'bottom nav fixed on mobile');
assert(mobileBlock.includes('env(safe-area-inset-bottom)'), 'safe-area padding');
assert(mobileBlock.includes('min-height:48px'), '48px touch targets');
assert(mobileBlock.includes('font-size:17px'), 'larger mobile font');
console.log('NETPRO MOBILE BATCH TESTS PASSED');
