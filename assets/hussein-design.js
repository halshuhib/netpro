// Hussein design bridge: exact uploaded theme, every service wired for real.
(function(){
"use strict";
var base="http://127.0.0.1:8765",token=null,audio=null,state=null,coupon=null;
function $(id){return document.getElementById(id)}
function esc(x){return String(x==null?"":x).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function toast(m){if(window.showToast)showToast(m)}
function req(path,data,timeout){
 var ctl=window.AbortController?new AbortController():null;
 var t=ctl?setTimeout(function(){ctl.abort()},timeout||20000):null;
 var o={method:data?"POST":"GET",headers:{"Content-Type":"application/json"},mode:"cors",credentials:"omit",cache:"no-store",signal:ctl?ctl.signal:undefined};
 if(token)o.headers["X-NetPro-Token"]=token;
 if(data)o.body=JSON.stringify(data);
 try{o.targetAddressSpace="loopback"}catch(e){}
 return fetch(base+path,o).then(function(r){return r.json().then(function(j){j._status=r.status;if(!j.ok)throw new Error(j.error||("HTTP "+r.status));return j})})
 .catch(function(e){if(e.name==="AbortError")throw new Error("انتهت مهلة الوسيط؛ تأكد أنه يعمل على كمبيوترك");throw e})
 .finally(function(){if(t)clearTimeout(t)});
}
function pair(){
 if(token)return Promise.resolve();
 return req("/api/health",null,3000).then(function(h){
   if(!h.ok)throw new Error("الوسيط غير جاهز");
   return req("/api/pair-auto",{},3000);
 }).then(function(j){token=j.token;var b=$("agentBadge");if(b)b.textContent="يعمل الآن v"+(j.version||"")});
}
function badge(text,ok){var b=$("modemLinkBadge");if(!b)return;b.textContent=text;
 b.className="px-3 py-1.5 rounded-full text-xs font-bold "+(ok?"bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300":"bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300");}
function busy(btn,label){if(!btn)return function(){};var old=btn.textContent;btn.disabled=true;btn.textContent=label||"جارٍ التنفيذ…";
 return function(){btn.disabled=false;btn.textContent=old}}
function renderState(){
 if(!state)return;
 var modem=state.modem,devices=state.devices||[],dash=state.dashboard||{};
 if($("kpiModemState"))$("kpiModemState").textContent=modem?"متصل فعليًا":"غير مربوط";
 if($("kpiModemModel"))$("kpiModemModel").textContent=modem?((modem.model||"مودم")+" — "+(modem.address||"")):(state.modemError||"اربط المودم من شاشة الواي فاي");
 if($("kpiDevices"))$("kpiDevices").textContent=String(devices.length);
 var hist=dash.speedHistory||[],last=hist[hist.length-1];
 if(last&&$("kpiPing")){$("kpiPing").textContent=(last.ping==null?"--":last.ping+" ms");
  $("kpiSpeed").textContent="تنزيل "+last.down+" / رفع "+last.up+" Mbps";}
 var body=$("devicesBody");
 if(body){
  body.innerHTML=devices.length?devices.map(function(d){
   var sched=(state.schedules||[]).filter(function(r){return r.mac===d.mac}).map(function(r){return r.from+"–"+r.to}).join("، ")||"لا جدولة";
   return "<tr><td class='p-3.5 font-bold'>"+esc(d.name)+"<div class='text-xs font-normal text-slate-500'>"+esc(d.type||"")+" "+esc(d.vendor||"")+"<br><span dir='ltr'>"+esc(d.mac)+"</span></div></td>"+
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
  sel.innerHTML="<option value='guest'>شبكة الضيوف</option>"+devices.map(function(d){
   return "<option value='"+esc(d.mac)+"'>"+esc(d.name)+" ("+esc(d.mac)+")</option>"}).join("");
  if(cur)sel.value=cur;
 }
 if(modem&&modem.networks){
  var nets=modem.networks,main=nets.filter(function(n){return !n.guest}),guest=nets.filter(function(n){return n.guest})[0];
  if(main[0]&&$("wifi24"))$("wifi24").value=main[0].ssid;
  if(main[1]&&$("wifi5"))$("wifi5").value=main[1].ssid;
  else if(main[0]&&$("wifi5"))$("wifi5").value=main[0].ssid;
  if(guest&&$("guestSsid"))$("guestSsid").value=guest.ssid;
  badge("الحالة: متصل فعليًا ("+(modem.address||"")+")",true);
  var r=$("modemLinkResult");if(r)r.classList.remove("hidden");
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
  state=j;renderState();if(announce)toast("حُدّثت الشبكات والأجهزة فعليًا: "+(j.devices||[]).length+" جهاز");
  return j;
 }).catch(function(e){
  if($("agentBadge"))$("agentBadge").textContent="الوسيط لا يرد";
  if($("devicesBody"))$("devicesBody").innerHTML="<tr><td colspan='6' class='p-3.5'>تعذر جلب الأجهزة: "+esc(e.message)+". شغّل ملف التحديث والربط على كمبيوترك ثم حدّث.</td></tr>";
  if(announce)toast("تعذر التحديث: "+e.message);throw e;
 });
};
window.connectModem=function(){
 var ip=($("modemIp").value||"192.168.8.1").trim(),pass=$("modemPassword").value,btn=$("connectModemBtn"),done=busy(btn,"جارٍ الكشف والربط…");
 if(!pass){done();toast("أدخل كلمة مرور المودم الحالية؛ لا توجد كلمة مرور افتراضية");return}
 badge("الحالة: جارٍ الربط الحقيقي…",false);
 pair().then(function(){return req("/api/modem/detect",{consent:true,address:ip},15000)})
 .then(function(d){var best=d.best||{},entry=best.entry||best;
  return req("/api/modem/connect",{entryId:entry.id||"",modelName:best.modelName||"",address:ip,username:"",password:pass},20000);})
 .then(function(r){$("modemPassword").value="";toast(r.message||"تم الاتصال بالمودم فعليًا");return refreshServices(false);})
 .catch(function(e){$("modemPassword").value="";badge("الحالة: لم ينجح الربط",false);toast("تعذر الربط: "+e.message);})
 .finally(done);
};
window.disconnectModem=function(){pair().then(function(){return req("/api/modem/disconnect",{},5000)})
 .then(function(){badge("الحالة: غير مربوط بعد",false);toast("تم فصل جلسة المودم ومسح كلمة مروره");return refreshServices(false);})
 .catch(function(e){toast("تعذر الفصل: "+e.message)});};
window.testModemPing=function(){var ip=($("modemIp").value||"192.168.8.1").trim(),t=Date.now();
 pair().then(function(){return req("/api/ping",{host:ip},15000)}).then(function(j){
  toast("المودم يرد فعليًا على "+ip+": "+j.avgMs+"ms");})
 .catch(function(e){toast("فحص "+ip+" لم ينجح: "+e.message)});};
window.runPingDns=function(btn){var done=busy(btn,"جارٍ قياس السرعة والبنق…");
 pair().then(function(){return req("/api/speedtest",{},45000)}).then(function(j){
  var s=j.sample;toast("سرعة حقيقية: تنزيل "+s.down+" ورفع "+s.up+" Mbps وبنق "+(s.ping==null?"--":s.ping+"ms"));
  return refreshServices(false);}).catch(function(e){toast("تعذر قياس السرعة: "+e.message)}).finally(done);};
window.coverageCalc=function(btn){
 var area=prompt("مساحة المنزل بالمتر المربع؟","150"),walls=prompt("عدد الجدران الخرسانية؟","4");
 area=+area;walls=+walls;if(!area||area<10){toast("أدخل مساحة صحيحة");return}
 var nodes=Math.max(1,Math.ceil(area/120)+Math.floor(walls/4));
 toast("تحتاج تقريبًا "+nodes+" نقطة Mesh لمنزل "+area+"م² و"+walls+" جدران");};
window.saveDeviceName=function(mac){
 var name=document.querySelector("[data-name-mac='"+mac+"']").value.trim();
 var cat=document.querySelector("[data-cat-mac='"+mac+"']").value;
 pair().then(function(){return req("/api/device/name",{mac:mac,name:name,category:cat},10000)})
 .then(function(j){toast(j.message);return refreshServices(false);})
 .catch(function(e){toast("تعذر حفظ التسمية: "+e.message)});};
window.toggleBlockMac=function(mac,blocked,btn){
 if(!confirm((blocked?"حظر":"فك حظر")+" الجهاز "+mac+" على المودم فعليًا؟"))return;
 var done=busy(btn,"جارٍ التنفيذ على المودم…");
 pair().then(function(){return req("/api/apply",{action:blocked?"device.block":"device.unblock",mac:mac,confirmed:true},20000)})
 .then(function(j){toast(j.message);return refreshServices(false);})
 .catch(function(e){toast("تعذر "+(blocked?"الحظر":"فك الحظر")+": "+e.message)})
 .finally(done);};
window.toggleBlock=function(){toast("اختر جهازًا حقيقيًا من القائمة ثم اضغط حظر الجهاز")};
window.saveSchedule=function(){
 var target=$("scheduleTarget").value,from=$("scheduleFrom").value,to=$("scheduleTo").value;
 if(!from||!to||from===to){toast("حدد فترة إيقاف صحيحة من ساعة إلى ساعة مختلفة");return}
 var rules=((state&&state.schedules)||[]).slice();
 rules.push({id:Date.now().toString(36),label:"فترة إيقاف",target:target==="guest"?"guest":"device",
  mac:target==="guest"?"":target,from:from,to:to,enabled:true});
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
 var second=main[1]||main[0];
 if(second&&$("wifi5").value.trim()&&$("wifi5").value.trim()!==second.ssid&&second!==main[0])
  jobs.push(req("/api/apply",{action:"network.update",indexes:second.indexes,ssid:$("wifi5").value.trim(),confirmed:true},25000));
 if(!jobs.length){toast("لا تغيير في أسماء الشبكات");return}
 pair().then(function(){return Promise.all(jobs)}).then(function(){toast("غُيّرت أسماء الشبكات على المودم وتُحقق منها");return refreshServices(false);})
 .catch(function(e){toast("تعذر تغيير الاسم: "+e.message)});};
window.openModemPage=function(){var ip=($("modemIp")||{}).value||"192.168.8.1";window.open("http://"+ip,"_blank");};
window.reportUnsupported=function(){
 var model=($("modemModel")||{}).value||"",ip=($("modemIp")||{}).value||"";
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
window.realLogin=function(form){
 var email=$("loginEmail").value.trim(),pwd=$("loginPwd").value;
 Promise.resolve().then(function(){return cloud().signIn(email,pwd,true)})
 .then(function(u){toast("سجلت الدخول فعليًا: "+u.email);showScreenByIndex("s3",2);return loadAccount(u);})
 .catch(function(e){toast("تعذر الدخول: "+cloud().errAr(e));});};
window.realResetPassword=function(){
 var email=$("loginEmail").value.trim();if(!email){toast("أدخل بريدك أولًا لاستعادة كلمة المرور");return}
 Promise.resolve().then(function(){return cloud().resetPassword(email)})
 .then(function(){toast("أُرسل رابط استعادة كلمة المرور إلى بريدك فعليًا");})
 .catch(function(e){toast("تعذر الإرسال: "+cloud().errAr(e));});};
window.realTrial=function(){
 var name=$("trialName").value.trim(),phone=$("trialPhone").value.trim(),email=$("trialEmail").value.trim(),
 pwd=$("trialPassword").value,isp=$("trialIsp").value;
 if(!name||!/^05\d{8}$/.test(phone)||!email||pwd.length<8){toast("أكمل الاسم والجوال السعودي والبريد وكلمة مرور 8 أحرف");return}
 Promise.resolve().then(function(){return cloud().signUp(email,pwd,true)})
 .then(function(u){var now=new Date(),end=new Date(now.getTime()+14*864e5);
  return cloud().createSubscriber(u.uid,{name:name,phone:phone,email:email,isp:isp,plan:"trial",
   status:"trial",trialEndsAt:end.toISOString(),autoRenew:false}).then(function(){return u;});})
 .then(function(u){toast("فُعّلت تجربتك المجانية 14 يومًا فعليًا دون بطاقة");showScreenByIndex("s3",2);return loadAccount(u);})
 .catch(function(e){toast("تعذر تفعيل التجربة: "+cloud().errAr(e));});};
function loadAccount(u){
 if(!u)return Promise.resolve();
 return cloud().getSubscriber(u.uid).then(function(sub){
  if(sub&&$("kpiPlanDays")){
   var end=sub.trialEndsAt||sub.endsAt,days=end?Math.max(0,Math.ceil((new Date(end)-new Date())/864e5)):null;
   $("kpiPlanDays").textContent=days==null?"--":days+" يوم";
   $("kpiPlanNote").textContent="باقتك: "+(sub.plan||"--")+" — تجديد تلقائي: "+(sub.autoRenew?"مفعّل":"معطل");
  }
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
  var subs=a[0],reqs=a[1],tickets=a[2],models=a[3];
  document.querySelectorAll("#s8 .text-3xl,#s9 .text-3xl").forEach(function(el,i){
   var vals=[subs.length,reqs.filter(function(r){return r.status==="pending_payment"}).length,models.length,
    subs.filter(function(x){return x.archived}).length,subs.filter(function(x){return x.plan&&x.plan!=="trial"}).length,
    subs.filter(function(x){return x.plan==="vip"}).length,"--"];
   if(vals[i]!=null)el.textContent=vals[i];});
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
document.addEventListener("DOMContentLoaded",function(){
 injectNews();refreshServices(false).catch(function(){});
 try{cloud().onAuth(function(u){if(u)loadAccount(u);});}catch(e){}
 // wifi save button wiring without changing design
 var qrBtn=document.querySelector("button[onclick='generateQR()']");
 if(qrBtn){var b=document.createElement("button");b.type="button";b.textContent="حفظ أسماء الشبكات على المودم";
  b.className=qrBtn.className;b.onclick=saveWifiNames;qrBtn.parentNode.insertBefore(b,qrBtn);}
});
})();
