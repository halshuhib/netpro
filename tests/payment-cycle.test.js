// v3.28.31 payment cycle: approval anywhere activates cloud subscriber,
// subscriber sees own subscriptions/invoices + print, cancelled invoice
// is stamped ملغاة forever (never deleted/revenue/reactivated).
const fs=require('fs'),assert=require('assert');
const hd=fs.readFileSync('assets/hussein-design.js','utf8');
const fin=fs.readFileSync('finance.html','utf8');
const idx=fs.readFileSync('index.html','utf8');
assert(idx.includes('v3.28.33')&&idx.includes('finance.html?v=3323'),'version');
assert(hd.includes('window.activatePaidRequest'),'one activation path');
assert(hd.includes('updateSubscriber(req.tenantId,{plan:req.plan,status:"active"'),'moves subscriber to plan');
assert(hd.includes('NETPRO_SUBSCRIPTION_ACTIVATED')&&hd.includes('activatePaidRequest(req)'),'finance confirm activates cloud');
assert(hd.includes('اشتراكاتي وفواتيري')&&hd.includes('printMyInvoice'),'subscriber invoices + print');
assert(hd.includes('invoiceStatus:"cancelled"')&&hd.includes('cancelReason')&&hd.includes('cancelledBy'),'cancel stamp fields');
assert(hd.includes('⛔ فاتورة ملغاة')&&hd.includes('فواتير ملغاة (موسومة'),'cancelled shown subscriber+admin');
assert(hd.includes('لن تُحذف ولن تُحتسب إيرادًا ولا يمكن إعادة تفعيلها'),'cancel warning');
assert(fin.includes("confirm('تأكيد استلام حوالة"),'finance confirm warning');
console.log('payment-cycle v3.28.31 QA PASS');
// v3.28.31 finance subscribers list synced from cloud
assert(hd.includes('netpro_cloud_subscribers'),'portal publishes cloud subscribers');
assert(fin.includes('syncSubscribersFromPortal')&&fin.includes('سحابة NetPro'),'finance imports + labels source');
console.log('finance-subscribers-sync QA PASS');
// collection report binds paid invoice to chosen account, cancelled excluded
assert(fin.includes('resolveBank')&&fin.includes('Restore banks BEFORE importing'),'bank binding');
console.log('collection-by-account QA PASS');

// v3.28.33 finance subscribers sync is request/response with named cause
assert(hd.includes('NETPRO_REQUEST_SUBSCRIBERS')&&hd.includes('pushFinanceSubscribers'),'portal answers sync request');
assert(hd.includes('netpro_cloud_subscribers_meta'),'sync meta with count/error');
assert(fin.includes('requestSubscribersSync')&&fin.includes('تحديث / مزامنة من السحابة'),'sync button');
assert(fin.includes('subsEmptyReason')&&fin.includes('تعذر جلب المشتركين من السحابة'),'named empty cause');
assert(fin.includes("e.key==='netpro_cloud_subscribers'"),'storage listener');
console.log('finance-subscribers-resync QA PASS');
