const fs=require('fs'),assert=require('assert');
const html=fs.readFileSync('index.html','utf8'),js=fs.readFileSync('assets/hussein-design.js','utf8');
assert(html.includes('cdn.tailwindcss.com')&&html.includes('NetPro Portal'));
assert(html.includes('v3.23.1')&&html.includes('192.168.8.1')&&html.includes('H155-381'));
assert(js.includes('/api/pair-auto')&&js.includes('/api/modem/detect')&&js.includes('/api/modem/connect'));
assert(!js.includes('تم ربط الشبكة مع المودم'));
console.log('HUSSEIN DESIGN + REAL LINK TESTS PASSED');
// v3.22 every service wired, no fake success/data in design bridge
for(const ep of ['/api/services/state','/api/speedtest','/api/device/name','/api/schedules','/api/backup','device.block','guest.update','network.update'])
  assert(js.includes(ep),ep);
for(const fake of ['محاكاة فحص','11 جهازاً','تم اختيار الباقة','تم تطبيق كود الخصم بنجاح','معاينة)'])
  assert(!html.includes(fake),fake);
assert(js.includes('createRequest')&&js.includes('getCoupon')&&js.includes('signIn')&&js.includes('signUp'));
assert(js.includes('news.google.com/rss')&&js.includes('latest.json'));
console.log('REAL SERVICES WIRING TESTS PASSED');

// v3.23 roles + Arabic audit
for(const x of ['ROLE_SCREENS','applyRole','realLogout','loginRemember','trialAgree','authMsg'])assert(js.includes(x),x);
for(const bad of ['المشتركين المدفوعين</span>','كود المؤثرين','البنرات','9200 00000','support@netpro.sa','معاينة تفاعلية'])assert(!html.includes(bad),bad);
assert(html.includes('المشتركون المدفوعون')&&html.includes('تسجيل الدخول والاشتراك'));
console.log('ROLE VISIBILITY + ARABIC AUDIT TESTS PASSED');

// v3.23.1 signed-in users never see login/subscribe screen
assert(js.includes('subscriber:["s1","s3"')&&js.includes('admin:["s1","s3"'));
assert(js.includes('applyRole(u);goDashboard()')&&js.includes('applyRole(u,firstAuth)'));
assert(js.includes('أنت مسجّل دخولك بالفعل'));
console.log('POST-LOGIN REDIRECT TESTS PASSED');
