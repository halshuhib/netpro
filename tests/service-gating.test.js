// v3.28.42 (Hussein): services gated by plan; ONE admin-controlled
// distribution (add/remove per plan + enable/disable service) with a
// confirmation before save, applied immediately everywhere.
const fs=require('fs'),assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const js=fs.readFileSync('assets/hussein-design.js','utf8');
const plus=fs.readFileSync('assets/services-plus.js','utf8');
assert(html.includes('v3.28.42'),'version bumped');
// single source: distribution + disabled list in planSettings, published
assert(js.includes('disabledServices:[]')&&js.includes('disabledServices:planSettings.disabledServices'),
 'disabled services in the one plan-settings source');
assert(js.includes('data-service-plan=')&&js.includes('data-service-enabled='),
 'admin can add/remove per plan and enable/disable each service');
assert(js.includes('window.saveServiceDistribution=async function')&&
 js.includes('netproConfirm("حفظ توزيع الخدمات"')&&js.includes('سيُطبق فورًا على كل المشتركين والشاشات'),
 'confirmation before save, immediate apply');
assert(js.includes('planSettings.disabledServices=[];'),'reset re-enables all');
// access matrix logic
for(const x of ['window.serviceAccess','requiredPlanForService','currentServicePlan',
 'FREE_SERVICE_IDS','تتطلب باقة','موقوفة من الإدارة','رقِّ باقتك لفتحها',
 'انتهى اشتراكك فتوقفت الخدمات المدفوعة','window.guardService',
 'window.applyServiceLocks','service-lock-overlay','SERVICE_CARD_LOCKS'])
 assert(js.includes(x),x);
// openService gates before moving any tool node
const _os=js.indexOf('window.openService');
const open=js.slice(_os,js.indexOf('window.renderAllServices',_os));
assert(open.indexOf('serviceAccess(id)')<open.indexOf('body.appendChild(node)'),
 'locked service page never mounts the tool');
assert(open.includes('lockCtaHtml(access)'),'lock page has upgrade/subscribe CTA');
// execution guards in tabs
for(const x of ['guardService("device-block")','guardService("guest-qr")',
 'guardService("wifi-passwords")','guardService("backup-restore")'])
 assert(js.includes(x),x);
for(const x of ["guardService('prayer-study')","guardService('ready-modes')",
 "guardService('device-groups')","guardService('device-speed-limit')",
 "guardService('modem-reboot')","guardService('coverage-map')",
 'applyServiceLocks'])
 assert(plus.includes(x),x);
// default distribution tiers: trial basic-only, vip all 28
const defaults=js.slice(js.indexOf('var SERVICE_DEFAULTS'),js.indexOf('function serviceLabel'));
assert(defaults.includes('trial:["ping-dns","coverage","modem-guides","speed-test","device-management","security-check","coverage-map"]'),
 'trial = basic services only');
assert(defaults.includes('vip:SERVICE_CATALOG.map'),'vip = all services');
assert(!defaults.split('basic:')[1].split('silver:')[0].includes('parental-schedule'),
 'basic has no parental schedule (silver+)');
console.log('SERVICE GATING TESTS PASSED');
