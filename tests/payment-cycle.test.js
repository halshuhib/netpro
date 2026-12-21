// v3.28.31 payment cycle: approval anywhere activates cloud subscriber,
// subscriber sees own subscriptions/invoices + print, cancelled invoice
// is stamped ملغاة forever (never deleted/revenue/reactivated).
const fs=require('fs'),assert=require('assert');
const hd=fs.readFileSync('assets/hussein-design.js','utf8');
const fin=fs.readFileSync('finance.html','utf8');
const idx=fs.readFileSync('index.html','utf8');
assert(idx.includes('v3.28.42')&&idx.includes('finance.html?v=3326'),'version');
assert(hd.includes('window.activatePaidRequest'),'one activation path');
assert(hd.includes('updateSubscriber(req.tenantId,{plan:req.plan,status:"active"'),'moves subscriber to plan');
assert(hd.includes('NETPRO_SUBSCRIPTION_ACTIVATED')&&hd.includes('activatePaidRequest(req)'),'finance confirm activates cloud');
assert(hd.includes('اشتراكاتي وفواتيري')&&hd.includes('printMyInvoice'),'subscriber invoices + print');
assert(hd.includes('invoiceStatus:"cancelled"')&&hd.includes('cancelReason')&&hd.includes('cancelledBy'),'cancel stamp fields');
assert(hd.includes('⛔ فاتورة ملغاة')&&hd.includes('فواتير ملغاة (موسومة'),'cancelled shown subscriber+admin');
assert(hd.includes('لن تُحذف ولن تُحتسب إيرادًا ولا يمكن إعادة تفعيلها'),'cancel warning');
assert(fin.includes('اعتماد سداد المشترك'),'finance confirm warning');
console.log('payment-cycle v3.28.31 QA PASS');
// v3.28.31 finance subscribers list synced from cloud
assert(hd.includes('netpro_cloud_subscribers'),'portal publishes cloud subscribers');
assert(fin.includes('syncSubscribersFromPortal')&&fin.includes('سحابة NetPro'),'finance imports + labels source');
console.log('finance-subscribers-sync QA PASS');
// collection report binds paid invoice to chosen account, cancelled excluded
assert(fin.includes('resolveBank')&&fin.includes('Restore banks BEFORE importing'),'bank binding');
console.log('collection-by-account QA PASS');

// v3.28.42 finance subscribers sync is request/response with named cause
assert(hd.includes('NETPRO_REQUEST_SUBSCRIBERS')&&hd.includes('pushFinanceSubscribers'),'portal answers sync request');
assert(hd.includes('netpro_cloud_subscribers_meta'),'sync meta with count/error');
assert(fin.includes('requestSubscribersSync')&&fin.includes('تحديث / مزامنة من السحابة'),'sync button');
assert(fin.includes('subsEmptyReason')&&fin.includes('تعذر جلب المشتركين من السحابة'),'named empty cause');
assert(fin.includes("e.key==='netpro_cloud_subscribers'"),'storage listener');
console.log('finance-subscribers-resync QA PASS');

// v3.28.42 transfer reference optional + explicit, approval never blocked
assert(!hd.includes('بانتظار المرجع'),'no ambiguous awaiting-reference label in portal');
assert(hd.includes('transferRef:npText(r.transferRef,"")'),'reference is not invoice number');
assert(hd.includes('لم يُدخل مرجع التحويل (اختياري)'),'explicit optional label portal');
assert(hd.includes('data-ord-ref')&&hd.includes('رقم مرجع التحويل (اختياري)'),'optional ref input at order');
assert(hd.includes('تحقق من وصول المبلغ في حسابك/محفظتك أولًا'),'portal approval step named');
assert(fin.includes('لم يُدخل مرجع التحويل (اختياري)')&&fin.includes('اعتماد وتفعيل'),'explicit label + approve button finance');
assert(fin.includes('غيابه لا يمنع الاعتماد'),'finance helper: missing ref never blocks');
console.log('optional-transfer-reference QA PASS');
// v3.28.42 payment deadline + visible approve action
assert(hd.includes('paymentDeadlineHours')&&hd.includes('expireUnpaidRequests'),'deadline policy + sweep');
assert(hd.includes('مرفوض لانتهاء مهلة الدفع')&&hd.includes('confirmMyTransfer'),'expiry stamp + subscriber confirm');
assert(hd.includes('r.status!=="pending"||r.transferConfirmedAt'),'confirmed never auto-rejected');
assert(fin.includes('sticky left-0')&&fin.includes("inv.status !== 'paid' && inv.status !== 'rejected'"),'approve action always visible finance');
console.log('payment-deadline QA PASS');
// v3.28.42 approve after cancellation via NEW request/invoice only
assert(hd.includes('approveWithNewRequest')&&hd.includes('linkedCancelledRequestId'),'new request linked to cancelled');
assert(hd.includes('الفاتورة الملغاة لا تُعاد تفعيلها'),'cancelled never reactivated wording');
assert(fin.includes('approveWithNewRequestFin')&&fin.includes('اعتماد بطلب جديد'),'finance approve-new button');
console.log('approve-after-cancel QA PASS');

// v3.28.42 local receipt confirmation reconciles to cloud activation
assert(hd.includes('reconcileLocallyConfirmed')&&hd.includes('netpro_active_subscriptions'),'reconcile local confirmed');
assert(hd.includes('netpro_zatca_finance_v2'),'reconcile reads finance paid invoices');
assert(hd.includes('transferConfirmedAt:req.transferConfirmedAt||'),'admin receipt stamps transfer confirmed');
assert(fin.includes('resendActivation')&&fin.includes('تفعيل في حساب المشترك'),'paid invoice resend activation');
assert(fin.includes('تم تأكيد الاستلام محليًا فقط'),'honest local-only toast');
console.log('local-receipt-reconcile QA PASS');
