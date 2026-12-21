// Hussein design bridge: exact uploaded theme, every service wired for real.
(function(){
"use strict";
var base="http://127.0.0.1:8765",token=null,audio=null,state=null,coupon=null;
function $(id){return document.getElementById(id)}
function esc(x){return String(x==null?"":x).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function toast(m){if(window.showToast)showToast(m)}
function req(path,data,timeout,retried){
 var ctl=window.AbortController?new AbortController():null;
 var t=ctl?setTimeout(function(){ctl.abort()},timeout||20000):null;
 var o={method:data?"POST":"GET",headers:{"Content-Type":"application/json","X-NetPro-Page":"1"},mode:"cors",credentials:"omit",cache:"no-store",signal:ctl?ctl.signal:undefined};
 if(token)o.headers["X-NetPro-Token"]=token;
 if(data)o.body=JSON.stringify(data);
 try{o.targetAddressSpace="loopback"}catch(e){}
 return fetch(base+path,o).then(function(r){return r.json().then(function(j){j._status=r.status;
   if(r.status===401&&!retried&&path.indexOf("/api/pair")!==0){token="";return pair(true).then(function(){return req(path,data,timeout,true)})}
   if(!j.ok)throw new Error(j.error||("HTTP "+r.status));return j})})
 .catch(function(e){if(e.name==="AbortError")throw new Error("انتهت مهلة الوسيط؛ تأكد أنه يعمل على كمبيوترك");throw e})
 .finally(function(){if(t)clearTimeout(t)});
}
var agentVersion="";
function scanPorts(){
 var ports=[];for(var i=8765;i<=8784;i++)ports.push(i);
 return Promise.all(ports.map(function(port){
  var ctl=window.AbortController?new AbortController():null;
  var t=ctl?setTimeout(function(){ctl.abort()},1200):null;
  var o={headers:{"X-NetPro-Page":"1"},mode:"cors",credentials:"omit",cache:"no-store",signal:ctl?ctl.signal:undefined};
  try{o.targetAddressSpace="loopback"}catch(e){}
  return fetch("http://127.0.0.1:"+port+"/api/health",o).then(function(r){return r.json()})
   .then(function(h){return (h&&h.ok&&h.service==="netpro-agent")?{port:port,version:h.version||""}:null})
   .catch(function(){return null}).finally(function(){if(t)clearTimeout(t)});
 })).then(function(found){
  found=found.filter(Boolean);
  if(!found.length)throw new Error("لم يُعثر على وسيط NetPro على كمبيوترك؛ شغّل المثبّت أو حدّثه ثم أعد المحاولة");
  found.sort(function(a,b){return String(b.version).localeCompare(String(a.version),undefined,{numeric:true})});
  base="http://127.0.0.1:"+found[0].port;return found[0];
 });
}
function pair(force){
 if(token&&!force)return Promise.resolve({version:agentVersion});
 if(force)token="";
 return scanPorts().then(function(){return req("/api/health",null,3000)}).then(function(h){
   if(!h.ok||h.service!=="netpro-agent")throw new Error("الوسيط غير جاهز على كمبيوترك");
   agentVersion=h.version||"";
   return req("/api/pair-auto",{},3000);
 }).then(function(j){if(!j.token)throw new Error("لم يمنح الوسيط جلسة اقتران");token=j.token;
  var b=$("agentBadge");if(b)b.textContent="يعمل الآن v"+agentVersion;
  return {version:agentVersion};});
}
function badge(text,ok){var b=$("modemLinkBadge");if(!b)return;b.textContent=text;
 b.className="px-3 py-1.5 rounded-full text-xs font-bold "+(ok?"bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300":"bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300");}
function busy(btn,label){if(!btn)return function(){};var old=btn.textContent;btn.disabled=true;btn.textContent=label||"جارٍ التنفيذ…";
 return function(){btn.disabled=false;btn.textContent=old}}
function pickFive(main){
 var cand=main.slice(1);
 cand.sort(function(a,b){
  function score(n){var v=0;if(/_5g$/i.test(n.ssid))v+=4;if((n.bands||[]).join(" ").indexOf("5")>=0)v+=3;
   if(n.enabled)v+=2;if(/^H155/i.test(n.ssid))v-=5;return v}
  return score(b)-score(a);});
 return cand[0]||null;}
function renderState(){
 if(!state)return;
 var modem=state.modem,devices=state.devices||[],dash=state.dashboard||{};
 if($("kpiModemState"))$("kpiModemState").textContent=modem?"متصل فعليًا":"غير مربوط";
 if($("kpiModemModel"))$("kpiModemModel").textContent=modem?((modem.model||"مودم")+" — "+(modem.address||"")):(state.modemError||"اربط المودم من شاشة الواي فاي");
 if($("kpiDevices"))$("kpiDevices").textContent=String(devices.length);
 var hist=dash.speedHistory||[],last=hist[hist.length-1];
 if(last&&$("kpiPing")){$("kpiPing").textContent=(last.ping==null?"--":last.ping+" ms");
  $("kpiSpeed").textContent="تنزيل "+last.down+" / رفع "+last.up+" Mbps";
  if($("speedBadge"))$("speedBadge").textContent="⚡ "+last.down+"↓ / "+last.up+"↑ Mbps";}
 // Group same-name interfaces (Wi-Fi + cable) into one row
 var grouped={},order=[];
 devices.forEach(function(d){var k=(d.name||d.mac).toLowerCase();
  if(!grouped[k]){grouped[k]=Object.assign({},d,{ifaces:[]});order.push(k);}
  grouped[k].ifaces.push((d.wired?"كيبل":"واي فاي")+" "+d.mac);
  if(d.blocked)grouped[k].blocked=true;});
 devices=order.map(function(k){return grouped[k]});
 var body=$("devicesBody");
 if(body){
  body.innerHTML=devices.length?devices.map(function(d){
   var sched=(state.schedules||[]).filter(function(r){return r.mac===d.mac}).map(function(r){return r.from+"–"+r.to}).join("، ")||"لا جدولة";
   return "<tr><td class='p-3.5 font-bold'>"+esc(d.name)+"<div class='text-xs font-normal text-slate-500'>"+esc(d.type||"")+" "+esc(d.vendor||"")+ "<br>"+esc((d.ifaces||[]).join(" • "))+"</div></td>"+
   "<td class='p-3.5'><input data-name-mac='"+esc(d.mac)+"' value='"+esc(d.name==="--"?"":d.name)+"' placeholder='سمِّ الجهاز' class='px-2 py-1 rounded border text-xs w-28'> <select data-cat-mac='"+esc(d.mac)+"' class='px-2 py-1 rounded border text-xs'>"+
   ["غير مصنف","الأب","الأم","الابن","الابنة","ضيف","أجهزة ذكية"].map(function(c){return "<option"+(d.category===c?" selected":"")+">"+c+"</option>"}).join("")+
   "</select> <button onclick=\"saveDeviceName('"+esc(d.mac)+"')\" class='px-2 py-1 rounded bg-brand-700 text-white text-xs font-bold'>حفظ</button></td>"+
   "<td class='p-3.5 font-mono text-xs'>"+esc(d.ip)+"</td>"+
   "<td class='p-3.5'><span class='px-2.5 py-1 rounded-full text-xs font-bold "+(d.blocked?"bg-red-100 text-red-800":"bg-emerald-100 text-emerald-800")+"'>"+(d.blocked?"محظور":"مسموح")+"</span></td>"+
   "<td class='p-3.5'>"+esc(sched)+"</td>"+
   "<td class='p-3.5'><button onclick=\"toggleBlockMac('"+esc(d.mac)+"',"+(d.blocked?"false":"true")+",this)\" class='px-3 py-1 rounded-lg "+(d.blocked?"bg-emerald-600":"bg-red-600")+" text-white text-xs font-bold'>"+(d.blocked?"فك الحظر":"حظر الجهاز")+"</button></td></tr>";
  }).join(""):"<tr><td colspan='6' class='p-3.5'>لا أجهزة حقيقية ظاهرة الآن. "+esc(state.devicesError||"تأكد أن الكمبيوتر على شبكة المودم ثم حدّث.")+"</td></tr>";
 }
 var sel=$("scheduleTarget");
 if(sel){
  var cur=sel.value;
  sel.innerHTML="<option value='all-wifi'>كامل الواي فاي (كل الشبكات)</option><option value='guest'>شبكة الضيوف</option>"+devices.map(function(d){
   return "<option value='"+esc(d.mac)+"'>"+esc(d.name)+" ("+esc(d.mac)+")</option>"}).join("");
  if(cur)sel.value=cur;
 }
 if(modem&&modem.networks){
  var nets=modem.networks,main=nets.filter(function(n){return !n.guest}),guest=nets.filter(function(n){return n.guest})[0];
  if(main[0]&&$("wifi24"))$("wifi24").value=main[0].ssid;
  var fiveNet=pickFive(main);
  if(fiveNet&&$("wifi5"))$("wifi5").value=fiveNet.ssid;
  else if(main[0]&&$("wifi5"))$("wifi5").value=main[0].ssid;
  if(guest&&$("guestSsid"))$("guestSsid").value=guest.ssid;
  var five=pickFive(main);
  if($("wifi5Status"))$("wifi5Status").textContent=five?("حالة 5GHz: "+(five.enabled?"تعمل الآن ✓":"موقوفة في المودم — اضغط تشغيل شبكة 5GHz")):"حالة 5GHz: لم تظهر شبكة ثانية من المودم";
  if($("wifi5Toggle"))$("wifi5Toggle").textContent=five&&five.enabled?"إيقاف شبكة 5GHz":"تشغيل شبكة 5GHz";
  badge("الحالة: متصل فعليًا ("+(modem.address||"")+")",true);
  var dc=$("disconnectModemBtn");if(dc)dc.classList.remove("hidden");
  var sum=$("modemRealSummary");if(sum)sum.innerHTML="<div><strong>عنوان المودم:</strong> <span dir='ltr'>"+esc(modem.address||"--")+"</span></div>"+
   "<div><strong>الطراز:</strong> "+esc(modem.model||"--")+"</div>"+
   "<div><strong>الشبكات المقروءة:</strong> "+nets.length+" شبكة حقيقية</div>";
 }
 renderSchedules();
}
function renderSchedules(){
 var host=$("scheduleList");if(!host){
  var card=$("scheduleTarget");if(!card)return;
  host=document.createElement("div");host.id="scheduleList";host.className="mt-4 space-y-2 text-sm";
  card.closest(".bg-white,.dark\\:bg-slate-900")?.appendChild(host);
 }
 var rules=(state&&state.schedules)||[];
 host.innerHTML=rules.length?rules.map(function(r,i){
  return "<div class='flex flex-wrap items-center justify-between gap-2 border rounded-lg p-3'><span><strong>"+esc(r.label||"فترة إيقاف")+"</strong> "+
  esc(r.target==="guest"?"شبكة الضيوف":r.mac)+" — "+esc(r.from)+" إلى "+esc(r.to)+" — "+esc(r.status||"محفوظة")+(r.error?" ("+esc(r.error)+")":"")+
  "</span><button onclick='deleteSchedule("+i+")' class='px-3 py-1 rounded bg-red-600 text-white text-xs font-bold'>حذف الفترة</button></div>";
 }).join(""):"<p class='text-slate-500'>لا فترات جدولة محفوظة بعد.</p>";
}
window.refreshServices=function(announce){
 return pair().then(function(){return req("/api/services/state",null,20000)}).then(function(j){
  state=j;renderState();if(typeof connPoll==="function")connPoll();if(announce)toast("حُدّثت الشبكات والأجهزة فعليًا: "+(j.devices||[]).length+" جهاز");
  return j;
 }).catch(function(e){
  if($("agentBadge"))$("agentBadge").textContent="الوسيط لا يرد";
  if($("devicesBody"))$("devicesBody").innerHTML="<tr><td colspan='6' class='p-3.5'>تعذر جلب الأجهزة: "+esc(e.message)+". شغّل ملف التحديث والربط على كمبيوترك ثم حدّث.</td></tr>";
  if(announce)toast("تعذر التحديث: "+e.message);throw e;
 });
};
// --- Prominent real modem wizard (approved steps, new identity) ---
var wiz={step:0,detected:null,entry:null,modelName:"",address:"",candidates:[],manual:false};
function wizTime(){return new Date().toLocaleTimeString("ar-SA",{hour:"2-digit",minute:"2-digit",second:"2-digit"})}
function wizSet(n,status,note){
 for(var i=1;i<=5;i++){var el=$("wizStep"+i);if(!el)continue;
  el.className="rounded-xl border p-3 "+(i<n||status==="done"&&i===n?"border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200":
   i===n&&status==="failed"?"border-red-400 bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-200":
   i===n?"border-brand-700 bg-sky-50 text-brand-700 dark:bg-sky-900/30 dark:text-sky-200":
   "border-slate-200 dark:border-slate-700");
  var icon=el.querySelector(".wiz-icon");
  if(icon)icon.textContent=(i<n||status==="done"&&i===n)?"✓":(i===n&&status==="failed")?"✕":String(i);
  if(i===n){var t=el.querySelector(".wiz-time");if(t)t.textContent=(note||"")+" "+wizTime();}}
 wiz.step=n;
}
function wizBody(html){var b=$("modemWizardBody");if(b)b.innerHTML=html;}
function wizError(n,e,next){
 wizSet(n,"failed","تعذر");
 wizBody("<div class='rounded-xl border-r-4 border-red-500 bg-red-50 dark:bg-red-950/30 p-4 text-red-900 dark:text-red-200'>"+
  "<strong>لم تكتمل الخطوة "+n+":</strong> "+esc(e.message||e)+
  "<p class='mt-2'><strong>الخطوة التالية:</strong> "+esc(next)+"</p>"+
  "<div class='flex flex-wrap gap-2 mt-4'><button onclick='startModemWizard()' class='px-5 py-2.5 rounded-lg bg-brand-700 text-white font-black'>إعادة المحاولة</button>"+
  "<a href='NetPro-Setup.bat' download class='px-5 py-2.5 rounded-lg border border-brand-700 text-brand-700 dark:text-sky-300 font-black'>تنزيل/تحديث الوسيط مرة واحدة</a></div></div>");
 badge("الحالة: لم ينجح الربط",false);
}
window.startModemWizard=function(){
 // Already connected: show the live link, never restart consent.
 var showConnected=function(){
  if(state&&state.modem){
   for(var i=1;i<=5;i++)wizSet(i,"done","متصل فعليًا");
   badge("الحالة: متصل فعليًا ("+(state.modem.address||"")+")",true);
   wizBody("<div class='rounded-xl border-r-4 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 p-5'>"+
    "<h4 class='text-xl font-black text-emerald-800 dark:text-emerald-200'>✓ مودمك مربوط الآن ولا حاجة لإعادة الربط</h4>"+
    "<p class='mt-2'><strong>الطراز:</strong> "+esc(state.modem.model||"--")+
    " — <strong>الشبكات:</strong> "+esc(((state.modem.networks)||[]).map(function(n){return n.ssid}).join("، "))+"</p>"+
    "<p class='mt-1'>الدائرة الخضراء وعدّاد مدة الاتصال بجانب رقم الإصدار أعلى الصفحة.</p></div>");
   return true;}
  return false;};
 if(showConnected())return;
 refreshServices(false).then(function(){if(!showConnected())startWizardFresh()})
 .catch(function(){startWizardFresh()});
};
function startWizardFresh(){
 wiz={step:1,detected:null,entry:null,modelName:"",address:"",candidates:[],manual:false};
 wizSet(1,"active","بانتظار موافقتك");
 wizBody("<label class='flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-700 p-4 cursor-pointer'>"+
  "<input type='checkbox' id='wizConsent' class='mt-1 w-5 h-5'>"+
  "<span><strong>أوافق على الكشف التلقائي</strong> عن مودمي على شبكتي المحلية عبر وسيط كمبيوتري، دون إرسال أي كلمة مرور في هذه الخطوة، ودون إرسال شيء للسحابة.</span></label>"+
  "<button id='wizDetectBtn' onclick='wizDetect()' class='mt-4 px-8 py-3.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-black text-lg'>أوافق — ابدأ الكشف التلقائي</button>");
 var card=$("modemWizard");if(card)card.scrollIntoView({behavior:"smooth",block:"start"});
};
window.wizDetect=function(){
 if(!$("wizConsent")||!$("wizConsent").checked){toast("فعّل الموافقة أولًا حتى نكشف المودم على شبكتك");return}
 var btn=$("wizDetectBtn"),done=busy(btn,"جارٍ فحص الوسيط…");
 wizSet(1,"active","جارٍ الفحص");
 pair().then(function(h){
  wizSet(1,"done","الوسيط يعمل v"+h.version);
  wizSet(2,"active","جارٍ الكشف");
  wizBody("<p class='font-bold'>جارٍ الكشف التلقائي عن المودم على العناوين المحلية المعروفة… دون كلمة مرور.</p>");
  return req("/api/modem/detect",{consent:true,address:""},20000);
 }).then(function(d){
  wiz.detected=d.best||null;wiz.candidates=(d.best&&d.best.candidates)||[];
  if(d.best&&d.best.entryId){wiz.address=d.best.address||"";wiz.modelName=d.best.modelHint||"";
   return wizShowFields(d.best.entryId);}
  if(wiz.candidates.length){wiz.address=d.best.address||"";wizSet(2,"done","كُشفت العائلة");
   return wizManual(wiz.candidates,"كُشفت عائلة مودمك تلقائيًا لكن الطراز غامض؛ اختره من المرشحين فقط:");}
  wizSet(2,"failed","تعذر الكشف");
  return wizManual(null,"تعذر الكشف التلقائي؛ الاختيار اليدوي احتياطي الآن. اختر طرازك الحقيقي وأدخل عنوانه كما في صفحة مودمك:");
 }).catch(function(e){wizError(wiz.step===2?2:1,e,
  "تأكد أن كمبيوترك على شبكة المودم نفسها وأن الوسيط يعمل، ثم أعد المحاولة. إن لم يكن الوسيط مثبتًا نزّل ملف التحديث وشغّله مرة واحدة.");})
 .finally(done);
};
function wizOptions(candidates){
 var caps=(window.NetProCore&&NetProCore.CAPABILITIES)||[];
 if(candidates&&candidates.length){
  var ids=candidates.map(function(c){return c.entryId});
  caps=caps.filter(function(c){return ids.indexOf(c.entryId)>=0});
 }
 return caps.filter(function(c){return c.id!=="other"}).map(function(c){
  return "<option value='"+esc(c.id)+"'>"+esc(c.brand+" "+c.modelName)+"</option>"}).join("");
}
function wizManual(candidates,msg){
 wiz.manual=true;wizSet(3,"active","اختيار احتياطي");
 wizBody("<p class='font-bold mb-3'>"+esc(msg)+"</p>"+
  "<div class='grid grid-cols-1 md:grid-cols-2 gap-4'>"+
  "<div><label class='block font-bold mb-1.5'>طراز المودم الحقيقي</label>"+
  "<select id='wizModelSel' class='w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'>"+
  "<option value='' selected disabled>اختر الطراز</option>"+wizOptions(candidates)+"</select></div>"+
  "<div><label class='block font-bold mb-1.5'>عنوان المودم</label>"+
  "<input id='wizAddress' dir='ltr' value='"+esc(wiz.address)+"' placeholder='مثال يظهر بعد اختيار الطراز' class='w-full text-right font-mono px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'></div></div>"+
  "<div id='wizManualFields' class='mt-4'></div>");
 $("wizModelSel").onchange=function(){
  var parts=this.value.split("::");wiz.modelName=parts.slice(1).join("::");
  var f=NetProCore.modemLoginFields(parts[0],wiz.modelName);
  if(!$("wizAddress").value&&f.gateways&&f.gateways[0])$("wizAddress").placeholder="العنوان المعتاد لهذا الطراز: "+f.gateways[0];
  wizFieldsHtml(parts[0],$("wizManualFields"));};
}
function wizFieldsHtml(entryId,host){
 var f=NetProCore.modemLoginFields(entryId,wiz.modelName);wiz.entry=f.entry;
 var user=f.authType==="username-password"?
  "<div><label class='block font-bold mb-1.5'>اسم مستخدم المودم</label>"+
  "<input id='wizUsername' autocomplete='username' value='"+esc(f.usernameHint||"")+"' class='w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'>"+
  "<small class='text-slate-500'>كما يظهر في صفحة دخول مودمك؛ عدّله إن غيّرته.</small></div>":
  "<div class='rounded-lg bg-emerald-50 dark:bg-emerald-950/30 p-3 font-bold text-emerald-800 dark:text-emerald-200'>هذا المودم يدخل بكلمة المرور فقط؛ لا اسم مستخدم.</div>";
 host.innerHTML="<div class='grid grid-cols-1 md:grid-cols-2 gap-4'>"+user+
  "<div><label class='block font-bold mb-1.5'>كلمة مرور المودم الحالية</label>"+
  "<div class='relative flex items-center'><input type='password' id='wizPassword' autocomplete='current-password' placeholder='أدخلها أنت؛ لا توجد كلمة افتراضية' class='w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-16'>"+
  "<button type='button' onclick=\"togglePwd('wizPassword',this)\" class='absolute left-3 text-xs font-bold text-brand-700 dark:text-sky-400'>إظهار</button></div>"+
  "<small class='text-slate-500'>تبقى في ذاكرة الوسيط المحلي فقط وتُمسح عند الفصل؛ لا تُرسل للسحابة.</small></div></div>"+
  "<button id='wizConnectBtn' onclick='wizConnect()' class='mt-5 px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-lg'>اتصل بالمودم فعليًا الآن</button>";
}
function wizShowFields(entryId){
 wizSet(2,"done","كُشف تلقائيًا");wizSet(3,"active","حقول طرازك");
 var f=NetProCore.modemLoginFields(entryId,wiz.modelName);
 wizBody("<div class='rounded-xl border-r-4 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 p-4 mb-4'>"+
  "<strong>كُشف مودمك تلقائيًا:</strong> "+esc(f.entry.manufacturer+" "+f.modelName)+
  " على <span dir='ltr' class='font-mono'>"+esc(wiz.address)+"</span> — الدخول: "+
  (f.authType==="password-only"?"كلمة المرور فقط":"اسم مستخدم وكلمة مرور")+".</div><div id='wizFields'></div>");
 wizFieldsHtml(entryId,$("wizFields"));
}
window.wizConnect=function(){
 var pass=$("wizPassword")?$("wizPassword").value:"";
 var user=$("wizUsername")?$("wizUsername").value.trim():"";
 var addrEl=$("wizAddress");if(addrEl)wiz.address=addrEl.value.trim();
 if(!wiz.entry){toast("اختر طراز مودمك أولًا");return}
 if(!wiz.address){toast("أدخل عنوان مودمك الحقيقي كما يظهر في صفحته");return}
 if(wiz.entry.authType==="username-password"&&!user){toast("أدخل اسم مستخدم المودم");return}
 if(!pass){toast("أدخل كلمة مرور المودم الحالية؛ لا توجد كلمة افتراضية");return}
 var btn=$("wizConnectBtn"),done=busy(btn,"جارٍ الاتصال بالمودم…");
 wizSet(3,"done","اكتملت البيانات");wizSet(4,"active","جارٍ الاتصال");
 badge("الحالة: جارٍ الربط الحقيقي…",false);
 req("/api/modem/connect",{entryId:wiz.entry.id,modelName:wiz.modelName,address:wiz.address,
  username:wiz.entry.authType==="password-only"?"":user,password:pass},25000)
 .then(function(r){
  if($("wizPassword"))$("wizPassword").value="";
  wizSet(4,"done","دخل المودم");wizSet(5,"active","جارٍ التحقق");
  return refreshServices(false).then(function(s){
   if(!s.modem)throw new Error(s.modemError||"لم يرد المودم ببياناته بعد الدخول");
   wizSet(5,"done","تُحقق فعليًا");
   var nets=s.modem.networks||[];
   wizBody("<div class='rounded-xl border-r-4 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 p-5'>"+
    "<h4 class='text-xl font-black text-emerald-800 dark:text-emerald-200'>✓ تم ربط مودمك فعليًا وتُحقق منه</h4>"+
    "<ul class='mt-3 space-y-1.5'><li><strong>الطراز:</strong> "+esc(s.modem.model||wiz.modelName||"--")+"</li>"+
    "<li><strong>العنوان:</strong> <span dir='ltr' class='font-mono'>"+esc(s.modem.address||wiz.address)+"</span></li>"+
    "<li><strong>الشبكات المقروءة:</strong> "+nets.length+(nets.length?" — "+nets.map(function(n){return esc(n.ssid)}).join("، "):"")+"</li>"+
    "<li><strong>الأجهزة الظاهرة:</strong> "+(s.devices||[]).length+"</li>"+
    "<li><strong>وقت التحقق:</strong> "+wizTime()+"</li></ul>"+
    "<p class='mt-3'>كلمة مرور المودم لم تُحفظ؛ الجلسة في ذاكرة الوسيط المحلي وتُمسح عند الفصل.</p></div>");
   toast(r.message||"تم ربط المودم فعليًا وتُحقق منه");
  });
 }).catch(function(e){
  if($("wizPassword"))$("wizPassword").value="";
  wizError(4,e,"تأكد أن الكمبيوتر على شبكة المودم نفسها، وأن العنوان وكلمة المرور الحالية صحيحان، ثم أعد المحاولة من الزر البارز.");
 }).finally(done);
};
window.connectModem=function(){showScreenByIndex("s5",4);startModemWizard();};
window.disconnectModem=function(){
 if(!confirm("فصل ربط المودم ومسح جلسته وكلمة مروره من ذاكرة الوسيط؟"))return;
 pair().then(function(){return req("/api/modem/disconnect",{},5000)})
 .then(function(){badge("الحالة: غير مربوط بعد",false);
  var dc=$("disconnectModemBtn");if(dc)dc.classList.add("hidden");
  var sum=$("modemRealSummary");if(sum)sum.innerHTML="<div><strong>عنوان المودم:</strong> --</div><div><strong>الطراز:</strong> --</div><div><strong>الشبكات المقروءة:</strong> --</div>";
  wizSet(1,"active","فُصل الربط");wizBody("<p class='font-bold'>فُصل الربط ومُسحت جلسة المودم. اضغط «اربط مودمك الآن» متى أردت إعادة الربط.</p>");
  toast("تم فصل جلسة المودم ومسح كلمة مروره");return refreshServices(false);})
 .catch(function(e){toast("تعذر الفصل: "+e.message)});};
window.testModemPing=function(){startModemWizard();};
function freePanel(html){var el=$("freeToolResult");if(!el)return;el.classList.remove("hidden");el.innerHTML=html;el.scrollIntoView({behavior:"smooth",block:"center"});}
window.runPingDns=function(btn){var done=busy(btn,"جارٍ فحص DNS…");
 freePanel("<h4 class='text-lg font-bold mb-2'>فحص Ping وDNS</h4><p class='text-sm'>جارٍ قياس زمن استجابة خوادم DNS من متصفحك…</p>");
 var targets=[["Google DNS","https://dns.google/resolve?name=example.com&type=A"],["Cloudflare DNS","https://cloudflare-dns.com/dns-query?name=example.com&type=A"]];
 Promise.all(targets.map(function(t){var times=[];
  function once(n){if(n>=3)return Promise.resolve();var a=performance.now();
   return fetch(t[1],{headers:{accept:"application/dns-json"},cache:"no-store"}).then(function(r){if(!r.ok)throw new Error("HTTP "+r.status);return r.json()})
   .then(function(){times.push(Math.round(performance.now()-a));return once(n+1)});}
  return once(0).then(function(){times.sort(function(a,b){return a-b});return{name:t[0],ms:times[1]}})
  .catch(function(e){return{name:t[0],error:e.message}});}))
 .then(function(rows){var ok=rows.filter(function(r){return r.ms!=null}).sort(function(a,b){return a.ms-b.ms});
  freePanel("<h4 class='text-lg font-bold mb-3'>نتيجة فحص DNS</h4>"+rows.map(function(r){
   return "<div class='flex justify-between border-b py-2'><span class='font-bold'>"+esc(r.name)+"</span><span>"+(r.ms!=null?r.ms+" ms":"تعذر: "+esc(r.error))+"</span></div>"}).join("")+
   (ok.length?"<p class='mt-3 font-bold text-emerald-700'>الأسرع الآن من متصفحك: "+esc(ok[0].name)+" ("+ok[0].ms+" ms)</p>":"<p class='mt-3 font-bold text-red-700'>تعذر الفحص؛ تأكد من الإنترنت ثم أعد المحاولة.</p>")+
   "<p class='text-xs mt-2 text-slate-500'>هذا زمن استجابة DNS من متصفحك، وليس Ping ICMP.</p>");
  toast(ok.length?"اكتمل فحص DNS":"تعذر فحص DNS");}).finally(done);};
window.coverageCalc=function(){
 freePanel("<h4 class='text-lg font-bold mb-3'>حاسبة تغطية الواي فاي</h4>"+
 "<div class='grid grid-cols-1 md:grid-cols-3 gap-3'>"+
 "<label class='text-sm font-bold'>مساحة المنزل (م²)<input id='covArea' type='number' min='10' value='150' class='mt-1 w-full border rounded-lg p-2'></label>"+
 "<label class='text-sm font-bold'>عدد الجدران الخرسانية<input id='covWalls' type='number' min='0' value='4' class='mt-1 w-full border rounded-lg p-2'></label>"+
 "<label class='text-sm font-bold'>عدد الأدوار<input id='covFloors' type='number' min='1' value='1' class='mt-1 w-full border rounded-lg p-2'></label></div>"+
 "<button onclick='calcCoverageNow()' class='mt-4 px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold'>احسب التغطية</button>"+
 "<div id='covResult' class='mt-3 font-bold'></div>");};
window.calcCoverageNow=function(){var area=+$("covArea").value,walls=+$("covWalls").value,floors=+$("covFloors").value;
 if(!area||area<10){$("covResult").textContent="أدخل مساحة صحيحة لا تقل عن 10م²";return}
 var nodes=Math.max(floors,Math.ceil(area/120)+Math.floor(walls/4)+(floors-1));
 $("covResult").textContent="تحتاج تقريبًا "+nodes+" نقطة Mesh/مقوٍّ لمنزل "+area+"م² و"+walls+" جدران خرسانية و"+floors+" دور. ضع النقطة الأولى وسط المنزل والبقية في منتصف الطريق لمناطق الضعف.";
 toast("اكتمل حساب التغطية");};
window.showSupportedModems=function(){
 var db=(window.NetProCore&&NetProCore.MODEM_DATABASE)||[];
 var total=db.reduce(function(n,e){return n+(e.models?e.models.length:0)},0);
 freePanel("<h4 class='text-lg font-bold mb-2'>المودمات السعودية المدعومة ("+total+" طرازًا)</h4>"+
 "<p class='text-sm mb-3'>الكشف تلقائي من النظام، وحقول الدخول تظهر حسب نوع المودم.</p>"+
 "<div class='grid grid-cols-1 md:grid-cols-2 gap-3 max-h-96 overflow-auto'>"+
 db.map(function(e){return "<div class='border rounded-lg p-3'><div class='font-bold'>"+esc(e.manufacturer||"")+" — "+esc((e.isp||[]).join("، "))+"</div><div class='text-sm'>"+esc((e.models||[]).join("، "))+"</div><div class='text-xs text-slate-500'>الدخول: "+esc(e.authType==="password-only"?"كلمة مرور فقط":"اسم مستخدم وكلمة مرور")+" — "+esc((e.gateways||[]).join("، "))+"</div></div>"}).join("")+
 "</div><button onclick=\"showScreenByIndex('s5',4)\" class='mt-4 px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold'>اربط مودمك الآن</button>");};
window.saveDeviceName=function(mac){
 var name=document.querySelector("[data-name-mac='"+mac+"']").value.trim();
 var cat=document.querySelector("[data-cat-mac='"+mac+"']").value;
 pair().then(function(){return req("/api/device/name",{mac:mac,name:name,category:cat},10000)})
 .then(function(j){toast(j.message);return refreshServices(false);})
 .catch(function(e){toast("تعذر حفظ التسمية: "+e.message)});};
window.toggleBlockMac=function(mac,blocked,btn){
 if(!confirm("قد ينقطع الواي فاي ثواني أثناء تطبيق "+(blocked?"الحظر":"فك الحظر")+" ثم يعود تلقائيًا. متابعة حظر الجهاز "+mac+"؟"))return;
 var done=busy(btn,"جارٍ التنفيذ على المودم…");
 pair().then(function(){return req("/api/apply",{action:blocked?"device.block":"device.unblock",mac:mac,confirmed:true},60000)})
 .then(function(j){toast(j.message||"تم التنفيذ على المودم");
  var tries=0;var again=function(){return refreshServices(false).catch(function(){
   if(++tries<5)return new Promise(function(r){setTimeout(r,3000)}).then(again);
   toast("الواي فاي يعود الآن؛ حدّث الصفحة بعد ثواني");});};
  return again();})
 .catch(function(e){toast("تعذر "+(blocked?"الحظر":"فك الحظر")+": "+e.message);
  setTimeout(function(){refreshServices(false).catch(function(){})},5000);})
 .finally(done);};
window.toggleBlock=function(){toast("اختر جهازًا حقيقيًا من القائمة ثم اضغط حظر الجهاز")};
window.saveSchedule=function(){
 var target=$("scheduleTarget").value,from=$("scheduleFrom").value,to=$("scheduleTo").value;
 if(!from||!to||from===to){toast("حدد فترة إيقاف صحيحة من ساعة إلى ساعة مختلفة");return}
 var rules=((state&&state.schedules)||[]).slice();
 if(target==="all-wifi"&&!confirm("جدولة إيقاف كامل الواي فاي؟ ستنقطع كل الأجهزة اللاسلكية في الفترة، ويفضل أن يكون كمبيوتر الوسيط موصولًا بسلك حتى يعيد التشغيل في نهاية الفترة."))return;
 rules.push({id:Date.now().toString(36),label:target==="all-wifi"?"إيقاف كامل الواي فاي":"فترة إيقاف",target:(target==="guest"||target==="all-wifi")?target:"device",
  mac:(target==="guest"||target==="all-wifi")?"":target,from:from,to:to,enabled:true});
 pair().then(function(){return req("/api/schedules",{schedules:rules},15000)})
 .then(function(j){toast(j.message);return refreshServices(false);})
 .catch(function(e){toast("تعذر حفظ الجدولة: "+e.message)});};
window.deleteSchedule=function(i){
 if(!confirm("حذف فترة الجدولة هذه؟"))return;
 var rules=((state&&state.schedules)||[]).slice();rules.splice(i,1);
 pair().then(function(){return req("/api/schedules",{schedules:rules},15000)})
 .then(function(){toast("حُذفت الفترة من الوسيط");return refreshServices(false);})
 .catch(function(e){toast("تعذر الحذف: "+e.message)});};
function download(name,text,type){var a=document.createElement("a");
 a.href=URL.createObjectURL(new Blob([text],{type:type||"text/plain;charset=utf-8"}));a.download=name;a.click();
 setTimeout(function(){URL.revokeObjectURL(a.href)},1000);}
window.exportDevices=function(){
 var rows=[["الاسم","التصنيف","النوع","IP","MAC","الحالة"]].concat(((state&&state.devices)||[]).map(function(d){
  return [d.name,d.category,d.type,d.ip,d.mac,d.blocked?"محظور":"مسموح"]}));
 download("netpro-devices.csv","\ufeff"+rows.map(function(r){return r.map(function(x){return '"'+String(x||"").replace(/"/g,'""')+'"'}).join(",")}).join("\n"),"text/csv;charset=utf-8");
 toast("نُزّلت قائمة الأجهزة الحقيقية CSV");};
window.exportBackup=function(){
 pair().then(function(){return req("/api/backup",{},20000)}).then(function(j){
  download("netpro-backup.json",JSON.stringify(j.backup,null,2),"application/json");
  toast("نُزّلت نسخة احتياطية حقيقية دون كلمات مرور");})
 .catch(function(e){toast("تعذر النسخ الاحتياطي: "+e.message)});};
window.generateQR=function(){
 var ssid=$("guestSsid").value.trim(),pwd=$("guestPwd").value;
 if(!ssid||pwd.length<8){toast("أدخل اسم شبكة الضيوف وكلمة مرور من 8 أحرف على الأقل");return}
 if(!confirm("حفظ اسم وكلمة مرور شبكة الضيوف على المودم وتشغيلها ثم توليد QR؟"))return;
 pair().then(function(){return req("/api/apply",{action:"guest.update",ssid:ssid,password:pwd,enabled:true,confirmed:true},25000)})
 .then(function(){
  var payload=window.NetProCore?NetProCore.wifiQrPayload(ssid,pwd):("WIFI:T:WPA;S:"+ssid+";P:"+pwd+";;");
  var box=$("qrBox"),host=$("qrCanvas");box.classList.remove("hidden");
  if(window.NetProCore&&NetProCore.qrMatrix){
   var m=NetProCore.qrMatrix(payload),n=m.length,cell=100/n,rects="";
   m.forEach(function(row,y){row.forEach(function(v,x){if(v)rects+="<rect x='"+(x*cell)+"' y='"+(y*cell)+"' width='"+cell+"' height='"+cell+"'/>";});});
   host.innerHTML="<svg viewBox='0 0 100 100' class='w-full h-full fill-slate-900'><rect width='100' height='100' fill='white'/>"+rects+"</svg>";
  }else host.textContent=payload;
  toast("حُفظت شبكة الضيوف على المودم ووُلّد QR حقيقي");return refreshServices(false);})
 .catch(function(e){toast("تعذر حفظ الضيوف/QR: "+e.message)});};
window.saveWifiNames=function(){
 var nets=(state&&state.modem&&state.modem.networks)||[],main=nets.filter(function(n){return !n.guest});
 if(!main.length){toast("اربط المودم أولًا لتغيير أسماء الشبكات فعليًا");return}
 if(!confirm("تغيير أسماء الشبكات على المودم؟ ستنقطع الأجهزة لحظيًا ثم تعود بالاسم الجديد."))return;
 var jobs=[];
 if(main[0]&&$("wifi24").value.trim()&&$("wifi24").value.trim()!==main[0].ssid)
  jobs.push(req("/api/apply",{action:"network.update",indexes:main[0].indexes,ssid:$("wifi24").value.trim(),confirmed:true},25000));
 var second=pickFive(main)||main[0];
 if(second&&$("wifi5").value.trim()&&$("wifi5").value.trim()!==second.ssid&&second!==main[0])
  jobs.push(req("/api/apply",{action:"network.update",indexes:second.indexes,ssid:$("wifi5").value.trim(),confirmed:true},25000));
 if(!jobs.length){toast("لا تغيير في أسماء الشبكات");return}
 pair().then(function(){return Promise.all(jobs)}).then(function(){toast("غُيّرت أسماء الشبكات على المودم وتُحقق منها");return refreshServices(false);})
 .catch(function(e){toast("تعذر تغيير الاسم: "+e.message)});};
window.toggleWifi5=function(btn){
 var nets=(state&&state.modem&&state.modem.networks)||[],main=nets.filter(function(n){return !n.guest}),five=pickFive(main);
 if(!five){toast("اربط المودم أولًا؛ لم تظهر شبكة 5GHz من المودم");return}
 var target=!five.enabled;
 if(!confirm((target?"تشغيل":"إيقاف")+" شبكة 5GHz ("+five.ssid+") على المودم فعليًا؟"))return;
 var done=busy(btn,"جارٍ التنفيذ على المودم…");
 pair().then(function(){return req("/api/apply",{action:"network.update",indexes:five.indexes,enabled:target,confirmed:true},25000)})
 .then(function(){toast(target?"شُغّلت شبكة 5GHz وتُحقق منها":"أُوقفت شبكة 5GHz وتُحقق منها");return refreshServices(false);})
 .catch(function(e){toast("تعذر تغيير حالة 5GHz: "+e.message)}).finally(done);};
window.openModemPage=function(){var ip=(state&&state.modem&&state.modem.address)||wiz.address;if(!ip){toast("اربط المودم أولًا بالمعالج حتى نعرف عنوانه الحقيقي");startModemWizard();return}window.open("http://"+ip,"_blank");};
window.reportUnsupported=function(){
 var ip=(state&&state.modem&&state.modem.address)||wiz.address;
 if(!ip){toast("ابدأ معالج الربط أولًا حتى يُكشف عنوان مودمك الحقيقي");startModemWizard();return}
 pair().then(function(){return req("/api/modem/fingerprint",{consent:true,address:ip},15000)})
 .then(function(j){return req("/api/support-request",{consent:true,request:j.fingerprint},10000);})
 .then(function(j){toast(j.message);})
 .catch(function(e){toast("تعذر رفع البلاغ: "+e.message)});};
window.togglePodcast=function(){
 var label=$("podcastLabel"),icon=$("podcastIcon");
 if(audio&&!audio.paused){audio.pause();label.textContent="تشغيل بودكاست تك الخليج";icon.textContent="🎙️";return}
 label.textContent="جارٍ جلب أحدث حلقة…";
 fetch("https://halshuhib.github.io/netguard-pro/podcast/latest.json",{cache:"no-store"}).then(function(r){return r.json()}).then(function(j){
  var url=j.audioUrl||j.audio||j.mp3||j.url;if(!url)throw new Error("لا رابط صوت");
  if(!audio)audio=new Audio(url);else if(audio.src!==url)audio.src=url;
  label.textContent="إيقاف بودكاست تك الخليج";icon.textContent="⏸️";return audio.play();
 }).catch(function(e){label.textContent="تشغيل بودكاست تك الخليج";icon.textContent="🎙️";toast("تعذر تشغيل البودكاست: "+e.message)});};
// Auth + packages (Firebase real)
function cloud(){if(!window.NetProCloud||!NetProCloud.ready)throw new Error("خدمة الحسابات غير جاهزة؛ تحقق من الإنترنت وحدّث الصفحة");return NetProCloud}
function authMsg(m,ok){var el=$("authMsg");if(el){el.textContent=m;el.className="text-sm font-bold rounded-lg p-3 "+(ok?"bg-emerald-100 text-emerald-800":"bg-red-100 text-red-800");}toast(m);}
window.realLogin=function(form){
 var email=$("loginEmail").value.trim(),pwd=$("loginPwd").value;
 if(!email||!pwd){authMsg("أدخل البريد وكلمة المرور");return}
 Promise.resolve().then(function(){return cloud().signIn(email,pwd,!$("loginRemember")||$("loginRemember").checked)})
 .then(function(u){authMsg("سجّلت الدخول فعليًا: "+u.email,true);applyRole(u);goDashboard();return loadAccount(u);})
 .catch(function(e){authMsg("تعذر الدخول: "+cloud().errAr(e));});};
window.realResetPassword=function(){
 var email=$("loginEmail").value.trim();if(!email){toast("أدخل بريدك أولًا لاستعادة كلمة المرور");return}
 Promise.resolve().then(function(){return cloud().resetPassword(email)})
 .then(function(){toast("أُرسل رابط استعادة كلمة المرور إلى بريدك فعليًا");})
 .catch(function(e){toast("تعذر الإرسال: "+cloud().errAr(e));});};
window.realTrial=function(){
 var name=$("trialName").value.trim(),phone=$("trialPhone").value.trim(),email=$("trialEmail").value.trim(),
 pwd=$("trialPassword").value,isp=$("trialIsp").value;
 if(!name||!/^05\d{8}$/.test(phone)||!email||pwd.length<8){authMsg("أكمل الاسم والجوال السعودي 05xxxxxxxx والبريد وكلمة مرور 8 أحرف على الأقل");return}
 if($("trialAgree")&&!$("trialAgree").checked){authMsg("وافق على الشروط والخصوصية أولًا");return}
 Promise.resolve().then(function(){return cloud().signUp(email,pwd,true)})
 .then(function(u){var now=new Date(),end=new Date(now.getTime()+14*864e5);
  return cloud().createSubscriber(u.uid,{name:name,phone:phone,email:email,isp:isp,plan:"trial",
   status:"trial",trialEndsAt:end.toISOString(),autoRenew:false}).then(function(){return u;});})
 .then(function(u){authMsg("فُعّلت تجربتك المجانية 14 يومًا فعليًا دون بطاقة",true);applyRole(u);goDashboard();return loadAccount(u);})
 .catch(function(e){authMsg("تعذر تفعيل التجربة: "+cloud().errAr(e));});};
function loadAccount(u){
 if(!u)return Promise.resolve();
 return cloud().getSubscriber(u.uid).then(function(sub){
  if(sub&&$("kpiPlanDays")){
   var end=sub.trialEndsAt||sub.endsAt,days=end?Math.max(0,Math.ceil((new Date(end)-new Date())/864e5)):null;
   $("kpiPlanDays").textContent=days==null?"--":days+" يوم";
   $("kpiPlanNote").textContent="باقتك: "+(sub.plan||"--")+" — تجديد تلقائي: "+(sub.autoRenew?"مفعّل":"معطل");
  }
  if($("accountInfo"))$("accountInfo").textContent=u.email+" — "+(sub?(sub.plan||"")+" / "+(sub.status||""):"لا ملف اشتراك بعد");
  if(sub){if($("accountName"))$("accountName").value=sub.name||"";
   if($("accountPhone"))$("accountPhone").value=sub.phone||"";
   if($("accountAutoRenew"))$("accountAutoRenew").checked=!!sub.autoRenew;}
  cloud().myRequests(u.uid).then(function(rs){if($("myRequests"))
   $("myRequests").innerHTML=rs.length?"<strong>طلباتي:</strong> "+rs.map(function(r){
    return esc(r.plan)+" ("+esc(r.status)+")";}).join("، "):"لا طلبات اشتراك بعد.";}).catch(function(){});
  loadMail();
  if(cloud().isOwner(u))return loadAdmin();
 }).catch(function(e){toast("تعذر جلب اشتراكك: "+cloud().errAr(e));});}
window.applyCoupon=function(){
 var code=$("couponCode").value.trim().toUpperCase();if(!code){toast("أدخل كود الخصم");return}
 Promise.resolve().then(function(){return cloud().getCoupon(code)}).then(function(c){
  if(!c||c.active===false)throw new Error("الكود غير موجود أو غير مفعّل");
  coupon=c;toast("كود صحيح فعليًا: خصم "+(c.percent||c.discount||"--")+"٪ عند اختيار الباقة");})
 .catch(function(e){coupon=null;toast("تعذر تطبيق الكود: "+e.message)});};
window.choosePlan=function(plan,price){
 var u;try{u=cloud().currentUser()}catch(e){toast(e.message);return}
 if(!u){localStorage.setItem("netpro-intended-plan",plan);toast("سجّل دخولك أو فعّل التجربة أولًا، ثم اختر الباقة");showScreenByIndex("s2",1);return}
 if(plan==="free"){toast("أنت على الخدمات المجانية؛ لا دفع ولا بطاقة");return}
 if(!confirm("إنشاء طلب اشتراك "+plan+" بسعر "+price+" ر.س؟ لن يُخصم شيء الآن؛ التفعيل بعد تأكيد التحويل واعتماد الإدارة."))return;
 cloud().createRequest({tenantId:u.uid,email:u.email,plan:plan,price:price,
  coupon:coupon?coupon.id:null,status:"pending_payment",autoRenew:false})
 .then(function(id){toast("أُنشئ طلب اشتراكك فعليًا برقم "+id+" بانتظار تأكيد التحويل");})
 .catch(function(e){toast("تعذر إنشاء الطلب: "+cloud().errAr(e));});};
function loadAdmin(){
 return Promise.all([cloud().listSubscribers(),cloud().allRequests(),cloud().allTickets(),cloud().listModelRequests()])
 .then(function(a){
  var allSubs=a[0],reqs=a[1],tickets=a[2],models=a[3];
  var subs=allSubs.filter(function(x){var e=String(x.email||"").toLowerCase();
   return e&&e!=="halshuhiyb@gmail.com"&&e.indexOf("test")<0&&e.indexOf("demo")<0&&(x.name||x.phone)});
  document.querySelectorAll("#s8 .text-3xl,#s9 .text-3xl").forEach(function(el,i){
   var vals=[subs.length,reqs.filter(function(r){return r.status==="pending_payment"}).length,models.length,
    subs.filter(function(x){return x.archived}).length,subs.filter(function(x){return x.plan&&x.plan!=="trial"}).length,
    subs.filter(function(x){return x.plan==="vip"}).length,"--"];
   if(vals[i]!=null)el.textContent=vals[i];});
  var sel=$("mailTo");if(sel)sel.innerHTML="<option value=''>اختر مشتركًا…</option>"+subs.map(function(x){
   return "<option value='"+esc(x.id)+"' data-email='"+esc(x.email||"")+"'>"+esc(x.name||x.email||x.id)+"</option>";}).join("");
  if($("financeInfo"))$("financeInfo").textContent="طلبات بانتظار تأكيد التحويل: "+
   reqs.filter(function(r){return r.status==="pending_payment"}).length+" — مشتركون: "+subs.length;
  var body=$("paidSubsBody");
  if(body)body.innerHTML=subs.length?subs.map(function(x){
   return "<tr data-pkg='"+esc(x.plan||"")+"'><td class='p-3.5 font-bold'>"+esc(x.name||x.email||"--")+"</td><td class='p-3.5'>"+esc(x.phone||"--")+
   "</td><td class='p-3.5'>"+esc(x.plan||"--")+"</td><td class='p-3.5'>"+esc((x.trialEndsAt||x.endsAt||"--").slice(0,10))+
   "</td><td class='p-3.5'>"+esc(x.status||"--")+"</td><td class='p-3.5'>"+esc(x.email||"")+"</td></tr>";}).join("")
   :"<tr><td colspan='6' class='p-3.5'>لا مشتركين حقيقيين بعد.</td></tr>";
 }).catch(function(e){toast("تعذر جلب بيانات الإدارة الحقيقية: "+cloud().errAr(e));});}
// Arabic news + daily tip injected in same design language
function injectNews(){
 var s1=$("s1");if(!s1||$("techNewsCard"))return;
 var card=document.createElement("div");card.id="techNewsCard";
 card.className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm";
 card.innerHTML="<h3 class='text-lg font-bold mb-2'>آخر الأخبار التقنية العربية</h3><p class='text-sm text-slate-500 mb-3'>نصيحة اليوم: "+esc(dailyTip())+"</p><div id='techNews' class='text-sm space-y-2'>جارٍ جلب الأخبار العربية…</div>";
 s1.appendChild(card);
 var rss="https://news.google.com/rss/search?q="+encodeURIComponent('"تقنية المعلومات" OR "ذكاء اصطناعي" OR "أمن سيبراني" OR "شبكات اتصالات"')+"&hl=ar&gl=SA&ceid=SA:ar";
 fetch("https://api.rss2json.com/v1/api.json?rss_url="+encodeURIComponent(rss))
 .then(function(r){if(!r.ok)throw new Error("news");return r.json()})
 .then(function(j){var items=(j.items||[]).slice(0,5);
  $("techNews").innerHTML=items.length?items.map(function(h){
   return "<p>• <a class='font-bold text-brand-700 dark:text-sky-400 hover:underline' target='_blank' rel='noopener' href='"+esc(h.link)+"'>"+esc(h.title)+"</a></p>";}).join("")
   :"لا أخبار عربية متاحة الآن؛ لا نعرض أخبارًا وهمية.";})
 .catch(function(){$("techNews").textContent="تعذر جلب الأخبار العربية الآن؛ تحقق من الإنترنت وحدّث الصفحة.";});
}
function dailyTip(){var tips=["ضع المودم في مكان مرتفع ومفتوح بعيدًا عن الجدران الخرسانية.",
"غيّر كلمة مرور الواي فاي دوريًا ولا تشاركها إلا عبر QR الضيوف.",
"شبكة الضيوف تحمي أجهزتك الرئيسية من أجهزة الزوار.",
"أعد تشغيل المودم عند ضعف السرعة قبل تغيير أي إعداد.",
"سمِّ كل جهاز باسمه لتكتشف أي جهاز غريب فورًا.",
"جدول إيقاف الواي فاي وقت النوم يقلل الاستهلاك ويحسن نوم العائلة.",
"قياس السرعة بجانب المودم ثم في الغرف يكشف نقاط الضعف الحقيقية."];
 return tips[Math.floor(Date.now()/864e5)%tips.length];}

window.saveTheme=function(){localStorage.setItem("netpro-theme",$("seasonalTheme").value);toast("حُفظت السمة فعليًا على هذا المتصفح");};
window.addCoupon=function(){
 var code=$("newCouponCode").value.trim().toUpperCase(),pct=+$("newCouponPct").value||10,pkg=$("newCouponPkg").value;
 if(!code){toast("أدخل رمز الكود");return}
 Promise.resolve().then(function(){var u=cloud().currentUser();if(!u||!cloud().isOwner(u))throw new Error("سجّل دخول Administrator أولًا");
  return cloud().saveCoupon(code,{percent:pct,package:pkg,active:true,uses:0});})
 .then(function(){toast("حُفظ كود الخصم فعليًا في قاعدة البيانات");})
 .catch(function(e){toast("تعذر حفظ الكود: "+e.message)});};
window.toggleVat=function(){toast("الضريبة لا تُفعّل إلا برقم ضريبي صحيح في إعدادات المنشأة؛ لم تُفعّل وهميًا");};
window.showPolicy=function(kind){
 var texts={terms:"الشروط: تجربة 14 يومًا دون بطاقة، ولا تفعيل مدفوع إلا بعد تأكيد التحويل واعتماد الإدارة، ولا حذف للبيانات بل أرشفة.",
 privacy:"الخصوصية: كلمة مرور المودم تبقى في ذاكرة الوسيط المحلي فقط وتُمسح عند الفصل، ولا تُرسل للسحابة.",
 refund:"الاسترجاع: طلب الاشتراك لا يخصم شيئًا؛ التفعيل بعد تأكيد التحويل، وإلغاء التجديد لا يقطع المدة المدفوعة.",
 sla:"مستوى الخدمة: الخدمات تظهر قيد الإثبات حتى تثبت على مودمك، ولا نجاح وهمي."};
 alert(texts[kind]||texts.terms);};
window.openSupportTicket=function(){
 var msg=prompt("اكتب وصف مشكلتك للدعم الفني");if(!msg)return;
 var u=null;try{u=cloud().currentUser()}catch(e){}
 var job=u?cloud().createTicket({tenantId:u.uid,email:u.email,message:msg,status:"open"})
  :pair().then(function(){return req("/api/support-ticket",{consent:true,message:msg,category:"عام"},10000)});
 Promise.resolve(job).then(function(){toast("حُفظت تذكرة الدعم فعليًا");})
 .catch(function(e){toast("تعذر حفظ التذكرة: "+e.message)});};

// --- Role-based visibility: guest / subscriber / Administrator ---
var ROLE_SCREENS={guest:["s1","s2","s5","s6","s7"],subscriber:["s1","s3","s4","s5","s6","s7"],
 admin:["s1","s3","s4","s5","s6","s7","s8","s9"]};
var currentRole="guest",currentUser=null;
function roleOf(u){if(!u)return "guest";try{return cloud().isOwner(u)?"admin":"subscriber"}catch(e){return "subscriber"}}
window.goDashboard=function(){
 if(currentRole==="admin")return showScreenByIndex("s8",7);
 if(currentRole==="subscriber")return showScreenByIndex("s3",2);
 return showScreenByIndex("s2",1);};
window.applyRole=function(u,restore){
 currentUser=u||null;currentRole=roleOf(u);
 var allowed=ROLE_SCREENS[currentRole];
 document.querySelectorAll(".nav-btn").forEach(function(btn,i){
  var id="s"+(i+1);btn.style.display=allowed.indexOf(id)>=0?"":"none";btn.dataset.screen=id;});
 ["s1","s2","s3","s4","s5","s6","s7","s8","s9"].forEach(function(id){
  var el=$(id);if(el&&allowed.indexOf(id)<0)el.classList.remove("active");});
 var active=document.querySelector(".screen.active");
 if(u&&(restore||!active||active.id==="s2"||allowed.indexOf(active.id)<0))goDashboard();
 else if(!active||allowed.indexOf(active.id)<0)showScreenByIndex("s1",0);
 var box=$("roleBox");
 if(!box){box=document.createElement("div");box.id="roleBox";
  box.className="px-4 pb-3 text-xs font-bold text-slate-300 space-y-2";
  var nav=document.querySelector("#sidebar nav");if(nav)nav.after(box);}
 var label=currentRole==="admin"?"Administrator — كامل الصلاحيات":
  currentRole==="subscriber"?("مشترك — "+esc(u.email)):"زائر — الخدمات المجانية والباقات";
 box.innerHTML="<div>الحالة: "+label+"</div>"+
  (u?"<button onclick='realLogout()' class='w-full py-2 rounded-lg bg-red-600 text-white font-bold'>تسجيل الخروج</button>"
    :"<button onclick=\"showScreenByIndex('s2',1)\" class='w-full py-2 rounded-lg bg-emerald-600 text-white font-bold'>دخول / اشتراك جديد</button>");
};
window.realLogout=function(){
 Promise.resolve().then(function(){return cloud().signOut()})
 .then(function(){applyRole(null);toast("سجّلت الخروج؛ عدت لوضع الزائر");showScreenByIndex("s1",0);})
 .catch(function(e){toast("تعذر الخروج: "+cloud().errAr(e));});};
// Guard every navigation, including programmatic and ad CTA clicks.
var _showScreen=window.showScreen,_showByIndex=window.showScreenByIndex;
window.showScreen=function(id,btn){
 if(ROLE_SCREENS[currentRole].indexOf(id)<0){
  if(id==="s2"&&currentRole!=="guest"){toast("أنت مسجّل دخولك بالفعل");return goDashboard();}
  toast(currentRole==="guest"?"هذه الخدمة للمشتركين؛ سجّل دخولك أو فعّل التجربة المجانية":
        "هذه الشاشة لمدير النظام فقط");
  return currentRole==="guest"?_showByIndex("s2",1):goDashboard();}
 return _showScreen(id,btn);};
window.showScreenByIndex=function(id,idx){
 var btn=document.querySelectorAll(".nav-btn")[idx];return window.showScreen(id,btn);};


// --- Accounts + internal mail (real Firestore, role-scoped) ---
function mailCard(id,title){
 return "<div class='bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-3'>"+
 "<h3 class='text-lg font-bold'>"+title+"</h3>"+
 (id==="adminMail"?"<select id='mailTo' class='w-full px-3 py-2 rounded-lg border text-sm'><option value=''>اختر مشتركًا…</option></select>":"")+
 "<input id='"+id+"Subject' placeholder='موضوع الرسالة' class='w-full px-3 py-2 rounded-lg border text-sm'>"+
 "<textarea id='"+id+"Body' rows='3' placeholder='نص الرسالة' class='w-full px-3 py-2 rounded-lg border text-sm'></textarea>"+
 "<div class='flex gap-2'><button onclick=\"sendInternalMail('"+id+"')\" class='px-4 py-2 rounded-lg bg-brand-700 text-white font-bold text-sm'>إرسال فعليًا</button>"+
 "<button onclick='loadMail()' class='px-4 py-2 rounded-lg border font-bold text-sm'>تحديث الوارد</button></div>"+
 "<div id='"+id+"Inbox' class='space-y-2 text-sm'>سجّل الدخول لعرض بريدك الداخلي.</div></div>";}
function injectAccountMail(){
 var s3=$("s3");
 if(s3&&!$("accountCard")){
  var d=document.createElement("div");d.id="accountCard";d.className="grid grid-cols-1 lg:grid-cols-2 gap-6";
  d.innerHTML="<div class='bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-3'>"+
   "<h3 class='text-lg font-bold'>حسابي واشتراكي</h3><p id='accountInfo' class='text-sm text-slate-500'>سجّل الدخول لعرض حسابك.</p>"+
   "<input id='accountName' placeholder='الاسم' class='w-full px-3 py-2 rounded-lg border text-sm'>"+
   "<input id='accountPhone' placeholder='05xxxxxxxx' dir='ltr' class='w-full px-3 py-2 rounded-lg border text-sm text-right'>"+
   "<label class='flex items-center gap-2 text-sm font-bold'><input type='checkbox' id='accountAutoRenew' class='w-4 h-4'> التجديد التلقائي</label>"+
   "<div class='flex flex-wrap gap-2'><button onclick='saveAccount()' class='px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold text-sm'>حفظ الحساب</button>"+
   "<button onclick=\"showScreenByIndex('s6',5)\" class='px-4 py-2 rounded-lg border font-bold text-sm'>الباقات والترقية</button></div>"+
   "<div id='myRequests' class='text-sm space-y-1'></div></div>"+mailCard("myMail","البريد الداخلي — مراسلة الإدارة");
  s3.appendChild(d);}
 var s8=$("s8");
 if(s8&&!$("tab-mail")){
  ["tab-finance","tab-packages","tab-mail","tab-coupons"].forEach(function(id){
   var d=document.createElement("div");d.id=id;d.className="admin-tab hidden space-y-4";
   d.innerHTML=id==="tab-mail"?mailCard("adminMail","البريد الداخلي — مراسلة المشتركين"):
    id==="tab-finance"?"<div class='bg-white dark:bg-slate-900 border rounded-xl p-6'><h3 class='font-bold'>الإدارة المالية</h3><p class='text-sm' id='financeInfo'>تُحسب من طلبات الاشتراك الحقيقية عند دخول Administrator.</p></div>":
    id==="tab-packages"?"<div class='bg-white dark:bg-slate-900 border rounded-xl p-6'><h3 class='font-bold'>الباقات والاشتراكات</h3><p class='text-sm'>الأسعار من مصدر واحد في شاشة الباقات؛ التفعيل بعد تأكيد التحويل واعتمادك.</p><button onclick=\"showScreenByIndex('s6',5)\" class='mt-3 px-4 py-2 rounded-lg bg-brand-700 text-white font-bold text-sm'>فتح الباقات</button></div>":
    "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 space-y-3'><h3 class='font-bold'>أكواد الخصم</h3>"+
    "<input id='newCouponCode' placeholder='رمز الكود' class='px-3 py-2 rounded-lg border text-sm'> "+
    "<input id='newCouponPct' type='number' value='10' min='1' max='100' class='w-20 px-3 py-2 rounded-lg border text-sm'> "+
    "<select id='newCouponPkg' class='px-3 py-2 rounded-lg border text-sm'><option value='all'>كل الباقات</option><option value='basic'>الأساسية</option><option value='silver'>الفضية</option><option value='vip'>الذهبية</option></select> "+
    "<button onclick='addCoupon()' class='px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold text-sm'>حفظ الكود فعليًا</button></div>";
   s8.appendChild(d);});}
}
window.saveAccount=function(){
 var u=currentUser;if(!u){toast("سجّل الدخول أولًا");return}
 var name=$("accountName").value.trim(),phone=$("accountPhone").value.trim();
 if(phone&&!/^05\d{8}$/.test(phone)){toast("رقم الجوال يجب أن يكون 05xxxxxxxx");return}
 cloud().updateSubscriber(u.uid,{name:name,phone:phone,autoRenew:$("accountAutoRenew").checked})
 .then(function(){toast("حُفظ حسابك فعليًا");return loadAccount(u);})
 .catch(function(e){toast("تعذر حفظ الحساب: "+cloud().errAr(e));});};
window.sendInternalMail=function(id){
 var u=currentUser;if(!u){toast("سجّل الدخول أولًا لإرسال البريد الداخلي");return}
 var subject=$(id+"Subject").value.trim(),body=$(id+"Body").value.trim();
 if(!subject||!body){toast("أكمل موضوع الرسالة ونصها");return}
 var toUid,toEmail;
 if(currentRole==="admin"){var sel=$("mailTo");toUid=sel.value;
  toEmail=sel.options[sel.selectedIndex]?sel.options[sel.selectedIndex].dataset.email:"";
  if(!toUid){toast("اختر المشترك المستلم");return}}
 else{toUid="admin";toEmail=cloud().OWNER_EMAIL;}
 cloud().sendMail({fromUid:u.uid,fromEmail:u.email,toUid:toUid,toEmail:toEmail,subject:subject,body:body})
 .then(function(){$(id+"Subject").value="";$(id+"Body").value="";
  toast("أُرسلت الرسالة فعليًا في البريد الداخلي");return loadMail();})
 .catch(function(e){toast("تعذر الإرسال: "+cloud().errAr(e));});};
window.loadMail=function(){
 var u=currentUser;if(!u)return Promise.resolve();
 var job=currentRole==="admin"?cloud().allMail():cloud().myMail(u.uid);
 return job.then(function(mails){
  mails.sort(function(a,b){return String(b.createdAt||"").localeCompare(String(a.createdAt||""));});
  var html=mails.length?mails.map(function(m){
   var mine=m.fromUid===u.uid;
   return "<div class='border rounded-lg p-3 "+(m.read||mine?"":"bg-sky-50 dark:bg-sky-900/30")+"'>"+
   "<strong>"+esc(m.subject||"")+"</strong> <span class='text-xs text-slate-500'>"+(mine?"إلى "+esc(m.toEmail||""):"من "+esc(m.fromEmail||""))+"</span>"+
   "<p class='mt-1'>"+esc(m.body||"")+"</p>"+
   (!mine&&!m.read?"<button onclick=\"markMailRead('"+esc(m.id)+"')\" class='mt-1 px-2 py-1 rounded bg-brand-700 text-white text-xs font-bold'>وضع كمقروءة</button>":"")+"</div>";
  }).join(""):"<p class='text-slate-500'>لا رسائل داخلية بعد.</p>";
  ["myMailInbox","adminMailInbox"].forEach(function(id){if($(id))$(id).innerHTML=html;});
 }).catch(function(e){toast("تعذر جلب البريد الداخلي: "+cloud().errAr(e));});};
window.markMailRead=function(id){
 cloud().updateDoc("internalMail/"+id,{read:true}).then(function(){return loadMail();})
 .catch(function(e){toast("تعذر التحديث: "+cloud().errAr(e));});};
window.adminArchive=function(uid,archived){
 if(currentRole!=="admin")return;
 if(!confirm(archived?"أرشفة هذا المشترك؟ تبقى بياناته قابلة للاستعادة.":"استعادة هذا المشترك؟"))return;
 cloud().updateSubscriber(uid,{archived:archived,status:archived?"archived":"active"})
 .then(function(){toast(archived?"أُرشف المشترك":"استُعيد المشترك");return loadAdmin();})
 .catch(function(e){toast("تعذر التنفيذ: "+cloud().errAr(e));});};

document.addEventListener("DOMContentLoaded",function(){injectAccountMail();applyRole(null);
 
injectNews();refreshServices(false).catch(function(){});
// Connection dot + duration beside version
var connSince=null;
function fmtDur(sec){sec=Math.max(0,sec|0);var h=(sec/3600)|0,m=((sec%3600)/60)|0,x=sec%60;
 return (h?h+":":"")+String(m).padStart(2,"0")+":"+String(x).padStart(2,"0")}
function connTick(){var d=$("connDot"),t=$("connTimer");if(!d||!t)return;
 if(connSince){d.style.background="#16a34a";t.textContent="متصل "+fmtDur(Date.now()/1000-connSince)}
 else{d.style.background="#dc2626";t.textContent="غير متصل"}}
function connPoll(){pair().then(function(){return req("/api/health",null,4000)}).then(function(h){
 connSince=(h.modemConnected&&h.modemSinceEpoch)?h.modemSinceEpoch:null;connTick();
}).catch(function(){connSince=null;connTick()})}
connPoll();setInterval(connPoll,10000);setInterval(connTick,1000);
// Editable packages (admin): name+price saved locally, applied on load
function planCards(){return Array.prototype.slice.call(document.querySelectorAll("#s6 .grid > div"))}
function applyPlans(){try{var saved=JSON.parse(localStorage.getItem("netpro-plans")||"[]");
 planCards().forEach(function(card,i){if(!saved[i])return;
  var h=card.querySelector("h3");if(h&&saved[i].name)h.textContent=saved[i].name;
  var price=card.querySelector(".text-3xl");if(price&&saved[i].price!=null)
   price.innerHTML=esc(saved[i].price)+' ر.س <span class="text-xs font-normal text-slate-500">/ شهر</span>';});
}catch(e){}}
window.editPlans=function(){var saved=[];
 planCards().forEach(function(card){var h=card.querySelector("h3"),price=card.querySelector(".text-3xl");
  var name=prompt("اسم الباقة:",h?h.textContent.trim():"");if(name===null){saved.push(null);return}
  var cur=price?(price.textContent.match(/\d+/)||["0"])[0]:"0";
  var p=prompt("سعر باقة "+name+" شهريًا بالريال:",cur);if(p===null){saved.push(null);return}
  saved.push({name:name,price:Math.max(0,parseInt(p,10)||0)});});
 localStorage.setItem("netpro-plans",JSON.stringify(saved));applyPlans();toast("حُفظت الباقات المعدّلة");};
(function(){var sec=$("s6");if(!sec)return;var b=document.createElement("button");
 b.textContent="✏️ تحرير الباقات";b.className="px-4 py-2 rounded-lg bg-brand-700 text-white font-bold text-sm mb-4";
 b.onclick=window.editPlans;sec.insertBefore(b,sec.firstChild);applyPlans();})();


 // Saudi finance settings: VAT by valid tax number, IBAN + 2 wallets
 (function(){var host=document.getElementById("tab-finance");if(!host||document.getElementById("finSettings"))return;
  var saved={};try{saved=JSON.parse(localStorage.getItem("netpro-finance")||"{}")}catch(e){}
  var div=document.createElement("div");div.id="finSettings";
  div.className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm mt-4";
  div.innerHTML="<h3 class='text-lg font-bold mb-2'>إعدادات مالية سعودية — ضريبة ودفع</h3>"+
   "<p class='text-sm text-slate-500 mb-4'>الرقم الضريبي فارغ = لا ضريبة إطلاقًا. رقم صحيح 15 رقمًا يبدأ وينتهي بـ3 = ضريبة قيمة مضافة 15% إجبارية، وسعر الاشتراك شاملها وتُستخرج منه في الفاتورة الضريبية المبسطة. الدفع تحويل بنكي أو محفظة رقمية برقم الجوال، والتفعيل باعتماد Administrator بعد الاستلام فقط. لا بيع ولا قبض قبل الحسم النظامي.</p>"+
   "<div class='grid grid-cols-1 sm:grid-cols-2 gap-3'>"+
   "<label class='text-sm font-bold'>الرقم الضريبي (اختياري)<input id='finTax' dir='ltr' maxlength='15' value='"+esc(saved.tax||"")+"' placeholder='3xxxxxxxxxxxxx3' class='mt-1 w-full px-3 py-2 rounded-lg border'></label>"+
   "<label class='text-sm font-bold'>آيبان التحويل البنكي<input id='finIban' dir='ltr' value='"+esc(saved.iban||"")+"' placeholder='SA…' class='mt-1 w-full px-3 py-2 rounded-lg border'></label>"+
   "<label class='text-sm font-bold'>محفظة رقمية 1 (اسمها + رقم الجوال)<input id='finW1' value='"+esc(saved.w1||"")+"' placeholder='مثال: برق 05xxxxxxxx' class='mt-1 w-full px-3 py-2 rounded-lg border'></label>"+
   "<label class='text-sm font-bold'>محفظة رقمية 2 (اسمها + رقم الجوال)<input id='finW2' value='"+esc(saved.w2||"")+"' placeholder='مثال: STC Pay 05xxxxxxxx' class='mt-1 w-full px-3 py-2 rounded-lg border'></label></div>"+
   "<div id='finPreview' class='mt-3 text-sm font-bold'></div>"+
   "<button id='finSave' class='mt-3 px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold text-sm'>حفظ الإعدادات المالية</button>";
  host.appendChild(div);
  function preview(){var tax=$("finTax").value.trim(),valid=/^3\d{13}3$/.test(tax);
   $("finPreview").textContent=!tax?"الضريبة: غير مطبقة (لا رقم ضريبي) — مثال اشتراك 59 ر.س = 59.00 دون ضريبة.":
    valid?"الضريبة: 15% شاملة — مثال اشتراك 59 ر.س شاملًا: الأساسي "+(59/1.15).toFixed(2)+" + ضريبة "+(59-59/1.15).toFixed(2)+" ر.س.":
    "الرقم الضريبي غير صحيح: يلزم 15 رقمًا يبدأ وينتهي بـ3، ولن تُطبق ضريبة حتى يصح.";}
  ["finTax"].forEach(function(id){$(id).addEventListener("input",preview)});preview();
  $("finSave").onclick=function(){var tax=$("finTax").value.trim();
   if(tax&&!/^3\d{13}3$/.test(tax)){toast("الرقم الضريبي غير صحيح؛ لم يُحفظ");return}
   var iban=$("finIban").value.replace(/\s/g,"").toUpperCase();
   if(iban&&!/^SA\d{22}$/.test(iban)){toast("الآيبان السعودي غير صحيح (SA + 22 رقمًا)؛ لم يُحفظ");return}
   localStorage.setItem("netpro-finance",JSON.stringify({tax:tax,iban:iban,w1:$("finW1").value.trim(),w2:$("finW2").value.trim()}));
   toast("حُفظت الإعدادات المالية");preview();};
 })();
 try{var firstAuth=true;cloud().onAuth(function(u){applyRole(u,firstAuth);firstAuth=false;if(u)loadAccount(u);});}catch(e){applyRole(null);}
 // wifi save button wiring without changing design
 var qrBtn=document.querySelector("button[onclick='generateQR()']");
 if(qrBtn){var b=document.createElement("button");b.type="button";b.textContent="حفظ أسماء الشبكات على المودم";
  b.className=qrBtn.className;b.onclick=saveWifiNames;qrBtn.parentNode.insertBefore(b,qrBtn);}
});
})();
