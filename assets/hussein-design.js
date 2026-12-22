// Hussein design bridge: exact uploaded theme, every service wired for real.
(function(){
"use strict";
var base="http://127.0.0.1:8765",token=null,audio=null,state=null,coupon=null;
function $(id){return document.getElementById(id)}
// v3.28.35: real records arrive with mixed field types (numeric phone,
// Timestamp dates, map/array/empty fields). Display helpers must never
// throw or print [object Object]; an invalid value reads "--".
function npText(v,fb){try{
 if(v==null)return fb==null?"":fb;
 if(typeof v==="string")return v.trim()?v:(fb==null?"":fb);
 if(typeof v==="number"||typeof v==="boolean")return String(v);
 if(Array.isArray(v)){var j=v.map(function(x){return npText(x,"")}).filter(Boolean).join("، ");
  return j||(fb==null?"":fb);}
 return fb==null?"":fb;}catch(e){return fb==null?"":fb;}}
function npRecord(v){return v&&typeof v==="object"&&!Array.isArray(v)&&!(v instanceof Date)?v:null;}
function npList(v){return Array.isArray(v)?v.map(npRecord).filter(Boolean):[];}
function npNum(v){try{
 if(typeof v==="number")return isFinite(v)?v:0;
 var n=Number(String(npText(v,"")).replace(/[٠-٩]/g,function(c){return "٠١٢٣٤٥٦٧٨٩".indexOf(c);})
  .replace(/[^0-9.\-]/g,""));
 return isFinite(n)?n:0;}catch(e){return 0;}}
function esc(x){return npText(x,"").replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}

// تحويل آمن لأي قيمة تاريخ (نص/رقم/ختم قاعدة البيانات) دون افتراض أنها نص
function parseDateValue(v){try{
 if(v==null||v==="")return null;
 if(v instanceof Date)return isNaN(v)?null:v;
 if(typeof v==="object"){
  if(typeof v.toDate==="function"){var d=v.toDate();return d&&!isNaN(d)?d:null;}
  if(typeof v.toMillis==="function"){var m=v.toMillis();
   if(isFinite(m)){var dm=new Date(m);return isNaN(dm)?null:dm;}return null;}
  var sec=v.seconds!=null?v.seconds:v._seconds;
  if(sec!=null&&isFinite(+sec)){var ds=new Date(+sec*1000);return isNaN(ds)?null:ds;}
  return null;}
 if(typeof v==="number"){if(!isFinite(v)||!v)return null;
  var dn=new Date(Math.abs(v)<1e12?v*1000:v);return isNaN(dn)?null:dn;}
 if(typeof v!=="string")return null;
 var d2=new Date(v.trim());return isNaN(d2)?null:d2;}catch(e){return null;}}
// v3.28.35: planAr must exist in the top scope. Its later declaration
// sat in a narrower scope, so subscriber management + admin counters
// threw "planAr is not defined" and the whole section failed to render
// (NP-DB-02 on Hussein's screen) while finance rendered fine.
function planAr(p){var k=npText(p,"");return {trial:"تجربة 14 يومًا",basic:"الأساسية",silver:"الفضية",vip:"الذهبية VIP"}[k]||k||"--";}
window.planAr=planAr;
// v3.28.42 (Hussein): a badge under the sidebar title (and in the mobile
// header) symbolising the CURRENT plan, from the real subscription state.
// It re-renders on role change, on greeting load, on plan-rule changes and
// live via watchSubscriber, so approval/upgrade/expiry shows at once.
window.goPlansFromBadge=function(){
 if(window.showScreenByIndex)showScreenByIndex("s6",5);
 var sb=$("sidebar");
 if(window.innerWidth<1024&&sb&&!sb.classList.contains("translate-x-full")&&window.toggleSidebar)toggleSidebar();};
window.renderPlanBadge=function(){
 var hosts=[$("planBadgeSidebar"),$("planBadgeMobile")].filter(Boolean);
 if(!hosts.length)return;
 var role=(typeof currentRole!=="undefined"&&currentRole)||"guest";
 var sub=window._mySub||null;
 var st=(window.subState&&sub)?subState(sub):{kind:"loading"};
 var icon,label,style,renew=false;
 var red="background:linear-gradient(90deg,#dc2626,#e11d48);color:#fff;border:1px solid #fda4af";
 if(role==="admin"){icon="🛡️";label="Administrator — كل الخدمات";
  style="background:linear-gradient(90deg,#4f46e5,#7c3aed);color:#fff;border:1px solid #a5b4fc";}
 else if(role!=="subscriber"){icon="👤";label="زائر — اشترك للبدء";
  style="background:#1e293b;color:#cbd5e1;border:1px solid #475569";}
 else if(st.kind==="blocked"){icon="🚫";label="حساب محظور";style=red;}
 else if(st.kind==="expired"||st.kind==="grace"){icon="⛔";label="انتهى الاشتراك";style=red;renew=true;}
 else if(st.kind==="trial"){icon="🎁";
  label="تجربة 14 يومًا"+(st.daysLeft?" — متبقٍ "+st.daysLeft+" يوم":"");
  style="background:linear-gradient(90deg,#059669,#0d9488);color:#fff;border:1px solid #6ee7b7";}
 else if(st.kind==="active"){
  var plan=npText(sub&&sub.plan,"");
  if(plan==="vip"){icon="🥇";style="background:linear-gradient(90deg,#f59e0b,#fbbf24);color:#78350f;border:1px solid #fde68a";}
  else if(plan==="silver"){icon="🥈";style="background:linear-gradient(90deg,#6366f1,#0ea5e9);color:#fff;border:1px solid #a5b4fc";}
  else{icon="🔵";style="background:linear-gradient(90deg,#0284c7,#2563eb);color:#fff;border:1px solid #7dd3fc";}
  label=planAr(plan)+(st.daysLeft?" — متبقٍ "+st.daysLeft+" يوم":"");}
 else{icon="⏳";label="جارٍ جلب باقتك…";
  style="background:#1e293b;color:#cbd5e1;border:1px solid #475569";}
 var html="<div style='display:flex;flex-wrap:wrap;gap:6px;align-items:center'>"+
  "<button type='button' onclick='goPlansFromBadge()' title='باقتك الحالية — اضغط لعرض الباقات وحسابك' "+
  "style='"+style+";display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;"+
  "font-size:12px;font-weight:900;cursor:pointer;line-height:1.4'>"+
  "<span aria-hidden='true'>"+icon+"</span><span>"+esc(label)+"</span></button>"+
  (renew?"<button type='button' onclick='goPlansFromBadge()' "+
   "style='background:#059669;color:#fff;border:1px solid #6ee7b7;display:inline-flex;align-items:center;"+
   "padding:5px 12px;border-radius:999px;font-size:12px;font-weight:900;cursor:pointer;line-height:1.4'>"+
   "تجديد / ترقية</button>":"")+"</div>";
 hosts.forEach(function(h){h.innerHTML=html;});};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){renderPlanBadge();});
else renderPlanBadge();
function fmtDateOnly(v){var d=parseDateValue(v);if(!d)return "--";
 var pad=function(n){return (n<10?"0":"")+n};
 return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());}
