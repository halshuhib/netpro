// v3.28.19 Hisn-grade finance: KPIs/MRR/charts/P&L/tx form/ledger
// reversal/double-entry journal+ledger+trial balance, local helpers
// (finance-plus must not depend on IIFE-private globals).
const fs=require('fs'),assert=require('assert');
const fin=fs.readFileSync('assets/finance-plus.js','utf8');
const js=fs.readFileSync('assets/hussein-design.js','utf8');
const html=fs.readFileSync('index.html','utf8');
assert(html.includes('v3.28.19')&&html.includes('finance-plus.js?v=32819'));
for(const x of ['الإيراد الشهري المتكرر (MRR)','هامش الربح',
 'تطور الإيرادات والمصروفات وصافي الربح (آخر 6 أشهر)','توزيع مصادر الدخل',
 'تسجيل قيد مالي جديد (إيراد / مصروف / عمولة)','finTxType','finTxMethod',
 'دفتر القيود والمعاملات المالية','عكس قيد','لا حذف قيود أبدًا',
 'المحاسبة — دفتر اليومية ودفتر الأستاذ','📘 دفتر اليومية','📗 دفتر الأستاذ',
 '⚖️ ميزان المراجعة','ميزان المراجعة متوازن','acctSearch','acctFrom',
 'acctAccountFilter','acctLedgerAccount','إيرادات الإعلانات','عمولات التسويق',
 'مردودات الاشتراكات','ضريبة قيمة مضافة مستحقة','السجل التجاري','العنوان الوطني'])
  assert(fin.includes(x),x);
assert(js.includes('window.loadAdmin=loadAdmin'));
assert(js.includes('finCr')&&js.includes('finAddress'));
// simulate pure accounting logic
global.window=global;
global.document={getElementById:()=>null,createElement:()=>({})};
global.localStorage={getItem:()=>'{"tax":"300000000000003"}'};
eval(fin.replace('var _render=window.renderFinance;','var _render=function(){};'));
const F=window._finPlus;
const reqs=[{id:'r1',status:'approved',plan:'vip',price:115,invoiceNo:'NP-1',
 email:'a@b.c',decidedAt:'2026-12-01'}];
const ledger=[
 {id:'L1',type:'income',title:'اشتراك',amount:115,requestId:'r1',createdAt:'2026-12-01'},
 {id:'L2',type:'ad_revenue',title:'إعلان',amount:50,createdAt:'2026-12-02'},
 {id:'L3',type:'expense',title:'استضافة',amount:30,category:'تشغيل',createdAt:'2026-12-03'},
 {id:'L4',type:'commission',title:'عمولة',amount:10,createdAt:'2026-12-04'},
 {id:'L5',type:'reversal',title:'عكس',amount:10,reversalOf:'L4',createdAt:'2026-12-05'}];
const txs=F.buildTxs(reqs,ledger);
assert.strictEqual(txs.length,5,'approved req deduped against ledger income');
const tt=F.totals(txs);
assert.strictEqual(tt.sub,115);assert.strictEqual(tt.ad,50);
assert.strictEqual(tt.exp,30);assert.strictEqual(tt.comm,0,'reversal cancels commission');
assert.strictEqual(tt.revenue-tt.expenses,135);
const journal=F.buildJournal(txs,tt.byId);
const tb=F.trialBalance(journal);
assert(tb.balanced,'trial balance balanced '+tb.totalDebit+'/'+tb.totalCredit);
assert(tb.rows.some(r=>r.account==='ضريبة قيمة مضافة مستحقة'&&r.credit===15),
 'VAT extracted 15 from 115 inclusive');
assert(tb.rows.some(r=>r.account==='إيرادات الاشتراكات'&&r.credit===100));
console.log('FINANCE HISN TESTS PASSED');
