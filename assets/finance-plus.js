// NetPro v3.28.18 — complete financial management details.
// Wraps renderFinance: original panels stay, full details appended.
(function(){
"use strict";
function el(id){return document.getElementById(id)}
var EXP_CATS=["تشغيل","تسويق","أدوات وبرامج","اتصالات","نقل","أخرى"];
function monthKey(v){var d=parseDateValue(v);return d?d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"):null}
function money(n){return fmtPrice(Math.round((+n||0)*100)/100)+" ر.س"}
window.showFinanceInvoice=function(id){
 var d=window._adminData||{},r=(d.reqs||[]).filter(function(x){return x.id===id})[0];
 if(!r){toast("لم تُوجد الفاتورة في البيانات المحملة؛ حدّث الإدارة المالية");return}
 showInvoice({invoiceNo:r.invoiceNo||("NP-INV-"+id.slice(0,8)),
  planName:planAr(r.plan),periodAr:r.billingPeriod==="annual"?"سنوي":r.billingPeriod==="weekly"?"أسبوعي":"شهري",
  basePrice:Number(r.basePrice)||Number(r.price)||0,discountAmount:Number(r.discountAmount)||0,
  creditAmount:Number(r.creditAmount)||0,remainingDays:r.remainingDays||0,coupon:r.coupon||"",
  total:Number(r.price)||0,email:r.email||"",customerName:r.customerName||"",
  issuedAt:r.decidedAt||r.createdAt||new Date(),status:r.status});};
window.addExpense=function(){
 var t=el("expTitle").value.trim(),a=Number(el("expAmount").value);
 var cat=el("expCategory")?el("expCategory").value:"أخرى";
 if(!t||!(a>0)){toast("أكمل بند المصروف ومبلغًا أكبر من صفر");return}
 cloud().addLedger({type:"expense",title:t,amount:a,category:cat})
 .then(function(){toast("سُجل المصروف في تصنيف «"+cat+"» فعليًا");return loadAdmin();})
 .catch(function(e){toast("تعذر تسجيل المصروف: "+cloud().errAr(e));});};
function financeRows(){
 var d=window._adminData||{subs:[],reqs:[],ledger:[]};
 var rows=[["القسم","التاريخ","المشترك/البند","البريد","الباقة/التصنيف","المبلغ ر.س","الحالة/رقم الفاتورة"]];
 (d.reqs||[]).forEach(function(r){rows.push(["طلب اشتراك",fmtDateOnly(r.createdAt),r.customerName||"",r.email||"",
  planAr(r.plan)+" / "+(r.billingPeriod==="annual"?"سنوي":r.billingPeriod==="weekly"?"أسبوعي":"شهري"),
  Number(r.price)||0,(r.status||"")+(r.invoiceNo?" / "+r.invoiceNo:"")]);});
 (d.ledger||[]).forEach(function(e){rows.push([e.type==="expense"?"مصروف":"إيراد مسجل",fmtDateOnly(e.createdAt),
  e.title||"",e.email||"",e.category||"",Number(e.amount)||0,e.invoiceNo||""]);});
 (d.subs||[]).forEach(function(x){rows.push(["مشترك",fmtDateOnly(x.createdAt),x.name||"",x.email||"",
  planAr(x.plan),"",x.status||""]);});
 return rows;}
window.exportFinanceExcel=function(){
 var rows=financeRows();
 var html="<html xmlns:x='urn:schemas-microsoft-com:office:excel'><head><meta charset='utf-8'></head><body dir='rtl'>"+
 "<table border='1'>"+rows.map(function(r,i){
  return "<tr>"+r.map(function(c){return "<"+(i?"td":"th")+">"+esc(c)+"</"+(i?"td":"th")+">"}).join("")+"</tr>"}).join("")+
 "</table></body></html>";
 var a=document.createElement("a");
 a.href=URL.createObjectURL(new Blob(["\ufeff"+html],{type:"application/vnd.ms-excel;charset=utf-8"}));
 a.download="netpro-finance.xls";a.click();toast("نُزّل التقرير المالي Excel فعليًا");};
window.exportFinanceCsv=function(){
 var rows=financeRows();
 var csv="\ufeff"+rows.map(function(r){return r.map(function(c){
  return '"'+String(c==null?"":c).replace(/"/g,'""')+'"'}).join(",")}).join("\n");
 var a=document.createElement("a");
 a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
 a.download="netpro-finance.csv";a.click();toast("نُزّل التقرير المالي CSV فعليًا");};
window.printFinanceReport=function(){
 var host=el("financeExtra");if(!host)return;
 var w=window.open("","_blank");if(!w){toast("اسمح بالنوافذ المنبثقة لطباعة التقرير");return}
 w.document.write("<html><head><meta charset='utf-8'><title>تقرير NetPro المالي</title></head><body dir='rtl' style='font-family:Tahoma,Arial'>"+
 "<h2>تقرير NetPro المالي — "+new Date().toLocaleString("ar-SA-u-nu-latn")+"</h2>"+host.innerHTML+"</body></html>");
 w.document.close();w.focus();w.print();};
var _render=window.renderFinance;
window.renderFinance=function(subs,reqs,ledger){
 _render(subs,reqs,ledger);
 var host=el("financePanel");if(!host)return;
 subs=(subs||[]).filter(function(x){return String(x.email||"").toLowerCase()!=="halshuhiyb@gmail.com"});
 reqs=reqs||[];ledger=ledger||[];
 var approved=reqs.filter(function(r){return r.status==="approved"||r.status==="paid"});
 var pending=reqs.filter(function(r){return r.status==="pending_payment"||r.status==="pending"});
 var rejected=reqs.filter(function(r){return r.status==="rejected"});
 var expenses=ledger.filter(function(e){return e.type==="expense"});
 var incomes=ledger.filter(function(e){return e.type==="income"});
 var revenue=approved.reduce(function(a,r){return a+(Number(r.price)||0)},0);
 var expTotal=expenses.reduce(function(a,e){return a+(Number(e.amount)||0)},0);
 var pendingAmt=pending.reduce(function(a,r){return a+(Number(r.price)||0)},0);
 var thisMonth=monthKey(new Date());
 var monthRev=approved.filter(function(r){return monthKey(r.decidedAt||r.createdAt)===thisMonth})
  .reduce(function(a,r){return a+(Number(r.price)||0)},0);
 var monthExp=expenses.filter(function(e){return monthKey(e.createdAt)===thisMonth})
  .reduce(function(a,e){return a+(Number(e.amount)||0)},0);
 var vatTotal=approved.reduce(function(a,r){return a+vatSplit(Number(r.price)||0).vat},0);
 var fin={};try{fin=JSON.parse(localStorage.getItem("netpro-finance")||"{}")}catch(e){}
 var active=subs.filter(function(x){return x.status==="active"}).length;
 var trial=subs.filter(function(x){return x.status==="trial"}).length;
 var blocked=subs.filter(function(x){return x.blocked===true||x.status==="blocked"}).length;
 function kpi(t,v,sub){return "<div class='bg-white dark:bg-slate-900 border rounded-xl p-5 shadow-sm'>"+
  "<div class='text-xs font-bold text-slate-500'>"+t+"</div><div class='text-2xl font-black mt-1'>"+v+
  "</div><div class='text-xs text-slate-400 mt-1'>"+sub+"</div></div>"}
 function table(head,rows,empty){
  if(!rows.length)return "<p class='text-sm text-slate-500'>"+empty+"</p>";
  return "<div class='overflow-x-auto'><table class='w-full text-sm'><thead><tr class='text-slate-500'>"+
  head.map(function(h){return "<th class='p-2 text-right'>"+h+"</th>"}).join("")+"</tr></thead><tbody>"+
  rows.join("")+"</tbody></table></div>";}
 // monthly report
 var months={};
 approved.forEach(function(r){var k=monthKey(r.decidedAt||r.createdAt);if(!k)return;
  months[k]=months[k]||{rev:0,exp:0,vat:0,n:0};months[k].rev+=Number(r.price)||0;
  months[k].vat+=vatSplit(Number(r.price)||0).vat;months[k].n++;});
 expenses.forEach(function(e){var k=monthKey(e.createdAt);if(!k)return;
  months[k]=months[k]||{rev:0,exp:0,vat:0,n:0};months[k].exp+=Number(e.amount)||0;});
 var monthRows=Object.keys(months).sort().reverse().map(function(k){var m=months[k];
  return "<tr class='border-t'><td class='p-2 font-bold'>"+k+"</td><td class='p-2'>"+m.n+"</td>"+
  "<td class='p-2'>"+money(m.rev)+"</td><td class='p-2'>"+money(m.exp)+"</td>"+
  "<td class='p-2'>"+money(m.rev-m.exp)+"</td><td class='p-2'>"+(m.vat?money(m.vat):"لا ضريبة")+"</td></tr>";});
 // by plan + expense category
 var byPlan={};approved.forEach(function(r){byPlan[r.plan]=byPlan[r.plan]||{n:0,sum:0};
  byPlan[r.plan].n++;byPlan[r.plan].sum+=Number(r.price)||0;});
 var planRows=Object.keys(byPlan).map(function(p){
  return "<tr class='border-t'><td class='p-2 font-bold'>"+esc(planAr(p))+"</td><td class='p-2'>"+
  byPlan[p].n+"</td><td class='p-2'>"+money(byPlan[p].sum)+"</td></tr>";});
 var byCat={};expenses.forEach(function(e){var c=e.category||"غير مصنف";
  byCat[c]=byCat[c]||{n:0,sum:0};byCat[c].n++;byCat[c].sum+=Number(e.amount)||0;});
 var catRows=Object.keys(byCat).map(function(c){
  return "<tr class='border-t'><td class='p-2 font-bold'>"+esc(c)+"</td><td class='p-2'>"+
  byCat[c].n+"</td><td class='p-2'>"+money(byCat[c].sum)+"</td></tr>";});
 var invRows=approved.map(function(r){
  var v=vatSplit(Number(r.price)||0);
  return "<tr class='border-t'><td class='p-2 font-bold' dir='ltr'>"+esc(r.invoiceNo||"--")+"</td>"+
  "<td class='p-2'>"+esc(fmtDateOnly(r.decidedAt||r.createdAt))+"</td>"+
  "<td class='p-2'>"+esc(r.customerName||"--")+"<div class='text-xs text-slate-500' dir='ltr'>"+esc(r.email||"")+"</div></td>"+
  "<td class='p-2'>"+esc(planAr(r.plan))+"</td><td class='p-2'>"+money(v.base)+"</td>"+
  "<td class='p-2'>"+(v.vat?money(v.vat):"لا ضريبة")+"</td><td class='p-2 font-bold'>"+money(r.price)+"</td>"+
  "<td class='p-2'><button onclick=\"showFinanceInvoice('"+esc(r.id)+"')\" class='px-3 py-1 rounded-lg bg-brand-700 text-white text-xs font-bold'>عرض الفاتورة وQR وطباعة</button></td></tr>";});
 var extra=document.createElement("div");extra.id="financeExtra";extra.className="space-y-4 mt-4";
 var ledgerRows=(reqs.map(function(r){return{date:r.decidedAt||r.createdAt,type:r.status==="approved"||r.status==="paid"?"إيراد اشتراك":"طلب اشتراك",desc:planAr(r.plan)+" — "+(r.customerName||r.email||"--"),method:"تحويل / محفظة",amount:Number(r.price)||0,ref:r.invoiceNo||r.id||"--",income:r.status==="approved"||r.status==="paid"};})
  .concat(ledger.map(function(e){return{date:e.createdAt,type:e.type==="expense"?"مصروف تشغيلي":"إيراد مسجل",desc:e.title||"--",method:e.category||"--",amount:Number(e.amount)||0,ref:e.invoiceNo||"--",income:e.type!=="expense"};})))
  .sort(function(a,b){return String(b.date||"").localeCompare(String(a.date||""));});
 window._finLedgerRows=ledgerRows;
 var pnlRow=function(t,v,cls){return "<div class='flex justify-between py-2 border-b border-slate-200 dark:border-slate-700'><span>"+t+"</span><strong class='"+cls+"'>"+v+"</strong></div>";};
 extra.innerHTML=
 "<div class='flex flex-wrap items-center justify-between gap-3'>"+
 "<div><h3 class='text-xl font-black'>🏦 الإدارة المالية والتقارير</h3>"+
 "<p class='text-sm text-slate-500'>متابعة إيرادات الاشتراكات والمصروفات التشغيلية وقائمة الدخل ودفتر القيود والتصدير — على تصميم بوابة حِصن الشبكة المكيّف لNetPro.</p></div>"+
 "<div class='flex flex-wrap gap-2'>"+
 "<button onclick='exportFinanceExcel()' class='px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs'>تصدير التقرير المالي (Excel منسق)</button>"+
 "<button onclick='printFinanceReport()' class='px-4 py-2 rounded-xl border font-black text-xs'>طباعة التقرير الرسمي</button></div></div>"+
 "<div class='grid grid-cols-1 lg:grid-cols-2 gap-4'>"+
 "<div class='bg-white dark:bg-slate-900 border-2 border-emerald-500/40 rounded-2xl p-5 shadow-sm'>"+
 "<h4 class='font-black mb-2'>📄 ملخص قائمة الدخل</h4>"+
 pnlRow("إيرادات الاشتراكات المعتمدة","+"+money(revenue),"text-emerald-600")+
 pnlRow("طلبات بانتظار الاعتماد (لا تُحتسب إيرادًا)",money(pendingAmt),"text-amber-600")+
 pnlRow("المصروفات التشغيلية","-"+money(expTotal),"text-rose-600")+
 pnlRow("ضريبة القيمة المضافة المستخرجة",vatTotal?money(vatTotal):"0 ر.س (غير مفعّلة — لا رقم ضريبي)","text-cyan-600")+
 "<div class='flex justify-between pt-3 text-base'><strong>صافي الربح التشغيلي</strong><strong class='text-emerald-600'>"+money(revenue-expTotal)+"</strong></div></div>"+
 "<div class='bg-white dark:bg-slate-900 border-2 border-amber-500/40 rounded-2xl p-5 shadow-sm'>"+
 "<h4 class='font-black mb-2'>🧾 الفواتير والضريبة</h4>"+
 "<p class='text-sm leading-7'>الرقم الضريبي فارغ = لا ضريبة إطلاقًا وإيصال اشتراك إلكتروني. رقم صحيح 15 رقمًا يبدأ وينتهي بـ3 = ضريبة 15% إجبارية شاملة السعر وتُستخرج منه، وتظهر فاتورة ضريبية مبسطة برقم ضريبي ورمز QR. المرفوضة تظهر ملغية — مرتجعة ولا تُحتسب إيرادًا.</p>"+
 "<p class='text-sm font-black mt-2'>فواتير معتمدة: "+approved.length+" — بانتظار الاعتماد: "+pending.length+" — مرفوضة: "+rejected.length+"</p></div></div>"+
 "<div class='bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-sm space-y-3'>"+
 "<div class='flex flex-wrap items-center justify-between gap-3'><h4 class='font-black'>📒 دفتر القيود والمعاملات المالية</h4>"+
 "<div class='flex flex-wrap gap-2'><input id='finLedgerSearch' oninput='renderFinLedger()' placeholder='بحث في القيود والبيان…' class='px-3 py-2 rounded-xl border text-xs w-52'>"+
 "<select id='finLedgerFilter' onchange='renderFinLedger()' class='px-3 py-2 rounded-xl border text-xs font-bold'>"+
 "<option value='all'>جميع المعاملات</option><option value='income'>الإيرادات فقط</option><option value='expense'>المصروفات فقط</option></select></div></div>"+
 "<div id='finLedgerBody'></div></div>"+
 "<div class='grid grid-cols-2 lg:grid-cols-4 gap-4'>"
+
 kpi("إيراد هذا الشهر",monthRev?money(monthRev):"--","مصروفات الشهر: "+(monthExp?money(monthExp):"--"))+
 kpi("مبالغ بانتظار الاعتماد",pendingAmt?money(pendingAmt):"--",pending.length+" طلبًا بانتظار تأكيد التحويل")+
 kpi("طلبات مرفوضة",rejected.length||"--","لا تُحسب في الإيراد")+
 kpi("متوسط قيمة الطلب المعتمد",approved.length?money(revenue/approved.length):"--","من "+approved.length+" طلبًا معتمدًا")+
 kpi("مشتركون نشطون",active||"--","تجربة: "+trial+" — محظورون: "+blocked+" — الكل: "+subs.length)+
 kpi("إجمالي الضريبة المستخرجة",vatTotal?money(vatTotal):"لا ضريبة",
   fin.tax?"رقم ضريبي مسجل — 15% شاملة تُستخرج":"لا رقم ضريبي = لا ضريبة إطلاقًا")+
 kpi("قيود إيراد بالسجل",incomes.length||"--","تُسجل تلقائيًا عند اعتماد كل سداد")+
 kpi("صافي كل الفترة",approved.length||expTotal?money(revenue-expTotal):"--","إيراد معتمد − مصروفات مسجلة")+"</div>"+
 "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm space-y-3'>"+
 "<h3 class='font-bold text-lg'>الفواتير الضريبية المبسطة — عرض وQR وطباعة وتنزيل</h3>"+
 table(["رقم الفاتورة","التاريخ","العميل","الباقة","قبل الضريبة","الضريبة","الإجمالي","إجراء"],invRows,
  "لا فواتير بعد؛ تُصدر تلقائيًا برقمها عند اعتماد طلب سداد، وQR يظهر عند وجود رقم ضريبي صحيح فقط.")+"</div>"+
 "<div class='grid grid-cols-1 lg:grid-cols-3 gap-4'>"+
 "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm space-y-3 lg:col-span-1'>"+
 "<h3 class='font-bold text-lg'>تقرير شهري</h3>"+
 table(["الشهر","طلبات","إيراد","مصروف","صافي","ضريبة"],monthRows,"لا بيانات مالية بعد.")+"</div>"+
 "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm space-y-3'>"+
 "<h3 class='font-bold text-lg'>الإيراد حسب الباقة</h3>"+
 table(["الباقة","طلبات معتمدة","الإيراد"],planRows,"لا إيراد معتمد بعد.")+"</div>"+
 "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm space-y-3'>"+
 "<h3 class='font-bold text-lg'>المصروفات حسب التصنيف</h3>"+
 table(["التصنيف","قيود","الإجمالي"],catRows,"لا مصروفات مسجلة بعد.")+"</div></div>"+
 "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm space-y-3'>"+
 "<h3 class='font-bold text-lg'>بيانات الدفع والمنشأة الحالية</h3>"+
 "<div class='grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm'>"+
 "<div><strong>اسم المنشأة:</strong> "+esc(fin.name||"--")+"</div>"+
 "<div><strong>الرقم الضريبي:</strong> <span dir='ltr'>"+esc(fin.tax||"-- (لا ضريبة)")+"</span></div>"+
 "<div><strong>آيبان التحويل:</strong> <span dir='ltr'>"+esc(fin.iban||"-- لم يُضبط بعد")+"</span></div>"+
 "<div><strong>محفظة رقمية 1:</strong> "+esc(fin.w1||"-- لم تُضبط بعد")+"</div>"+
 "<div><strong>محفظة رقمية 2:</strong> "+esc(fin.w2||"-- لم تُضبط بعد")+"</div>"+
 "<div class='text-slate-500'>تُعدّل من «إعدادات مالية سعودية» أسفل هذا التبويب، وتُنشر للمشتركين عند الحفظ. لا قيم وهمية: الفارغ يظهر --.</div></div></div>"+
 "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm flex flex-wrap gap-3 items-center'>"+
 "<h3 class='font-bold text-lg flex-1'>تصدير وطباعة التقارير</h3>"+
 "<button onclick='exportFinanceExcel()' class='px-4 py-2 rounded-lg bg-emerald-700 text-white font-bold text-sm'>تصدير Excel</button>"+
 "<button onclick='exportFinanceCsv()' class='px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold text-sm'>تصدير CSV</button>"+
 "<button onclick='printFinanceReport()' class='px-4 py-2 rounded-lg border font-bold text-sm'>طباعة التقرير المالي</button></div>";
 host.appendChild(extra);
 window.renderFinLedger=function(){
  var host2=el("finLedgerBody");if(!host2)return;
  var q=(el("finLedgerSearch")?el("finLedgerSearch").value:"").trim().toLowerCase();
  var f=el("finLedgerFilter")?el("finLedgerFilter").value:"all";
  var rows=(window._finLedgerRows||[]).filter(function(r){
   if(f==="income"&&!r.income)return false;
   if(f==="expense"&&r.income)return false;
   return !q||(r.type+" "+r.desc+" "+r.ref).toLowerCase().indexOf(q)>=0;});
  host2.innerHTML=rows.length?"<div class='overflow-x-auto'><table class='w-full text-right text-xs'><thead><tr class='text-slate-500 border-b'>"+
   "<th class='py-2.5 px-3'>التاريخ</th><th class='py-2.5 px-3'>النوع</th><th class='py-2.5 px-3'>البيان</th>"+
   "<th class='py-2.5 px-3'>وسيلة الدفع / التصنيف</th><th class='py-2.5 px-3'>المبلغ (ر.س)</th><th class='py-2.5 px-3'>المرجع</th></tr></thead><tbody>"+
   rows.map(function(r){return "<tr class='border-b'><td class='py-2.5 px-3'>"+esc(fmtDateOnly(r.date))+"</td>"+
    "<td class='py-2.5 px-3 font-bold'>"+esc(r.type)+"</td><td class='py-2.5 px-3'>"+esc(r.desc)+"</td>"+
    "<td class='py-2.5 px-3'>"+esc(r.method)+"</td>"+
    "<td class='py-2.5 px-3 font-black "+(r.income?"text-emerald-600":"text-rose-600")+"'>"+(r.income?"+":"-")+money(r.amount)+"</td>"+
    "<td class='py-2.5 px-3' dir='ltr'>"+esc(r.ref)+"</td></tr>";}).join("")+"</tbody></table></div>"
   :"<p class='text-sm text-slate-500'>لا قيود مطابقة؛ لا قيم وهمية.</p>";};
 renderFinLedger();
 // expense category select beside original form
 var expBtn=host.querySelector("button[onclick='addExpense()']");
 if(expBtn&&!el("expCategory")){
  var sel=document.createElement("select");sel.id="expCategory";
  sel.className="px-3 py-2 rounded-lg border text-sm";
  sel.innerHTML=EXP_CATS.map(function(c){return "<option>"+c+"</option>"}).join("");
  expBtn.parentNode.insertBefore(sel,expBtn);}
};
})();
