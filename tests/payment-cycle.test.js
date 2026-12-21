// v3.28.30 payment cycle: approval anywhere activates cloud subscriber,
// subscriber sees own subscriptions/invoices + print, cancelled invoice
// is stamped ملغاة forever (never deleted/revenue/reactivated).
const fs=require('fs'),assert=require('assert');
const hd=fs.readFileSync('assets/hussein-design.js','utf8');
const fin=fs.readFileSync('finance.html','utf8');
const idx=fs.readFileSync('index.html','utf8');
assert(idx.includes('v3.28.30')&&idx.includes('finance.html?v=3320'),'version');
assert(hd.includes('window.activatePaidRequest'),'one activation path');
assert(hd.includes('updateSubscriber(req.tenantId,{plan:req.plan,status:"active"'),'moves subscriber to plan');
assert(hd.includes('NETPRO_SUBSCRIPTION_ACTIVATED')&&hd.includes('activatePaidRequest(req)'),'finance confirm activates cloud');
assert(hd.includes('اشتراكاتي وفواتيري')&&hd.includes('printMyInvoice'),'subscriber invoices + print');
assert(hd.includes('invoiceStatus:"cancelled"')&&hd.includes('cancelReason')&&hd.includes('cancelledBy'),'cancel stamp fields');
assert(hd.includes('⛔ فاتورة ملغاة')&&hd.includes('فواتير ملغاة (موسومة'),'cancelled shown subscriber+admin');
assert(hd.includes('لن تُحذف ولن تُحتسب إيرادًا ولا يمكن إعادة تفعيلها'),'cancel warning');
assert(fin.includes("confirm('تأكيد استلام حوالة"),'finance confirm warning');
console.log('payment-cycle v3.28.30 QA PASS');
