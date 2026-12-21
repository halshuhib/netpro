(function(){
  "use strict";
  var D=window.NetProConsoleData,B=window.NetProConsoleBridge,root=document.getElementById("ncWorkspace");
  if(!B||!D||!root)return;
  function el(id){return document.getElementById(id);}
  function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
  var icons={
    cloud:'<path d="M6 18a5 5 0 0 1-1-10 7 7 0 0 1 13 2 4 4 0 0 1 0 8z"/>',
    wifi:'<path d="M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0M8 16a6 6 0 0 1 8 0"/><circle cx="12" cy="20" r="1"/>',
    devices:'<rect x="2" y="4" width="14" height="11" rx="2"/><path d="M5 19h8M9 15v4"/><rect x="17" y="10" width="5" height="11" rx="1"/>',
    sites:'<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20"/>',
    family:'<circle cx="9" cy="7" r="3"/><path d="M2 20v-2a7 7 0 0 1 14 0v2M17 5a3 3 0 0 1 0 6M19 14a5 5 0 0 1 3 5v1"/>',
    speed:'<path d="M3 18a10 10 0 1 1 18 0M12 14l5-6"/><circle cx="12" cy="15" r="2"/>',
    reports:'<path d="M5 2h10l5 5v15H5zM14 2v6h6M8 17v-4M12 17v-7M16 17v-5"/>',
    health:'<path d="M2 12h5l3-8 4 16 3-8h5"/>'
  };
  var services=[
    ["wifi","الواي فاي","الشبكات الرئيسية وشبكة الضيوف وقدرات المودم."],
    ["devices","أجهزة المنزل","اكتشف الأجهزة وابحث عنها وصدّر القائمة."],
    ["family","إدارة الأبناء","ملفات الأسرة وخطط أوقات الاستخدام المحلية."],
    ["sites","إدارة المواقع","قوائم المواقع المسموحة والمحظورة لكل ملف أسري."],
    ["speed","اختبار السرعة","قياس التنزيل والرفع وزمن الاستجابة."],
    ["reports","التقارير","سجل القياسات والتحليل المتقدم للباقة."],
    ["health","تشخيص الشبكة","حالة المتصفح والوسيط وخطوات معالجة الربط."],
    ["cloud","حساب Firebase","حالة الحساب والباقات ومزامنة ملفات الأسرة."]
  ];
  var current="",devices=[],wifi=null,reportData=null,reportAllowed=false,editing=-1,planSignature="",cloudUid=null,cloudRevision=null,cloudSignature="",familyKey="netpro-family-local-v1";
  function icon(id){return '<span class="nc-icon" aria-hidden="true"><svg viewBox="0 0 24 24">'+icons[id]+'</svg></span>';}
  function button(action,label,dark){return '<button type="button" class="nc-small'+(dark?' dark':'')+'" data-nc-action="'+action+'">'+label+'</button>';}
  function note(s){return '<div class="nc-note">'+esc(s)+'</div>';}
  function head(s){return '<h2>'+esc(s)+'</h2>';}
  function msg(s){var text=String(s==null?"":s);
   text=text.replace(/Firestore/g,"قاعدة البيانات").replace(/Firebase/g,"خدمة الحسابات").replace(/Administrator/g,"مدير النظام");
   if(/تعذر|فشل|خطأ|رفض|انتهت|غير صحيح/.test(text)&&/[A-Za-z]{3,}/.test(text.replace(/NetPro|VIP|QR|DNS|Ping|Mbps/g,""))){
    var head=text.split(/[:：]/)[0].replace(/[A-Za-z][A-Za-z0-9_().|\- ]*/g,"").trim();
    if(!/[\u0600-\u06FF]/.test(head))head="حدث خطأ غير متوقع";
    text=head+"؛ السبب: تعذّر إكمال العملية. الخطوة التالية: حدّث الصفحة وحاول مرة أخرى، وإن تكرر الأمر أبلغ الدعم داخل المنصة.";}
   var n=el("ncMessage");if(n)n.textContent=text;}

  function ncConfirm(title,message,confirmLabel){
    return new Promise(function(resolve){
      var old=document.getElementById("ncModal");if(old)old.remove();
      var wrap=document.createElement("div");wrap.id="ncModal";wrap.setAttribute("role","dialog");wrap.setAttribute("aria-modal","true");
      wrap.style.cssText="position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(2,6,23,.55)";
      wrap.innerHTML="<div style='width:100%;max-width:28rem;background:#fff;color:#0f172a;border-radius:1rem;overflow:hidden;box-shadow:0 25px 50px rgba(0,0,0,.3)'>"+
       "<div style='display:flex;justify-content:space-between;align-items:center;padding:1rem 1.25rem;background:linear-gradient(to left,#1d4ed8,#0891b2);color:#fff'>"+
       "<strong>"+esc(title)+"</strong><button type='button' data-nc-close aria-label='إغلاق' style='background:rgba(255,255,255,.2);border:0;color:#fff;width:2rem;height:2rem;border-radius:999px;font-weight:700'>✕</button></div>"+
       "<p style='padding:1rem 1.25rem;line-height:1.8'>"+esc(message)+"</p>"+
       "<div style='display:flex;gap:.75rem;padding:0 1.25rem 1.25rem'>"+
       "<button type='button' data-nc-yes style='flex:1;padding:.65rem;border:0;border-radius:.5rem;background:#059669;color:#fff;font-weight:700'>"+esc(confirmLabel||"تأكيد")+"</button>"+
       "<button type='button' data-nc-no style='flex:1;padding:.65rem;border:1px solid #cbd5e1;border-radius:.5rem;background:#fff;font-weight:700'>إلغاء</button></div></div>";
      document.body.appendChild(wrap);
      function close(v){document.removeEventListener("keydown",onKey);wrap.remove();resolve(v);}
      function onKey(e){if(e.key==="Escape")close(false);}
      wrap.querySelector("[data-nc-yes]").onclick=function(){close(true);};
      wrap.querySelector("[data-nc-no]").onclick=function(){close(false);};
      wrap.querySelector("[data-nc-close]").onclick=function(){close(false);};
      wrap.addEventListener("click",function(e){if(e.target===wrap)close(false);});
      document.addEventListener("keydown",onKey);
      wrap.querySelector("[data-nc-yes]").focus();});}
  function listRow(a,b){return '<div class="nc-item"><div><strong>'+esc(a)+'</strong><small>'+esc(b)+'</small></div></div>';}
  function stamp(t){if(!t)return "لم يُقَس بعد";var d=new Date(t);return isNaN(d.getTime())?"وقت غير متاح":d.toLocaleString("ar-SA");}
  function refresh(){
    var s=B.status(),last=s.lastSpeed||{},status=el("ncStatus");
    renderPlans();
    el("ncConnect").textContent=s.connected?"إدارة الواي فاي":"ربط المودم";
    status.classList.toggle("connected",s.connected);
    status.innerHTML='<span class="nc-dot"></span><span>'+esc(s.originAllowed===false?"المعاينة لا تدعم الربط المحلي":s.connected?"المودم متصل"+(s.modem&&s.modem.model?" · "+s.modem.model:""):s.paired?"الوسيط متصل · المودم غير مربوط":"المودم غير مربوط")+'</span>';
    var metrics=[["التنزيل",last.down==null?"—":last.down+" Mbps"],["الرفع",last.up==null?"—":last.up+" Mbps"],["الاستجابة",last.ping==null?"—":last.ping+" ms"],["الواي فاي",s.connected&&s.modem&&Array.isArray(s.modem.networks)?s.modem.networks.length+" شبكة":"—"]];
    el("ncMetrics").innerHTML=metrics.map(function(m){return '<div class="nc-metric"><small>'+esc(m[0])+'</small><strong dir="auto">'+esc(m[1])+'</strong></div>';}).join("");
  }
  el("ncServices").innerHTML=services.map(function(s){return '<button type="button" class="nc-service" data-nc-service="'+s[0]+'" aria-expanded="false">'+icon(s[0])+'<h3>'+s[1]+'</h3><p>'+s[2]+'</p><span class="nc-link">افتح الخدمة ←</span></button>';}).join("");
  function renderPlans(){
    var plans=B.planList(), signature=JSON.stringify(plans);
    if(signature===planSignature)return;
    planSignature=signature;
    var cards=[["مجاني","أدوات مجانية","اختبار السرعة وفحص الاتصال وعرض الشبكات والأجهزة عند الربط."]];
    plans.forEach(function(p){cards.push([p.price+" ر.س / شهر",p.name,p.desc]);});
    el("ncPlans").innerHTML=cards.map(function(p,i){
      return '<div class="nc-plan '+(i===1?"featured":"")+'"><span class="nc-pill">'+esc(p[0])+'</span><h3>'+esc(p[1])+'</h3><p>'+esc(p[2])+'</p><div class="nc-row" style="margin-top:12px">'+button(i?"plans":"free",i?"تفاصيل الباقة":"افتح اختبار السرعة")+'</div></div>';
    }).join("");
  }
  function sitesView(){
    var ps=profiles();
    return head("إدارة المواقع")+'<p>نظّم نطاقات المواقع لكل فرد من الأسرة.</p>'+
      note("هذه القوائم خطط محلية. لتنفيذ الحظر افتح الرقابة الأبوية في صفحة المودم إذا كان يدعمها.")+
      '<div class="nc-list">'+(ps.length?ps.map(function(p,i){
        return '<div class="nc-item"><div><strong>'+esc(p.name)+'</strong><small>'+esc("محظورة · "+(p.block||[]).join("، "))+'</small><br><small>'+esc("مسموحة · "+(p.allow||[]).join("، "))+'</small></div>'+button("siteEdit"+i,"تعديل القوائم")+'</div>';
      }).join(""):note("أنشئ ملفًا أسريًا أولًا لإضافة المواقع."))+'</div>'+button("newFamily","إدارة ملفات الأسرة",true);
  }
  function wifiView(){
    var s=B.status(),w=s.connected?(s.modem||wifi):null,networks=w&&Array.isArray(w.networks)?w.networks:[];
    var editable=!!(w&&w.capabilities&&w.capabilities.wifiRename);
    var admin=w&&/^192\.168\.\d{1,3}\.\d{1,3}$|^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$|^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(String(w.address||""))?
      '<a class="nc-small" href="http://'+esc(w.address)+'/" target="_blank" rel="noopener noreferrer">فتح صفحة المودم</a>':"";
    return head("إدارة الواي فاي")+'<p>تحكم بالشبكات التي يقرأها الوسيط من المودم.</p><div class="nc-row">'+button("wifiRead","تحديث القراءة",true)+admin+button("connect","إعداد الربط")+'</div>'+
      '<div class="nc-list">'+(networks.length?networks.map(function(n){
        return '<div class="nc-network"><div class="nc-item"><div><strong dir="auto">'+esc(n.ssid||"شبكة مخفية")+'</strong><small>'+esc((n.guest?"ضيوف":"رئيسية")+" · "+(n.enabled?"تعمل":"متوقفة"))+'</small></div><span class="nc-pill">'+(n.enabled?"نشطة":"متوقفة")+'</span></div>'+
          (editable?'<form class="nc-rename" data-index="'+esc(n.index)+'"><label>اسم الشبكة الجديد<input name="ssid" required dir="auto" value="'+esc(n.ssid)+'"></label><button class="nc-small" type="submit">حفظ الاسم</button></form>':"")+'</div>';
      }).join(""):note("لا توجد قراءة شبكات متاحة بعد."))+'</div>'+
      (s.connected&&w&&/H155/i.test(String(w.model||""))&&networks.some(function(n){return n.guest;})?'<div class="nc-row">'+button("guestOn","تشغيل الضيوف")+button("guestOff","إيقاف الضيوف")+'</div>':"")+
      '<details class="nc-qr"><summary>إنشاء رمز QR لشبكة</summary><form id="ncQrForm"><div class="nc-form"><label>اسم الشبكة<input name="ssid" required maxlength="32"></label><label>كلمة المرور<input name="pass" type="password" required minlength="8" autocomplete="off"></label></div><button type="submit" class="nc-small">إنشاء الرمز محليًا</button><div id="ncQrResult"></div></form></details>'+
      note(editable?"قد ينقطع الاتصال مؤقتًا عند تغيير الاسم. لا تُعرض كلمات مرور الشبكة.":"لتفعيل تحرير الأسماء اربط المودم بوسيط 3.18 أو أحدث. يمكنك استخدام صفحة المودم للإعدادات الأخرى.");
  }
  function deviceRows(ds){return ds.length?ds.map(function(d){return listRow(d.name&&d.name!=="--"?d.name:d.mac,[d.ip,d.mac].filter(Boolean).join(" · "));}).join(""):note("لم تُقرأ أجهزة بعد.");}
  function devicesView(){
    return head("أجهزة المنزل")+'<p>قائمة الأجهزة التي رصدها الوسيط عبر الشبكة المحلية.</p><div class="nc-row">'+button("devicesRead","قراءة الأجهزة",true)+button("devicesCsv","تصدير CSV")+'</div>'+
      '<label for="ncSearch">بحث بالاسم أو IP أو MAC</label><input id="ncSearch" placeholder="ابحث في الأجهزة"><div class="nc-list" id="ncDeviceList">'+deviceRows(devices)+'</div>'+note("الرصد المحلي قد لا يشمل الأجهزة النائمة أو الأجهزة في شبكات فرعية أخرى.");
  }
  function profiles(){try{var v=JSON.parse(localStorage.getItem(familyKey)||"[]");return Array.isArray(v)?v:[];}catch(e){return [];}}
  function saveProfiles(v){try{localStorage.setItem(familyKey,JSON.stringify(v));return true;}catch(e){msg("تعذر حفظ البيانات في المتصفح.");return false;}}
  var dayNames=["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
  function familyView(){
    var ps=profiles(),p=ps[editing]||{}, days=Array.isArray(p.days)?p.days:[0,1,2,3,4,5,6];
    return head("إدارة الأبناء")+'<p>أنشئ ملفات محلية لتنظيم أجهزة الأسرة ووضع أوقات مقترحة للاستخدام.</p>'+
      note("الخطط محفوظة في هذا المتصفح للتنظيم. قوائم المواقع والأوقات للتخطيط المحلي ولا تحظر الإنترنت تلقائيًا. طبّقها من إعدادات الرقابة الأبوية في المودم إن كانت متاحة.")+
      button("openCloud","مزامنة الملفات مع Firebase")+
      '<form id="ncFamilyForm"><div class="nc-form"><label>اسم الملف<input name="name" maxlength="40" required value="'+esc(p.name||"")+'" placeholder="ملف الأسرة"></label>'+
      '<label>معرّف الجهاز MAC اختياري<input name="mac" dir="ltr" maxlength="17" value="'+esc(p.mac||"")+'" placeholder="AA:BB:CC:DD:EE:FF"></label>'+
      '<label>مواقع محظورة مقترحة<input name="block" dir="auto" value="'+esc((p.block||[]).join(", "))+'" placeholder="example.com"></label>'+
      '<label>مواقع مسموحة مقترحة<input name="allow" dir="auto" value="'+esc((p.allow||[]).join(", "))+'" placeholder="example.com"></label>'+
      '<label>بداية الوقت<input type="time" name="start" required value="'+esc(p.start||"08:00")+'"></label>'+
      '<label>نهاية الوقت<input type="time" name="end" required value="'+esc(p.end||"21:00")+'"></label></div>'+
      '<fieldset class="nc-days"><legend>أيام الاستخدام</legend>'+dayNames.map(function(n,i){return '<label><input type="checkbox" name="days" value="'+i+'" '+(days.indexOf(i)!==-1?"checked":"")+'> '+n+'</label>';}).join("")+'</fieldset>'+
      '<button class="nc-small dark" type="submit">'+(editing<0?"حفظ ملف الأسرة":"حفظ التعديل")+'</button> '+(editing<0?"":button("cancelEdit","إلغاء"))+'</form>'+
      '<div class="nc-list">'+ps.map(function(p,i){return '<div class="nc-item"><div><strong>'+esc(p.name)+'</strong><small dir="auto">'+esc(p.start+" – "+p.end+(p.mac?" · "+p.mac:""))+'</small><br><small>'+esc(D.inWindow(p,new Date())?"داخل الوقت المخطط الآن":"خارج الوقت المخطط الآن")+'</small><small> · '+esc("محظورة: "+(p.block||[]).join("، ")+" · مسموحة: "+(p.allow||[]).join("، "))+'</small></div><div class="nc-row">'+button("edit"+i,"تعديل")+button("remove"+i,"حذف")+'</div></div>';}).join("")+'</div>';
  }
  function speedView(){
    var s=B.status(),v=s.lastSpeed||{};
    return head("اختبار سرعة الإنترنت")+'<p>يقيس الاختبار التنزيل والرفع وزمن الاستجابة من جهازك. قد يستهلك حتى نحو 125 ميغابايت.</p>'+
      '<div class="nc-list">'+listRow("آخر قياس",stamp(v.at))+listRow("التنزيل",v.down==null?"—":v.down+" Mbps")+listRow("الرفع",v.up==null?"—":v.up+" Mbps")+listRow("الاستجابة",v.ping==null?"—":v.ping+" ms")+'</div>'+button("speedRun","ابدأ القياس",true);
  }
  function reportsView(){
    var h=D.recent(B.history());
    return head("التقارير")+'<h3>سجل السرعة المحلي · مجاني</h3>'+
      '<div class="nc-list">'+(h.length?h.slice().reverse().map(function(x){return listRow(stamp(x.at),x.down+" ↓ / "+x.up+" ↑ Mbps");}).join(""):note("لا توجد قياسات محلية بعد."))+'</div>'+
      button("basicCsv","تصدير السجل المحلي")+
      '<h3 style="margin-top:20px">التحليل المتقدم · مدفوع</h3><p>يحلل قياسات الوسيط المسجلة ضمن الباقة المؤهلة.</p>'+
      '<div class="nc-row"><select id="ncPeriod" aria-label="فترة التقرير"><option value="7">آخر 7 أيام</option><option value="30">آخر 30 يومًا</option></select>'+button("reportRun","عرض التقرير",true)+button("plans","الباقات")+'</div><div id="ncReportResult"></div>';
  }
  function healthView(){
    var s=B.status();
    return head("تشخيص الشبكة")+'<div class="nc-list">'+listRow("اتصال المتصفح",navigator.onLine?"متصل بالشبكة المحلية أو الإنترنت":"غير متصل")+
      listRow("الوسيط المحلي",s.paired?"مقترن":s.health==="current"?"يعمل دون اقتران":"غير مقترن")+
      listRow("المودم",s.connected?"متصل":"غير مربوط")+'</div><div class="nc-row">'+button("healthRefresh","إعادة الفحص")+button("connect","إعداد الربط",true)+'</div>';
  }
  function cloudView(){
    return head("الحساب والمزامنة")+'<div id="ncCloudStatus"></div>'+
      '<div class="nc-row">'+button("cloudLogin","تسجيل الدخول",true)+button("cloudSave","حفظ ملفات الأسرة في Firebase")+
      button("cloudLoad","استعادة ملفات الأسرة")+'</div>'+
      note("المزامنة اختيارية. الحفظ يرسل أسماء الملفات ومعرّفات MAC وأوقات الاستخدام وقوائم المواقع إلى حسابك في Firestore. الاستعادة تستبدل ملفات هذا المتصفح بعد التأكيد. كلمات مرور المودم لا تُرفع.");
  }
  function refreshCloud(){
    var status=el("ncCloudStatus");if(!status)return;
    var c=B.cloudStatus(),sig=JSON.stringify(c);
    if(sig===cloudSignature)return;
    cloudSignature=sig;
    if(c.uid!==cloudUid){cloudUid=c.uid;cloudRevision=null;}
    status.innerHTML='<div class="nc-list">'+
      listRow("مكتبة Firebase",c.ready?"مهيأة":"غير متاحة")+
      listRow("قراءة الباقات من Firestore",({connected:"نجحت",empty:"لا توجد باقات منشورة",error:"تعذرت القراءة",pending:"جارٍ التحقق",unavailable:"غير متاحة"})[c.pricing]||"غير معروفة")+
      listRow("حساب المشترك",c.uid?c.email||"مسجل":"لم يسجل الدخول")+'</div>';
    var login=root.querySelector('[data-nc-action="cloudLogin"]');if(login)login.hidden=!!c.uid;
    ["cloudSave","cloudLoad"].forEach(function(a){var b=root.querySelector('[data-nc-action="'+a+'"]');if(b)b.disabled=!c.uid;});
  }
  var views={sites:sitesView,wifi:wifiView,devices:devicesView,family:familyView,speed:speedView,reports:reportsView,health:healthView,cloud:cloudView};
  function render(){
    if(!views[current])return;
    root.innerHTML=views[current]()+'<p class="nc-muted" id="ncMessage" role="status"></p>';
    if(current==="cloud"){cloudSignature="";refreshCloud();}
    if(current==="devices"){
      el("ncSearch").oninput=function(){var q=this.value.toLowerCase().trim();el("ncDeviceList").innerHTML=deviceRows(devices.filter(function(d){return [d.name,d.ip,d.mac].join(" ").toLowerCase().indexOf(q)!==-1;}));};
    }
    if(current==="wifi"){
      root.querySelectorAll(".nc-rename").forEach(function(form){
        form.onsubmit=async function(e){
          e.preventDefault();var name=this.elements.ssid.value.trim(),index=this.dataset.index;
          if(!name||new TextEncoder().encode(name).length>32){msg("أدخل اسمًا لا يتجاوز 32 بايت.");return;}
          if(!await ncConfirm("تغيير اسم الشبكة","قد ينقطع الواي فاي مؤقتًا وستحتاج الأجهزة إلى إعادة الاتصال.","تغيير الاسم"))return;
          task(function(){return B.wifiRename(index,name).then(B.readWifi);},function(v){wifi=v;render();msg("تأكد الوسيط من تغيير الاسم.");});
        };
      });
      el("ncQrForm").onsubmit=function(e){
        e.preventDefault();var f=new FormData(this),ssid=String(f.get("ssid")).trim(),pass=String(f.get("pass"));
        try{
          var matrix=B.qr(ssid,pass),size=matrix.length+8,path="";
          matrix.forEach(function(row,y){row.forEach(function(on,x){if(on)path+="M"+(x+4)+" "+(y+4)+"h1v1h-1z";});});
          el("ncQrResult").innerHTML='<svg class="nc-qr-code" viewBox="0 0 '+size+' '+size+'" role="img" aria-label="رمز شبكة الواي فاي"><rect width="100%" height="100%" fill="white"/><path d="'+path+'" fill="black"/></svg>';
          this.elements.pass.value="";
        }catch(err){msg(err.message);}
      };
    }
    if(current==="family"){
      el("ncFamilyForm").onsubmit=function(e){
        e.preventDefault();var f=new FormData(this),mac=String(f.get("mac")||"").trim().toUpperCase();
        if(mac&&!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)){msg("أدخل عنوان MAC بالصيغة الصحيحة.");return;}
        var p=profiles(),days=f.getAll("days").map(Number);if(!days.length||f.get("start")===f.get("end")){msg("اختر يومًا واحدًا على الأقل ووقتين مختلفين.");return;}if(editing<0&&p.length>=30){msg("الحد الأقصى 30 ملفًا محليًا.");return;}
        var name=String(f.get("name")).trim();if(!name){msg("أدخل اسم الملف.");return;}
        var parse=function(key){return String(f.get(key)||"").split(/[,،\n]+/).map(function(x){return x.trim();}).filter(Boolean);};
        var rawBlock=parse("block"),rawAllow=parse("allow"),block=D.domains(rawBlock),allow=D.domains(rawAllow);
        if(rawBlock.length>30||rawAllow.length>30||rawBlock.concat(rawAllow).some(function(x){return !D.domain(x);})||block.some(function(x){return allow.indexOf(x)!==-1;})){
          msg("أدخل نطاقات صحيحة دون تكرار بين القائمتين، بحد أقصى 30 لكل قائمة.");return;
        }
        var profile={name:name,mac:mac,start:f.get("start"),end:f.get("end"),days:days,block:block,allow:allow};
        if(editing>=0&&editing<p.length)p[editing]=profile;else p.push(profile);
        if(saveProfiles(p)){editing=-1;render();msg("حُفظ الملف محليًا.");}
      };
    }
  }
  function open(id){
    current=id;root.classList.remove("hidden");
    document.querySelectorAll("[data-nc-service]").forEach(function(b){b.setAttribute("aria-expanded",String(b.dataset.ncService===id));});
    render();root.scrollIntoView({behavior:"smooth",block:"start"});
  }
  function download(text,name){var u=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(function(){URL.revokeObjectURL(u);},2000);}
  function task(fn,success){
    var id=current;msg("جارٍ التنفيذ…");
    Promise.resolve().then(fn).then(function(v){if(current===id)success(v);}).catch(function(e){if(current===id)msg(e.message||"تعذر إكمال العملية.");});
  }
  var search=el("ncServiceSearch");
  if(search)search.oninput=function(){
    var q=this.value.trim().toLowerCase(),count=0;
    document.querySelectorAll("[data-nc-service]").forEach(function(card){
      var match=card.textContent.toLowerCase().indexOf(q)!==-1;card.hidden=!match;if(match)count++;
    });
    el("ncSearchEmpty").hidden=count>0;
  };
  document.querySelector(".nc-console").addEventListener("click",async function(e){
    var svc=e.target.closest("[data-nc-service]");if(svc){open(svc.dataset.ncService);return;}
    var btn=e.target.closest("[data-nc-action]");if(!btn)return;
    var a=btn.dataset.ncAction;
    if(a==="newFamily"){editing=-1;open("family");return;}
    if(/^siteEdit[0-9]+$/.test(a)){editing=Number(a.slice(8));open("family");return;}
    if(a==="openCloud"){open("cloud");return;}
    if(a==="cloudLogin"){B.cloudLogin();return;}
    if(a==="cloudLoad"){
      task(B.cloudLoad,async function(result){
        if(B.cloudStatus().uid!==result.uid){msg("تغير الحساب أثناء القراءة.");return;}
        var data=result.data;
        if(!data){cloudRevision=0;msg("لا توجد نسخة سحابية بعد.");return;}
        if(data.schema!==1||!Array.isArray(data.profiles)||!Number.isInteger(data.revision)){
          msg("صيغة النسخة السحابية غير مدعومة.");return;
        }
        var clean=D.cleanProfiles(data.profiles);
        if(clean.length!==data.profiles.length){msg("تحتوي النسخة السحابية على بيانات غير صالحة.");return;}
        cloudRevision=data.revision;
        if(!await ncConfirm("استعادة النسخة السحابية","استبدال ملفات الأسرة في هذا المتصفح بالنسخة السحابية؟","استبدال الملفات"))return;
        if(saveProfiles(clean)){editing=-1;msg("استُعيدت الملفات إلى هذا المتصفح.");}
      });
    }
    if(a==="cloudSave"){
      if(!await ncConfirm("حفظ ملفات الأسرة سحابيًا","إرسال ملفات الأسرة ومعرّفات MAC وأوقات الاستخدام وقوائم المواقع إلى حسابك في Firebase؟","إرسال وحفظ"))return;
      var local=profiles(),clean=D.cleanProfiles(local);
      if(clean.length!==local.length){msg("تعذر التحقق من جميع الملفات المحلية.");return;}
      task(function(){
        if(cloudRevision!==null)return B.cloudSave(clean,cloudRevision);
        return B.cloudLoad().then(function(r){
          if(r.data)throw new Error("توجد نسخة سحابية. استعدها أولًا للتحقق منها قبل الحفظ.");
          return B.cloudSave(clean,0);
        });
      },function(r){if(B.cloudStatus().uid!==r.uid){msg("تغير الحساب أثناء الحفظ.");return;}cloudRevision=r.revision;msg("حُفظت الملفات في Firebase.");});
    }
    if(a==="connect"){B.connect();return;}
    if(a==="free"){open("speed");return;}
    if(a==="basicCsv"){var h=D.recent(B.history());if(!h.length){msg("لا توجد قياسات للتصدير.");return;}download(D.csv(h),"netpro-local-speed.csv");}
    if(a==="cancelEdit"){editing=-1;render();}
    if(/^edit[0-9]+$/.test(a)){editing=Number(a.slice(4));render();}
    if(a==="plans"){B.plans();return;}
    if(a==="wifiRead")task(B.readWifi,function(v){wifi=v;render();msg("اكتملت قراءة الشبكات.");refresh();});
    if(a==="devicesRead")task(B.readDevices,function(v){devices=v;render();msg("اكتملت قراءة الأجهزة.");});
    if(a==="devicesCsv"){if(!devices.length){msg("اقرأ الأجهزة أولًا.");return;}download(window.NetProInsights.inventoryCsv(devices),"netpro-devices.csv");}
    if(a==="guestOn"||a==="guestOff"){
      if(!await ncConfirm("تغيير شبكة الضيوف","قد ينقطع اتصال الواي فاي مؤقتًا. هل تؤكد تغيير شبكة الضيوف؟","تأكيد التغيير"))return;
      task(function(){return B.guest(a==="guestOn").then(B.readWifi);},function(v){wifi=v;render();msg("تم تحديث قراءة شبكة الضيوف.");});
    }
    if(a==="speedRun"){msg("جارٍ اختبار السرعة…");btn.disabled=true;B.speed();}
    if(a==="reportRun"){
      var days=Number(el("ncPeriod").value),promise=B.report(days);
      if(!promise){msg("التقرير المتقدم يتطلب اشتراكًا مؤهلًا. افتح تفاصيل الباقات.");return;}
      task(function(){return promise;},function(r){
        reportData=r;reportAllowed=true;el("ncReportResult").innerHTML='<div class="nc-list">'+
          listRow("عدد القياسات",r.samples)+listRow("وسيط التنزيل",r.down.median==null?"—":r.down.median+" Mbps")+
          listRow("وسيط الاستجابة",r.ping.median==null?"—":r.ping.median+" ms")+listRow("الانقطاعات المسجلة",r.outages)+'</div>'+
          (r.samples?button("reportCsv","تصدير التقرير"):"");msg("اكتمل التحليل.");
      });
    }
    if(a==="reportCsv"&&reportData&&reportAllowed&&B.canReport())download(window.NetProInsights.csv(reportData),"netpro-report.csv");
    if(a==="healthRefresh"){refresh();render();msg("حُدثت الحالة المعروضة.");}
    if(/^remove[0-9]+$/.test(a)){var p=profiles(),i=Number(a.slice(6));if(i<p.length&&await ncConfirm("حذف ملف أسري","حذف هذا الملف المحلي؟","حذف الملف")){p.splice(i,1);editing=-1;if(saveProfiles(p))render();}}
  });
  el("ncConnect").onclick=function(){if(B.status().connected)open("wifi");else B.connect();};
  el("ncTest").onclick=function(){open("speed");};
  window.addEventListener("netpro-speed",function(e){refresh();if(current==="speed"){render();msg(e.detail.error||"اكتمل القياس.");}});
  refresh();setInterval(function(){refresh();if(current==="cloud")refreshCloud();},5000);
})();
