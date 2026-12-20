const fs=require('fs'),assert=require('assert');
const html=fs.readFileSync('index.html','utf8'),js=fs.readFileSync('assets/hussein-design.js','utf8');
assert(html.includes('cdn.tailwindcss.com')&&html.includes('NetPro Portal'));
assert(html.includes('v3.25.0'));
assert(js.includes('/api/pair-auto')&&js.includes('/api/modem/detect')&&js.includes('/api/modem/connect'));
assert(!js.includes('تم ربط الشبكة مع المودم')&&!html.includes('تم ربط الشبكة مع المودم'));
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

// v3.25.0 signed-in users never see login/subscribe screen
assert(js.includes('subscriber:["s1","s3"')&&js.includes('admin:["s1","s3"'));
assert(js.includes('applyRole(u);goDashboard()')&&js.includes('applyRole(u,firstAuth)'));
assert(js.includes('أنت مسجّل دخولك بالفعل'));
console.log('POST-LOGIN REDIRECT TESTS PASSED');

// v3.24 prominent real modem wizard, approved steps, no fake defaults
for(const x of ['اربط مودمك الآن','modemWizardSteps','wizStep5','الكشف التلقائي','بيانات حسب الطراز','التحقق والملخص'])assert(html.includes(x),x);
for(const x of ['startModemWizard','wizDetect','wizConnect','X-NetPro-Page','أوافق على الكشف التلقائي','يدخل بكلمة المرور فقط','تم ربط مودمك فعليًا وتُحقق منه'])assert(js.includes(x),x);
for(const bad of ['مساعد المودم (دليل سريع)','Huawei OptiXstar LG8245X6-10 (Zain FTTH)','خدمة ربط الشبكة مع المودم (Local Pairing)','id="modemPassword"'])assert(!html.includes(bad),bad);
console.log('PROMINENT REAL MODEM WIZARD TESTS PASSED');
