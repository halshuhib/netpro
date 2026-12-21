const fs=require('fs'),assert=require('assert');
const idx=fs.readFileSync('index.html','utf8'),fin=fs.readFileSync('finance.html','utf8'),hd=fs.readFileSync('assets/hussein-design.js','utf8');
// QA1 عرض iframe وزر
assert(idx.includes('النظام المالي والاشتراكات'));
assert(idx.includes('finance.html?v=3324'));
assert(idx.includes('id="finance-iframe"'));
// QA2 مفاتيح مشتركة
['netpro_pending_orders','netpro_finance_accounts','netpro_active_subscriptions'].forEach(k=>{
  assert(hd.includes(k),k+' portal');assert(fin.includes(k),k+' finance');});
assert(hd.includes('sendOrderToFinance')&&hd.includes('NETPRO_NEW_ORDER'));
assert(fin.includes('importExternalOrders')&&fin.includes('NETPRO_SUBSCRIPTION_ACTIVATED'));
assert(fin.includes('publishPaymentAccountsToPortal'));
// QA3 ضريبة: فارغ 0، صحيح يبدأ وينتهي 3، استخراج شامل
assert(fin.includes('/^3\\d{13}3$/'));
assert(fin.includes('15/115'));
assert(!fin.includes('pkg.price + vat'));
// لا بيانات وهمية ولا ادعاء اعتماد
assert(!fin.includes('فهد الدوسري')&&!fin.includes('48200001234567'));
assert(!fin.includes('ZATCA'));
assert(idx.includes('v3.28.34'));
// v3.28.34 payment form reads finance accounts immediately, unified fields
assert(hd.includes('paymentAccountLines')&&hd.includes('getActivePaymentAccounts'));
assert(hd.includes('data-pay-lines')&&hd.includes('NETPRO_ACCOUNTS_UPDATED'));
assert(fin.includes('NETPRO_ACCOUNTS_UPDATED'));
console.log('finance-bridge QA PASS');
// v3.28.34 accounts reach every device: merged sources + cloud publish + named gaps
assert(hd.includes('allPaymentAccounts')&&hd.includes('netpro_zatca_finance_v2'));
assert(hd.includes('publishPaymentAccountsToCloud')&&hd.includes('finance.accounts')===false||hd.includes('accounts:accounts'));
assert(hd.includes('paymentAccountStatus')&&hd.includes('غير مفعّل')&&hd.includes('ينقصه رقم الحساب'));
assert(fin.includes('Recovery: if own state lost'));
console.log('finance-bridge v3.28.34 QA PASS');
