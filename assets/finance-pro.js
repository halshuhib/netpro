// NetPro v3.28.22 — uploaded financial system, adapted to NetPro.
// Source covered: dashboard alerts/KPIs, packages/subscribers context,
// invoice register + credit notes, receivables/deferred revenue,
// VAT-return simulation, revenue by package, invoice prefix/payment
// settings. Corrections vs source: NO demo data, NO fake renewal/chart/
// ZATCA-cleared status, NO credential storage, prices are VAT-inclusive
// (valid tax number => 15% extracted; empty/invalid => no tax at all),
// archive/reversal instead of deletion, Arabic user messages, real or --.
(function(){
"use strict";
function el(id){return document.getElementById(id)}
function esc(x){return String(x==null?"":x).replace(/[&<>\"']/g,function(c){
 return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function fmt(n){return (Math.round((+n||0)*100)/100)
 .toLocaleString("ar-SA-u-nu-latn",{minimumFractionDigits:2,maximumFractionDigits:2})}
function money(n){return fmt(n)+" ر.س"}
function settings(){try{return JSON.parse(localStorage.getItem("netpro-finance")||"{}")}catch(e){return{}}}
function taxValid(){return /^3\d{13}3$/.test(settings().tax||"")}
function vatSplit(total){total=Math.round((+total||0)*100)/100;
 if(!taxValid())return{base:total,vat:0};
 var base=Math.round(total/1.15*100)/100;
 return{base:base,vat:Math.round((total-base)*100)/100}}
function dateOf(v){if(!v)return null;if(v instanceof Date)return isNaN(v)?null:v;
 if(typeof v==="object"){if(v.toDate)return v.toDate();
  var s=v.seconds!=null?v.seconds:v._seconds;if(s!=null)return new Date(s*1000);return null}
 var d=new Date(typeof v==="number"&&v<1e12?v*1000:v);return isNaN(d)?null:d}
function fmtDate(v){var d=dateOf(v);if(!d)return"--";
 return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function planAr(p){return{trial:"تجربة 14 يومًا",basic:"الأساسية",silver:"الفضية",vip:"الذهبية VIP"}[p]||p||"--"}
function toast(m){if(window.showToast)showToast(m)}
function cloud(){if(!window.NetProCloud||!NetProCloud.ready)
 throw new Error("خدمة الحسابات غير جاهزة؛ تحقق من الإنترنت وحدّث الصفحة");return NetProCloud}

function metrics(subs,reqs,ledger){
 subs=(subs||[]).filter(function(x){return String(x.email||"").toLowerCase()!=="halshuhiyb@gmail.com"});
 reqs=reqs||[];ledger=ledger||[];
 var approved=reqs.filter(function(r){return r.status==="approved"||r.status==="paid"});
 var pending=reqs.filter(function(r){return r.status==="pending"||r.status==="pending_payment"});
 var rejected=reqs.filter(function(r){return r.status==="rejected"});
 var reversedIds={};
 ledger.forEach(function(e){if(e.type==="reversal"&&e.reversalOf)reversedIds[e.reversalOf]=1;});
 var credits=ledger.filter(function(e){return e.type==="refund"&&!reversedIds[e.id];});
 var creditTotal=credits.reduce(function(a,e){return a+Math.abs(Number(e.amount)||0)},0);
 var collected=approved.reduce(function(a,r){return a+(Number(r.price)||0)},0)-creditTotal;
 var receivables=pending.reduce(function(a,r){return a+(Number(r.price)||0)},0);
 var now=Date.now(),deferred=0;
 approved.forEach(function(r){
  if(r.billingPeriod!=="annual")return;
  var start=dateOf(r.startsAt)||dateOf(r.decidedAt)||dateOf(r.createdAt);
  var end=dateOf(r.endsAtPlanned)||(start?new Date(start.getTime()+365*864e5):null);
  if(!start||!end||end<=now)return;
  var totalDays=Math.max(1,(end-start)/864e5),left=Math.min(totalDays,(end-now)/864e5);
  deferred+=vatSplit(Number(r.price)||0).base*left/totalDays});
 var salesBase=0,salesVat=0;
 approved.forEach(function(r){var v=vatSplit(Number(r.price)||0);salesBase+=v.base;salesVat+=v.vat});
 var adjBase=0,adjVat=0;
 credits.forEach(function(e){var v=vatSplit(Math.abs(Number(e.amount)||0));adjBase+=v.base;adjVat+=v.vat});
 var renewals=approved.filter(function(r){return r.kind==="renew"}).length;
 var expired=subs.filter(function(x){
  var e=dateOf(x.endsAt||x.expiresAt||x.trialEndsAt);
  return x.status==="expired"||(e&&e.getTime()<now&&x.status!=="trial")}).length;
 var expiring=subs.filter(function(x){
  var e=dateOf(x.endsAt||x.expiresAt);if(!e)return false;
  var d=(e-now)/864e5;return d>=0&&d<=7&&!x.blocked});
 var byPlan={};
 approved.forEach(function(r){var k=r.plan||"--";byPlan[k]=byPlan[k]||{n:0,total:0,base:0,vat:0};
  var v=vatSplit(Number(r.price)||0);byPlan[k].n++;byPlan[k].total+=Number(r.price)||0;
  byPlan[k].base+=v.base;byPlan[k].vat+=v.vat});
 credits.forEach(function(e){/* credit allocated in VAT return, not by plan (no plan on ledger) */});
 return{subs:subs,approved:approved,pending:pending,rejected:rejected,credits:credits,
  creditTotal:creditTotal,collected:collected,receivables:receivables,
  deferred:Math.round(deferred*100)/100,salesBase:salesBase,salesVat:salesVat,
  adjBase:adjBase,adjVat:adjVat,netBase:salesBase-adjBase,vatDue:salesVat-adjVat,
  renewals:renewals,expired:expired,expiring:expiring,byPlan:byPlan,
  renewalRate:(renewals+expired)>0?Math.round(renewals/(renewals+expired)*100):null};
}
function invoiceDocs(m){
 var docs=m.approved.concat(m.pending).concat(m.rejected).map(function(r){
  var v=vatSplit(Number(r.price)||0);
  return{id:r.id,invoiceNo:r.invoiceNo||"--",date:r.decidedAt||r.createdAt,
   customer:r.customerName||"--",email:r.email||"",plan:r.plan,
   type:r.status==="rejected"?"rejected":(r.status==="pending"||r.status==="pending_payment")?"pending":(taxValid()?"simplified":"receipt"),
   status:r.status,base:v.base,vat:v.vat,total:Number(r.price)||0,req:r}});
 m.credits.forEach(function(e){var total=Math.abs(Number(e.amount)||0),v=vatSplit(total);
  docs.push({id:e.id,invoiceNo:e.ref||e.invoiceNo||"--",date:e.date||e.createdAt,
   customer:e.email||"--",email:e.email||"",plan:"",type:"credit",status:"credit",
   base:v.base,vat:v.vat,total:total,credit:e})});
 docs.sort(function(a,b){return (dateOf(b.date)||0)-(dateOf(a.date)||0)});
 return docs;
}
var TYPE={simplified:"فاتورة ضريبية مبسطة",receipt:"إيصال اشتراك (لا ضريبة)",
 credit:"إشعار دائن",pending:"طلب بانتظار الاعتماد",rejected:"ملغية — مرفوضة"};
window.renderFinProInvoices=function(){
 var host=el("finProInvBody");if(!host||!window._finPro)return;
 var f=el("finProInvFilter")?el("finProInvFilter").value:"all";
 var docs=window._finPro.docs.filter(function(d){return f==="all"||d.type===f});
 host.innerHTML=docs.length?"<div class='overflow-x-auto'><table class='w-full text-sm min-w-[820px]'><thead><tr class='text-slate-500'><th class='p-2 text-right'>الرقم</th><th class='p-2 text-right'>التاريخ</th><th class='p-2 text-right'>العميل</th><th class='p-2 text-right'>النوع</th><th class='p-2 text-right'>قبل الضريبة</th><th class='p-2 text-right'>الضريبة</th><th class='p-2 text-right'>الإجمالي</th><th class='p-2 text-right'>الحالة الحقيقية</th><th class='p-2 text-right'>إجراء</th></tr></thead><tbody>"+
  docs.map(function(d){var neg=d.type==="credit"||d.type==="rejected";
   return"<tr class='border-t'><td class='p-2 font-bold' dir='ltr'>"+esc(d.invoiceNo)+"</td><td class='p-2'>"+esc(fmtDate(d.date))+
   "</td><td class='p-2'>"+esc(d.customer)+"<div class='text-xs text-slate-500' dir='ltr'>"+esc(d.email)+"</div></td><td class='p-2 font-bold'>"+TYPE[d.type]+
   "</td><td class='p-2'>"+(neg?"−":"")+money(d.base)+"</td><td class='p-2'>"+(d.vat?(neg?"−":"")+money(d.vat):"لا ضريبة")+
   "</td><td class='p-2 font-black'>"+(neg?"−":"")+money(d.total)+"</td><td class='p-2'>"+
   (d.type==="credit"?"مسجل في السجل المالي":d.type==="pending"?"بانتظار تأكيد التحويل واعتماد الإدارة":
    d.type==="rejected"?"مرفوضة ولا تُحتسب إيرادًا":"معتمدة بعد الاستلام — دون ادعاء اعتماد هيئة الزكاة والضريبة والجمارك")+
   "</td><td class='p-2'>"+(d.req?"<button onclick=\"showFinanceInvoice('"+esc(d.id)+"')\" class='px-3 py-1 rounded-lg bg-brand-700 text-white text-xs font-bold'>عرض وQR وطباعة</button>":"--")+"</td></tr>"}).join("")+
  "</tbody></table></div>"
  :"<p class='text-sm text-slate-500'>لا مستندات مطابقة؛ لا قيم وهمية.</p>";
};
window.issueFinCreditNote=async function(){
 var m=window._finPro&&window._finPro.metrics;if(!m)return;
 var sel=el("finCreditInvoice"),amt=Number(el("finCreditAmount").value),
     reason=el("finCreditReason").value.trim();
 var req=m.approved.filter(function(r){return r.id===(sel&&sel.value)})[0];
 if(!req||!(amt>0)||!reason){toast("اختر فاتورة معتمدة وأكمل مبلغًا أكبر من صفر وسبب الإشعار");return}
 var prior=m.credits.filter(function(e){return e.ref===(req.invoiceNo||req.id)})
  .reduce(function(a,e){return a+Math.abs(Number(e.amount)||0)},0);
 if(amt>(Number(req.price)||0)-prior+0.005){
  toast("مبلغ الإشعار أكبر من المتبقي من الفاتورة ("+money(Math.max(0,(Number(req.price)||0)-prior))+")؛ لم يُسجل شيء");return}
 var v=vatSplit(amt);
 var ok=window.netproConfirm?await netproConfirm("إصدار إشعار دائن",
  "تسجيل إشعار دائن بمبلغ "+money(amt)+" شاملًا للفاتورة "+(req.invoiceNo||req.id)+
  " بسبب: "+reason+"؟ سيُخصم من الإيراد والضريبة المستحقة ويبقى موثقًا في السجل دون حذف.",
  "نعم، سجّل الإشعار",true):confirm("تسجيل إشعار دائن موثق؟");
 if(!ok)return;
 cloud().addLedger({type:"refund",title:"إشعار دائن للفاتورة "+(req.invoiceNo||req.id)+" — "+reason,
  amount:amt,email:req.email||"",ref:req.invoiceNo||req.id,invoiceNo:req.invoiceNo||"",
  date:fmtDate(new Date()),method:"تحويل بنكي / محفظة"})
 .then(function(){toast("سُجل الإشعار الدائن فعليًا: قبل الضريبة "+money(v.base)+
   (v.vat?" والضريبة "+money(v.vat):" دون ضريبة"));return window.loadAdmin?loadAdmin():null})
 .catch(function(e){toast("تعذر تسجيل الإشعار الدائن: "+cloud().errAr(e))});
};
window.saveFinProSettings=function(){
 var prefix=el("finInvPrefix").value.trim().toUpperCase();
 if(prefix&&!/^[A-Z0-9-]{2,12}$/.test(prefix)){
  toast("بادئة الفواتير غير صحيحة: حروف وأرقام وشرطة فقط، من 2 إلى 12");return}
 var methods=["تحويل بنكي","محفظة رقمية برقم الجوال","مدى","Apple Pay"]
  .filter(function(_,i){var c=el("finPay"+i);return c&&c.checked});
 var cur=settings();cur.invPrefix=prefix;cur.payMethods=methods;
 localStorage.setItem("netpro-finance",JSON.stringify(cur));
 toast("حُفظت بادئة الفواتير وطرق الدفع؛ البادئة تطبق على الفواتير الجديدة فقط");
};
window.exportFinProVatCsv=function(){
 var m=window._finPro&&window._finPro.metrics;if(!m)return;
 var rows=[["البند","المبلغ قبل الضريبة ر.س","التعديل ر.س","الضريبة ر.س"],
  ["المبيعات الخاضعة للنسبة الأساسية 15%",m.salesBase,-m.adjBase,m.vatDue],
  ["صافي المبيعات",m.netBase,"",m.vatDue]];
 var csv="\ufeff"+rows.map(function(r){return r.map(function(c){
  var s=String(c==null?"":c);if(typeof c!=="number"&&/^[=+\-@\t\r]/.test(s))s="'"+s;
  return'"'+s.replace(/"/g,'""')+'"'}).join(",")}).join("\n");
 var url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
 var a=document.createElement("a");
 a.href=url;
 a.download="netpro-vat-return.csv";a.click();
 setTimeout(function(){URL.revokeObjectURL(url)},1000);
 toast("نُزّل نموذج محاكاة الإقرار الضريبي CSV فعليًا")};

var _render=window.renderFinance;
window.renderFinance=function(subs,reqs,ledger){
 _render(subs,reqs,ledger);
 var host=el("financePanel");if(!host)return;
 var m=metrics(subs,reqs,ledger),docs=invoiceDocs(m);
 window._finPro={metrics:m,docs:docs};
 var fin=settings(),now=new Date();
 var quarter="الربع "+(Math.floor(now.getMonth()/3)+1)+" "+now.getFullYear();
 function kpi(t,v,sub,cls){return"<div class='bg-white dark:bg-slate-900 border-2 "+(cls||"border-slate-200")+
  " rounded-2xl p-5 shadow-sm'><div class='text-xs font-bold text-slate-500'>"+t+
  "</div><div class='text-2xl font-black mt-1'>"+v+"</div><div class='text-xs text-slate-400 mt-1'>"+sub+"</div></div>"}
 function card(title,body){return"<div class='bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-sm space-y-3'>"+
  "<h4 class='font-black'>"+title+"</h4>"+body+"</div>"}
 var planRows=Object.keys(m.byPlan).map(function(p){var x=m.byPlan[p];
  return"<tr class='border-t'><td class='p-2 font-bold'>"+esc(planAr(p))+"</td><td class='p-2'>"+x.n+
  "</td><td class='p-2'>"+money(x.base)+"</td><td class='p-2'>"+(x.vat?money(x.vat):"لا ضريبة")+
  "</td><td class='p-2 font-black'>"+money(x.total)+"</td></tr>"});
 var extra=document.createElement("div");
 extra.id="financePro";extra.className="space-y-4 mt-4";
 extra.innerHTML=
 "<div><h3 class='text-xl font-black'>🧾 النظام المالي والفوترة — النسخة المتوافقة مع NetPro</h3>"+
 "<p class='text-sm text-slate-500'>مطبق من كود النظام المالي المرفوع بعد تصحيحه: بيانات NetPro الحقيقية فقط، السعر شامل الضريبة وتُستخرج عند رقم ضريبي صحيح فقط، ولا ادعاء ربط أو اعتماد من هيئة الزكاة والضريبة والجمارك قبل ربط فعلي.</p></div>"+
 // alerts
 "<div class='grid grid-cols-1 md:grid-cols-2 gap-4'>"+
 "<div class='rounded-2xl p-4 border "+(taxValid()?"bg-emerald-50 border-emerald-200":"bg-amber-50 border-amber-200")+"'>"+
 "<div class='font-black'>"+(taxValid()?"الضريبة مفعّلة برقم ضريبي صحيح":"الضريبة غير مفعّلة — لا رقم ضريبي صحيح")+"</div>"+
 "<div class='text-sm mt-1'>"+(taxValid()?"15% شاملة السعر وتُستخرج منه في الفاتورة الضريبية المبسطة وQR.":
  "لا ضريبة إطلاقًا، والمستند إيصال اشتراك إلكتروني دون QR ضريبي.")+"</div></div>"+
 "<div class='rounded-2xl p-4 border bg-amber-50 border-amber-200'><div class='font-black'>تنبيهات الاشتراكات</div>"+
 "<div class='text-sm mt-1'>بانتظار الاعتماد: <strong>"+m.pending.length+"</strong> — تنتهي خلال 7 أيام: <strong>"+
 m.expiring.length+"</strong> — منتهية: <strong>"+m.expired+"</strong></div></div></div>"+
 // KPIs from uploaded dashboard/financials
 "<div class='grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4'>"+
 kpi("المدفوعات المحصلة",m.approved.length?money(m.collected):"--",
  "معتمدة بعد الاستلام ناقص الإشعارات الدائنة","border-emerald-500/40")+
 kpi("الذمم المدينة (بانتظار التحصيل)",m.pending.length?money(m.receivables):"--",
  m.pending.length+" طلبًا لم يُعتمد بعد","border-amber-500/40")+
 kpi("الإيرادات المؤجلة (سنوية)",m.deferred?money(m.deferred):"--",
  "الجزء غير المستحق بعد من الاشتراكات السنوية قبل الضريبة","border-indigo-500/40")+
 kpi("معدل التجديد",m.renewalRate==null?"--":m.renewalRate+"%",
  m.renewalRate==null?"لا تجديدات ولا اشتراكات منتهية بعد لحسابه بصدق":
  "تجديدات معتمدة "+m.renewals+" مقابل منتهية "+m.expired,"border-purple-500/40")+"</div>"+
 // invoice register + credit note
 card("🧾 سجل الفواتير والإشعارات",
  "<div class='flex flex-wrap gap-2 items-center'><select id='finProInvFilter' onchange='renderFinProInvoices()' class='px-3 py-2 rounded-xl border text-sm font-bold'>"+
  "<option value='all'>كل المستندات</option><option value='simplified'>فواتير ضريبية مبسطة</option>"+
  "<option value='receipt'>إيصالات اشتراك (لا ضريبة)</option><option value='credit'>إشعارات دائنة</option>"+
  "<option value='pending'>بانتظار الاعتماد</option><option value='rejected'>ملغية — مرفوضة</option></select>"+
  "<span class='text-xs text-slate-500'>الحالة المعروضة هي حالة NetPro الحقيقية، لا حالة هيئة مخترعة.</span></div>"+
  "<div id='finProInvBody'></div>"+
  "<div class='border-t pt-3 space-y-3'><h5 class='font-black text-rose-700'>إصدار إشعار دائن موثق</h5>"+
  (m.approved.length?
   "<div class='grid grid-cols-1 sm:grid-cols-3 gap-3'>"+
   "<label class='text-xs font-bold'>الفاتورة المرجعية<select id='finCreditInvoice' class='mt-1 w-full px-3 py-2 rounded-xl border text-sm'>"+
   m.approved.map(function(r){return"<option value='"+esc(r.id)+"'>"+esc(r.invoiceNo||r.id)+" — "+
    esc(r.customerName||r.email||"--")+" ("+money(r.price)+")</option>"}).join("")+"</select></label>"+
   "<label class='text-xs font-bold'>مبلغ الإشعار شاملًا (ر.س)<input id='finCreditAmount' type='number' min='0' step='0.01' class='mt-1 w-full px-3 py-2 rounded-xl border text-sm'></label>"+
   "<label class='text-xs font-bold'>سبب الإشعار<input id='finCreditReason' placeholder='استرجاع جزئي / خصم إضافي' class='mt-1 w-full px-3 py-2 rounded-xl border text-sm'></label></div>"+
   "<div class='flex justify-end'><button onclick='issueFinCreditNote()' class='px-5 py-2.5 rounded-xl bg-rose-600 text-white font-black text-sm'>إصدار الإشعار الدائن</button></div>"
   :"<p class='text-sm text-slate-500'>لا فواتير معتمدة بعد لإصدار إشعار دائن عليها.</p>")+"</div>")+
 // VAT return simulation
 card("📑 محاكاة الإقرار الضريبي — "+quarter,
  "<p class='text-xs text-slate-500'>"+esc(fin.name||"NetPro")+" | الرقم الضريبي: "+
  (taxValid()?"<span dir='ltr'>"+esc(fin.tax)+"</span>":"-- (لا ضريبة)")+
  " — محاكاة داخلية من فواتير NetPro المعتمدة والإشعارات الدائنة، لا إقرار مقدم للهيئة.</p>"+
  "<div class='overflow-x-auto'><table class='w-full text-sm min-w-[640px]'><thead><tr class='text-slate-500'>"+
  "<th class='p-2 text-right'>البند</th><th class='p-2 text-right'>المبلغ قبل الضريبة</th>"+
  "<th class='p-2 text-right'>التعديل / الإشعارات الدائنة</th><th class='p-2 text-right'>الضريبة</th></tr></thead><tbody>"+
  "<tr class='border-t'><td class='p-2 font-bold'>1. المبيعات الخاضعة للنسبة الأساسية 15%</td><td class='p-2'>"+
  money(m.salesBase)+"</td><td class='p-2 text-rose-600'>"+(m.adjBase?"−"+money(m.adjBase):money(0))+
  "</td><td class='p-2 font-black text-emerald-700'>"+(taxValid()?money(m.vatDue):"لا ضريبة")+"</td></tr>"+
  "<tr class='border-t'><td class='p-2'>2. مبيعات نسبة الصفر / صادرات</td><td class='p-2'>--</td><td class='p-2'>--</td><td class='p-2'>--</td></tr>"+
  "<tr class='border-t bg-emerald-50 font-black'><td class='p-2'>صافي المبيعات والضريبة المستحقة عن الفترة</td><td class='p-2'>"+
  money(m.netBase)+"</td><td class='p-2'></td><td class='p-2 text-emerald-700'>"+
  (taxValid()?money(m.vatDue):"0.00 ر.س — لا ضريبة")+"</td></tr></tbody></table></div>"+
  "<div class='flex justify-end'><button onclick='exportFinProVatCsv()' class='px-4 py-2 rounded-xl border font-black text-xs'>تصدير المحاكاة CSV</button></div>")+
 // revenue by package
 card("📊 الإيرادات حسب الباقة",
  planRows.length?"<div class='overflow-x-auto'><table class='w-full text-sm'><thead><tr class='text-slate-500'>"+
   "<th class='p-2 text-right'>الباقة</th><th class='p-2 text-right'>طلبات معتمدة</th>"+
   "<th class='p-2 text-right'>قبل الضريبة</th><th class='p-2 text-right'>الضريبة</th>"+
   "<th class='p-2 text-right'>الإجمالي الشامل</th></tr></thead><tbody>"+planRows.join("")+"</tbody></table></div>"
  :"<p class='text-sm text-slate-500'>لا إيراد معتمد بعد؛ لا قيم وهمية.</p>")+
 // settings from uploaded code, corrected (no credentials)
 card("⚙️ ترقيم الفواتير وطرق الدفع",
  "<div class='grid grid-cols-1 sm:grid-cols-2 gap-4'>"+
  "<label class='text-xs font-bold'>بادئة ترقيم الفواتير الجديدة<input id='finInvPrefix' dir='ltr' value='"+
  esc(fin.invPrefix||"NP")+"' placeholder='NP' class='mt-1 w-full px-3 py-2 rounded-xl border text-sm'>"+
  "<span class='block text-slate-500 font-normal mt-1'>تطبق على الفواتير الجديدة فقط ولا تغيّر أرقامًا صادرة.</span></label>"+
  "<div class='text-xs font-bold'>طرق الدفع المفعلة<div class='grid grid-cols-2 gap-2 mt-1 text-sm font-normal'>"+
  ["تحويل بنكي","محفظة رقمية برقم الجوال","مدى","Apple Pay"].map(function(x,i){
   var on=!fin.payMethods||fin.payMethods.indexOf(x)>=0;
   return"<label class='flex items-center gap-2 border rounded-lg p-2'><input id='finPay"+i+
    "' type='checkbox' "+(on?"checked":"")+"> "+x+"</label>"}).join("")+"</div></div></div>"+
  "<p class='text-xs text-slate-500'>لا تُحفظ هنا رموز تحقق أو شهادات ربط؛ الربط الفعلي مع منصة فاتورة يحتاج إعدادًا رسميًا منفصلًا ولا يُدّعى قبل إتمامه.</p>"+
  "<div class='flex justify-end'><button onclick='saveFinProSettings()' class='px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-black text-sm'>حفظ الترقيم وطرق الدفع</button></div>");
 host.appendChild(extra);
 renderFinProInvoices();
};
window._finProTest={metrics:metrics,vatSplit:vatSplit,invoiceDocs:invoiceDocs};
})();
