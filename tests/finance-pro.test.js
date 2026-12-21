// v3.28.22 uploaded financial system adapted to NetPro
const fs=require('fs'),assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const pro=fs.readFileSync('assets/finance-pro.js','utf8');
const plus=fs.readFileSync('assets/finance-plus.js','utf8');
assert(html.includes('v3.28.22')&&html.includes('finance-pro.js?v=32822'));
for(const x of ['المدفوعات المحصلة','الذمم المدينة','الإيرادات المؤجلة','معدل التجديد',
 'سجل الفواتير والإشعارات','إصدار إشعار دائن موثق','محاكاة الإقرار الضريبي',
 'الإيرادات حسب الباقة','ترقيم الفواتير وطرق الدفع','تنبيهات الاشتراكات'])
 assert(pro.includes(x),x);
// corrections: no demo/fake ZATCA/CSID/OTP/renewal
for(const bad of ['300000000000003','94%','Cleared','CSID','zatcaOtp','resetDemoData','شركة النخيل'])
 assert(!pro.includes(bad),bad);
assert(pro.includes('لا ادعاء ربط أو اعتماد'));
assert(plus.includes('مردودات الاشتراكات / إشعارات دائنة'));
// logic in a stubbed DOM
global.window={renderFinance(){}};global.document={getElementById:()=>null,createElement:()=>({})};
global.localStorage={_:{},getItem(k){return this._[k]||null},setItem(k,v){this._[k]=v}};
eval(pro.replace('(function(){','(function(){').replace('})();','})();'));
let m=window._finProTest.metrics(
 [{email:'a@x.sa',status:'active',endsAt:new Date(Date.now()+3*864e5).toISOString()}],
 [{id:'r1',status:'approved',price:115,plan:'basic',kind:'renew',billingPeriod:'annual',
   startsAt:new Date().toISOString(),endsAtPlanned:new Date(Date.now()+365*864e5).toISOString(),invoiceNo:'NP-1'},
  {id:'r2',status:'pending',price:59,plan:'silver'}],
 [{id:'c1',type:'refund',amount:15,ref:'NP-1'}]);
assert.strictEqual(m.collected,100);assert.strictEqual(m.receivables,59);
assert.strictEqual(m.vatDue,0); // no tax number => no tax
assert(m.deferred>114&&m.deferred<=115,m.deferred);
assert.strictEqual(m.renewalRate,100);assert.strictEqual(m.expiring.length,1);
localStorage.setItem('netpro-finance',JSON.stringify({tax:'300123456700003'}));
let v=window._finProTest.vatSplit(115);assert.strictEqual(v.base,100);assert.strictEqual(v.vat,15);
m=window._finProTest.metrics([], [{id:'r1',status:'approved',price:115,plan:'basic'}],
 [{id:'c1',type:'refund',amount:23,ref:'NP-1'}]);
assert.strictEqual(Math.round(m.vatDue*100)/100,12); // 15 - 3 credit VAT
console.log('finance-pro.test.js PASS');
