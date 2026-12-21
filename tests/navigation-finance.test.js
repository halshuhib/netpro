const fs=require('fs'),assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const js=fs.readFileSync('assets/hussein-design.js','utf8');
const fin=fs.readFileSync('assets/finance-plus.js','utf8');
// v3.28.23 all services + subscriber manager + Hisn finance/invoice design
assert(html.includes('v3.28.23')&&html.includes('id="s10"')&&html.includes('كل الخدمات'));
assert(html.includes('👥 إدارة المشتركين')&&html.includes("showAdminTab('tab-subscribers'"));
assert(html.includes('openSubscriberManager(this)'));
const catalog=[...js.matchAll(/\["([a-z-]+)","[^"]+"\]/g)].map(m=>m[1]);
const targets=[...js.matchAll(/"([a-z-]+)":\["s\d+"/g)].map(m=>m[1]);
assert.strictEqual(new Set(targets).size,28,'28 service targets');
for(const id of targets)assert(js.includes('"'+id+'"'),id);
for(const x of ['renderAllServices','openService','renderSubscriberManager','contactSubscriber','decideRequest','toggleBlockSubscriber','tab-subscribers'])
  assert(js.includes(x),x);
for(const x of ['فاتورة ضريبية مبسطة','ملغية — مرتجعة','قيد المراجعة','رمز QR للفاتورة الضريبية المبسطة','البند / الخدمة'])
  assert(js.includes(x),x);
for(const x of ['الإدارة المالية والتقارير','ملخص قائمة الدخل','دفتر القيود والمعاملات المالية','finLedgerSearch','تصدير التقرير المالي (Excel منسق)'])
  assert(fin.includes(x),x);
assert(!html.includes('حِصن الشبكة')&&!js.includes('اشتراك حِصن'));
console.log('NAVIGATION + SUBSCRIBERS + HISN FINANCE TESTS PASSED');