// رسائل المستخدم بالعربية بالكامل: لا نص تقني إنجليزي ولا أسماء دوال
function arabicUserMessage(m){
 var text=String(m==null?"":m);
 var isErr=/تعذر|فشل|خطأ|رفض|غير متوفر|يرجى|تحقق|ممتلئة|عذراً|انتهت|غير صحيح|مرفوض/.test(text);
 text=text.replace(/Firestore/g,"قاعدة البيانات").replace(/Firebase/g,"خدمة الحسابات")
  .replace(/Administrator/g,"مدير النظام").replace(/businessRecords/g,"سجلات الأعمال")
  .replace(/403 Forbidden/g,"رفض الصلاحية").replace(/netpro_agent\.py/g,"الوسيط المحلي")
  .replace(/Parental Control/g,"الرقابة الأبوية").replace(/\bPing\b/g,"فحص الاتصال")
  .replace(/Failed to fetch|NetworkError|Load failed/g,"تعذر الاتصال بالوسيط على كمبيوترك");
 if(!isErr)return text;
 // v3.28.32: never swallow the named Arabic detail (source + cause + step)
 // just because a technical code is present; strip only raw English runs,
 // keeping error codes (NP-.. / permission-denied) for diagnosis.
 if(/[\u0600-\u06FF]/.test(text)){
  text=text.replace(/[A-Za-z][A-Za-z0-9_().|\- ]{8,}/g,function(m){
   return /^(NP-[A-Z]+-\d+|permission-denied|resource-exhausted|failed-precondition|unauthenticated|unavailable|not-found|invalid-argument|deadline-exceeded|internal|unknown)$/.test(m.trim())?m.trim():"";})
   .replace(/\s{2,}/g," ").replace(/\(\s*[,،]\s*/g,"(").trim();
  return text;}
 return "حدث خطأ غير متوقع؛ السبب: تعذّر إكمال العملية على الخادم أو في البيانات. الخطوة التالية: حدّث الصفحة وحاول مرة أخرى، وإن تكرر الأمر أبلغ الدعم داخل المنصة.";}

// ===== رموز الأخطاء ودليل الإصلاح (v3.28.7) =====
var NETPRO_ERRORS=[
 {code:"NP-DB-01",title:"رفض قاعدة البيانات للعملية",meaning:"قواعد قاعدة البيانات منعت القراءة أو الكتابة لهذا الحساب.",cause:"دخول بحساب غير صاحب البيانات، أو قواعد غير منشورة، أو بريد غير موثّق، أو محاولة تعديل حقل محمي (باقة/حالة).",steps:["اطلب من المستخدم تسجيل الخروج والدخول بالحساب الصحيح ثم إعادة المحاولة مرة واحدة.","تحقق في وحدة تحكم قاعدة البيانات أن القواعد المنشورة هي أحدث نسخة من ملف القواعد في المشروع.","تحقق أن مستند المشترك موجود وأن بريده موثّق، وأن العملية لا تعدّل حقولًا محمية من جهة العميل.","أعد إنتاج الخطأ بحساب اختبار مشترك وحساب مدير، وسجّل النتيجة قبل أي تعديل قواعد.","لا توسّع الصلاحيات لإسكات الخطأ؛ صحّح القاعدة بأضيق نطاق واختبر العزل بحسابين."],next:"تأكد أنك مسجل دخولك بالحساب الصحيح ثم حاول مرة أخرى، وإن تكرر الرفض أرسل رمز الخطأ للدعم."},
 {code:"NP-DB-02",title:"تعذر جلب أو حفظ البيانات",meaning:"لم تصل البيانات من الخادم أو لم تُحفظ.",cause:"انقطاع إنترنت، أو بيانات بصيغة غير متوقعة (تاريخ/رقم)، أو توقف مؤقت في خدمة الحسابات.",steps:["اطلب تحديث الصفحة وإعادة المحاولة، والتحقق من الإنترنت.","افحص شكل البيانات الراجعة: التواريخ قد تأتي ختمًا لا نصًا، فلا تفترض نوعها.","راجع سجل المتصفح ووحدة التحكم لمعرفة المستند المسبب دون عرض بيانات حساسة للمستخدم.","إن تكرر عند كل المستخدمين فالمشكلة خادم/قواعد، وإن عند مستخدم واحد فبيانات مستنده."],next:"حدّث الصفحة وحاول مرة أخرى، وإن تكرر الأمر أرسل رمز الخطأ للدعم."},
 {code:"NP-AUTH-01",title:"فشل تسجيل الدخول",meaning:"لم يُقبل البريد أو كلمة المرور.",cause:"بيانات خاطئة، أو حساب غير موجود، أو محاولات كثيرة مؤقتًا.",steps:["تأكد من البريد حرفيًا ومن عدم وجود مسافة زائدة، وجرّب إظهار كلمة المرور بالعين.","إن نسي كلمة المرور فاستخدم «نسيت كلمة المرور» مرة واحدة وانتظر الرسالة، ولا تكرر الطلب لأن كل طلب يلغي الرابط السابق.","تحقق أن الحساب موجود في خدمة الحسابات وغير معطّل.","لا تطلب كلمة المرور من المستخدم أبدًا في المحادثة أو التذكرة."],next:"تحقق من بريدك وكلمة المرور، أو استخدم «نسيت كلمة المرور» مرة واحدة وانتظر الرسالة."},
 {code:"NP-AUTH-02",title:"انتهت الجلسة أو يلزم الدخول",meaning:"الجلسة انتهت أو الصفحة تحتاج حسابًا مسجلًا.",cause:"خروج تلقائي، أو فتح رابط محمي كزائر، أو تبديل حساب.",steps:["اطلب تسجيل الدخول من جديد ثم العودة للخدمة نفسها.","إن تكرر الخروج فورًا فجرّب متصفحًا آخر وامسح ذاكرة الموقع المؤقتة.","تحقق أن دور الحساب (زائر/مشترك/مدير) يسمح بهذه الشاشة."],next:"سجّل دخولك من جديد ثم أعد المحاولة."},
 {code:"NP-AUTH-03",title:"مشكلة استعادة كلمة المرور",meaning:"رابط الاستعادة منتهٍ أو لم يصل.",cause:"طلبات متتابعة ألغت الرابط السابق، أو الرسالة في البريد المزعج، أو بريد مختلف.",steps:["اطلب رابطًا واحدًا فقط وانتظر وصوله، وافتح أحدث رسالة فقط.","ابحث في البريد المزعج/الترويجي، وتأكد أن البريد هو بريد الحساب نفسه.","لا ترسل روابط متتابعة؛ كل طلب جديد يلغي السابق."],next:"اطلب رابط الاستعادة مرة واحدة وافتح أحدث رسالة تصلك، وابحث في البريد المزعج."},
 {code:"NP-NET-01",title:"الوسيط غير موجود أو لا يرد",meaning:"الصفحة لم تجد وسيط NetPro على كمبيوتر المستخدم.",cause:"الوسيط غير مثبّت، أو متوقف، أو نسخة قديمة، أو المتصفح منع الاتصال المحلي.",steps:["اطلب تنزيل/تحديث الوسيط من الزر الأخضر أعلى الصفحة وتشغيله مرة واحدة.","تأكد أن الكمبيوتر على شبكة المنزل نفسها، ووافق على تأكيد المتصفح عند طلبه.","أعد تشغيل الوسيط أو الكمبيوتر مرة واحدة ثم حدّث الصفحة.","تحقق أن رقم إصدار الوسيط يطابق إصدار الصفحة؛ الزر يختفي عند التطابق."],next:"نزّل أو حدّث الوسيط من الزر الأخضر أعلى الصفحة وشغّله مرة واحدة، ثم حدّث الصفحة."},
 {code:"NP-NET-02",title:"انتهت مهلة الاتصال",meaning:"العملية أخذت وقتًا أطول من المسموح.",cause:"بطء شبكة، أو المودم يعيد تشغيل خدمته (مثل بعد الحظر)، أو الوسيط مشغول.",steps:["انتظر نصف دقيقة ثم أعد المحاولة مرة واحدة دون تكرار النقر.","إن كان بعد حظر/جدولة فالواي فاي قد ينقطع ثواني ويعود؛ تحقق من عودته أولًا.","جرّب وصلة كيبل للكمبيوتر إن أمكن، وقرّبه من المودم."],next:"انتظر قليلًا ثم أعد المحاولة مرة واحدة."},
 {code:"NP-NET-03",title:"مشكلة إنترنت أو فحص سرعة",meaning:"فحص السرعة أو الاتصال بالإنترنت لم يكتمل.",cause:"انقطاع مزود، أو ضعف إشارة، أو ازدحام شبكة أثناء القياس.",steps:["تأكد أن الإنترنت يعمل بفتح موقع آخر، ثم أعد القياس.","أوقف التنزيلات والبث أثناء القياس، وجرّب قرب المودم أو بالكيبل.","قارن بقياس ثانٍ بعد دقائق؛ قياس واحد لا يكفي للحكم على المزود."],next:"تأكد من الإنترنت ثم أعد فحص السرعة، وجرّب قرب المودم."},
 {code:"NP-MODEM-01",title:"فشل ربط المودم أو دخوله",meaning:"لم يستطع النظام تسجيل الدخول للمودم.",cause:"كلمة مرور مودم خاطئة، أو عنوان مودم مختلف، أو طراز يحتاج اسم مستخدم وكلمة مرور.",steps:["تأكد من كلمة مرور إدارة المودم (ليست كلمة الواي فاي بالضرورة) من ملصق الجهاز أو إعداداتك.","دع النظام يكشف الطراز تلقائيًا واملأ الحقول التي يعرضها فقط.","تأكد أن الكمبيوتر على شبكة هذا المودم نفسه، وجرّب عنوانه الافتراضي إن تغيّر.","لا ترسل كلمة مرور المودم للدعم؛ تبقى مشفرة على كمبيوترك فقط."],next:"تحقق من كلمة مرور إدارة المودم ومن أنك على شبكته، ثم أعد الربط خطوة خطوة."},
 {code:"NP-MODEM-02",title:"طراز مودم غير مدعوم حاليًا",meaning:"الطراز غير مدرج في قاعدة المودمات المدعومة بعد.",cause:"طراز جديد أو غير مختبر حيًا على النظام.",steps:["استخدم زر «افحص دعم مودمك قبل الاشتراك» واعرض النتيجة الصريحة للمستخدم.","بموافقة المستخدم أرسل طلب تطوير دعم بالبيانات التقنية فقط دون كلمة مرور.","الخدمات المجانية تبقى متاحة حتى يتوفر الدعم."],next:"طرازك غير مدعوم حاليًا؛ أرسل طلب تطوير دعم بموافقتك وسنعلمك عند توفره."},
 {code:"NP-MODEM-03",title:"حظر جهاز لم يُتحقق منه",meaning:"طُبّق طلب الحظر أو فكه لكن النظام لم يتأكد من النتيجة على المودم.",cause:"المودم يعيد تشغيل الواي فاي عند تطبيق قائمة الحظر فينقطع الاتصال ثواني.",steps:["انتظر عودة الواي فاي ثم حدّث قائمة الأجهزة وتحقق من حالة الجهاز فعليًا.","جرّب الجهاز المحظور نفسه: هل انقطع عنه الإنترنت فعلًا؟ هذا هو الإثبات.","وصّل كمبيوتر الوسيط بكيبل إن أمكن حتى لا يفصل جلسته أثناء الحظر.","لا تعلن نجاح الحظر قبل التحقق الحي على الجهاز."],next:"انتظر عودة الواي فاي ثم تحقق من الجهاز نفسه، وإن بقي متصلًا أرسل رمز الخطأ للدعم."},
 {code:"NP-MODEM-04",title:"تعذر تنفيذ إعداد واي فاي أو جدولة",meaning:"المودم رفض أو لم يؤكد تغيير إعداد (اسم شبكة/ضيوف/5GHz/جدولة).",cause:"جلسة مودم منتهية، أو إعداد غير مدعوم في الطراز، أو كلمة مرور شبكة ناقصة في رد المودم.",steps:["أعد ربط المودم مرة واحدة ثم أعد الإجراء.","عند جدولة كامل الواي فاي وصّل كمبيوتر الوسيط بكيبل ليعيد التشغيل نهاية الفترة.","تحقق من النتيجة في صفحة المودم نفسها قبل اعتبارها ناجحة.","إن رفض الطراز الإعداد فاعرضه «قيد الإثبات» ولا تدّعِ تنفيذه."],next:"أعد ربط المودم ثم حاول مرة أخرى، ووصّل الكمبيوتر بكيبل عند جدولة كامل الواي فاي."},
 {code:"NP-PAY-01",title:"مشكلة دفع أو تحويل",meaning:"لم يُسجَّل تأكيد التحويل أو بيانات الدفع ناقصة.",cause:"بيانات آيبان/محفظة غير مضبوطة من الإدارة، أو تحويل لم يُعتمد بعد.",steps:["تأكد أن بيانات الدفع مضبوطة من إعدادات مدير النظام، ولا قيم وهمية.","التفعيل بعد تأكيد التحويل واعتماد الإدارة فقط، خلال المدة المعلنة.","لا تطلب بيانات بطاقة؛ الدفع تحويل بنكي أو محفظة برقم الجوال."],next:"تأكد من بيانات التحويل ثم أكّد الدفع، وسيُفعَّل اشتراكك بعد اعتماد الإدارة."},
 {code:"NP-PAY-02",title:"كود خصم غير مقبول",meaning:"الكود منتهٍ أو مخصص لباقة أخرى أو للسنوي فقط.",cause:"انتهاء مدة الكود، أو تطبيقه على شهري/أسبوعي، أو باقة مختلفة.",steps:["تحقق من مدة الكود بالأيام وتاريخ نهايته من التفعيل في إدارة الباقات.","الأكواد للاشتراك السنوي فقط، والافتراضي بلا خصم.","حرّر الكود من إدارة الباقات إن احتاج تمديدًا أو تعديل قيمة."],next:"تأكد أن اشتراكك سنوي وأن الكود سارٍ لباقتك، أو تابع بلا خصم."},
 {code:"NP-PAY-03",title:"مشكلة اشتراك أو باقة",meaning:"طلب الاشتراك أو الترقية لم يكتمل.",cause:"تجربة منتهية، أو باقة حالية لا تسمح بالاختيار، أو طلب سابق قيد الاعتماد.",steps:["راجع حالة الاشتراك وتاريخ الانتهاء في حسابك.","أثناء الاشتراك: تمديد نفس الباقة أو ترقية لأعلى؛ وبعد الانتهاء أي باقة.","الخروج من الحساب لا يقطع اشتراكًا مدفوعًا حتى نهاية مدته."],next:"راجع حالة اشتراكك ثم اختر التمديد أو الترقية المناسبة."},
 {code:"NP-FILE-01",title:"مشكلة رفع ملف أو بنر",meaning:"الصورة/الملف لم يُرفع أو لم يُحفظ.",cause:"حجم كبير، أو صيغة غير مدعومة، أو رابط ليس صورة مباشرة، أو مساحة متصفح ممتلئة.",steps:["للبنر: المقاس المناسب 1200×300 بنسبة 4:1، والرفع حتى 5 ميغابايت ويُضغط تلقائيًا.","الرابط يجب أن يكون رابط صورة مباشرًا يبدأ بـ https.","إن امتلأت مساحة المتصفح فاحذف بنرات قديمة وجرّب صورة أصغر."],next:"جرّب صورة أصغر بالمقاس المناسب، أو رابط صورة مباشرًا."},
 {code:"NP-VAL-01",title:"بيانات ناقصة أو غير صحيحة",meaning:"حقل مطلوب فارغ أو بصيغة خاطئة.",cause:"جوال غير سعودي الصيغة، أو بريد ناقص، أو قيمة خارج الحد المسموح.",steps:["راجع الحقول المميزة وأكملها: الجوال 05xxxxxxxx والبريد كامل.","مدة كود الخصم بالأيام ولا تقل عن 5.","الرقم الضريبي إن وُجد 15 رقمًا يبدأ وينتهي بـ3، وفارغ يعني لا ضريبة."],next:"أكمل الحقول المطلوبة بالصيغة الصحيحة ثم حاول مرة أخرى."},
 {code:"NP-SYS-01",title:"خطأ عام غير مصنّف",meaning:"حدث خطأ لم يُصنَّف بعد.",cause:"سبب غير معروف يحتاج فحص الدعم.",steps:["اطلب تحديث الصفحة وإعادة المحاولة مرة واحدة، وسجّل الشاشة والخطوة التي ظهر عندها.","اطلب رمز الخطأ ولقطة الرسالة دون أي كلمات مرور.","أعد إنتاج الخطأ إن أمكن، ثم صنّفه وأضفه لهذا الدليل."],next:"حدّث الصفحة وحاول مرة أخرى، وإن تكرر أرسل رمز الخطأ للدعم."}
];
function netproErrorByCode(code){for(var i=0;i<NETPRO_ERRORS.length;i++)if(NETPRO_ERRORS[i].code===code)return NETPRO_ERRORS[i];return NETPRO_ERRORS[NETPRO_ERRORS.length-1];}
function classifyNetproError(text){
 var t=String(text||"");
 if(/كود الخصم|خصم/.test(t)&&/تعذر|غير|منته|رفض|لا ي/.test(t))return netproErrorByCode("NP-PAY-02");
 if(/قاعدة البيانات|قواعد|رفضت|permission/i.test(t))return netproErrorByCode("NP-DB-01");
 if(/استعادة كلمة المرور|رابط الاستعادة|نسيت كلمة المرور/.test(t))return netproErrorByCode("NP-AUTH-03");
 if(/سجّل الدخول|تسجيل الدخول|انتهت الجلسة|يلزم الدخول|للمشتركين|لمدير النظام/.test(t))return netproErrorByCode("NP-AUTH-02");
 if(/كلمة المرور|البريد.*غير|دخول.*فشل|تعذر الدخول/.test(t))return netproErrorByCode("NP-AUTH-01");
 if(/غير مدعوم|طلب تطوير|افحص دعم/.test(t))return netproErrorByCode("NP-MODEM-02");
 if(/حظر|فك الحظر/.test(t))return netproErrorByCode("NP-MODEM-03");
 if(/جدولة|كامل الواي فاي|شبكة الضيوف|5GHz|اسم الشبكة|رقم اتصال/.test(t))return netproErrorByCode("NP-MODEM-04");
 if(/المودم|ربط/.test(t))return netproErrorByCode("NP-MODEM-01");
 if(/وسيط|مثبّت|مثبت|اقتران/.test(t))return netproErrorByCode("NP-NET-01");
 if(/مهلة|انتهت مهلة|timeout/i.test(t))return netproErrorByCode("NP-NET-02");
 if(/سرعة|الإنترنت|اتصال/.test(t))return netproErrorByCode("NP-NET-03");
 if(/تحويل|دفع|آيبان|محفظة|فاتورة/.test(t))return netproErrorByCode("NP-PAY-01");
 if(/اشتراك|باقة|تجربة|ترقية|تجديد/.test(t))return netproErrorByCode("NP-PAY-03");
 if(/صورة|بنر|ملف|رفع|رابط صورة|ممتلئة/.test(t))return netproErrorByCode("NP-FILE-01");
 if(/جلب|حفظ|بيانات|إدارة/.test(t))return netproErrorByCode("NP-DB-02");
 if(/يرجى|أدخل|أكمل|اختر|غير صحيح|يجب/.test(t))return netproErrorByCode("NP-VAL-01");
 return netproErrorByCode("NP-SYS-01");}
function dedupeNextStep(text){
 var parts=String(text||"").split(/(?=الخطوة التالية[:：])/);
 if(parts.length<=2)return String(text||"");
 return parts[0].trim()+"\n\n"+parts[1].trim();}
window.NETPRO_ERRORS=NETPRO_ERRORS;window.classifyNetproError=classifyNetproError;

function toast(m){var text=arabicUserMessage(m);
 if(/تعذر|فشل|خطأ|رفض|غير متوفر|يرجى|ممتلئة|عذراً|انتهت|غير صحيح|مرفوض|غير مدعوم|يلزم|أدخل|أكمل|اختر|حدد/.test(text)
  &&text.indexOf("NP-")<0&&typeof classifyNetproError==="function"){
  var info=classifyNetproError(text);
  text=text+" (رمز الخطأ: "+info.code+") الخطوة التالية: "+info.next;}
 if(window.showToast)showToast(text)}

// ===== منبثقات NetPro الحديثة بهوية البوابة (بديل prompt/alert/confirm) =====
function netproModal(opts){
 opts=opts||{};
 return new Promise(function(resolve){
  var old=$("netproModal");if(old)old.remove();
  var wrap=document.createElement("div");wrap.id="netproModal";
  wrap.setAttribute("role","dialog");wrap.setAttribute("aria-modal","true");
  wrap.style.cssText="position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(2,6,23,.55);backdrop-filter:blur(3px)";
  var fields=(opts.fields||[]).map(function(f,i){
   var input=f.multiline
    ?"<textarea data-modal-field='"+esc(f.id)+"' rows='4' placeholder='"+esc(f.placeholder||"")+"' class='mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'>"+esc(f.value||"")+"</textarea>"
    :"<input data-modal-field='"+esc(f.id)+"' type='"+esc(f.type||"text")+"' value='"+esc(f.value||"")+"' placeholder='"+esc(f.placeholder||"")+"' class='mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'>";
   return "<label class='block text-sm font-bold text-right'>"+esc(f.label||"")+input+"</label>";}).join("");
  wrap.innerHTML="<div class='w-full max-w-md bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden'>"+
   "<div class='flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-l from-brand-700 via-sky-600 to-cyan-500 text-white'>"+
   "<h3 class='font-bold text-base'>"+esc(opts.title||"NetPro")+"</h3>"+
   "<button type='button' data-modal-close aria-label='إغلاق' class='w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 font-bold'>✕</button></div>"+
   "<div class='px-5 py-4 space-y-3'>"+
   (opts.message?"<p class='text-sm leading-relaxed text-slate-600 dark:text-slate-300' style='white-space:pre-line'>"+esc(opts.message)+"</p>":"")+
   (opts.errorCode?"<div class='flex flex-wrap items-center gap-2 rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 px-3 py-2'>"+
    "<span class='text-sm font-bold'>رمز الخطأ:</span><span dir='ltr' class='font-mono font-black text-red-700 dark:text-red-300'>"+esc(opts.errorCode)+"</span>"+
    "<button type='button' data-modal-copy class='px-3 py-1 rounded-lg border border-red-300 dark:border-red-700 text-xs font-bold'>نسخ الرمز</button>"+
    "<button type='button' data-modal-support class='px-3 py-1 rounded-lg bg-brand-700 text-white text-xs font-bold'>إرسال للدعم</button></div>":"")+fields+
   "<p data-modal-error class='hidden text-sm font-bold text-red-600'></p></div>"+
   "<div class='flex flex-wrap gap-3 px-5 pb-5'>"+
   "<button type='button' data-modal-confirm class='flex-1 px-5 py-2.5 rounded-lg "+(opts.danger?"bg-red-600 hover:bg-red-700":"bg-emerald-600 hover:bg-emerald-700")+" text-white font-bold text-sm'>"+esc(opts.confirmLabel||"تأكيد")+"</button>"+
   (opts.hideCancel?"":"<button type='button' data-modal-cancel class='flex-1 px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold text-sm'>"+esc(opts.cancelLabel||"إلغاء")+"</button>")+
   "</div></div>";
  document.body.appendChild(wrap);
  function close(val){document.removeEventListener("keydown",onKey);wrap.remove();resolve(val);}
  function onKey(e){if(e.key==="Escape")close(null);
   if(e.key==="Enter"&&!(e.target&&e.target.tagName==="TEXTAREA"))submitModal();}
  function submitModal(){
   var values={},valid=true;
   wrap.querySelectorAll("[data-modal-field]").forEach(function(el){
    values[el.dataset.modalField]=el.value;
    var f=(opts.fields||[]).filter(function(x){return x.id===el.dataset.modalField})[0];
    if(f&&f.required&&!el.value.trim())valid=false;});
   if(!valid){var err=wrap.querySelector("[data-modal-error]");
    err.textContent="أكمل الحقول المطلوبة أولًا";err.classList.remove("hidden");return;}
   close(values);}
  var copyBtn=wrap.querySelector("[data-modal-copy]");
  if(copyBtn)copyBtn.onclick=function(){
   var done=function(){copyBtn.textContent="نُسخ الرمز ✓";};
   if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(opts.errorCode).then(done).catch(done);
   else{var ta=document.createElement("textarea");ta.value=opts.errorCode;document.body.appendChild(ta);ta.select();try{document.execCommand("copy")}catch(e){}ta.remove();done();}};
  var supBtn=wrap.querySelector("[data-modal-support]");
  if(supBtn)supBtn.onclick=function(){var code=opts.errorCode,msg=opts.message||"";close(null);
   if(window.openSupportTicket)window.openSupportTicket("رمز الخطأ: "+code+"\n"+msg+"\n\nوصف ما حدث: ");};
  wrap.querySelector("[data-modal-confirm]").onclick=submitModal;
  var cancel=wrap.querySelector("[data-modal-cancel]");if(cancel)cancel.onclick=function(){close(null);};
  wrap.querySelector("[data-modal-close]").onclick=function(){close(null);};
  wrap.addEventListener("click",function(e){if(e.target===wrap)close(null);});
  document.addEventListener("keydown",onKey);
  var first=wrap.querySelector("[data-modal-field]")||wrap.querySelector("[data-modal-confirm]");
  if(first)first.focus();});}
window.netproConfirm=function(title,message,confirmLabel,danger){
 return netproModal({title:title,message:arabicUserMessage(message),confirmLabel:confirmLabel||"تأكيد",danger:!!danger})
  .then(function(v){return v!==null;});};
window.netproAlert=function(title,message){
 var text=dedupeNextStep(arabicUserMessage(message));
 var isAppliedInfo=/أُرسل (الحظر|فك الحظر|طلب|الأمر)|طُبّق (الحظر|فك الحظر|على المودم)|تُحقق تلقائيًا|تم التنفيذ|حُفظت|فُعّلت|شُغّلت|أُوقفت|غُيّرت/.test(text);
 var isHardErr=/تعذر|فشل|خطأ|رفض|غير متوفر|يرجى|ممتلئة|عذراً|انتهت|غير صحيح|مرفوض|غير مدعوم|يلزم|أدخل|أكمل/.test(text);
 var isErr=isHardErr||(!isAppliedInfo&&/تحقق/.test(text));
 var info=isErr?classifyNetproError(text):null;
 if(info&&text.indexOf("الخطوة التالية")<0)text=text+"\n\nالخطوة التالية: "+info.next;
 return netproModal({title:title,message:text,confirmLabel:"حسنًا",hideCancel:true,errorCode:info?info.code:""});};
window.netproPrompt=function(title,label,placeholder,multiline){
 return netproModal({title:title,confirmLabel:"إرسال",
  fields:[{id:"value",label:label,placeholder:placeholder||"",multiline:!!multiline,required:true}]})
  .then(function(v){return v?v.value.trim():null;});};
function req(path,data,timeout,retried){
 var ctl=window.AbortController?new AbortController():null;
 var t=ctl?setTimeout(function(){ctl.abort()},timeout||20000):null;
 var o={method:data?"POST":"GET",headers:{"Content-Type":"application/json","X-NetPro-Page":"1"},mode:"cors",credentials:"omit",cache:"no-store",signal:ctl?ctl.signal:undefined};
 if(token)o.headers["X-NetPro-Token"]=token;
 if(data)o.body=JSON.stringify(data);
 try{o.targetAddressSpace="loopback"}catch(e){}
 return fetch(base+path,o).then(function(r){return r.json().then(function(j){j._status=r.status;
   if(r.status===401&&!retried&&path.indexOf("/api/pair")!==0){token="";return pair(true).then(function(){return req(path,data,timeout,true)})}
   if(!j.ok){var err=new Error(j.error||("HTTP "+r.status));err.code=j.code||"";err.status=r.status;throw err}return j})})
 .catch(function(e){if(e.name==="AbortError")throw new Error("انتهت مهلة الوسيط؛ تأكد أنه يعمل على كمبيوترك");
   if(e instanceof TypeError||/Failed to fetch|NetworkError|Load failed/i.test(String(e.message||e)))
    throw new Error("تعذر الاتصال بالوسيط على كمبيوترك؛ قد يكون أُعيد تشغيله أو توقف لحظيًا. حدّث الوسيط من الزر أعلى الصفحة ثم أعد المحاولة مرة واحدة");
   throw e})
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
 // Group same-name interfaces (Wi-Fi + cable) into one row; never merge unnamed "--" devices.
 var grouped={},order=[];
 devices.forEach(function(d){var hasName=d.name&&d.name.trim()&&d.name.trim()!=="--";
  var k=hasName?d.name.trim().toLowerCase():d.mac;
  if(!grouped[k]){grouped[k]=Object.assign({},d,{ifaces:[],macs:[],wiredMacs:[],wifiBlocked:[]});order.push(k);}
  grouped[k].ifaces.push((d.wired?"كيبل":"واي فاي")+" "+d.mac);
  if(d.wired){if(grouped[k].wiredMacs.indexOf(d.mac)<0)grouped[k].wiredMacs.push(d.mac);}
  else{if(grouped[k].macs.indexOf(d.mac)<0)grouped[k].macs.push(d.mac);grouped[k].wifiBlocked.push(!!d.blocked);}
 });
 devices=order.map(function(k){var g=grouped[k];g.blocked=g.macs.length>0&&g.wifiBlocked.every(Boolean);return g});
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
   "<td class='p-3.5'>"+(d.macs&&d.macs.length?"<button onclick=\"toggleBlockMac('"+esc(d.macs.join(","))+"',"+(d.blocked?"false":"true")+",this)\" class='px-3 py-1 rounded-lg "+(d.blocked?"bg-emerald-600":"bg-red-600")+" text-white text-xs font-bold'>"+(d.blocked?"فك الحظر":"حظر الجهاز")+"</button>":"<span class='text-xs text-slate-500'>كيبل فقط — حظر الواي فاي لا يقطعه</span>")+"</td></tr>";
  }).join(""):"<tr><td colspan='6' class='p-3.5'>لا أجهزة حقيقية ظاهرة الآن. "+esc(state.devicesError||"تأكد أن الكمبيوتر على شبكة المودم ثم حدّث.")+"</td></tr>";
 }
 var sel=$("scheduleTarget");
 if(sel){
  var cur=sel.value,cats=["الأب","الأم","الابن","الابنة","ضيف","أجهزة ذكية"],netsAll=(modem&&modem.networks)||[];
  sel.innerHTML="<option value='all-wifi'>كامل الواي فاي (كل الشبكات)</option>"+
   netsAll.map(function(n){return "<option value='net:"+esc((n.indexes||[]).join(","))+"'>شبكة: "+esc(n.ssid)+(n.guest?" (ضيوف)":"")+"</option>"}).join("")+
   "<option value='guest'>شبكة الضيوف</option>"+
   cats.map(function(c){return "<option value='group:"+esc(c)+"'>مجموعة: "+esc(c)+"</option>"}).join("")+
   devices.map(function(d){return "<option value='"+esc(d.mac)+"'>"+esc(d.name)+" ("+esc(d.mac)+")</option>"}).join("");
  if(cur&&sel.querySelector("option[value='"+cur.replace(/'/g,"")+"']"))sel.value=cur;
 }
 if(modem&&modem.networks){
  var nets=modem.networks,main=nets.filter(function(n){return !n.guest}),guest=nets.filter(function(n){return n.guest})[0];
  if(main[0]&&$("wifi24")&&document.activeElement!==$("wifi24"))$("wifi24").value=main[0].ssid;
  var fiveNet=pickFive(main);
  if(fiveNet&&$("wifi5")&&document.activeElement!==$("wifi5"))$("wifi5").value=fiveNet.ssid;
  else if(main[0]&&$("wifi5")&&document.activeElement!==$("wifi5"))$("wifi5").value=main[0].ssid;
  if(guest&&$("guestSsid")&&document.activeElement!==$("guestSsid"))$("guestSsid").value=guest.ssid;
  var five=pickFive(main);
  if($("wifi5Status"))$("wifi5Status").textContent=five?("حالة 5GHz: "+(five.enabled?"تعمل الآن ✓":"موقوفة في المودم — اضغط تشغيل شبكة 5GHz")):"حالة 5GHz: لم تظهر شبكة ثانية من المودم";
  if($("wifi5Toggle"))$("wifi5Toggle").textContent=five&&five.enabled?"إيقاف شبكة 5GHz":"تشغيل شبكة 5GHz";
  badge("الحالة: متصل فعليًا ("+(modem.address||"")+")",true);
  var dc=$("disconnectModemBtn");if(dc)dc.classList.remove("hidden");
  var caps=state.modemCapabilities||{};
  var capChip=function(lbl,ok){return "<span class='px-2 py-0.5 rounded-full text-[11px] font-bold "+(ok?"bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300":"bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300")+"'>"+lbl+" "+(ok?"✓":"قيد الإثبات")+"</span>";};
  var sum=$("modemRealSummary");if(sum)sum.innerHTML="<div><strong>عنوان المودم:</strong> <span dir='ltr'>"+esc(modem.address||"--")+"</span></div>"+
   "<div><strong>الطراز:</strong> "+esc(modem.model||"--")+"</div>"+
   "<div><strong>الشبكات المقروءة:</strong> "+nets.length+" شبكة حقيقية</div>"+
   (caps.connected?"<div class='pt-2 flex flex-wrap gap-1.5'>"+
    capChip("حظر الأجهزة",caps.deviceBlock)+
    capChip("تشغيل/إيقاف الواي فاي",caps.wifiToggle)+
    capChip("تغيير اسم الشبكة",caps.wifiRename)+
    capChip("الضيوف",caps.guestToggle)+
    capChip("إعادة التشغيل",caps.reboot)+"</div>":"");
 }
 renderSchedules();
 if(window.renderActionLog)renderActionLog();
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
  "</span><button onclick='deleteSchedule("+i+")' class='px-3 py-1 rounded bg-red-600 text-white text-xs font-bold'>أرشفة الفترة</button></div>";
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
window.disconnectModem=async function(){
 if(!await netproConfirm("فصل ربط المودم","فصل ربط المودم ومسح جلسته وكلمة مروره من ذاكرة الوسيط؟","فصل الربط",true))return;
 pair().then(function(){return req("/api/modem/disconnect",{},5000)})
 .then(function(){badge("الحالة: غير مربوط بعد",false);
  var dc=$("disconnectModemBtn");if(dc)dc.classList.add("hidden");
  var sum=$("modemRealSummary");if(sum)sum.innerHTML="<div><strong>عنوان المودم:</strong> --</div><div><strong>الطراز:</strong> --</div><div><strong>الشبكات المقروءة:</strong> --</div>";
  wizSet(1,"active","فُصل الربط");wizBody("<p class='font-bold'>فُصل الربط ومُسحت جلسة المودم. اضغط «اربط مودمك الآن» متى أردت إعادة الربط.</p>");
  toast("تم فصل جلسة المودم ومسح كلمة مروره");return refreshServices(false);})
 .catch(function(e){toast("تعذر الفصل: "+e.message)});};
window.testModemPing=function(){startModemWizard();};
function freePanel(html){var el=$("freeToolResult");if(!el)return;el.classList.remove("hidden");el.innerHTML=html;el.scrollIntoView({behavior:"smooth",block:"center"});}
window.runPingDns=function(btn){var done=busy(btn,"جارٍ فحص Ping وDNS…");
 freePanel("<h4 class='text-lg font-bold mb-2'>📡 فحص Ping وDNS</h4><p class='text-sm'>جارٍ قياس زمن استجابة خوادم DNS من متصفحك وPing الحقيقي عبر الوسيط (إن كان يعمل)…</p>");
 var targets=[["Google DNS (8.8.8.8)","https://dns.google/resolve?name=example.com&type=A"],
  ["Cloudflare DNS (1.1.1.1)","https://cloudflare-dns.com/dns-query?name=example.com&type=A"],
  ["Quad9 DNS (9.9.9.9)","https://dns.quad9.net:5053/dns-query?name=example.com&type=A"]];
 var dnsJob=Promise.all(targets.map(function(t){var times=[];
  function once(n){if(n>=3)return Promise.resolve();var a=performance.now();
   var ctl=window.AbortController?new AbortController():null;
   var tm=ctl?setTimeout(function(){ctl.abort()},4000):null;
   return fetch(t[1],{headers:{accept:"application/dns-json"},cache:"no-store",signal:ctl?ctl.signal:undefined})
   .then(function(r){if(!r.ok)throw new Error("HTTP "+r.status);return r.json()})
   .then(function(){times.push(Math.round(performance.now()-a));return once(n+1)})
   .finally(function(){if(tm)clearTimeout(tm);});}
  return once(0).then(function(){times.sort(function(a,b){return a-b});return{name:t[0],ms:times[1]}})
  .catch(function(e){return{name:t[0],error:e&&e.name==="AbortError"?"انتهت المهلة":e.message}});}))
 var icmpHosts=[];
 if(state&&state.modem&&state.modem.address)icmpHosts.push(["المودم ("+state.modem.address+")",state.modem.address]);
 icmpHosts.push(["Cloudflare (1.1.1.1)","1.1.1.1"],["Google (8.8.8.8)","8.8.8.8"]);
 var pingJob=pair().then(function(){
  return Promise.all(icmpHosts.map(function(h){
   return req("/api/ping",{host:h[1]},18000).then(function(j){return{name:h[0],ms:j.avgMs}})
   .catch(function(e){return{name:h[0],error:e.message}});}));
 }).catch(function(){return null;});
 Promise.all([dnsJob,pingJob]).then(function(res){
  var rows=res[0],pings=res[1];
  var ok=rows.filter(function(r){return r.ms!=null}).sort(function(a,b){return a.ms-b.ms});
  var pingHtml=pings?("<h5 class='font-bold mt-4 mb-2'>⚡ فحص Ping ICMP الحقيقي (عبر الوسيط)</h5>"+
   pings.map(function(r){return "<div class='flex justify-between border-b py-2'><span class='font-bold'>"+esc(r.name)+"</span><span>"+(r.ms!=null?r.ms+" ms":"تعذر: "+esc(r.error))+"</span></div>"}).join(""))
   :"<p class='text-xs mt-3 text-slate-500'>لقياس Ping ICMP الحقيقي إلى المودم والإنترنت، شغّل وسيط NetPro المحلي.</p>";
  freePanel("<h4 class='text-lg font-bold mb-3'>نتيجة فحص Ping وDNS</h4>"+
   "<h5 class='font-bold mb-2'>🌐 زمن استجابة خوادم DNS (من متصفحك)</h5>"+rows.map(function(r){
   return "<div class='flex justify-between border-b py-2'><span class='font-bold'>"+esc(r.name)+"</span><span>"+(r.ms!=null?r.ms+" ms":"تعذر: "+esc(r.error))+"</span></div>"}).join("")+
   (ok.length?"<p class='mt-3 font-bold text-emerald-700'>الأسرع الآن في DNS: "+esc(ok[0].name)+" ("+ok[0].ms+" ms)</p>":"<p class='mt-3 font-bold text-red-700'>تعذر فحص DNS؛ تأكد من الإنترنت ثم أعد المحاولة.</p>")+
   pingHtml);
  toast(ok.length||pings?"اكتمل فحص Ping وDNS":"تعذر فحص Ping وDNS");}).finally(done);};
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
window.filterSupportedModems=function(isp){
 var q=($("modemGuideSearch")?$("modemGuideSearch").value:"").trim().toLowerCase();
 var selIsp=isp!=null?isp:(window._modemGuideIsp||"all");window._modemGuideIsp=selIsp;
 var db=(window.NetProCore&&NetProCore.MODEM_DATABASE)||[];
 var list=db.filter(function(e){
  if(selIsp!=="all"&&!(e.isp||[]).some(function(x){return String(x).toLowerCase().indexOf(selIsp.toLowerCase())>=0}))return false;
  if(!q)return true;
  return (String(e.manufacturer||"")+" "+(e.isp||[]).join(" ")+" "+(e.models||[]).join(" ")+" "+(e.gateways||[]).join(" ")).toLowerCase().indexOf(q)>=0;});
 var host=$("modemGuideList");if(!host)return;
 host.innerHTML=list.length?list.map(function(e){
  var adapted=e.adapter==="implemented"?"<span class='px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold'>محوّل دخول جاهز</span>":"<span class='px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold'>كشف فقط</span>";
  return "<div class='border rounded-lg p-3 space-y-1'><div class='flex flex-wrap justify-between gap-2 font-bold'><span>"+esc(e.manufacturer||"")+" — "+esc((e.isp||[]).join("، "))+"</span>"+adapted+"</div><div class='text-sm'>"+esc((e.models||[]).join("، "))+"</div><div class='text-xs text-slate-500'>الدخول: "+esc(e.authType==="password-only"?"كلمة مرور فقط":"اسم مستخدم وكلمة مرور")+" — البوابة: <span dir='ltr'>"+esc((e.gateways||[]).join("، "))+"</span></div></div>"}).join("")
  :"<p class='text-sm font-bold text-slate-500 col-span-2'>لا طراز يطابق البحث؛ يمكنك طلب إدراجه من معالج الربط.</p>";};
window.showSupportedModems=function(){
 var db=(window.NetProCore&&NetProCore.MODEM_DATABASE)||[];
 var total=db.reduce(function(n,e){return n+(e.models?e.models.length:0)},0);
 window._modemGuideIsp="all";
 freePanel("<h4 class='text-lg font-bold mb-2'>📘 أدلة المودمات السعودية ("+total+" طرازًا)</h4>"+
 "<p class='text-sm mb-3'>ابحث بطرازك أو صفِّ حسب مزود الخدمة؛ الكشف تلقائي وحقول الدخول تظهر حسب نوع المودم.</p>"+
 "<input id='modemGuideSearch' oninput='filterSupportedModems()' placeholder='ابحث مثل: H155 أو ZTE أو HG8245 أو Nokia…' class='w-full px-3 py-2 rounded-lg border text-sm mb-3'>"+
 "<div class='flex flex-wrap gap-1.5 mb-3'>"+[["all","الكل"],["STC","STC"],["Mobily","موبايلي"],["Zain","زين"],["Salam","سلام"],["Dawiyat","ضوئيات"],["Unlocked","مفتوح"]].map(function(x){
  return "<button type='button' onclick=\"filterSupportedModems('"+x[0]+"')\" class='px-3 py-1 rounded-full border text-xs font-bold hover:bg-sky-50 dark:hover:bg-slate-800'>"+x[1]+"</button>"}).join("")+"</div>"+
 "<div id='modemGuideList' class='grid grid-cols-1 md:grid-cols-2 gap-3 max-h-96 overflow-auto'></div>"+
 "<button onclick=\"showScreenByIndex('s5',4)\" class='mt-4 px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold'>اربط مودمك الآن</button>");
 filterSupportedModems("all");};
function speedHistory(){try{return JSON.parse(localStorage.getItem("netpro-speed-history-v1")||"[]")}catch(e){return[]}}
function mergedSpeedHistory(){
 var local=speedHistory().map(function(r){return Object.assign({},r,{src:"متصفح"})});
 var agent=((state&&state.dashboard&&state.dashboard.speedHistory)||[]).map(function(r){return Object.assign({},r,{src:"وسيط"})});
 var seen={},all=local.concat(agent).filter(function(r){
  if(!r||r.down==null)return false;
  var k=(r.isoAt||r.at||"")+"|"+r.down+"|"+r.up;if(seen[k])return false;seen[k]=1;return true;});
 all.sort(function(a,b){
  var ta=new Date(a.isoAt||a.at).getTime(),tb=new Date(b.isoAt||b.at).getTime();
  return (isNaN(tb)?0:tb)-(isNaN(ta)?0:ta);});
 return all;}
window.exportSpeedHistoryCsv=function(){
 var h=mergedSpeedHistory();if(!h.length){toast("لا قياسات سرعة لتصديرها بعد");return}
 var rows=[["التاريخ","المصدر","التنزيل Mbps","الرفع Mbps","الاستجابة ms"]].concat(h.map(function(r){
  return [r.isoAt||r.at||"",r.src||"",r.down,r.up,r.ping==null?"":r.ping]}));
 download("netpro-speed-history.csv","\ufeff"+rows.map(function(r){return r.map(csvCell).join(",")}).join("\n"),"text/csv;charset=utf-8");
 toast("نُزّل سجل قياسات السرعة CSV ("+h.length+" قياس)");};
window.runAgentSpeed=function(btn){if(!guardService("speed-test"))return;
 var done=busy(btn,"جارٍ القياس المتوازي عبر الوسيط…");
 var host=$("paidSpeedResult");
 if(host)host.innerHTML="<p>جارٍ القياس عالي الدقة (8 مسارات تنزيل / 6 مسارات رفع) عبر الوسيط المحلي…</p>";
 pair().then(function(){return req("/api/speedtest",{},60000)}).then(function(j){
  var s=j.sample||{};
  if($("speedBadge"))$("speedBadge").textContent="⚡ "+s.down+"↓ / "+s.up+"↑ Mbps";
  if($("kpiPing"))$("kpiPing").textContent=(s.ping==null?"--":s.ping+" ms");
  if($("kpiSpeed"))$("kpiSpeed").textContent="تنزيل "+s.down+" / رفع "+s.up+" Mbps";
  if(host)host.innerHTML="<div class='grid grid-cols-3 gap-3 text-center'>"+
   "<div class='border rounded-xl p-3'><div class='text-2xl font-extrabold text-emerald-600'>"+s.down+"</div><div class='text-xs font-bold'>تنزيل Mbps</div></div>"+
   "<div class='border rounded-xl p-3'><div class='text-2xl font-extrabold text-sky-600'>"+s.up+"</div><div class='text-xs font-bold'>رفع Mbps</div></div>"+
   "<div class='border rounded-xl p-3'><div class='text-2xl font-extrabold text-amber-600'>"+(s.ping==null?"--":s.ping)+"</div><div class='text-xs font-bold'>استجابة ms</div></div></div>"+
   "<p class='text-xs mt-2 text-slate-500'>قياس متوازي حقيقي عبر الوسيط المحلي (دقة عالية) وحُفظ في السجل.</p>";
  toast("اكتمل قياس الوسيط: تنزيل "+s.down+" / رفع "+s.up+" Mbps");
  return refreshServices(false).catch(function(){});
 }).catch(function(e){toast("تعذر القياس عبر الوسيط: "+e.message+" — يمكنك القياس من المتصفح");}).finally(done);};
function renderSpeedHistory(){var el=$("speedHistoryList");if(!el)return;
 var h=mergedSpeedHistory();
 if(!h.length){el.innerHTML="لا قياسات محفوظة بعد؛ شغّل فحص السرعة ليبدأ السجل.";return}
 var avg=function(k){return Math.round(h.reduce(function(n,r){return n+(+r[k]||0)},0)/h.length*10)/10};
 var maxD=Math.max.apply(null,h.map(function(r){return +r.down||0}));
 var minD=Math.min.apply(null,h.map(function(r){return +r.down||0}));
 el.innerHTML="<div class='flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800 p-3 text-xs font-bold mb-2'>"+
  "<span>عدد القياسات: "+h.length+" — المتوسط: "+avg("down")+"↓ / "+avg("up")+"↑ Mbps — الأعلى: "+maxD+" — الأدنى: "+minD+"</span>"+
  "<button type='button' onclick='exportSpeedHistoryCsv()' class='px-3 py-1 rounded bg-brand-700 text-white font-bold'>تصدير السجل CSV</button></div>"+
  h.slice(0,20).map(function(r){
   return "<div class='flex flex-wrap justify-between gap-2 border-b border-slate-100 dark:border-slate-800 py-2'><span>"+esc(r.at)+" <small class='text-slate-500'>("+esc(r.src)+")</small></span><strong>تنزيل "+r.down+" / رفع "+r.up+" Mbps — استجابة "+(r.ping==null?"--":r.ping)+" ms</strong></div>";}).join("");}
window.renderSpeedHistory=renderSpeedHistory;
window.runInternetSpeed=async function(btn,mode){if(mode==="paid"&&!guardService("speed-test"))return;
 var done=busy(btn,"جارٍ قياس السرعة…");
 var show=function(html){if(mode==="paid"){var el=$("paidSpeedResult");if(el)el.innerHTML=html;}
  else freePanel("<h4 class='text-lg font-bold mb-2'>🚀 فحص سرعة الإنترنت</h4>"+html);};
 show("<p>جارٍ قياس الاستجابة ثم التنزيل ثم الرفع من متصفحك فعليًا…</p>");
 try{
  var t0=performance.now();
  await fetch("https://speed.cloudflare.com/__down?bytes=0",{cache:"no-store"});
  var ping=Math.max(1,Math.round(performance.now()-t0));
  var downBytes=10000000,d0=performance.now();
  var resp=await fetch("https://speed.cloudflare.com/__down?bytes="+downBytes,{cache:"no-store"});
  if(!resp.ok)throw new Error("خادم القياس رد "+resp.status);
  var got=0;
  if(resp.body&&resp.body.getReader){var reader=resp.body.getReader();
   while(true){var chunk=await reader.read();if(chunk.done)break;got+=chunk.value.length;}}
  else{var buf=await resp.arrayBuffer();got=buf.byteLength;}
  var down=Math.round(got*8/Math.max((performance.now()-d0)/1000,0.05)/1e5)/10;
  var upBytes=2000000,payload=new Uint8Array(upBytes),u0=performance.now();
  var upResp=await fetch("https://speed.cloudflare.com/__up",{method:"POST",body:payload,cache:"no-store"});
  if(!upResp.ok)throw new Error("خادم الرفع رد "+upResp.status);
  var up=Math.round(upBytes*8/Math.max((performance.now()-u0)/1000,0.05)/1e5)/10;
  var rec={at:new Date().toLocaleString("ar-SA-u-nu-latn"),isoAt:new Date().toISOString(),down:down,up:up,ping:ping};
  var h=speedHistory();h.unshift(rec);localStorage.setItem("netpro-speed-history-v1",JSON.stringify(h.slice(0,20)));
  if($("speedBadge"))$("speedBadge").textContent="⚡ "+down+"↓ / "+up+"↑ Mbps";
  if($("kpiPing"))$("kpiPing").textContent=ping+" ms";
  if($("kpiSpeed"))$("kpiSpeed").textContent="تنزيل "+down+" / رفع "+up+" Mbps";
  renderSpeedHistory();
  show("<div class='grid grid-cols-3 gap-3 text-center'>"+
   "<div class='border rounded-xl p-3'><div class='text-2xl font-extrabold text-emerald-600'>"+down+"</div><div class='text-xs font-bold'>تنزيل Mbps</div></div>"+
   "<div class='border rounded-xl p-3'><div class='text-2xl font-extrabold text-sky-600'>"+up+"</div><div class='text-xs font-bold'>رفع Mbps</div></div>"+
   "<div class='border rounded-xl p-3'><div class='text-2xl font-extrabold text-amber-600'>"+ping+"</div><div class='text-xs font-bold'>استجابة ms</div></div></div>"+
   "<p class='text-xs mt-2 text-slate-500'>قياس حقيقي من متصفحك الآن وحُفظ في سجل القياسات.</p>");
  toast("اكتمل فحص سرعة الإنترنت: تنزيل "+down+" ورفع "+up+" Mbps");
 }catch(e){show("<p class='font-bold text-red-700'>تعذر فحص السرعة: "+esc(e.message)+" — تأكد من الإنترنت ثم أعد المحاولة.</p>");
  toast("تعذر فحص السرعة؛ تأكد من الإنترنت");}
 finally{done();}};
document.addEventListener("DOMContentLoaded",function(){renderSpeedHistory();});
window.saveDeviceName=function(mac){if(!guardService("device-management"))return;
 var nEl=document.querySelector("[data-name-mac='"+mac+"']"),cEl=document.querySelector("[data-cat-mac='"+mac+"']");
 if(!nEl||!cEl){toast("تحديث القائمة جارٍ؛ حاول حفظ التسمية مرة أخرى");return}
 var name=nEl.value.trim();
 var cat=cEl.value;
 pair().then(function(){return req("/api/device/name",{mac:mac,name:name,category:cat},10000)})
 .then(function(j){toast(j.message);
  // v3.28.44: a refresh failure after a successful save must not be
  // reported as a save failure (success + NP-DB-02 together).
  return refreshServices(false).catch(function(){return null;});})
 .catch(function(e){toast("تعذر حفظ التسمية: "+e.message)});};
window._npActionLog=[];
function npRecordAction(entry){
 try{
  var row=Object.assign({at:new Date().toLocaleTimeString("ar-SA",{hour:"2-digit",minute:"2-digit",second:"2-digit"})},entry||{});
  window._npActionLog.unshift(row);
  if(window._npActionLog.length>10)window._npActionLog=window._npActionLog.slice(0,10);
  renderActionLog();
 }catch(e){}
}
function renderActionLog(){
 var list=window._npActionLog||[];
 var html=list.length?list.map(function(r){
  var cls=r.status==="verified"?"border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30":
   r.status==="pending"?"border-amber-300 bg-amber-50/70 dark:bg-amber-950/30":
   "border-red-300 bg-red-50/70 dark:bg-red-950/30";
  var badgeTxt=r.status==="verified"?"✓ نُفّذ وتُحقّق على المودم":
   r.status==="pending"?"⏳ أُرسل — قيد التحقق التلقائي":"✕ لم ينعكس على المودم";
  var stepsHtml=(r.steps||[]).map(function(st){return "<div class='text-xs'>"+esc(st)+"</div>"}).join("");
  var nextBtn=r.status==="error"&&state&&state.modem&&state.modem.address?
   "<button type='button' onclick='openModemPage()' class='mt-2 px-3 py-1 rounded-lg border border-brand-700 text-brand-700 dark:text-sky-300 text-xs font-bold'>فتح صفحة المودم لإتمامها يدويًا</button>":"";
  return "<div class='border rounded-xl p-3 space-y-1 "+cls+"'>"+
   "<div class='flex flex-wrap items-center justify-between gap-2 text-xs font-black'><span>"+esc(r.title||"إجراء")+" — "+badgeTxt+"</span><span class='text-slate-500 font-normal'>"+esc(r.at)+"</span></div>"+
   stepsHtml+(r.detail?"<div class='text-xs font-bold mt-1'>"+esc(r.detail)+"</div>":"")+nextBtn+"</div>";
 }).join(""):"<p class='text-xs text-slate-500'>لم يُنفّذ أي أمر على المودم في هذه الجلسة بعد. عند تنفيذ أي حظر أو تغيير اسم أو جدولة ستظهر هنا الخطوات الفعلية ورد المودم.</p>";
 var sum=$("modemRealSummary");
 if(sum&&sum.parentNode&&!$("npActionLogCard")){
  var card=document.createElement("div");card.id="npActionLogCard";
  card.className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 space-y-2";
  card.innerHTML="<div class='flex items-center justify-between gap-2'><h4 class='text-sm font-black'>🧾 سجل التنفيذ والتحقق الفعلي على المودم</h4><button type='button' onclick='refreshServices(true)' class='text-xs font-bold text-brand-700 dark:text-sky-400 underline'>تحقق من المودم الآن</button></div><div id='npActionLogList' class='space-y-2'></div>";
  sum.parentNode.appendChild(card);
 }
 var host=$("npActionLogList");if(host)host.innerHTML=html;
 // Mirror latest receipt banner inside the active independent service page (s11)
 var s11Body=$("servicePageBody");
 if(s11Body&&$("s11")&&$("s11").classList.contains("active")&&list.length){
  var strip=$("npServiceReceipt");
  if(!strip){strip=document.createElement("div");strip.id="npServiceReceipt";strip.className="mb-3";s11Body.insertBefore(strip,s11Body.firstChild);}
  var latest=list[0];
  var c2=latest.status==="verified"?"border-emerald-400 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200":
   latest.status==="pending"?"border-amber-400 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200":
   "border-red-400 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200";
  strip.innerHTML="<div class='border-2 rounded-xl p-3 text-xs space-y-1 "+c2+"'>"+
   "<div class='font-black'>آخر أمر على المودم ("+esc(latest.at)+"): "+esc(latest.title||"")+"</div>"+
   (latest.steps||[]).map(function(st){return "<div>"+esc(st)+"</div>"}).join("")+
   (latest.detail?"<div class='font-bold'>"+esc(latest.detail)+"</div>":"")+
   (latest.status==="error"?"<button type='button' onclick='openModemPage()' class='mt-1 px-3 py-1 rounded bg-white text-slate-900 border font-bold'>فتح صفحة المودم</button>":"")+
   "</div>";
 }
}
window.renderActionLog=renderActionLog;
window.toggleBlockMac=async function(mac,blocked,btn){if(!guardService("device-block"))return;
 var macs=String(mac||"").split(",").map(function(x){return x.trim()}).filter(Boolean);mac=macs[0]||mac;
 if(!await netproConfirm(blocked?"حظر جهاز":"فك حظر جهاز","سيُطبق "+(blocked?"الحظر":"فك الحظر")+" على شبكة هذا الجهاز فقط. قد يعيد المودم تشغيل الواي فاي ثواني فينقطع اتصال كمبيوترك لحظات، ثم يعود ويعيد NetPro الربط تلقائيًا دون تدخلك — لا تضغط الزر مرة أخرى أثناء الانتظار. متابعة "+(blocked?"حظر":"فك حظر")+" الجهاز "+mac+"؟",blocked?"حظر الجهاز":"فك الحظر",blocked))return;
 var label=(blocked?"حظر ":"فك حظر ")+mac;
 var done=busy(btn,"جارٍ التطبيق على شبكة الجهاز… قد ينقطع الواي فاي ثواني ويعود تلقائيًا");
 pair(true).then(function(info){
  var pageVersion=window.__NP_PAGE_VERSION||"";
  function cmp(a,b){var x=String(a).split(".").map(Number),y=String(b).split(".").map(Number);for(var i=0;i<3;i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)-(y[i]||0)}return 0}
  if(pageVersion&&cmp(agentVersion,pageVersion)<0)throw new Error("الوسيط العامل أقدم من الصفحة (الوسيط v"+agentVersion+"، الصفحة v"+pageVersion+")؛ حدّث الوسيط أولًا، ولم يُرسل الحظر لوسيط قديم");
  npRecordAction({title:label,status:"pending",steps:["1) ✓ الوسيط الحالي v"+agentVersion+" على "+base,"2) ⏳ جارٍ إرسال أمر "+(blocked?"device.block":"device.unblock")+" لعناوين الواي فاي: "+macs.join("، ")]});
  return req("/api/apply",{action:blocked?"device.block":"device.unblock",mac:mac,macs:macs,confirmed:true},30000);})
 .then(function(j){
  var verified=!(j.result&&j.result.verified===false);
  npRecordAction({title:label,status:verified?"verified":"pending",
   steps:["1) ✓ الوسيط المحلي استقبل الأمر","2) ✓ أُرسل الأمر إلى المودم",verified?"3) ✓ تُحقق بالقراءة الراجعة من المودم":"3) ⏳ بانتظار عودة الواي فاي والتحقق التلقائي"],
   detail:j.message||""});
  toast(j.message||(verified?"تم التنفيذ على المودم وتُحقق منه":"أُرسل "+(blocked?"الحظر":"فك الحظر")+" إلى المودم، وجارٍ التحقق تلقائيًا بعد عودة الشبكة"));
  var tries=0;var again=function(){return refreshServices(false).then(function(){
   if(verified)return;
   var ds=((state&&state.devices)||[]).filter(function(x){return macs.indexOf(x.mac)>=0});
   if(ds.length===macs.length&&ds.every(function(x){return !!x.blocked===!!blocked})){
    npRecordAction({title:label,status:"verified",steps:["1) ✓ الوسيط أعاد الاتصال","2) ✓ تُحقق تلقائيًا من قائمة المودم"],detail:blocked?"الجهاز محظور الآن فعليًا على المودم":"فُك حظر الجهاز الآن فعليًا على المودم"});
    toast(blocked?"تُحقق تلقائيًا: الجهاز محظور الآن فعليًا على المودم":"تُحقق تلقائيًا: فُك حظر الجهاز الآن فعليًا على المودم");return;}
   if(++tries<18)return new Promise(function(r){setTimeout(r,3500)}).then(again);
  }).catch(function(){
   if(++tries<18)return new Promise(function(r){setTimeout(r,3500)}).then(again);
   toast("الوسيط يعيد الربط تلقائيًا؛ انتظر لحظات وسيظهر التحديث");});};
  return verified?again():setTimeout(again,3500);})
 .catch(function(e){
  var applied=/أُرسل|verify_pending|125001|125002|125003/.test(String(e.code||"")+" "+String(e.message||""));
  npRecordAction({title:label,status:applied?"pending":"error",
   steps:["1) ✓ الوسيط المحلي استقبل الأمر",applied?"2) ⏳ أُرسل الطلب ولم يثبت بالقراءة الراجعة بعد":"2) ✕ رفض المودم أو تعذر الإرسال",applied?"3) ⏳ يتحقق النظام تلقائيًا عند عودة الشبكة":"3) ✕ لم يُتحقق من التغيير"],
   detail:e.message||""});
  toast(applied?("لم يثبت "+(blocked?"الحظر":"فك الحظر")+" بعد بالقراءة الراجعة من المودم، فلا يُعد منفذًا؛ حدّث الأجهزة بعد قليل للتحقق")
               :("تعذر "+(blocked?"الحظر":"فك الحظر")+": "+e.message+" — الوسيط سيعيد الربط تلقائيًا؛ حدّث الأجهزة بعد قليل قبل إعادة المحاولة"));
  var tries=0;var again=function(){return refreshServices(false).then(function(){
   var ds=((state&&state.devices)||[]).filter(function(x){return macs.indexOf(x.mac)>=0});
   if(ds.length===macs.length&&ds.every(function(x){return !!x.blocked===!!blocked})){
    npRecordAction({title:label,status:"verified",steps:["1) ✓ الوسيط أعاد الاتصال","2) ✓ تُحقق تلقائيًا من قائمة المودم"],detail:blocked?"الجهاز محظور الآن فعليًا على المودم":"فُك حظر الجهاز الآن فعليًا على المودم"});
    toast(blocked?"تُحقق تلقائيًا: الجهاز محظور الآن":"تُحقق تلقائيًا: فُك حظر الجهاز");return;}
   if(++tries<20)return new Promise(function(r){setTimeout(r,4000)}).then(again);
  }).catch(function(){
   if(++tries<20)return new Promise(function(r){setTimeout(r,4000)}).then(again);});};
  setTimeout(again,4000);})
 .finally(done);};
window.toggleBlock=function(){toast("اختر جهازًا حقيقيًا من القائمة ثم اضغط حظر الجهاز")};
window.saveSchedule=async function(){
 var target=$("scheduleTarget").value,from=$("scheduleFrom").value,to=$("scheduleTo").value;
 if(!from||!to||from===to){toast("حدد فترة إيقاف صحيحة من ساعة إلى ساعة مختلفة");return}
 var rules=((state&&state.schedules)||[]).slice();
 if(target==="all-wifi"&&!await netproConfirm("جدولة إيقاف كامل الواي فاي","ستنقطع كل الأجهزة اللاسلكية في الفترة، ويفضل أن يكون كمبيوتر الوسيط موصولًا بسلك حتى يعيد التشغيل في نهاية الفترة.","حفظ الجدولة",true))return;
 rules.push({id:Date.now().toString(36),label:target==="all-wifi"?"إيقاف كامل الواي فاي":"فترة إيقاف",target:(target==="guest"||target==="all-wifi")?target:"device",
  mac:(target==="guest"||target==="all-wifi")?"":target,from:from,to:to,enabled:true});
 pair().then(function(){return req("/api/schedules",{schedules:rules},15000)})
 .then(function(j){
  npRecordAction({title:"حفظ جدولة "+from+"–"+to,status:j.errorCount?"error":(j.appliedCount?"verified":"pending"),
   steps:["1) ✓ حُفظت في الوسيط المحلي","2) "+(j.appliedCount?"✓ نُفّذت فورًا على المودم":(j.errorCount?"✕ تعذر تطبيقها على المودم":"⏳ ستُطبّق تلقائيًا عند وقتها"))],detail:j.message||""});
  toast(j.message);return refreshServices(false);})
 .catch(function(e){npRecordAction({title:"حفظ جدولة",status:"error",steps:["1) ✕ تعذر حفظ الجدولة"],detail:e.message||""});toast("تعذر حفظ الجدولة: "+e.message)});};
window.deleteSchedule=async function(i){if(!["parental-schedule","wifi-schedule","weekly-schedule"].some(function(id){return serviceAccess(id).allowed})){guardService("wifi-schedule");return;}
 if(!await netproConfirm("أرشفة فترة جدولة","أرشفة فترة الجدولة هذه؟ تتوقف عن التنفيذ وتبقى محفوظة للاستعادة، وإن كانت مفعلة الآن على المودم سيُعاد التشغيل تلقائيًا.","أرشفة الفترة",true))return;
 var rules=((state&&state.schedules)||[]).slice();
 if(rules[i])rules[i]=Object.assign({},rules[i],{archived:true,enabled:false,lastApplied:""});
 pair().then(function(){return req("/api/schedules",{schedules:rules},15000)})
 .then(function(j){
  npRecordAction({title:"أرشفة فترة جدولة",status:(j.revertErrors&&j.revertErrors.length)?"error":"verified",
   steps:["1) ✓ أُرشفت الفترة في الوسيط ولم تُحذف",(j.reverted&&j.reverted.length)?"2) ✓ أُعيدت حالة المودم لـ: "+j.reverted.join("، "):"2) ✓ لم تكن الفترة نشطة على المودم حاليًا"],detail:j.message||""});
  toast(j.message||"أُرشفت الفترة؛ يمكنك استعادتها من قائمة الجدولة");return refreshServices(false);})
 .catch(function(e){toast("تعذرت الأرشفة: "+e.message)});};
window.restoreSchedule=function(i){
 var rules=((state&&state.schedules)||[]).slice();if(!rules[i])return;
 rules[i]=Object.assign({},rules[i],{archived:false,enabled:true,lastApplied:""});
 pair().then(function(){return req("/api/schedules",{schedules:rules},15000)})
 .then(function(j){toast("استُعيدت فترة الجدولة وفعّلت من جديد");return refreshServices(false);})
 .catch(function(e){toast("تعذرت الاستعادة: "+e.message)});};
function download(name,text,type){var a=document.createElement("a");
 a.href=URL.createObjectURL(new Blob([text],{type:type||"text/plain;charset=utf-8"}));a.download=name;a.click();
 setTimeout(function(){URL.revokeObjectURL(a.href)},1000);}
function csvCell(v){var s=String(v==null?"":v);if(typeof v!=="number"&&/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
window.exportDevices=function(){if(!guardService("device-management"))return;
 var rows=[["الاسم","التصنيف","النوع","IP","MAC","الحالة"]].concat(((state&&state.devices)||[]).map(function(d){
  return [d.name,d.category,d.type,d.ip,d.mac,d.blocked?"محظور":"مسموح"]}));
 download("netpro-devices.csv","\ufeff"+rows.map(function(r){return r.map(csvCell).join(",")}).join("\n"),"text/csv;charset=utf-8");
 toast("نُزّلت قائمة الأجهزة الحقيقية CSV");};
window.exportBackup=function(){if(currentRole!=="admin"&&!guardService("backup-restore"))return;
 pair().then(function(){return req("/api/backup",{},20000)}).then(function(j){
  download("netpro-backup.json",JSON.stringify(j.backup,null,2),"application/json");
  toast("نُزّلت نسخة احتياطية حقيقية دون كلمات مرور");})
 .catch(function(e){toast("تعذر النسخ الاحتياطي: "+e.message)});};
function renderWifiQrCard(ssid,pwd){
 var payload=window.NetProCore?NetProCore.wifiQrPayload(ssid,pwd):("WIFI:T:WPA;S:"+ssid+";P:"+pwd+";;");
 var box=$("qrBox"),host=$("qrCanvas");if(!box||!host)return;
 box.classList.remove("hidden");
 if(window.NetProCore&&NetProCore.qrMatrix){
  var m=NetProCore.qrMatrix(payload),n=m.length,cell=100/n,rects="";
  m.forEach(function(row,y){row.forEach(function(v,x){if(v)rects+="<rect x='"+(x*cell)+"' y='"+(y*cell)+"' width='"+cell+"' height='"+cell+"'/>";});});
  var svg="<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' class='w-full h-full fill-slate-900'><rect width='100' height='100' fill='white'/>"+rects+"</svg>";
  host.innerHTML=svg;window._lastQrSvg=svg;window._lastQrSsid=ssid;
 }else{host.textContent=payload;window._lastQrSvg=null;}
 var dlBtn=$("qrDownloadBtn");
 if(!dlBtn){dlBtn=document.createElement("button");dlBtn.id="qrDownloadBtn";dlBtn.type="button";
  dlBtn.className="px-3 py-1.5 rounded-lg bg-brand-700 text-white text-xs font-bold mt-2";
  dlBtn.textContent="⬇️ تنزيل باركود QR (SVG)";dlBtn.onclick=function(){downloadQrSvg();};
  box.appendChild(dlBtn);}}
window.downloadQrSvg=function(){
 if(!window._lastQrSvg){toast("ولّد باركود QR أولًا");return}
 download("wifi-qr-"+String(window._lastQrSsid||"guest").replace(/[^A-Za-z0-9_-]/g,"_")+".svg",window._lastQrSvg,"image/svg+xml;charset=utf-8");
 toast("نُزّل باركود QR للطباعة أو المشاركة");};
window.generateLocalQR=function(){if(!guardService("guest-qr"))return;
 var ssid=$("guestSsid").value.trim(),pwd=$("guestPwd").value;
 if(!ssid||pwd.length<8||pwd.length>63){toast("أدخل اسم الشبكة وكلمة مرور من 8 إلى 63 حرفًا");return}
 renderWifiQrCard(ssid,pwd);
 toast("وُلّد باركود QR محليًا داخل متصفحك فقط دون تعديل المودم أو إرسال كلمة المرور");};
window.generateQR=async function(){if(!guardService("guest-qr"))return;
 var ssid=$("guestSsid").value.trim(),pwd=$("guestPwd").value;
 if(!ssid||pwd.length<8||pwd.length>63){toast("أدخل اسم شبكة الضيوف وكلمة مرور من 8 إلى 63 حرفًا");return}
 if(!await netproConfirm("شبكة الضيوف وQR","حفظ اسم وكلمة مرور شبكة الضيوف على المودم وتشغيلها ثم توليد QR؟","حفظ وتوليد QR"))return;
 pair().then(function(){return req("/api/apply",{action:"guest.update",ssid:ssid,password:pwd,enabled:true,confirmed:true},25000)})
 .then(function(){renderWifiQrCard(ssid,pwd);
  npRecordAction({title:"تحديث شبكة الضيوف ("+ssid+")",status:"verified",steps:["1) ✓ أُرسلت الإعدادات للمودم","2) ✓ تُحقق من المودم ووُلّد باركود QR"]});
  toast("حُفظت شبكة الضيوف على المودم ووُلّد QR حقيقي");return refreshServices(false);})
 .catch(function(e){
  npRecordAction({title:"تحديث شبكة الضيوف",status:"error",steps:["1) ✕ رفض المودم أو تعذر الحفظ"],detail:e.message||""});
  toast("تعذر الحفظ على المودم: "+e.message+" — يمكنك الضغط على «توليد QR محليًا فقط»")});};
window.saveWifiNames=async function(){if(!guardService("wifi-passwords"))return;
 var nets=(state&&state.modem&&state.modem.networks)||[],main=nets.filter(function(n){return !n.guest});
 if(!main.length){toast("اربط المودم أولًا لتغيير أسماء الشبكات فعليًا");return}
 if(!await netproConfirm("تغيير أسماء الشبكات","تغيير أسماء الشبكات على المودم؟ ستنقطع الأجهزة لحظيًا ثم تعود بالاسم الجديد.","تغيير الأسماء"))return;
 var tasks=[];
 if(main[0]&&$("wifi24").value.trim()&&$("wifi24").value.trim()!==main[0].ssid)
  tasks.push({action:"network.update",indexes:main[0].indexes,ssid:$("wifi24").value.trim(),confirmed:true});
 var second=pickFive(main)||main[0];
 if(second&&$("wifi5").value.trim()&&$("wifi5").value.trim()!==second.ssid&&second!==main[0])
  tasks.push({action:"network.update",indexes:second.indexes,ssid:$("wifi5").value.trim(),confirmed:true});
 if(!tasks.length){toast("لا تغيير في أسماء الشبكات");return}
 pair().then(function(){
  return tasks.reduce(function(chain,payload){
   return chain.then(function(){return req("/api/apply",payload,25000);});
  },Promise.resolve());
 }).then(function(){
  npRecordAction({title:"تغيير أسماء شبكات الواي فاي",status:"verified",steps:["1) ✓ أُرسل التغيير بالتتابع الآمن","2) ✓ تُحقق بالقراءة الراجعة من المودم"]});
  toast("غُيّرت أسماء الشبكات على المودم وتُحقق منها");return refreshServices(false);})
 .catch(function(e){
  npRecordAction({title:"تغيير أسماء شبكات الواي فاي",status:"error",steps:["1) ✕ لم يُطبّق التغيير على المودم"],detail:e.message||""});
  toast("تعذر تغيير الاسم: "+e.message)});};
window.toggleWifi5=async function(btn){if(!guardService("wifi-passwords"))return;
 var nets=(state&&state.modem&&state.modem.networks)||[],main=nets.filter(function(n){return !n.guest}),five=pickFive(main);
 if(!five){toast("اربط المودم أولًا؛ لم تظهر شبكة 5GHz من المودم");return}
 var target=!five.enabled;
 if(!await netproConfirm((target?"تشغيل":"إيقاف")+" شبكة 5GHz",(target?"تشغيل":"إيقاف")+" شبكة 5GHz ("+five.ssid+") على المودم فعليًا؟",target?"تشغيل الشبكة":"إيقاف الشبكة",!target))return;
 var done=busy(btn,"جارٍ التنفيذ على المودم…");
 pair().then(function(){return req("/api/apply",{action:"network.update",indexes:five.indexes,enabled:target,confirmed:true},25000)})
 .then(function(){
  npRecordAction({title:(target?"تشغيل":"إيقاف")+" شبكة 5GHz",status:"verified",steps:["1) ✓ أُرسل الأمر دون لمس كلمة المرور","2) ✓ تُحقق من المودم بالقراءة الراجعة"]});
  toast(target?"شُغّلت شبكة 5GHz وتُحقق منها":"أُوقفت شبكة 5GHz وتُحقق منها");return refreshServices(false);})
 .catch(function(e){
  npRecordAction({title:(target?"تشغيل":"إيقاف")+" شبكة 5GHz",status:"error",steps:["1) ✕ تعذر تغيير حالة 5GHz على المودم"],detail:e.message||""});
  toast("تعذر تغيير حالة 5GHz: "+e.message)}).finally(done);};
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
 var ctl=window.AbortController?new AbortController():null;
 var t=ctl?setTimeout(function(){ctl.abort()},8000):null;
 fetch("https://halshuhib.github.io/netguard-pro/podcast/latest.json",{cache:"no-store",signal:ctl?ctl.signal:undefined}).then(function(r){if(!r.ok)throw new Error("HTTP "+r.status);return r.json()}).then(function(j){
  var url=j.audioUrl||j.audio||j.mp3||j.url;if(!url||!/^https:\/\//i.test(url))throw new Error("لا رابط صوت صالح");
  if(!audio)audio=new Audio(url);else if(audio.src!==url)audio.src=url;
  return audio.play().then(function(){label.textContent="إيقاف بودكاست تك الخليج";icon.textContent="⏸️";});
 }).catch(function(e){label.textContent="تشغيل بودكاست تك الخليج";icon.textContent="🎙️";toast("تعذر تشغيل البودكاست: "+(e&&e.name==="AbortError"?"انتهت المهلة":e.message));})
 .finally(function(){if(t)clearTimeout(t);});};
// Auth + packages (Firebase real)
function cloud(){if(!window.NetProCloud||!NetProCloud.ready)throw new Error("خدمة الحسابات غير جاهزة؛ تحقق من الإنترنت وحدّث الصفحة");return NetProCloud}
function authMsg(m,ok){var el=$("authMsg");if(el){el.textContent=m;el.className="text-sm font-bold rounded-lg p-3 "+(ok?"bg-emerald-100 text-emerald-800":"bg-red-100 text-red-800");}toast(m);}
window.realLogin=function(form){
 var email=$("loginEmail").value.trim(),pwd=$("loginPwd").value;
 if(!email||!pwd){authMsg("أدخل البريد وكلمة المرور");return}
 Promise.resolve().then(function(){return cloud().signIn(email,pwd,!$("loginRemember")||$("loginRemember").checked)})
 .then(function(u){authMsg("سجّلت الدخول فعليًا: "+u.email,true);applyRole(u);goDashboard();
  // Post-login data loading must never be reported as a login failure.
  return Promise.resolve(loadAccount(u)).catch(function(){});},
  function(e){authMsg("تعذر الدخول: "+cloud().errAr(e));});};
var _lastResetAt=0;
window.realResetPassword=function(){
 var email=$("loginEmail").value.trim();if(!email){toast("أدخل بريدك أولًا لاستعادة كلمة المرور");return}
 var wait=Math.ceil(60-(Date.now()-_lastResetAt)/1000);
 if(_lastResetAt&&wait>0){toast("انتظر "+wait+" ثانية قبل طلب رابط استعادة جديد حتى لا يُلغى الرابط السابق");return}
 _lastResetAt=Date.now();
 Promise.resolve().then(function(){return cloud().resetPassword(email)})
 .then(function(){toast("أُرسل رابط استعادة كلمة المرور إلى بريدك فعليًا — افتح أحدث رسالة فقط");})
 .catch(function(e){_lastResetAt=0;toast("تعذر الإرسال: "+cloud().errAr(e));});};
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
// v3.28.31 diagnostics: every cloud failure is named (operation + source +
// reason code) for the Administrator and kept in a local admin-only log,
// instead of a generic "unexpected error" that hides the real cause.
window._npDiag=[];
function npDiag(op,e){
 var entry={at:new Date().toISOString(),op:op,
  code:String((e&&e.code)||"").replace(/^firestore\//,"")||"unknown",
  msg:String((e&&e.message)||e||"").slice(0,200),
  version:window.__NP_PAGE_VERSION||""};
 window._npDiag.push(entry);
 try{var log=JSON.parse(localStorage.getItem("netpro-diag")||"[]");
  log.push(entry);localStorage.setItem("netpro-diag",JSON.stringify(log.slice(-30)));}catch(x){}
 try{console.warn("[NetPro diag]",entry);}catch(x){}
 return entry;}
window.npDiag=npDiag;
function npErrText(op,e){
 var d=npDiag(op,e);
 return op+": "+cloud().errAr(e)+" (رمز السبب: "+d.code+"، إصدار الصفحة v"+
  (window.__NP_PAGE_VERSION||"--")+").";}
// v3.28.27 (NP-PAY-03): the Administrator is not a subscriber. Never fetch
// a subscription for the owner, and never let one source (subscription,
// admin data, mail, payment publishing) block or mislabel another.
function loadAccount(u){
 if(!u)return Promise.resolve();
 var owner=false;try{owner=cloud().isOwner(u);}catch(e){}
 if(owner){
  window._mySub=null;
  if($("accountInfo"))$("accountInfo").textContent=u.email+" — مدير النظام، كامل خدمات أعلى باقة دون اشتراك";
  if($("kpiPlanDays"))$("kpiPlanDays").textContent="--";
  if($("kpiPlanNote"))$("kpiPlanNote").textContent="مدير النظام — لا باقة ولا تجديد";
  // Publish payment accounts immediately and independently of admin load.
  try{if(window.publishPaymentAccountsToCloud)publishPaymentAccountsToCloud();}catch(e){}
  try{syncPlanSettingsFromCloud();}catch(e){}
  try{loadMail();}catch(e){}
  return Promise.resolve().then(function(){return loadAdmin();})
   .catch(function(e){toast(npErrText("تعذر تحميل بيانات الإدارة من قاعدة البيانات",e)+
    " حسابات الدفع المنشورة تبقى ظاهرة للمشتركين؛ أعد فتح قسم الإدارة لإعادة المحاولة.");});
 }
 function renderSub(sub){
  window._mySub=sub||null;
  try{
   if(sub&&$("kpiPlanDays")){
    var end=parseDateValue(sub.status==="trial"?sub.trialEndsAt:(sub.endsAt||sub.expiresAt||sub.trialEndsAt)),days=end?Math.max(0,Math.ceil((end-new Date())/864e5)):null;
    $("kpiPlanDays").textContent=days==null?"--":days+" يوم";
    if($("kpiPlanNote"))$("kpiPlanNote").textContent="باقتك: "+planAr(sub.plan)+" — تجديد تلقائي: "+(sub.autoRenew?"مفعّل":"معطل");
   }
   if($("accountInfo"))$("accountInfo").innerHTML=esc(u.email)+(sub?
    "<br><strong>باقتي الحالية: "+esc(planAr(sub.plan))+"</strong> — الحالة: "+
    esc(sub.blocked||sub.status==="blocked"?"محظور":sub.status==="active"?"نشطة":sub.status==="trial"?"تجربة مجانية":sub.status||"--")+
    "<br>البداية: "+esc(fmtDateOnly(sub.startsAt))+" — الانتهاء: "+esc(fmtDateOnly(sub.status==="trial"?sub.trialEndsAt:(sub.endsAt||sub.expiresAt||sub.trialEndsAt)))+
    " — التجديد التلقائي: "+(sub.autoRenew?"مفعّل":"معطل")
    :" — لا ملف اشتراك بعد");
   if(sub){if($("accountName"))$("accountName").value=sub.name||"";
    if($("accountPhone"))$("accountPhone").value=sub.phone||sub.mobile||"";
    if($("accountAutoRenew"))$("accountAutoRenew").checked=!!sub.autoRenew;}
  }catch(e){toast("وصل سجل اشتراكك لكن تعذر عرض بياناته بسبب صيغة أحد الحقول؛ بقية حسابك يعمل، وأبلغ الدعم.");}
  if(window.applyPlanRules)applyPlanRules();
 }
 var subJob=Promise.resolve().then(function(){return cloud().getSubscriber(u.uid);})
  .then(function(sub){
   if(sub)return sub;
   // Signed-in subscriber whose profile doc is missing (partial sign-up):
   // create the trial record the rules allow, never a paid plan.
   var end=new Date(Date.now()+14*864e5);
   return cloud().createSubscriber(u.uid,{name:u.displayName||"",phone:"",email:u.email,
    plan:"trial",status:"trial",trialEndsAt:end.toISOString(),autoRenew:false})
    .then(function(){return cloud().getSubscriber(u.uid);});
  })
  .then(renderSub)
  .catch(function(e){toast(npErrText("تعذر جلب سجل اشتراكك من قاعدة البيانات (مستند subscribers)",e)+
   " بقية حسابك يعمل؛ إن تكرر الأمر أرسل رمز الخطأ للدعم داخل المنصة.");});
 var reqJob=Promise.resolve().then(function(){return cloud().myRequests(u.uid);})
  .then(function(rs){window._myReqs=rs||[];if($("myRequests"))
   $("myRequests").innerHTML="<strong>اشتراكاتي وفواتيري:</strong>"+
   (rs.length?rs.slice().reverse().map(function(r){
    var st=r.status==="approved"||r.status==="paid"?"معتمدة — مفعّلة":r.status==="rejected"?"⛔ ملغاة":(r.status==="pending_payment"||r.transferConfirmedAt)?"أكّدت التحويل — بانتظار اعتماد الإدارة":"بانتظار تأكيد تحويلك";
    return "<div class='border rounded-lg p-3 mt-2'><strong>"+esc(planAr(r.plan))+" — "+
     esc(r.billingPeriod==="annual"?"سنوي":r.billingPeriod==="weekly"?"أسبوعي":"شهري")+"</strong> — "+st+
     "<br>رقم الفاتورة: <span dir='ltr'>"+esc(r.invoiceNo||"--")+"</span> — المبلغ: "+fmtPrice(npNum(r.price))+" ر.س"+
     (r.paymentProvider?" — وسيلة الدفع: "+esc(r.paymentProvider):"")+
     "<br>تاريخ الطلب: "+esc(fmtDateOnly(r.createdAt))+
     (r.startsAt?" — بداية الاشتراك: "+esc(fmtDateOnly(r.startsAt)):"")+
     (r.endsAtPlanned?" — الانتهاء: "+esc(fmtDateOnly(r.endsAtPlanned)):"")+
     (paymentDeadlineText(r)?"<br><strong>"+esc(paymentDeadlineText(r))+"</strong>":"")+
     (r.status==="pending"&&!r.transferConfirmedAt?"<br><button onclick=\"confirmMyTransfer('"+esc(r.id)+"')\" class='mt-2 px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold'>أكدت التحويل</button>":"")+
     (r.status==="rejected"?"<br><strong style='color:#e11d48'>⛔ فاتورة ملغاة</strong> — السبب: "+esc(r.cancelReason||"إلغاء الطلب")+" — التاريخ: "+esc(fmtDateOnly(r.cancelledAt||r.decidedAt))+" — بواسطة: "+esc(r.cancelledBy||"الإدارة"):"")+
     (r.status==="rejected"?"<br><span class='text-xs'>أكّدت التحويل بعد الإلغاء؟ الفاتورة الملغاة لا تُعاد تفعيلها؛ أنشئ طلبًا جديدًا بفاتورة جديدة أو أبلغ الإدارة لتعتمده بطلب جديد.</span><br><button onclick=\"showScreenByIndex('s6',5)\" class='mt-2 px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold'>إنشاء طلب جديد</button>":"")+
     "<br><button onclick=\"printMyInvoice('"+esc(r.id)+"')\" class='mt-2 px-4 py-1.5 rounded-lg bg-brand-700 text-white text-xs font-bold'>طباعة / حفظ الفاتورة PDF</button></div>";
   }).join(""):"<p class='text-sm text-slate-500 mt-1'>لا اشتراكات أو فواتير بعد؛ ستظهر هنا فور طلبك باقة.</p>");})
  .catch(function(e){if($("myRequests"))$("myRequests").textContent=
   "تعذر جلب طلبات اشتراكك: "+cloud().errAr(e);});
 try{loadMail();}catch(e){}
 return Promise.all([subJob,reqJob]);}
// ===== إدارة الباقات: الشهري فقط يُدخل، والأسبوعي والسنوي يُحسبان تلقائيًا + أكواد خصم للسنوي فقط =====
function derivePlanPrices(monthly){monthly=Math.max(0,+monthly||0);
 return {weekly:Math.round(monthly/4),monthly:monthly,annual:monthly*10};}
function planPrice(plan,period){var d=derivePlanPrices(plan?plan.monthly:0);
 return d[period]!=null?d[period]:d.monthly;}
var PLAN_DEFAULTS={basic:Object.assign({name:"الباقة الأساسية"},derivePlanPrices(29)),
 silver:Object.assign({name:"الباقة الفضية"},derivePlanPrices(59)),
 vip:Object.assign({name:"الذهبية VIP"},derivePlanPrices(99))};
var SERVICE_CATALOG=[
 ["ping-dns","فحص الاتصال وأسماء النطاقات"],["coverage","حاسبة تغطية الواي فاي"],["modem-guides","أدلة المودمات السعودية"],
 ["speed-test","فحص سرعة الإنترنت"],["speed-history","سجل قياسات السرعة"],["device-management","إدارة الأجهزة وتسميتها"],
 ["device-block","حظر الأجهزة وفك الحظر"],["guest-qr","شبكة الضيوف وباركود QR"],["parental-schedule","جدولة الرقابة الأبوية"],
 ["wifi-schedule","جدولة كامل الواي فاي"],["dns-sites","خوادم أسماء نطاقات عائلية وحظر مواقع (القواعد قيد الإثبات)"],["screen-report","تقرير أسبوعي لوقت الشاشة"],
 ["priority-support","دعم فني أولوية"],["remote-tech","خدمة فني شبكات عن بُعد"],
 ["weekly-schedule","جدولة أسبوعية للشبكة والجهاز والمجموعة"],["prayer-study","حظر أوقات الصلوات والمذاكرة والاختبارات"],
 ["device-groups","تصنيف الأجهزة مجموعات وإدارتها"],["modem-reboot","إعادة تشغيل المودم مباشرة ومجدولة يوميًا"],
 ["wifi-passwords","إدارة أسماء الشبكات وكلمات مرورها"],["new-device-alert","تنبيه جهاز جديد على الشبكة"],
 ["outage-alert","تنبيه انقطاع الإنترنت وعودته"],["device-speed-limit","حد سرعة لكل جهاز (قيد الإثبات — حفظ فقط، لا يُباع بعد)"],
 ["site-time-block","حظر مواقع بأوقات محددة (قيد الإثبات — حفظ فقط، لا يُباع بعد)"],["weekly-report","تقرير أسبوعي للشبكة والسرعة والتنبيهات"],
 ["backup-restore","نسخة احتياطية للإعدادات واستعادتها"],["ready-modes","أوضاع جاهزة: نوم/مذاكرة/ضيوف/عمل"],
 ["security-check","فحص أمان كلمة المرور والشبكة المفتوحة"],["coverage-map","خريطة تغطية المنزل ونقاط الضعف"]];
var SERVICE_DEFAULTS={
 trial:["ping-dns","coverage","modem-guides","speed-test","device-management","security-check","coverage-map"],
 basic:["ping-dns","coverage","modem-guides","speed-test","speed-history","device-management","device-block","guest-qr","device-groups","wifi-passwords","new-device-alert","outage-alert","backup-restore","security-check","coverage-map"],
 silver:["ping-dns","coverage","modem-guides","speed-test","speed-history","device-management","device-block","guest-qr","parental-schedule","wifi-schedule","dns-sites","screen-report","weekly-schedule","prayer-study","device-groups","modem-reboot","wifi-passwords","new-device-alert","outage-alert","weekly-report","backup-restore","ready-modes","security-check","coverage-map"],
 vip:SERVICE_CATALOG.map(function(x){return x[0]})};
function serviceLabel(id){var f=SERVICE_CATALOG.filter(function(x){return x[0]===id})[0];return f?f[1]:id;}
var BILLING_LABEL={weekly:"أسبوع",monthly:"شهر",annual:"سنة"};
var billingPeriod="monthly";
function loadPlanSettings(){
 var base={version:2,updatedAt:null,plans:JSON.parse(JSON.stringify(PLAN_DEFAULTS)),coupons:[],services:JSON.parse(JSON.stringify(SERVICE_DEFAULTS)),disabledServices:[]};
 try{var saved=JSON.parse(localStorage.getItem("netpro-plan-settings-v1")||"null");
  if(saved&&saved.plans){["basic","silver","vip"].forEach(function(id){
    if(saved.plans[id])base.plans[id]=Object.assign({},base.plans[id],saved.plans[id]);});
   if(Array.isArray(saved.coupons))base.coupons=saved.coupons;
   if(saved.services)["trial","basic","silver","vip"].forEach(function(id){if(Array.isArray(saved.services[id]))base.services[id]=saved.services[id];});
   if(Array.isArray(saved.disabledServices))base.disabledServices=saved.disabledServices;
   base.updatedAt=saved.updatedAt||null;return base;}
  // migrate old prompt-based monthly prices
  var old=JSON.parse(localStorage.getItem("netpro-plans")||"[]");
  ["basic","silver","vip"].forEach(function(id,i){var o=old[i+1];
   if(o&&o.price!=null)base.plans[id].monthly=Math.max(0,+o.price||0);
   if(o&&o.name)base.plans[id].name=o.name;});
 }catch(e){}
 return base;}
function normalizePlanSettings(st){if(!st.services)st.services=JSON.parse(JSON.stringify(SERVICE_DEFAULTS));
 if(!Array.isArray(st.disabledServices))st.disabledServices=[];
 st.disabledServices=st.disabledServices.filter(function(id){return SERVICE_CATALOG.some(function(x){return x[0]===id})});
 // v3.28.14: distribute newly added services into saved settings by default tier
 ["trial","basic","silver","vip"].forEach(function(pid){
  if(!Array.isArray(st.services[pid]))return;
  SERVICE_DEFAULTS[pid].forEach(function(sid){
   var known=["trial","basic","silver","vip"].some(function(p2){return (st.services[p2]||[]).indexOf(sid)>=0});
   if(!known&&st.services[pid].indexOf(sid)<0)st.services[pid].push(sid);});});
 ["trial","basic","silver","vip"].forEach(function(id){if(!Array.isArray(st.services[id]))st.services[id]=SERVICE_DEFAULTS[id].slice();});["basic","silver","vip"].forEach(function(id){
  var d=derivePlanPrices(st.plans[id].monthly);
  st.plans[id].weekly=d.weekly;st.plans[id].monthly=d.monthly;st.plans[id].annual=d.annual;});
 st.paymentDeadlineHours=Math.min(720,Math.max(1,Math.round(+st.paymentDeadlineHours)||24));
 return st;}
var planSettings=normalizePlanSettings(loadPlanSettings());
// v3.28.28: ONE editing authority for plan pricing/policies: portal admin,
// published to platform/pricing.planSettings (public read, owner write).
// Coupons are never published (codes stay private; validated via coupons/).
// finance.html reads this source read-only and cannot edit packages.
function publicPlanSettings(){return{version:planSettings.version||2,
 updatedAt:planSettings.updatedAt,plans:planSettings.plans,services:planSettings.services,disabledServices:planSettings.disabledServices||[],
 paymentDeadlineHours:planSettings.paymentDeadlineHours||24};}
function publishPlanSettingsToCloud(){
 try{var u=cloud().currentUser();if(!u||!cloud().isOwner(u))return Promise.resolve(false);
  return cloud().publishPlanSettings(publicPlanSettings()).then(function(){return true;})
   .catch(function(e){toast("حُفظ التسعير على هذا الجهاز؛ تعذر نشره سحابيًا: "+cloud().errAr(e)+
    " الخطوة التالية: تأكد أنك مسجل بحساب المدير ثم احفظ مرة أخرى.");return false;});
 }catch(e){return Promise.resolve(false);}}
function savePlanSettings(){planSettings.updatedAt=new Date().toISOString();
 localStorage.setItem("netpro-plan-settings-v1",JSON.stringify(planSettings));
 publishPlanSettingsToCloud();}
function syncPlanSettingsFromCloud(){
 try{return cloud().getPricing().then(function(p){
  var remote=p&&p.planSettings;
  if(remote&&remote.plans){
   var localAt=planSettings.updatedAt||"",remoteAt=remote.updatedAt||"";
   if(!localAt||remoteAt>localAt){
    var coupons=planSettings.coupons;
    planSettings=normalizePlanSettings(Object.assign({},remote,{coupons:coupons}));
    localStorage.setItem("netpro-plan-settings-v1",JSON.stringify(planSettings));
    if(window.renderPlanCards)renderPlanCards();
    if(window.renderAllServices)renderAllServices();
    if(window.applyServiceLocks)applyServiceLocks();
    return true;}
   if(localAt>remoteAt)return publishPlanSettingsToCloud();
   return false;}
  // No cloud source yet: owner seeds it from portal admin settings.
  return publishPlanSettingsToCloud();
 }).catch(function(){return false;});}catch(e){return Promise.resolve(false);}}
window.syncPlanSettingsFromCloud=syncPlanSettingsFromCloud;
function paymentDeadlineHours(){return Math.min(720,Math.max(1,Math.round(+planSettings.paymentDeadlineHours)||24));}
function paymentDeadlineText(r){
 if(r.status==="pending_payment"||r.transferConfirmedAt)return "أكّد المشترك التحويل — بانتظار اعتماد الإدارة (لا يُرفض تلقائيًا)";
 if(r.status!=="pending")return "";
 var dl=parseDateValue(r.paymentDeadlineAt);if(!dl)return "مهلة الدفع: لم تُضبط لهذا الطلب السابق";
 var ms=dl.getTime()-Date.now();
 if(ms<=0)return "انتهت مهلة الدفع — سيُرفض الطلب وتُوسم فاتورته ملغاة";
 var h=Math.floor(ms/36e5),m=Math.floor(ms%36e5/6e4);
 return "مهلة تأكيد التحويل: متبقٍ "+(h>0?h+" ساعة ":"")+m+" دقيقة (تنتهي "+fmtDateOnly(dl.toISOString())+")";}
function fmtPrice(n){return (Math.round(n*100)/100).toLocaleString("ar-SA-u-nu-latn",{maximumFractionDigits:2});}
function couponDiscountFor(planId,basePrice){
 if(!coupon||billingPeriod!=="annual")return 0;
 var target=coupon.planId||coupon.package||"all";
 if(target!=="all"&&target!==planId)return 0;
 var type=coupon.discountType||"percent";
 var val=+(coupon.discountValue!=null?coupon.discountValue:(coupon.percent!=null?coupon.percent:coupon.discount))||0;
 var d=type==="amount"?val:basePrice*val/100;
 return Math.max(0,Math.min(basePrice,Math.round(d*100)/100));}
function renderPlanCards(){
 document.querySelectorAll("[data-billing-btn]").forEach(function(b){
  var on=b.dataset.billingBtn===billingPeriod;
  b.className="billing-btn px-5 py-2.5 rounded-full font-bold text-sm "+(on?"bg-brand-700 text-white":"border border-slate-300 dark:border-slate-700");});
 ["trial","basic","silver","vip"].forEach(function(id){
  var fcard=document.querySelector("[data-plan-card='"+id+"']");
  if(fcard){var ul=fcard.querySelector("[data-plan-features]");
   if(ul){var svcs=(planSettings.services&&planSettings.services[id])||[];
    ul.innerHTML=svcs.length?svcs.map(function(sid){return "<li>✓ "+esc(serviceLabel(sid))+"</li>"}).join("")
     :"<li class='text-slate-400'>لا خدمات مفعلة لهذه الباقة بعد</li>";}}});
 ["basic","silver","vip"].forEach(function(id){
  var p=planSettings.plans[id],card=document.querySelector("[data-plan-card='"+id+"']");
  if(card){var h=card.querySelector("h3");if(h)h.textContent=p.name;}
  var el=document.querySelector("[data-plan-price='"+id+"']");if(!el)return;
  var base=planPrice(p,billingPeriod),d=couponDiscountFor(id,base);
  el.innerHTML=(d>0?"<span class='line-through text-slate-400 text-xl'>"+fmtPrice(base)+" ر.س</span> ":"")+
   fmtPrice(base-d)+" ر.س <span class=\"text-xs font-normal text-slate-500\">/ "+BILLING_LABEL[billingPeriod]+"</span>"+
   (d>0?"<div class='text-xs font-bold text-emerald-600'>بعد خصم الكود "+esc(coupon.code||coupon.id||"")+"</div>":"");});
 var st=$("couponStatus");
 if(st)st.textContent=!coupon?"بلا خصم":billingPeriod!=="annual"?"الكود "+(coupon.code||coupon.id)+" للسنوي فقط؛ اختر «سنوي» لتطبيقه":
  "طُبق الكود "+(coupon.code||coupon.id)+" على السنوي";
 if(window.applyPlanRules)applyPlanRules();}
window.setBillingPeriod=function(period){if(!BILLING_LABEL[period])return;
 billingPeriod=period;renderPlanCards();};
var couponOptOut=false;
window.couponModeChanged=function(){var mode=$("couponMode"),entry=$("couponEntry");
 if(!mode||!entry)return;
 if(mode.value==="none"){couponOptOut=true;coupon=null;entry.classList.add("hidden");entry.classList.remove("flex");
  var inp=$("couponCode");if(inp)inp.value="";renderPlanCards();return;}
 couponOptOut=false;entry.classList.remove("hidden");entry.classList.add("flex");};
function couponValidNow(c){
 if(!c||c.active===false)return "الكود غير موجود أو موقوف";
 var now=new Date(),from=parseDateValue(c.validFrom),to=parseDateValue(c.validTo);
 if(from&&now<from)return "الكود لم يبدأ بعد؛ يبدأ "+fmtDateOnly(c.validFrom);
 if(to&&now>to)return "انتهت صلاحية الكود في "+fmtDateOnly(c.validTo);
 var exp=parseDateValue(c.expiresAt);if(exp&&now>exp)return "انتهت صلاحية الكود";
 return null;}
function applyAnnouncedCoupon(){
 if(couponOptOut)return;
 var c=planSettings.coupons.filter(function(x){return !couponValidNow(x)})[0];
 coupon=c||null;
 var mode=$("couponMode"),entry=$("couponEntry"),inp=$("couponCode");
 if(c){if(mode)mode.value="code";if(entry){entry.classList.remove("hidden");entry.classList.add("flex");}
  if(inp)inp.value=c.code;}
 renderPlanCards();}
window.applyCoupon=function(){
 var mode=$("couponMode");if(mode&&mode.value==="none"){couponOptOut=true;coupon=null;renderPlanCards();toast("بلا خصم كما اخترت");return}
 var code=$("couponCode").value.trim().toUpperCase();if(!code){toast("أدخل كود الخصم ثم اضغط تطبيق الكود");return}
 var local=planSettings.coupons.filter(function(c){return c.code===code})[0];
 var job=local?Promise.resolve(local):Promise.resolve().then(function(){return cloud().getCoupon(code)})
  .then(function(c){if(c){c.code=c.id;}return c;});
 job.then(function(c){
  var err=couponValidNow(c);if(err)throw new Error(err);
  couponOptOut=false;coupon=c;
  if(billingPeriod!=="annual"){renderPlanCards();
   toast("الكود صحيح لكنه للاشتراك السنوي فقط؛ بدّل المدة إلى «سنوي» ليظهر الخصم");return;}
  renderPlanCards();
  var target=c.planId||c.package||"all";
  toast("طُبق كود الخصم على السنوي"+(target==="all"?" لكل الباقات":" لباقة "+(planSettings.plans[target]?planSettings.plans[target].name:target)+" فقط"));})
 .catch(function(e){coupon=null;renderPlanCards();toast("تعذر تطبيق الكود: "+e.message)});};
// v3.28.26: payment accounts must reach every device, not only the admin's
// browser. Sources merged: finance.html published key, finance.html own state,
// cloud platform/pricing finance.accounts (published by admin), legacy iban/w1/w2.
// v3.28.27: two wallets may share one mobile number (e.g. default Barq +
// STCPay). Dedupe by provider+number, never by number alone, or the second
// wallet silently disappears. Default account first, labelled, preselected.
// v3.28.31 account logos: admin-uploaded image (small data URI) or a clear
// provider-initials badge in a distinct colour. Never an empty square, and
// the initials badge is not claimed to be the official logo.
function payLogoHtml(a,size){
 size=size||40;
 var logo=String((a&&a.logo)||"");
 if(/^data:image\/(png|jpeg|jpg|webp|gif);base64,/.test(logo)&&logo.length<120000)
  return "<img src='"+logo+"' alt='' width='"+size+"' height='"+size+
   "' style='width:"+size+"px;height:"+size+"px;object-fit:contain;border-radius:10px;background:#fff;border:1px solid #e2e8f0;vertical-align:middle'>";
 var name=String((a&&(a.provider||a.bankName||a.name))||"؟").trim();
 var initials=name.replace(/[^\p{L}\p{N} ]/gu,"").split(/\s+/).filter(Boolean)
  .slice(0,2).map(function(w){return w.charAt(0)}).join("")||"؟";
 var hues=[217,160,262,24,340,190,96,280],sum=0;
 for(var i=0;i<name.length;i++)sum+=name.charCodeAt(i);
 var bg="hsl("+hues[sum%hues.length]+" 65% 42%)";
 return "<span aria-hidden='true' style='display:inline-flex;align-items:center;justify-content:center;width:"+
  size+"px;height:"+size+"px;border-radius:10px;background:"+bg+
  ";color:#fff;font-weight:900;font-size:"+Math.round(size*0.42)+
  "px;vertical-align:middle'>"+esc(initials)+"</span>";}
window.payLogoHtml=payLogoHtml;
function payAccountKey(a){
 var provider=String(a.provider||a.bankName||a.name||a.type||"").trim().toLowerCase();
 var num=String(a.iban||a.accNumber||a.accountNumber||a.phone||a.mobile||"").replace(/\s/g,"").toUpperCase();
 return provider+"|"+num;}
window.allPaymentAccounts=function(){
 var out=[],seen={};
 function push(a){if(!a)return;var k=payAccountKey(a);
  if(seen[k]){var prev=seen[k];
   if(a.isDefault)prev.isDefault=true;
   if(a.active!==false)prev.active=true;
   if(!prev.id&&a.id)prev.id=a.id;
   if(!prev.holder&&(a.holder||a.beneficiary))prev.holder=a.holder||a.beneficiary;
   if(!prev.logo&&a.logo)prev.logo=a.logo;
   return;}
  var copy=Object.assign({},a);seen[k]=copy;out.push(copy);}
 try{(JSON.parse(localStorage.getItem("netpro_finance_accounts")||"[]")||[]).forEach(push);}catch(e){}
 try{var st=JSON.parse(localStorage.getItem("netpro_zatca_finance_v2")||"{}");(st.banks||[]).forEach(push);}catch(e){}
 try{var fin=finPublic();(fin.accounts||[]).forEach(push);}catch(e){}
 out.sort(function(x,y){return (y.isDefault?1:0)-(x.isDefault?1:0);});
 return out;};
window.paymentAccountStatus=function(){
 var fin=finPublic(),options=[],seen={},notice="";
 function add(opt){var k=String(opt.key).replace(/\s/g,"").toUpperCase();
  if(!k||seen[k])return;seen[k]=1;options.push(opt);}
 var accounts=window.allPaymentAccounts(),inactive=0,incomplete=[];
 accounts.forEach(function(a){
  if(a.active===false){inactive++;return;}
  var provider=a.provider||a.bankName||a.name||(a.type==="wallet"?"محفظة رقمية":"حساب بنكي");
  var holder=a.holder||a.beneficiary||a.accountHolder||"";
  var acc=a.accNumber||a.accountNumber||a.phone||a.mobile||"";
  var iban=a.iban||a.IBAN||"";
  if(!iban&&!acc){incomplete.push(provider);return;}
  var label=payLogoHtml(a,40)+" "+(a.type==="wallet"?"محفظة رقمية — ":"تحويل بنكي — ")+esc(provider);
  if(a.isDefault)label+=" <span class='px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-black'>افتراضي</span>";
  if(holder)label+=" — المستفيد: "+esc(holder);
  if(iban)label+="<br>آيبان: <span dir='ltr'>"+esc(iban)+"</span>";
  if(acc)label+="<br>"+(a.type==="wallet"?"رقم المحفظة: ":"رقم الحساب: ")+"<span dir='ltr'>"+esc(acc)+"</span>";
  add({id:a.id||payAccountKey(a),key:payAccountKey(a),provider:provider,logo:a.logo||"",
   type:a.type||"bank",isDefault:!!a.isDefault,html:label});});
 if(fin.iban)add({id:"legacy-iban",key:"legacy-iban|"+fin.iban,provider:"تحويل بنكي",
  type:"bank",isDefault:false,html:"تحويل بنكي — آيبان: <span dir='ltr'>"+esc(fin.iban)+"</span>"});
 if(fin.w1)add({id:"legacy-w1",key:"legacy-w1|"+fin.w1,provider:"محفظة رقمية",
  type:"wallet",isDefault:false,html:"محفظة رقمية: "+esc(fin.w1)});
 if(fin.w2)add({id:"legacy-w2",key:"legacy-w2|"+fin.w2,provider:"محفظة رقمية",
  type:"wallet",isDefault:false,html:"محفظة رقمية: "+esc(fin.w2)});
 options.sort(function(x,y){return (y.isDefault?1:0)-(x.isDefault?1:0);});
 if(!options.length){
  if(incomplete.length)notice="يوجد حساب مضاف في النظام المالي ("+esc(incomplete.join("، "))+") لكن ينقصه رقم الحساب أو الآيبان؛ أكمله من «النظام المالي والاشتراكات ← الحسابات البنكية والمحافظ» وسيظهر هنا فورًا.";
  else if(inactive)notice="يوجد "+inactive+" حساب مضاف في النظام المالي لكنه غير مفعّل؛ فعّله من «النظام المالي والاشتراكات ← الحسابات البنكية والمحافظ» وسيظهر هنا فورًا.";
  else notice="لم تُضبط بيانات الدفع بعد من الإدارة؛ لن يُخصم شيء الآن، والتفعيل بعد تأكيد التحويل واعتماد الإدارة.";}
 return{lines:options.map(function(o){return o.html;}),options:options,notice:notice};};
window.paymentAccountLines=function(){return window.paymentAccountStatus().lines;};
// Admin: publish local finance accounts to cloud so subscribers on any
// device see them. Rules allow only the owner to write platform/pricing.
window.publishPaymentAccountsToCloud=function(){
 try{
  var u=cloud().currentUser();
  if(!u||!cloud().isOwner(u))return Promise.resolve(false);
  var accounts=window.allPaymentAccounts().filter(function(a){return a.active!==false&&(a.iban||a.accNumber||a.accountNumber||a.phone);})
   .map(function(a){return{id:a.id||"",type:a.type||"bank",provider:a.provider||a.bankName||a.name||"",holder:a.holder||a.beneficiary||"",
    accNumber:a.accNumber||a.accountNumber||a.phone||"",iban:a.iban||a.IBAN||"",active:true,isDefault:!!a.isDefault,
    logo:/^data:image\//.test(String(a.logo||""))&&String(a.logo).length<120000?a.logo:""};});
  if(!accounts.length)return Promise.resolve(false);
  var want=JSON.stringify(accounts);
  // v3.28.31: never trust a local "already published" flag. Read the cloud
  // document, publish only when it actually differs, then re-read to verify
  // the wallets really arrived before claiming success.
  return cloud().getPricing().then(function(p){
   var remote=(p&&p.finance&&p.finance.accounts)||[];
   var norm=function(list){return JSON.stringify((list||[]).map(function(a){
     return{id:a.id||"",type:a.type||"bank",provider:a.provider||"",holder:a.holder||"",
      accNumber:a.accNumber||"",iban:a.iban||"",active:a.active!==false,
      isDefault:!!a.isDefault,logo:a.logo||""};})
     .sort(function(x,y){return (x.provider+x.accNumber)<(y.provider+y.accNumber)?-1:1;}));};
   if(norm(remote)===norm(accounts)){
    window._finPublic=Object.assign({},window._finPublic||{},{accounts:accounts});
    return true;}
   return cloud().publishPaymentAccounts(accounts)
    .then(function(){return cloud().getPricing();})
    .then(function(p2){
     var got=(p2&&p2.finance&&p2.finance.accounts)||[];
     if(norm(got)!==norm(accounts))
      throw new Error("لم تصل الحسابات إلى المستند السحابي بعد النشر");
     try{localStorage.setItem("netpro-accounts-published",want);}catch(e){}
     window._finPublic=Object.assign({},window._finPublic||{},{accounts:accounts});
     toast("نُشرت حسابات الدفع ("+accounts.map(function(a){return a.provider}).join(" و")+
      ") للمشتركين على كل الأجهزة فعليًا وتحققت من وصولها");
     return true;});
  }).catch(function(e){
   var key=want+"|"+((e&&e.code)||"");
   if(window._accountsPublishErr===key)return false;window._accountsPublishErr=key;
   toast(npErrText("تعذر نشر حسابات الدفع سحابيًا (مستند platform/pricing)",e)+
    " حساباتك محفوظة على هذا الجهاز؛ الخطوة التالية: تأكد أنك مسجل بحساب المدير وأن بريده موثّق، ثم أعد فتح البوابة لإعادة النشر تلقائيًا.");
   return false;});
 }catch(e){npDiag("publishPaymentAccounts",e);return Promise.resolve(false);}};
window.choosePlan=async function(plan){
 if(plan==="trial"){var u0;try{u0=cloud().currentUser()}catch(e){toast(e.message);return}
  if(!u0){toast("فعّل التجربة المجانية 14 يومًا من شاشة الدخول والاشتراك");showScreenByIndex("s2",1);return}
  toast("أنت في التجربة/الخدمات المجانية؛ لا دفع ولا بطاقة");return}
 var p=planSettings.plans[plan];if(!p)return;
 var base=planPrice(p,billingPeriod),d=couponDiscountFor(plan,base),price=Math.round((base-d)*100)/100;
 if(coupon&&billingPeriod==="annual"&&d<=0){
  toast("هذا الكود مخصص لباقة أخرى ولا يُسجل في "+p.name+"؛ اختر باقته أو ألغِ الكود باختيار «بلا خصم»");return;}
 var u;try{u=cloud().currentUser()}catch(e){toast(e.message);return}
 if(!u){localStorage.setItem("netpro-intended-plan",plan);
  toast("سجّل دخولك أو فعّل التجربة أولًا، ثم اختر الباقة");showScreenByIndex("s2",1);return}
 var sub=window._mySub||null;
 try{sub=await cloud().getSubscriber(u.uid)||sub;window._mySub=sub;}catch(e){}
 var verdict=window.planChoiceVerdict?planChoiceVerdict(sub,plan):null;
 if(verdict&&!verdict.allowed){toast(verdict.reason);if(window.applyPlanRules)applyPlanRules();return;}
 var periodAr=billingPeriod==="annual"?"سنوي":billingPeriod==="weekly"?"أسبوعي":"شهري";
 var calc=window.planBillingCalc?planBillingCalc(sub,plan,billingPeriod,price):{kind:"new",credit:0,remainingDays:0,finalPrice:price};
 price=calc.finalPrice;
 var calcText=calc.kind==="renew"
   ?" تجديد بنفس باقتك: يبدأ تفعيله من تاريخ انتهاء باقتك السابقة "+fmtDateOnly(calc.startsAt)+" وينتهي "+fmtDateOnly(calc.endsAt)+"، دون خسارة أي يوم."
   :calc.kind==="upgrade"
   ?" ترقية من "+planAr(sub.plan)+": متبقٍ من باقتك الحالية "+calc.remainingDays+" يوم قيمتها "+fmtPrice(calc.credit)+" ر.س تُخصم في الفاتورة. الحساب: "+fmtPrice(base)+" أساسي"+(d>0?" − "+fmtPrice(d)+" كود خصم":"")+" − "+fmtPrice(calc.credit)+" فرق أيام متبقية = "+fmtPrice(price)+" ر.س. تبدأ الترقية عند الاعتماد وتنتهي "+fmtDateOnly(calc.endsAt)+"."
   :" يبدأ عند اعتماد الإدارة وينتهي "+fmtDateOnly(calc.endsAt)+".";
 if(!await netproConfirm("تأكيد طلب الاشتراك","إنشاء طلب اشتراك "+p.name+" ("+periodAr+") بسعر "+fmtPrice(price)+" ر.س"+
   (d>0?" بعد خصم كود "+(coupon.code||coupon.id)+" (الأساسي "+fmtPrice(base)+" ر.س)":" بلا خصم")+calcText+
   " لن يُخصم شيء الآن؛ التفعيل بعد تأكيد التحويل واعتماد الإدارة.","إنشاء الطلب"))return;
 cloud().createRequest({tenantId:u.uid,email:u.email,plan:plan,billingPeriod:billingPeriod,
  basePrice:base,discountAmount:d,price:price,kind:calc.kind,creditAmount:calc.credit,
  remainingDays:calc.remainingDays,previousPlan:sub?sub.plan:null,
  previousEndsAt:calc.previousEndsAt||null,startsAt:calc.startsAt,endsAtPlanned:calc.endsAt,
  coupon:d>0?(coupon.code||coupon.id):null,status:"pending",autoRenew:false})
 .then(function(id){toast("أُنشئ طلب اشتراكك فعليًا برقم "+id+" بانتظار تأكيد التحويل");})
 .catch(function(e){toast("تعذر إنشاء الطلب: "+cloud().errAr(e));});};
function loadAdmin(){
 var sources=[
  ["المشتركون",function(){return cloud().listSubscribers();}],
  ["طلبات الاشتراك",function(){return cloud().allRequests();}],
  ["تذاكر الدعم",function(){return cloud().allTickets();}],
  ["طلبات طرازات المودم",function(){return cloud().listModelRequests();}],
  ["السجل المالي",function(){return cloud().listLedger();}]];
 return Promise.all(sources.map(function(src){
  return Promise.resolve().then(src[1]).then(
   function(v){return{name:src[0],value:v||[]};},
   function(e){return{name:src[0],value:[],error:e};});}))
 .then(function(results){
  var failed=results.filter(function(r){return r.error;});
  // v3.28.35: normalize at the boundary. One malformed record (numeric
  // phone, Timestamp date, map/array/empty field, non-object entry) must
  // never take down subscriber management or the admin counters.
  var allSubs=npList(results[0].value),reqs=npList(results[1].value),
      tickets=npList(results[2].value),models=npList(results[3].value),
      ledger=npList(results[4].value);
  window._adminData={subs:allSubs,reqs:reqs,tickets:tickets,ledger:ledger};
 // v3.28.36: receipt confirmed locally in finance.html but cloud request
 // still pending (lost postMessage / standalone finance) must activate.
 if(window.reconcileLocallyConfirmed)reconcileLocallyConfirmed(reqs).then(function(n){
  if(n){toast("فُعّلت "+n+" باقة كان تأكيد استلامها مسجلًا محليًا ولم يصل حساب المشترك؛ الآن مفعلة سحابيًا");
   if(window.renderFinance)renderFinance(allSubs,reqs,ledger);}}).catch(function(){});
 if(window.expireUnpaidRequests)expireUnpaidRequests(reqs).then(function(n){
  if(n&&window.renderFinance)renderFinance(allSubs,reqs,ledger);}).catch(function(){});
  var _incFields={},_incCount=0;
  allSubs.forEach(function(x){var miss=[];
   if(!npText(x.name,""))miss.push("الاسم");
   if(!npText(x.email,""))miss.push("البريد");
   if(!npText(x.phone||x.mobile,""))miss.push("الجوال");
   if(!npText(x.plan,""))miss.push("الباقة");
   if(!npText(x.status,""))miss.push("الحالة");
   if(!parseDateValue(x.endsAt||x.trialEndsAt))miss.push("تاريخ الانتهاء");
   if(miss.length){_incCount++;miss.forEach(function(f){_incFields[f]=1;});}});
  window._adminIncomplete={count:_incCount,fields:Object.keys(_incFields)};
  var renderErrors=[];
  [["تذاكر الدعم",function(){renderTickets(tickets);}],
   ["الإدارة المالية",function(){renderFinance(allSubs,reqs,ledger);}],
   ["إدارة المشتركين",function(){if(window.renderSubscriberManager)renderSubscriberManager();}]]
  .forEach(function(r){try{r[1]();}catch(e){renderErrors.push(r[0]);}});
  try{
  var subs=allSubs.filter(function(x){var e=npText(x.email,"").trim().toLowerCase();
   return e&&e!==cloud().OWNER_EMAIL&&e.indexOf("test")<0&&e.indexOf("demo")<0&&
    (npText(x.name,"")||npText(x.phone||x.mobile,""));});
  document.querySelectorAll("#s8 .text-3xl,#s9 .text-3xl").forEach(function(el,i){
   var vals=[subs.length,reqs.filter(function(r){return r.status==="pending_payment"||r.status==="pending"}).length,models.length,
    subs.filter(function(x){return x.archived}).length,subs.filter(function(x){return x.plan&&x.plan!=="trial"}).length,
    subs.filter(function(x){return x.plan==="vip"}).length,"--"];
   if(vals[i]!=null)el.textContent=vals[i];});
  var sel=$("mailTo");if(sel)sel.innerHTML="<option value=''>اختر مشتركًا…</option>"+subs.map(function(x){
   try{return "<option value='"+esc(x.id)+"' data-email='"+esc(x.email)+"'>"+
    esc(npText(x.name,"")||npText(x.email,"")||npText(x.id,"")||"--")+"</option>";}
   catch(e){return "";}}).join("");
  if($("financeInfo"))$("financeInfo").textContent="طلبات بانتظار تأكيد التحويل: "+
   reqs.filter(function(r){return r.status==="pending_payment"||r.status==="pending"}).length+" — مشتركون: "+subs.length;
  var body=$("paidSubsBody");
  if(body)body.innerHTML=subs.length?subs.map(function(x){
   try{var blk=x.blocked===true||x.status==="blocked";
   return "<tr data-pkg='"+esc(npText(x.plan,""))+"'><td class='p-3.5 font-bold'>"+esc(npText(x.name,"")||"--")+(blk?" <span class='px-2 py-0.5 rounded-full bg-red-100 text-red-800 text-xs font-black'>محظور</span>":"")+
   "<div class='text-xs font-normal text-slate-500' dir='ltr'>"+esc(npText(x.email,"")||"--")+"</div></td><td class='p-3.5'>"+esc(npText(x.phone||x.mobile,"")||"--")+
   "</td><td class='p-3.5'>"+esc(planAr(x.plan))+"</td><td class='p-3.5'>"+esc(fmtDateOnly(x.endsAt||x.trialEndsAt))+
   "</td><td class='p-3.5'>"+esc(blk?"محظور":subStatusAr(x,false))+"</td>"+
   "<td class='p-3.5'>"+(npText(x.id,"")?"<button onclick=\"toggleBlockSubscriber('"+esc(x.id)+"',"+(blk?"false":"true")+")\" class='px-3 py-1 rounded-lg "+(blk?"bg-emerald-600":"bg-red-600")+" text-white text-xs font-bold'>"+(blk?"فك الحظر":"حظر المشترك")+"</button>":"--")+"</td></tr>";}
   catch(e){return "<tr><td colspan='6' class='p-3.5'>سجل ناقص الصيغة — يُعرض بقية المشتركين طبيعيًا.</td></tr>";}}).join("")
   :"<tr><td colspan='6' class='p-3.5'>لا مشتركين حقيقيين بعد.</td></tr>";
  }catch(e){renderErrors.push("عدادات الإدارة");npDiag("loadAdminCounters",e);}
  if(failed.length){
   toast("تعذر جلب "+failed.map(function(r){return r.name;}).join(" و")+" من قاعدة البيانات؛ السبب: "+
    failed.map(function(r){return r.name+": "+cloud().errAr(r.error)+
     " (رمز السبب: "+String((r.error&&r.error.code)||"unknown").replace(/^firestore\//,"")+")";}).join("؛ ")+
    " ما نجح من بيانات الإدارة ظاهر أمامك. الخطوة التالية: تأكد أنك مسجل بحساب المدير وأن بريده موثّق، ثم اضغط تحديث البيانات؛ وإن تكرر الرفض فالقواعد المنشورة في قاعدة البيانات تحتاج تحديثًا من الإدارة.");
  }else if(renderErrors.length){
   // v3.28.35: a record-format hiccup is an inline note inside the
   // section, never a blocking popup; the rest of admin keeps working.
   npDiag("loadAdminRender",new Error(renderErrors.join(",")));
   var _note=$("subMgrNotice");
   if(_note){_note.textContent="تنبيه داخل القسم: تعذر عرض جزء من "+
    renderErrors.join(" و")+" بسبب صيغة سجل؛ بقية المشتركين والعدادات ظاهرة وتعمل.";
    _note.classList.remove("hidden");}
  }
  // v3.28.31: cloud requests reach finance.html on the admin device too,
  // not only orders created in this same browser.
  try{var localOrders=JSON.parse(localStorage.getItem("netpro_pending_orders")||"[]");
   var byId={};localOrders.forEach(function(o){byId[o.id]=o;});
   reqs.forEach(function(r){if(!npText(r.id,""))return;
    byId[r.id]={id:npText(r.id,""),date:fmtDateOnly(r.createdAt),
    customerName:npText(r.customerName,"")||npText(r.email,""),phone:npText(r.phone,""),
    packageId:npText(r.plan,""),packageName:planAr(r.plan),amount:npNum(r.price),
    discountCode:npText(r.coupon,""),
    bankName:npText(r.paymentProvider,"")||"تحويل بنكي / محفظة رقمية",
    paymentProvider:npText(r.paymentProvider,""),paymentAccountId:npText(r.paymentAccountId,""),
    transferRef:npText(r.transferRef,""),invoiceNo:npText(r.invoiceNo,""),
    paymentDeadlineAt:npText(r.paymentDeadlineAt,""),transferConfirmedAt:npText(r.transferConfirmedAt,""),
    status:(r.status==="approved"||r.status==="paid")?"confirmed":r.status==="rejected"?"rejected":"pending"};});
   localStorage.setItem("netpro_pending_orders",JSON.stringify(Object.values(byId)));
   // v3.28.31: subscribers list in finance.html reads the SAME cloud
   // source as the subscriber account — never an empty local list.
   var cloudSubs={};
   var _iso=function(v){var d=parseDateValue(v);return d?d.toISOString():null;};
   allSubs.forEach(function(x){if(npText(x.email,"").trim().toLowerCase()===cloud().OWNER_EMAIL)return;
    if(!npText(x.id,""))return;
    cloudSubs[x.id]={id:npText(x.id,""),name:npText(x.name,"")||npText(x.email,"")||"--",
     phone:npText(x.phone||x.mobile,"")||npText(x.email,""),email:npText(x.email,""),
     plan:npText(x.plan,"")||"trial",status:x.blocked?"blocked":(npText(x.status,"")||"trial"),
     startsAt:_iso(x.startsAt),endsAt:_iso(x.endsAt||x.trialEndsAt)};});
   reqs.forEach(function(r){if(r.status!=="approved"&&r.status!=="paid")return;
    if(!npText(r.tenantId,""))return;
    var cur=cloudSubs[r.tenantId]||{id:npText(r.tenantId,""),
     name:npText(r.customerName,"")||npText(r.email,"")||"--",
     phone:npText(r.phone,"")||npText(r.email,""),email:npText(r.email,"")};
    cur.plan=npText(r.plan,"")||cur.plan||"trial";cur.status="active";
    cur.startsAt=_iso(r.startsAt)||cur.startsAt||null;
    cur.endsAt=_iso(r.endsAtPlanned)||cur.endsAt||null;cloudSubs[r.tenantId]=cur;});
   // v3.28.32: paid plan with a future end date is active even if an old
   // status field still says trial/pending.
   Object.values(cloudSubs).forEach(function(c){
    var _ed=parseDateValue(c.endsAt),end=_ed?_ed.getTime():0;
    if(c.status!=="blocked"&&c.plan&&c.plan!=="trial"&&end>Date.now())c.status="active";});
   var subList=Object.values(cloudSubs);
   var subErr=results[0].error||null;
   localStorage.setItem("netpro_cloud_subscribers",JSON.stringify(subList));
   localStorage.setItem("netpro_cloud_subscribers_meta",JSON.stringify({
    at:new Date().toISOString(),count:subList.length,
    active:subList.filter(function(c){return c.status==="active";}).length,
    error:subErr?cloud().errAr(subErr):""}));
   window._cloudSubsList=subList;
   if(window.pushFinanceSubscribers)pushFinanceSubscribers();}catch(e){npDiag("publishCloudSubscribers",e);}
  if(window.publishPaymentAccountsToCloud)publishPaymentAccountsToCloud();
 });}
// Arabic news + daily tip injected in same design language
// v3.28.40 (Hussein): news must be live on every page open/refresh, each
// item carrying its own source date/time (Asia/Riyadh) and source name.
// Fetch is no-store with a cache-busting stamp; items sorted newest first.
// On fetch failure show the last successful fetch with its fetch time and an
// explicit notice — never undated static headlines as if fresh.
function npNewsFmt(d){
 try{return new Intl.DateTimeFormat("ar-SA-u-ca-gregory",{timeZone:"Asia/Riyadh",
  weekday:"long",day:"numeric",month:"long",year:"numeric",hour:"numeric",minute:"2-digit"}).format(d);}
 catch(e){return d.toLocaleString("ar-SA");}
}
function npNewsRender(items,fetchedAt,stale,via){
 var box=$("techNews");if(!box)return;
 var srcNote=via==="proxy"?"المصدر: صحيفة الشرق الأوسط (عبر وسيط قراءة لخلاصتها الرسمية، لأن الجلب المباشر تعذر)":"المصدر: صحيفة الشرق الأوسط (خلاصتها الرسمية)";
 var head="<p class='text-xs "+(stale?"text-amber-600 dark:text-amber-400":"text-slate-500")+" mb-2'>"+
  esc(srcNote)+"<br>"+
  (stale?"تعذر تحديث الأخبار الآن؛ هذه آخر أخبار نجح جلبها في ":"آخر تحديث للأخبار: ")+
  esc(npNewsFmt(new Date(fetchedAt)))+" بتوقيت الرياض</p>";
 if(!items.length){box.innerHTML=head+"<p>لا أخبار تقنية متاحة الآن من صحيفة الشرق الأوسط؛ لا نعرض أخبارًا وهمية.</p>";return;}
 box.innerHTML=head+items.map(function(h){
  var when=h.pubDate?esc(npNewsFmt(new Date(h.pubDate)))+" بتوقيت الرياض":"دون تاريخ من المصدر";
  var safeLink=/^https?:\/\//i.test(String(h.link||""))?h.link:"#";
  return "<p>• <a class='font-bold text-brand-700 dark:text-sky-400 hover:underline' target='_blank' rel='noopener' href='"+esc(safeLink)+"'>"+esc(h.title)+"</a>"+
   "<br><small class='text-slate-500'>"+when+" — صحيفة الشرق الأوسط"+(h.category?" — "+esc(h.category):"")+"</small></p>";}).join("");
}
// v3.28.40 (Hussein): source is Asharq Al-Awsat newspaper (aawsat.com).
// Its official feed carries every section, so keep technology/science
// items only (by section, or a clear tech keyword in the headline).
var NP_NEWS_TECH=/تكنولوجيا|علوم|تقنية|ذكاء اصطناعي|سيبراني|هواتف|هاتف|إنترنت|روبوت|رقمي|برمجيات|تطبيقات|أقمار|فضاء|بيانات/;
function npNewsKeep(title,cats){
 return NP_NEWS_TECH.test((cats||[]).join(" "))||NP_NEWS_TECH.test(title||"");}
function npNewsFinish(items){
 items=items.filter(function(h){return h&&h.title&&npNewsKeep(h.title,h.cats);})
  .map(function(h){return {title:h.title,link:h.link||"",source:"صحيفة الشرق الأوسط",
   category:(h.cats||[]).filter(function(c){return NP_NEWS_TECH.test(c);})[0]||"",
   pubDate:h.pubDate||null};})
  .sort(function(a,b){return (b.pubDate?Date.parse(b.pubDate):0)-(a.pubDate?Date.parse(a.pubDate):0);})
  .slice(0,5);
 if(!items.length)throw new Error("news empty");
 return items;
}
function npFetchTimeout(url,ms){
 var ctl=window.AbortController?new AbortController():null;
 var t=ctl?setTimeout(function(){ctl.abort()},ms||6000):null;
 return fetch(url,{cache:"no-store",signal:ctl?ctl.signal:undefined}).finally(function(){if(t)clearTimeout(t);});
}
function npNewsDirect(){
 return npFetchTimeout("https://aawsat.com/feed?_="+Date.now(),6000)
 .then(function(r){if(!r.ok)throw new Error("news "+r.status);return r.text();})
 .then(function(xml){
  var doc=new DOMParser().parseFromString(xml,"text/xml");
  var nodes=doc.querySelectorAll("item"),items=[];
  nodes.forEach(function(n){
   var g=function(t){var e=n.querySelector(t);return e?e.textContent.trim():"";};
   var cats=[];n.querySelectorAll("category").forEach(function(c){cats.push(c.textContent.trim());});
   var t=Date.parse(g("pubDate"));
   items.push({title:g("title"),link:g("link"),cats:cats,
    pubDate:isNaN(t)?null:new Date(t).toISOString()});});
  return {items:npNewsFinish(items),via:"direct"};});
}
function npNewsProxy(){
 var rss="https://aawsat.com/feed";
 return npFetchTimeout("https://api.rss2json.com/v1/api.json?rss_url="+encodeURIComponent(rss)+"&count=100&_="+Date.now(),8000)
 .then(function(r){if(!r.ok)throw new Error("news "+r.status);return r.json();})
 .then(function(j){
  if(!j||j.status!=="ok")throw new Error("news feed");
  var items=(j.items||[]).map(function(h){
   var t=h.pubDate?Date.parse(/Z$|[+-]\d{2}:?\d{2}$/.test(String(h.pubDate))?h.pubDate:String(h.pubDate).replace(" ","T")+"Z"):NaN;
   return {title:String(h.title||""),link:h.link||"",cats:h.categories||[],
    pubDate:isNaN(t)?null:new Date(t).toISOString()};});
  return {items:npNewsFinish(items),via:"proxy"};});
}
function npNewsLoad(){
 var box=$("techNews"),btn=$("techNewsRefresh");if(!box)return;
 if(btn){btn.disabled=true;btn.textContent="جارٍ تحديث الأخبار…";}
 npNewsDirect()
 .catch(function(){return npNewsProxy();})
 .then(function(res){
  var fetchedAt=new Date().toISOString();
  try{localStorage.setItem("netpro_tech_news_last",JSON.stringify({items:res.items,fetchedAt:fetchedAt,via:res.via,source:"aawsat"}));}catch(e){}
  npNewsRender(res.items,fetchedAt,false,res.via);})
 .catch(function(){
  var last=null;try{last=JSON.parse(localStorage.getItem("netpro_tech_news_last")||"null");}catch(e){}
  if(last&&last.source==="aawsat"&&last.items&&last.items.length)npNewsRender(last.items,last.fetchedAt,true,last.via);
  else box.innerHTML="<p>تعذر جلب أخبار صحيفة الشرق الأوسط الآن؛ تحقق من الإنترنت واضغط «تحديث الأخبار». لا نعرض أخبارًا وهمية.</p>";})
 .then(function(){if(btn){btn.disabled=false;btn.textContent="🔄 تحديث الأخبار";}});
}
window.npNewsLoad=npNewsLoad;
function injectNews(){
 var s1=$("s1");if(!s1||$("techNewsCard"))return;
 var card=document.createElement("div");card.id="techNewsCard";
 card.className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm";
 card.innerHTML="<div class='flex items-center justify-between gap-3 mb-2'><h3 class='text-lg font-bold'>آخر الأخبار التقنية العربية</h3>"+
  "<button id='techNewsRefresh' type='button' class='text-sm font-bold text-brand-700 dark:text-sky-400 hover:underline'>🔄 تحديث الأخبار</button></div>"+
  "<p class='text-sm text-slate-500 mb-3'>نصيحة اليوم ("+esc(npTipDateAr())+"): "+esc(dailyTip())+"</p>"+
  "<div id='techNews' class='text-sm space-y-2'>جارٍ جلب أحدث الأخبار العربية…</div>";
 s1.appendChild(card);
 var btn=$("techNewsRefresh");if(btn)btn.onclick=function(){npNewsLoad();};
 npNewsLoad();
}
function npRiyadhYmd(){
 try{var parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Riyadh",
  year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()),o={};
  parts.forEach(function(x){o[x.type]=x.value;});
  return {y:+o.year,m:+o.month,d:+o.day};}catch(e){
  var n=new Date();return {y:n.getFullYear(),m:n.getMonth()+1,d:n.getDate()};}
}
function npTipDateAr(){
 try{return new Intl.DateTimeFormat("ar-SA-u-ca-gregory",{timeZone:"Asia/Riyadh",
  weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date());}
 catch(e){return new Date().toLocaleDateString("ar-SA");}
}
// Daily tip: deterministic by Riyadh calendar date — same all day, new
// tomorrow. (Before v3.28.39 it rotated by UTC day with no date shown.)
function dailyTip(){var tips=["ضع المودم في مكان مرتفع ومفتوح بعيدًا عن الجدران الخرسانية.",
"غيّر كلمة مرور الواي فاي دوريًا ولا تشاركها إلا عبر QR الضيوف.",
"شبكة الضيوف تحمي أجهزتك الرئيسية من أجهزة الزوار.",
"أعد تشغيل المودم عند ضعف السرعة قبل تغيير أي إعداد.",
"سمِّ كل جهاز باسمه لتكتشف أي جهاز غريب فورًا.",
"جدول إيقاف الواي فاي وقت النوم يقلل الاستهلاك ويحسن نوم العائلة.",
"قياس السرعة بجانب المودم ثم في الغرف يكشف نقاط الضعف الحقيقية.",
"فعّل شبكة الضيوف لزوارك وأوقفها بعد مغادرتهم.",
"قرّب الأجهزة المهمة من المودم أو صلها بسلك لثبات أعلى.",
"كلمة مرور طويلة من كلمات تعرفها أقوى من رموز قصيرة معقدة.",
"شبكة 5GHz أسرع قرب المودم، و2.4GHz أوسع مدى في الغرف البعيدة.",
"أبعد المودم عن الميكروويف والهواتف اللاسلكية القديمة لتقليل التشويش.",
"راجع قائمة الأجهزة المتصلة أسبوعيًا واحظر أي جهاز لا تعرفه.",
"جدول إيقاف الواي فاي وقت المذاكرة يساعد الأبناء على التركيز."];
 var p=npRiyadhYmd(),day=Math.floor(Date.UTC(p.y,p.m-1,p.d)/864e5);
 return tips[((day%tips.length)+tips.length)%tips.length];}

function seasonKey(v){v=String(v||"");return v.indexOf("رمضان")>=0?"ramadan":v.indexOf("العيد")>=0?"eid":v.indexOf("الليلي")>=0?"night":"default";}
function applySeasonTheme(v){var k=seasonKey(v);document.body.dataset.season=k;
 document.documentElement.classList.toggle("dark",k==="night");}
window.previewTheme=function(){applySeasonTheme($("seasonalTheme").value);
 var n=$("themePreviewNote");if(n)n.textContent="معاينة مباشرة الآن: "+$("seasonalTheme").value+" — اضغط تطبيق السمة وحفظها للإبقاء عليها، أو إلغاء المعاينة للرجوع.";
 toast("معاينة مباشرة للسمة قبل التطبيق");};
window.saveTheme=function(){var v=$("seasonalTheme").value;applySeasonTheme(v);
 localStorage.setItem("netpro-theme",v);
 var n=$("themePreviewNote");if(n)n.textContent="طُبقت السمة وحُفظت: "+v;
 toast("طُبقت السمة وحُفظت فعليًا على هذا المتصفح");};
window.cancelThemePreview=function(){var saved=localStorage.getItem("netpro-theme")||"الافتراضي (النهاري عالي التباين)";
 if($("seasonalTheme"))$("seasonalTheme").value=saved;applySeasonTheme(saved);
 var n=$("themePreviewNote");if(n)n.textContent="أُلغيت المعاينة ورجعت للسمة المحفوظة: "+saved;
 toast("أُلغيت معاينة السمة");};
(function(){var saved=localStorage.getItem("netpro-theme");
 if(saved){applySeasonTheme(saved);
  document.addEventListener("DOMContentLoaded",function(){if($("seasonalTheme"))$("seasonalTheme").value=saved;});}})();
window.addCoupon=function(){return window.createPlanCoupon();};

window.showPolicy=function(kind){
 var texts={terms:["الشروط والأحكام","تجربة 14 يومًا دون بطاقة، ولا تفعيل مدفوع إلا بعد تأكيد التحويل واعتماد الإدارة، ولا حذف للبيانات بل أرشفة."],
  privacy:["سياسة الخصوصية","كلمة مرور المودم تبقى محفوظة مشفرة على كمبيوترك فقط وتُمسح عند الفصل، ولا تُرسل للسحابة."],
  refund:["سياسة الاسترجاع والاشتراكات","طلب الاشتراك لا يخصم شيئًا؛ التفعيل بعد تأكيد التحويل، وإلغاء التجديد لا يقطع المدة المدفوعة."],
  sla:["اتفاقية مستوى الخدمة","الخدمات تظهر قيد الإثبات حتى تثبت على مودمك، ولا نجاح وهمي."]};
 var t=texts[kind]||texts.terms;netproAlert(t[0],t[1]);};
window.openSupportTicket=function(prefill){
 netproModal({title:"مراسلة الدعم الفني",confirmLabel:"إرسال",fields:[{id:"value",label:"اكتب وصف مشكلتك للدعم الفني",placeholder:"اشرح المشكلة ومتى تظهر… واذكر رمز الخطأ إن ظهر لك",multiline:true,required:true,value:prefill||""}]}).then(function(v){return v?v.value.trim():null;})
 .then(function(msg){if(!msg)return;
  var u=null;try{u=cloud().currentUser()}catch(e){}
  var codeM=msg.match(/NP-[A-Z]+-\d+/);var job=u?cloud().createTicket({tenantId:u.uid,email:u.email,message:msg,status:"open",errorCode:codeM?codeM[0]:null,plan:(window._myPlan||null),name:(window._myName||null)})
   :pair().then(function(){return req("/api/support-ticket",{consent:true,message:msg,category:"عام"},10000)});
  return Promise.resolve(job).then(function(){toast("أُرسلت تذكرة الدعم فعليًا إلى مدير النظام؛ ستجدها في لوحته تبويب «تذاكر الدعم»");})
   .catch(function(e){toast("تعذر حفظ التذكرة: "+e.message)});});};

// --- Role-based visibility: guest / subscriber / Administrator ---
var ROLE_SCREENS={guest:["s1","s2","s5","s6","s7","s10","s11"],subscriber:["s1","s3","s4","s5","s6","s7","s10","s11"],
 admin:["s1","s3","s4","s5","s6","s7","s8","s9","s10","s11","s12","s13"]};
var currentRole="guest",currentUser=null;
function roleOf(u){if(!u)return "guest";try{return cloud().isOwner(u)?"admin":"subscriber"}catch(e){return "subscriber"}}
window.goDashboard=function(){
 if(currentRole==="admin")return showScreenByIndex("s8",7);
 if(currentRole==="subscriber")return showScreenByIndex("s3",2);
 return showScreenByIndex("s2",1);};
window.applyRole=function(u,restore){
 currentUser=u||null;currentRole=roleOf(u);
 document.body.classList.toggle("role-admin",currentRole==="admin");if(currentRole!=="admin")document.documentElement.classList.remove("role-admin-hint");
 try{if(u)localStorage.setItem("netpro-role-hint",currentRole);else localStorage.removeItem("netpro-role-hint")}catch(e){}
 var allowed=ROLE_SCREENS[currentRole];
 document.querySelectorAll(".nav-btn").forEach(function(btn,i){
  var id=btn.dataset.screen||("s"+(i+1));btn.dataset.screen=id;
  btn.style.display=allowed.indexOf(id)>=0?"":"none";});
 ["s1","s2","s3","s4","s5","s6","s7","s8","s9","s10","s11","s12","s13"].forEach(function(id){
  var el=$(id);if(el&&allowed.indexOf(id)<0)el.classList.remove("active");});
 var active=document.querySelector(".screen.active");
 // v3.28.39 (Hussein): home page is the default on open/refresh, for
 // guest, subscriber and admin alike; session/account state is untouched.
 // An explicit deep link (#s6 etc.) in the URL is respected instead.
 if(restore){var deep=(location.hash||"").replace("#","");
  if(/^s\d+$/.test(deep)&&allowed.indexOf(deep)>=0)showScreenByIndex(deep,parseInt(deep.slice(1),10)-1);
  else showScreenByIndex("s1",0);}
 else if(u&&(!active||active.id==="s2"||allowed.indexOf(active.id)<0))goDashboard();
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
 if(!u){window._mySub=null;window._myPlan=null;
  if(window._subWatchOff){try{window._subWatchOff()}catch(e){}window._subWatchOff=null;window._subWatchUid=null;}}
 updateGreeting(u);
 if(window.renderPlanBadge)renderPlanBadge();
};
window.realLogout=function(){
 Promise.resolve().then(function(){return cloud().signOut()})
 .then(function(){applyRole(null);toast("سجّلت الخروج؛ عدت لوضع الزائر");showScreenByIndex("s1",0);})
 .catch(function(e){toast("تعذر الخروج: "+cloud().errAr(e));});};
// Guard every navigation, including programmatic and ad CTA clicks.
var _showScreen=window.showScreen,_showByIndex=window.showScreenByIndex;
window.showScreen=function(id,btn){
 if(currentRole==="subscriber"&&window._mySub&&(window._mySub.blocked===true||window._mySub.status==="blocked")
   &&["s3","s4","s5"].indexOf(id)>=0){
  toast("حسابك محظور من الإدارة؛ توقفت خدمات التحكم، وتواصل مع الدعم داخل المنصة");
  return _showByIndex("s1",0);}
 if(ROLE_SCREENS[currentRole].indexOf(id)<0){
  if(id==="s2"&&currentRole!=="guest"){toast("أنت مسجّل دخولك بالفعل");return goDashboard();}
  toast(currentRole==="guest"?"هذه الخدمة للمشتركين؛ سجّل دخولك أو فعّل التجربة المجانية":
        "هذه الشاشة لمدير النظام فقط");
  return currentRole==="guest"?_showByIndex("s2",1):goDashboard();}
 return _showScreen(id,btn);};
window.showScreenByIndex=function(id,idx){
 var btn=document.querySelector(".nav-btn[data-screen='"+id+"']")||document.querySelectorAll(".nav-btn")[idx];
 return window.showScreen(id,btn);};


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
    id==="tab-finance"?"<div class='bg-white dark:bg-slate-900 border-2 border-emerald-400 rounded-xl p-6 space-y-3'><h3 class='font-bold text-lg'>🏦 الإدارة المالية صفحة مستقلة</h3><p class='text-sm text-slate-500'>انتقلت المالية بكامل تفاصيلها إلى زر «🏦 الإدارة المالية» في القائمة الجانبية الرئيسية.</p><button onclick='openFinancePage()' class='px-5 py-2.5 rounded-lg bg-emerald-600 text-white font-black text-sm'>فتح الإدارة المالية</button></div>":
    id==="tab-packages"?"<div id='planManager'></div>":
    "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 space-y-3'><h3 class='font-bold text-lg'>أكواد الخصم</h3><p class='text-sm text-slate-500'>تُدار أكواد الخصم من تبويب «إدارة الباقات» مع الأسعار، وتُطبق على الاشتراك السنوي فقط.</p><button onclick=\"showAdminTab('tab-packages',document.querySelectorAll('.admin-tab-btn')[3])\" class='px-4 py-2 rounded-lg bg-brand-700 text-white font-bold text-sm'>فتح إدارة الباقات والأكواد</button></div>";
   var ov=$("tab-overview");if(ov&&ov.parentNode===s8)s8.insertBefore(d,ov.nextSibling);else s8.appendChild(d);});}
}
window.saveAccount=function(){
 var u=currentUser;if(!u){toast("سجّل الدخول أولًا");return}
 var name=$("accountName").value.trim(),phone=$("accountPhone").value.trim();
 if(phone&&!/^05\d{8}$/.test(phone)){toast("رقم الجوال يجب أن يكون 05xxxxxxxx");return}
 cloud().updateSubscriber(u.uid,{name:name,mobile:phone,phone:phone,autoRenew:$("accountAutoRenew").checked})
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
  mails.sort(function(a,b){
   var da=parseDateValue(a.createdAt),db=parseDateValue(b.createdAt);
   return (db?db.getTime():0)-(da?da.getTime():0);});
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
window.adminArchive=async function(uid,archived){
 if(currentRole!=="admin")return;
 if(!await netproConfirm(archived?"أرشفة مشترك":"استعادة مشترك",archived?"أرشفة هذا المشترك؟ تبقى بياناته قابلة للاستعادة.":"استعادة هذا المشترك؟",archived?"أرشفة":"استعادة",archived))return;
 cloud().updateSubscriber(uid,{archived:archived,status:archived?"archived":"active"})
 .then(function(){toast(archived?"أُرشف المشترك":"استُعيد المشترك");return loadAdmin();})
 .catch(function(e){toast("تعذر التنفيذ: "+cloud().errAr(e));});};


// ===== دليل إصلاح رموز الأخطاء (للمدير/الدعم) + دليل مشاكل المستخدم =====
var USER_HELP=[
 {t:"لا أستطيع ربط المودم",code:"NP-MODEM-01",steps:["تأكد أن كمبيوترك متصل بشبكة منزلك نفسها (واي فاي أو كيبل).","اضغط «اربط مودمك الآن» ودع النظام يكشف طراز مودمك تلقائيًا.","أدخل كلمة مرور إدارة المودم كما يعرضها النظام (بعض المودمات كلمة مرور فقط، وبعضها اسم مستخدم وكلمة مرور).","انتظر علامة التحقق في كل خطوة، ولا تعتبر الربط ناجحًا قبل رسالة النجاح."],when:"إن رفض المودم كلمة المرور وأنت متأكد منها، تواصل مع الدعم وأرسل رمز الخطأ."},
 {t:"الوسيط لا يعمل أو لا يظهر",code:"NP-NET-01",steps:["نزّل أو حدّث الوسيط من الزر الأخضر أعلى الصفحة وشغّله مرة واحدة.","وافق على تأكيد المتصفح إن طلبه.","حدّث الصفحة؛ يختفي زر التنزيل تلقائيًا إذا صار الوسيط محدّثًا.","الوسيط يعمل في الخلفية بصمت على ويندوز، ولا يحتاج فتحه كل مرة."],when:"إن بقي غير ظاهر بعد التحديث وإعادة تشغيل الكمبيوتر، أرسل رمز الخطأ للدعم."},
 {t:"نسيت كلمة مرور المودم أو رفضها",code:"NP-MODEM-01",steps:["كلمة مرور إدارة المودم قد تختلف عن كلمة الواي فاي؛ ابحث عنها في ملصق الجهاز أو أوراق المزود.","جرّب الدخول لصفحة المودم من المتصفح بنفس الكلمة للتأكد.","لا ترسل كلمة المرور لأي شخص أو للدعم؛ النظام يحفظها مشفرة على كمبيوترك فقط."],when:"إن لم تنجح أي كلمة، تواصل مع مزودك لإعادة ضبط المودم، ثم أعد الربط."},
 {t:"حظرت جهازًا فانقطع الواي فاي عن الكل",code:"NP-MODEM-03",steps:["هذا طبيعي في بعض المودمات: تطبيق الحظر يعيد تشغيل الواي فاي ثواني ثم يعود.","انتظر عودة الشبكة ثم حدّث قائمة الأجهزة.","تأكد من الجهاز المحظور نفسه أنه انقطع فعلًا.","وصّل كمبيوترك بكيبل إن أمكن حتى لا تفصل جلستك أثناء الحظر."],when:"إن لم يعد الواي فاي بعد دقائق أو بقي الجهاز متصلًا، أرسل رمز الخطأ للدعم."},
 {t:"جدولة الواي فاي لا تعمل كما أريد",code:"NP-MODEM-04",steps:["اختر الهدف: شبكة واحدة أو «كامل الواي فاي (كل الشبكات)».","عند جدولة كامل الواي فاي وصّل كمبيوتر الوسيط بكيبل ليعيد تشغيل الشبكة نهاية الفترة.","جرّب فترة قصيرة أولًا (10 دقائق) للتأكد قبل فترات النوم الطويلة.","تأكد من الوقت والتاريخ في الصفحة بتوقيت الرياض."],when:"إن لم تتوقف الشبكة أو لم تعد في وقتها، أرسل رمز الخطأ ووقت الفترة للدعم."},
 {t:"سرعة الإنترنت بطيئة أو الفحص لا يكتمل",code:"NP-NET-03",steps:["أعد الفحص قرب المودم أو بالكيبل، وأوقف التنزيلات والبث أثناءه.","جرّب شبكة 5GHz للسرعة داخل المنزل، و2.4GHz للتغطية الأبعد.","قارن قياسين في وقتين مختلفين قبل الحكم على المزود.","إن كانت السرعة أقل بكثير من باقتك دائمًا فراجع مزودك."],when:"إن فشل الفحص نفسه مرارًا والإنترنت يعمل، أرسل رمز الخطأ للدعم."},
 {t:"الدفع أو تفعيل الاشتراك تأخر",code:"NP-PAY-01",steps:["الدفع تحويل بنكي أو محفظة رقمية برقم الجوال كما يظهر في صفحة الباقات.","بعد التحويل أكّد الدفع في النظام، والتفعيل بعد اعتماد الإدارة خلال المدة المعلنة.","احتفظ بإيصال التحويل ولا ترسل بيانات بطاقة أبدًا."],when:"إن تأخر التفعيل عن المدة المعلنة، تواصل مع الدعم برقم جوالك ووقت التحويل ورمز الخطأ إن ظهر."},
 {t:"كود الخصم لا يعمل",code:"NP-PAY-02",steps:["الأكواد للاشتراك السنوي فقط؛ اختر «سنوي» أولًا.","الافتراضي «بلا خصم»؛ اختر «لديّ كود خصم» ثم اكتبه واضغط تطبيق.","تأكد أن الكود لباقتك ولم تنتهِ مدته."],when:"إن كان الكود ساريًا ورفضه النظام، أرسل الكود ورمز الخطأ للدعم."},
 {t:"انتهت تجربتي أو اشتراكي",code:"NP-PAY-03",steps:["التجربة 14 يومًا بالخدمات الأساسية، وتأتي من الاشتراك مباشرة.","بعد التجربة اختر باقتك ومدتها (أسبوعي/شهري/سنوي).","أثناء اشتراكك تمدد نفس الباقة أو ترقي لأعلى، وبعد الانتهاء تختار أي باقة.","تسجيل الخروج لا يقطع اشتراكك المدفوع حتى نهاية مدته."],when:"إن اختفت أيام اشتراكك فجأة، أرسل رمز الخطأ للدعم."},
 {t:"طراز مودمي غير مدعوم",code:"NP-MODEM-02",steps:["استخدم «افحص دعم مودمك قبل الاشتراك» مجانًا ودون كلمة مرور.","إن ظهر غير مدعوم، أرسل طلب تطوير دعم بموافقتك؛ تُرسل بيانات تقنية فقط دون كلمة مرور.","الخدمات المجانية تبقى متاحة لك حتى يتوفر الدعم."],when:"سنعلمك عند إضافة طرازك؛ لا حاجة لتكرار الطلب."}
];
function renderErrorGuide(q){
 var host=$("errorGuideList");if(!host)return;
 q=String(q||"").trim().toLowerCase();
 var list=NETPRO_ERRORS.filter(function(e){return !q||(e.code+" "+e.title+" "+e.meaning+" "+e.cause).toLowerCase().indexOf(q)>=0;});
 host.innerHTML=list.length?list.map(function(e){
  return "<div class='border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2'>"+
   "<div class='flex flex-wrap items-center gap-2'><span dir='ltr' class='font-mono font-black text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/30 px-2 py-0.5 rounded'>"+esc(e.code)+"</span>"+
   "<strong>"+esc(e.title)+"</strong></div>"+
   "<p class='text-sm'><strong>معناه:</strong> "+esc(e.meaning)+"</p>"+
   "<p class='text-sm'><strong>سببه غالبًا:</strong> "+esc(e.cause)+"</p>"+
   "<p class='text-sm font-bold'>خطوات المعالجة للدعم الفني:</p><ol class='list-decimal pr-5 text-sm space-y-1'>"+
   e.steps.map(function(st){return "<li>"+esc(st)+"</li>";}).join("")+"</ol>"+
   "<p class='text-sm text-slate-500 dark:text-slate-400'><strong>ما يقوله النظام للمستخدم:</strong> "+esc(e.next)+"</p></div>";}).join("")
  :"<p class='text-sm text-slate-500'>لا رمز يطابق بحثك؛ جرّب جزءًا من الرمز مثل NP-DB.</p>";}
window.renderErrorGuide=renderErrorGuide;
function injectGuides(){
 var bar=$("adminTabBar");
 if(bar&&!$("tab-errors")){
  var btn=document.createElement("button");
  btn.className="admin-tab-btn px-4 py-2 rounded-lg text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition";
  btn.textContent="دليل رموز الأخطاء";
  btn.onclick=function(){showAdminTab("tab-errors",btn);};
  bar.appendChild(btn);
  var panel=document.createElement("div");panel.id="tab-errors";panel.className="admin-tab hidden space-y-4";
  panel.innerHTML="<div class='bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4'>"+
   "<h3 class='text-lg font-bold'>دليل إصلاح رموز الأخطاء — للدعم الفني</h3>"+
   "<p class='text-sm text-slate-500 dark:text-slate-400'>كل رسالة خطأ منبثقة تحمل رمزًا؛ ابحث بالرمز هنا لتعرف معناه وسببه وخطوات معالجته بالتفصيل. لا تطلب كلمات مرور من المستخدم أبدًا.</p>"+
   "<input id='errorGuideSearch' placeholder='ابحث برمز الخطأ مثل NP-DB-01 أو بكلمة من المشكلة…' class='w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'>"+
   "<div id='errorGuideList' class='space-y-3'></div></div>";
  var s8=$("s8");if(s8)s8.appendChild(panel);
  panel.querySelector("#errorGuideSearch").addEventListener("input",function(ev){renderErrorGuide(ev.target.value);});
  renderErrorGuide("");}
 var s7=$("s7");
 if(s7&&!$("userHelpGuide")){
  var box=document.createElement("div");box.id="userHelpGuide";
  box.className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm mt-6 space-y-4";
  box.innerHTML="<h3 class='text-lg font-bold'>دليل المشاكل المتوقعة وحلولها</h3>"+
   "<p class='text-sm text-slate-500 dark:text-slate-400'>حلول بسيطة خطوة بخطوة لأشهر المشاكل. إن ظهرت لك رسالة خطأ ففيها رمز مثل NP-NET-01؛ انسخه وأرسله للدعم مع وصف ما حدث، ولا ترسل كلمة مرورك أبدًا.</p>"+
   "<input id='userHelpSearch' placeholder='ابحث عن مشكلتك… مثال: حظر، سرعة، كلمة مرور' class='w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm'>"+
   "<div id='userHelpList' class='space-y-3'></div>"+
   "<button onclick='openSupportTicket()' class='px-4 py-2 rounded-lg bg-brand-700 hover:bg-brand-800 text-white font-bold text-sm'>لم تُحل مشكلتي — مراسلة الدعم الفني</button>";
  s7.appendChild(box);
  function renderHelp(q){
   q=String(q||"").trim();
   var list=USER_HELP.filter(function(h){return !q||(h.t+" "+h.steps.join(" ")+" "+h.code).indexOf(q)>=0;});
   $("userHelpList").innerHTML=list.length?list.map(function(h){
    return "<details class='border border-slate-200 dark:border-slate-700 rounded-xl p-4'>"+
     "<summary class='font-bold cursor-pointer'>"+esc(h.t)+" <span dir='ltr' class='font-mono text-xs text-red-600 dark:text-red-400'>"+esc(h.code)+"</span></summary>"+
     "<ol class='list-decimal pr-5 text-sm space-y-1 mt-2'>"+h.steps.map(function(st){return "<li>"+esc(st)+"</li>";}).join("")+"</ol>"+
     "<p class='text-sm mt-2 text-slate-500 dark:text-slate-400'><strong>متى تتواصل مع الدعم؟</strong> "+esc(h.when)+"</p></details>";}).join("")
    :"<p class='text-sm text-slate-500'>لا نتيجة لبحثك؛ جرّب كلمة أخرى أو راسل الدعم.</p>";}
  box.querySelector("#userHelpSearch").addEventListener("input",function(ev){renderHelp(ev.target.value);});
  renderHelp("");}}
document.addEventListener("DOMContentLoaded",function(){injectGuides();});

document.addEventListener("DOMContentLoaded",function(){injectAccountMail();if(!currentUser&&!window._authResolved){var g=$("userGreeting");if(g)g.textContent="مرحبًا…";}
 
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
// إدارة الباقات (Administrator فقط داخل s8): شهري يُدخل فقط + أكواد سنوية بمدة بالأيام
function planManagerHtml(){
 var rows=["basic","silver","vip"].map(function(id){var p=planSettings.plans[id];
  var derived=derivePlanPrices(p.monthly);
  function field(period,label){return "<label class='text-sm font-bold'>"+label+" (ر.س)"+
   "<input type='number' min='0' step='1' data-plan-input='"+id+":"+period+"' value='"+esc(p[period])+
   "' class='mt-1 w-full px-3 py-2 rounded-lg border text-sm'></label>";}
  function readonlyField(period,label,hint){return "<label class='text-sm font-bold text-slate-500 dark:text-slate-400'>"+label+" (ر.س) — تلقائي"+
   "<input type='number' readonly tabindex='-1' aria-readonly='true' data-plan-derived='"+id+":"+period+"' value='"+esc(derived[period])+
   "' class='mt-1 w-full px-3 py-2 rounded-lg border text-sm bg-slate-100 dark:bg-slate-800 cursor-not-allowed'>"+
   "<span class='block mt-1 text-xs font-normal'>"+hint+"</span></label>";}
  return "<div class='border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3'>"+
   "<label class='text-sm font-bold block'>اسم الباقة<input data-plan-name='"+id+"' value='"+esc(p.name)+
   "' class='mt-1 w-full px-3 py-2 rounded-lg border text-sm'></label>"+
   "<div class='grid grid-cols-1 sm:grid-cols-3 gap-3'>"+readonlyField("weekly","أسبوعي","الشهري ÷ 4، مقربًا لأقرب ريال")+field("monthly","شهري")+readonlyField("annual","سنوي","الشهري × 10")+"</div>"+
   "<div data-plan-preview='"+id+"' class='text-sm font-bold text-brand-700 dark:text-sky-400'></div></div>";}).join("");
 var couponRows=planSettings.coupons.length?planSettings.coupons.map(function(c,i){
  var err=couponValidNow(c);
  var target=c.planId==="all"?"كل الباقات":(planSettings.plans[c.planId]?planSettings.plans[c.planId].name:c.planId);
  var disc=c.discountType==="amount"?fmtPrice(c.discountValue)+" ر.س":fmtPrice(c.discountValue)+"٪";
  return "<tr class='border-t border-slate-200 dark:border-slate-700'><td class='p-3 font-mono font-bold' dir='ltr'>"+esc(c.code)+"</td>"+
   "<td class='p-3'>"+esc(target)+" — سنوي فقط</td><td class='p-3'>"+disc+"</td>"+
   "<td class='p-3'>"+esc(c.durationDays?c.durationDays+" يومًا":"")+
   (c.validTo?"<div class='text-xs text-slate-500'>من التفعيل "+esc(fmtDateOnly(c.activatedAt||c.createdAt||c.validFrom))+
    " حتى "+esc(fmtDateOnly(c.validTo))+"</div>":"")+"</td>"+
   "<td class='p-3'>"+(err?esc(err):"نشط")+"</td>"+
   "<td class='p-3'><button onclick='editPlanCoupon("+i+")' class='px-3 py-1.5 rounded-lg bg-brand-700 text-white font-bold text-xs ml-1'>تحرير الكود</button>"+
   "<button onclick='togglePlanCoupon("+i+")' class='px-3 py-1.5 rounded-lg border font-bold text-xs'>"+
   (c.active===false?"تفعيل الكود":"إيقاف الكود")+"</button></td></tr>";}).join("")
  :"<tr><td colspan='6' class='p-3 text-slate-500'>لا أكواد خصم بعد؛ الافتراضي بلا خصم.</td></tr>";
 return "<div class='bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-5'>"+
  "<div><h3 class='text-lg font-bold'>إدارة الباقات</h3>"+
  "<p class='text-sm text-slate-500 dark:text-slate-400'>أدخل السعر الشهري فقط لكل باقة؛ النظام يحسب الأسبوعي (الشهري ÷ 4 مقربًا لأقرب ريال) والسنوي (الشهري × 10) تلقائيًا ويعرضهما للقراءة فقط. المعاينة تتحدث فورًا أثناء الكتابة، والحفظ يحدّث بطاقات الباقات مباشرة.</p></div>"+
  "<div class='grid grid-cols-1 xl:grid-cols-3 gap-4'>"+rows+"</div>"+
  "<div class='border border-amber-200 bg-amber-50 dark:bg-amber-900/20 rounded-xl p-4'><label class='text-sm font-bold block'>مهلة الدفع بالساعات (سياسة البوابة الواحدة)"+
  "<input id='paymentDeadlineHours' type='number' min='1' max='720' step='1' value='"+esc(planSettings.paymentDeadlineHours||24)+"' class='mt-1 w-full sm:w-48 px-3 py-2 rounded-lg border text-sm'></label>"+
  "<p class='text-xs text-slate-500 mt-1'>من إنشاء الطلب: إن لم يؤكد المشترك تحويله خلالها يُرفض الطلب تلقائيًا وتُوسم فاتورته ملغاة. طلب أكّد تحويله ينتظر اعتمادك ولا يُرفض بتأخرك. الافتراضي 24 ساعة.</p></div>"+
  "<div class='flex flex-wrap gap-3'><button onclick='savePlanManager()' class='px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm'>حفظ أسعار الباقات</button>"+
  "<button onclick='resetPlanManager()' class='px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold text-sm'>استعادة الأسعار الافتراضية</button>"+
  "<button onclick=\"showScreenByIndex('s6',5)\" class='px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold text-sm'>معاينة بطاقات الباقات</button></div>"+
  "<div class='border-t border-slate-200 dark:border-slate-700 pt-5 space-y-4'>"+
  "<div><h4 class='font-bold'>توزيع الخدمات على الباقات</h4>"+
  "<p class='text-sm text-slate-500 dark:text-slate-400'>تحكمك الكامل من هنا فقط: أضف أي خدمة لأي باقة أو أزلها منها، وفعّل الخدمة أو أوقفها عن كل المشتركين، ثم احفظ بعد رسالة التأكيد فيُطبق فورًا على كل المشتركين والشاشات وبطاقات الباقات. الخدمة الموقوفة تظهر مقفلة بشارة «موقوفة من الإدارة».</p></div>"+
  "<div class='overflow-x-auto'><table class='w-full text-sm text-right border-collapse'><thead><tr class='bg-slate-100 dark:bg-slate-800'>"+
  "<th class='p-3'>الخدمة</th><th class='p-3'>حالة الخدمة</th><th class='p-3'>تجربة 14 يومًا</th><th class='p-3'>الأساسية</th><th class='p-3'>الفضية</th><th class='p-3'>الذهبية VIP</th></tr></thead><tbody>"+
  SERVICE_CATALOG.map(function(svc){var off=(planSettings.disabledServices||[]).indexOf(svc[0])>=0;
   return "<tr class='border-t border-slate-200 dark:border-slate-700'><td class='p-3 font-bold'>"+esc(svc[1])+(off?" <span class='text-xs text-red-600'>⛔ موقوفة</span>":"")+"</td>"+
   "<td class='p-3'><label class='flex items-center gap-2 font-bold'><input type='checkbox' data-service-enabled='"+svc[0]+"'"+(off?"":" checked")+" class='w-4 h-4'>"+(off?"موقوفة":"مفعلة")+"</label></td>"+
   ["trial","basic","silver","vip"].map(function(pid){
    var on=(planSettings.services[pid]||[]).indexOf(svc[0])>=0;
    return "<td class='p-3'><label class='flex items-center gap-2 font-bold'><input type='checkbox' data-service-plan='"+pid+":"+svc[0]+"'"+(on?" checked":"")+" class='w-4 h-4'>"+(on?"مفعلة":"غير مفعلة")+"</label></td>";}).join("")+"</tr>";}).join("")+
  "</tbody></table></div>"+
  "<div class='flex flex-wrap gap-3'><button onclick='saveServiceDistribution()' class='px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm'>حفظ توزيع الخدمات</button>"+
  "<button onclick='resetServiceDistribution()' class='px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold text-sm'>استعادة التوزيع الافتراضي</button></div></div>"+
  "<div class='border-t border-slate-200 dark:border-slate-700 pt-5 space-y-4'>"+
  "<div><h4 class='font-bold'>أكواد الخصم — للاشتراك السنوي فقط</h4>"+
  "<p class='text-sm text-slate-500 dark:text-slate-400'>الافتراضي بلا خصم. الكود المخصص لباقة لا يُسجل في غيرها، ويظهر السعر الأساسي مشطوبًا ثم السعر الجديد. أدخل مدة الصلاحية بالأيام فقط (لا تقل عن 5)، والنظام يحسب تاريخ النهاية تلقائيًا من تاريخ تفعيل الكود.</p></div>"+
  "<div class='grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3'>"+
  "<label class='text-sm font-bold'>رمز الكود<input id='newCouponCode' dir='ltr' placeholder='AHLAN20' class='mt-1 w-full px-3 py-2 rounded-lg border text-sm'></label>"+
  "<label class='text-sm font-bold'>يُطبق على باقة<select id='newCouponPkg' class='mt-1 w-full px-3 py-2 rounded-lg border text-sm'>"+
  "<option value='all'>كل الباقات (سنوي)</option><option value='basic'>الأساسية فقط</option>"+
  "<option value='silver'>الفضية فقط</option><option value='vip'>الذهبية VIP فقط</option></select></label>"+
  "<label class='text-sm font-bold'>نوع الخصم<select id='newCouponType' class='mt-1 w-full px-3 py-2 rounded-lg border text-sm'>"+
  "<option value='percent'>نسبة ٪</option><option value='amount'>مبلغ ر.س</option></select></label>"+
  "<label class='text-sm font-bold'>قيمة الخصم<input id='newCouponValue' type='number' min='1' step='1' value='20' class='mt-1 w-full px-3 py-2 rounded-lg border text-sm'></label>"+
  "<label class='text-sm font-bold'>مدة الصلاحية بالأيام (أقلها 5)<input id='newCouponDays' type='number' min='5' step='1' placeholder='30' class='mt-1 w-full px-3 py-2 rounded-lg border text-sm'>"+
  "<span id='newCouponEndPreview' class='block mt-1 text-xs font-normal text-slate-500 dark:text-slate-400'>تاريخ النهاية يُحسب تلقائيًا من تاريخ تفعيل الكود.</span></label>"+
  "<div class='flex items-end gap-2'><button id='couponSubmitBtn' onclick='createPlanCoupon()' class='w-full px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm'>إنشاء كود الخصم</button>"+
  "<button id='couponCancelEditBtn' onclick='cancelCouponEdit()' class='hidden px-4 py-2.5 rounded-lg border font-bold text-sm'>إلغاء التحرير</button></div></div>"+
  "<div class='overflow-x-auto'><table class='w-full text-sm text-right border-collapse'><thead><tr class='bg-slate-100 dark:bg-slate-800'>"+
  "<th class='p-3'>الكود</th><th class='p-3'>النطاق</th><th class='p-3'>الخصم</th><th class='p-3'>الصلاحية</th><th class='p-3'>الحالة</th><th class='p-3'>إجراء</th></tr></thead>"+
  "<tbody>"+couponRows+"</tbody></table></div></div></div>";}
function refreshPlanPreview(){
 ["basic","silver","vip"].forEach(function(id){
  var nameEl=document.querySelector("[data-plan-name='"+id+"']");
  var prev=document.querySelector("[data-plan-preview='"+id+"']");if(!prev)return;
  var monthlyEl=document.querySelector("[data-plan-input='"+id+":monthly']");
  var d=derivePlanPrices(monthlyEl?monthlyEl.value:planSettings.plans[id].monthly);
  ["weekly","annual"].forEach(function(period){
   var el=document.querySelector("[data-plan-derived='"+id+":"+period+"']");
   if(el)el.value=d[period];});
  prev.textContent="معاينة حية: "+(nameEl?nameEl.value:planSettings.plans[id].name)+
   " — أسبوعي "+fmtPrice(d.weekly)+" ر.س • شهري "+fmtPrice(d.monthly)+
   " ر.س • سنوي "+fmtPrice(d.annual)+" ر.س";});}
function refreshCouponEndPreview(){
 var daysEl=$("newCouponDays"),prev=$("newCouponEndPreview");if(!daysEl||!prev)return;
 var days=parseInt(daysEl.value,10);
 if(!days||days<5){prev.textContent="أدخل مدة لا تقل عن 5 أيام؛ تاريخ النهاية يُحسب تلقائيًا من تاريخ تفعيل الكود.";return}
 var end=new Date(Date.now()+days*864e5);
 prev.textContent="يُفعّل عند الإنشاء اليوم، وينتهي تلقائيًا في "+end.toISOString().slice(0,10)+" (بعد "+days+" يومًا).";}
function renderPlanManager(){var host=$("planManager");if(!host)return;
 host.innerHTML=planManagerHtml();refreshPlanPreview();
 host.querySelectorAll("[data-plan-input],[data-plan-name]").forEach(function(el){
  el.addEventListener("input",refreshPlanPreview);});
 var daysEl=$("newCouponDays");
 if(daysEl){daysEl.addEventListener("input",refreshCouponEndPreview);refreshCouponEndPreview();}}
window.savePlanManager=function(){
 if(currentRole!=="admin"){toast("إدارة الباقات لمدير النظام فقط");return}
 ["basic","silver","vip"].forEach(function(id){
  var nameEl=document.querySelector("[data-plan-name='"+id+"']");
  if(nameEl&&nameEl.value.trim())planSettings.plans[id].name=nameEl.value.trim();
  var monthlyEl=document.querySelector("[data-plan-input='"+id+":monthly']");
  var d=derivePlanPrices(monthlyEl?monthlyEl.value:planSettings.plans[id].monthly);
  planSettings.plans[id].weekly=d.weekly;planSettings.plans[id].monthly=d.monthly;planSettings.plans[id].annual=d.annual;});
 var dlEl=document.getElementById('paymentDeadlineHours');
 if(dlEl)planSettings.paymentDeadlineHours=Math.min(720,Math.max(1,Math.round(+dlEl.value)||24));
 savePlanSettings();renderPlanCards();renderPlanManager();
 toast("حُفظت أسعار الباقات ومهلة الدفع ("+planSettings.paymentDeadlineHours+" ساعة) وحُدّثت البطاقات فورًا");};
window.resetPlanManager=async function(){
 if(currentRole!=="admin"){toast("إدارة الباقات لمدير النظام فقط");return}
 if(!await netproConfirm("استعادة الأسعار الافتراضية","استعادة أسعار الباقات الافتراضية؟ تبقى أكواد الخصم كما هي.","استعادة الأسعار"))return;
 planSettings.plans=JSON.parse(JSON.stringify(PLAN_DEFAULTS));
 savePlanSettings();renderPlanCards();renderPlanManager();toast("استُعيدت الأسعار الافتراضية");};
window.saveServiceDistribution=async function(){
 if(currentRole!=="admin"){toast("توزيع الخدمات لمدير النظام فقط");return}
 var next={},changes=[];
 ["trial","basic","silver","vip"].forEach(function(pid){
  next[pid]=SERVICE_CATALOG.filter(function(svc){
   var el=document.querySelector("[data-service-plan='"+pid+":"+svc[0]+"']");
   return el&&el.checked;}).map(function(svc){return svc[0]});
  next[pid].forEach(function(id){if((planSettings.services[pid]||[]).indexOf(id)<0)
   changes.push("إضافة «"+serviceLabel(id)+"» إلى "+planAr(pid));});
  (planSettings.services[pid]||[]).forEach(function(id){if(next[pid].indexOf(id)<0)
   changes.push("إزالة «"+serviceLabel(id)+"» من "+planAr(pid));});});
 var nextOff=SERVICE_CATALOG.filter(function(svc){
  var el=document.querySelector("[data-service-enabled='"+svc[0]+"']");
  return el&&!el.checked;}).map(function(svc){return svc[0]});
 nextOff.forEach(function(id){if((planSettings.disabledServices||[]).indexOf(id)<0)
  changes.push("إيقاف خدمة «"+serviceLabel(id)+"» عن كل المشتركين");});
 (planSettings.disabledServices||[]).forEach(function(id){if(nextOff.indexOf(id)<0)
  changes.push("تفعيل خدمة «"+serviceLabel(id)+"»");});
 if(!changes.length){toast("لا تغيير في توزيع الخدمات أو حالتها؛ عدّل أي خانة ثم احفظ");return}
 if(!await netproConfirm("حفظ توزيع الخدمات",
  "سيُطبق فورًا على كل المشتركين والشاشات:\n• "+changes.join("\n• ")+"\nمتابعة الحفظ؟",
  "حفظ وتطبيق فورًا")){toast("أُلغي الحفظ؛ بقي التوزيع الحالي كما هو");return}
 planSettings.services=next;planSettings.disabledServices=nextOff;
 savePlanSettings();renderPlanCards();renderPlanManager();
 if(window.renderAllServices)renderAllServices();
 if(window.applyServiceLocks)applyServiceLocks();
 toast("حُفظ توزيع الخدمات وطُبق فورًا على كل المشتركين والشاشات وبطاقات الباقات");};
window.resetServiceDistribution=async function(){
 if(currentRole!=="admin")return;
 if(!await netproConfirm("استعادة توزيع الخدمات","استعادة التوزيع الافتراضي للخدمات على الباقات؟","استعادة التوزيع"))return;
 planSettings.services=JSON.parse(JSON.stringify(SERVICE_DEFAULTS));
 planSettings.disabledServices=[];
 savePlanSettings();renderPlanCards();renderPlanManager();
 if(window.renderAllServices)renderAllServices();
 if(window.applyServiceLocks)applyServiceLocks();
 toast("استُعيد التوزيع الافتراضي للخدمات وفُعّلت كل الخدمات");};
var editingCouponIndex=-1;
window.editPlanCoupon=function(i){
 if(currentRole!=="admin")return;
 var c=planSettings.coupons[i];if(!c)return;
 editingCouponIndex=i;
 $("newCouponCode").value=c.code;$("newCouponPkg").value=c.planId||"all";
 $("newCouponType").value=c.discountType||"percent";$("newCouponValue").value=c.discountValue;
 $("newCouponDays").value=c.durationDays||30;refreshCouponEndPreview();
 var b=$("couponSubmitBtn");if(b)b.textContent="حفظ تعديل الكود "+c.code;
 var x=$("couponCancelEditBtn");if(x)x.classList.remove("hidden");
 $("newCouponCode").scrollIntoView({behavior:"smooth",block:"center"});
 toast("حرّر كود الخصم "+c.code+" ثم اضغط حفظ تعديل الكود");};
window.cancelCouponEdit=function(){editingCouponIndex=-1;renderPlanManager();toast("أُلغي تحرير الكود دون حفظ");};
window.createPlanCoupon=function(){
 if(currentRole!=="admin"){toast("إنشاء أكواد الخصم لمدير النظام فقط");return}
 var code=$("newCouponCode").value.trim().toUpperCase();
 if(!/^[A-Z0-9_-]{3,32}$/.test(code)){toast("رمز الكود: 3 أحرف/أرقام إنجليزية على الأقل دون مسافات");return}
 if(planSettings.coupons.some(function(c,ci){return c.code===code&&ci!==editingCouponIndex})){toast("هذا الكود موجود أصلًا؛ أوقفه أو اختر رمزًا آخر");return}
 var type=$("newCouponType").value,value=+$("newCouponValue").value||0;
 if(value<=0||(type==="percent"&&value>100)){toast(type==="percent"?"نسبة الخصم بين 1 و100٪":"مبلغ الخصم يجب أن يكون أكبر من صفر");return}
 var days=parseInt($("newCouponDays").value,10);
 if(!days||days<5){toast("مدة صلاحية الكود بالأيام لا تقل عن 5");return}
 var editing=editingCouponIndex>=0?planSettings.coupons[editingCouponIndex]:null;
 var from=editing?new Date(editing.activatedAt||editing.createdAt||Date.now()):new Date();
 var to=new Date(from.getTime()+days*864e5);
 var c={code:code,planId:$("newCouponPkg").value,billingScope:"annual",
  discountType:type,discountValue:value,validFrom:from.toISOString(),validTo:to.toISOString(),
  durationDays:days,active:editing?editing.active!==false:true,uses:editing?(editing.uses||0):0,
  createdAt:editing?(editing.createdAt||from.toISOString()):from.toISOString(),activatedAt:from.toISOString()};
 if(editing)planSettings.coupons[editingCouponIndex]=c;else planSettings.coupons.unshift(c);
 editingCouponIndex=-1;savePlanSettings();renderPlanManager();applyAnnouncedCoupon();
 toast((editing?"حُفظ تعديل كود الخصم ":"أُنشئ كود الخصم ")+code+" للاشتراك السنوي فقط، وينتهي في "+to.toISOString().slice(0,10)+
  "؛ يظهر الآن على بطاقات الباقات السنوية بالسعر الأساسي مشطوبًا ثم الجديد");
 // cloud-ready: mirror to Firestore when signed in as Administrator
 try{var u=cloud().currentUser();
  if(u&&cloud().isOwner(u))cloud().saveCoupon(code,Object.assign({},c,{package:c.planId,
   percent:type==="percent"?value:null})).catch(function(){});}catch(e){}};
window.togglePlanCoupon=async function(i){
 if(currentRole!=="admin")return;
 var c=planSettings.coupons[i];if(!c)return;
 if(!await netproConfirm((c.active===false?"تفعيل":"إيقاف")+" كود خصم",(c.active===false?"تفعيل":"إيقاف")+" كود الخصم "+c.code+"؟",c.active===false?"تفعيل الكود":"إيقاف الكود",c.active!==false))return;
 c.active=c.active===false;savePlanSettings();renderPlanManager();
 coupon=null;applyAnnouncedCoupon();
 toast(c.active?"فُعّل كود الخصم "+c.code:"أُوقف كود الخصم "+c.code);};
renderPlanManager();applyAnnouncedCoupon();




// ===== v3.28.7: greeting, support tickets inbox, detailed finance =====
function planAr(p){var k=npText(p,"");return {trial:"تجربة 14 يومًا",basic:"الأساسية",silver:"الفضية",vip:"الذهبية VIP"}[k]||k||"--";}
window.updateGreeting=function(u){
 var g=$("userGreeting");if(!g)return;
 if(!u){g.textContent="مرحبًا: زائر";if(window.renderPlanBadge)renderPlanBadge();return;}
 if(currentRole==="admin"||(u.email||"").toLowerCase()==="halshuhiyb@gmail.com"){g.textContent="مرحبًا: حسين — مدير النظام";window._myName="حسين";window._myPlan="مدير النظام";if(window.renderPlanBadge)renderPlanBadge();return;}
 g.textContent="مرحبًا: "+(u.email||"مشترك");
 if(window.renderPlanBadge)renderPlanBadge();
 var showSub=function(p){
  if(!p)return;window._myName=p.name||null;window._myPlan=p.plan||null;window._mySub=p;if(window.applyPlanRules)applyPlanRules();
  g.textContent="مرحبًا: "+(p.name||u.email)+" — باقتك الحالية: "+planAr(p.plan)+
   (p.status==="trial"?" (تجربة حتى "+fmtDateOnly(p.trialEndsAt)+")":"");
  if(window.renderPlanBadge)renderPlanBadge();};
 cloud().getSubscriber(u.uid).then(showSub).catch(function(){});
 // Live: admin approval/upgrade/expiry updates badge + locks immediately.
 if(cloud().watchSubscriber&&window._subWatchUid!==u.uid){
  window._subWatchUid=u.uid;
  if(window._subWatchOff){try{window._subWatchOff()}catch(e){}}
  window._subWatchOff=cloud().watchSubscriber(u.uid,showSub);}};
function injectTicketsTab(){
 var bar=$("adminTabBar"),s8=$("s8");if(!bar||!s8||$("tab-tickets"))return;
 var panel=document.createElement("div");panel.id="tab-tickets";panel.className="admin-tab hidden space-y-4";
 panel.innerHTML="<div class='bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4'>"+
  "<div class='flex flex-wrap items-center justify-between gap-3'><h3 class='text-lg font-bold'>🎫 تذاكر الدعم الواردة</h3>"+
  "<button onclick='loadAdmin()' class='px-4 py-2 rounded-lg border font-bold text-sm'>تحديث التذاكر</button></div>"+
  "<p class='text-sm text-slate-500'>كل تذكرة يرسلها مشترك من حسابه تصل هنا مباشرة. رد عليها أو أغلقها أو أرشفها (لا حذف).</p>"+
  "<div id='ticketsList' class='space-y-3'><p class='text-sm text-slate-500'>جارٍ جلب التذاكر…</p></div></div>";
 s8.appendChild(panel);}
window.renderTickets=function(tickets){
 injectTicketsTab();tickets=npList(tickets);
 var open=tickets.filter(function(t){return t.status!=="closed"&&t.status!=="archived";});
 var badge=$("ticketBadge");
 if(badge){badge.textContent=open.length;badge.classList.toggle("hidden",!open.length);}
 var host=$("ticketsList");if(!host)return;
 var list=tickets.slice().sort(function(a,b){return String(b.createdAt&&b.createdAt.seconds||b.createdAt||"").localeCompare(String(a.createdAt&&a.createdAt.seconds||a.createdAt||""));});
 host.innerHTML=list.length?list.map(function(t){
  var st=t.status==="archived"?"مؤرشفة":t.status==="closed"?"مغلقة":t.reply?"تم الرد":"مفتوحة";
  return "<div class='border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2'>"+
   "<div class='flex flex-wrap gap-2 items-center text-sm'><strong>"+esc(t.name||t.email||"--")+"</strong>"+
   "<span class='text-slate-500' dir='ltr'>"+esc(t.email||"")+"</span>"+
   "<span class='px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-900 text-xs font-bold'>الباقة: "+esc(planAr(t.plan))+"</span>"+
   (t.errorCode?"<span dir='ltr' class='font-mono text-xs font-black text-red-700 bg-red-50 px-2 py-0.5 rounded'>"+esc(t.errorCode)+"</span>":"")+
   "<span class='px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-bold'>"+st+"</span>"+
   "<span class='text-xs text-slate-400'>"+esc(fmtDateOnly(t.createdAt))+"</span></div>"+
   "<p class='text-sm whitespace-pre-wrap'>"+esc(t.message||"")+"</p>"+
   (t.reply?"<p class='text-sm bg-emerald-50 dark:bg-emerald-900/30 rounded-lg p-3'><strong>رد الإدارة:</strong> "+esc(t.reply)+"</p>":"")+
   "<div class='flex flex-wrap gap-2'>"+
   "<button onclick=\"replyTicket('"+esc(t.id)+"')\" class='px-3 py-1.5 rounded-lg bg-brand-700 text-white text-xs font-bold'>رد على التذكرة</button>"+
   (t.status!=="closed"?"<button onclick=\"setTicketStatus('"+esc(t.id)+"','closed')\" class='px-3 py-1.5 rounded-lg border text-xs font-bold'>إغلاق</button>":"")+
   (t.status!=="archived"?"<button onclick=\"setTicketStatus('"+esc(t.id)+"','archived')\" class='px-3 py-1.5 rounded-lg border text-xs font-bold'>أرشفة</button>"
    :"<button onclick=\"setTicketStatus('"+esc(t.id)+"','open')\" class='px-3 py-1.5 rounded-lg border text-xs font-bold'>استعادة</button>")+
   "</div></div>";}).join("")
  :"<p class='text-sm text-slate-500'>لا تذاكر دعم واردة بعد. عندما يرسل مشترك تذكرة من حسابه ستظهر هنا فورًا.</p>";};
window.replyTicket=function(id){
 netproModal({title:"الرد على تذكرة الدعم",confirmLabel:"إرسال الرد",fields:[{id:"value",label:"نص الرد للمشترك",multiline:true,required:true}]})
 .then(function(v){if(!v)return;
  return cloud().updateTicket(id,{reply:v.value.trim(),status:"answered",repliedAt:new Date().toISOString()})
   .then(function(){toast("حُفظ الرد على التذكرة فعليًا");return loadAdmin();});})
 .catch(function(e){toast("تعذر حفظ الرد: "+cloud().errAr(e));});};
window.setTicketStatus=async function(id,status){
 var label=status==="closed"?"إغلاق":status==="archived"?"أرشفة":"استعادة";
 if(!await netproConfirm(label+" تذكرة دعم",label+" هذه التذكرة؟ تبقى محفوظة وقابلة للاستعادة، ولا حذف.",label,status!=="open"))return;
 cloud().updateTicket(id,{status:status}).then(function(){toast("تم "+label+" التذكرة");return loadAdmin();})
 .catch(function(e){toast("تعذر التنفيذ: "+cloud().errAr(e));});};
// --- Detailed finance ---
function finSettings(){try{return JSON.parse(localStorage.getItem("netpro-finance")||"{}")}catch(e){return{}}}
function vatSplit(total){var tax=finSettings().tax||"";if(!/^3\d{13}3$/.test(tax))return{base:total,vat:0};
 return{base:Math.round(total/1.15*100)/100,vat:Math.round((total-total/1.15)*100)/100};}
window.renderFinance=function(subs,reqs,ledger){
 var host=$("financePanel");if(!host)return;
 subs=npList(subs).filter(function(x){return npText(x.email,"").trim().toLowerCase()!=="halshuhiyb@gmail.com";});
 reqs=npList(reqs);ledger=npList(ledger);
 var approved=reqs.filter(function(r){return r.status==="approved"||r.status==="paid";});
 var pending=reqs.filter(function(r){return r.status==="pending_payment"||r.status==="pending";});
 var revenue=approved.reduce(function(a,r){return a+(npNum(r.price));},0);
 var expenses=ledger.filter(function(e){return e.type==="expense";}).reduce(function(a,e){return a+(npNum(e.amount));},0);
 var vat=approved.reduce(function(a,r){return a+vatSplit(npNum(r.price)).vat;},0);
 function kpi(t,v,sub){return "<div class='bg-white dark:bg-slate-900 border rounded-xl p-5 shadow-sm'><div class='text-xs font-bold text-slate-500'>"+t+"</div><div class='text-2xl font-black mt-1'>"+v+"</div><div class='text-xs text-slate-400 mt-1'>"+sub+"</div></div>";}
 var paidBy={};approved.forEach(function(r){paidBy[r.tenantId]=(paidBy[r.tenantId]||0)+(npNum(r.price));});
 host.innerHTML=
  "<div class='grid grid-cols-2 lg:grid-cols-4 gap-4'>"+
  kpi("إيرادات معتمدة",approved.length?fmtPrice(revenue)+" ر.س":"--","من "+approved.length+" طلبًا معتمدًا")+
  kpi("طلبات بانتظار الاعتماد",pending.length||"--","تحويل بانتظار تأكيدك")+
  kpi("مصروفات مسجلة",expenses?fmtPrice(expenses)+" ر.س":"--","من سجل المصروفات")+
  kpi("صافي (إيراد − مصروف)",(approved.length||expenses)?fmtPrice(revenue-expenses)+" ر.س":"--","ضريبة مستخرجة: "+(vat?fmtPrice(vat)+" ر.س":"لا ضريبة"))+"</div>"+
  "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm space-y-3'><h3 class='font-bold text-lg'>طلبات الاشتراك والسداد — اعتماد / رفض</h3><p class='text-sm text-slate-500'>للاعتماد: تحقق أولًا من وصول المبلغ فعليًا في حسابك أو محفظتك، ثم اضغط «اعتماد وتفعيل». رقم مرجع التحويل اختياري؛ غيابه لا يمنع الاعتماد.</p>"+
  (reqs.length?"<div class='overflow-x-auto'><table class='w-full text-sm'><thead><tr class='text-slate-500'><th class='p-2 text-right'>المشترك</th><th class='p-2 text-right'>الباقة/المدة</th><th class='p-2 text-right'>المبلغ</th><th class='p-2 text-right'>وسيلة الدفع</th><th class='p-2 text-right'>مرجع التحويل</th><th class='p-2 text-right'>الحالة</th><th class='p-2 text-right'>إجراء</th></tr></thead><tbody>"+
   reqs.map(function(r){var st=r.status==="approved"?"معتمد":r.status==="rejected"?"مرفوض":"بانتظار تأكيد التحويل";
    return "<tr class='border-t'><td class='p-2 font-bold'>"+esc(r.email||r.tenantId||"--")+"</td><td class='p-2'>"+esc(planAr(r.plan))+" / "+esc(r.billingPeriod==="annual"?"سنوي":r.billingPeriod==="weekly"?"أسبوعي":"شهري")+"</td>"+
    "<td class='p-2'>"+fmtPrice(npNum(r.price))+" ر.س"+(r.coupon?" (كود "+esc(r.coupon)+")":"")+"</td><td class='p-2'>"+esc(npText(r.paymentProvider,"")||"--")+"</td><td class='p-2'>"+(npText(r.transferRef,"")?"<span dir='ltr'>"+esc(r.transferRef)+"</span>":"لم يُدخل مرجع التحويل (اختياري)")+"</td><td class='p-2'>"+st+(paymentDeadlineText(r)?"<div class='text-xs font-bold text-amber-700'>"+esc(paymentDeadlineText(r))+"</div>":"")+"</td><td class='p-2 sticky left-0 bg-white dark:bg-slate-900 shadow'>"+
    (r.status==="pending_payment"||r.status==="pending"
      ?"<button onclick=\"decideRequest('"+esc(r.id)+"',true)\" class='px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold'>اعتماد وتفعيل</button> <button onclick=\"decideRequest('"+esc(r.id)+"',false)\" class='px-3 py-1 rounded-lg border text-xs font-bold'>رفض بملاحظة</button>"
:r.status==="rejected"
      ?"<button onclick=\"approveWithNewRequest('"+esc(r.id)+"')\" class='px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold'>اعتماد بطلب جديد</button><div class='text-xs text-slate-500 mt-1'>أكّد بعد الإلغاء؟ الفاتورة الملغاة لا تُعاد تفعيلها؛ هذا ينشئ طلبًا وفاتورة جديدين برقم جديد ثم يعتمدهما.</div>"
      :"--")+"</td></tr>";}).join("")+"</tbody></table></div>"
   :"<p class='text-sm text-slate-500'>لا طلبات اشتراك بعد؛ ستظهر هنا عند طلب مشترك باقة. لا قيم وهمية.</p>")+"</div>"+
  "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm space-y-3'><h3 class='font-bold text-lg'>حسابات المشتركين وسدادهم</h3>"+
  (subs.length?"<div class='overflow-x-auto'><table class='w-full text-sm'><thead><tr class='text-slate-500'><th class='p-2 text-right'>المشترك</th><th class='p-2 text-right'>البريد الإلكتروني</th><th class='p-2 text-right'>الجوال</th><th class='p-2 text-right'>الباقة</th><th class='p-2 text-right'>الحالة/الانتهاء</th><th class='p-2 text-right'>إجمالي سداده المعتمد</th><th class='p-2 text-right'>إجراء</th></tr></thead><tbody>"+
   subs.map(function(x){var blk=x.blocked===true||x.status==="blocked";
    return "<tr class='border-t'><td class='p-2 font-bold'>"+esc(x.name||"--")+(blk?" <span class='px-2 py-0.5 rounded-full bg-red-100 text-red-800 text-xs font-black'>محظور</span>":"")+"</td>"+
    "<td class='p-2' dir='ltr'>"+esc(x.email||"--")+"</td><td class='p-2'>"+esc(x.phone||x.mobile||"--")+"</td><td class='p-2'>"+esc(planAr(x.plan))+"</td>"+
    "<td class='p-2'>"+esc(blk?"محظور":x.status||"--")+" — "+esc(fmtDateOnly(x.endsAt||x.trialEndsAt))+"</td>"+
    "<td class='p-2'>"+(paidBy[x.id]?fmtPrice(paidBy[x.id])+" ر.س":"--")+"</td>"+
    "<td class='p-2'><button onclick=\"toggleBlockSubscriber('"+esc(x.id)+"',"+(blk?"false":"true")+")\" class='px-3 py-1 rounded-lg "+(blk?"bg-emerald-600":"bg-red-600")+" text-white text-xs font-bold'>"+(blk?"فك الحظر":"حظر المشترك")+"</button></td></tr>";}).join("")+
   "</tbody></table></div>":"<p class='text-sm text-slate-500'>لا مشتركين بعد.</p>")+"</div>"+
  "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm space-y-3'><h3 class='font-bold text-lg'>الفواتير (من الطلبات المعتمدة)</h3>"+
  (approved.length?approved.map(function(r,i){var v=vatSplit(npNum(r.price));
    return "<div class='border rounded-lg p-3 text-sm flex flex-wrap gap-3 justify-between'><span><strong>فاتورة NP-INV-"+(i+1)+"</strong> — "+esc(r.email||"")+" — "+esc(planAr(r.plan))+
     (r.kind==="renew"?" (تجديد يبدأ "+esc(fmtDateOnly(r.startsAt))+" وينتهي "+esc(fmtDateOnly(r.endsAtPlanned))+")":
      r.kind==="upgrade"?" (ترقية من "+esc(planAr(r.previousPlan))+"، متبقٍ "+(r.remainingDays||0)+" يوم)":"")+
     "</span><span>الأساسي "+fmtPrice(Number(r.basePrice)||v.base)+
     (Number(r.discountAmount)>0?" − كود خصم "+fmtPrice(Number(r.discountAmount)):"")+
     (Number(r.creditAmount)>0?" − فرق أيام متبقية "+fmtPrice(Number(r.creditAmount)):"")+
     " + ضريبة مستخرجة "+fmtPrice(v.vat)+" = <strong>"+fmtPrice(npNum(r.price))+" ر.س</strong></span></div>";}).join("")
   :"<p class='text-sm text-slate-500'>لا فواتير معتمدة بعد؛ تُصدر تلقائيًا عند اعتماد طلب سداد. الضريبة بالرقم الضريبي الصحيح فقط، وفارغ يعني لا ضريبة.</p>")+
  (reqs.filter(function(r){return r.status==="rejected";}).length?
   "<h4 class='font-bold mt-3'>فواتير ملغاة (موسومة — لا تُحذف ولا تُحتسب إيرادًا)</h4>"+
   reqs.filter(function(r){return r.status==="rejected";}).map(function(r){
    return "<div class='border border-red-300 rounded-lg p-3 text-sm'><strong style='color:#e11d48'>⛔ ملغاة</strong> — فاتورة <span dir='ltr'>"+esc(r.invoiceNo||"--")+"</span> — "+esc(r.email||"")+" — "+esc(planAr(r.plan))+" — "+fmtPrice(npNum(r.price))+" ر.س<br>السبب: "+esc(r.cancelReason||"إلغاء الطلب")+" — التاريخ: "+esc(fmtDateOnly(r.cancelledAt||r.decidedAt))+" — بواسطة: "+esc(r.cancelledBy||"الإدارة")+"</div>";}).join(""):"")+"</div>"+
  "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm space-y-3'><h3 class='font-bold text-lg'>المصروفات</h3>"+
  "<div class='grid grid-cols-1 sm:grid-cols-3 gap-3'><input id='expTitle' placeholder='بند المصروف' class='px-3 py-2 rounded-lg border text-sm'>"+
  "<input id='expAmount' type='number' min='0' step='0.01' placeholder='المبلغ ر.س' class='px-3 py-2 rounded-lg border text-sm'>"+
  "<button onclick='addExpense()' class='px-4 py-2 rounded-lg bg-brand-700 text-white font-bold text-sm'>تسجيل مصروف</button></div>"+
  (ledger.filter(function(e){return e.type==="expense";}).length
    ?ledger.filter(function(e){return e.type==="expense";}).map(function(e){return "<div class='border rounded-lg p-3 text-sm flex justify-between'><span>"+esc(e.title||"مصروف")+" — "+esc(fmtDateOnly(e.createdAt))+"</span><strong>"+fmtPrice(npNum(e.amount))+" ر.س</strong></div>";}).join("")
    :"<p class='text-sm text-slate-500'>لا مصروفات مسجلة بعد.</p>")+"</div>"+
  "<div class='bg-white dark:bg-slate-900 border rounded-xl p-6 shadow-sm flex flex-wrap gap-3 items-center'><h3 class='font-bold text-lg flex-1'>تقارير وتصدير</h3>"+
  "<button onclick='exportFinanceCsv()' class='px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold text-sm'>تصدير تقرير مالي CSV</button>"+
  "<span class='text-xs text-slate-500'>الدفع تحويل بنكي أو محفظتان رقميتان من الإعدادات أسفل هذا التبويب. لا بيع ولا قبض قبل الحسم النظامي.</span></div>";
 var fi=$("financeInfo");if(fi)fi.textContent="";};
window.toggleBlockSubscriber=async function(uid,block){
 if(currentRole!=="admin")return;
 var sub=(window._adminData&&window._adminData.subs||[]).filter(function(x){return x.id===uid;})[0]||{};
 var who=sub.name||sub.email||uid;
 if(!await netproConfirm(block?"حظر مشترك":"فك حظر مشترك",
   block?"حظر المشترك «"+who+"»؟ ستتوقف ميزاته المدفوعة وخدمات التحكم فورًا، وتبقى بياناته وحسابه محفوظة، ويمكنك فك الحظر في أي وقت."
        :"فك حظر المشترك «"+who+"»؟ ستعود له خدماته حسب باقته وحالتها.",
   block?"حظر المشترك":"فك الحظر",block))return;
 cloud().updateSubscriber(uid,{blocked:!!block,blockedAt:block?new Date().toISOString():null,
   status:block?"blocked":(sub.plan&&sub.plan!=="trial"?"active":"trial")})
 .then(function(){toast(block?"حُظر المشترك «"+who+"» فعليًا":"فُك حظر المشترك «"+who+"» فعليًا");return loadAdmin();})
 .catch(function(e){toast("تعذر تنفيذ الحظر: "+cloud().errAr(e));});};

// v3.28.31: subscriber prints own invoice from own requests only.
window.printMyInvoice=function(id){
 var r=(window._myReqs||[]).filter(function(x){return x.id===id;})[0];
 if(!r){toast("لم تُوجد هذه الفاتورة في حسابك؛ حدّث الصفحة وحاول مرة أخرى");return;}
 var sub=window._mySub||{};
 showInvoice({invoiceNo:r.invoiceNo||"--",issuedAt:parseDateValue(r.decidedAt||r.createdAt)||new Date(),
  customerName:r.customerName||sub.name||r.email||"",email:r.email||"",
  planName:planAr(r.plan),periodAr:r.billingPeriod==="annual"?"سنوي":r.billingPeriod==="weekly"?"أسبوعي":"شهري",
  basePrice:Number(r.basePrice)||npNum(r.price),discountAmount:Number(r.discountAmount)||0,
  coupon:r.coupon||"",creditAmount:Number(r.creditAmount)||0,remainingDays:r.remainingDays||0,
  total:npNum(r.price),status:r.status,paymentProvider:r.paymentProvider||null,
  cancelReason:r.cancelReason||"",cancelledAt:r.cancelledAt||r.decidedAt||null,cancelledBy:r.cancelledBy||""});};
window.confirmMyTransfer=async function(id){
 if(!await netproConfirm("تأكيد التحويل","هل حوّلت المبلغ فعليًا إلى وسيلة الدفع المختارة؟ بعد التأكيد ينتظر طلبك اعتماد الإدارة ولا يُرفض تلقائيًا بانتهاء المهلة.","أكدت التحويل"))return;
 cloud().updateRequest(id,{status:"pending_payment",transferConfirmedAt:new Date().toISOString()})
 .then(function(){toast("سُجل تأكيد تحويلك فعليًا؛ طلبك بانتظار اعتماد الإدارة ولن يُرفض تلقائيًا");if(currentUser)return loadAccount(currentUser);})
 .catch(function(e){toast("تعذر تسجيل تأكيد التحويل: "+cloud().errAr(e)+" الخطوة التالية: أبلغ الدعم داخل المنصة بوقت التحويل ووسيلته.");});};
// v3.28.35 payment deadline: unconfirmed orders expire; confirmed never do.
window.expireUnpaidRequests=function(reqs){
 var now=Date.now(),expired=(reqs||[]).filter(function(r){
  if(r.status!=="pending"||r.transferConfirmedAt)return false;
  var dl=parseDateValue(r.paymentDeadlineAt);return dl&&dl.getTime()<=now;});
 if(!expired.length)return Promise.resolve(0);
 return Promise.all(expired.map(function(r){
  return cloud().updateRequest(r.id,{status:"rejected",decidedAt:new Date().toISOString(),
   invoiceStatus:"cancelled",cancelledAt:new Date().toISOString(),
   cancelReason:"مرفوض لانتهاء مهلة الدفع دون تأكيد تحويل",cancelledBy:"النظام"})
  .then(function(){r.status="rejected";r.invoiceStatus="cancelled";
   r.cancelReason="مرفوض لانتهاء مهلة الدفع دون تأكيد تحويل";
   r.cancelledAt=new Date().toISOString();r.cancelledBy="النظام";
   try{cloud().notify({toUid:r.tenantId,title:"رُفض طلبك لانتهاء مهلة الدفع",
    body:"انتهت مهلة تأكيد التحويل، فوُسمت فاتورتك "+(r.invoiceNo||"")+" ملغاة ولا تُحتسب. أنشئ طلبًا جديدًا بفاتورة جديدة إن رغبت."}).catch(function(){});}catch(e){}
   return 1;}).catch(function(){return 0;});}))
 .then(function(ns){var n=ns.reduce(function(a,b){return a+b;},0);
  if(n)toast("رُفض "+n+" طلب لانتهاء مهلة الدفع دون تأكيد تحويل، ووُسمت فواتيرها ملغاة");
  return n;});};
// v3.28.31: ONE activation path. Approving payment anywhere (portal
// finance tab or finance.html «تأكيد الحوالة») must move the subscriber
// to the bought plan in the cloud, record revenue once, and issue the
// invoice number — local-only confirmation was the reported break.
window.activatePaidRequest=function(req){
 if(!req||!req.tenantId||!req.plan)return Promise.reject(new Error("بيانات الطلب ناقصة (لا مشترك أو لا باقة)"));
 var days=req.billingPeriod==="annual"?365:req.billingPeriod==="weekly"?7:30;
 var subRec=(window._adminData&&window._adminData.subs||[]).filter(function(x){return x.id===req.tenantId;})[0];
 var prevEnd=subRec?parseDateValue(subRec.endsAt||subRec.expiresAt):null;
 var startMs=req.startsAt&&parseDateValue(req.startsAt)?parseDateValue(req.startsAt).getTime()
  :(req.kind==="renew"&&prevEnd&&prevEnd.getTime()>Date.now()?prevEnd.getTime():Date.now());
 var endMs=req.endsAtPlanned&&parseDateValue(req.endsAtPlanned)?parseDateValue(req.endsAtPlanned).getTime():startMs+days*864e5;
 var _pfx="NP";try{_pfx=(JSON.parse(localStorage.getItem("netpro-finance")||"{}").invPrefix||"NP")}catch(e){}
 var invoiceNo=req.invoiceNo||(_pfx+"-"+new Date().getFullYear()+"-"+Date.now().toString(36).toUpperCase());
 var stage="تحديث حالة الطلب";
 return cloud().updateRequest(req.id,{status:"approved",decidedAt:new Date().toISOString(),
   transferConfirmedAt:req.transferConfirmedAt||new Date().toISOString(),
   paymentConfirmedAt:new Date().toISOString(),invoiceNo:invoiceNo,
   startsAt:new Date(startMs).toISOString(),endsAtPlanned:new Date(endMs).toISOString()})
 .then(function(){stage="تفعيل باقة المشترك";
  return cloud().updateSubscriber(req.tenantId,{plan:req.plan,status:"active",blocked:false,
   email:req.email||(subRec&&subRec.email)||"",name:req.customerName||(subRec&&subRec.name)||"",
   startsAt:new Date(startMs).toISOString(),endsAt:new Date(endMs).toISOString()});})
 .then(function(){stage="تسجيل الإيراد في السجل المالي";
  var led=(window._adminData&&window._adminData.ledger)||null;
  var check=led?Promise.resolve(led):cloud().listLedger();
  return check.then(function(rows){
   if((rows||[]).some(function(e){return e.requestId===req.id&&e.type==="income";}))return null;
   return cloud().addLedger({type:"income",title:"اشتراك "+planAr(req.plan),amount:Number(req.price)||0,
    email:req.email||"",requestId:req.id,invoiceNo:invoiceNo});});})
 .then(function(){
  try{var orders=JSON.parse(localStorage.getItem("netpro_pending_orders")||"[]")
   .map(function(o){return o.id===req.id?Object.assign({},o,{status:"confirmed"}):o;});
   localStorage.setItem("netpro_pending_orders",JSON.stringify(orders));}catch(e){}
  try{cloud().notify({toUid:req.tenantId,title:"تأكد الدفع وفُعّلت باقتك ✅",
   body:"فُعّلت باقة "+planAr(req.plan)+" حتى "+fmtDateOnly(new Date(endMs).toISOString())+
   ". فاتورتك "+invoiceNo+" في حسابك: اشتراكاتي وفواتيري."}).catch(function(){});}catch(e){}
  return{invoiceNo:invoiceNo,endsAt:new Date(endMs).toISOString()};})
 .catch(function(e){e._stage=stage;throw e;});};
// v3.28.36: admin receipt confirmation recorded only locally (finance.html
// paid invoice / confirmed local order / active-subs record) while the
// cloud request stayed pending left the subscriber on trial with an
// «أكدت التحويل» button. On admin load, activate those cloud requests.
window._reconciling={};
window.reconcileLocallyConfirmed=function(reqs){
 var confirmed={};
 try{JSON.parse(localStorage.getItem("netpro_pending_orders")||"[]")
  .forEach(function(o){if(o&&o.id&&o.status==="confirmed")confirmed[o.id]=1;});}catch(e){}
 try{JSON.parse(localStorage.getItem("netpro_active_subscriptions")||"[]")
  .forEach(function(o){if(o&&o.orderId)confirmed[o.orderId]=1;});}catch(e){}
 try{var fin=JSON.parse(localStorage.getItem("netpro_zatca_finance_v2")||"{}");
  (fin.invoices||[]).forEach(function(i){
   if(i&&i.status==="paid"&&(i.portalOrderId||i.id))confirmed[i.portalOrderId||i.id]=1;});}catch(e){}
 var todo=(reqs||[]).filter(function(r){return r&&confirmed[r.id]&&
  (r.status==="pending"||r.status==="pending_payment")&&r.tenantId&&r.plan&&
  !window._reconciling[r.id];});
 if(!todo.length)return Promise.resolve(0);
 return Promise.all(todo.map(function(r){
  window._reconciling[r.id]=1;
  return activatePaidRequest(r).then(function(){r.status="approved";return 1;})
   .catch(function(e){delete window._reconciling[r.id];
    toast("تعذر تفعيل باقة أكّدتَ استلامها محليًا عند خطوة «"+(e._stage||"التفعيل")+"»: "+
     cloud().errAr(e)+" الخطوة التالية: اضغط «اعتماد وتفعيل» بجانب الطلب في الإدارة المالية.");
    return 0;});}))
  .then(function(ns){return ns.reduce(function(a,b){return a+b;},0);});};
window.approveWithNewRequest=async function(id){
 var old=(window._adminData&&window._adminData.reqs||[]).filter(function(r){return r.id===id;})[0];
 if(!old||old.status!=="rejected"){toast("هذا المسار للطلبات الملغاة فقط");return;}
 if(!old.tenantId||!old.plan){toast("تعذر إنشاء طلب جديد: بيانات الطلب الملغي ناقصة (لا مشترك أو لا باقة)");return;}
 if(!await netproConfirm("اعتماد بطلب جديد",
  "أكّد المشترك "+(old.customerName||old.email||"")+" بعد الإلغاء؟ الفاتورة الملغاة "+(old.invoiceNo||"")+" لن تُعاد تفعيلها ولن تُعدّل وستبقى موسومة «ملغاة». سيُنشأ طلب وفاتورة جديدان برقم جديد بنفس الباقة "+planAr(old.plan)+" والمبلغ "+fmtPrice(Number(old.price)||0)+" ر.س ووسيلة الدفع "+(old.paymentProvider||"المختارة")+"، مرتبطين بالملغي كمرجع، ثم يُعتمد فورًا فيُفعّل الاشتراك ويُسجل الإيراد مرة واحدة. تحقق من وصول المبلغ في حسابك/محفظتك أولًا.",
  "إنشاء طلب جديد واعتماده"))return;
 var invoiceNo="NP-"+new Date().getFullYear()+"-"+Date.now().toString(36).toUpperCase();
 var fresh={tenantId:old.tenantId,email:old.email||"",customerName:old.customerName||"",
  phone:old.phone||"",plan:old.plan,billingPeriod:old.billingPeriod||"monthly",
  basePrice:old.basePrice!=null?old.basePrice:old.price,discountAmount:old.discountAmount||0,
  price:old.price,kind:old.kind||"new",creditAmount:old.creditAmount||0,
  remainingDays:old.remainingDays||0,previousPlan:old.previousPlan||null,
  coupon:old.coupon||null,paymentMethod:old.paymentMethod||null,
  paymentProvider:old.paymentProvider||null,paymentAccountId:old.paymentAccountId||null,
  transferRef:old.transferRef||"",invoiceNo:invoiceNo,
  vatAmount:old.vatAmount||0,taxNumber:old.taxNumber||null,
  status:"pending_payment",transferConfirmedAt:new Date().toISOString(),
  linkedCancelledRequestId:old.id,linkedCancelledInvoiceNo:old.invoiceNo||"",
  autoRenew:false};
 try{
  var newId=await cloud().createRequest(fresh);
  fresh.id=newId;
  var r=await activatePaidRequest(fresh);
  toast("أُنشئ طلب وفاتورة جديدان "+r.invoiceNo+" واعتُمدا وفُعّلت الباقة وسُجل الإيراد مرة واحدة؛ الفاتورة الملغاة "+(old.invoiceNo||"")+" باقية موسومة ملغاة");
  return loadAdmin();
 }catch(e){toast("تعذر الاعتماد بطلب جديد عند خطوة «"+(e._stage||"إنشاء الطلب الجديد")+"»: "+cloud().errAr(e));}};
window.decideRequest=async function(id,approve){
 var req=(window._adminData&&window._adminData.reqs||[]).filter(function(r){return r.id===id;})[0];if(!req)return;
 if(approve&&(!req.tenantId||!req.plan)){toast("تعذر الاعتماد: بيانات الطلب ناقصة (لا مشترك أو لا باقة)؛ أبلغ الدعم داخل المنصة");return;}
 if(!await netproConfirm(approve?"اعتماد سداد":"رفض وإلغاء طلب",
   approve?"اعتماد سداد المشترك "+(req.customerName||req.email||"")+" لباقة "+planAr(req.plan)+" ("+(req.billingPeriod==="annual"?"سنوي":req.billingPeriod==="weekly"?"أسبوعي":"شهري")+") بمبلغ "+fmtPrice(Number(req.price)||0)+" ر.س عبر "+(req.paymentProvider||"وسيلة الدفع المختارة")+"؟ "+(npText(req.transferRef,"")?"مرجع التحويل: "+req.transferRef+". ":"لم يُدخل المشترك مرجع التحويل (اختياري) ولا يمنع الاعتماد. ")+"تحقق من وصول المبلغ في حسابك/محفظتك أولًا، ولا تعتمد إلا بعد الاستلام فعليًا؛ عند الاعتماد تُفعّل الباقة ويُسجل الإيراد وتُصدر الفاتورة."
          :"رفض طلب "+(req.email||"")+"؟ ستُوسم فاتورته "+(req.invoiceNo||"")+" بأنها «ملغاة» بختم واضح وسبب وتاريخ، ولن تُحذف ولن تُحتسب إيرادًا ولا يمكن إعادة تفعيلها؛ أي طلب جديد بفاتورة جديدة برقم جديد.",
   approve?"اعتماد وتفعيل":"رفض ووسم الفاتورة ملغاة",!approve))return;
 if(approve){
  return activatePaidRequest(req)
   .then(function(r){toast("اعتُمد السداد وفُعّلت باقة "+planAr(req.plan)+" للمشترك وسُجل الإيراد والفاتورة "+r.invoiceNo+" فعليًا");return loadAdmin();})
   .catch(function(e){toast("تعذر التنفيذ عند خطوة «"+(e._stage||"الاعتماد")+"»: "+cloud().errAr(e));});
 }
 // v3.28.31 Hussein rule: cancelling an order stamps its invoice
 // «ملغاة» forever — never deleted, never revenue, never reactivated.
 cloud().updateRequest(id,{status:"rejected",decidedAt:new Date().toISOString(),
   invoiceStatus:"cancelled",cancelledAt:new Date().toISOString(),
   cancelReason:"رفض/إلغاء من الإدارة قبل اعتماد السداد",cancelledBy:"Administrator"})
  .then(function(){
   try{var orders=JSON.parse(localStorage.getItem("netpro_pending_orders")||"[]")
    .map(function(o){return o.id===id?Object.assign({},o,{status:"rejected"}):o;});
    localStorage.setItem("netpro_pending_orders",JSON.stringify(orders));}catch(e){}
   try{cloud().notify({toUid:req.tenantId,title:"أُلغي طلبك ووُسمت فاتورته ملغاة",
    body:"فاتورة "+(req.invoiceNo||"")+" ملغاة ولا تصلح للإثبات؛ أنشئ طلبًا جديدًا بفاتورة جديدة إن رغبت."}).catch(function(){});}catch(e){}
   toast("رُفض الطلب ووُسمت فاتورته «ملغاة» دون حذف");return loadAdmin();})
  .catch(function(e){toast("تعذر رفض الطلب: "+cloud().errAr(e));});};
window.addExpense=function(){
 var t=$("expTitle").value.trim(),a=Number($("expAmount").value);
 if(!t||!(a>0)){toast("أكمل بند المصروف ومبلغًا أكبر من صفر");return;}
 cloud().addLedger({type:"expense",title:t,amount:a})
 .then(function(){toast("سُجل المصروف فعليًا");return loadAdmin();})
 .catch(function(e){toast("تعذر تسجيل المصروف: "+cloud().errAr(e));});};
window.exportFinanceCsv=function(){
 var d=window._adminData||{reqs:[],ledger:[]};
 var rows=[["النوع","المشترك/البند","الباقة","المبلغ ر.س","الحالة"]];
 (d.reqs||[]).forEach(function(r){rows.push(["طلب اشتراك",r.email||"",planAr(r.plan),r.price||0,r.status||""]);});
 (d.ledger||[]).forEach(function(e){rows.push([e.type==="expense"?"مصروف":"إيراد",e.title||e.email||"","",e.amount||0,""]);});
 var csv="\ufeff"+rows.map(function(r){return r.map(csvCell).join(",");}).join("\n");
 var u=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
 var a=document.createElement("a");a.href=u;
 a.download="netpro-finance.csv";a.click();setTimeout(function(){URL.revokeObjectURL(u);},1000);toast("نُزّل التقرير المالي");};
injectTicketsTab();

 // Saudi finance settings: VAT by valid tax number, IBAN + 2 wallets
 (function(){var host=document.getElementById("s12");if(!host||document.getElementById("finSettings"))return;
  var saved={};try{saved=JSON.parse(localStorage.getItem("netpro-finance")||"{}")}catch(e){}
  var div=document.createElement("div");div.id="finSettings";
  div.className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm mt-4";
  div.innerHTML="<h3 class='text-lg font-bold mb-2'>إعدادات مالية سعودية — ضريبة ودفع</h3>"+
   "<p class='text-sm text-slate-500 mb-4'>الرقم الضريبي فارغ = لا ضريبة إطلاقًا. رقم صحيح 15 رقمًا يبدأ وينتهي بـ3 = ضريبة قيمة مضافة 15% إجبارية، وسعر الاشتراك شاملها وتُستخرج منه في الفاتورة الضريبية المبسطة. الدفع تحويل بنكي أو محفظة رقمية برقم الجوال، والتفعيل باعتماد Administrator بعد الاستلام فقط. لا بيع ولا قبض قبل الحسم النظامي.</p>"+
   "<div class='grid grid-cols-1 sm:grid-cols-2 gap-3'>"+
   "<label class='text-sm font-bold'>الرقم الضريبي (اختياري)<input id='finTax' dir='ltr' maxlength='15' value='"+esc(saved.tax||"")+"' placeholder='3xxxxxxxxxxxxx3' class='mt-1 w-full px-3 py-2 rounded-lg border'></label>"+
   "<label class='text-sm font-bold'>آيبان التحويل البنكي<input id='finIban' dir='ltr' value='"+esc(saved.iban||"")+"' placeholder='SA…' class='mt-1 w-full px-3 py-2 rounded-lg border'></label>"+
   "<label class='text-sm font-bold'>محفظة رقمية 1 (اسمها + رقم الجوال)<input id='finW1' value='"+esc(saved.w1||"")+"' placeholder='مثال: برق 05xxxxxxxx' class='mt-1 w-full px-3 py-2 rounded-lg border'></label>"+
   "<label class='text-sm font-bold'>محفظة رقمية 2 (اسمها + رقم الجوال)<input id='finW2' value='"+esc(saved.w2||"")+"' placeholder='مثال: STC Pay 05xxxxxxxx' class='mt-1 w-full px-3 py-2 rounded-lg border'></label>"+
   "<label class='text-sm font-bold'>السجل التجاري (اختياري)<input id='finCr' dir='ltr' value='"+esc(saved.cr||"")+"' placeholder='10 أرقام' class='mt-1 w-full px-3 py-2 rounded-lg border'></label>"+
   "<label class='text-sm font-bold'>العنوان الوطني (اختياري)<input id='finAddress' value='"+esc(saved.address||"")+"' placeholder='المدينة — الحي — الشارع' class='mt-1 w-full px-3 py-2 rounded-lg border'></label></div>"+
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
   var prev={};try{prev=JSON.parse(localStorage.getItem("netpro-finance")||"{}")}catch(e){}
   localStorage.setItem("netpro-finance",JSON.stringify(Object.assign(prev,{tax:tax,iban:iban,w1:$("finW1").value.trim(),w2:$("finW2").value.trim(),cr:$("finCr")?$("finCr").value.trim():"",address:$("finAddress")?$("finAddress").value.trim():""})));
   toast("حُفظت الإعدادات المالية");preview();};
 })();
 /* auth listener registered at load below */
 // wifi save button wiring without changing design
 var qrBtn=document.querySelector("button[onclick='generateQR()']");
 if(qrBtn){var b=document.createElement("button");b.type="button";b.textContent="حفظ أسماء الشبكات على المودم";
  b.className=qrBtn.className;b.onclick=saveWifiNames;qrBtn.parentNode.insertBefore(b,qrBtn);}
});

// Register auth listener immediately (not at end of DOMContentLoaded):
// session restore decides role/greeting; a transient null while a user
// exists must not log the user out or reset the greeting to guest.
try{var _firstAuth=true;cloud().onAuth(function(u){
 if(!u&&cloud().currentUser())return;
 window._authResolved=true;applyRole(u,_firstAuth);_firstAuth=false;if(u)loadAccount(u);});}
catch(e){window._authResolved=true;applyRole(null);}

// Robust admin tabs: panel directly under the tab bar, only its content
// visible, ads only with overview, scroll to it. Overrides inline version
// so stale panel placement (appended after ads) can never recur.
window.showAdminTab=function(tabId,btn){
 var bar=$("adminTabBar"),panel=$(tabId);if(!panel)return;
 if(bar&&panel.parentNode!==bar.parentNode)bar.parentNode.insertBefore(panel,bar.nextSibling);
 else if(bar&&panel.previousElementSibling!==bar)bar.parentNode.insertBefore(panel,bar.nextSibling);
 document.querySelectorAll(".admin-tab").forEach(function(t){
  var on=t===panel;t.classList.toggle("hidden",!on);t.style.display=on?"":"none";});
 var ads=$("adminAds");
 if(ads){var showAds=tabId==="tab-overview";ads.classList.toggle("hidden",!showAds);ads.style.display=showAds?"":"none";
  if(showAds&&panel.nextElementSibling!==ads)panel.parentNode.insertBefore(ads,panel.nextSibling);}
 document.querySelectorAll(".admin-tab-btn").forEach(function(b){
  b.classList.remove("bg-brand-700","text-white");
  b.classList.add("text-slate-600","dark:text-slate-300");});
 if(btn){btn.classList.remove("text-slate-600","dark:text-slate-300");btn.classList.add("bg-brand-700","text-white");}
 if(tabId==="tab-subscribers"){injectSubscriberManager();
  if(window._adminData)renderSubscriberManager();
  else loadAdmin().catch(function(){});}
 if(tabId==="tab-tickets"){injectTicketsTab();
  try{cloud().allTickets().then(function(t){renderTickets(t);})
   .catch(function(e){var h=$("ticketsList");if(h)h.innerHTML="<p class='text-sm font-bold text-red-600'>تعذر جلب تذاكر الدعم: "+esc(cloud().errAr(e))+" اضغط تحديث التذاكر.</p>";});}catch(e){}}
 panel.style.scrollMarginTop="90px";panel.style.transition="box-shadow .4s";
 panel.style.boxShadow="0 0 0 3px rgba(14,165,233,.55)";
 setTimeout(function(){panel.style.boxShadow="";},1400);
 requestAnimationFrame(function(){panel.scrollIntoView({behavior:"smooth",block:"start"});});
};

// ===== v3.28.11: plan operations governance =====
var PLAN_RANK={trial:0,basic:1,silver:2,vip:3};
window.subState=function(sub){
 if(!sub)return {kind:"guest"};
 if(sub.blocked===true||sub.status==="blocked")return {kind:"blocked"};
 var now=Date.now();
 var endD=parseDateValue(sub.status==="trial"?sub.trialEndsAt:(sub.endsAt||sub.expiresAt));
 var end=endD?endD.getTime():null;
 if(sub.status==="trial"&&end&&now<end)return {kind:"trial",end:end,daysLeft:Math.ceil((end-now)/864e5)};
 if(sub.plan&&sub.plan!=="trial"&&end&&now<end)return {kind:"active",end:end,daysLeft:Math.ceil((end-now)/864e5)};
 if(end&&now>=end&&now<end+3*864e5)return {kind:"grace",end:end,graceDaysLeft:Math.ceil((end+3*864e5-now)/864e5)};
 if(end||sub.status==="expired"||sub.status==="trial")return {kind:"expired",end:end};
 return {kind:"guest"};};
window.planChoiceVerdict=function(sub,plan){
 var st=subState(sub);
 if(st.kind==="blocked")return {allowed:false,reason:"حسابك محظور من الإدارة؛ تواصل مع الدعم داخل المنصة لمعرفة السبب وفك الحظر."};
 if(st.kind!=="active")return {allowed:true}; // trial/grace/expired/guest: any plan
 var cur=PLAN_RANK[sub.plan]||0,want=PLAN_RANK[plan]||0;
 if(want<cur)return {allowed:false,reason:"لا يمكن النزول إلى باقة أقل أثناء سريان اشتراكك في "+planAr(sub.plan)+"؛ يمكنك تجديد باقتك الحالية أو الترقية لأعلى فقط، وبعد انتهاء الاشتراك تختار أي باقة."};
 return {allowed:true,kind:want===cur?"renew":"upgrade"};};
window.applyPlanRules=function(){
 var sub=window._mySub||null,st=subState(sub),admin=currentRole==="admin";
 ["basic","silver","vip"].forEach(function(id){
  var btn=document.querySelector("[data-choose-plan='"+id+"']");if(!btn)return;
  var note=btn.parentNode.querySelector("[data-plan-rule-note]");
  if(!note){note=document.createElement("p");note.dataset.planRuleNote="1";
   note.className="text-xs font-bold text-center mt-2";btn.parentNode.appendChild(note);}
  btn.disabled=false;btn.classList.remove("opacity-50","cursor-not-allowed");note.textContent="";
  if(admin||!sub)return;
  var v=planChoiceVerdict(sub,id);
  if(!v.allowed){btn.disabled=true;btn.classList.add("opacity-50","cursor-not-allowed");
   btn.textContent="غير متاحة أثناء اشتراكك";
   note.className="text-xs font-bold text-center mt-2 text-red-600";
   note.textContent="لا نزول لباقة أقل أثناء الاشتراك؛ جدّد باقتك أو رقِّ لأعلى.";}
  else if(st.kind==="active"&&sub.plan===id){btn.textContent="تجديد باقتي الحالية";
   note.className="text-xs font-bold text-center mt-2 text-emerald-600";note.textContent="باقتك الحالية — التجديد يمدد مدتها.";}
  else if(st.kind==="active"){btn.textContent="الترقية إلى "+planAr(id);}});
 var s6=$("s6");if(!s6)return;
 var banner=$("planStateBanner");
 if(!banner){banner=document.createElement("div");banner.id="planStateBanner";
  s6.insertBefore(banner,s6.firstChild);}
 var msg="",cls="rounded-xl p-4 font-bold text-sm text-center ";
 if(!admin&&sub){
  if(st.kind==="active"&&(st.daysLeft===7||st.daysLeft===3||st.daysLeft===1||st.daysLeft<=7))
   msg="⏰ تنبيه: اشتراكك في "+planAr(sub.plan)+" ينتهي بعد "+st.daysLeft+" يوم؛ جدّد باقتك أو رقِّها قبل الانتهاء حتى لا تتوقف الميزات المدفوعة.";
  else if(st.kind==="trial"&&st.daysLeft<=7)
   msg="⏰ تجربتك المجانية تنتهي بعد "+st.daysLeft+" يوم؛ اختر باقة للاستمرار بالميزات المدفوعة.";
  else if(st.kind==="grace")
   msg="انتهى اشتراكك؛ أنت في فترة سماح قراءة فقط ("+st.graceDaysLeft+" يوم) دون تحكم بالميزات المدفوعة، وبياناتك محفوظة. جدّد أو اختر أي باقة لاستعادة التحكم.";
  else if(st.kind==="expired")
   msg="انتهى اشتراكك؛ رجع حسابك عاديًا مثل الزائر بالخدمات المجانية فقط دون أي ميزات مدفوعة، وبياناتك وحسابك محفوظة. اختر أي باقة للتجديد.";
  else if(st.kind==="blocked")
   msg="حسابك محظور من الإدارة؛ توقفت الميزات المدفوعة وخدمات التحكم، وبياناتك محفوظة. تواصل مع الدعم داخل المنصة.";
 }
 banner.className=msg?cls+((st.kind==="expired"||st.kind==="blocked")?"bg-red-100 text-red-800":st.kind==="grace"?"bg-amber-100 text-amber-800":"bg-sky-100 text-sky-800"):"hidden";
 banner.textContent=msg;
 var g=$("userGreeting");
 if(g&&sub&&!admin&&st.kind==="blocked")
  g.textContent="مرحبًا: "+(sub.name||"مشترك")+" — حسابك محظور، تواصل مع الدعم";
 else if(g&&sub&&!admin&&(st.kind==="expired"||st.kind==="grace"))
  g.textContent="مرحبًا: "+(sub.name||"مشترك")+" — اشتراكك منتهٍ (خدمات مجانية فقط)";
 if(window.renderAllServices)renderAllServices();
 if(window.applyServiceLocks)applyServiceLocks();
 if(window.renderPlanBadge)renderPlanBadge();
};
document.addEventListener("DOMContentLoaded",function(){setTimeout(function(){if(window.applyPlanRules)applyPlanRules();},600);});

// ===== v3.28.11: renewal from previous expiry + upgrade prorated credit =====
window.planBillingCalc=function(sub,plan,period,priceAfterCoupon){
 var days=period==="annual"?365:period==="weekly"?7:30;
 var now=Date.now(),st=subState(sub);
 var prevEndD=sub?parseDateValue(sub.endsAt||sub.expiresAt):null;
 var prevEnd=prevEndD?prevEndD.getTime():null;
 if(st.kind==="active"&&sub.plan===plan&&prevEnd&&prevEnd>now){
  return {kind:"renew",credit:0,remainingDays:Math.ceil((prevEnd-now)/864e5),
   previousEndsAt:new Date(prevEnd).toISOString(),
   startsAt:new Date(prevEnd).toISOString(),
   endsAt:new Date(prevEnd+days*864e5).toISOString(),finalPrice:priceAfterCoupon};}
 if(st.kind==="active"&&prevEnd&&prevEnd>now&&(PLAN_RANK[plan]||0)>(PLAN_RANK[sub.plan]||0)){
  var remaining=Math.ceil((prevEnd-now)/864e5);
  var curMonthly=(planSettings.plans[sub.plan]||{}).monthly||0;
  var credit=Math.round(Math.min(priceAfterCoupon,remaining*curMonthly/30)*100)/100;
  return {kind:"upgrade",credit:credit,remainingDays:remaining,
   previousEndsAt:new Date(prevEnd).toISOString(),
   startsAt:new Date(now).toISOString(),
   endsAt:new Date(now+days*864e5).toISOString(),
   finalPrice:Math.round((priceAfterCoupon-credit)*100)/100};}
 return {kind:"new",credit:0,remainingDays:0,previousEndsAt:prevEnd?new Date(prevEnd).toISOString():null,
  startsAt:new Date(now).toISOString(),endsAt:new Date(now+days*864e5).toISOString(),finalPrice:priceAfterCoupon};};

// ===== v3.28.12: order form + coupon + simplified tax invoice =====
// Root cause of NP-DB-01 on upgrade: request was sent with status
// "pending_payment" while deployed Firestore rules only accept "pending"
// for subscriptionRequests create. Client now sends "pending" (rules file
// also accepts both for the next rules deploy).
window._finPublic=null;
function finPublic(){var local={};try{local=JSON.parse(localStorage.getItem("netpro-finance")||"{}")}catch(e){}
 Object.keys(local).forEach(function(k){if(local[k]===""||local[k]==null)delete local[k];});
 return Object.assign({},window._finPublic||{},local);}
function loadFinPublic(){try{return cloud().getPricing().then(function(p){
 if(p&&p.finance){window._finPublic=p.finance;}}).catch(function(){});}catch(e){return Promise.resolve();}}
document.addEventListener("DOMContentLoaded",function(){setTimeout(loadFinPublic,800);setTimeout(function(){syncPlanSettingsFromCloud();},900);
 // publish finance settings (seller/tax/payment) to public pricing doc on save
 var iv=setInterval(function(){var b=$("finSave");if(!b)return;clearInterval(iv);
  if(!$("finName")){var lab=document.createElement("label");
   lab.className="text-sm font-bold block mt-3";lab.innerHTML="اسم المنشأة (يظهر في الفاتورة)"+
   "<input id='finName' value='"+esc(finPublic().name||"")+"' placeholder='اسم المنشأة' class='mt-1 w-full px-3 py-2 rounded-lg border'>";
   b.parentNode.insertBefore(lab,b);}
  var orig=b.onclick;b.onclick=function(){if(orig)orig();
   var data={name:($("finName")?$("finName").value.trim():""),tax:$("finTax").value.trim(),
    iban:$("finIban").value.replace(/\s/g,"").toUpperCase(),w1:$("finW1").value.trim(),w2:$("finW2").value.trim(),
    cr:$("finCr")?$("finCr").value.trim():"",address:$("finAddress")?$("finAddress").value.trim():""};
   try{var cur=JSON.parse(localStorage.getItem("netpro-finance")||"{}");
    localStorage.setItem("netpro-finance",JSON.stringify(Object.assign(cur,data)));}catch(e){}
   window._finPublic=Object.assign({},window._finPublic||{},data);
   try{cloud().getPricing().then(function(p){var doc=p||{};delete doc.id;
     // Preserve published payment accounts; saving seller/tax settings
     // must never wipe finance.accounts from the public pricing doc.
     doc.finance=Object.assign({},doc.finance||{},data);return cloud().savePricing(doc);})
    .then(function(){toast("نُشرت بيانات الدفع والفاتورة للمشتركين فعليًا");})
    .catch(function(e){toast("حُفظت محليًا؛ تعذر النشر للمشتركين: "+cloud().errAr(e));});}catch(e){}};},700);});
function vatSplit2(total){var tax=finPublic().tax||"";
 if(!/^3\d{13}3$/.test(tax))return{base:Math.round(total*100)/100,vat:0,tax:""};
 var base=Math.round(total/1.15*100)/100;
 return{base:base,vat:Math.round((total-base)*100)/100,tax:tax};}
function tlvQrBase64(seller,tax,total,vat){
 function field(tag,val){var bytes=new TextEncoder().encode(String(val));
  var out=new Uint8Array(2+bytes.length);out[0]=tag;out[1]=bytes.length;out.set(bytes,2);return out;}
 var parts=[field(1,seller),field(2,tax),field(3,new Date().toISOString()),
  field(4,Number(total).toFixed(2)),field(5,Number(vat).toFixed(2))];
 var len=parts.reduce(function(a,p){return a+p.length},0),all=new Uint8Array(len),o=0;
 parts.forEach(function(p){all.set(p,o);o+=p.length;});
 var bin="";all.forEach(function(b){bin+=String.fromCharCode(b);});return btoa(bin);}
function qrSvg(payload){if(!(window.NetProCore&&NetProCore.qrMatrix))return "";
 var m=NetProCore.qrMatrix(payload),n=m.length,cell=100/n,rects="";
 m.forEach(function(row,y){row.forEach(function(v,x){if(v)rects+="<rect x='"+(x*cell)+"' y='"+(y*cell)+"' width='"+cell+"' height='"+cell+"'/>";});});
 return "<svg viewBox='0 0 100 100' width='140' height='140'><rect width='100' height='100' fill='white'/><g fill='#0f172a'>"+rects+"</g></svg>";}
window.invoiceHtml=function(inv){
 // Adapted from archived Hisn invoice card design (white card, header rows,
 // items table, totals box, centered QR, pending/cancelled banners),
 // with NetPro tax rule: valid tax number = 15% included and extracted,
 // empty = no tax at all. No ZATCA approval claimed.
 var fin=finPublic(),seller=inv.seller||fin.name||"NetPro",v=vatSplit2(inv.total);
 var tax=v.tax,total=Number(inv.total)||0;
 var cancelled=inv.status==="rejected"||inv.status==="refunded"||inv.status==="void";
 var pending=!cancelled&&(inv.status==="pending"||inv.status==="pending_payment");
 var qr=tax&&!cancelled?qrSvg(tlvQrBase64(seller,tax,total,v.vat)):"";
 var itemRows="<tr style='border-top:1px solid #e2e8f0'><td style='padding:8px;font-weight:700'>اشتراك "+
  esc(inv.planName)+" ("+esc(inv.periodAr)+")</td><td style='padding:8px'>"+fmtPrice(inv.basePrice)+" ر.س</td>"+
  "<td style='padding:8px'>"+fmtPrice(v.vat)+" ر.س"+(tax?" (15%)":"")+"</td>"+
  "<td style='padding:8px;font-weight:700"+(cancelled?";color:#e11d48;text-decoration:line-through":"")+"'>"+
  (cancelled?"−":"")+fmtPrice(total)+" ر.س</td></tr>";
 if(inv.discountAmount>0)itemRows+="<tr style='border-top:1px solid #e2e8f0'><td style='padding:8px'>خصم كود "+
  esc(inv.coupon||"")+"</td><td style='padding:8px'></td><td style='padding:8px'></td><td style='padding:8px;color:#059669;font-weight:700'>−"+
  fmtPrice(inv.discountAmount)+" ر.س</td></tr>";
 if(inv.creditAmount>0)itemRows+="<tr style='border-top:1px solid #e2e8f0'><td style='padding:8px'>فرق أيام متبقية من الباقة السابقة ("+
  (inv.remainingDays||0)+" يوم)</td><td style='padding:8px'></td><td style='padding:8px'></td><td style='padding:8px;color:#059669;font-weight:700'>−"+
  fmtPrice(inv.creditAmount)+" ر.س</td></tr>";
 var headRow=function(k,val){return "<div style='display:flex;justify-content:space-between;gap:12px'><span>"+k+"</span><strong>"+val+"</strong></div>";};
 return "<div dir='rtl' style='position:relative;font-family:Tahoma,Arial,sans-serif;color:#0f172a;background:#fff;max-width:560px;margin:auto;padding:24px;border:1px solid #cbd5e1;border-radius:16px;box-shadow:0 20px 40px rgba(15,23,42,.15)'>"+
 (cancelled?"<div style='position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none'><span style='color:rgba(225,29,72,.25);font-weight:900;font-size:44px;transform:rotate(-24deg);border:8px solid rgba(225,29,72,.25);border-radius:24px;padding:8px 24px'>ملغية — مرتجعة</span></div>":"")+
 "<div style='border-bottom:1px solid #e2e8f0;padding-bottom:12px'>"+
 "<h2 style='margin:0;font-size:18px'>"+(tax?"فاتورة ضريبية مبسطة":"إيصال اشتراك إلكتروني (الضريبة غير مفعّلة)")+(cancelled?" — ⛔ ملغية":"")+"</h2>"+
 "<p style='margin:4px 0;color:#64748b;font-size:12px'>"+(tax?"فاتورة ضريبية مبسطة برقم ضريبي ورمز QR":"إيصال اشتراك دون ضريبة قيمة مضافة")+"</p></div>"+
 (cancelled?"<div style='background:#e11d48;color:#fff;border-radius:12px;padding:12px;text-align:center;font-weight:900;margin-top:12px'>⛔ فاتورة ملغاة — لا تصلح للإثبات أو الاستخدام ولا تُحتسب إيرادًا"+
  (inv.cancelReason?"<br><span style='font-size:12px'>السبب: "+esc(inv.cancelReason)+"</span>":"")+
  (inv.cancelledAt?"<br><span style='font-size:12px'>تاريخ الإلغاء: "+esc(fmtDateOnly(inv.cancelledAt))+"</span>":"")+
  (inv.cancelledBy?"<br><span style='font-size:12px'>ألغاها: "+esc(inv.cancelledBy)+"</span>":"")+"</div>":"")+
 (pending?"<div style='background:#fef3c7;color:#92400e;border:1px solid #fcd34d;border-radius:12px;padding:12px;text-align:center;font-weight:900;margin-top:12px'>⏳ طلبك قيد المراجعة — سيتم التفعيل خلال 24 ساعة حداً أقصى بعد تأكيد التحويل</div>":"")+
 "<div style='font-size:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin-top:12px;display:grid;gap:4px'>"+
 headRow("اسم المنشأة:",esc(seller))+
 headRow("الرقم الضريبي:",tax?"<span dir='ltr'>"+esc(tax)+"</span>":"غير مفعّل حالياً")+
 (fin.cr?headRow("السجل التجاري:","<span dir='ltr'>"+esc(fin.cr)+"</span>"):"")+
 (fin.address?headRow("العنوان الوطني:",esc(fin.address)):"")+
 headRow("رقم الفاتورة والتاريخ:","<span dir='ltr'>"+esc(inv.invoiceNo)+"</span> • "+esc(fmtDateOnly(inv.issuedAt||new Date())))+
 headRow("العميل:",esc(inv.customerName||inv.email||"--"))+
 (inv.email?headRow("البريد الإلكتروني:","<span dir='ltr'>"+esc(inv.email)+"</span>"):"")+
 (inv.paymentProvider?headRow("وسيلة الدفع المختارة:",esc(inv.paymentProvider)):"")+
 headRow("حالة الفاتورة:",cancelled?"⛔ ملغية — مرتجعة":pending?"⏳ قيد المراجعة":"فاعلة — معتمدة")+
 "</div>"+
 "<table style='width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;margin-top:12px;font-size:12px;text-align:right'>"+
 "<thead style='background:#f1f5f9;color:#334155'><tr><th style='padding:8px'>البند / الخدمة</th><th style='padding:8px'>قبل الضريبة</th><th style='padding:8px'>الضريبة</th><th style='padding:8px'>الإجمالي</th></tr></thead>"+
 "<tbody>"+itemRows+"</tbody></table>"+
 "<div style='font-size:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin-top:12px;display:grid;gap:6px'>"+
 headRow("الإجمالي قبل الضريبة:",fmtPrice(v.base)+" ر.س")+
 headRow("ضريبة القيمة المضافة ("+(tax?"15% مستخرجة من السعر الشامل":"غير مفعّلة")+"): ",fmtPrice(v.vat)+" ر.س")+
 "<div style='display:flex;justify-content:space-between;border-top:1px solid #e2e8f0;padding-top:6px;font-size:14px'><strong>"+
 (cancelled?"الإجمالي المرتجع — ملغي ولا يُحتسب إيراداً":"الإجمالي المستحق")+"</strong><strong style='color:"+(cancelled?"#e11d48":"#047857")+"'>"+
 (cancelled?"−":"")+fmtPrice(total)+" ر.س</strong></div></div>"+
 (qr?"<div style='text-align:center;margin-top:12px;border-top:1px solid #e2e8f0;padding-top:12px'>"+qr+
   "<p style='font-size:11px;color:#64748b;margin:4px 0'>رمز QR للفاتورة الضريبية المبسطة</p></div>"
  :"<p style='font-size:11px;color:#64748b;text-align:center;margin-top:12px'>رقم الفاتورة للمراجعة: <span dir='ltr'>"+esc(inv.invoiceNo)+"</span></p>")+
 "<p style='font-size:11px;color:#64748b;margin-top:8px'>التفعيل بعد تأكيد التحويل واعتماد الإدارة. صادرة من نظام NetPro دون ادعاء اعتماد هيئة الزكاة والضريبة والجمارك.</p></div>";};
window.showInvoice=function(inv){
 var wrap=document.createElement("div");
 wrap.className="fixed inset-0 z-[9999] flex items-start justify-center overflow-y-auto bg-black/50 p-4";
 wrap.innerHTML="<div class='bg-white rounded-2xl shadow-2xl w-full max-w-2xl my-6 p-4'>"+invoiceHtml(inv)+
 "<div class='flex flex-wrap gap-3 mt-4'>"+
 "<button data-inv-print class='flex-1 px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold text-sm'>طباعة / حفظ الفاتورة PDF</button>"+
 "<button data-inv-dl class='flex-1 px-5 py-2.5 rounded-lg bg-emerald-600 text-white font-bold text-sm'>تنزيل الفاتورة</button>"+
 "<button data-inv-close class='flex-1 px-5 py-2.5 rounded-lg border font-bold text-sm'>إغلاق</button></div></div>";
 document.body.appendChild(wrap);
 wrap.querySelector("[data-inv-close]").onclick=function(){wrap.remove();};
 wrap.querySelector("[data-inv-print]").onclick=function(){
  var w=window.open("","_blank");if(!w){toast("اسمح بالنوافذ المنبثقة لطباعة الفاتورة");return;}
  w.document.write("<html><head><meta charset='utf-8'><title>فاتورة "+esc(inv.invoiceNo)+"</title></head><body>"+invoiceHtml(inv)+"</body></html>");
  w.document.close();w.focus();w.print();};
 wrap.querySelector("[data-inv-dl]").onclick=function(){
  var blob=new Blob(["<html><head><meta charset='utf-8'></head><body>"+invoiceHtml(inv)+"</body></html>"],{type:"text/html;charset=utf-8"});
  var u=URL.createObjectURL(blob);
  var a=document.createElement("a");a.href=u;
  a.download="invoice-"+inv.invoiceNo+".html";a.click();setTimeout(function(){URL.revokeObjectURL(u);},1000);toast("نُزّلت الفاتورة فعليًا");};};
window.choosePlan=async function(plan){
 if(plan==="trial"){var u0;try{u0=cloud().currentUser()}catch(e){toast(e.message);return}
  if(!u0){toast("فعّل التجربة المجانية 14 يومًا من شاشة الدخول والاشتراك");showScreenByIndex("s2",1);return}
  toast("أنت في التجربة/الخدمات المجانية؛ لا دفع ولا بطاقة");return}
 var p=planSettings.plans[plan];if(!p)return;
 var u;try{u=cloud().currentUser()}catch(e){toast(e.message);return}
 if(!u){localStorage.setItem("netpro-intended-plan",plan);
  toast("سجّل دخولك أو فعّل التجربة أولًا، ثم اختر الباقة");showScreenByIndex("s2",1);return}
 var sub=window._mySub||null;
 try{sub=await cloud().getSubscriber(u.uid)||sub;window._mySub=sub;}catch(e){}
 var verdict=planChoiceVerdict(sub,plan);
 if(!verdict.allowed){toast(verdict.reason);applyPlanRules();return;}
 await loadFinPublic();
 var period=billingPeriod,appliedCoupon=coupon;
 var wrap=document.createElement("div");
 wrap.className="fixed inset-0 z-[9999] flex items-start justify-center overflow-y-auto bg-black/50 p-4";
 var payStatus=window.paymentAccountStatus();
 function payOptionsHtml(st,selectedId){
  if(!st.options.length)return st.notice;
  var sel=selectedId||(st.options.filter(function(o){return o.isDefault;})[0]||st.options[0]).id;
  return "<p class='text-xs font-bold text-slate-500 mb-2'>اختر وسيلة الدفع التي ستحوّل إليها:</p>"+
   st.options.map(function(o){
    return "<label class='flex items-start gap-2 rounded-lg border p-3 mb-2 cursor-pointer "+
     (o.id===sel?"border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20":"border-slate-200 dark:border-slate-700")+"'>"+
     "<input type='radio' name='ord-pay' value='"+esc(o.id)+"' data-pay-provider='"+esc(o.provider)+
     "' data-pay-type='"+esc(o.type)+"' class='mt-1 accent-emerald-600'"+(o.id===sel?" checked":"")+">"+
     "<span>"+o.html+"</span></label>";}).join("");}
 wrap.innerHTML="<div class='bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl shadow-2xl w-full max-w-lg my-6 overflow-hidden'>"+
 "<div class='flex items-center justify-between px-5 py-4 bg-gradient-to-l from-brand-700 via-sky-600 to-cyan-500 text-white'>"+
 "<h3 class='font-bold'>طلب اشتراك — "+esc(p.name)+"</h3>"+
 "<button data-ord-close class='w-8 h-8 rounded-full bg-white/20 font-bold'>✕</button></div>"+
 "<div class='px-5 py-4 space-y-4 text-sm'>"+
 "<label class='block font-bold'>مدة الاشتراك<select data-ord-period class='mt-1 w-full px-3 py-2.5 rounded-lg border'>"+
 "<option value='weekly'>أسبوعي</option><option value='monthly'>شهري</option><option value='annual'>سنوي</option></select></label>"+
 "<div><label class='font-bold'>كود الخصم (للسنوي فقط)</label>"+
 "<div class='flex gap-2 mt-1'><input data-ord-coupon dir='ltr' placeholder='أدخل كود الخصم' class='flex-1 px-3 py-2.5 rounded-lg border'>"+
 "<button data-ord-apply class='px-4 py-2.5 rounded-lg bg-brand-700 text-white font-bold'>تطبيق الكود</button></div>"+
 "<p data-ord-coupon-msg class='text-xs font-bold mt-1 text-slate-500'>بلا خصم حتى تطبق كودًا صحيحًا.</p></div>"+
 "<div data-ord-summary class='rounded-xl border p-4 space-y-1 bg-slate-50 dark:bg-slate-800'></div>"+
 "<div class='rounded-xl border p-4'><strong>بيانات الدفع</strong><div data-pay-lines>"+
 payOptionsHtml(payStatus)+"</div>"+
 "<label class='block font-bold mt-3'>رقم مرجع التحويل (اختياري)<input data-ord-ref dir='ltr' placeholder='رقم عملية التحويل إن وجد — يمكنك تركه فارغًا' class='mt-1 w-full px-3 py-2.5 rounded-lg border font-normal'></label>"+
 "<span class='text-xs text-slate-500'>حوّل المبلغ إلى الوسيلة المختارة ثم اضغط «أكدت التحويل» في حسابك خلال "+paymentDeadlineHours()+" ساعة من إنشاء الطلب، وإلا رُفض الطلب تلقائيًا ووُسمت فاتورته ملغاة. وإن أردت أدخل رقم مرجع التحويل؛ تركه فارغًا لا يمنع الاعتماد. لن يُخصم شيء الآن؛ التفعيل بعد تأكيد التحويل واعتماد الإدارة.</span></div>"+
 "<p data-ord-error class='hidden font-bold text-red-600'></p></div>"+
 "<div class='flex gap-3 px-5 pb-5'>"+
 "<button data-ord-submit class='flex-1 px-5 py-2.5 rounded-lg bg-emerald-600 text-white font-bold text-sm'>إنشاء الطلب وإصدار الفاتورة</button>"+
 "<button data-ord-cancel class='flex-1 px-5 py-2.5 rounded-lg border font-bold text-sm'>إلغاء</button></div></div>";
 document.body.appendChild(wrap);
 var periodSel=wrap.querySelector("[data-ord-period]");periodSel.value=period;
 function refreshPayLines(){if(!wrap.isConnected)return;var box=wrap.querySelector("[data-pay-lines]");if(!box)return;
  var cur=wrap.querySelector("input[name='ord-pay']:checked");
  box.innerHTML=payOptionsHtml(window.paymentAccountStatus(),cur?cur.value:null);}
 function onOrdStorage(e){if(e.key==="netpro_finance_accounts"||e.key==="netpro-finance"||e.key==="netpro_zatca_finance_v2")refreshPayLines();}
 function onOrdMessage(e){if(e.origin===location.origin&&e.data&&e.data.type==="NETPRO_ACCOUNTS_UPDATED"){refreshPayLines();if(window.publishPaymentAccountsToCloud)publishPaymentAccountsToCloud();}}
 window.addEventListener("storage",onOrdStorage);
 window.addEventListener("message",onOrdMessage);
 var couponInput=wrap.querySelector("[data-ord-coupon]");
 if(appliedCoupon)couponInput.value=appliedCoupon.code||appliedCoupon.id||"";
 function compute(){
  var base=planPrice(p,period);
  var savedCoupon=coupon,savedPeriod=billingPeriod;
  coupon=appliedCoupon;billingPeriod=period;
  var d=couponDiscountFor(plan,base);
  coupon=savedCoupon;billingPeriod=savedPeriod;
  var calc=planBillingCalc(sub,plan,period,Math.round((base-d)*100)/100);
  return{base:base,d:d,calc:calc,total:calc.finalPrice};}
 function render(){
  var c=compute(),v=vatSplit2(c.total);
  var kindAr=c.calc.kind==="renew"?"تجديد باقتك الحالية — يبدأ من انتهاء باقتك السابقة "+fmtDateOnly(c.calc.startsAt):
   c.calc.kind==="upgrade"?"ترقية من "+planAr(sub.plan):"اشتراك جديد";
  wrap.querySelector("[data-ord-summary]").innerHTML=
   "<div class='flex justify-between'><span>الباقة</span><strong>"+esc(p.name)+" — "+(period==="annual"?"سنوي":period==="weekly"?"أسبوعي":"شهري")+"</strong></div>"+
   "<div class='text-xs text-slate-500'>"+esc(kindAr)+"، ينتهي "+fmtDateOnly(c.calc.endsAt)+"</div>"+
   "<div class='flex justify-between'><span>السعر الأساسي</span><span>"+fmtPrice(c.base)+" ر.س</span></div>"+
   (c.d>0?"<div class='flex justify-between text-emerald-600 font-bold'><span>خصم كود "+esc(appliedCoupon.code||appliedCoupon.id)+"</span><span>−"+fmtPrice(c.d)+" ر.س</span></div>":"")+
   (c.calc.credit>0?"<div class='flex justify-between text-emerald-600 font-bold'><span>فرق أيام متبقية ("+c.calc.remainingDays+" يوم)</span><span>−"+fmtPrice(c.calc.credit)+" ر.س</span></div>":"")+
   "<div class='flex justify-between'><span>قبل الضريبة</span><span>"+fmtPrice(v.base)+" ر.س</span></div>"+
   (v.tax?"<div class='flex justify-between'><span>ضريبة 15% مستخرجة من الشامل</span><span>"+fmtPrice(v.vat)+" ر.س</span></div>"
         :"<div class='flex justify-between text-slate-500'><span>الضريبة</span><span>لا ضريبة (لا رقم ضريبي)</span></div>")+
   "<div class='flex justify-between text-base font-black border-t pt-2'><span>المستحق النهائي</span><span>"+fmtPrice(c.total)+" ر.س</span></div>";
  return c;}
 render();
 periodSel.onchange=function(){period=periodSel.value;render();};
 wrap.querySelector("[data-ord-apply]").onclick=async function(){
  var msg=wrap.querySelector("[data-ord-coupon-msg]");
  var code=couponInput.value.trim().toUpperCase();
  if(!code){appliedCoupon=null;msg.textContent="بلا خصم كما اخترت.";render();return;}
  msg.textContent="جارٍ التحقق من الكود…";
  try{var local=planSettings.coupons.filter(function(x){return x.code===code})[0];
   var c=local||await cloud().getCoupon(code);if(c&&!c.code)c.code=c.id;
   var err=couponValidNow(c);if(err)throw new Error(err);
   var target=c.planId||c.package||"all";
   if(target!=="all"&&target!==plan)throw new Error("هذا الكود مخصص لباقة أخرى ولا يُسجل في "+p.name);
   appliedCoupon=c;
   msg.textContent=period!=="annual"?"الكود صحيح لكنه للسنوي فقط؛ بدّل المدة إلى «سنوي» ليظهر الخصم.":"طُبق كود الخصم فعليًا على السنوي.";
   msg.className="text-xs font-bold mt-1 text-emerald-600";render();}
  catch(e){appliedCoupon=null;msg.textContent="تعذر تطبيق الكود: "+e.message;
   msg.className="text-xs font-bold mt-1 text-red-600";render();}};
 function close(){window.removeEventListener("storage",onOrdStorage);window.removeEventListener("message",onOrdMessage);wrap.remove();}
 wrap.querySelector("[data-ord-close]").onclick=close;
 wrap.querySelector("[data-ord-cancel]").onclick=close;
 wrap.querySelector("[data-ord-submit]").onclick=async function(){
  var btn=this;btn.disabled=true;btn.textContent="جارٍ إنشاء الطلب…";
  var c=compute(),v=vatSplit2(c.total);
  var invoiceNo="NP-"+new Date().getFullYear()+"-"+Date.now().toString(36).toUpperCase();
  try{
   var paySel=wrap.querySelector("input[name='ord-pay']:checked");
   var id=await cloud().createRequest({tenantId:u.uid,email:u.email,
    paymentMethod:paySel?paySel.dataset.payType:null,
    paymentProvider:paySel?paySel.dataset.payProvider:null,
    paymentAccountId:paySel?paySel.value:null,
    customerName:(sub&&sub.name)||u.email,plan:plan,billingPeriod:period,
    basePrice:c.base,discountAmount:c.d,price:c.total,kind:c.calc.kind,
    creditAmount:c.calc.credit,remainingDays:c.calc.remainingDays,
    previousPlan:sub?sub.plan:null,previousEndsAt:c.calc.previousEndsAt||null,
    startsAt:c.calc.startsAt,endsAtPlanned:c.calc.endsAt,
    coupon:c.d>0?(appliedCoupon.code||appliedCoupon.id):null,
    transferRef:(wrap.querySelector('[data-ord-ref]')?wrap.querySelector('[data-ord-ref]').value.trim():''),
    paymentDeadlineAt:new Date(Date.now()+paymentDeadlineHours()*36e5).toISOString(),
    invoiceNo:invoiceNo,vatAmount:v.vat,taxNumber:v.tax||null,
    status:"pending",autoRenew:false});
   close();
   if(window.sendOrderToFinance)sendOrderToFinance({id:id,customerName:(sub&&sub.name)||u.email,phone:(sub&&(sub.phone||sub.mobile))||"",packageId:plan,packageName:p.name,amount:c.total,discountCode:c.d>0?(appliedCoupon.code||appliedCoupon.id):"",bankName:paySel?paySel.dataset.payProvider:"تحويل بنكي / محفظة رقمية",transferRef:(wrap.querySelector('[data-ord-ref]')?wrap.querySelector('[data-ord-ref]').value.trim():"")});
   toast("أُنشئ طلب اشتراكك فعليًا بانتظار تأكيد التحويل، وهذه فاتورتك");
   showInvoice({invoiceNo:invoiceNo,issuedAt:new Date(),customerName:(sub&&sub.name)||u.email,
    email:u.email,planName:p.name,periodAr:period==="annual"?"سنوي":period==="weekly"?"أسبوعي":"شهري",
    basePrice:c.base,discountAmount:c.d,coupon:c.d>0?(appliedCoupon.code||appliedCoupon.id):"",
    creditAmount:c.calc.credit,remainingDays:c.calc.remainingDays,total:c.total,status:"pending",
    paymentProvider:paySel?paySel.dataset.payProvider:null});
  }catch(e){btn.disabled=false;btn.textContent="إنشاء الطلب وإصدار الفاتورة";
   var errEl=wrap.querySelector("[data-ord-error]");
   errEl.textContent="تعذر إنشاء الطلب: "+cloud().errAr(e);errEl.classList.remove("hidden");}};};

// ===== v3.28.17: كل الخدمات صفحات مستقلة + إدارة المشتركين + إدارة المشتركين واضحة =====
var SERVICE_TARGETS={
 "ping-dns":["s1","freeToolResult","الفحص والسرعة","📡"],
 "coverage":["s1","freeToolResult","الفحص والسرعة","📶"],
 "modem-guides":["s1","freeToolResult","الفحص والسرعة","📘"],
 "speed-test":["s3","paidSpeedResult","الفحص والسرعة","🚀"],
 "speed-history":["s3","speedHistoryList","الفحص والسرعة","📈"],
 "security-check":["s3","plusSecurity","الفحص والسرعة","🛡️"],
 "coverage-map":["s3","plusCoverage","الفحص والسرعة","🗺️"],
 "device-management":["s4","devicesBody","الأجهزة والرقابة","📱"],
 "device-block":["s4","devicesBody","الأجهزة والرقابة","⛔"],
 "parental-schedule":["s4","scheduleTarget","الأجهزة والرقابة","👨‍👩‍👧‍👦"],
 "dns-sites":["s4","plusSites","الأجهزة والرقابة","🌐"],
 "screen-report":["s3","plusScreenReport","الأجهزة والرقابة","⏱️"],
 "device-groups":["s4","plusGroups","الأجهزة والرقابة","👥"],
 "device-speed-limit":["s4","plusLimits","الأجهزة والرقابة","🐢"],
 "site-time-block":["s4","plusSites","الأجهزة والرقابة","🚫"],
 "guest-qr":["s5","qrBox","الواي فاي والمودم","👋"],
 "wifi-schedule":["s4","scheduleTarget","الواي فاي والمودم","🕘"],
 "weekly-schedule":["s4","scheduleTarget","الواي فاي والمودم","🗓️"],
 "prayer-study":["s4","plusPrayer","الواي فاي والمودم","🕌"],
 "modem-reboot":["s5","plusReboot","الواي فاي والمودم","🔄"],
 "wifi-passwords":["s5","plusWifiPwd","الواي فاي والمودم","🔑"],
 "backup-restore":["s5","plusBackup","الواي فاي والمودم","💾"],
 "ready-modes":["s4","plusModes","الواي فاي والمودم","⚡"],
 "new-device-alert":["s3","plusAlerts","التنبيهات والتقارير والدعم","🔔"],
 "outage-alert":["s3","plusAlerts","التنبيهات والتقارير والدعم","📴"],
 "weekly-report":["s3","plusReport","التنبيهات والتقارير والدعم","📊"],
 "priority-support":["s3","plusPrioritySupport","التنبيهات والتقارير والدعم","🎫"],
 "remote-tech":["s3","plusRemoteTech","التنبيهات والتقارير والدعم","🧑‍🔧"]};
function servicePlans(id){
 var names={trial:"التجربة",basic:"الأساسية",silver:"الفضية",vip:"الذهبية VIP"};
 var out=["trial","basic","silver","vip"].filter(function(pid){
  return (planSettings.services[pid]||[]).indexOf(id)>=0;}).map(function(pid){return names[pid];});
 return out.length?out.join(" / "):"لا باقة حاليًا — فعّلها من توزيع الخدمات";}
// ===== v3.28.42 (Hussein): services gated by plan; ONE admin-controlled
// distribution (planSettings.services + disabledServices) drives cards,
// search, direct service pages and the service tabs. Visitor/expired keep
// only the free entry tools + modem support check; trial = basic list;
// active = own plan list; Administrator = everything. =====
var FREE_SERVICE_IDS=["ping-dns","coverage","modem-guides","speed-test"];
function requiredPlanForService(id){
 var order=["trial","basic","silver","vip"];
 for(var i=0;i<order.length;i++)
  if((planSettings.services[order[i]]||[]).indexOf(id)>=0)return order[i];
 return null;}
function currentServicePlan(){
 if(currentRole==="admin")return "admin";
 if(currentRole!=="subscriber")return "guest";
 var st=subState(window._mySub||null);
 if(st.kind==="trial")return "trial";
 if(st.kind==="active")return (window._mySub&&window._mySub.plan)||"guest";
 return st.kind; /* grace/expired/blocked/guest: free tools only */}
var UNPROVEN_SERVICE_IDS=["device-speed-limit","site-time-block"];
var UNPROVEN_SERVICE_IDS=["device-speed-limit","site-time-block"];
window.serviceAccess=function(id){
 var required=requiredPlanForService(id);
 if(currentRole!=="admin"&&UNPROVEN_SERVICE_IDS.indexOf(id)>=0)
  return {allowed:false,required:required,disabled:true,unproven:true,plan:currentServicePlan(),
   badge:"⏳ قيد الإثبات — لا تُباع بعد",
   message:"خدمة «"+serviceLabel(id)+"» حفظ قواعد فقط حتى الآن ولم يثبت تنفيذها على المودم، فلا تُفتح ضمن باقة مدفوعة حتى تثبت حيًا."};
 if(currentRole!=="admin"&&UNPROVEN_SERVICE_IDS.indexOf(id)>=0)
  return {allowed:false,required:required,disabled:true,unproven:true,plan:currentServicePlan(),
   badge:"⏳ قيد الإثبات — لا تُباع بعد",
   message:"خدمة «"+serviceLabel(id)+"» حفظ قواعد فقط حتى الآن ولم يثبت تنفيذها على المودم، فلا تُفتح ضمن باقة مدفوعة حتى تثبت حيًا."};
 var off=(planSettings.disabledServices||[]).indexOf(id)>=0;
 if(currentRole==="admin")return {allowed:true,required:required,disabled:off,plan:"admin"};
 if(off)return {allowed:false,required:required,disabled:true,plan:currentServicePlan(),
  badge:"⛔ موقوفة من الإدارة",
  message:"خدمة «"+serviceLabel(id)+"» موقوفة مؤقتًا من الإدارة؛ ستعود عند تفعيلها، وبقية خدمات باقتك تعمل كالمعتاد."};
 var plan=currentServicePlan();
 var allowed=FREE_SERVICE_IDS.indexOf(id)>=0||
  (["trial","basic","silver","vip"].indexOf(plan)>=0&&
   (planSettings.services[plan]||[]).indexOf(id)>=0);
 if(allowed)return {allowed:true,required:required,plan:plan,
  badge:FREE_SERVICE_IDS.indexOf(id)>=0&&["guest","grace","expired","blocked"].indexOf(plan)>=0?"مجانية":"متاحة في باقتك ✓"};
 var reqName=required?planAr(required):null;
 var badge=required?("🔒 تتطلب باقة "+reqName):"🔒 غير متاحة في أي باقة حاليًا";
 var message;
 if(plan==="guest")message="خدمة «"+serviceLabel(id)+"» للمشتركين"+(reqName?" وتشملها باقة "+reqName:"")+
  "؛ سجّل دخولك أو فعّل التجربة المجانية 14 يومًا، أو اختر باقة لاستخدامها فعليًا.";
 else if(plan==="grace"||plan==="expired")message="انتهى اشتراكك فتوقفت الخدمات المدفوعة ومنها «"+serviceLabel(id)+
  "»؛ بياناتك وفواتيرك محفوظة وتظهر في حسابك. جدّد أو اختر أي باقة"+(reqName?" تشملها ("+reqName+" فأعلى بحسب التوزيع)":"")+" لاستعادتها.";
 else if(plan==="blocked")message="حسابك محظور من الإدارة؛ توقفت خدمات التحكم ومنها «"+serviceLabel(id)+"». تواصل مع الدعم داخل المنصة.";
 else message="خدمة «"+serviceLabel(id)+"» ليست في باقتك الحالية ("+planAr(plan)+")"+
  (reqName?"؛ تشملها باقة "+reqName+" بحسب توزيع الإدارة. رقِّ باقتك لفتحها فورًا بعد اعتماد الدفع.":"؛ وهي غير مفعلة في أي باقة حاليًا من الإدارة.");
 return {allowed:false,required:required,plan:plan,badge:badge,message:message};};
window.guardService=function(id){
 var cur=window._currentServiceId;
 if(cur&&cur!==id&&SERVICE_CATALOG.some(function(x){return x[0]===cur}))id=cur;
 var a=serviceAccess(id);
 if(a.allowed)return true;
 toast(a.message);
 if(currentServicePlan()==="guest")showScreenByIndex("s2",1);
 else if(!a.disabled)showScreenByIndex("s6",5);
 return false;};
function lockCtaHtml(a){
 if(a.disabled)return "";
 if(a.plan==="guest")return "<button onclick=\"showScreenByIndex('s2',1)\" class='px-5 py-2.5 rounded-lg bg-emerald-600 text-white font-bold text-sm'>دخول / تجربة مجانية 14 يومًا</button>"+
  "<button onclick=\"showScreenByIndex('s6',5)\" class='px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold text-sm'>عرض الباقات والاشتراك</button>";
 if(a.plan==="blocked")return "<button onclick=\"showScreenByIndex('s7',6)\" class='px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold text-sm'>مراسلة الدعم</button>";
 return "<button onclick=\"showScreenByIndex('s6',5)\" class='px-5 py-2.5 rounded-lg bg-emerald-600 text-white font-bold text-sm'>"+
  ((a.plan==="grace"||a.plan==="expired")?"تجديد / اختيار باقة":"ترقية الباقة")+"</button>";}
// Lock overlays on the real tool cards inside tabs s3/s4/s5 (+ home free
// cards stay open). A card serving several services locks only when none
// of its services is allowed; its badge names the lowest required plan.
var SERVICE_CARD_LOCKS=[
 ["paidSpeedResult",["speed-test","speed-history"]],
 ["devicesBody",["device-management","device-block"]],
 ["scheduleTarget",["parental-schedule","wifi-schedule","weekly-schedule"]],
 ["qrBox",["guest-qr","wifi-passwords"]],
 ["plusPrayer",["prayer-study"]],["plusModes",["ready-modes"]],
 ["plusGroups",["device-groups"]],["plusLimits",["device-speed-limit"]],
 ["plusSites",["dns-sites","site-time-block"]],
 ["plusAlerts",["new-device-alert","outage-alert"]],
 ["plusReport",["weekly-report"]],
 ["plusScreenReport",["screen-report"]],
 ["plusPrioritySupport",["priority-support"]],
 ["plusRemoteTech",["remote-tech"]],
 ["plusSecurity",["security-check"]],["plusCoverage",["coverage-map"]],
 ["plusReboot",["modem-reboot"]],["plusWifiPwd",["wifi-passwords"]],
 ["plusBackup",["backup-restore"]]];
function setCardLocked(node,access){
 if(!node)return;
 var overlay=node.querySelector(":scope > .service-lock-overlay");
 node.querySelectorAll("button,input,select,textarea,a").forEach(function(el){
  if(overlay&&overlay.contains(el))return;
  if(access){
   if(el.dataset.npLockDisabled==null)el.dataset.npLockDisabled=el.disabled?"1":"0";
   el.disabled=true;}
  else if(el.dataset.npLockDisabled!=null){
   el.disabled=el.dataset.npLockDisabled==="1";delete el.dataset.npLockDisabled;}});
 if(!access){if(overlay)overlay.remove();return;}
 if(getComputedStyle(node).position==="static")node.style.position="relative";
 if(!overlay){overlay=document.createElement("div");
  overlay.className="service-lock-overlay";node.appendChild(overlay);}
 overlay.style.cssText="position:absolute;inset:0;z-index:20;display:flex;flex-direction:column;"+
  "align-items:center;justify-content:center;gap:10px;text-align:center;padding:20px;"+
  "background:rgba(15,23,42,.72);color:#fff;border-radius:inherit";
 overlay.innerHTML="<div class='text-3xl'>🔒</div>"+
  "<div class='font-black'>"+esc(access.badge)+"</div>"+
  "<p class='text-sm max-w-md'>"+esc(access.message)+"</p>"+
  "<div class='flex flex-wrap justify-center gap-2'>"+lockCtaHtml(access)+"</div>";}
window.applyServiceLocks=function(){
 if(typeof SERVICE_TARGETS==="undefined")return;
 SERVICE_CARD_LOCKS.forEach(function(pair){
  var inner=$(pair[0]);if(!inner)return;
  var node=pair[0].indexOf("plus")===0?inner:
   (inner.closest(".bg-white,.bg-slate-900")||inner.parentElement);
  if(!node||node.id==="s3"||node.id==="s4"||node.id==="s5")return;
  var accesses=pair[1].map(function(id){return serviceAccess(id);});
  var open=accesses.some(function(a){return a.allowed});
  setCardLocked(node,open?null:accesses[0]);});};
// ===== v3.28.17: صفحة مستقلة لكل خدمة =====
var SERVICE_PAGES={
 "ping-dns":{el:"freeToolResult",desc:"قياس زمن استجابة خوادم DNS (Google/Cloudflare/Quad9) وPing ICMP الحقيقي عبر الوسيط.",action:"<button onclick=\"runPingDns(this)\" class='px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold text-sm'>إعادة فحص Ping وDNS الآن</button>"},
 "coverage":{el:"freeToolResult",desc:"حاسبة تغطية الواي فاي وتقدير عدد نقاط Mesh حسب مساحة المنزل والجدران والأدوار.",action:"<button onclick=\"coverageCalc(this)\" class='px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold text-sm'>إعادة فتح حاسبة التغطية</button>"},
 "modem-guides":{el:"freeToolResult",desc:"قاعدة 37 طرازًا سعوديًا مدرجة للكشف والتعرف وحقول الدخول؛ المختبر حيًا بالتحكم هو H155-381 فقط، وبقية الطرازات مدرجة لا مختبرة.",action:"<button onclick=\"showSupportedModems(this)\" class='px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold text-sm'>عرض كل المودمات</button>"},
 "speed-test":{cardOf:"paidSpeedResult",desc:"قياس حقيقي لسرعة التنزيل والرفع والاستجابة من متصفحك أو بالقياس المتوازي عالي الدقة عبر الوسيط.",action:"<button onclick=\"runInternetSpeed(this,'paid')\" class='px-5 py-2.5 rounded-lg bg-emerald-600 text-white font-bold text-sm'>فحص سريع من المتصفح</button> <button onclick=\"runAgentSpeed(this)\" class='px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold text-sm'>قياس دقيق عبر الوسيط</button>"},
 "speed-history":{cardOf:"speedHistoryList",desc:"سجل قياسات سرعتك المدمج (متصفح + وسيط) مع المتوسط والأعلى والأدنى وتصدير CSV.",action:"<button onclick=\"runInternetSpeed(this,'paid')\" class='px-5 py-2.5 rounded-lg bg-emerald-600 text-white font-bold text-sm'>قياس جديد يضاف للسجل</button> <button onclick=\"exportSpeedHistoryCsv()\" class='px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold text-sm'>تصدير CSV</button>"},
 "security-check":{el:"plusSecurity",desc:"تقييم أمان الشبكة (0–100) وكشف الشبكة المفتوحة وWEP وقوة كلمة المرور محليًا."},
 "coverage-map":{el:"plusCoverage",desc:"رسم يدوي لغرف المنزل تحدد فيه نقاط الضعف بنفسك لتقدير عدد نقاط التقوية؛ ليس قياس إشارة فعليًا."},
 "device-management":{cardOf:"devicesBody",desc:"أجهزة شبكتك الحقيقية: بحث، تصفية، تسمية وتصنيف وحالة اتصال وتصدير CSV.",action:"<button onclick=\"refreshServices(true)\" class='px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold text-sm'>فحص الأجهزة الآن</button>"},
 "device-block":{cardOf:"devicesBody",desc:"حظر أي جهاز وفك حظره من جدول أجهزتك الحقيقية، مع تحقق تلقائي وتحذير قبل التنفيذ.",action:"<button onclick=\"refreshServices(true)\" class='px-5 py-2.5 rounded-lg bg-brand-700 text-white font-bold text-sm'>فحص الأجهزة الآن</button>"},
 "parental-schedule":{cardOf:"scheduleTarget",desc:"جدولة الرقابة الأبوية لجهاز ابن/ابنة أو مجموعة بأيام وفترات مذاكرة ونوم محددة.",preset:"group:الابن"},
 "wifi-schedule":{cardOf:"scheduleTarget",desc:"جدولة إيقاف كامل الواي فاي أو شبكة واحدة أو الضيوف، وعودتها تلقائيًا.",preset:"all-wifi"},
 "weekly-schedule":{cardOf:"scheduleTarget",desc:"جدولة أسبوعية مع جدول مرئي للأيام السبعة (الأحد–السبت) للشبكة أو الجهاز أو المجموعة."},
 "dns-sites":{el:"plusSites",desc:"خوادم DNS العائلية الجاهزة (Cloudflare/OpenDNS/AdGuard) للنسخ الفوري + قواعد حظر المواقع."},
 "site-time-block":{el:"plusSites",desc:"قواعد حظر مواقع وتطبيقات بأوقات محددة لكل مجموعة أو جهاز — قيد الإثبات على المودم."},
 "screen-report":{el:"plusScreenReport",desc:"مدة ظهور كل جهاز ومجموعة على الشبكة (يُسجّل كل دقيقة والوسيط يعمل)؛ ظهور على الشبكة لا يعني استخدام الشاشة فعليًا."},
 "weekly-report":{el:"plusReport",desc:"تقرير أسبوعي من قياسات السرعة والتنبيهات وأوقات ظهور الأجهزة الحقيقية فقط؛ لا استهلاك بيانات ولا ذروة لأن المودم لا يعرضهما، وما لا يتوفر يظهر --."},
 "device-groups":{el:"plusGroups",desc:"تصنيف الأجهزة مجموعات مع عرض أعضائها: حظر وجدولة للمجموعة كاملة."},
 "device-speed-limit":{el:"plusLimits",desc:"حد سرعة تنزيل ورفع لكل جهاز باختيارات جاهزة — قيد الإثبات على المودم."},
 "guest-qr":{cardOf:"qrBox",desc:"إعداد شبكة الضيوف وتوليد باركود QR (على المودم أو محليًا فورًا) مع تنزيل SVG للطباعة."},
 "prayer-study":{el:"plusPrayer",desc:"حظر أوقات الصلوات الخمس بمواقيت مدينتك، مع أوضاع المذاكرة والاختبارات بنقرة واحدة."},
 "modem-reboot":{el:"plusReboot",desc:"إعادة تشغيل المودم مباشرة أو مجدولة يوميًا بوقت تحدده مع سجل آخر تشغيل."},
 "wifi-passwords":{el:"plusWifiPwd",desc:"إدارة أسماء شبكتي 2.4 و5GHz وكلمات مرورها (مع مؤشر القوة والإظهار) وشبكة الضيوف."},
 "backup-restore":{el:"plusBackup",desc:"نسخة احتياطية لتسميات الأجهزة والجدولة والقواعد وسجل السرعة دون كلمات مرور؛ لا تستعيد إعدادات المودم نفسه ولا خريطة التغطية اليدوية."},
 "ready-modes":{el:"plusModes",desc:"أوضاع جاهزة بضغطة واحدة: نوم ومذاكرة وضيوف وعمل مع إظهار حالة التفعيل."},
 "new-device-alert":{el:"plusAlerts",desc:"تنبيه داخل البوابة عند اتصال جهاز جديد ما دام الوسيط يعمل، مع إشعار متصفح اختياري بموافقتك؛ لا رسائل جوال.",alertFilter:"new-device"},
 "outage-alert":{el:"plusAlerts",desc:"تنبيه داخل البوابة عند انقطاع الإنترنت وعودته ما دام الوسيط يعمل، مع إشعار متصفح اختياري بموافقتك؛ لا رسائل جوال.",alertFilter:"outage"},
 "priority-support":{el:"plusPrioritySupport",desc:"فتح تذكرة دعم فني بأولوية عالية ودرجة استعجال مع إرفاق تشخيص آمن دون كلمات مرور ومتابعة حالتها؛ الرد من مدير النظام داخل المنصة لا محادثة فورية."},
 "remote-tech":{el:"plusRemoteTech",desc:"طلب حجز فني شبكات عن بُعد بوقت مفضل وتحديد المزود ونوع المودم ومتابعة الطلب؛ يُعتمد الموعد من مدير النظام، ولا جلسة تحكم فورية تلقائية."}};
var _serviceMoved=null;
function restoreServiceTool(){
 if(!_serviceMoved)return;
 var m=_serviceMoved;_serviceMoved=null;
 if(m.placeholder&&m.placeholder.parentNode)m.placeholder.parentNode.replaceChild(m.node,m.placeholder);
 else if(m.parent)m.parent.appendChild(m.node);}
window.backToServices=function(){
 window._currentServiceId="";
 restoreServiceTool();
 showScreenByIndex("s10",9);};
window.openService=function(id){
 window._currentServiceId=id;
 var t=SERVICE_TARGETS[id],page=SERVICE_PAGES[id];
 if(!t||!page){toast("هذه الخدمة غير مربوطة بصفحة بعد؛ أبلغ الدعم");return;}
 restoreServiceTool();
 var title=$("servicePageTitle"),desc=$("servicePageDesc"),plans=$("servicePagePlans"),
     body=$("servicePageBody"),action=$("servicePageAction");
 if(!body){toast("صفحة الخدمة غير جاهزة؛ حدّث الصفحة");return;}
 title.textContent=t[3]+" "+serviceLabel(id);
 desc.textContent=page.desc||"";
 plans.textContent="الباقات التي تشملها: "+servicePlans(id)+" — "+t[2];
 var access=serviceAccess(id);
 if(!access.allowed){
  action.innerHTML="";
  body.innerHTML="<div class='bg-white dark:bg-slate-900 border-2 border-amber-400 rounded-2xl p-6 space-y-3 text-center'>"+
   "<div class='text-4xl'>🔒</div>"+
   "<p class='font-black'>"+esc(access.badge)+"</p>"+
   "<p class='text-sm text-slate-500 dark:text-slate-400'>"+esc(access.message)+"</p>"+
   "<div class='flex flex-wrap justify-center gap-2'>"+lockCtaHtml(access)+"</div></div>";
  return showScreenByIndex("s11",9);}
 action.innerHTML=page.action||"";
 body.innerHTML="";
 var node=page.el?$(page.el):null;
 if(!node&&page.cardOf){var inner=$(page.cardOf);
  node=inner?inner.closest(".bg-white,.bg-slate-900")||inner.parentElement:null;}
 if(!node&&typeof window.renderPlus==="function"){
  try{window.renderPlus();}catch(e){}
  node=page.el?$(page.el):null;
  if(!node&&page.cardOf){var inner2=$(page.cardOf);
   node=inner2?inner2.closest(".bg-white,.bg-slate-900")||inner2.parentElement:null;}}
 if(!node){
  body.innerHTML="<div class='bg-white dark:bg-slate-900 border-2 border-red-300 rounded-2xl p-6 font-bold'>تعذر تجهيز أدوات هذه الخدمة الآن؛ حدّث الصفحة وحاول مرة أخرى، وإن تكرر أبلغ الدعم.</div>";
  return showScreenByIndex("s11",9);}
 var placeholder=document.createComment("service-tool:"+id);
 node.parentNode.insertBefore(placeholder,node);
 _serviceMoved={node:node,placeholder:placeholder,parent:placeholder.parentNode};
 body.appendChild(node);
 node.classList.remove("hidden");
 if(page.preset){var sel=$("scheduleTarget");
  if(sel&&sel.querySelector("option[value='"+page.preset+"']"))sel.value=page.preset;}
 showScreenByIndex("s11",9);
 window.scrollTo({top:0,behavior:"smooth"});
 if(id==="ping-dns")runPingDns();
 else if(id==="coverage")coverageCalc();
 else if(id==="modem-guides")showSupportedModems();
 else if((id==="device-management"||id==="device-block")&&window.refreshServices)refreshServices(false);
 else if(id==="speed-history"&&window.renderSpeedHistory)renderSpeedHistory();
 else if(id==="screen-report"&&window.renderScreenReport)renderScreenReport();
 else if(id==="weekly-report"&&window.previewWeeklyReport)previewWeeklyReport();
 else if(id==="security-check"&&window.checkPwdStrength)checkPwdStrength();
 else if(id==="priority-support"&&window.loadMySupportTickets)loadMySupportTickets("priority");
 else if(id==="remote-tech"&&window.loadMySupportTickets)loadMySupportTickets("remote");
 else if(id==="wifi-passwords"&&window.syncPlusWifiInputs)syncPlusWifiInputs();
 else if(page.alertFilter&&window.setAlertsFilter)setAlertsFilter(page.alertFilter);
 if(window.renderWeeklyTimetable&&page.cardOf==="scheduleTarget")renderWeeklyTimetable();};
window.renderAllServices=function(q){
 var host=$("allServicesGrid");if(!host)return;
 q=String(q||"").trim();
 var cats=["الفحص والسرعة","الأجهزة والرقابة","الواي فاي والمودم","التنبيهات والتقارير والدعم"];
 var shown=0;
 host.innerHTML=cats.map(function(cat){
  var items=SERVICE_CATALOG.filter(function(svc){
   var t=SERVICE_TARGETS[svc[0]];
   return t&&t[2]===cat&&(!q||svc[1].indexOf(q)>=0||cat.indexOf(q)>=0);});
  shown+=items.length;
  if(!items.length)return "";
  return "<div><h3 class='text-lg font-black mb-3'>"+cat+" ("+items.length+")</h3>"+
   "<div class='grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4'>"+
   items.map(function(svc){var t=SERVICE_TARGETS[svc[0]],a=serviceAccess(svc[0]);
    var badge=a.allowed
     ?"<span class='inline-block mt-2 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black'>"+esc(a.badge||"متاحة في باقتك ✓")+"</span>"
     :"<span class='inline-block mt-2 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-black'>"+esc(a.badge)+"</span>";
    var cta=a.allowed?"افتح الخدمة ←":a.disabled?"موقوفة من الإدارة":
     a.plan==="guest"?"اشترك لفتحها ←":(a.plan==="grace"||a.plan==="expired")?"جدّد لفتحها ←":"رقِّ باقتك لفتحها ←";
    return "<button type='button' onclick=\"openService('"+svc[0]+"')\" class='text-right bg-white dark:bg-slate-900 border-2 "+
     (a.allowed?"border-slate-200 dark:border-slate-700 hover:border-sky-500":"border-amber-300 dark:border-amber-700 opacity-90")+
     " rounded-2xl p-5 shadow-sm transition'>"+
     "<span class='text-3xl'>"+(a.allowed?t[3]:"🔒")+"</span>"+
     "<span class='block font-black mt-2'>"+esc(svc[1])+"</span>"+
     "<span class='block text-xs text-slate-500 mt-1'>الباقات: "+esc(servicePlans(svc[0]))+"</span>"+badge+
     "<span class='block mt-3'><span class='inline-block px-3 py-1.5 rounded-lg "+
     (a.allowed?"bg-brand-700":"bg-amber-500")+" text-white text-xs font-black'>"+cta+"</span></span></button>";}).join("")+
   "</div></div>";}).join("")+
  (shown?"":"<p class='font-bold'>لا خدمة مطابقة لبحثك؛ امسح البحث لعرض الـ28 خدمة كلها.</p>");
 var title=document.querySelector("#s10 h2");
 if(title)title.textContent="🧩 كل الخدمات ("+SERVICE_CATALOG.length+" خدمة)";};
// --- إدارة المشتركين ---
window.injectSubscriberManager=function(){
 var s8=$("s8");if(!s8||$("tab-subscribers"))return;
 var panel=document.createElement("div");
 panel.id="tab-subscribers";panel.className="admin-tab hidden space-y-4";
 panel.innerHTML="<div class='bg-white dark:bg-slate-900 border-2 border-amber-400 rounded-2xl p-6 shadow-sm space-y-4'>"+
  "<div class='flex flex-wrap items-center justify-between gap-3'>"+
  "<div><h3 class='text-xl font-black'>👥 إدارة المشتركين</h3>"+
  "<p class='text-sm text-slate-500'>كل المشتركين في مكان واحد: بريد وجوال وباقة وحالة، مع اعتماد وحظر وفك حظر وتواصل. لا حذف؛ أرشفة واستعادة فقط.</p></div>"+
  "<button onclick='loadAdmin()' class='px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm'>تحديث القائمة</button></div>"+
  "<div id='subMgrNotice' class='hidden rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-900/30 px-4 py-3 text-sm font-bold'></div>"+
  "<div id='subMgrKpis' class='grid grid-cols-2 lg:grid-cols-5 gap-3'></div>"+
  "<div class='flex flex-wrap gap-2'>"+
  "<input id='subMgrSearch' oninput='renderSubscriberManager()' placeholder='بحث بالاسم أو البريد أو الجوال…' class='flex-1 min-w-52 px-3 py-2.5 rounded-lg border text-sm'>"+
  "<select id='subMgrFilter' onchange='renderSubscriberManager()' class='px-3 py-2.5 rounded-lg border text-sm font-bold'>"+
  "<option value='all'>كل الحالات</option><option value='active'>نشط</option><option value='trial'>تجربة</option>"+
  "<option value='pending'>بانتظار الاعتماد</option><option value='blocked'>محظور</option><option value='archived'>مؤرشف</option></select></div>"+
  "<div id='subMgrBody'><p class='text-sm font-bold'>جارٍ جلب المشتركين الحقيقيين…</p></div></div>";
 var bar=$("adminTabBar");
 if(bar&&bar.parentNode===s8)s8.insertBefore(panel,bar.nextSibling);else s8.appendChild(panel);};
function subStatusAr(x,pending){x=npRecord(x)||{};
 if(x.archived)return "مؤرشف";
 if(x.blocked===true||x.status==="blocked")return "محظور";
 if(pending)return "بانتظار الاعتماد";
 var end=parseDateValue(x.endsAt||x.trialEndsAt);
 if(npText(x.plan,"")&&x.plan!=="trial"&&end&&end.getTime()>Date.now())return "نشط";
 return {active:"نشط",trial:"تجربة",expired:"منتهٍ",pending:"بانتظار الاعتماد"}[npText(x.status,"")]||
  npText(x.status,"")||"--";}
function subIsActive(x){return subStatusAr(x,false)==="نشط"&&!x.archived&&
 !(x.blocked===true||x.status==="blocked");}
window.renderSubscriberManager=function(){
 injectSubscriberManager();
 var host=$("subMgrBody");if(!host)return;
 var d=window._adminData||{subs:[],reqs:[]};
 var subs=npList(d.subs).filter(function(x){
  return npText(x.email,"").trim().toLowerCase()!=="halshuhiyb@gmail.com";});
 var pendingBy={};
 npList(d.reqs).filter(function(r){return r.status==="pending"||r.status==="pending_payment";})
  .forEach(function(r){if(npText(r.tenantId,""))pendingBy[r.tenantId]=r;});
 var q=npText($("subMgrSearch")?$("subMgrSearch").value:"","").trim().toLowerCase();
 var f=npText($("subMgrFilter")?$("subMgrFilter").value:"all","all")||"all";
 var notice=$("subMgrNotice"),inc=window._adminIncomplete;
 if(notice&&inc&&inc.count){
  notice.textContent="تنبيه داخل القسم: "+inc.count+" سجل مشترك ناقص الحقول ("+
   inc.fields.join("، ")+")؛ يُعرض الناقص «--» وبقية المشتركين والعدادات تعمل طبيعيًا.";
  notice.classList.remove("hidden");}
 else if(notice&&!notice.textContent)notice.classList.add("hidden");
 var kpis=$("subMgrKpis");
 if(kpis){var k=function(t,v){return "<div class='border rounded-xl p-3 text-center'><div class='text-xs font-bold text-slate-500'>"+t+"</div><div class='text-2xl font-black'>"+v+"</div></div>";};
  kpis.innerHTML=k("كل المشتركين",subs.length)+
   k("نشطون",subs.filter(subIsActive).length)+
   k("تجربة",subs.filter(function(x){return x.status==="trial"&&!x.archived;}).length)+
   k("بانتظار الاعتماد",Object.keys(pendingBy).length)+
   k("محظورون",subs.filter(function(x){return x.blocked===true||x.status==="blocked";}).length);}
 var list=subs.filter(function(x){try{
  var pend=!!pendingBy[x.id];
  if(f==="pending"&&!pend)return false;
  if(f==="blocked"&&!(x.blocked===true||x.status==="blocked"))return false;
  if(f==="archived"&&!x.archived)return false;
  if(f==="active"&&!subIsActive(x))return false;
  if(f==="trial"&&x.status!=="trial")return false;
  return !q||(npText(x.name,"")+" "+npText(x.email,"")+" "+
   npText(x.phone||x.mobile,"")).toLowerCase().indexOf(q)>=0;
 }catch(e){return true;}});
 if(!list.length){host.innerHTML="<p class='font-bold text-sm'>لا مشتركين مطابقين؛ لا بيانات وهمية.</p>";return;}
 host.innerHTML="<div class='overflow-x-auto'><table class='w-full text-sm text-right'><thead><tr class='text-slate-500 border-b'>"+
  "<th class='p-2.5'>المشترك</th><th class='p-2.5'>البريد الإلكتروني</th><th class='p-2.5'>الجوال</th>"+
  "<th class='p-2.5'>الباقة</th><th class='p-2.5'>الحالة / الانتهاء</th><th class='p-2.5'>إجراءات</th></tr></thead><tbody>"+
  list.map(function(x){try{
   var blk=x.blocked===true||x.status==="blocked",pend=pendingBy[x.id];
   var phone=npText(x.phone||x.mobile,"").replace(/\D/g,"");
   var wa=phone?("https://wa.me/"+(phone.indexOf("966")===0?phone:"966"+phone.replace(/^0/,""))):"";
   var hasId=!!npText(x.id,"");
   return "<tr class='border-b align-top'><td class='p-2.5 font-black'>"+esc(npText(x.name,"")||"--")+
    (blk?" <span class='px-2 py-0.5 rounded-full bg-red-100 text-red-800 text-xs font-black'>محظور</span>":"")+
    (x.archived?" <span class='px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-xs font-black'>مؤرشف</span>":"")+"</td>"+
    "<td class='p-2.5' dir='ltr'>"+esc(npText(x.email,"")||"--")+"</td>"+
    "<td class='p-2.5' dir='ltr'>"+esc(npText(x.phone||x.mobile,"")||"--")+"</td>"+
    "<td class='p-2.5 font-bold'>"+esc(planAr(x.plan))+"</td>"+
    "<td class='p-2.5'>"+esc(subStatusAr(x,!!pend))+"<div class='text-xs text-slate-500'>ينتهي: "+esc(fmtDateOnly(x.endsAt||x.trialEndsAt))+"</div></td>"+
    "<td class='p-2.5'><div class='flex flex-wrap gap-1.5'>"+
    (pend&&npText(pend.id,"")?"<button onclick=\"decideRequest('"+esc(pend.id)+"',true)\" class='px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-black'>اعتماد وتفعيل</button>"+
          "<button onclick=\"decideRequest('"+esc(pend.id)+"',false)\" class='px-2.5 py-1.5 rounded-lg border text-xs font-bold'>رفض</button>":"")+
    (hasId?"<button onclick=\"toggleBlockSubscriber('"+esc(x.id)+"',"+(blk?"false":"true")+")\" class='px-2.5 py-1.5 rounded-lg "+(blk?"bg-emerald-600":"bg-red-600")+" text-white text-xs font-black'>"+(blk?"فك الحظر":"حظر المشترك")+"</button>":"")+
    (hasId?"<button onclick=\"contactSubscriber('"+esc(x.id)+"','"+esc(npText(x.email,""))+"')\" class='px-2.5 py-1.5 rounded-lg bg-brand-700 text-white text-xs font-black'>بريد داخلي</button>":"")+
    (npText(x.email,"")?"<a href='mailto:"+esc(npText(x.email,""))+"' class='px-2.5 py-1.5 rounded-lg border text-xs font-bold'>بريد إلكتروني</a>":"")+
    (wa?"<a href='"+wa+"' target='_blank' rel='noopener' class='px-2.5 py-1.5 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-black'>واتساب</a>":"")+
    (hasId?"<button onclick=\"adminArchive('"+esc(x.id)+"',"+(x.archived?"false":"true")+")\" class='px-2.5 py-1.5 rounded-lg border text-xs font-bold'>"+(x.archived?"استعادة":"أرشفة")+"</button>":"--")+
    "</div></td></tr>";
  }catch(e){return "<tr class='border-b'><td colspan='6' class='p-2.5 font-bold'>سجل ناقص الصيغة — بقية المشتركين ظاهرون طبيعيًا.</td></tr>";}}).join("")+"</tbody></table></div>";};
window.contactSubscriber=function(uid,email){
 showAdminTab("tab-mail",document.querySelectorAll(".admin-tab-btn")[4]);
 setTimeout(function(){var sel=$("mailTo");if(!sel)return;
  if(!sel.querySelector("option[value='"+uid+"']")){
   var o=document.createElement("option");o.value=uid;o.dataset.email=email||"";
   o.textContent=email||uid;sel.appendChild(o);}
  sel.value=uid;
  var sub=$("adminMailSubject");if(sub)sub.focus();
  toast("اخترت المشترك "+(email||"")+" في البريد الداخلي؛ اكتب رسالتك وأرسلها");},250);};
window.openFinancePage=function(btn){
 if(currentRole!=="admin"){toast("الإدارة المالية لمدير النظام فقط");return;}
 showScreen("s12",btn||document.querySelector(".nav-btn[data-screen='s12']"));
 if(window.loadAdmin)loadAdmin();};
window.openSubscriberManager=function(btn){
 if(currentRole!=="admin"){toast("إدارة المشتركين لمدير النظام فقط");return;}
 showScreen("s8",btn||document.querySelector(".nav-btn[data-screen='s8']"));
 setTimeout(function(){
  showAdminTab("tab-subscribers",document.querySelectorAll(".admin-tab-btn")[1]);},120);};
window.loadAdmin=loadAdmin;window.planSettings=planSettings;
document.addEventListener("DOMContentLoaded",function(){
 injectSubscriberManager();renderAllServices("");renderActionLog();
 var _ss=window.showScreen;
 window.showScreen=function(id,btn){
  if(id!=="s11")restoreServiceTool();
  var r=_ss(id,btn);
  if(id==="s10")renderAllServices($("allServicesSearch")?$("allServicesSearch").value:"");
  return r;};});


// ===== v3.28.22: جسر النظام المالي finance.html =====
var NETPRO_ORDERS_KEY='netpro_pending_orders',NETPRO_ACCOUNTS_KEY='netpro_finance_accounts',NETPRO_ACTIVE_SUBS_KEY='netpro_active_subscriptions';
// v3.28.32: finance subscribers sync is request/response, not one lost
// postMessage. Opening finance (or its subscribers tab) re-fetches cloud
// admin data and pushes it; the iframe also pulls on load.
window.pushFinanceSubscribers=function(){
 var ff=document.getElementById("finance-iframe");
 if(ff&&ff.contentWindow){
  ff.contentWindow.postMessage({type:"NETPRO_NEW_ORDER"},location.origin);
  ff.contentWindow.postMessage({type:"NETPRO_SUBSCRIBERS_UPDATED"},location.origin);}};
window.openFinanceSection=function(btn){
 if(currentRole!=="admin"){toast("النظام المالي لمدير النظام فقط");return;}
 showScreen("s13",btn||document.querySelector(".nav-btn[data-screen='s13']"));
 if(window.loadAdmin)loadAdmin().then(function(){pushFinanceSubscribers();}).catch(function(){});
 else pushFinanceSubscribers();};
document.addEventListener("DOMContentLoaded",function(){
 var ff=document.getElementById("finance-iframe");
 if(ff)ff.addEventListener("load",function(){pushFinanceSubscribers();});});
window.addEventListener("message",function(e){
 if(e.origin!==location.origin||!e.data||e.data.type!=="NETPRO_REQUEST_SUBSCRIBERS")return;
 if(currentRole!=="admin")return;
 if(window.loadAdmin)loadAdmin().then(function(){pushFinanceSubscribers();}).catch(function(){pushFinanceSubscribers();});
 else pushFinanceSubscribers();});
window.getActivePaymentAccounts=function(){
 try{return JSON.parse(localStorage.getItem(NETPRO_ACCOUNTS_KEY)||'[]').filter(function(a){return a.active!==false});}
 catch(e){return[];}};
window.sendOrderToFinance=function(o){
 try{
  var orders=JSON.parse(localStorage.getItem(NETPRO_ORDERS_KEY)||'[]');
  var order={id:o.id||('ORD-'+Date.now()),date:new Date().toISOString().split('T')[0],
   customerName:(o.customerName||'').trim(),phone:(o.phone||'').trim(),packageId:o.packageId||'',
   packageName:o.packageName||'',amount:Number(o.amount)||0,discountCode:(o.discountCode||'').trim(),
   bankName:o.bankName||'تحويل بنكي',transferRef:(o.transferRef||'').trim(),status:'pending'};
  orders=orders.filter(function(x){return x.id!==order.id});orders.unshift(order);
  localStorage.setItem(NETPRO_ORDERS_KEY,JSON.stringify(orders));
  var f=document.getElementById('finance-iframe');
  if(f&&f.contentWindow)f.contentWindow.postMessage({type:'NETPRO_NEW_ORDER',payload:order},location.origin);
  return order;
 }catch(e){return null;}};
window.addEventListener('message',function(e){
 if(e.origin===location.origin&&e.data&&e.data.type==='NETPRO_ACCOUNTS_UPDATED'&&window.publishPaymentAccountsToCloud)publishPaymentAccountsToCloud();});
window.addEventListener('storage',function(e){
 if((e.key==='netpro_finance_accounts'||e.key==='netpro_zatca_finance_v2')&&window.publishPaymentAccountsToCloud)publishPaymentAccountsToCloud();});
setTimeout(function(){if(window.publishPaymentAccountsToCloud)publishPaymentAccountsToCloud();},6000);
window.addEventListener('message',function(e){
 if(e.origin===location.origin&&e.data&&e.data.type==='NETPRO_APPROVE_NEW_REQUEST'){
  if(currentRole!=="admin"||!e.data.payload||!e.data.payload.orderId)return;
  var _load=window.loadAdmin?loadAdmin():Promise.resolve();
  _load.then(function(){return approveWithNewRequest(e.data.payload.orderId);})
   .then(function(){if(window.pushFinanceSubscribers)pushFinanceSubscribers();})
   .catch(function(err){toast("تعذر الاعتماد بطلب جديد: "+cloud().errAr(err));});
  return;}
 if(e.origin!==location.origin||!e.data||e.data.type!=='NETPRO_SUBSCRIPTION_ACTIVATED')return;
 var orderId=e.data.payload&&e.data.payload.orderId;
 var _u=null;try{_u=cloud().currentUser();}catch(e){}
 if((currentRole!=="admin"&&!(_u&&cloud().isOwner(_u)))||!orderId){
  toast("سُجل تأكيد الاستلام محليًا فقط؛ افتح البوابة بحساب المدير ليُفعّل اشتراك المشترك سحابيًا");
  if(window.loadAdmin)loadAdmin();return;}
 toast("جارٍ تفعيل اشتراك "+(e.data.payload.customerName||'')+" في حسابه سحابيًا…");
 cloud().allRequests().then(function(reqs){
  var req=(reqs||[]).filter(function(r){return r.id===orderId;})[0];
  if(!req)throw new Error("لم يُوجد طلب الاشتراك السحابي المقابل؛ اعتمد الطلب من الإدارة المالية في البوابة");
  return activatePaidRequest(req);})
 .then(function(r){toast("فُعّلت الباقة في حساب المشترك فعليًا وسُجلت الفاتورة "+r.invoiceNo);return loadAdmin();})
 .catch(function(err){toast("تعذر تفعيل الاشتراك عند خطوة «"+(err._stage||"التفعيل")+"»: "+cloud().errAr(err));});});
window.NP_BRIDGE={
 getState:function(){return state;},
 setServiceState:function(ss){if(state)state.serviceState=ss;},
 esc:esc,
 toast:toast,
 req:req,
 pair:pair,
 busy:busy,
 pickFive:pickFive,
 download:download,
 csvCell:csvCell,
 renderSchedules:renderSchedules,
 recordAction:npRecordAction
};
})();
