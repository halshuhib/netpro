// NetPro v3.28.14 — subscriber services completion (Hussein list + expert adds).
// Honest labels: anything not proven on the modem shows «قيد الإثبات».
(function(){
"use strict";
function B(){return window.NP_BRIDGE||{};}
function npState(){return B().getState?B().getState():null;}
function esc(x){return B().esc?B().esc(x):String(x==null?"":x).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]});}
function toast(m){if(B().toast)return B().toast(m);if(window.showToast)return window.showToast(m);}
function pair(force){return B().pair?B().pair(force):Promise.reject(new Error("الوسيط غير جاهز"));}
function req(path,data,timeout){return B().req?B().req(path,data,timeout):Promise.reject(new Error("الوسيط غير جاهز"));}
function busy(b,lbl){return B().busy?B().busy(b,lbl):function(){};}
function pickFive(nets){return B().pickFive?B().pickFive(nets):(nets&&nets[1])||null;}
function download(name,text,type){if(B().download)return B().download(name,text,type);var a=document.createElement("a");var blob=new Blob([text],{type:type||"text/plain;charset=utf-8"});var url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(function(){URL.revokeObjectURL(url)},1500);}
function recordAction(entry){if(B().recordAction)try{B().recordAction(entry);}catch(e){}}
var DAYS=["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
var CATS=["الأب","الأم","الابن","الابنة","ضيف","أجهزة ذكية"];
function el(id){return document.getElementById(id)}
function card(id,title,sub,body){
 return "<div id='"+id+"' class='bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4'>"+
 "<div><h3 class='text-lg font-bold'>"+title+"</h3><p class='text-sm text-slate-500 dark:text-slate-400'>"+sub+"</p></div>"+body+"</div>";}
function btn(label,onclick,cls){return "<button onclick=\""+onclick+"\" class='px-4 py-2.5 rounded-lg font-bold text-sm "+(cls||"bg-brand-700 hover:bg-brand-800 text-white")+"'>"+label+"</button>"}
function inp(id,label,type,val,extra){return "<label class='text-sm font-bold block'>"+label+
 "<input id='"+id+"' type='"+(type||"text")+"' value='"+esc(val||"")+"' "+(extra||"")+
 " class='mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'></label>"}
function daysHtml(prefix,checked){
 return "<div class='flex flex-wrap gap-2'>"+DAYS.map(function(d,i){
  return "<label class='flex items-center gap-1.5 border rounded-lg px-2.5 py-1.5 text-sm font-bold cursor-pointer'>"+
  "<input type='checkbox' data-"+prefix+"-day='"+i+"'"+((checked||[]).indexOf(i)>=0?" checked":"")+" class='w-4 h-4'>"+d+"</label>"}).join("")+"</div>";}
function readDays(prefix){
 var out=[];document.querySelectorAll("[data-"+prefix+"-day]").forEach(function(c){if(c.checked)out.push(+c.getAttribute("data-"+prefix+"-day"))});
 return out;}
function daysText(days){
 if(!days||!days.length||days.length===7)return "كل أيام الأسبوع";
 return days.map(function(d){return DAYS[d]}).join("، ");}
function svcState(){return (npState()&&npState().serviceState)||{speedLimits:[],siteRules:[],rebootSchedule:{enabled:false,time:"04:00"}}}
function saveRules(patch,msg){
 var body=Object.assign({},svcState(),patch);
 return pair().then(function(){return req("/api/service-rules",body,15000)})
 .then(function(j){if(B().setServiceState)B().setServiceState(j.serviceState);
  recordAction({title:"حفظ قواعد الخدمة",status:"pending",steps:["1) ✓ حُفظت في الوسيط المحلي","2) ⏳ قيد الإثبات على المودم (لن يُدّعى التنفيذ قبل إثباته حيًا)"],detail:msg||j.message});
  toast(msg||j.message);renderPlus();return j})
 .catch(function(e){recordAction({title:"حفظ قواعد الخدمة",status:"error",steps:["1) ✕ تعذر الحفظ في الوسيط"],detail:e.message});toast("تعذر الحفظ: "+e.message)});}
function saveRulesList(rules,msg){
 return pair().then(function(){return req("/api/schedules",{schedules:rules},15000)})
 .then(function(j){
  var st=j.errorCount||(j.revertErrors&&j.revertErrors.length)?"error":(j.appliedCount||(j.reverted&&j.reverted.length)?"verified":"pending");
  var steps=["1) ✓ حُفظت الجدولة في الوسيط المحلي"];
  if(j.appliedCount)steps.push("2) ✓ طُبّقت الآن فعليًا على المودم ("+j.appliedCount+" فترة)");
  if(j.reverted&&j.reverted.length)steps.push("2) ✓ أُعيدت حالة المودم لـ: "+j.reverted.join("، "));
  if(j.errorCount)steps.push("2) ✕ تعذر تطبيق "+j.errorCount+" فترة على المودم");
  if(!j.appliedCount&&!j.errorCount&&!(j.reverted&&j.reverted.length))steps.push("2) ⏳ ستُطبّق تلقائيًا على المودم عند دخول وقتها");
  recordAction({title:"تحديث الجدولة والأوضاع",status:st,steps:steps,detail:j.message||msg||""});
  toast(j.message||msg);return refreshServices(false)})
 .catch(function(e){recordAction({title:"تحديث الجدولة والأوضاع",status:"error",steps:["1) ✕ تعذر حفظ الجدولة في الوسيط"],detail:e.message});toast("تعذر حفظ الجدولة: "+e.message)});}

/* ---------- schedule form: weekly days + kind + group/network targets ---------- */
function enhanceScheduleForm(){
 var sel=el("scheduleTarget");if(!sel||el("scheduleDays"))return;
 var grid=sel.closest(".grid");if(!grid)return;
 var wrap=document.createElement("div");wrap.id="scheduleDays";wrap.className="sm:col-span-2 lg:col-span-4 space-y-3";
 wrap.innerHTML="<div><span class='text-sm font-bold block mb-1.5'>أيام الأسبوع (اتركها كلها مفعلة لليومي)</span>"+
  daysHtml("sched",[0,1,2,3,4,5,6])+"</div>"+
  "<div class='grid grid-cols-1 sm:grid-cols-2 gap-3'>"+
  "<label class='text-sm font-bold block'>نوع الفترة<select id='scheduleKind' class='mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'>"+
  "<option value='custom'>فترة إيقاف عادية</option><option value='study'>مذاكرة</option>"+
  "<option value='exam'>اختبارات</option><option value='sleep'>نوم</option></select></label>"+
  inp("scheduleLabel","اسم الفترة (اختياري)","text","","placeholder='مثال: مذاكرة الابن'")+"</div>"+
  "<p class='text-xs text-slate-500'>الهدف يشمل: كامل الواي فاي، شبكة واحدة، شبكة الضيوف، جهازًا واحدًا، أو مجموعة كاملة (الأب/الأم/الابن/الابنة/ضيف/أجهزة ذكية) بعد تصنيف أجهزتها. التنفيذ على المودم قيد الإثبات حيًا حتى تراه على جهازك.</p>";
 grid.appendChild(wrap);
}
function rebuildTargets(){
 var sel=el("scheduleTarget");if(!sel)return;
 var cur=sel.value,st=npState(),devices=(st&&st.devices)||[];
 var nets=(st&&st.modem&&st.modem.networks)||[];
 sel.innerHTML="<option value='all-wifi'>كامل الواي فاي (كل الشبكات)</option>"+
  nets.map(function(n){return "<option value='net:"+esc((n.indexes||[]).join(","))+"'>شبكة: "+esc(n.ssid)+(n.guest?" (ضيوف)":"")+"</option>"}).join("")+
  "<option value='guest'>شبكة الضيوف</option>"+
  CATS.map(function(c){return "<option value='group:"+esc(c)+"'>مجموعة: "+esc(c)+"</option>"}).join("")+
  devices.map(function(d){return "<option value='"+esc(d.mac)+"'>"+esc(d.name)+" ("+esc(d.mac)+")</option>"}).join("");
 if(cur&&sel.querySelector("option[value='"+cur.replace(/'/g,"")+"']"))sel.value=cur;
}
window.saveSchedule=async function(){if(!['parental-schedule','wifi-schedule','weekly-schedule'].some(function(id){return serviceAccess(id).allowed})){guardService('parental-schedule');return;}
 var target=el("scheduleTarget").value,from=el("scheduleFrom").value,to=el("scheduleTo").value;
 if(!from||!to||from===to){toast("حدد فترة إيقاف صحيحة من ساعة إلى ساعة مختلفة");return}
 var days=readDays("sched");
 if(!days.length){toast("اختر يومًا واحدًا على الأقل من أيام الأسبوع");return}
 var kind=el("scheduleKind")?el("scheduleKind").value:"custom";
 var label=(el("scheduleLabel")&&el("scheduleLabel").value.trim())||
  ({study:"فترة مذاكرة",exam:"فترة اختبارات",sleep:"فترة نوم"}[kind]||"فترة إيقاف");
 var rule={id:Date.now().toString(36),label:label,kind:kind,days:days,from:from,to:to,enabled:true,
  target:"device",mac:"",category:"",indexes:[]};
 if(target==="all-wifi"||target==="guest")rule.target=target;
 else if(target.indexOf("group:")===0){rule.target="group";rule.category=target.slice(6);label=label+" — مجموعة "+rule.category;rule.label=label;}
 else if(target.indexOf("net:")===0){rule.target="network";rule.indexes=target.slice(4).split(",").filter(Boolean);}
 else rule.mac=target;
 if(target==="all-wifi"&&!await netproConfirm("جدولة إيقاف كامل الواي فاي",
  "ستنقطع كل الأجهزة اللاسلكية في الفترة ("+daysText(days)+" "+from+"–"+to+")، ويفضل أن يكون كمبيوتر الوسيط موصولًا بسلك حتى يعيد التشغيل في نهاية الفترة.",
  "حفظ الجدولة",true))return;
 var rules=((npState()&&npState().schedules)||[]).slice();rules.push(rule);
 saveRulesList(rules,"حُفظت الجدولة: "+label+" — "+daysText(days)+" من "+from+" إلى "+to+". التنفيذ على المودم قيد الإثبات حتى تراه فعليًا.");};
window.renderSchedules=function(){
 var host=el("scheduleList");
 if(!host){var cardEl=el("scheduleTarget");if(!cardEl)return;
  host=document.createElement("div");host.id="scheduleList";host.className="mt-4 space-y-2 text-sm";
  var parent=cardEl.closest(".bg-white,.dark\\:bg-slate-900");if(parent)parent.appendChild(host);}
 var rules=(npState()&&npState().schedules)||[];
 host.innerHTML=rules.length?rules.map(function(r,i){if(r.archived)return "<div class='flex flex-wrap items-center justify-between gap-2 border border-dashed rounded-lg p-3 opacity-70'><span>مؤرشفة: <strong>"+esc(r.label||"فترة إيقاف")+"</strong> — "+esc(r.from)+" إلى "+esc(r.to)+"</span><button onclick='restoreSchedule("+i+")' class='px-3 py-1 rounded bg-emerald-600 text-white text-xs font-bold'>استعادة الفترة</button></div>";
  var who=r.target==="all-wifi"?"كامل الواي فاي":r.target==="guest"?"شبكة الضيوف":
   r.target==="group"?"مجموعة "+(r.category||"--"):r.target==="network"?"شبكة واحدة":(r.mac||"--");
  return "<div class='flex flex-wrap items-center justify-between gap-2 border rounded-lg p-3'><span><strong>"+esc(r.label||"فترة إيقاف")+"</strong> "+
  esc(who)+" — "+esc(daysText(r.days))+" — "+esc(r.from)+" إلى "+esc(r.to)+" — "+esc(r.status||"محفوظة")+
  (r.error?" ("+esc(r.error)+")":"")+"</span>"+
  "<span class='flex gap-2'><button onclick='toggleSchedule("+i+")' class='px-3 py-1 rounded border text-xs font-bold'>"+
  (r.enabled===false?"تفعيل الفترة":"إيقاف الفترة")+"</button>"+
  "<button onclick='deleteSchedule("+i+")' class='px-3 py-1 rounded bg-red-600 text-white text-xs font-bold'>أرشفة الفترة</button></span></div>";
 }).join(""):"<p class='text-slate-500'>لا فترات جدولة محفوظة بعد.</p>";};
window.toggleSchedule=function(i){if(!['parental-schedule','wifi-schedule','weekly-schedule'].some(function(id){return serviceAccess(id).allowed})){guardService('parental-schedule');return;}
 var rules=((npState()&&npState().schedules)||[]).slice();if(!rules[i])return;
 rules[i]=Object.assign({},rules[i],{enabled:rules[i].enabled===false,lastApplied:""});
 saveRulesList(rules,rules[i].enabled?"فُعّلت فترة الجدولة":"أُوقفت فترة الجدولة مؤقتًا دون حذفها");};

/* ---------- prayer times ---------- */
var PRAYERS=[["الفجر","04:30"],["الظهر","12:00"],["العصر","15:15"],["المغرب","17:45"],["العشاء","19:15"]];
window.savePrayerRules=async function(){if(!guardService('prayer-study'))return;
 var dur=Math.max(5,Math.min(120,+el("prayerDur").value||20));
 var target=el("prayerTarget").value;
 var rules=((npState()&&npState().schedules)||[]).filter(function(r){return r.kind!=="prayer"});
 PRAYERS.forEach(function(p,i){
  var t=el("prayer"+i)&&el("prayer"+i).value;if(!t||!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))return;
  var end=new Date("2000-01-01T"+t+":00");if(isNaN(end))return;end.setMinutes(end.getMinutes()+dur);
  var to=String(end.getHours()).padStart(2,"0")+":"+String(end.getMinutes()).padStart(2,"0");
  var rule={id:"prayer"+i,label:"إيقاف وقت صلاة "+p[0],kind:"prayer",days:[0,1,2,3,4,5,6],
   from:t,to:to,enabled:true,target:"device",mac:"",category:"",indexes:[]};
  if(target==="all-wifi"||target==="guest")rule.target=target;
  else if(target.indexOf("group:")===0){rule.target="group";rule.category=target.slice(6);}
  else if(target.indexOf("net:")===0){rule.target="network";rule.indexes=target.slice(4).split(",").filter(Boolean);}
  else rule.mac=target;
  rules.push(rule);});
 if(!await netproConfirm("حظر أوقات الصلوات الخمس",
  "سيُوقف الهدف المختار "+dur+" دقيقة من كل صلاة بالمواقيت التي ضبطتها أنت. المواقيت قابلة للتعديل هنا لأنها تختلف بالمدينة والموسم. متابعة الحفظ؟",
  "حفظ مواقيت الصلوات"))return;
 saveRulesList(rules,"حُفظت فترات الصلوات الخمس ("+dur+" دقيقة لكل صلاة) بالمواقيت التي ضبطتها.");};
window.clearPrayerRules=async function(){if(!guardService('prayer-study'))return;
 if(!await netproConfirm("أرشفة فترات الصلوات","أرشفة فترات إيقاف الصلوات الخمس؟ تتوقف وتبقى محفوظة للاستعادة من قائمة الجدولة.","أرشفة الفترات",true))return;
 saveRulesList(((npState()&&npState().schedules)||[]).map(function(r){
  return r.kind==="prayer"?Object.assign({},r,{archived:true,enabled:false,lastApplied:""}):r;}),
  "أُرشفت فترات الصلوات ولم تُحذف؛ بقية الجدولة كما هي.");};

/* ---------- ready modes ---------- */
window.applyMode=async function(mode){if(!guardService('ready-modes'))return;
 var presets={
  sleep:{label:"وضع النوم",kind:"sleep",from:"23:00",to:"06:00",target:"all-wifi"},
  study:{label:"وضع المذاكرة",kind:"study",from:"16:00",to:"18:00",target:"group",category:"الابن"},
  work:{label:"وضع العمل",kind:"custom",from:"08:00",to:"14:00",target:"guest"},
  guest:{label:"وضع الضيوف",kind:"custom",from:"",to:"",target:"guest"}};
 var p=presets[mode];if(!p)return;
 if(mode==="guest"){
  if(!await netproConfirm("وضع الضيوف","تشغيل شبكة الضيوف على المودم الآن؟ الزر المعاكس في شاشة الواي فاي يوقفها.","تشغيل الضيوف"))return;
  pair().then(function(){return req("/api/apply",{action:"guest.update",enabled:true,confirmed:true},25000)})
  .then(function(j){toast(j.message);return refreshServices(false)})
  .catch(function(e){toast("تعذر تشغيل الضيوف: "+e.message+" — قيد الإثبات على مودمك")});return;}
 if(!await netproConfirm(p.label,"إضافة "+p.label+" كفترة جدولة يومية "+p.from+"–"+p.to+"؟ يمكنك تعديلها أو حذفها من قائمة الجدولة بعدها.","تفعيل الوضع"))return;
 var rules=((npState()&&npState().schedules)||[]).slice();
 rules.push({id:Date.now().toString(36),label:p.label,kind:p.kind,days:[0,1,2,3,4,5,6],
  from:p.from,to:p.to,enabled:true,target:p.target,mac:"",category:p.category||"",indexes:[]});
 saveRulesList(rules,"فُعّل "+p.label+" كجدولة يومية "+p.from+"–"+p.to+"؛ عدّل أوقاته من الجدولة متى شئت.");};

/* ---------- groups ---------- */
window.groupAction=async function(cat,blocked){if(!guardService('device-groups'))return;
 var macs=((npState()&&npState().devices)||[]).filter(function(d){return d.category===cat}).map(function(d){return d.mac});
 if(!macs.length){toast("لا أجهزة مصنفة في مجموعة «"+cat+"» بعد؛ صنّفها من جدول الأجهزة أولًا");return}
 if(!await netproConfirm((blocked?"حظر":"فك حظر")+" مجموعة "+cat,
  (blocked?"حظر":"فك حظر")+" كل أجهزة مجموعة «"+cat+"» ("+macs.length+" جهاز)؟ يُطبق على شبكة كل جهاز فقط، وقد يعيد المودم تشغيل الواي فاي ثواني مع كل جهاز ثم يعود ويعيد NetPro الربط تلقائيًا دون تدخلك.",
  blocked?"حظر المجموعة":"فك حظر المجموعة",blocked))return;
 var done=0,fails=[];
 for(var i=0;i<macs.length;i++){
  try{await pair();await req("/api/apply",{action:blocked?"device.block":"device.unblock",mac:macs[i],confirmed:true},120000);done++;}
  catch(e){fails.push(macs[i]);}}
 toast(done?("نُفذ على "+done+" من "+macs.length+" جهاز في مجموعة "+cat+(fails.length?"؛ تعذر: "+fails.join("، "):""))
  :"تعذر التنفيذ على أجهزة مجموعة "+cat+"؛ الحظر قيد الإثبات على مودمك");
 recordAction({title:(blocked?"حظر":"فك حظر")+" مجموعة "+cat,status:done?(fails.length?"pending":"verified"):"error",
  steps:["1) ✓ أُرسل الطلب لـ "+macs.length+" جهاز","2) نجح: "+done+" — تعذر: "+fails.length],
  detail:fails.length?("أجهزة تعذر تنفيذها: "+fails.join("، ")):""});
 refreshServices(false).catch(function(){});};

/* ---------- speed limit + site rules (saved, honestly unproven) ---------- */
window.saveSpeedLimit=function(){if(!guardService('device-speed-limit'))return;
 var mac=el("slDevice").value,down=+el("slDown").value||0,up=+el("slUp").value||0;
 if(!mac){toast("اختر جهازًا حقيقيًا من القائمة");return}
 if(down<=0&&up<=0){toast("أدخل حد تنزيل أو رفع أكبر من صفر");return}
 var dev=((npState()&&npState().devices)||[]).filter(function(d){return d.mac===mac})[0];
 var list=(svcState().speedLimits||[]).filter(function(r){return r.mac!==mac});
 list.push({mac:mac,name:dev?dev.name:mac,downMbps:down,upMbps:up});
 saveRules({speedLimits:list},"حُفظ حد سرعة "+(dev?dev.name:mac)+": تنزيل "+down+" / رفع "+up+" Mbps — قيد الإثبات على المودم، لن يُدّعى تطبيقه قبل إثباته حيًا.");};
window.deleteSpeedLimit=function(mac){if(!guardService('device-speed-limit'))return;
 saveRules({speedLimits:(svcState().speedLimits||[]).map(function(r){
  return r.mac===mac?Object.assign({},r,{archived:true}):r;})},
  "أُرشف حد سرعة الجهاز ولم يُحذف؛ يمكنك استعادته");};
window.restoreSpeedLimit=function(mac){if(!guardService('device-speed-limit'))return;
 saveRules({speedLimits:(svcState().speedLimits||[]).map(function(r){
  return r.mac===mac?Object.assign({},r,{archived:false}):r;})},
  "استُعيد حد سرعة الجهاز من الأرشيف");};
window.saveSiteRule=function(){if(!['dns-sites','site-time-block'].some(function(id){return serviceAccess(id).allowed})){guardService('dns-sites');return;}
 var site=el("siteName").value.trim().toLowerCase().replace(/^https?:\/\//,"").replace(/\/.*$/,"").replace(/:\d+$/,"");
 var from=el("siteFrom").value,to=el("siteTo").value,cat=el("siteGroup").value;
 var days=readDays("site");
 if(!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(site)){toast("أدخل اسم موقع صحيحًا مثل youtube.com");return}
 if(!from||!to||from===to){toast("حدد فترة حظر الموقع من ساعة إلى ساعة مختلفة");return}
 if(!days.length){toast("اختر يومًا واحدًا على الأقل من أيام الأسبوع");return}
 var list=(svcState().siteRules||[]).slice();
 list.push({site:site,target:"group",category:cat,mac:"",from:from,to:to,days:days});
 saveRules({siteRules:list},"حُفظت قاعدة حظر "+site+" على مجموعة "+cat+" من "+from+" إلى "+to+" — قيد الإثبات على المودم.");};
window.deleteSiteRule=function(i){if(!['dns-sites','site-time-block'].some(function(id){return serviceAccess(id).allowed})){guardService('dns-sites');return;}
 var list=(svcState().siteRules||[]).map(function(r,j){
  return j===i?Object.assign({},r,{archived:true}):r;});
 saveRules({siteRules:list},"أُرشفت قاعدة حظر الموقع ولم تُحذف؛ يمكنك استعادتها");};
window.restoreSiteRule=function(i){if(!['dns-sites','site-time-block'].some(function(id){return serviceAccess(id).allowed})){guardService('dns-sites');return;}
 var list=(svcState().siteRules||[]).map(function(r,j){
  return j===i?Object.assign({},r,{archived:false}):r;});
 saveRules({siteRules:list},"استُعيدت قاعدة حظر الموقع من الأرشيف");};

/* ---------- reboot ---------- */
window.rebootModemNow=async function(btn){if(!guardService('modem-reboot'))return;
 if(!await netproConfirm("إعادة تشغيل المودم الآن",
  "سيعيد المودم تشغيله وينقطع الإنترنت عن كل الأجهزة دقائق ثم يعود، ويعيد الوسيط الربط تلقائيًا. متابعة؟",
  "إعادة التشغيل الآن",true))return;
 var done=busy(btn,"جارٍ إرسال إعادة التشغيل…");
 pair().then(function(){return req("/api/apply",{action:"modem.reboot",confirmed:true},30000)})
 .then(function(j){recordAction({title:"إعادة تشغيل المودم",status:"pending",steps:["1) ✓ أُرسل أمر إعادة التشغيل للمودم","2) ⏳ سينقطع الاتصال دقائق ثم يعود ويعيد الوسيط الربط"],detail:j.message});toast(j.message)})
 .catch(function(e){recordAction({title:"إعادة تشغيل المودم",status:"error",steps:["1) ✕ تعذر إرسال الأمر للمودم"],detail:e.message});toast("تعذر إعادة التشغيل: "+e.message)}).finally(done);};
window.saveRebootSchedule=function(){if(!guardService('modem-reboot'))return;
 var on=el("rebootDailyOn").checked,t=el("rebootDailyTime").value||"04:00";
 saveRules({rebootSchedule:{enabled:on,time:t}},
  on?"فُعّلت إعادة تشغيل المودم يوميًا الساعة "+t+" ما دام الوسيط يعمل والمودم مربوطًا — قيد الإثبات حيًا"
    :"أُوقفت إعادة التشغيل اليومية المجدولة");};

/* ---------- wifi passwords + guest toggle ---------- */
function netByKind(kind){
 var nets=((npState()&&npState().modem&&npState().modem.networks)||[]).filter(function(n){return !n.guest});
 if(kind==="24")return nets[0]||null;
 return (typeof pickFive==="function"?pickFive(nets):nets[1])||null;}
window.saveWifiPassword=async function(kind){if(!guardService('wifi-passwords'))return;
 var net=netByKind(kind);var pwd=el(kind==="24"?"wifi24Pwd":"wifi5Pwd").value;
 if(!net){toast("اربط المودم أولًا؛ لم تظهر الشبكة من المودم");return}
 if(pwd.length<8||pwd.length>63){toast("كلمة مرور الشبكة من 8 إلى 63 حرفًا");return}
 if(!await netproConfirm("تغيير كلمة مرور شبكة "+net.ssid,
  "تغيير كلمة مرور «"+net.ssid+"» على المودم؟ ستنقطع أجهزتها وتحتاج إدخال الكلمة الجديدة. احفظها عندك أولًا.",
  "تغيير كلمة المرور",true))return;
 pair().then(function(){return req("/api/apply",{action:"network.update",indexes:net.indexes,password:pwd,confirmed:true},25000)})
 .then(function(){el(kind==="24"?"wifi24Pwd":"wifi5Pwd").value="";
  recordAction({title:"تغيير كلمة مرور "+net.ssid,status:"verified",steps:["1) ✓ أُرسلت كلمة المرور الجديدة للمودم","2) ✓ تُحقق من المودم (أعد توصيل الأجهزة بالكلمة الجديدة)"]});
  toast("غُيّرت كلمة مرور «"+net.ssid+"» على المودم؛ أعد توصيل أجهزتها بالكلمة الجديدة. قيد الإثبات حتى تراها متصلة بها.");
  return refreshServices(false);})
 .catch(function(e){recordAction({title:"تغيير كلمة مرور "+net.ssid,status:"error",steps:["1) ✕ لم تتغير كلمة المرور على المودم"],detail:e.message});toast("تعذر تغيير كلمة المرور: "+e.message)});};
window.toggleGuestNet=async function(btn){if(!guardService('guest-qr'))return;
 var guest=((npState()&&npState().modem&&npState().modem.networks)||[]).filter(function(n){return n.guest})[0];
 if(!guest){toast("اربط المودم أولًا؛ لم تظهر شبكة ضيوف منه");return}
 var target=!guest.enabled;
 if(!await netproConfirm((target?"تشغيل":"إيقاف")+" شبكة الضيوف",
  (target?"تشغيل":"إيقاف")+" شبكة الضيوف «"+guest.ssid+"» على المودم فعليًا؟ الزر المعاكس يعيدها.",
  target?"تشغيل الضيوف":"إيقاف الضيوف",!target))return;
 var done=busy(btn,"جارٍ التنفيذ على المودم…");
 pair().then(function(){return req("/api/apply",{action:"guest.update",enabled:target,confirmed:true},25000)})
 .then(function(j){recordAction({title:(target?"تشغيل":"إيقاف")+" شبكة الضيوف",status:"verified",steps:["1) ✓ أُرسل الأمر للمودم","2) ✓ تُحقق بالقراءة الراجعة"],detail:j.message});toast(j.message);return refreshServices(false);})
 .catch(function(e){recordAction({title:(target?"تشغيل":"إيقاف")+" شبكة الضيوف",status:"error",steps:["1) ✕ تعذر تغيير شبكة الضيوف"],detail:e.message});toast("تعذر تغيير شبكة الضيوف: "+e.message)}).finally(done);};

/* ---------- backup restore ---------- */
window.restoreBackup=function(input){if(!guardService('backup-restore'))return;
 var file=input.files&&input.files[0];if(!file)return;
 if(file.size>5*1024*1024){toast("حجم ملف النسخة الاحتياطية يتجاوز الحد المسموح (5 ميجابايت)");input.value="";return}
 file.text().then(async function(text){
  var backup;try{backup=JSON.parse(text)}catch(e){toast("الملف ليس نسخة احتياطية صالحة");return}
  if(!await netproConfirm("استعادة نسخة احتياطية",
   "استعادة تسميات الأجهزة والجدولة والقواعد من «"+file.name+"»؟ ستحل محل الحالية في الوسيط. إعدادات المودم نفسه لا تُستعاد لأن النسخة بلا كلمات مرور.",
   "استعادة النسخة",true))return;
  pair().then(function(){return req("/api/restore",{backup:backup,confirmed:true},20000)})
  .then(function(j){toast(j.message);return refreshServices(false);})
  .catch(function(e){toast("تعذرت الاستعادة: "+e.message)});});
 input.value="";};

/* ---------- alerts (filtered + browser notifications), reports (weekly + screen time), security (score), coverage ---------- */
var _alertsFilter="all";
window.setAlertsFilter=function(f){
 _alertsFilter=f||"all";
 document.querySelectorAll("[data-alert-filter]").forEach(function(b){
  var on=b.dataset.alertFilter===_alertsFilter;
  b.className="px-3 py-1 rounded-full text-xs font-bold border "+(on?"bg-brand-700 text-white border-brand-700":"border-slate-300 dark:border-slate-700");});
 var al=el("alertsList");if(al)al.innerHTML=alertsHtml();};
window.toggleBrowserNotify=function(){
 if(!("Notification" in window)){toast("متصفحك لا يدعم إشعارات سطح المكتب");return}
 if(Notification.permission==="granted"){toast("إشعارات المتصفح مفعلة بالفعل ✓");return}
 Notification.requestPermission().then(function(p){
  toast(p==="granted"?"فُعّلت إشعارات المتصفح للتنبيهات الجديدة ✓":"لم تُمنح صلاحية الإشعارات");
  var b=el("browserNotifyBtn");if(b)b.textContent=p==="granted"?"إشعارات المتصفح مفعلة ✓":"تفعيل إشعارات المتصفح";});};
window.checkAlertsNow=function(btn){if(!['new-device-alert','outage-alert'].some(function(id){return serviceAccess(id).allowed})){guardService('new-device-alert');return;}
 var done=busy(btn,"جارٍ الفحص…");
 pair().then(function(){return req("/api/alerts/check",{},20000)})
 .then(function(j){
  var newA=j.newAlerts||[];
  if(newA.length&&"Notification" in window&&Notification.permission==="granted"){
   try{new Notification("NetPro — تنبيه شبكة",{body:newA.map(function(a){return a.title}).join("، ")})}catch(e){}}
  toast(newA.length?("تنبيهات جديدة: "+newA.map(function(a){return a.title}).join("، "))
   :"لا تنبيهات جديدة؛ الإنترنت "+(j.internet?"يعمل":"منقطع")+" والأجهزة المعروفة "+(j.deviceMacs||[]).length);
  return refreshServices(false);})
 .catch(function(e){toast("تعذر فحص التنبيهات: "+e.message)}).finally(done);};
function alertsHtml(){
 var all=((npState()&&npState().dashboard&&npState().dashboard.alerts)||[]).slice().reverse();
 var list=_alertsFilter==="all"?all:all.filter(function(a){
  if(_alertsFilter==="outage")return a.kind==="outage"||a.kind==="back";
  return a.kind===_alertsFilter;});
 var counts={all:all.length,newDev:all.filter(function(a){return a.kind==="new-device"}).length,
  outage:all.filter(function(a){return a.kind==="outage"||a.kind==="back"}).length,
  reboot:all.filter(function(a){return a.kind==="reboot"}).length};
 var bar="<div class='text-xs text-slate-500 mb-2'>الإجمالي: "+counts.all+" — أجهزة جديدة: "+counts.newDev+" — انقطاع/عودة: "+counts.outage+" — إعادة تشغيل: "+counts.reboot+"</div>";
 if(!list.length)return bar+"<p class='text-sm text-slate-500'>لا تنبيهات مطابقة لهذا التصنيف بعد. الوسيط يراقب كل دقيقة تلقائيًا.</p>";
 return bar+list.slice(0,25).map(function(a){
  var badge=a.kind==="outage"?"bg-red-100 text-red-800":a.kind==="back"?"bg-emerald-100 text-emerald-800":a.kind==="new-device"?"bg-sky-100 text-sky-800":"bg-amber-100 text-amber-800";
  return "<div class='flex flex-wrap justify-between items-center gap-2 border-b border-slate-100 dark:border-slate-800 py-2 text-sm'>"+
  "<span><span class='px-2 py-0.5 rounded-full text-[11px] font-bold ml-1 "+badge+"'>"+esc(a.title||"تنبيه")+"</span> "+esc(a.detail||"")+"</span><span class='text-slate-500 text-xs' dir='ltr'>"+esc(a.at||"")+"</span></div>";}).join("");}
function parseAnyDate(v){if(!v)return NaN;var t=new Date(v).getTime();return isNaN(t)?NaN:t;}
function fmtMins(m){m=Math.max(0,Math.round(+m||0));var h=Math.floor(m/60),mm=m%60;return h?(h+" س "+mm+" د"):(mm+" د");}
function computePresenceStats(){
 var pres=(npState()&&npState().dashboard&&npState().dashboard.presence)||{};
 var now=new Date(),todayStr=now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0");
 var days7=[];for(var i=0;i<7;i++){var d=new Date(now.getTime()-i*864e5);
  days7.push(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"));}
 var byMac={};
 var devMap={};((npState()&&npState().devices)||[]).forEach(function(d){devMap[d.mac]=d;});
 var names=(svcState().deviceNames)||{};
 days7.forEach(function(dk){
  var day=pres[dk];if(!day||typeof day!=="object")return;
  Object.keys(day).forEach(function(mac){
   var m=Math.max(0,+day[mac]||0);
   if(!byMac[mac]){var dv=devMap[mac]||{},nm=names[mac]||{};
    byMac[mac]={mac:mac,name:nm.name||dv.name||mac,category:nm.category||dv.category||"غير مصنف",today:0,week:0};}
   byMac[mac].week+=m;if(dk===todayStr)byMac[mac].today+=m;});});
 var rows=Object.keys(byMac).map(function(k){return byMac[k]}).sort(function(a,b){return b.week-a.week});
 var byGroup={};rows.forEach(function(r){byGroup[r.category]=byGroup[r.category]||{today:0,week:0,devices:0};
  byGroup[r.category].today+=r.today;byGroup[r.category].week+=r.week;byGroup[r.category].devices++;});
 return {rows:rows,byGroup:byGroup,today:todayStr};}
window.renderScreenReport=function(){
 var host=el("screenReportOut");if(!host)return;
 var st=computePresenceStats();
 if(!st.rows.length){
  host.innerHTML="<p class='text-sm text-slate-500'>لم تُسجّل دقائق حضور بعد. بمجرد تشغيل الوسيط المحلي، يحسب كل دقيقة يظهر فيها كل جهاز فعليًا على الشبكة (اليوم وآخر 7 أيام) دون أي تقديرات وهمية.</p>";return;}
 var maxW=Math.max.apply(null,st.rows.map(function(r){return r.week}).concat([1]));
 var gHtml=Object.keys(st.byGroup).map(function(g){var x=st.byGroup[g];
  return "<div class='border rounded-xl p-3 text-center'><div class='text-xs font-bold text-slate-500'>"+esc(g)+" ("+x.devices+")</div><div class='text-lg font-black'>"+fmtMins(x.week)+"</div><div class='text-xs text-slate-500'>اليوم: "+fmtMins(x.today)+"</div></div>"}).join("");
 var rHtml=st.rows.map(function(r){
  var pct=Math.min(100,Math.round(r.week/maxW*100));
  return "<div class='py-2 border-b border-slate-100 dark:border-slate-800 space-y-1'><div class='flex flex-wrap justify-between gap-2 text-sm'><span><strong>"+esc(r.name)+"</strong> <small class='text-slate-500'>("+esc(r.category)+")</small></span><span class='font-bold'>اليوم "+fmtMins(r.today)+" • الأسبوع "+fmtMins(r.week)+"</span></div><div class='w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden'><div class='h-full bg-brand-700 rounded-full' style='width:"+pct+"%'></div></div></div>"}).join("");
 host.innerHTML="<div class='grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4'>"+gHtml+"</div>"+rHtml+
  "<p class='text-xs text-slate-500 mt-3'>هذه أوقات الاتصال المرصودة فعليًا أثناء عمل الوسيط المحلي (بالدقائق). لا نختلق أوقاتًا سابقة أو استهلاكًا غير متاح من المودم.</p>";};
window.exportScreenReportCsv=function(){if(!guardService('screen-report'))return;
 var st=computePresenceStats();if(!st.rows.length){toast("لا بيانات حضور لتصديرها بعد");return}
 var escCsv=function(v){var s=String(v==null?"":v);if(typeof v!=="number"&&/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 var rows=[["الجهاز","MAC","المجموعة","دقائق اليوم","دقائق آخر 7 أيام"]].concat(st.rows.map(function(r){return [r.name,r.mac,r.category,r.today,r.week]}));
 download("netpro-screen-time.csv","\ufeff"+rows.map(function(r){return r.map(escCsv).join(",")}).join("\n"),"text/csv;charset=utf-8");
 toast("نُزّل تقرير وقت الشاشة/الاتصال CSV");};
function buildWeeklySummary(){
 var hist=[];try{hist=JSON.parse(localStorage.getItem("netpro-speed-history-v1")||"[]")}catch(e){}
 var agentHist=(npState()&&npState().dashboard&&npState().dashboard.speedHistory)||[];
 var seen={};
 hist=hist.concat(agentHist).filter(function(r){if(!r)return false;var k=(r.isoAt||r.at||"")+"|"+r.down+"|"+r.up;if(seen[k])return false;seen[k]=1;return true;});
 var week=hist.filter(function(r){var t=parseAnyDate(r.isoAt||r.at);return !isNaN(t)&&Date.now()-t<7*864e5});
 var alerts=((npState()&&npState().dashboard&&npState().dashboard.alerts)||[])
  .filter(function(a){var t=parseAnyDate(a.at);return !isNaN(t)&&Date.now()-t<7*864e5});
 var devices=(npState()&&npState().devices)||[],pres=computePresenceStats();
 var avg=function(k){return week.length?Math.round(week.reduce(function(n,r){return n+(+r[k]||0)},0)/week.length*10)/10:null};
 var maxDown=week.length?Math.max.apply(null,week.map(function(r){return +r.down||0})):null;
 return {week:week,alerts:alerts,devices:devices,pres:pres,avgDown:avg("down"),avgUp:avg("up"),avgPing:avg("ping"),maxDown:maxDown};}
function buildWeeklyLines(){
 var s=buildWeeklySummary();
 var topDev=s.pres.rows[0]?(s.pres.rows[0].name+" ("+fmtMins(s.pres.rows[0].week)+")"):"--";
 return ["تقرير NetPro الأسبوعي — "+new Date().toLocaleString("ar-SA-u-nu-latn"),
  "قياسات سرعة هذا الأسبوع: "+s.week.length+(s.week.length?" — متوسط تنزيل "+s.avgDown+" / رفع "+s.avgUp+" Mbps (ذروة "+s.maxDown+" Mbps) / استجابة "+s.avgPing+" ms":" (شغّل فحص السرعة ليبدأ التقرير)"),
  "أجهزة ظاهرة الآن: "+s.devices.length+" — محظورة: "+s.devices.filter(function(d){return d.blocked}).length,
  "أكثر جهاز ظهورًا (مرصودًا): "+topDev,
  "تنبيهات الأسبوع: "+s.alerts.length+" (جديد: "+s.alerts.filter(function(a){return a.kind==="new-device"}).length+
   "، انقطاع: "+s.alerts.filter(function(a){return a.kind==="outage"}).length+
   "، عودة: "+s.alerts.filter(function(a){return a.kind==="back"}).length+")",
  "فترات جدولة محفوظة: "+(((npState()&&npState().schedules)||[]).length),
  "ملاحظة صادقة: استهلاك البيانات بالجيجابايت لكل جهاز لا يعرضه المودم بعد، فيظهر -- لا أرقامًا وهمية."];}
window.previewWeeklyReport=function(){
 var host=el("weeklyReportOut");if(!host)return;
 host.innerHTML=buildWeeklyLines().map(function(l){return "<div class='py-1 border-b border-slate-100 dark:border-slate-800 last:border-0'>"+esc(l)+"</div>"}).join("");};
window.checkWifiPwdField=function(inpId,outId){
 var i=el(inpId),o=el(outId);if(!i||!o)return;var v=i.value;
 if(!v){o.textContent="8 إلى 63 حرفًا";return;}
 var sc=0;if(v.length>=8)sc++;if(v.length>=12)sc++;if(/[a-z]/.test(v)&&/[A-Z]/.test(v))sc++;if(/\d/.test(v))sc++;if(/[^A-Za-z0-9]/.test(v))sc++;
 if(/^(123|password|admin|qwerty)/i.test(v))sc=Math.min(sc,1);
 o.textContent="القوة: "+["ضعيفة جدًا","ضعيفة","متوسطة","جيدة","قوية","قوية جدًا"][sc]+" ("+v.length+"/63 حرفًا)";};
window.weeklyReport=function(){if(!['screen-report','weekly-report'].some(function(id){return serviceAccess(id).allowed})){guardService('weekly-report');return;}
 var s=buildWeeklySummary();
 var topDev=s.pres.rows[0]?(s.pres.rows[0].name+" ("+fmtMins(s.pres.rows[0].week)+")"):"--";
 var lines=["تقرير NetPro الأسبوعي — "+new Date().toLocaleString("ar-SA-u-nu-latn"),
  "قياسات سرعة هذا الأسبوع: "+s.week.length+(s.week.length?" — متوسط تنزيل "+s.avgDown+" / رفع "+s.avgUp+" Mbps (ذروة "+s.maxDown+" Mbps) / استجابة "+s.avgPing+" ms":" (شغّل فحص السرعة ليبدأ التقرير)"),
  "أجهزة ظاهرة الآن: "+s.devices.length+" — محظورة: "+s.devices.filter(function(d){return d.blocked}).length,
  "أكثر جهاز ظهورًا (مرصودًا): "+topDev,
  "تنبيهات الأسبوع: "+s.alerts.length+" (جديد: "+s.alerts.filter(function(a){return a.kind==="new-device"}).length+
   "، انقطاع: "+s.alerts.filter(function(a){return a.kind==="outage"}).length+
   "، عودة: "+s.alerts.filter(function(a){return a.kind==="back"}).length+")",
  "فترات جدولة محفوظة: "+(((npState()&&npState().schedules)||[]).length),
  "ملاحظة صادقة: استهلاك البيانات بالجيجابايت لكل جهاز لا يعرضه المودم بعد، فيظهر -- لا أرقامًا وهمية."];
 var host=el("weeklyReportOut");
 if(host)host.innerHTML=lines.map(function(l){return "<div class='py-1'>"+esc(l)+"</div>"}).join("");
 download("netpro-weekly-report.txt",lines.join("\n"));
 toast("وُلّد التقرير الأسبوعي من بياناتك الحقيقية ونُزّل");};
window.weeklyReportCsv=function(){if(!guardService('weekly-report'))return;
 var s=buildWeeklySummary();
 var escCsv=function(v){var x=String(v==null?"":v);if(typeof v!=="number"&&/^[=+\-@\t\r]/.test(x))x="'"+x;return '"'+x.replace(/"/g,'""')+'"'};
 var rows=[["البند","القيمة"],
  ["قياسات السرعة (7 أيام)",s.week.length],
  ["متوسط التنزيل Mbps",s.avgDown==null?"":s.avgDown],
  ["أعلى تنزيل Mbps",s.maxDown==null?"":s.maxDown],
  ["متوسط الرفع Mbps",s.avgUp==null?"":s.avgUp],
  ["متوسط الاستجابة ms",s.avgPing==null?"":s.avgPing],
  ["أجهزة ظاهرة الآن",s.devices.length],
  ["أجهزة محظورة",s.devices.filter(function(d){return d.blocked}).length],
  ["تنبيهات أجهزة جديدة",s.alerts.filter(function(a){return a.kind==="new-device"}).length],
  ["تنبيهات انقطاع",s.alerts.filter(function(a){return a.kind==="outage"}).length],
  ["فترات جدولة محفوظة",((npState()&&npState().schedules)||[]).length]];
 download("netpro-weekly-report.csv","\ufeff"+rows.map(function(r){return r.map(escCsv).join(",")}).join("\n"),"text/csv;charset=utf-8");
 toast("نُزّل التقرير الأسبوعي CSV");};
window.securityCheck=function(){if(!guardService('security-check'))return;
 var nets=((npState()&&npState().modem&&npState().modem.networks)||[]);
 var out=[],score=100;
 if(!nets.length){score=null;out.push("اربط المودم أولًا لفحص شبكاته الحقيقية وحساب درجة الأمان.");}
 else{
  nets.forEach(function(n){
   var mode=String(n.authMode||"").toUpperCase();
   if(!mode){score-=10;out.push("ℹ️ «"+n.ssid+"»: نوع الحماية غير معروض من المودم — تحقق من صفحة المودم.");}
   else if(/OPEN|NONE|NOENCRYPTION/.test(mode)){score-=n.enabled?40:10;out.push("⚠️ «"+n.ssid+"» شبكة مفتوحة بلا كلمة مرور! ضع لها كلمة مرور قوية فورًا.");}
   else if(/WEP/.test(mode)){score-=30;out.push("⚠️ «"+n.ssid+"» بحماية WEP القديمة الضعيفة؛ غيّرها إلى WPA2/WPA3.");}
   else if(/WPA3/.test(mode))out.push("✅ «"+n.ssid+"» محمية بتشفير حديث "+mode+".");
   else out.push("✓ «"+n.ssid+"» محمية بـ"+mode+(n.enabled?" وتعمل الآن":" وموقوفة")+".");
   if(n.guest&&n.enabled){score-=5;out.push("ℹ️ شبكة الضيوف «"+n.ssid+"» مفعلة الآن — أوقفها بعد مغادرة الضيوف.");}
   if(n.broadcast===false)out.push("«"+n.ssid+"» مخفية البث.");});
  if(npState()&&npState().agentRunning)out.push("✅ الوسيط المحلي يعمل بربط 127.0.0.1 ومقيّد بالأصل (CORS).");
  score=Math.max(0,Math.min(100,score));}
 var host=el("securityOut");
 if(host){var badge=score==null?"":("<div class='mb-2 inline-block px-4 py-1.5 rounded-full font-black text-sm "+(score>=80?"bg-emerald-100 text-emerald-800":score>=50?"bg-amber-100 text-amber-800":"bg-red-100 text-red-800")+"'>درجة أمان الشبكة: "+score+" / 100</div>");
  host.innerHTML=badge+out.map(function(l){return "<div class='py-1'>"+esc(l)+"</div>"}).join("");}
 toast(score==null?"اربط المودم أولًا للفحص":"اكتمل فحص الأمان — الدرجة: "+score+"/100");};
window.checkPwdStrength=function(){
 var inp=el("pwdCheck"),out=el("pwdCheckOut");if(!inp||!out)return;
 var v=inp.value;var score=0;
 if(v.length>=8)score++;if(v.length>=12)score++;
 if(/[a-z]/.test(v)&&/[A-Z]/.test(v))score++;
 if(/\d/.test(v))score++;if(/[^A-Za-z0-9]/.test(v))score++;
 if(/^(123|password|admin|qwerty)/i.test(v))score=Math.min(score,1);
 var label=["ضعيفة جدًا — غيّرها","ضعيفة","متوسطة","جيدة","قوية","قوية جدًا"][score];
 out.textContent=v?("قوة كلمة المرور: "+label+" ("+v.length+" حرفًا). الفحص في متصفحك فقط ولا تُرسل لأي مكان."):"أدخل كلمة مرور لفحص قوتها محليًا.";};
var COV_KEY="netpro-coverage-map-v1";
function covData(){try{return JSON.parse(localStorage.getItem(COV_KEY)||"{}")}catch(e){return{}}}
window.covToggle=function(i){if(!guardService('coverage-map'))return;
 var d=covData();d[i]=d[i]==="weak"?"good":d[i]==="good"?"":"weak";
 localStorage.setItem(COV_KEY,JSON.stringify(d));renderCoverage();};
window.covReset=function(){localStorage.removeItem(COV_KEY);renderCoverage();toast("أُعيد ضبط خريطة التغطية");};
function renderCoverage(){
 var host=el("coverageGrid");if(!host)return;var d=covData();
 var rooms=["المجلس","الصالة","المطبخ","غرفة النوم","غرفة الأبناء","المكتب","الحوش","الدور العلوي","الملحق"];
 host.innerHTML=rooms.map(function(r,i){
  var st=d[i]||"";
  return "<button onclick='covToggle("+i+")' class='border rounded-xl p-4 font-bold text-sm "+
  (st==="weak"?"bg-red-100 text-red-800 border-red-300":st==="good"?"bg-emerald-100 text-emerald-800 border-emerald-300":"")+"'>"+
  r+"<span class='block text-xs font-normal mt-1'>"+(st==="weak"?"نقطة ضعف — تحتاج مقويًا":st==="good"?"تغطية جيدة":"اضغط لتحديد حالتها")+"</span></button>";}).join("");
 var weak=rooms.filter(function(r,i){return d[i]==="weak"});
 var good=rooms.filter(function(r,i){return d[i]==="good"});
 var out=el("coverageOut");
 if(out){
  if(weak.length){var mesh=Math.max(1,Math.ceil(weak.length/2));
   out.textContent="نقاط الضعف ("+weak.length+"): "+weak.join("، ")+" — التغطية الجيدة: "+good.length+". التوصية: أضف "+mesh+" نقطة Mesh في منتصف الطريق بين المودم وأبعد نقطة ضعف.";}
  else out.textContent="حدّد كل غرفة بالضغط عليها: مرة نقطة ضعف، ومرة تغطية جيدة، لترسم خريطة بيتك وتحسب عدد نقاط Mesh المقترحة.";}}

/* ---------- city prayer presets + study/exam presets + DNS family presets + wifi rename ---------- */
var CITY_PRAYERS={
 "الرياض":["05:10","11:55","14:55","17:15","18:45"],
 "جدة":["05:35","12:20","15:25","17:45","19:15"],
 "الدمام":["04:55","11:40","14:40","16:58","18:28"],
 "مكة":["05:32","12:18","15:22","17:42","19:12"],
 "المدينة":["05:35","12:18","15:18","17:38","19:08"],
 "أبها":["05:20","12:08","15:15","17:38","19:08"],
 "تبوك":["05:45","12:25","15:20","17:35","19:05"]};
window.applyCityPrayer=function(city){
 var times=CITY_PRAYERS[city];if(!times)return;
 times.forEach(function(t,i){if(el("prayer"+i))el("prayer"+i).value=t;});
 toast("طُبّقت مواقيت تقريبية لمدينة "+city+" — عدّلها حسب تقويم أم القرى ثم اضغط حفظ");};
window.addStudyExamPreset=function(kind){if(!guardService('prayer-study'))return;
 var target=(el("prayerTarget")&&el("prayerTarget").value)||"group:الابن";
 var rule={id:Date.now().toString(36),
  label:kind==="exam"?"فترة الاختبارات (الأحد–الخميس)":"فترة المذاكرة (الأحد–الخميس)",
  kind:kind,days:[0,1,2,3,4],from:kind==="exam"?"15:00":"16:00",to:kind==="exam"?"21:00":"18:00",
  enabled:true,target:"device",mac:"",category:"",indexes:[]};
 if(target==="all-wifi"||target==="guest")rule.target=target;
 else if(target.indexOf("group:")===0){rule.target="group";rule.category=target.slice(6);}
 else if(target.indexOf("net:")===0){rule.target="network";rule.indexes=target.slice(4).split(",").filter(Boolean);}
 else rule.mac=target;
 var rules=((npState()&&npState().schedules)||[]).slice();rules.push(rule);
 saveRulesList(rules,"أُضيفت "+rule.label+" ("+rule.from+"–"+rule.to+") للهدف المحدد");};
window.copyDnsValue=function(val,label){
 var done=function(){toast("نُسخ "+label+": "+val)};
 if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(val).then(done).catch(done);
 else{var ta=document.createElement("textarea");ta.value=val;document.body.appendChild(ta);ta.select();try{document.execCommand("copy")}catch(e){}ta.remove();done();}};
window.fillSitePreset=function(domain){if(el("siteName"))el("siteName").value=domain;};
window.setSpeedPreset=function(down,up){if(el("slDown"))el("slDown").value=down;if(el("slUp"))el("slUp").value=up;};
window.quickScheduleGroup=function(cat){
 if(!guardService('device-groups'))return;
 if(window.openService)openService('weekly-schedule');
 setTimeout(function(){var sel=el("scheduleTarget");if(sel&&sel.querySelector("option[value='group:"+cat+"']"))sel.value="group:"+cat;},80);};
window.syncPlusWifiInputs=function(){
 var nets=((npState()&&npState().modem&&npState().modem.networks)||[]).filter(function(n){return !n.guest});
 var five=typeof pickFive==="function"?pickFive(nets):nets[1];
 if(nets[0]&&el("plusWifi24Name")&&document.activeElement!==el("plusWifi24Name"))el("plusWifi24Name").value=nets[0].ssid||"";
 if(five&&el("plusWifi5Name")&&document.activeElement!==el("plusWifi5Name"))el("plusWifi5Name").value=five.ssid||"";};
window.savePlusWifiNames=async function(btn){if(!guardService('wifi-passwords'))return;
 var nets=((npState()&&npState().modem&&npState().modem.networks)||[]).filter(function(n){return !n.guest});
 if(!nets.length){toast("اربط المودم أولًا لتغيير أسماء الشبكات");return}
 var five=typeof pickFive==="function"?pickFive(nets):nets[1];
 var n24=el("plusWifi24Name")?el("plusWifi24Name").value.trim():"";
 var n5=el("plusWifi5Name")?el("plusWifi5Name").value.trim():"";
 var tasks=[];
 if(nets[0]&&n24&&n24!==nets[0].ssid)tasks.push({action:"network.update",indexes:nets[0].indexes,ssid:n24,confirmed:true});
 if(five&&n5&&n5!==five.ssid&&five!==nets[0])tasks.push({action:"network.update",indexes:five.indexes,ssid:n5,confirmed:true});
 if(!tasks.length){toast("لا تغيير في أسماء الشبكات");return}
 if(!await netproConfirm("تغيير أسماء الشبكات","تغيير أسماء الشبكات المختارة على المودم؟ ستنقطع الأجهزة لحظيًا ثم تعود بالاسم الجديد.","تغيير الأسماء",true))return;
 var done=busy(btn,"جارٍ التحديث…");
 pair().then(function(){
  return tasks.reduce(function(c,p){return c.then(function(){return req("/api/apply",p,25000)})},Promise.resolve());
 }).then(function(){
  recordAction({title:"تغيير أسماء شبكات الواي فاي",status:"verified",steps:["1) ✓ أُرسلت الأسماء الجديدة بالتتابع الآمن","2) ✓ تُحقق بالقراءة الراجعة من المودم"]});
  toast("غُيّرت أسماء الشبكات على المودم وتُحقق منها");return refreshServices(false);})
 .catch(function(e){
  recordAction({title:"تغيير أسماء شبكات الواي فاي",status:"error",steps:["1) ✕ لم يُطبّق التغيير على المودم"],detail:e.message});
  toast("تعذر تغيير الاسم: "+e.message)}).finally(done);};

/* ---------- visual 7-day weekly timetable ---------- */
window.renderWeeklyTimetable=function(){
 var host=el("plusWeeklyTimetable");
 if(!host){var st=el("scheduleTarget");if(!st)return;var cardEl=st.closest(".bg-white,.bg-slate-900");if(!cardEl)return;
  host=document.createElement("div");host.id="plusWeeklyTimetable";host.className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700";
  cardEl.appendChild(host);}
 var rules=((npState()&&npState().schedules)||[]).filter(function(r){return r.enabled!==false});
 if(!rules.length){host.innerHTML="<p class='text-xs text-slate-500'>الجدول الأسبوعي فارغ حاليًا — أضف فترة أعلاه لتظهر عبر الأيام السبعة.</p>";return}
 host.innerHTML="<h4 class='font-bold text-sm mb-2'>🗓️ الجدول الأسبوعي المرئي (الفترات المفعلة)</h4>"+
  "<div class='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2 text-xs'>"+
  DAYS.map(function(day,di){
   var items=rules.filter(function(r){var ds=r.days;return !ds||!ds.length||ds.indexOf(di)>=0});
   return "<div class='border rounded-lg p-2 bg-slate-50 dark:bg-slate-800/50'><div class='font-black mb-1'>"+day+"</div>"+
    (items.length?items.map(function(r){
     return "<div class='rounded bg-brand-700/10 text-brand-700 dark:text-sky-300 px-1.5 py-1 mb-1'><strong>"+esc(r.from)+"–"+esc(r.to)+"</strong><div class='truncate'>"+esc(r.label||"إيقاف")+"</div></div>"}).join("")
     :"<span class='text-slate-400'>—</span>")+"</div>"}).join("")+"</div>";};

/* ---------- device search & filter bar inside devices card ---------- */
window.filterDevicesTable=function(){
 var q=(el("devSearchInp")?el("devSearchInp").value:"").trim().toLowerCase();
 var st=(el("devFilterSel")?el("devFilterSel").value:"all");
 var body=el("devicesBody");if(!body)return;
 var shown=0,total=0;
 body.querySelectorAll("tr").forEach(function(tr){
  var txt=tr.textContent.toLowerCase();
  if(tr.querySelector("td[colspan]"))return;
  total++;
  var isBlk=txt.indexOf("محظور")>=0&&txt.indexOf("فك الحظر")>=0;
  var ok=true;
  if(st==="blocked"&&!isBlk)ok=false;
  if(st==="allowed"&&isBlk)ok=false;
  if(st!=="all"&&st!=="blocked"&&st!=="allowed"&&txt.indexOf(st.toLowerCase())<0)ok=false;
  if(q&&txt.indexOf(q)<0)ok=false;
  tr.style.display=ok?"":"none";if(ok)shown++;});
 var c=el("devFilterCount");if(c)c.textContent="معروض: "+shown+" من "+total;};

/* ---------- priority support & remote tech booking ---------- */
function diagSnapshot(){
 var m=(npState()&&npState().modem)||{};
 return "إصدار الصفحة: "+(window.__NP_PAGE_VERSION||"--")+
  " | الوسيط: "+(npState()&&npState().agentRunning?("يعمل v"+(npState().version||"")):"غير متصل")+
  " | المودم: "+(m.model||"غير مربوط")+
  " | أجهزة: "+(((npState()&&npState().devices)||[]).length)+
  " | متصفح: "+navigator.userAgent.slice(0,80);}
window.submitPriorityTicket=function(btn){if(!guardService('priority-support'))return;
 var cat=el("psCat").value,urg=el("psUrgency").value,msg=el("psMessage").value.trim();
 var incDiag=el("psDiag")&&el("psDiag").checked;
 if(msg.length<5){toast("اكتب وصفًا واضحًا للمشكلة (5 أحرف على الأقل)");return}
 var full="[أولوية: "+urg+" | التصنيف: "+cat+"]\n"+msg+(incDiag?("\n\n--- تشخيص تلقائي آمن (دون كلمات مرور) ---\n"+diagSnapshot()):"");
 var done=busy(btn,"جارٍ الإرسال…");
 var u=null;try{u=window.NetProCloud&&NetProCloud.ready?NetProCloud.currentUser():null}catch(e){}
 var job=u?NetProCloud.createTicket({tenantId:u.uid,email:u.email,message:full,category:cat,priority:"high",urgency:urg,status:"open",plan:(window._myPlan||null),name:(window._myName||null)})
  :pair().then(function(){return req("/api/support-ticket",{consent:true,message:full,category:"priority:"+cat},10000)});
 Promise.resolve(job).then(function(){el("psMessage").value="";toast("أُرسلت تذكرة الدعم ذات الأولوية فعليًا ✓");return loadMySupportTickets("priority")})
 .catch(function(e){toast("تعذر إرسال التذكرة: "+(e.message||e))}).finally(done);};
window.submitRemoteTech=function(btn){if(!guardService('remote-tech'))return;
 var isp=el("rtIsp").value,model=el("rtModel").value.trim(),when=el("rtWhen").value,slot=el("rtSlot").value;
 var phone=el("rtPhone").value.trim(),msg=el("rtMessage").value.trim();
 if(!when||msg.length<5){toast("اختر التاريخ المفضل واكتب وصف المشكلة");return}
 var full="[طلب فني شبكات عن بُعد]\nالمزود: "+isp+" | المودم: "+(model||"--")+" | الموعد المفضل: "+when+" ("+slot+")\nالجوال: "+(phone||"--")+"\nالمشكلة: "+msg;
 var done=busy(btn,"جارٍ الحجز…");
 var u=null;try{u=window.NetProCloud&&NetProCloud.ready?NetProCloud.currentUser():null}catch(e){}
 var job=u?NetProCloud.createTicket({tenantId:u.uid,email:u.email,message:full,category:"remote-tech",kind:"remote-tech",preferredDate:when,preferredSlot:slot,isp:isp,modemModel:model,phone:phone,status:"open",plan:(window._myPlan||null),name:(window._myName||null)})
  :pair().then(function(){return req("/api/support-ticket",{consent:true,message:full,category:"remote-tech"},10000)});
 Promise.resolve(job).then(function(){el("rtMessage").value="";toast("أُرسل طلب فني الشبكات عن بُعد فعليًا ✓ — ستتواصل معك الإدارة");return loadMySupportTickets("remote")})
 .catch(function(e){toast("تعذر إرسال الطلب: "+(e.message||e))}).finally(done);};
window.loadMySupportTickets=function(kind){
 var host=el(kind==="remote"?"rtList":"psList");if(!host)return;
 var m=(npState()&&npState().modem)||{};
 if(kind==="remote"&&el("rtModel")&&!el("rtModel").value&&m.model)el("rtModel").value=m.model;
 if(kind==="remote"&&el("rtPhone")&&!el("rtPhone").value&&window._mySub)el("rtPhone").value=window._mySub.phone||window._mySub.mobile||"";
 var u=null;try{u=window.NetProCloud&&NetProCloud.ready?NetProCloud.currentUser():null}catch(e){}
 if(!u){host.innerHTML="<p class='text-xs text-slate-500'>سجّل دخولك لمتابعة حالة تذاكرك السابقة.</p>";return}
 NetProCloud.myTickets(u.uid).then(function(list){
  var rows=(list||[]).filter(function(t){return kind==="remote"?(t.category==="remote-tech"||t.kind==="remote-tech"):(t.priority==="high"||t.category!=="remote-tech")});
  host.innerHTML=rows.length?rows.slice().reverse().slice(0,10).map(function(t){
   return "<div class='border rounded-lg p-3 text-sm'><div class='flex justify-between gap-2 font-bold'><span>"+esc(t.category||"دعم")+"</span><span class='text-xs text-brand-700 dark:text-sky-400'>"+esc(t.status==="open"?"مفتوحة":t.status||"--")+"</span></div><div class='text-xs text-slate-500 mt-1 whitespace-pre-line'>"+esc(t.message||"")+"</div>"+(t.reply?"<div class='mt-2 rounded bg-emerald-50 dark:bg-emerald-900/30 p-2 text-xs font-bold'>رد الإدارة: "+esc(t.reply)+"</div>":"")+"</div>"}).join("")
   :"<p class='text-xs text-slate-500'>لا طلبات سابقة بعد.</p>";
 }).catch(function(){host.innerHTML="<p class='text-xs text-slate-500'>تعذر جلب سجل التذاكر الآن.</p>";});};

/* ---------- panels ---------- */
function deviceOptions(){
 return ((npState()&&npState().devices)||[]).map(function(d){
  return "<option value='"+esc(d.mac)+"'>"+esc(d.name)+" ("+esc(d.mac)+")</option>"}).join("");}
function enhanceExistingCards(){
 // Local QR button next to modem QR button
 var qrBtn=document.querySelector("button[onclick='generateQR()']");
 if(qrBtn&&!el("localQrBtn")){
  var lb=document.createElement("button");lb.id="localQrBtn";lb.type="button";
  lb.className="px-4 py-2.5 rounded-lg border border-brand-700 text-brand-700 dark:text-sky-300 font-bold text-sm mt-2";
  lb.textContent="📱 توليد QR محليًا فقط (دون تعديل المودم)";
  lb.onclick=function(){if(window.generateLocalQR)generateLocalQR()};
  qrBtn.parentNode.insertBefore(lb,qrBtn.nextSibling);}
 // Agent speedtest button next to browser speedtest
 var spRes=el("paidSpeedResult");
 if(spRes&&!el("agentSpeedInlineBtn")){
  var sb=document.createElement("button");sb.id="agentSpeedInlineBtn";sb.type="button";
  sb.className="mt-2 px-4 py-2 rounded-lg bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs";
  sb.textContent="⚡ قياس دقيق عبر الوسيط (8 مسارات)";
  sb.onclick=function(){if(window.runAgentSpeed)runAgentSpeed(sb)};
  spRes.parentNode.insertBefore(sb,spRes.nextSibling);}
 // Device search/filter bar
 var devBody=el("devicesBody");
 if(devBody&&!el("devSearchBar")){
  var tbl=devBody.closest("table");
  if(tbl&&tbl.parentNode){
   var bar=document.createElement("div");bar.id="devSearchBar";
   bar.className="flex flex-wrap items-center gap-2 mb-3";
   bar.innerHTML="<input id='devSearchInp' oninput='filterDevicesTable()' placeholder='ابحث بالاسم أو IP أو MAC…' class='flex-1 min-w-48 px-3 py-2 rounded-lg border text-sm bg-slate-50 dark:bg-slate-800'>"+
    "<select id='devFilterSel' onchange='filterDevicesTable()' class='px-3 py-2 rounded-lg border text-sm font-bold bg-slate-50 dark:bg-slate-800'>"+
    "<option value='all'>الكل</option><option value='allowed'>مسموح</option><option value='blocked'>محظور</option>"+
    CATS.map(function(c){return "<option value='"+c+"'>"+c+"</option>"}).join("")+"</select>"+
    "<span id='devFilterCount' class='text-xs font-bold text-slate-500'></span>";
   tbl.parentNode.insertBefore(bar,tbl);}}}
function renderPlus(){
 enhanceScheduleForm();rebuildTargets();enhanceExistingCards();
 var s4=el("s4"),s3=el("s3"),s5=el("s5");
 if(s4&&!el("plusPrayer")){
  var d=document.createElement("div");d.className="space-y-6";
  d.innerHTML=
  card("plusPrayer","🕌 حظر أوقات الصلوات الخمس والمذاكرة والاختبارات",
   "مواقيت تقريبية حسب مدينتك قابلة للتعديل؛ مع أزرار جاهزة لفترات المذاكرة والاختبارات بنقرة واحدة.",
   "<div class='flex flex-wrap gap-1.5'>"+Object.keys(CITY_PRAYERS).map(function(c){
     return "<button type='button' onclick=\"applyCityPrayer('"+c+"')\" class='px-3 py-1 rounded-full border text-xs font-bold hover:bg-sky-50 dark:hover:bg-slate-800'>"+c+"</button>"}).join("")+"</div>"+
   "<div class='grid grid-cols-2 sm:grid-cols-5 gap-3'>"+PRAYERS.map(function(p,i){
     return inp("prayer"+i,p[0],"time",p[1])}).join("")+"</div>"+
   "<div class='grid grid-cols-1 sm:grid-cols-3 gap-3'>"+inp("prayerDur","مدة الإيقاف بالدقائق","number","20","min='5' max='120'")+
   "<label class='text-sm font-bold block'>الهدف<select id='prayerTarget' class='mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'></select></label>"+
   "<div class='flex items-end gap-2'>"+btn("حفظ فترات الصلوات","savePrayerRules()")+
   btn("أرشفة الفترات","clearPrayerRules()","border border-slate-300 dark:border-slate-700")+"</div></div>"+
   "<div class='border-t pt-3 flex flex-wrap gap-2'>"+
   btn("📚 إضافة مذاكرة (الأحد–الخميس 16:00–18:00)","addStudyExamPreset('study')","bg-sky-600 hover:bg-sky-700 text-white")+
   btn("📝 إضافة اختبارات (الأحد–الخميس 15:00–21:00)","addStudyExamPreset('exam')","bg-indigo-600 hover:bg-indigo-700 text-white")+"</div>")+
  card("plusModes","⚡ أوضاع جاهزة بضغطة واحدة",
   "كل وضع يضيف فترة جدولة واضحة يمكنك تعديلها أو حذفها، ووضع الضيوف يشغّل شبكتهم فعليًا.",
   "<div id='modesGrid' class='flex flex-wrap gap-3'></div>")+
  card("plusGroups","👨‍👩‍👧‍👦 إدارة الأجهزة بالمجموعة",
   "صنّف كل جهاز من الجدول أعلاه ثم تحكم بالمجموعة كاملة: حظر، فك حظر، أو جدولة أسبوعية.",
   "<div id='groupsGrid' class='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'></div>")+
  card("plusLimits","🐢 حد سرعة لكل جهاز — قيد الإثبات",
   "حفظ فقط حتى الآن: لا تنفيذ على المودم بعد، فلا تُفتح ضمن باقة مدفوعة حتى تثبت حيًا.",
   "<div class='flex flex-wrap gap-1.5'>"+[[2,1,"2/1"],[5,2,"5/2"],[10,5,"10/5"],[25,10,"25/10"],[50,20,"50/20"]].map(function(x){
     return "<button type='button' onclick='setSpeedPreset("+x[0]+","+x[1]+")' class='px-3 py-1 rounded-full border text-xs font-bold'>"+x[2]+" Mbps</button>"}).join("")+"</div>"+
   "<div class='grid grid-cols-1 sm:grid-cols-4 gap-3'>"+
   "<label class='text-sm font-bold block'>الجهاز<select id='slDevice' class='mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'></select></label>"+
   inp("slDown","حد التنزيل Mbps","number","10","min='0'")+inp("slUp","حد الرفع Mbps","number","5","min='0'")+
   "<div class='flex items-end'>"+btn("حفظ حد السرعة","saveSpeedLimit()")+"</div></div><div id='slList' class='text-sm space-y-2'></div>")+
  card("plusSites","🌐 خوادم DNS العائلية وحظر المواقع — بأوقات محددة",
   "انسخ عناوين خوادم أسماء النطاقات العائلية وضعها في المودم أو الجهاز بنفسك فتعمل فورًا؛ أما قواعد حظر المواقع بأوقات فحفظ فقط وقيد الإثبات.",
   "<div class='grid grid-cols-1 sm:grid-cols-3 gap-3'>"+
   [["Cloudflare العائلي","1.1.1.3","1.0.0.3","حجب الإباحية والبرمجيات الضارة"],
    ["OpenDNS FamilyShield","208.67.222.123","208.67.220.123","حماية عائلية فورية"],
    ["AdGuard العائلي","94.140.14.15","94.140.15.16","حجب الإعلانات والمحتوى غير المناسب"]].map(function(d){
     return "<div class='border rounded-xl p-3 space-y-1.5 text-xs'><div class='font-black'>"+d[0]+"</div><div class='text-slate-500'>"+d[3]+"</div><div class='font-mono' dir='ltr'>"+d[1]+" / "+d[2]+"</div><button type='button' onclick=\"copyDnsValue('"+d[1]+", "+d[2]+"','"+d[0]+"')\" class='px-3 py-1 rounded bg-emerald-600 text-white font-bold'>نسخ العناوين</button></div>"}).join("")+"</div>"+
   "<div class='border-t pt-3 space-y-3'><div class='flex flex-wrap gap-1.5'>"+
   [["youtube.com","YouTube"],["tiktok.com","TikTok"],["instagram.com","Instagram"],["snapchat.com","Snapchat"],["roblox.com","Roblox"],["x.com","X/Twitter"]].map(function(x){
     return "<button type='button' onclick=\"fillSitePreset('"+x[0]+"')\" class='px-3 py-1 rounded-full border text-xs font-bold'>"+x[1]+"</button>"}).join("")+"</div>"+
   "<div class='grid grid-cols-1 sm:grid-cols-4 gap-3'>"+inp("siteName","الموقع","text","","placeholder='youtube.com' dir='ltr'")+
   "<label class='text-sm font-bold block'>المجموعة<select id='siteGroup' class='mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'>"+
   CATS.map(function(c){return "<option>"+c+"</option>"}).join("")+"</select></label>"+
   inp("siteFrom","من الساعة","time","16:00")+inp("siteTo","إلى الساعة","time","18:00")+"</div>"+
   daysHtml("site",[0,1,2,3,4,5,6])+
   "<div>"+btn("حفظ قاعدة حظر الموقع","saveSiteRule()")+"</div><div id='siteList' class='text-sm space-y-2'></div></div>");
  s4.appendChild(d);
 }
 if(s3&&!el("plusAlerts")){
  var d3=document.createElement("div");d3.className="space-y-6";
  d3.innerHTML=
  card("plusAlerts","🔔 تنبيهات الشبكة: جهاز جديد وانقطاع وعودة",
   "الوسيط يفحص كل دقيقة فعليًا ويسجل التنبيه هنا؛ صفِّ حسب النوع أو فعّل إشعارات المتصفح.",
   "<div class='flex flex-wrap gap-2 items-center'>"+btn("افحص التنبيهات الآن","checkAlertsNow(this)")+
   "<button id='browserNotifyBtn' type='button' onclick='toggleBrowserNotify()' class='px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold text-sm'>"+(("Notification" in window&&Notification.permission==="granted")?"إشعارات المتصفح مفعلة ✓":"تفعيل إشعارات المتصفح")+"</button></div>"+
   "<div class='flex flex-wrap gap-1.5'>"+[["all","الكل"],["new-device","أجهزة جديدة"],["outage","انقطاع وعودة"],["reboot","إعادة تشغيل"]].map(function(f){
     return "<button type='button' data-alert-filter='"+f[0]+"' onclick=\"setAlertsFilter('"+f[0]+"')\" class='px-3 py-1 rounded-full text-xs font-bold border border-slate-300 dark:border-slate-700'>"+f[1]+"</button>"}).join("")+"</div>"+
   "<div id='alertsList'></div>")+
  card("plusScreenReport","⏱️ تقرير وقت الشاشة والاتصال الفعلي",
   "يرصد الوسيط كل دقيقة ظهور كل جهاز فعليًا على الشبكة ويعرض إجمالي اليوم وآخر 7 أيام لكل جهاز ومجموعة.",
   "<div class='flex flex-wrap gap-2'>"+btn("تحديث التقرير","renderScreenReport()")+
   btn("تصدير CSV","exportScreenReportCsv()","border border-slate-300 dark:border-slate-700")+"</div>"+
   "<div id='screenReportOut'></div>")+
  card("plusReport","📊 التقرير الأسبوعي الشامل",
   "من قياسات سرعتك وتنبيهاتك وأجهزتك وأوقات ظهورها الحقيقية فقط؛ ما لا يعرضه المودم يظهر --.",
   "<div class='flex flex-wrap gap-2'>"+btn("توليد وتنزيل TXT","weeklyReport()")+
   btn("تصدير CSV","weeklyReportCsv()","border border-slate-300 dark:border-slate-700")+"</div>"+
   "<div id='weeklyReportOut' class='text-sm font-bold'></div>")+
  card("plusSecurity","🛡️ فحص أمان الشبكة وكلمة المرور",
   "يحسب درجة أمان شبكتك (0–100) من بيانات المودم، ويفحص قوة أي كلمة مرور محليًا دون إرسالها.",
   "<div class='flex flex-wrap gap-3 items-end'>"+btn("افحص أمان شبكاتي","securityCheck()")+
   "<label class='text-sm font-bold block flex-1 min-w-52'>افحص قوة كلمة مرور (محليًا فقط)"+
   "<span class='relative block'><input id='pwdCheck' type='password' oninput='checkPwdStrength()' class='mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm pl-16'>"+
   "<button type='button' onclick=\"if(window.togglePwd)togglePwd('pwdCheck',this)\" class='absolute left-3 bottom-2.5 text-xs font-bold text-brand-700 dark:text-sky-400'>إظهار</button></span></label></div>"+
   "<div id='securityOut' class='text-sm font-bold'></div><div id='pwdCheckOut' class='text-sm font-bold'></div>")+
  card("plusCoverage","🗺️ خريطة تغطية المنزل ونقاط الضعف",
   "رسم يدوي: حدد بنفسك الغرف الضعيفة بالضغط عليها لتقدير عدد نقاط التقوية؛ ليس قياس إشارة فعليًا ولا يدخل النسخة الاحتياطية.",
   "<div id='coverageGrid' class='grid grid-cols-2 sm:grid-cols-3 gap-3'></div>"+
   "<div class='flex flex-wrap items-center justify-between gap-2'><div id='coverageOut' class='text-sm font-bold'></div>"+
   btn("إعادة ضبط الخريطة","covReset()","border border-slate-300 dark:border-slate-700 text-xs")+"</div>")+
  card("plusPrioritySupport","🎫 دعم فني أولوية",
   "افتح تذكرة بأولوية عالية مع خيار إرفاق تشخيص آمن (لا يحتوي أي كلمات مرور أو رموز).",
   "<div class='grid grid-cols-1 sm:grid-cols-2 gap-3'>"+
   "<label class='text-sm font-bold block'>تصنيف المشكلة<select id='psCat' class='mt-1 w-full px-3 py-2.5 rounded-lg border text-sm bg-slate-50 dark:bg-slate-800'><option>ربط المودم</option><option>الوسيط المحلي</option><option>الواي فاي والحظر</option><option>السرعة والانقطاع</option><option>الاشتراك والفواتير</option><option>أخرى</option></select></label>"+
   "<label class='text-sm font-bold block'>درجة الاستعجال<select id='psUrgency' class='mt-1 w-full px-3 py-2.5 rounded-lg border text-sm bg-slate-50 dark:bg-slate-800'><option>عالية — خلال ساعات</option><option>عاجلة — انقطاع كامل</option><option>عادية</option></select></label></div>"+
   "<textarea id='psMessage' rows='3' placeholder='اشرح المشكلة ومتى تظهر وأي رمز خطأ ظهر لك…' class='w-full px-3 py-2.5 rounded-lg border text-sm bg-slate-50 dark:bg-slate-800'></textarea>"+
   "<label class='flex items-center gap-2 text-sm font-bold'><input id='psDiag' type='checkbox' checked class='w-4 h-4'>إرفاق ملخص التشخيص التلقائي الآمن (إصدار، حالة الوسيط والمودم فقط)</label>"+
   "<div>"+btn("إرسال تذكرة أولوية","submitPriorityTicket(this)","bg-emerald-600 hover:bg-emerald-700 text-white")+"</div>"+
   "<div id='psList' class='space-y-2 pt-2 border-t'></div>")+
  card("plusRemoteTech","🧑‍🔧 حجز خدمة فني شبكات عن بُعد",
   "احجز موعدًا مع فني شبكات مع تعبئة طراز مودمك تلقائيًا، وتابع حالة طلبك هنا.",
   "<div class='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'>"+
   "<label class='text-sm font-bold block'>مزود الخدمة<select id='rtIsp' class='mt-1 w-full px-3 py-2.5 rounded-lg border text-sm bg-slate-50 dark:bg-slate-800'><option>STC</option><option>موبايلي</option><option>زين</option><option>سلام</option><option>ضوئيات</option><option>آخر</option></select></label>"+
   inp("rtModel","طراز المودم","text","","placeholder='مثال: H155-381'")+
   inp("rtWhen","التاريخ المفضل","date","")+
   "<label class='text-sm font-bold block'>الفترة (بتوقيت الرياض)<select id='rtSlot' class='mt-1 w-full px-3 py-2.5 rounded-lg border text-sm bg-slate-50 dark:bg-slate-800'><option>مساءً 4:00–8:00</option><option>ليلًا 8:00–11:00</option><option>صباحًا 9:00–12:00</option><option>ظهرًا 12:00–4:00</option></select></label></div>"+
   inp("rtPhone","جوال التواصل (اختياري)","text","","placeholder='05xxxxxxxx' dir='ltr'")+
   "<textarea id='rtMessage' rows='3' placeholder='اشرح ما تريد من الفني مساعدتك فيه…' class='w-full px-3 py-2.5 rounded-lg border text-sm bg-slate-50 dark:bg-slate-800'></textarea>"+
   "<div>"+btn("إرسال طلب حجز الفني","submitRemoteTech(this)","bg-brand-700 hover:bg-brand-800 text-white")+"</div>"+
   "<div id='rtList' class='space-y-2 pt-2 border-t'></div>");
  s3.appendChild(d3);
 }
 if(s5&&!el("plusReboot")){
  var d5=document.createElement("div");d5.className="space-y-6";
  d5.innerHTML=
  card("plusReboot","🔄 صحة المودم: إعادة تشغيل مباشرة ومجدولة يوميًا",
   "إعادة التشغيل تنقطع معها الشبكة دقائق ثم تعود ويعيد الوسيط الربط تلقائيًا. قيد الإثبات حيًا حتى ترى عودتها.",
   "<div class='flex flex-wrap gap-3 items-end'>"+btn("إعادة تشغيل المودم الآن","rebootModemNow(this)","bg-red-600 hover:bg-red-700 text-white")+
   "<label class='flex items-center gap-2 font-bold text-sm border rounded-lg px-3 py-2.5 cursor-pointer'>"+
   "<input type='checkbox' id='rebootDailyOn' class='w-4 h-4'>إعادة تشغيل يوميًا الساعة</label>"+
   inp("rebootDailyTime","","time","04:00")+btn("حفظ الجدولة اليومية","saveRebootSchedule()")+"</div>"+
   "<div id='rebootStatus' class='text-sm font-bold'></div>")+
  card("plusWifiPwd","🔑 إدارة أسماء الشبكات وكلمات مرورها والضيوف",
   "غيّر أسماء شبكتي 2.4GHz و5GHz وكلمات مرورهما على المودم بالتتابع الآمن، وشغّل شبكة الضيوف أو أوقفها.",
   "<div class='grid grid-cols-1 sm:grid-cols-2 gap-4'>"+
   inp("plusWifi24Name","اسم شبكة 2.4GHz الجديد","text","","placeholder='Home_WiFi_2.4G'")+
   inp("plusWifi5Name","اسم شبكة 5GHz الجديد","text","","placeholder='Home_WiFi_5G'")+"</div>"+
   "<div>"+btn("حفظ أسماء الشبكات على المودم","savePlusWifiNames(this)","bg-brand-700 hover:bg-brand-800 text-white")+"</div>"+
   "<div class='border-t pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4'>"+
   "<div class='space-y-2'><div class='relative'>"+inp("wifi24Pwd","كلمة مرور 2.4GHz الجديدة","password","","autocomplete='new-password' oninput=\"checkWifiPwdField('wifi24Pwd','wifi24PwdStr')\"")+
   "<button type='button' onclick=\"if(window.togglePwd)togglePwd('wifi24Pwd',this)\" class='absolute left-3 bottom-2.5 text-xs font-bold text-brand-700 dark:text-sky-400'>إظهار</button></div><div id='wifi24PwdStr' class='text-xs text-slate-500'>8 إلى 63 حرفًا</div>"+
   btn("تغيير كلمة مرور 2.4GHz","saveWifiPassword('24')")+"</div>"+
   "<div class='space-y-2'><div class='relative'>"+inp("wifi5Pwd","كلمة مرور 5GHz الجديدة","password","","autocomplete='new-password' oninput=\"checkWifiPwdField('wifi5Pwd','wifi5PwdStr')\"")+
   "<button type='button' onclick=\"if(window.togglePwd)togglePwd('wifi5Pwd',this)\" class='absolute left-3 bottom-2.5 text-xs font-bold text-brand-700 dark:text-sky-400'>إظهار</button></div><div id='wifi5PwdStr' class='text-xs text-slate-500'>8 إلى 63 حرفًا</div>"+
   btn("تغيير كلمة مرور 5GHz","saveWifiPassword('5')")+"</div></div>"+
   "<div class='border-t pt-3 flex flex-wrap items-center gap-3'><span id='guestNetStatus' class='font-bold text-sm'>حالة شبكة الضيوف: --</span>"+
   btn("تشغيل/إيقاف شبكة الضيوف","toggleGuestNet(this)","bg-emerald-600 hover:bg-emerald-700 text-white")+"</div>")+
  card("plusBackup","💾 نسخة احتياطية للإعدادات واستعادتها",
   "النسخة تحفظ تسميات الأجهزة والجدولة والقواعد وسجل السرعة دون كلمات مرور. الاستعادة تعيدها للوسيط فعليًا.",
   "<div id='backupSummary' class='text-xs font-bold rounded-lg bg-slate-50 dark:bg-slate-800 p-3'></div>"+
   "<div class='flex flex-wrap gap-3 items-center'>"+btn("تنزيل نسخة احتياطية","exportBackup()")+
   "<label class='px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold text-sm cursor-pointer'>استعادة نسخة احتياطية"+
   "<input type='file' accept='application/json,.json' class='hidden' onchange='restoreBackup(this)'></label></div>");
  s5.appendChild(d5);
 }
 // dynamic bits
 var pt=el("prayerTarget"),sel=el("scheduleTarget");
 if(pt&&sel){var curPt=pt.value;pt.innerHTML=sel.innerHTML;if(curPt)pt.value=curPt;}
 var sl=el("slDevice");if(sl){var curSl=sl.value;sl.innerHTML=deviceOptions()||"<option value=''>لا أجهزة ظاهرة بعد</option>";if(curSl)sl.value=curSl;}
 var sll=el("slList");
 if(sll){var lims=svcState().speedLimits||[];
  sll.innerHTML=lims.length?lims.map(function(r){if(r.archived)return "<div class='flex flex-wrap justify-between gap-2 border border-dashed rounded-lg p-3 opacity-70'><span>مؤرشف: <strong>"+esc(r.name||r.mac)+"</strong></span><button onclick=\"restoreSpeedLimit('"+esc(r.mac)+"')\" class='px-3 py-1 rounded bg-emerald-600 text-white text-xs font-bold'>استعادة الحد</button></div>";
   return "<div class='flex flex-wrap justify-between gap-2 border rounded-lg p-3'><span><strong>"+esc(r.name||r.mac)+"</strong> — تنزيل "+
   r.downMbps+" / رفع "+r.upMbps+" Mbps — "+esc(r.status||"قيد الإثبات")+"</span>"+
   "<button onclick=\"deleteSpeedLimit('"+esc(r.mac)+"')\" class='px-3 py-1 rounded bg-red-600 text-white text-xs font-bold'>أرشفة الحد</button></div>"}).join("")
   :"<p class='text-slate-500'>لا حدود سرعة محفوظة بعد.</p>";}
 var stl=el("siteList");
 if(stl){var sites=svcState().siteRules||[];
  stl.innerHTML=sites.length?sites.map(function(r,i){if(r.archived)return "<div class='flex flex-wrap justify-between gap-2 border border-dashed rounded-lg p-3 opacity-70'><span>مؤرشفة: <strong dir='ltr'>"+esc(r.site)+"</strong></span><button onclick='restoreSiteRule("+i+")' class='px-3 py-1 rounded bg-emerald-600 text-white text-xs font-bold'>استعادة القاعدة</button></div>";
   return "<div class='flex flex-wrap justify-between gap-2 border rounded-lg p-3'><span><strong dir='ltr'>"+esc(r.site)+"</strong> — مجموعة "+
   esc(r.category)+" — "+esc(daysText(r.days))+" — "+esc(r.from)+" إلى "+esc(r.to)+" — "+esc(r.status||"قيد الإثبات")+"</span>"+
   "<button onclick='deleteSiteRule("+i+")' class='px-3 py-1 rounded bg-red-600 text-white text-xs font-bold'>أرشفة القاعدة</button></div>"}).join("")
   :"<p class='text-slate-500'>لا قواعد حظر مواقع محفوظة بعد.</p>";}
 var mg=el("modesGrid");
 if(mg){var scheds=(npState()&&npState().schedules)||[],guest=((npState()&&npState().modem&&npState().modem.networks)||[]).filter(function(n){return n.guest})[0];
  var has=function(lbl){return scheds.some(function(r){return r.enabled!==false&&String(r.label||"").indexOf(lbl)>=0})};
  var modeItems=[["sleep","🌙 وضع النوم 23:00–06:00",has("وضع النوم")],["study","📚 وضع المذاكرة 16:00–18:00",has("وضع المذاكرة")],
   ["work","💼 وضع العمل: إيقاف الضيوف 08:00–14:00",has("وضع العمل")],["guest","👥 وضع الضيوف: تشغيل شبكتهم",!!(guest&&guest.enabled)]];
  mg.innerHTML=modeItems.map(function(m){
   return "<button onclick=\"applyMode('"+m[0]+"')\" class='px-4 py-2.5 rounded-lg font-bold text-sm text-white "+(m[2]?"bg-emerald-600 hover:bg-emerald-700":"bg-brand-700 hover:bg-brand-800")+"'>"+m[1]+(m[2]?" ✓":"")+"</button>"}).join("");}
 var gg=el("groupsGrid");
 if(gg){var devs=(npState()&&npState().devices)||[];
  gg.innerHTML=CATS.map(function(c){
   var members=devs.filter(function(dv){return dv.category===c});
   var names=members.slice(0,3).map(function(dv){return esc(dv.name)}).join("، ")+(members.length>3?"…":"");
   return "<div class='border rounded-xl p-3 space-y-2'><div class='flex justify-between items-center font-bold text-sm'><span>"+c+"</span><span class='text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800'>"+members.length+" جهاز</span></div>"+
    "<div class='text-xs text-slate-500 min-h-4'>"+(members.length?names:"لا أجهزة مصنفة بعد")+"</div>"+
    "<div class='flex flex-wrap gap-1.5'><button onclick=\"groupAction('"+c+"',true)\" class='px-2.5 py-1 rounded bg-red-600 text-white font-bold text-xs'>حظر</button>"+
    "<button onclick=\"groupAction('"+c+"',false)\" class='px-2.5 py-1 rounded bg-emerald-600 text-white font-bold text-xs'>فك حظر</button>"+
    "<button onclick=\"quickScheduleGroup('"+c+"')\" class='px-2.5 py-1 rounded border font-bold text-xs'>جدولة</button></div></div>"}).join("");}
 var bs=el("backupSummary");
 if(bs){var st=svcState(),hist=((npState()&&npState().dashboard&&npState().dashboard.speedHistory)||[]).length;
  bs.textContent="محتوى النسخة الحالية: "+Object.keys(st.deviceNames||{}).length+" تسمية جهاز • "+((npState()&&npState().schedules)||[]).length+" جدولة • "+(st.speedLimits||[]).length+" حد سرعة • "+(st.siteRules||[]).length+" قاعدة موقع • "+hist+" قياس سرعة (بلا كلمات مرور).";}
 setAlertsFilter(_alertsFilter);
 var rs=svcState().rebootSchedule||{};
 if(el("rebootDailyOn"))el("rebootDailyOn").checked=!!rs.enabled;
 if(el("rebootDailyTime")&&rs.time)el("rebootDailyTime").value=rs.time;
 if(el("rebootStatus"))el("rebootStatus").textContent=rs.enabled?
  ("إعادة التشغيل اليومية مفعلة الساعة "+(rs.time||"04:00")+(rs.status?" — "+rs.status:"")+" — قيد الإثبات حيًا")
  :"إعادة التشغيل اليومية موقوفة.";
 var guestNet=((npState()&&npState().modem&&npState().modem.networks)||[]).filter(function(n){return n.guest})[0];
 if(el("guestNetStatus"))el("guestNetStatus").textContent=guestNet?
  ("شبكة الضيوف «"+guestNet.ssid+"»: "+(guestNet.enabled?"تعمل الآن ✓":"موقوفة")):"حالة شبكة الضيوف: اربط المودم أولًا";
 syncPlusWifiInputs();
 renderCoverage();
 renderScreenReport();
 previewWeeklyReport();
 renderWeeklyTimetable();
 if(typeof renderSchedules==="function")renderSchedules();
 if(window.applyServiceLocks)applyServiceLocks();
}
var _refresh=window.refreshServices;
window.refreshServices=function(announce){
 if(typeof _refresh!=="function"){renderPlus();return Promise.resolve(null);}
 return _refresh(announce).then(function(j){renderPlus();
  if(window.applyServiceLocks)applyServiceLocks();return j})
 .catch(function(e){renderPlus();
  if(window.applyServiceLocks)applyServiceLocks();throw e});};
window.renderPlus=renderPlus;
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){renderPlus();});
else renderPlus();
})();
