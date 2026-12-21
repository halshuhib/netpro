// NetPro v3.28.14 — subscriber services completion (Hussein list + expert adds).
// Honest labels: anything not proven on the modem shows «قيد الإثبات».
(function(){
"use strict";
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
function svcState(){return (state&&state.serviceState)||{speedLimits:[],siteRules:[],rebootSchedule:{enabled:false,time:"04:00"}}}
function saveRules(patch,msg){
 var body=Object.assign({},svcState(),patch);
 return pair().then(function(){return req("/api/service-rules",body,15000)})
 .then(function(j){if(state)state.serviceState=j.serviceState;toast(msg||j.message);renderPlus();return j})
 .catch(function(e){toast("تعذر الحفظ: "+e.message)});}
function saveRulesList(rules,msg){
 return pair().then(function(){return req("/api/schedules",{schedules:rules},15000)})
 .then(function(j){toast(msg||j.message);return refreshServices(false)})
 .catch(function(e){toast("تعذر حفظ الجدولة: "+e.message)});}

/* ---------- schedule form: weekly days + kind + group/network targets ---------- */
function enhanceScheduleForm(){
 var sel=el("scheduleTarget");if(!sel||el("scheduleDays"))return;
 var grid=sel.closest(".grid");if(!grid)return;
 var wrap=document.createElement("div");wrap.className="sm:col-span-2 lg:col-span-4 space-y-3";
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
 var sel=el("scheduleTarget");if(!sel||!state)return;
 var cur=sel.value,devices=state.devices||[];
 var nets=((state.modem||{}).networks)||[];
 sel.innerHTML="<option value='all-wifi'>كامل الواي فاي (كل الشبكات)</option>"+
  nets.map(function(n){return "<option value='net:"+esc((n.indexes||[]).join(","))+"'>شبكة: "+esc(n.ssid)+(n.guest?" (ضيوف)":"")+"</option>"}).join("")+
  "<option value='guest'>شبكة الضيوف</option>"+
  CATS.map(function(c){return "<option value='group:"+esc(c)+"'>مجموعة: "+esc(c)+"</option>"}).join("")+
  devices.map(function(d){return "<option value='"+esc(d.mac)+"'>"+esc(d.name)+" ("+esc(d.mac)+")</option>"}).join("");
 if(cur)sel.value=cur;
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
 var rules=((state&&state.schedules)||[]).slice();rules.push(rule);
 saveRulesList(rules,"حُفظت الجدولة: "+label+" — "+daysText(days)+" من "+from+" إلى "+to+". التنفيذ على المودم قيد الإثبات حتى تراه فعليًا.");};
window.renderSchedules=function(){
 var host=el("scheduleList");
 if(!host){var cardEl=el("scheduleTarget");if(!cardEl)return;
  host=document.createElement("div");host.id="scheduleList";host.className="mt-4 space-y-2 text-sm";
  var parent=cardEl.closest(".bg-white,.dark\\:bg-slate-900");if(parent)parent.appendChild(host);}
 var rules=(state&&state.schedules)||[];
 host.innerHTML=rules.length?rules.map(function(r,i){
  var who=r.target==="all-wifi"?"كامل الواي فاي":r.target==="guest"?"شبكة الضيوف":
   r.target==="group"?"مجموعة "+(r.category||"--"):r.target==="network"?"شبكة واحدة":(r.mac||"--");
  return "<div class='flex flex-wrap items-center justify-between gap-2 border rounded-lg p-3'><span><strong>"+esc(r.label||"فترة إيقاف")+"</strong> "+
  esc(who)+" — "+esc(daysText(r.days))+" — "+esc(r.from)+" إلى "+esc(r.to)+" — "+esc(r.status||"محفوظة")+
  (r.error?" ("+esc(r.error)+")":"")+"</span>"+
  "<span class='flex gap-2'><button onclick='toggleSchedule("+i+")' class='px-3 py-1 rounded border text-xs font-bold'>"+
  (r.enabled===false?"تفعيل الفترة":"إيقاف الفترة")+"</button>"+
  "<button onclick='deleteSchedule("+i+")' class='px-3 py-1 rounded bg-red-600 text-white text-xs font-bold'>حذف الفترة</button></span></div>";
 }).join(""):"<p class='text-slate-500'>لا فترات جدولة محفوظة بعد.</p>";};
window.toggleSchedule=function(i){if(!['parental-schedule','wifi-schedule','weekly-schedule'].some(function(id){return serviceAccess(id).allowed})){guardService('parental-schedule');return;}
 var rules=((state&&state.schedules)||[]).slice();if(!rules[i])return;
 rules[i]=Object.assign({},rules[i],{enabled:rules[i].enabled===false,lastApplied:""});
 saveRulesList(rules,rules[i].enabled?"فُعّلت فترة الجدولة":"أُوقفت فترة الجدولة مؤقتًا دون حذفها");};

/* ---------- prayer times ---------- */
var PRAYERS=[["الفجر","04:30"],["الظهر","12:00"],["العصر","15:15"],["المغرب","17:45"],["العشاء","19:15"]];
window.savePrayerRules=async function(){if(!guardService('prayer-study'))return;
 var dur=Math.max(5,Math.min(120,+el("prayerDur").value||20));
 var target=el("prayerTarget").value;
 var rules=((state&&state.schedules)||[]).filter(function(r){return r.kind!=="prayer"});
 PRAYERS.forEach(function(p,i){
  var t=el("prayer"+i).value;if(!t)return;
  var end=new Date("2000-01-01T"+t+":00");end.setMinutes(end.getMinutes()+dur);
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
 if(!await netproConfirm("إلغاء فترات الصلوات","حذف فترات إيقاف الصلوات الخمس المحفوظة؟","حذف الفترات",true))return;
 saveRulesList(((state&&state.schedules)||[]).filter(function(r){return r.kind!=="prayer"}),
  "حُذفت فترات الصلوات؛ بقية الجدولة كما هي.");};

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
 var rules=((state&&state.schedules)||[]).slice();
 rules.push({id:Date.now().toString(36),label:p.label,kind:p.kind,days:[0,1,2,3,4,5,6],
  from:p.from,to:p.to,enabled:true,target:p.target,mac:"",category:p.category||"",indexes:[]});
 saveRulesList(rules,"فُعّل "+p.label+" كجدولة يومية "+p.from+"–"+p.to+"؛ عدّل أوقاته من الجدولة متى شئت.");};

/* ---------- groups ---------- */
window.groupAction=async function(cat,blocked){if(!guardService('device-groups'))return;
 var macs=((state&&state.devices)||[]).filter(function(d){return d.category===cat}).map(function(d){return d.mac});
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
 refreshServices(false).catch(function(){});};

/* ---------- speed limit + site rules (saved, honestly unproven) ---------- */
window.saveSpeedLimit=function(){if(!guardService('device-speed-limit'))return;
 var mac=el("slDevice").value,down=+el("slDown").value||0,up=+el("slUp").value||0;
 if(!mac){toast("اختر جهازًا حقيقيًا من القائمة");return}
 if(down<=0&&up<=0){toast("أدخل حد تنزيل أو رفع أكبر من صفر");return}
 var dev=((state&&state.devices)||[]).filter(function(d){return d.mac===mac})[0];
 var list=(svcState().speedLimits||[]).filter(function(r){return r.mac!==mac});
 list.push({mac:mac,name:dev?dev.name:mac,downMbps:down,upMbps:up});
 saveRules({speedLimits:list},"حُفظ حد سرعة "+(dev?dev.name:mac)+": تنزيل "+down+" / رفع "+up+" Mbps — قيد الإثبات على المودم، لن يُدّعى تطبيقه قبل إثباته حيًا.");};
window.deleteSpeedLimit=function(mac){if(!guardService('device-speed-limit'))return;
 saveRules({speedLimits:(svcState().speedLimits||[]).filter(function(r){return r.mac!==mac})},
  "حُذف حد سرعة الجهاز");};
window.saveSiteRule=function(){if(!['dns-sites','site-time-block'].some(function(id){return serviceAccess(id).allowed})){guardService('dns-sites');return;}
 var site=el("siteName").value.trim().toLowerCase().replace(/^https?:\/\//,"").replace(/\/.*$/,"");
 var from=el("siteFrom").value,to=el("siteTo").value,cat=el("siteGroup").value;
 if(!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(site)){toast("أدخل اسم موقع صحيحًا مثل youtube.com");return}
 if(!from||!to||from===to){toast("حدد فترة حظر الموقع من ساعة إلى ساعة مختلفة");return}
 var list=(svcState().siteRules||[]).slice();
 list.push({site:site,target:"group",category:cat,mac:"",from:from,to:to,days:readDays("site")});
 saveRules({siteRules:list},"حُفظت قاعدة حظر "+site+" على مجموعة "+cat+" من "+from+" إلى "+to+" — قيد الإثبات على المودم.");};
window.deleteSiteRule=function(i){if(!['dns-sites','site-time-block'].some(function(id){return serviceAccess(id).allowed})){guardService('dns-sites');return;}
 var list=(svcState().siteRules||[]).slice();list.splice(i,1);
 saveRules({siteRules:list},"حُذفت قاعدة حظر الموقع");};

/* ---------- reboot ---------- */
window.rebootModemNow=async function(btn){if(!guardService('modem-reboot'))return;
 if(!await netproConfirm("إعادة تشغيل المودم الآن",
  "سيعيد المودم تشغيله وينقطع الإنترنت عن كل الأجهزة دقائق ثم يعود، ويعيد الوسيط الربط تلقائيًا. متابعة؟",
  "إعادة التشغيل الآن",true))return;
 var done=busy(btn,"جارٍ إرسال إعادة التشغيل…");
 pair().then(function(){return req("/api/apply",{action:"modem.reboot",confirmed:true},30000)})
 .then(function(j){toast(j.message)})
 .catch(function(e){toast("تعذر إعادة التشغيل: "+e.message)}).finally(done);};
window.saveRebootSchedule=function(){if(!guardService('modem-reboot'))return;
 var on=el("rebootDailyOn").checked,t=el("rebootDailyTime").value||"04:00";
 saveRules({rebootSchedule:{enabled:on,time:t}},
  on?"فُعّلت إعادة تشغيل المودم يوميًا الساعة "+t+" ما دام الوسيط يعمل والمودم مربوطًا — قيد الإثبات حيًا"
    :"أُوقفت إعادة التشغيل اليومية المجدولة");};

/* ---------- wifi passwords + guest toggle ---------- */
function netByKind(kind){
 var nets=((state&&state.modem&&state.modem.networks)||[]).filter(function(n){return !n.guest});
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
  toast("غُيّرت كلمة مرور «"+net.ssid+"» على المودم؛ أعد توصيل أجهزتها بالكلمة الجديدة. قيد الإثبات حتى تراها متصلة بها.");
  return refreshServices(false);})
 .catch(function(e){toast("تعذر تغيير كلمة المرور: "+e.message)});};
window.toggleGuestNet=async function(btn){if(!guardService('guest-qr'))return;
 var guest=((state&&state.modem&&state.modem.networks)||[]).filter(function(n){return n.guest})[0];
 if(!guest){toast("اربط المودم أولًا؛ لم تظهر شبكة ضيوف منه");return}
 var target=!guest.enabled;
 if(!await netproConfirm((target?"تشغيل":"إيقاف")+" شبكة الضيوف",
  (target?"تشغيل":"إيقاف")+" شبكة الضيوف «"+guest.ssid+"» على المودم فعليًا؟ الزر المعاكس يعيدها.",
  target?"تشغيل الضيوف":"إيقاف الضيوف",!target))return;
 var done=busy(btn,"جارٍ التنفيذ على المودم…");
 pair().then(function(){return req("/api/apply",{action:"guest.update",enabled:target,confirmed:true},25000)})
 .then(function(j){toast(j.message);return refreshServices(false);})
 .catch(function(e){toast("تعذر تغيير شبكة الضيوف: "+e.message)}).finally(done);};

/* ---------- backup restore ---------- */
window.restoreBackup=function(input){if(!guardService('backup-restore'))return;
 var file=input.files&&input.files[0];if(!file)return;
 file.text().then(async function(text){
  var backup;try{backup=JSON.parse(text)}catch(e){toast("الملف ليس نسخة احتياطية صالحة");return}
  if(!await netproConfirm("استعادة نسخة احتياطية",
   "استعادة تسميات الأجهزة والجدولة والقواعد من «"+file.name+"»؟ ستحل محل الحالية في الوسيط. إعدادات المودم نفسه لا تُستعاد لأن النسخة بلا كلمات مرور.",
   "استعادة النسخة",true))return;
  pair().then(function(){return req("/api/restore",{backup:backup,confirmed:true},20000)})
  .then(function(j){toast(j.message);return refreshServices(false);})
  .catch(function(e){toast("تعذرت الاستعادة: "+e.message)});});
 input.value="";};

/* ---------- alerts, report, security, coverage ---------- */
window.checkAlertsNow=function(btn){if(!['new-device-alert','outage-alert'].some(function(id){return serviceAccess(id).allowed})){guardService('new-device-alert');return;}
 var done=busy(btn,"جارٍ الفحص…");
 pair().then(function(){return req("/api/alerts/check",{},20000)})
 .then(function(j){
  toast(j.newAlerts&&j.newAlerts.length?("تنبيهات جديدة: "+j.newAlerts.map(function(a){return a.title}).join("، "))
   :"لا تنبيهات جديدة؛ الإنترنت "+(j.internet?"يعمل":"منقطع")+" والأجهزة المعروفة "+(j.deviceMacs||[]).length);
  return refreshServices(false);})
 .catch(function(e){toast("تعذر فحص التنبيهات: "+e.message)}).finally(done);};
function alertsHtml(){
 var alerts=((state&&state.dashboard&&state.dashboard.alerts)||[]).slice().reverse();
 if(!alerts.length)return "<p class='text-sm text-slate-500'>لا تنبيهات بعد. الوسيط يراقب كل دقيقة: جهاز جديد، انقطاع الإنترنت، وعودته — وتظهر هنا.</p>";
 return alerts.slice(0,15).map(function(a){
  return "<div class='flex flex-wrap justify-between gap-2 border-b border-slate-100 dark:border-slate-800 py-2 text-sm'>"+
  "<span><strong>"+esc(a.title||"تنبيه")+"</strong> — "+esc(a.detail||"")+"</span><span class='text-slate-500'>"+esc(a.at||"")+"</span></div>";}).join("");}
window.weeklyReport=function(){if(!['screen-report','weekly-report'].some(function(id){return serviceAccess(id).allowed})){guardService('screen-report');return;}
 var hist=[];try{hist=JSON.parse(localStorage.getItem("netpro-speed-history-v1")||"[]")}catch(e){}
 var week=hist.filter(function(r){return Date.now()-new Date(r.at).getTime()<7*864e5});
 var alerts=((state&&state.dashboard&&state.dashboard.alerts)||[])
  .filter(function(a){return Date.now()-new Date(a.at).getTime()<7*864e5});
 var devices=(state&&state.devices)||[];
 var avg=function(k){return week.length?Math.round(week.reduce(function(n,r){return n+(+r[k]||0)},0)/week.length*10)/10:null};
 var lines=["تقرير NetPro الأسبوعي — "+new Date().toLocaleString("ar-SA-u-nu-latn"),
  "قياسات سرعة هذا الأسبوع: "+week.length+(week.length?" — متوسط تنزيل "+avg("down")+" / رفع "+avg("up")+" Mbps / استجابة "+avg("ping")+" ms":" (شغّل فحص السرعة ليبدأ التقرير)"),
  "أجهزة ظاهرة الآن: "+devices.length+" — محظورة: "+devices.filter(function(d){return d.blocked}).length,
  "تنبيهات الأسبوع: "+alerts.length+" (جديد: "+alerts.filter(function(a){return a.kind==="new-device"}).length+
   "، انقطاع: "+alerts.filter(function(a){return a.kind==="outage"}).length+
   "، عودة: "+alerts.filter(function(a){return a.kind==="back"}).length+")",
  "فترات جدولة محفوظة: "+(((state&&state.schedules)||[]).length),
  "ملاحظة صادقة: استهلاك كل جهاز ووقت ذروته لا يعرضهما المودم بعد، فيظهران -- لا أرقامًا وهمية."];
 var host=el("weeklyReportOut");
 if(host)host.innerHTML=lines.map(function(l){return "<div class='py-1'>"+esc(l)+"</div>"}).join("");
 download("netpro-weekly-report.txt",lines.join("\n"));
 toast("وُلّد التقرير الأسبوعي من بياناتك الحقيقية ونُزّل");};
window.securityCheck=function(){if(!guardService('security-check'))return;
 var nets=((state&&state.modem&&state.modem.networks)||[]);
 var out=[];
 if(!nets.length)out.push("اربط المودم أولًا لفحص شبكاته الحقيقية.");
 nets.forEach(function(n){
  var mode=String(n.authMode||"").toUpperCase();
  if(!mode)out.push("«"+n.ssid+"»: نوع الحماية غير معروض من المودم — تحقق من صفحة المودم.");
  else if(/OPEN|NONE|NOENCRYPTION/.test(mode))out.push("⚠️ «"+n.ssid+"» شبكة مفتوحة بلا كلمة مرور! ضع لها كلمة مرور قوية فورًا من شاشة الواي فاي.");
  else if(/WEP/.test(mode))out.push("⚠️ «"+n.ssid+"» بحماية WEP القديمة الضعيفة؛ غيّرها إلى WPA2/WPA3 من صفحة المودم.");
  else out.push("✓ «"+n.ssid+"» محمية بـ"+mode+(n.enabled?" وتعمل الآن":" وموقوفة")+".");
  if(n.broadcast===false)out.push("«"+n.ssid+"» مخفية البث.");});
 var host=el("securityOut");
 if(host)host.innerHTML=out.map(function(l){return "<div class='py-1'>"+esc(l)+"</div>"}).join("");
 toast("اكتمل فحص أمان الشبكات من بيانات المودم الحقيقية");};
window.checkPwdStrength=function(){
 var v=el("pwdCheck").value;var score=0;
 if(v.length>=8)score++;if(v.length>=12)score++;
 if(/[a-z]/.test(v)&&/[A-Z]/.test(v))score++;
 if(/\d/.test(v))score++;if(/[^A-Za-z0-9]/.test(v))score++;
 if(/^(123|password|admin|qwerty)/i.test(v))score=Math.min(score,1);
 var label=["ضعيفة جدًا — غيّرها","ضعيفة","متوسطة","جيدة","قوية","قوية جدًا"][score];
 el("pwdCheckOut").textContent=v?("قوة كلمة المرور: "+label+" ("+v.length+" حرفًا). الفحص في متصفحك فقط ولا تُرسل لأي مكان."):"أدخل كلمة مرور لفحص قوتها محليًا.";};
var COV_KEY="netpro-coverage-map-v1";
function covData(){try{return JSON.parse(localStorage.getItem(COV_KEY)||"{}")}catch(e){return{}}}
window.covToggle=function(i){if(!guardService('coverage-map'))return;
 var d=covData();d[i]=d[i]==="weak"?"good":d[i]==="good"?"":"weak";
 localStorage.setItem(COV_KEY,JSON.stringify(d));renderCoverage();};
function renderCoverage(){
 var host=el("coverageGrid");if(!host)return;var d=covData();
 var rooms=["المجلس","الصالة","المطبخ","غرفة النوم","غرفة الأبناء","المكتب","الحوش","الدور العلوي","الملحق"];
 host.innerHTML=rooms.map(function(r,i){
  var st=d[i]||"";
  return "<button onclick='covToggle("+i+")' class='border rounded-xl p-4 font-bold text-sm "+
  (st==="weak"?"bg-red-100 text-red-800 border-red-300":st==="good"?"bg-emerald-100 text-emerald-800 border-emerald-300":"")+"'>"+
  r+"<span class='block text-xs font-normal mt-1'>"+(st==="weak"?"نقطة ضعف — تحتاج مقويًا":st==="good"?"تغطية جيدة":"اضغط لتحديد حالتها")+"</span></button>";}).join("");
 var weak=rooms.filter(function(r,i){return d[i]==="weak"});
 var out=el("coverageOut");
 if(out)out.textContent=weak.length?("نقاط الضعف عندك: "+weak.join("، ")+". ضع مقوي Mesh في منتصف الطريق بين المودم وأبعد نقطة ضعف، لا داخل نقطة الضعف نفسها.")
  :"حدّد كل غرفة بالضغط عليها: مرة نقطة ضعف، ومرة تغطية جيدة، لترسم خريطة بيتك بنفسك.";}

/* ---------- panels ---------- */
function deviceOptions(){
 return ((state&&state.devices)||[]).map(function(d){
  return "<option value='"+esc(d.mac)+"'>"+esc(d.name)+" ("+esc(d.mac)+")</option>"}).join("");}
function renderPlus(){
 enhanceScheduleForm();rebuildTargets();
 var s4=el("s4"),s3=el("s3"),s5=el("s5");
 if(s4&&!el("plusPrayer")){
  var d=document.createElement("div");d.className="space-y-6";
  d.innerHTML=
  card("plusPrayer","🕌 حظر أوقات الصلوات الخمس والمذاكرة والاختبارات",
   "مواقيت قابلة للضبط حسب مدينتك؛ يُوقف الهدف مدة تحددها من كل صلاة. فترات المذاكرة والاختبارات من نموذج الجدولة أعلاه باختيار نوع الفترة وأيامها.",
   "<div class='grid grid-cols-2 sm:grid-cols-5 gap-3'>"+PRAYERS.map(function(p,i){
     return inp("prayer"+i,p[0],"time",p[1])}).join("")+"</div>"+
   "<div class='grid grid-cols-1 sm:grid-cols-3 gap-3'>"+inp("prayerDur","مدة الإيقاف بالدقائق","number","20","min='5' max='120'")+
   "<label class='text-sm font-bold block'>الهدف<select id='prayerTarget' class='mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'></select></label>"+
   "<div class='flex items-end gap-2'>"+btn("حفظ فترات الصلوات","savePrayerRules()")+
   btn("حذف فترات الصلوات","clearPrayerRules()","border border-slate-300 dark:border-slate-700")+"</div></div>")+
  card("plusModes","⚡ أوضاع جاهزة بضغطة واحدة",
   "كل وضع يضيف فترة جدولة واضحة يمكنك تعديلها أو حذفها، ووضع الضيوف يشغّل شبكتهم فعليًا.",
   "<div class='flex flex-wrap gap-3'>"+btn("🌙 وضع النوم 23:00–06:00","applyMode('sleep')")+
   btn("📚 وضع المذاكرة 16:00–18:00","applyMode('study')")+
   btn("💼 وضع العمل: إيقاف الضيوف 08:00–14:00","applyMode('work')")+
   btn("👥 وضع الضيوف: تشغيل شبكتهم","applyMode('guest')","bg-emerald-600 hover:bg-emerald-700 text-white")+"</div>")+
  card("plusGroups","👨‍👩‍👧‍👦 إدارة الأجهزة بالمجموعة",
   "صنّف كل جهاز من الجدول أعلاه (الأب/الأم/الابن/الابنة/ضيف/أجهزة ذكية) ثم احظر المجموعة كلها أو فك حظرها، أو جدولها من نموذج الجدولة باختيار «مجموعة».",
   "<div class='flex flex-wrap gap-3'>"+CATS.map(function(c){
     return "<span class='flex gap-1'><button onclick=\"groupAction('"+c+"',true)\" class='px-3 py-2 rounded-lg bg-red-600 text-white font-bold text-xs'>حظر "+c+"</button>"+
     "<button onclick=\"groupAction('"+c+"',false)\" class='px-3 py-2 rounded-lg bg-emerald-600 text-white font-bold text-xs'>فك حظر "+c+"</button></span>"}).join("")+"</div>")+
  card("plusLimits","🐢 حد سرعة لكل جهاز — قيد الإثبات",
   "احفظ حد تنزيل/رفع لكل جهاز؛ تطبيقه على المودم قيد الإثبات حيًا ولن يُدّعى قبل إثباته على جهازك.",
   "<div class='grid grid-cols-1 sm:grid-cols-4 gap-3'>"+
   "<label class='text-sm font-bold block'>الجهاز<select id='slDevice' class='mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'></select></label>"+
   inp("slDown","حد التنزيل Mbps","number","10","min='0'")+inp("slUp","حد الرفع Mbps","number","5","min='0'")+
   "<div class='flex items-end'>"+btn("حفظ حد السرعة","saveSpeedLimit()")+"</div></div><div id='slList' class='text-sm space-y-2'></div>")+
  card("plusSites","🚫 حظر مواقع بأوقات محددة — قيد الإثبات",
   "قاعدة لكل موقع ومجموعة وفترة وأيام؛ تنفيذها على المودم قيد الإثبات حيًا.",
   "<div class='grid grid-cols-1 sm:grid-cols-4 gap-3'>"+inp("siteName","الموقع","text","","placeholder='youtube.com' dir='ltr'")+
   "<label class='text-sm font-bold block'>المجموعة<select id='siteGroup' class='mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'>"+
   CATS.map(function(c){return "<option>"+c+"</option>"}).join("")+"</select></label>"+
   inp("siteFrom","من الساعة","time","16:00")+inp("siteTo","إلى الساعة","time","18:00")+"</div>"+
   daysHtml("site",[0,1,2,3,4,5,6])+
   "<div>"+btn("حفظ قاعدة حظر الموقع","saveSiteRule()")+"</div><div id='siteList' class='text-sm space-y-2'></div>");
  s4.appendChild(d);
 }
 if(s3&&!el("plusAlerts")){
  var d3=document.createElement("div");d3.className="space-y-6";
  d3.innerHTML=
  card("plusAlerts","🔔 تنبيهات الشبكة: جهاز جديد وانقطاع وعودة",
   "الوسيط يفحص كل دقيقة فعليًا ويسجل التنبيه هنا؛ لا تنبيه وهمي.",
   "<div>"+btn("افحص التنبيهات الآن","checkAlertsNow(this)")+"</div><div id='alertsList'></div>")+
  card("plusReport","📊 التقرير الأسبوعي",
   "من قياسات سرعتك وتنبيهاتك وأجهزتك الحقيقية فقط؛ ما لا يعرضه المودم يظهر --.",
   "<div>"+btn("ولّد التقرير الأسبوعي ونزّله","weeklyReport()")+"</div><div id='weeklyReportOut' class='text-sm font-bold'></div>")+
  card("plusSecurity","🛡️ فحص أمان الشبكة وكلمة المرور",
   "يكشف الشبكة المفتوحة والحماية الضعيفة من بيانات مودمك، وقوة كلمة مرور تفحصها محليًا دون إرسالها.",
   "<div class='flex flex-wrap gap-3 items-end'>"+btn("افحص أمان شبكاتي","securityCheck()")+
   "<label class='text-sm font-bold block flex-1 min-w-52'>افحص قوة كلمة مرور (محليًا فقط)"+
   "<input id='pwdCheck' type='password' oninput='checkPwdStrength()' class='mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'></label></div>"+
   "<div id='securityOut' class='text-sm font-bold'></div><div id='pwdCheckOut' class='text-sm font-bold'></div>")+
  card("plusCoverage","🗺️ خريطة تغطية المنزل ونقاط الضعف",
   "ارسم خريطة بيتك بالضغط على كل غرفة، مع حاسبة التغطية في الخدمات المجانية.",
   "<div id='coverageGrid' class='grid grid-cols-2 sm:grid-cols-3 gap-3'></div><div id='coverageOut' class='text-sm font-bold'></div>");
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
  card("plusWifiPwd","🔑 كلمات مرور الشبكات وشبكة الضيوف",
   "غيّر كلمة مرور 2.4GHz أو 5GHz على المودم، وشغّل شبكة الضيوف أو أوقفها بزر ومعاكسه. أسماء الشبكات من البطاقة أعلاه.",
   "<div class='grid grid-cols-1 sm:grid-cols-2 gap-4'>"+
   "<div class='space-y-2'>"+inp("wifi24Pwd","كلمة مرور 2.4GHz الجديدة","password","","autocomplete='new-password'")+
   btn("تغيير كلمة مرور 2.4GHz","saveWifiPassword('24')")+"</div>"+
   "<div class='space-y-2'>"+inp("wifi5Pwd","كلمة مرور 5GHz الجديدة","password","","autocomplete='new-password'")+
   btn("تغيير كلمة مرور 5GHz","saveWifiPassword('5')")+"</div></div>"+
   "<div class='flex flex-wrap items-center gap-3'><span id='guestNetStatus' class='font-bold text-sm'>حالة شبكة الضيوف: --</span>"+
   btn("تشغيل/إيقاف شبكة الضيوف","toggleGuestNet(this)","bg-emerald-600 hover:bg-emerald-700 text-white")+"</div>")+
  card("plusBackup","💾 نسخة احتياطية للإعدادات واستعادتها",
   "النسخة تحفظ تسميات الأجهزة والجدولة والقواعد وسجل السرعة دون كلمات مرور. الاستعادة تعيدها للوسيط فعليًا.",
   "<div class='flex flex-wrap gap-3 items-center'>"+btn("تنزيل نسخة احتياطية","exportBackup()")+
   "<label class='px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold text-sm cursor-pointer'>استعادة نسخة احتياطية"+
   "<input type='file' accept='application/json,.json' class='hidden' onchange='restoreBackup(this)'></label></div>");
  s5.appendChild(d5);
 }
 // dynamic bits
 var pt=el("prayerTarget"),sel=el("scheduleTarget");
 if(pt&&sel)pt.innerHTML=sel.innerHTML;
 var sl=el("slDevice");if(sl)sl.innerHTML=deviceOptions()||"<option value=''>لا أجهزة ظاهرة بعد</option>";
 var sll=el("slList");
 if(sll){var lims=svcState().speedLimits||[];
  sll.innerHTML=lims.length?lims.map(function(r){
   return "<div class='flex flex-wrap justify-between gap-2 border rounded-lg p-3'><span><strong>"+esc(r.name||r.mac)+"</strong> — تنزيل "+
   r.downMbps+" / رفع "+r.upMbps+" Mbps — "+esc(r.status||"قيد الإثبات")+"</span>"+
   "<button onclick=\"deleteSpeedLimit('"+esc(r.mac)+"')\" class='px-3 py-1 rounded bg-red-600 text-white text-xs font-bold'>حذف الحد</button></div>"}).join("")
   :"<p class='text-slate-500'>لا حدود سرعة محفوظة بعد.</p>";}
 var stl=el("siteList");
 if(stl){var sites=svcState().siteRules||[];
  stl.innerHTML=sites.length?sites.map(function(r,i){
   return "<div class='flex flex-wrap justify-between gap-2 border rounded-lg p-3'><span><strong dir='ltr'>"+esc(r.site)+"</strong> — مجموعة "+
   esc(r.category)+" — "+esc(daysText(r.days))+" — "+esc(r.from)+" إلى "+esc(r.to)+" — "+esc(r.status||"قيد الإثبات")+"</span>"+
   "<button onclick='deleteSiteRule("+i+")' class='px-3 py-1 rounded bg-red-600 text-white text-xs font-bold'>حذف القاعدة</button></div>"}).join("")
   :"<p class='text-slate-500'>لا قواعد حظر مواقع محفوظة بعد.</p>";}
 var al=el("alertsList");if(al)al.innerHTML=alertsHtml();
 var rs=svcState().rebootSchedule||{};
 if(el("rebootDailyOn"))el("rebootDailyOn").checked=!!rs.enabled;
 if(el("rebootDailyTime")&&rs.time)el("rebootDailyTime").value=rs.time;
 if(el("rebootStatus"))el("rebootStatus").textContent=rs.enabled?
  ("إعادة التشغيل اليومية مفعلة الساعة "+(rs.time||"04:00")+(rs.status?" — "+rs.status:"")+" — قيد الإثبات حيًا")
  :"إعادة التشغيل اليومية موقوفة.";
 var guest=((state&&state.modem&&state.modem.networks)||[]).filter(function(n){return n.guest})[0];
 if(el("guestNetStatus"))el("guestNetStatus").textContent=guest?
  ("شبكة الضيوف «"+guest.ssid+"»: "+(guest.enabled?"تعمل الآن ✓":"موقوفة")):"حالة شبكة الضيوف: اربط المودم أولًا";
 renderCoverage();
 if(typeof renderSchedules==="function")renderSchedules();
 if(window.applyServiceLocks)applyServiceLocks();
}
var _refresh=window.refreshServices;
window.refreshServices=function(announce){
 return _refresh(announce).then(function(j){renderPlus();
  if(window.applyServiceLocks)applyServiceLocks();return j})
 .catch(function(e){renderPlus();
  if(window.applyServiceLocks)applyServiceLocks();throw e});};
document.addEventListener("DOMContentLoaded",function(){renderPlus();});
})();
