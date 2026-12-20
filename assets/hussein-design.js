// Hussein design bridge: exact uploaded theme, real NetPro agent/modem linking.
(function(){
"use strict";
var base="http://127.0.0.1:8765",token=null,audio=null;
function $(id){return document.getElementById(id)}
function toast(m){if(window.showToast)showToast(m)}
function req(path,data,timeout){
 var ctl=window.AbortController?new AbortController():null;
 var t=ctl?setTimeout(function(){ctl.abort()},timeout||15000):null;
 var o={method:data?"POST":"GET",headers:{"Content-Type":"application/json"},mode:"cors",credentials:"omit",cache:"no-store",signal:ctl?ctl.signal:undefined};
 if(token)o.headers["X-NetPro-Token"]=token;
 if(data)o.body=JSON.stringify(data);
 try{o.targetAddressSpace="loopback"}catch(e){}
 return fetch(base+path,o).then(function(r){return r.json().then(function(j){j._status=r.status;return j})}).finally(function(){if(t)clearTimeout(t)});
}
function pair(){
 if(token)return Promise.resolve();
 return req("/api/health",null,3000).then(function(h){
   if(!h.ok)throw new Error("الوسيط غير جاهز");
   return req("/api/pair-auto",{},3000).catch(function(){return req("/api/autopair",{},3000)});
 }).then(function(j){
   if(!j.ok||!j.token)throw new Error(j.error||"تعذر الاقتران التلقائي بالوسيط");
   token=j.token;
 });
}
function badge(text,ok){
 var b=$("modemLinkBadge");if(!b)return;b.textContent=text;
 b.className="px-3 py-1.5 rounded-full text-xs font-bold "+(ok?"bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300":"bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300");
}
window.connectModem=function(){
 var ip=($("modemIp").value||"192.168.8.1").trim(),pass=$("modemPassword").value,btn=$("connectModemBtn");
 if(!pass){toast("أدخل كلمة مرور المودم الحالية؛ لا توجد كلمة مرور افتراضية");return}
 btn.disabled=true;btn.textContent="جارٍ الكشف والربط…";badge("الحالة: جارٍ الربط الحقيقي…",false);
 pair().then(function(){return req("/api/modem/detect",{consent:true,address:ip},15000)})
 .then(function(d){
   if(!d.ok)throw new Error(d.error||"تعذر الكشف التلقائي");
   var best=d.best||{},entry=best.entry||best;
   return req("/api/modem/connect",{selection:best.selection||entry.id||"auto",entryId:entry.id||"",modelName:best.modelName||"",model:entry.id||"auto",address:ip,username:"",password:pass},20000);
 }).then(function(r){
   $("modemPassword").value="";
   if(!r.ok)throw new Error(r.error||"فشل الاتصال بالمودم");
   badge("الحالة: متصل فعليًا ("+ip+")",true);
   $("modemLinkResult").classList.remove("hidden");btn.textContent="مربوط فعليًا";
   toast(r.message||"تم الاتصال بالمودم فعليًا");
 }).catch(function(e){
   $("modemPassword").value="";badge("الحالة: لم ينجح الربط",false);
   toast("تعذر الربط: "+e.message+" — تأكد أن الكمبيوتر على شبكة المودم والوسيط يعمل");
 }).finally(function(){btn.disabled=false;if(btn.textContent.indexOf("جارٍ")===0)btn.textContent="ربط الآن"});
};
window.disconnectModem=function(){
 pair().then(function(){return req("/api/modem/disconnect",{},5000)}).then(function(r){
   if(!r.ok)throw new Error(r.error||"تعذر الفصل");
   badge("الحالة: غير مربوط بعد",false);$("modemLinkResult").classList.add("hidden");
   $("connectModemBtn").textContent="ربط الآن";toast("تم فصل جلسة المودم ومسح كلمة مروره");
 }).catch(function(e){toast("تعذر الفصل: "+e.message)});
};
window.testModemPing=function(){
 var ip=($("modemIp").value||"192.168.8.1").trim(),t=Date.now();
 pair().then(function(){return req("/api/modem/detect",{consent:true,address:ip},15000)}).then(function(d){
   if(!d.ok)throw new Error(d.error||"لا رد");
   toast("المودم يرد فعليًا على "+ip+" خلال "+(Date.now()-t)+"ms");
 }).catch(function(e){toast("فحص "+ip+" لم ينجح: "+e.message)});
};
window.togglePodcast=function(){
 var label=$("podcastLabel"),icon=$("podcastIcon");
 if(audio&&!audio.paused){audio.pause();label.textContent="تشغيل بودكاست تك الخليج";icon.textContent="🎙️";return}
 label.textContent="جارٍ جلب أحدث حلقة…";
 fetch("https://halshuhib.github.io/netguard-pro/podcast/latest.json",{cache:"no-store"}).then(function(r){return r.json()}).then(function(j){
   var url=j.audioUrl||j.audio||j.mp3||j.url;if(!url)throw new Error("لا رابط صوت");
   if(!audio)audio=new Audio(url);else if(audio.src!==url)audio.src=url;
   return audio.play();
 }).then(function(){label.textContent="إيقاف بودكاست تك الخليج";icon.textContent="⏸️"})
 .catch(function(){label.textContent="تشغيل بودكاست تك الخليج";icon.textContent="🎙️";toast("تعذر تشغيل البودكاست الآن")});
};
window.toggleBlock=function(){toast("الحظر قيد الإثبات على H155؛ لم يُنفذ أي حظر وهمي")};
window.generateQR=function(){toast("أدخل بيانات شبكة الضيوف الحقيقية أولًا؛ لن يُولد QR وهمي")};
})();
