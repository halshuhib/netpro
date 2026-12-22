// NetPro v3.28.22 — Hisn-grade financial management, adapted to NetPro.
// Comparison vs archived Hisn (netguard-pro) finance: KPIs incl. MRR and
// margin, 6-month trend + income-source charts, detailed P&L, full
// transaction form (subscription/ad/expense/commission), ledger with
// entry numbers and documented reversal (no deletion), double-entry
// accounting (journal + ledger + trial balance) with search/date/account
// filters, invoices, categorized expenses, reports, Excel/CSV/print.
// NetPro tax rule preserved: valid tax number = 15% included & extracted,
// empty = no tax at all. No ZATCA approval claimed. Real values or --.
(function(){
"use strict";
function el(id){return document.getElementById(id)}
function esc(x){return String(x==null?"":x).replace(/[&<>\"']/g,function(c){
 return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function fmtPrice(n){return (Math.round((+n||0)*100)/100)
 .toLocaleString("ar-SA-u-nu-latn",{maximumFractionDigits:2})}
function money(n){return fmtPrice(n)+" ر.س"}
function parseDateValue(v){
 if(v==null||v==="")return null;
 if(v instanceof Date)return isNaN(v)?null:v;
 if(typeof v==="object"){
  if(typeof v.toDate==="function"){var d=v.toDate();return d&&!isNaN(d)?d:null}
  if(typeof v.toMillis==="function"){var m=v.toMillis();return isFinite(m)?new Date(m):null}
  var sec=v.seconds!=null?v.seconds:v._seconds;
  if(sec!=null&&isFinite(+sec))return new Date(+sec*1000);
  return null}
 if(typeof v==="number"){if(!isFinite(v))return null;return new Date(v<1e12?v*1000:v)}
 var d2=new Date(String(v));return isNaN(d2)?null:d2}
function fmtDateOnly(v){var d=parseDateValue(v);if(!d)return"--";
 var p=function(n){return(n<10?"0":"")+n};
 return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())}
function monthKey(v){var d=parseDateValue(v);
 return d?d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"):null}
function toast(m){if(window.showToast)showToast(m)}
function cloud(){if(!window.NetProCloud||!NetProCloud.ready)
 throw new Error("خدمة الحسابات غير جاهزة؛ تحقق من الإنترنت وحدّث الصفحة");
 return NetProCloud}
function reload(){if(window.loadAdmin)return loadAdmin();return Promise.resolve()}
function finSettings(){try{return JSON.parse(localStorage.getItem("netpro-finance")||"{}")}catch(e){return{}}}
function vatSplit(total){var tax=finSettings().tax||"";
 if(!/^3\d{13}3$/.test(tax))return{base:Math.round(total*100)/100,vat:0};
 var base=Math.round(total/1.15*100)/100;
 return{base:base,vat:Math.round((total-base)*100)/100}}
function planAr(p){return{trial:"تجربة 14 يومًا",basic:"الأساسية",
 silver:"الفضية",vip:"الذهبية VIP"}[p]||p||"--"}
var EXP_CATS=["تشغيل","تسويق","أدوات وبرامج","اتصالات","نقل","أخرى"];
var TYPE_AR={subscription:"إيراد اشتراك",income:"إيراد اشتراك",
 ad_revenue:"إيراد إعلان",expense:"مصروف تشغيلي",
 commission:"عمولة تسويق",refund:"استرداد",reversal:"عكس قيد"};
function isIncomeType(t){return t==="subscription"||t==="income"||t==="ad_revenue"}

// Normalized transactions from ledger + approved requests not yet in ledger
// (approval writes an income ledger entry; dedupe by requestId).
function buildTxs(reqs,ledger){
 var inLedger={};
 ledger.forEach(function(e){if(e.requestId)inLedger[e.requestId]=1});
 var txs=ledger.map(function(e){
  return{id:e.id||"--",date:e.date||e.createdAt,type:e.type||"income",
   desc:e.title||e.desc||"--",method:e.method||e.category||"--",
   amount:Math.abs(Number(e.amount)||0),ref:e.invoiceNo||e.ref||"--",
   reversalOf:e.reversalOf||"",category:e.category||"",email:e.email||""}});
 reqs.filter(function(r){return(r.status==="approved"||r.status==="paid")&&!inLedger[r.id]})
 .forEach(function(r){
  txs.push({id:r.invoiceNo||r.id,date:r.decidedAt||r.createdAt,type:"subscription",
   desc:"اشتراك "+planAr(r.plan)+" — "+(r.customerName||r.email||"--"),
   method:"تحويل / محفظة",amount:Math.abs(Number(r.price)||0),
   ref:r.invoiceNo||r.id,reversalOf:"",category:"",email:r.email||""})});
 txs.sort(function(a,b){
  var da=parseDateValue(a.date),db=parseDateValue(b.date);
  return (db?db.getTime():0)-(da?da.getTime():0)});
 return txs}
function signedAmount(t,byId){
 if(t.type==="reversal"){
  var o=byId[t.reversalOf];
  return o?-signedAmount(o,byId):-t.amount}
 return isIncomeType(t.type)?t.amount:-t.amount}
function totals(txs){
 var byId={};txs.forEach(function(t){byId[t.id]=t});
 var sub=0,ad=0,exp=0,comm=0,ref=0;
 txs.forEach(function(t){
  var s=signedAmount(t,byId);
  var eff=t.type==="reversal"&&byId[t.reversalOf]?byId[t.reversalOf].type:t.type;
  if(eff==="ad_revenue")ad+=s;
  else if(eff==="expense")exp+=-s;
  else if(eff==="commission")comm+=-s;
  else if(eff==="refund")ref+=-s;
  else sub+=s});
 return{sub:sub,ad:ad,exp:exp,comm:comm,ref:ref,
  revenue:sub+ad,expenses:exp+comm+ref,byId:byId}}

// Double-entry lines per transaction (Hisn accounting, NetPro accounts).
function journalLines(t,byId){
 var amt=t.amount,v=vatSplit(amt),lines;
 if(t.type==="subscription"||t.type==="income"){
  lines=[{account:"النقدية والبنك",debit:amt,credit:0},
         {account:"إيرادات الاشتراكات",debit:0,credit:v.base}];
  if(v.vat>0)lines.push({account:"ضريبة قيمة مضافة مستحقة",debit:0,credit:v.vat});
 }else if(t.type==="ad_revenue"){
  lines=[{account:"النقدية والبنك",debit:amt,credit:0},
         {account:"إيرادات الإعلانات",debit:0,credit:amt}];
 }else if(t.type==="expense"){
  lines=[{account:"مصروفات تشغيلية"+(t.category?" — "+t.category:""),debit:amt,credit:0},
         {account:"النقدية والبنك",debit:0,credit:amt}];
 }else if(t.type==="commission"){
  lines=[{account:"عمولات تسويق",debit:amt,credit:0},
         {account:"النقدية والبنك",debit:0,credit:amt}];
 }else if(t.type==="refund"){
  lines=[{account:"مردودات الاشتراكات / إشعارات دائنة",debit:v.base,credit:0}];
  if(v.vat>0)lines.push({account:"ضريبة قيمة مضافة مستحقة",debit:v.vat,credit:0});
  lines.push({account:"النقدية والبنك",debit:0,credit:amt});
 }else if(t.type==="reversal"&&byId[t.reversalOf]){
  lines=journalLines(byId[t.reversalOf],byId).map(function(l){
   return{account:l.account,debit:l.credit,credit:l.debit}});
 }else{
  lines=[{account:"النقدية والبنك",debit:amt,credit:0},
         {account:"إيرادات أخرى",debit:0,credit:amt}]}
 return lines}
function buildJournal(txs,byId){
 var out=[];
 txs.slice().reverse().forEach(function(t){
  journalLines(t,byId).forEach(function(l){
   out.push({entry:t.id,date:t.date,desc:t.desc,account:l.account,
    debit:l.debit,credit:l.credit,ref:t.ref,type:t.type})})});
 return out}

window.showFinanceInvoice=function(id){
 var d=window._adminData||{},r=(d.reqs||[]).filter(function(x){return x.id===id})[0];
 if(!r){toast("لم تُوجد الفاتورة في البيانات المحملة؛ حدّث الإدارة المالية");return}
 showInvoice({invoiceNo:r.invoiceNo||("NP-INV-"+id.slice(0,8)),
  planName:planAr(r.plan),periodAr:r.billingPeriod==="annual"?"سنوي":r.billingPeriod==="weekly"?"أسبوعي":"شهري",
  basePrice:Number(r.basePrice)||Number(r.price)||0,discountAmount:Number(r.discountAmount)||0,
  creditAmount:Number(r.creditAmount)||0,remainingDays:r.remainingDays||0,coupon:r.coupon||"",
  total:Number(r.price)||0,email:r.email||"",customerName:r.customerName||"",
  issuedAt:r.decidedAt||r.createdAt||new Date(),status:r.status})};
window.addExpense=function(){
 var t=el("expTitle").value.trim(),a=Number(el("expAmount").value);
 var cat=el("expCategory")?el("expCategory").value:"أخرى";
 if(!t||!(a>0)){toast("أكمل بند المصروف ومبلغًا أكبر من صفر");return}
 cloud().addLedger({type:"expense",title:t,amount:a,category:cat,method:"تحويل بنكي"})
 .then(function(){toast("سُجل المصروف في تصنيف «"+cat+"» فعليًا");return reload()})
 .catch(function(e){toast("تعذر تسجيل المصروف: "+cloud().errAr(e))})};
// Hisn full transaction form: type/description/amount/method/date.
window.addFinanceTx=function(){
 var type=el("finTxType").value,desc=el("finTxDesc").value.trim(),
     amt=Number(el("finTxAmount").value),method=el("finTxMethod").value,
     date=el("finTxDate").value;
 if(!desc||!(amt>0)||!date){toast("أكمل البيان والمبلغ والتاريخ قبل حفظ القيد");return}
 cloud().addLedger({type:type,title:desc,amount:amt,method:method,date:date,
  category:type==="expense"?"تشغيل":""})
 .then(function(){toast("سُجل القيد المالي «"+desc+"» بمبلغ "+money(amt)+" فعليًا");return reload()})
 .catch(function(e){toast("تعذر تسجيل القيد: "+cloud().errAr(e))})};
// Hisn documented reversal: original stays, opposite entry recorded.
window.reverseFinanceTx=async function(id){
 var txs=window._finTxs||[],orig=txs.filter(function(t){return t.id===id})[0];
 if(!orig)return;
 if(orig.type==="reversal"){toast("هذا قيد عكسي أصلًا؛ لا يُعكس");return}
 if(txs.some(function(t){return t.type==="reversal"&&t.reversalOf===id})){
  toast("هذا القيد معكوس سابقًا بقيد مقابل موثق");return}
 var ok=window.netproConfirm
  ?await netproConfirm("عكس قيد مالي",
    "عكس القيد «"+orig.desc+"» بمبلغ "+money(orig.amount)+
    " بقيد مقابل موثق؟ يبقى الأصل في السجل ولا يُحذف أي قيد.",
    "نعم، سجّل العكس",true)
  :confirm("عكس القيد بقيد مقابل موثق دون حذف الأصل؟");
 if(!ok)return;
 cloud().addLedger({type:"reversal",title:"عكس قيد: "+orig.desc,
  amount:orig.amount,method:orig.method,reversalOf:id,
  date:fmtDateOnly(new Date())})
 .then(function(){toast("سُجل قيد عكسي موثق وبقي الأصل في السجل");return reload()})
 .catch(function(e){toast("تعذر عكس القيد: "+cloud().errAr(e))})};

function financeRows(){
 var d=window._adminData||{subs:[],reqs:[],ledger:[]};
 var txs=buildTxs(d.reqs||[],d.ledger||[]),tt=totals(txs);
 var rows=[["رقم القيد","التاريخ","النوع","البيان","وسيلة الدفع","المبلغ ر.س","المرجع"]];
 txs.slice().reverse().forEach(function(t){
  rows.push([t.id,fmtDateOnly(t.date),TYPE_AR[t.type]||t.type,t.desc,t.method,
   signedAmount(t,tt.byId),t.ref])});
 return rows}
window.exportFinanceExcel=function(){
 var d=window._adminData||{reqs:[],ledger:[]};
 var txs=buildTxs(d.reqs||[],d.ledger||[]),tt=totals(txs);
 var stamp=fmtDateOnly(new Date());
 function sheet(name,title,rows){
  return "<Worksheet ss:Name=\""+esc(name)+"\"><Table>"+
   "<Row><Cell><Data ss:Type=\"String\">"+esc(title)+"</Data></Cell></Row>"+
   rows.map(function(r){return"<Row>"+r.map(function(c){
    var num=typeof c==="number";
    return"<Cell><Data ss:Type=\""+(num?"Number":"String")+"\">"+
     esc(c)+"</Data></Cell>"}).join("")+"</Row>"}).join("")+
   "</Table></Worksheet>"}
 var byType={};
 txs.forEach(function(t){var k=TYPE_AR[t.type]||t.type;
  byType[k]=byType[k]||{n:0,sum:0};byType[k].n++;
  byType[k].sum+=signedAmount(t,tt.byId)});
 var summary=[["النوع","عدد الحركات","المبلغ ر.س"]].concat(
  Object.keys(byType).map(function(k){
   return[k,byType[k].n,Math.round(byType[k].sum*100)/100]}));
 summary.push(["صافي الحركة المالية","",Math.round((tt.revenue-tt.expenses)*100)/100]);
 var journal=buildJournal(txs,tt.byId);
 var jrows=[["رقم القيد","التاريخ","البيان","الحساب","مدين","دائن","المرجع"]].concat(
  journal.map(function(l){return[l.entry,fmtDateOnly(l.date),l.desc,l.account,
   l.debit||"",l.credit||"",l.ref]}));
 var trial=trialBalance(journal);
 var trows=[["الحساب","إجمالي مدين","إجمالي دائن","الرصيد"]].concat(
  trial.rows.map(function(r){return[r.account,r.debit,r.credit,r.balance]}));
 var xml="<?xml version=\"1.0\" encoding=\"UTF-8\"?>"+
  "<?mso-application progid=\"Excel.Sheet\"?>"+
  "<Workbook xmlns=\"urn:schemas-microsoft-com:office:spreadsheet\" "+
  "xmlns:ss=\"urn:schemas-microsoft-com:office:spreadsheet\">"+
  sheet("التقرير المالي","NetPro — التقرير المالي "+stamp,financeRows())+
  sheet("ملخص حسب النوع","NetPro — ملخص حسب النوع",summary)+
  sheet("دفتر اليومية","NetPro — دفتر اليومية (قيد مزدوج)",jrows)+
  sheet("ميزان المراجعة","NetPro — ميزان المراجعة",trows)+
  "</Workbook>";
 var url=URL.createObjectURL(new Blob(["\ufeff"+xml],
  {type:"application/vnd.ms-excel;charset=utf-8"}));
 var a=document.createElement("a");
 a.href=url;
 a.download="netpro-financial-report-"+stamp+".xls";a.click();
 setTimeout(function(){URL.revokeObjectURL(url)},1000);
 toast("نُزّل التقرير المالي Excel منسقًا بأربع ورقات فعليًا")};
function trialBalance(journal){
 var acc={};
 journal.forEach(function(l){
  acc[l.account]=acc[l.account]||{account:l.account,debit:0,credit:0};
  acc[l.account].debit+=l.debit;acc[l.account].credit+=l.credit});
 var rows=Object.keys(acc).sort().map(function(k){var r=acc[k];
  r.debit=Math.round(r.debit*100)/100;r.credit=Math.round(r.credit*100)/100;
  r.balance=Math.round((r.debit-r.credit)*100)/100;return r});
 var td=rows.reduce(function(a,r){return a+r.debit},0);
 var tc=rows.reduce(function(a,r){return a+r.credit},0);
 return{rows:rows,totalDebit:Math.round(td*100)/100,
  totalCredit:Math.round(tc*100)/100,
  balanced:Math.abs(td-tc)<0.005}}
window.exportFinanceCsv=function(){
 var rows=financeRows();
 var csv="\ufeff"+rows.map(function(r){return r.map(function(c){
  var s=String(c==null?"":c);if(typeof c!=="number"&&/^[=+\-@\t\r]/.test(s))s="'"+s;
  return'"'+s.replace(/"/g,'""')+'"'}).join(",")}).join("\n");
 var url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
 var a=document.createElement("a");
 a.href=url;
 a.download="netpro-finance.csv";a.click();
 setTimeout(function(){URL.revokeObjectURL(url)},1000);
 toast("نُزّل التقرير المالي CSV فعليًا")};
window.printFinanceReport=function(){
 var host=el("financeExtra");if(!host)return;
 var w=window.open("","_blank");if(!w){toast("اسمح بالنوافذ المنبثقة لطباعة التقرير");return}
 w.document.write("<html><head><meta charset='utf-8'><title>تقرير NetPro المالي</title></head><body dir='rtl' style='font-family:Tahoma,Arial'>"+
 "<h2>تقرير NetPro المالي — "+new Date().toLocaleString("ar-SA-u-nu-latn")+"</h2>"+host.innerHTML+"</body></html>");
 w.document.close();w.focus();w.print()};

var _render=window.renderFinance;
window.renderFinance=function(subs,reqs,ledger){
 _render(subs,reqs,ledger);
 var host=el("financePanel");if(!host)return;
 subs=(subs||[]).filter(function(x){
  return String(x.email||"").toLowerCase()!=="halshuhiyb@gmail.com"});
 reqs=reqs||[];ledger=ledger||[];
 var approved=reqs.filter(function(r){return r.status==="approved"||r.status==="paid"});
 var pending=reqs.filter(function(r){
  return r.status==="pending_payment"||r.status==="pending"});
 var rejected=reqs.filter(function(r){return r.status==="rejected"});
 var txs=buildTxs(reqs,ledger),tt=totals(txs);
 window._finTxs=txs;
 var revenue=tt.revenue,expTotal=tt.expenses;
 var net=revenue-expTotal;
 var margin=revenue>0?Math.round(net/revenue*100):0;
 var pendingAmt=pending.reduce(function(a,r){return a+(Number(r.price)||0)},0);
 var thisMonth=monthKey(new Date());
 var monthRev=txs.filter(function(t){
   return monthKey(t.date)===thisMonth&&signedAmount(t,tt.byId)>0})
  .reduce(function(a,t){return a+signedAmount(t,tt.byId)},0);
 var monthExp=txs.filter(function(t){
   return monthKey(t.date)===thisMonth&&signedAmount(t,tt.byId)<0})
  .reduce(function(a,t){return a-signedAmount(t,tt.byId)},0);
 var vatTotal=approved.reduce(function(a,r){
  return a+vatSplit(Number(r.price)||0).vat},0);
 var fin=finSettings();
 var activeSubs=subs.filter(function(x){
  return x.status==="active"&&!x.blocked});
 var trial=subs.filter(function(x){return x.status==="trial"}).length;
 var blocked=subs.filter(function(x){
  return x.blocked===true||x.status==="blocked"}).length;
 // MRR from active subscribers' plan monthly prices (Hisn KPI).
 var plans=(window.planSettings&&planSettings.plans)||
  {basic:{monthly:29},silver:{monthly:59},vip:{monthly:99}};
 var mrr=activeSubs.reduce(function(a,x){
  return a+Number((plans[x.plan]||{}).monthly||0)},0);
 function kpi(t,v,sub,cls){return"<div class='bg-white dark:bg-slate-900 border-2 "+
  (cls||"border-slate-200")+" rounded-2xl p-5 shadow-sm'>"+
  "<div class='text-xs font-bold text-slate-500'>"+t+"</div>"+
  "<div class='text-2xl font-black mt-1'>"+v+"</div>"+
  "<div class='text-xs text-slate-400 mt-1'>"+sub+"</div></div>"}
 function table(head,rows,empty){
  if(!rows.length)return"<p class='text-sm text-slate-500'>"+empty+"</p>";
  return"<div class='overflow-x-auto'><table class='w-full text-sm'><thead><tr class='text-slate-500'>"+
  head.map(function(h){return"<th class='p-2 text-right'>"+h+"</th>"}).join("")+
  "</tr></thead><tbody>"+rows.join("")+"</tbody></table></div>"}
 // Hisn charts: last-6-months trend bars + income source distribution.
 var months6=[],now=new Date();
 for(var i=5;i>=0;i--){
  var d=new Date(now.getFullYear(),now.getMonth()-i,1);
  var key=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");
  var mr=0,me=0;
  txs.forEach(function(t){if(monthKey(t.date)!==key)return;
   var s=signedAmount(t,tt.byId);if(s>0)mr+=s;else me+=-s});
  months6.push({label:d.toLocaleDateString("ar-SA-u-nu-latn",{month:"long"}),
   rev:mr,exp:me})}
 var maxBar=Math.max.apply(null,months6.map(function(m){
  return Math.max(m.rev,m.exp)}).concat([1]));
 var trendHtml=months6.map(function(m){
  return"<div class='flex-1 text-center min-w-[52px]'>"+
   "<div class='flex items-end justify-center gap-1 h-36'>"+
   "<div title='إيرادات "+money(m.rev)+"' class='w-4 rounded-t bg-emerald-500' style='height:"+
    Math.max(2,Math.round(m.rev/maxBar*100))+"%'></div>"+
   "<div title='مصروفات "+money(m.exp)+"' class='w-4 rounded-t bg-rose-500' style='height:"+
    Math.max(2,Math.round(m.exp/maxBar*100))+"%'></div></div>"+
   "<div class='text-[11px] font-bold mt-1'>"+esc(m.label)+"</div>"+
   "<div class='text-[10px] text-slate-500'>"+fmtPrice(m.rev-m.exp)+"</div></div>"}).join("");
 var srcTotal=Math.max(1,tt.sub+tt.ad+expTotal);
 function srcBar(label,val,cls){
  return"<div class='mb-3'><div class='flex justify-between text-xs font-bold mb-1'>"+
   "<span>"+label+"</span><span>"+money(val)+" ("+
   Math.round(val/srcTotal*100)+"%)</span></div>"+
   "<div class='h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden'>"+
   "<div class='h-full "+cls+"' style='width:"+
   Math.round(val/srcTotal*100)+"%'></div></div></div>"}
 // monthly / plan / category reports
 var months={};
 approved.forEach(function(r){var k=monthKey(r.decidedAt||r.createdAt);if(!k)return;
  months[k]=months[k]||{rev:0,exp:0,vat:0,n:0};
  months[k].rev+=Number(r.price)||0;
  months[k].vat+=vatSplit(Number(r.price)||0).vat;months[k].n++});
 ledger.filter(function(e){return e.type==="expense"}).forEach(function(e){
  var k=monthKey(e.date||e.createdAt);if(!k)return;
  months[k]=months[k]||{rev:0,exp:0,vat:0,n:0};
  months[k].exp+=Number(e.amount)||0});
 var monthRows=Object.keys(months).sort().reverse().map(function(k){
  var m=months[k];
  return"<tr class='border-t'><td class='p-2 font-bold'>"+k+"</td><td class='p-2'>"+m.n+
  "</td><td class='p-2'>"+money(m.rev)+"</td><td class='p-2'>"+money(m.exp)+
  "</td><td class='p-2'>"+money(m.rev-m.exp)+"</td><td class='p-2'>"+
  (m.vat?money(m.vat):"لا ضريبة")+"</td></tr>"});
 var byPlan={};
 approved.forEach(function(r){byPlan[r.plan]=byPlan[r.plan]||{n:0,sum:0};
  byPlan[r.plan].n++;byPlan[r.plan].sum+=Number(r.price)||0});
 var planRows=Object.keys(byPlan).map(function(p){
  return"<tr class='border-t'><td class='p-2 font-bold'>"+esc(planAr(p))+
  "</td><td class='p-2'>"+byPlan[p].n+"</td><td class='p-2'>"+
  money(byPlan[p].sum)+"</td></tr>"});
 var expenses=ledger.filter(function(e){return e.type==="expense"});
 var byCat={};
 expenses.forEach(function(e){var c=e.category||"غير مصنف";
  byCat[c]=byCat[c]||{n:0,sum:0};byCat[c].n++;
  byCat[c].sum+=Number(e.amount)||0});
 var catRows=Object.keys(byCat).map(function(c){
  return"<tr class='border-t'><td class='p-2 font-bold'>"+esc(c)+
  "</td><td class='p-2'>"+byCat[c].n+"</td><td class='p-2'>"+
  money(byCat[c].sum)+"</td></tr>"});
 var invRows=approved.map(function(r){
  var v=vatSplit(Number(r.price)||0);
  return"<tr class='border-t'><td class='p-2 font-bold' dir='ltr'>"+
  esc(r.invoiceNo||"--")+"</td><td class='p-2'>"+
  esc(fmtDateOnly(r.decidedAt||r.createdAt))+"</td><td class='p-2'>"+
  esc(r.customerName||"--")+"<div class='text-xs text-slate-500' dir='ltr'>"+
  esc(r.email||"")+"</div></td><td class='p-2'>"+esc(planAr(r.plan))+
  "</td><td class='p-2'>"+money(v.base)+"</td><td class='p-2'>"+
  (v.vat?money(v.vat):"لا ضريبة")+"</td><td class='p-2 font-bold'>"+
  money(r.price)+"</td><td class='p-2'><button onclick=\"showFinanceInvoice('"+
  esc(r.id)+"')\" class='px-3 py-1 rounded-lg bg-brand-700 text-white text-xs font-bold'>عرض الفاتورة وQR وطباعة</button></td></tr>"});
 var journal=buildJournal(txs,tt.byId);
 window._finJournal=journal;
 var trialB=trialBalance(journal);
 var accounts=Object.keys(journal.reduce(function(a,l){
  a[l.account]=1;return a},{})).sort();
 var pnlRow=function(t,v,cls){
  return"<div class='flex justify-between py-2 border-b border-slate-200 dark:border-slate-700'><span>"+
  t+"</span><strong class='"+cls+"'>"+v+"</strong></div>"};
 var extra=document.createElement("div");
 extra.id="financeExtra";extra.className="space-y-4 mt-4";
 extra.innerHTML=
 "<div class='flex flex-wrap items-center justify-between gap-3'>"+
 "<div><h3 class='text-xl font-black'>🏦 الإدارة المالية والتقارير</h3>"+
 "<p class='text-sm text-slate-500'>متابعة الإيرادات (الاشتراكات والإعلانات)، المصروفات التشغيلية، العمولات، وقائمة الدخل والمحاسبة والتصدير — بتصميم ووظائف الإدارة المالية في بوابة حِصن الشبكة مكيّفة لNetPro.</p></div>"+
 "<div class='flex flex-wrap gap-2'>"+
 "<button onclick='exportFinanceExcel()' class='px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs'>تصدير التقرير المالي (Excel منسق)</button>"+
 "<button onclick='printFinanceReport()' class='px-4 py-2 rounded-xl border font-black text-xs'>طباعة التقرير الرسمي</button></div></div>"+
 // Hisn KPI row
 "<div class='grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4'>"+
 kpi("إجمالي الإيرادات",txs.length?money(revenue):"--",
  "اشتراكات: "+money(tt.sub)+" • إعلانات: "+money(tt.ad),
  "border-emerald-500/40")+
 kpi("المصروفات والعمولات المصروفة",expTotal?money(expTotal):"--",
  "تشغيل: "+money(tt.exp)+" • عمولات: "+money(tt.comm)+
  (tt.ref?" • استرداد: "+money(tt.ref):""),"border-rose-500/40")+
 kpi("صافي الربح",txs.length?money(net):"--",
  "هامش الربح: "+(revenue>0?margin+"%":"--"),"border-cyan-500/40")+
 kpi("الإيراد الشهري المتكرر (MRR)",mrr?money(mrr):"--",
  "من "+activeSubs.length+" مشتركًا نشطًا بأسعار باقاتهم الشهرية",
  "border-amber-500/40")+"</div>"+
 // Hisn charts
 "<div class='grid grid-cols-1 lg:grid-cols-3 gap-4'>"+
 "<div class='bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-sm lg:col-span-2'>"+
 "<h4 class='font-black mb-1'>📈 تطور الإيرادات والمصروفات وصافي الربح (آخر 6 أشهر)</h4>"+
 "<p class='text-xs text-slate-500 mb-3'><span class='text-emerald-600 font-black'>■</span> إيرادات &nbsp;<span class='text-rose-600 font-black'>■</span> مصروفات — الرقم أسفل الشهر هو الصافي</p>"+
 "<div class='flex gap-2 items-end overflow-x-auto'>"+trendHtml+"</div></div>"+
 "<div class='bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-sm'>"+
 "<h4 class='font-black mb-3'>🥧 توزيع مصادر الدخل</h4>"+
 srcBar("اشتراكات الباقات",tt.sub,"bg-cyan-500")+
 srcBar("الإعلانات المدفوعة",tt.ad,"bg-emerald-500")+
 srcBar("المصروفات والعمولات",expTotal,"bg-rose-500")+
 (txs.length?"":"<p class='text-xs text-slate-500'>لا حركات مالية بعد؛ لا قيم وهمية.</p>")+
 "</div></div>"+
 // P&L + invoices/tax summary
 "<div class='grid grid-cols-1 lg:grid-cols-2 gap-4'>"+
 "<div class='bg-white dark:bg-slate-900 border-2 border-emerald-500/40 rounded-2xl p-5 shadow-sm'>"+
 "<h4 class='font-black mb-2'>📄 ملخص قائمة الدخل</h4>"+
 pnlRow("إيرادات الاشتراكات (الباقات)","+"+money(tt.sub),"text-emerald-600")+
 pnlRow("إيرادات الإعلانات المدفوعة","+"+money(tt.ad),"text-emerald-600")+
 pnlRow("المصروفات التشغيلية","-"+money(tt.exp),"text-rose-600")+
 pnlRow("عمولات التسويق المصروفة","-"+money(tt.comm),"text-rose-600")+
 (tt.ref?pnlRow("الاستردادات","-"+money(tt.ref),"text-rose-600"):"")+
 pnlRow("طلبات بانتظار الاعتماد (لا تُحتسب إيرادًا)",money(pendingAmt),"text-amber-600")+
 pnlRow("ضريبة القيمة المضافة المستخرجة",
  vatTotal?money(vatTotal):"0 ر.س (غير مفعّلة — لا رقم ضريبي)","text-cyan-600")+
 "<div class='flex justify-between pt-3 text-base'><strong>صافي الربح التشغيلي</strong>"+
 "<strong class='text-emerald-600'>"+money(net)+"</strong></div></div>"+
 "<div class='bg-white dark:bg-slate-900 border-2 border-amber-500/40 rounded-2xl p-5 shadow-sm'>"+
 "<h4 class='font-black mb-2'>🧾 الفواتير والضريبة</h4>"+
 "<p class='text-sm leading-7'>الرقم الضريبي فارغ = لا ضريبة إطلاقًا وإيصال اشتراك إلكتروني. رقم صحيح 15 رقمًا يبدأ وينتهي بـ3 = ضريبة 15% إجبارية شاملة السعر وتُستخرج منه، وتظهر فاتورة ضريبية مبسطة برقم ضريبي ورمز QR. المرفوضة تظهر ملغية — مرتجعة ولا تُحتسب إيرادًا.</p>"+
 "<p class='text-sm font-black mt-2'>فواتير معتمدة: "+approved.length+
 " — بانتظار الاعتماد: "+pending.length+" — مرفوضة: "+rejected.length+"</p>"+
 "<p class='text-sm mt-2'><strong>اسم المنشأة:</strong> "+esc(fin.name||"--")+
 " &nbsp;<strong>السجل التجاري:</strong> "+esc(fin.cr||"--")+
 " &nbsp;<strong>العنوان الوطني:</strong> "+esc(fin.address||"--")+"</p></div></div>"+
 // Hisn transaction form
 "<div class='bg-white dark:bg-slate-900 border-2 border-cyan-500/40 rounded-2xl p-5 shadow-sm space-y-3'>"+
 "<h4 class='font-black'>➕ تسجيل قيد مالي جديد (إيراد / مصروف / عمولة)</h4>"+
 "<div class='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3'>"+
 "<label class='text-xs font-bold'>نوع المعاملة<select id='finTxType' class='mt-1 w-full px-3 py-2 rounded-xl border text-sm'>"+
 "<option value='subscription'>إيراد اشتراك</option>"+
 "<option value='ad_revenue'>إيراد إعلان مدفوع</option>"+
 "<option value='expense'>مصروف تشغيلي</option>"+
 "<option value='commission'>صرف عمولة تسويق</option>"+
 "<option value='refund'>استرداد</option></select></label>"+
 "<label class='text-xs font-bold lg:col-span-2'>البيان / وصف المعاملة"+
 "<input id='finTxDesc' placeholder='مثال: اشتراك باقة ذهبية سنوي أو استضافة' class='mt-1 w-full px-3 py-2 rounded-xl border text-sm'></label>"+
 "<label class='text-xs font-bold'>المبلغ (ر.س)"+
 "<input id='finTxAmount' type='number' min='0' step='0.01' placeholder='0.00' class='mt-1 w-full px-3 py-2 rounded-xl border text-sm'></label>"+
 "<label class='text-xs font-bold'>وسيلة الدفع<select id='finTxMethod' class='mt-1 w-full px-3 py-2 rounded-xl border text-sm'>"+
 "<option>تحويل بنكي</option><option>محفظة رقمية</option><option>مدى Mada</option>"+
 "<option>Apple Pay</option><option>STC Pay</option></select></label>"+
 "<label class='text-xs font-bold'>التاريخ"+
 "<input id='finTxDate' type='date' value='"+fmtDateOnly(new Date())+
 "' class='mt-1 w-full px-3 py-2 rounded-xl border text-sm'></label></div>"+
 "<div class='flex justify-end'><button onclick='addFinanceTx()' class='px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-sm'>حفظ وإضافة للقيد المالي</button></div></div>"+
 // Ledger with entry numbers + reversal
 "<div class='bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-sm space-y-3'>"+
 "<div class='flex flex-wrap items-center justify-between gap-3'>"+
 "<h4 class='font-black'>📒 دفتر القيود والمعاملات المالية</h4>"+
 "<div class='flex flex-wrap gap-2'>"+
 "<input id='finLedgerSearch' oninput='renderFinLedger()' placeholder='بحث في القيود والبيان…' class='px-3 py-2 rounded-xl border text-xs w-52'>"+
 "<select id='finLedgerFilter' onchange='renderFinLedger()' class='px-3 py-2 rounded-xl border text-xs font-bold'>"+
 "<option value='all'>جميع المعاملات</option>"+
 "<option value='income'>الإيرادات فقط</option>"+
 "<option value='expense'>المصروفات والعمولات فقط</option></select></div></div>"+
 "<div id='finLedgerBody'></div>"+
 "<p class='text-xs text-slate-500'>لا حذف قيود أبدًا؛ الخطأ يُصحح بقيد عكسي موثق يبقي الأصل في السجل.</p></div>"+
 // Hisn double-entry accounting
 "<div class='bg-white dark:bg-slate-900 border-2 border-emerald-500/40 rounded-2xl p-5 shadow-sm space-y-4'>"+
 "<div class='flex flex-wrap items-center justify-between gap-3'>"+
 "<div><h4 class='font-black text-lg'>📒 المحاسبة — دفتر اليومية ودفتر الأستاذ</h4>"+
 "<p class='text-sm text-slate-500'>قيد مزدوج متوازن من أحداث حقيقية فقط: اعتماد دفع، إيراد إعلان، مصروف، عمولة، استرداد، قيود يدوية وعكس موثق. لا حذف قيود أبدًا.</p></div>"+
 "<button onclick='exportFinanceExcel()' class='px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs'>تصدير Excel منسق</button></div>"+
 "<div class='flex flex-wrap gap-2 items-center'>"+
 "<input id='acctSearch' oninput='renderAccounting()' placeholder='ابحث برقم القيد أو الفاتورة أو البيان…' class='flex-1 min-w-[200px] px-3 py-2 rounded-xl border text-sm'>"+
 "<label class='text-xs font-bold'>من <input id='acctFrom' type='date' onchange='renderAccounting()' class='px-2 py-2 rounded-xl border text-sm'></label>"+
 "<label class='text-xs font-bold'>إلى <input id='acctTo' type='date' onchange='renderAccounting()' class='px-2 py-2 rounded-xl border text-sm'></label>"+
 "<select id='acctAccountFilter' onchange='renderAccounting()' class='px-3 py-2 rounded-xl border text-sm font-bold'>"+
 "<option value='all'>كل الحسابات</option>"+
 accounts.map(function(a){return"<option>"+esc(a)+"</option>"}).join("")+
 "</select></div>"+
 "<p id='acctSummary' class='text-xs font-black text-emerald-700'></p>"+
 "<div><h5 class='font-black mb-2'>📘 دفتر اليومية</h5><div id='acctJournalBody'></div></div>"+
 "<div class='grid grid-cols-1 lg:grid-cols-2 gap-4'>"+
 "<div><h5 class='font-black mb-2'>📗 دفتر الأستاذ</h5>"+
 "<div class='flex flex-wrap gap-2 items-center mb-2'>"+
 "<select id='acctLedgerAccount' onchange='renderAccounting()' class='px-3 py-2 rounded-xl border text-sm font-bold'>"+
 accounts.map(function(a){return"<option>"+esc(a)+"</option>"}).join("")+
 "</select><span id='acctLedgerBalance' class='text-xs font-black text-cyan-700'></span></div>"+
 "<div id='acctLedgerBody'></div></div>"+
 "<div><h5 class='font-black mb-2'>⚖️ ميزان المراجعة</h5>"+
 table(["الحساب","إجمالي مدين","إجمالي دائن","الرصيد"],
  trialB.rows.map(function(r){
   return"<tr class='border-t'><td class='p-2 font-bold'>"+esc(r.account)+
   "</td><td class='p-2'>"+money(r.debit)+"</td><td class='p-2'>"+money(r.credit)+
   "</td><td class='p-2 font-black'>"+money(r.balance)+"</td></tr>"}),
  "لا قيود محاسبية بعد.")+
 "<p class='text-sm font-black mt-2 "+(trialB.balanced?"text-emerald-700":"text-rose-700")+"'>"+
 (journal.length
  ?(trialB.balanced
    ?"ميزان المراجعة متوازن ✓ — إجمالي المدين "+money(trialB.totalDebit)+
     " = إجمالي الدائن "+money(trialB.totalCredit)
    :"⚠️ ميزان المراجعة غير متوازن بفرق "+
     money(Math.abs(trialB.totalDebit-trialB.totalCredit)))
  :"")+"</p></div></div></div>"+
 // extra KPIs
 "<div class='grid grid-cols-2 lg:grid-cols-4 gap-4'>"+
 kpi("إيراد هذا الشهر",monthRev?money(monthRev):"--",
  "مصروفات الشهر: "+(monthExp?money(monthExp):"--"))+
 kpi("مبالغ بانتظار الاعتماد",pendingAmt?money(pendingAmt):"--",
  pending.length+" طلبًا بانتظار تأكيد التحويل")+
 kpi("طلبات مرفوضة",rejected.length||"--","لا تُحسب في الإيراد")+
 kpi("متوسط قيمة الطلب المعتمد",
  approved.length?money(tt.sub/approved.length):"--",
  "من "+approved.length+" طلبًا معتمدًا")+
 kpi("مشتركون نشطون",activeSubs.length||"--",
  "تجربة: "+trial+" — محظورون: "+blocked+" — الكل: "+subs.length)+
 kpi("إجمالي الضريبة المستخرجة",vatTotal?money(vatTotal):"لا ضريبة",
  fin.tax?"رقم ضريبي مسجل — 15% شاملة تُستخرج":"لا رقم ضريبي = لا ضريبة إطلاقًا")+
 kpi("قيود مالية مسجلة",txs.length||"--","إيراد ومصروف وعمولة وعكس موثق")+
 kpi("صافي كل الفترة",txs.length?money(net):"--","إيراد − مصروفات وعمولات")+
 "</div>"+
 "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm space-y-3'>"+
 "<h3 class='font-bold text-lg'>الفواتير الضريبية المبسطة — عرض وQR وطباعة وتنزيل</h3>"+
 table(["رقم الفاتورة","التاريخ","العميل","الباقة","قبل الضريبة","الضريبة","الإجمالي","إجراء"],
  invRows,
  "لا فواتير بعد؛ تُصدر تلقائيًا برقمها عند اعتماد طلب سداد، وQR يظهر عند وجود رقم ضريبي صحيح فقط.")+
 "</div>"+
 "<div class='grid grid-cols-1 lg:grid-cols-3 gap-4'>"+
 "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm space-y-3'>"+
 "<h3 class='font-bold text-lg'>تقرير شهري</h3>"+
 table(["الشهر","طلبات","إيراد","مصروف","صافي","ضريبة"],monthRows,
  "لا بيانات مالية بعد.")+"</div>"+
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
 "<div><strong>الرقم الضريبي:</strong> <span dir='ltr'>"+
 esc(fin.tax||"-- (لا ضريبة)")+"</span></div>"+
 "<div><strong>السجل التجاري:</strong> <span dir='ltr'>"+esc(fin.cr||"--")+"</span></div>"+
 "<div><strong>العنوان الوطني:</strong> "+esc(fin.address||"--")+"</div>"+
 "<div><strong>آيبان التحويل:</strong> <span dir='ltr'>"+
 esc(fin.iban||"-- لم يُضبط بعد")+"</span></div>"+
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
  var rows=txs.filter(function(t){
   var s=signedAmount(t,tt.byId);
   if(f==="income"&&s<=0)return false;
   if(f==="expense"&&s>=0)return false;
   return!q||(t.id+" "+(TYPE_AR[t.type]||t.type)+" "+t.desc+" "+t.ref)
    .toLowerCase().indexOf(q)>=0});
  var reversedIds={};
  txs.forEach(function(t){if(t.type==="reversal")reversedIds[t.reversalOf]=1});
  host2.innerHTML=rows.length
   ?"<div class='overflow-x-auto'><table class='w-full text-right text-xs'><thead><tr class='text-slate-500 border-b'>"+
    "<th class='py-2.5 px-3'>رقم القيد</th><th class='py-2.5 px-3'>التاريخ</th>"+
    "<th class='py-2.5 px-3'>النوع</th><th class='py-2.5 px-3'>البيان</th>"+
    "<th class='py-2.5 px-3'>وسيلة الدفع</th><th class='py-2.5 px-3'>المبلغ (ر.س)</th>"+
    "<th class='py-2.5 px-3'>المرجع</th><th class='py-2.5 px-3 text-center'>إجراء</th></tr></thead><tbody>"+
    rows.map(function(t){
     var s=signedAmount(t,tt.byId);
     var canReverse=t.type!=="reversal"&&!reversedIds[t.id]&&
      ledger.some(function(e){return e.id===t.id});
     return"<tr class='border-b'><td class='py-2.5 px-3 font-mono' dir='ltr'>"+
      esc(String(t.id).slice(0,14))+"</td><td class='py-2.5 px-3'>"+
      esc(fmtDateOnly(t.date))+"</td><td class='py-2.5 px-3 font-bold'>"+
      esc(TYPE_AR[t.type]||t.type)+
      (reversedIds[t.id]?" <span class='px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-black'>معكوس</span>":"")+
      "</td><td class='py-2.5 px-3'>"+esc(t.desc)+"</td><td class='py-2.5 px-3'>"+
      esc(t.method)+"</td><td class='py-2.5 px-3 font-black "+
      (s>=0?"text-emerald-600":"text-rose-600")+"'>"+(s>=0?"+":"-")+
      money(Math.abs(s))+"</td><td class='py-2.5 px-3' dir='ltr'>"+esc(t.ref)+
      "</td><td class='py-2.5 px-3 text-center'>"+
      (canReverse?"<button onclick=\"reverseFinanceTx('"+esc(t.id)+
       "')\" class='px-2 py-1 rounded-lg bg-amber-500/20 text-amber-700 font-bold'>عكس قيد</button>":"--")+
      "</td></tr>"}).join("")+"</tbody></table></div>"
   :"<p class='text-sm text-slate-500'>لا قيود مطابقة؛ لا قيم وهمية.</p>"};
 window.renderAccounting=function(){
  var q=(el("acctSearch")?el("acctSearch").value:"").trim().toLowerCase();
  var from=el("acctFrom")?el("acctFrom").value:"";
  var to=el("acctTo")?el("acctTo").value:"";
  var acc=el("acctAccountFilter")?el("acctAccountFilter").value:"all";
  var rows=journal.filter(function(l){
   var dk=fmtDateOnly(l.date);
   if(from&&dk<from)return false;
   if(to&&dk>to)return false;
   if(acc!=="all"&&l.account!==acc)return false;
   return!q||(l.entry+" "+l.desc+" "+l.ref+" "+l.account)
    .toLowerCase().indexOf(q)>=0});
  var td=rows.reduce(function(a,l){return a+l.debit},0);
  var tc=rows.reduce(function(a,l){return a+l.credit},0);
  var sum=el("acctSummary");
  if(sum)sum.textContent=journal.length
   ?"قيود اليومية المعروضة: "+rows.length+" سطرًا — مدين "+money(td)+
    " — دائن "+money(tc)+(Math.abs(td-tc)<0.005?" — متوازن ✓":"")
   :"لا قيود محاسبية بعد؛ تُبنى تلقائيًا من الحركات المالية الحقيقية.";
  var jb=el("acctJournalBody");
  if(jb)jb.innerHTML=rows.length
   ?"<div class='overflow-x-auto'><table class='w-full text-right text-xs min-w-[760px]'><thead><tr class='text-slate-500 border-b'>"+
    "<th class='py-2 px-2'>رقم القيد</th><th class='py-2 px-2'>التاريخ</th>"+
    "<th class='py-2 px-2'>البيان</th><th class='py-2 px-2'>الحساب</th>"+
    "<th class='py-2 px-2'>مدين</th><th class='py-2 px-2'>دائن</th>"+
    "<th class='py-2 px-2'>المرجع</th></tr></thead><tbody>"+
    rows.map(function(l){
     return"<tr class='border-b'><td class='py-2 px-2 font-mono' dir='ltr'>"+
      esc(String(l.entry).slice(0,14))+"</td><td class='py-2 px-2'>"+
      esc(fmtDateOnly(l.date))+"</td><td class='py-2 px-2'>"+esc(l.desc)+
      "</td><td class='py-2 px-2 font-bold'>"+esc(l.account)+
      "</td><td class='py-2 px-2'>"+(l.debit?money(l.debit):"--")+
      "</td><td class='py-2 px-2'>"+(l.credit?money(l.credit):"--")+
      "</td><td class='py-2 px-2' dir='ltr'>"+esc(l.ref)+"</td></tr>"}).join("")+
    "</tbody></table></div>"
   :"<p class='text-sm text-slate-500'>لا أسطر يومية مطابقة.</p>";
  var sel=el("acctLedgerAccount"),lb=el("acctLedgerBody"),
      bal=el("acctLedgerBalance");
  if(sel&&lb){
   var account=sel.value,run=0;
   var lrows=journal.filter(function(l){return l.account===account})
    .map(function(l){run+=l.debit-l.credit;
     return{line:l,balance:Math.round(run*100)/100}});
   if(bal)bal.textContent=account
    ?"رصيد «"+account+"»: "+money(run):"";
   lb.innerHTML=lrows.length
    ?"<div class='overflow-x-auto'><table class='w-full text-right text-xs min-w-[520px]'><thead><tr class='text-slate-500 border-b'>"+
     "<th class='py-2 px-2'>القيد</th><th class='py-2 px-2'>التاريخ</th>"+
     "<th class='py-2 px-2'>البيان</th><th class='py-2 px-2'>مدين</th>"+
     "<th class='py-2 px-2'>دائن</th><th class='py-2 px-2'>الرصيد الجاري</th></tr></thead><tbody>"+
     lrows.map(function(r){var l=r.line;
      return"<tr class='border-b'><td class='py-2 px-2 font-mono' dir='ltr'>"+
       esc(String(l.entry).slice(0,14))+"</td><td class='py-2 px-2'>"+
       esc(fmtDateOnly(l.date))+"</td><td class='py-2 px-2'>"+esc(l.desc)+
       "</td><td class='py-2 px-2'>"+(l.debit?money(l.debit):"--")+
       "</td><td class='py-2 px-2'>"+(l.credit?money(l.credit):"--")+
       "</td><td class='py-2 px-2 font-black'>"+money(r.balance)+
       "</td></tr>"}).join("")+"</tbody></table></div>"
    :"<p class='text-sm text-slate-500'>لا حركات لهذا الحساب بعد.</p>"}};
 renderFinLedger();
 renderAccounting();
 // expense category select beside original form
 var expBtn=host.querySelector("button[onclick='addExpense()']");
 if(expBtn&&!el("expCategory")){
  var sel2=document.createElement("select");sel2.id="expCategory";
  sel2.className="px-3 py-2 rounded-lg border text-sm";
  sel2.innerHTML=EXP_CATS.map(function(c){
   return"<option>"+c+"</option>"}).join("");
  expBtn.parentNode.insertBefore(sel2,expBtn)}
};
// exposed for tests
window._finPlus={buildTxs:buildTxs,totals:totals,
 journalLines:journalLines,buildJournal:buildJournal,
 trialBalance:trialBalance,signedAmount:signedAmount};
})();
