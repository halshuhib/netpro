// NetPro v2 UI. Demo data is labeled; real writes go through the local agent
// and are honestly refused (409) until a modem capability is proven live.
(function () {
  "use strict";
  var C = window.NetProCore;
  var $ = function (s) { return document.querySelector(s); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem("netpro2:" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("netpro2:" + k, JSON.stringify(v)); } catch (e) {} }
  };
  var Cloud = window.NetProCloud || null;
  var cloudUser = null, cloudProfile = null, pricingCache = null, pricingConnection="pending";
  var state = {
    account: null,                              // cloud subscriber profile (Firestore)
    systemUser: null,                          // specialist inside the system
    net: null, demo: false,
    agent: { base: agentBase(), token: null, paired: false, modemConnected: false, modemSnapshot: null, startedAt: null, startedAtEpoch: null, autostart: null,
      modemSelection: { mode: "auto", selection: "auto", address: "", username: "", detection: null, candidates: [] },
      health: { kind: "checking", running: false, old: false, version: null, paired: false, label: "جارٍ فحص الوسيط", base: null, checkedAt: null, error: null } }
  };
  // Keep this in sync with the agent's explicit origin allowlist. Shared
  // preview hosts cannot safely be granted access to a local modem agent.
  function agentOriginAllowed() {
    return location.origin==="https://halshuhib.github.io" ||
      (location.protocol==="http:" && (location.hostname==="127.0.0.1" || location.hostname==="localhost"));
  }
  if(!agentOriginAllowed()){
    var originNotice=document.getElementById("originNotice");
    if(originNotice)originNotice.classList.remove("hidden");
  }
  function originConnectionError(){
    return new Error("افتح بوابة GitHub الرسمية أو بوابة الوسيط المحلية للربط.");
  }
  function agentBase() {
    var q = new URLSearchParams(location.search).get("agentPort");
    if (location.hostname === "127.0.0.1" || location.hostname === "localhost")
      return "http://127.0.0.1:" + (location.port || q || 8765);
    return "http://127.0.0.1:" + (q || 8765);
  }
  var diagState = { permission: "unknown", agent: null, scannedAt: null };
  var toastTimer = null;
  function isErrorMsg(msg) { return /تعذر|فشل|غير صحيح|أدخل|يلزم|انتهت|مرفوض|قيد الإثبات|لن ندّعي|لا مشترك|لا توجد|غير موثّق|انتظر|بلغت حد|كلمة المرور 8|يجب أن|اختر|اكتب|حجب/.test(String(msg || "")); }
  function arabicUserMessage(msg) {
    var text = String(msg == null ? "" : msg);
    var isErr = /تعذر|فشل|خطأ|رفض|غير متوفر|تحقق|انتهت|غير صحيح|مرفوض|قيد الإثبات/.test(text);
    text = text.replace(/Firestore/g, "قاعدة البيانات").replace(/Firebase/g, "خدمة الحسابات")
      .replace(/Administrator/g, "مدير النظام").replace(/businessRecords/g, "سجلات الأعمال");
    if (!isErr) return text;
    var stripped = text.replace(/NetPro|VIP|QR|DNS|Ping|Mbps|Wi-?Fi|GO|STC|Zain|Mobily|Salam|Huawei|example\.com|https?:\/\/\S+|[\w.+-]+@[\w-]+\.[\w.]+/g, "");
    if (/[A-Za-z]{3,}/.test(stripped)) {
      var head = text.split(/[:：]/)[0].replace(/[A-Za-z][A-Za-z0-9_().|\- ]*/g, "").trim();
      if (!/[\u0600-\u06FF]/.test(head)) head = "حدث خطأ غير متوقع";
      text = head + "؛ السبب: تعذّر إكمال العملية على الخادم أو في البيانات. الخطوة التالية: حدّث الصفحة وحاول مرة أخرى، وإن تكرر الأمر أبلغ الدعم داخل المنصة.";
    }
    return text;
  }
  function toast(msg) {
    msg = arabicUserMessage(msg);
    var modal = $("#toastModal"), ok = $("#toastOk");
    $("#toastText").textContent = msg;
    modal.classList.add("open");
    clearTimeout(toastTimer);
    if (isErrorMsg(msg)) { ok.textContent = "إغلاق"; }
    else {
      ok.textContent = "حسنًا، فهمت";
      toastTimer = setTimeout(function () { modal.classList.remove("open"); }, 4000);
    }
  }
  function esc(s) { return String(s == null ? "--" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var confirmCb = null;
  function confirmAction(title, text, cb) {
    $("#confirmTitle").textContent = title; $("#confirmText").textContent = text;
    $("#confirmModal").classList.add("open"); confirmCb = cb;
  }
  $("#confirmNo").onclick = function () { $("#confirmModal").classList.remove("open"); confirmCb = null; };
  $("#confirmYes").onclick = function () { $("#confirmModal").classList.remove("open"); if (confirmCb) confirmCb(); confirmCb = null; };
  // ---- universal button feedback: no silent buttons ----
  // Every button / .btn link click immediately shows a working state in a
  // sticky status bar, then a clear Arabic result: the toast text if one
  // opened, a waiting-for-confirmation state, a navigation/tab/toggle
  // success, a download instruction, or an honest "no result appeared"
  // failure with the next step. Nothing succeeds silently or falsely.
  var actionSeq = 0, actionHideTimer = null, activeActionEl = null;
  function clearActionBusy(el) {
    if (el && el.isConnected) { el.removeAttribute("aria-busy"); el.disabled = false; }
    if (activeActionEl === el) activeActionEl = null;
  }
  function hideActionStatus() {
    var box = $("#actionStatus"); if (!box) return;
    clearTimeout(actionHideTimer); box.className = "action-status hidden"; box.innerHTML = "";
  }
  function setActionStatus(kind, msg) {
    var box = $("#actionStatus"); if (!box) return;
    clearTimeout(actionHideTimer);
    box.className = "action-status " + kind;
    box.innerHTML = '<span class="action-msg">' + (kind === "working" ? '<span class="spinner"></span> ' :
      kind === "ok" ? "✅ " : kind === "fail" ? "⚠️ " : "⏳ ") + esc(msg) + "</span>" +
      (kind === "fail" || kind === "wait"
        ? '<button class="action-close" id="actionClose" type="button" aria-label="إغلاق الرسالة">إغلاق ✕</button>' : "");
    if (kind === "ok") actionHideTimer = setTimeout(hideActionStatus, 4500);
  }
  document.addEventListener("click", function (ev) {
    if (ev.target && ev.target.id === "actionClose") { actionSeq++; hideActionStatus(); }
  });
  function btnLabel(el) {
    return (el.getAttribute("aria-label") || el.textContent || "زر").replace(/\s+/g, " ").trim().slice(0, 70) || "زر";
  }
  function visibleView() {
    var v = ["home", "support", "plans", "auth", "subscribe", "login", "owner", "system", "dash"].filter(function (x) {
      var e = $("#view-" + x); return e && !e.classList.contains("hidden");
    })[0] || "";
    var tab = document.querySelector("#dashTabs button.active");
    return v + "/" + (tab ? tab.dataset.tab : "");
  }
  document.addEventListener("click", function (ev) {
    var el = ev.target.closest ? ev.target.closest("button, a.btn") : null;
    if (!el || el.disabled || el.id === "actionClose" || el.closest(".nc-console")) return;
    var label = btnLabel(el), seq = ++actionSeq;
    var isDownload = el.tagName === "A" && el.hasAttribute("download");
    var navTarget = el.dataset ? (el.dataset.view || el.dataset.go || null) : null;
    var isToggle = el.hasAttribute("data-day") || el.hasAttribute("data-dev-day") || el.hasAttribute("data-eye") || el.id === "homeSpeedBtn";
    // Silent navigation (Dana/Khaled): moving between sections/tabs/side
    // menus shows NO status message at all; the new section is the result.
    var isNav = !!navTarget || el.hasAttribute("data-tab") || el.hasAttribute("data-auth-tab") ||
      el.hasAttribute("data-open-auth") || el.id === "authModalClose" ||
      el.hasAttribute("data-owner-jump") ||
      el.id === "sideToggle" ||
      !!(el.closest && (el.closest(".side-nav") || el.closest("#mainNav")));
    if (isNav || isToggle || el.id === "podcastBtn" || el.id === "wizNext" || el.id === "wizRestart" || el.id === "autoStartBtn" || el.id === "autoStartBtn2" || el.id === "autoStopBtn") {
      actionSeq++; clearActionBusy(activeActionEl); hideActionStatus(); return;
    }
    clearActionBusy(activeActionEl); activeActionEl = el;
    setActionStatus("working", "جارٍ تنفيذ «" + label + "»…");
    el.setAttribute("aria-busy", "true");
    var before = { view: visibleView(),
      toast: $("#toastModal").classList.contains("open") ? $("#toastText").textContent : null,
      confirm: $("#confirmModal").classList.contains("open"),
      cls: el.className, text: el.textContent };
    var longRun = /تشغيل|اتصال|قياس|فحص|تحديث|بنق|إصلاح|اقتران|جمع|أوافق/.test(label);
    var startedAt = Date.now();
    var hardDeadline = startedAt + (/قياس/.test(label) ? 65000 : longRun ? 15000 : 8000);
    var deadline = startedAt + (/قياس/.test(label) ? 60000 : longRun ? 10000 : 4000), sawWorking = false;
    // Disable only after the click handler has started (disabling during
    // capture would swallow the click itself).
    setTimeout(function () {
      if (seq === actionSeq && el.isConnected && !isToggle && el.tagName === "BUTTON" &&
          !el.closest("#mainNav") && !el.closest("#dashTabs") &&
          el.id !== "confirmYes" && el.id !== "confirmNo" && el.id !== "toastOk")
        el.disabled = true;
    }, 0);
    function finish(kind, msg) {
      if (seq !== actionSeq) return;
      clearInterval(timer); clearActionBusy(el);
      setActionStatus(kind, msg);
    }
    var timer = setInterval(function () {
      if (seq !== actionSeq) { clearInterval(timer); if (activeActionEl !== el) clearActionBusy(el); return; }
      var toastOpen = $("#toastModal").classList.contains("open");
      var toastText = $("#toastText").textContent;
      if (el.id === "toastOk" && before.toast && !toastOpen) {
        clearInterval(timer); clearActionBusy(el);
        hideActionStatus(); return;
      }
      if ((el.id === "confirmNo" || el.id === "confirmYes") && before.confirm && !$("#confirmModal").classList.contains("open"))
        return finish("ok", el.id === "confirmNo" ? "أُلغي الإجراء ولم يُنفذ شيء." : "تم تأكيد الإجراء؛ تابع النتيجة الظاهرة.");
      if (toastOpen && toastText && toastText !== before.toast)
        return finish(isErrorMsg(toastText) ? "fail" : "ok", toastText);
      if ($("#confirmModal").classList.contains("open") && !before.confirm)
        return finish("wait", "«" + label + "» بانتظار تأكيدك في النافذة الظاهرة؛ اختر «نعم، نفّذ» أو «إلغاء».");
      if (isDownload)
        return finish("ok", "بدأ تنزيل «" + label + "». شغّل الملف المنزّل مرة واحدة ثم عد لهذه الصفحة نفسها؛ ستتحدث حالتها في مكانها دون صفحة جديدة.");
      if (visibleView() !== before.view) { // silent navigation: no message
        clearInterval(timer); clearActionBusy(el);
        hideActionStatus(); return;
      }
      if (!el.isConnected)
        return finish("ok", "تم «" + label + "» — حُدّثت الصفحة بالنتيجة الظاهرة.");
      if (el.disabled || el.querySelector(".spinner")) { sawWorking = true;
        deadline = Math.min(hardDeadline, Math.max(deadline, Date.now() + 3000)); }
      if (Date.now() > deadline)
        return finish("fail", "ضغطت «" + label + "» ولم تظهر نتيجة" + (sawWorking ? " بعد الانتظار" : "") +
          ". قد يكون الإجراء قيد الإثبات على مودمك أو تعذر تنفيذه؛ لم نعتبره ناجحًا. الخطوة التالية: أعد المحاولة، وإن تكرر فافحص دعم مودمك أو أرسل طلب دعم من تبويب الخدمات.");
    }, 200);
  }, true);
  $("#toastOk").onclick = function () {
    clearTimeout(toastTimer);
    $("#toastModal").classList.remove("open");
    hideActionStatus();
  };


  var VIEWS = ["home", "support", "plans", "auth", "subscribe", "login", "owner", "system", "dash", "terms"];
  var VIEW_BOXES = { auth: "#authBox", subscribe: "#accountBox", login: "#loginBox", owner: "#ownerBox",
                     system: "#systemBox", dash: "#tabBody" };
  function ensureViewContent(view) {
    var el = $("#view-" + view);
    if (!el) return false;
    var box = VIEW_BOXES[view] ? $(VIEW_BOXES[view]) : null;
    if (box && !box.textContent.replace(/\s+/g, " ").trim()) {
      box.innerHTML = '<div class="card"><h3>جارٍ تجهيز هذا القسم…</h3>' +
        '<p><span class="spinner"></span> لم يظهر المحتوى بعد، فأعدنا تجهيزه بدل ترك الصفحة فارغة.</p>' +
        '<p><button class="btn" type="button" onclick="location.href=\'?v=3161#' + view +
        '\'">تحديث هذا القسم الآن</button></p></div>';
    }
    return el.textContent.replace(/\s+/g, " ").trim().length > 0;
  }
  var DEFAULT_TERMS = {
    terms: "باستخدامك نت برو توافق على شروط الاستخدام: الخدمة لإدارة شبكتك المنزلية التي تملكها أو تخول إدارتها، وحظر الأجهزة على شبكتك فقط ودون إساءة أو وصول غير مصرح، والتحكم بالمودم لا يُوعد به قبل إثبات طرازك حيًا، وقد تتوقف خدمة مدفوعة عند انتهاء الاشتراك مع بقاء بياناتك للاطلاع والتجديد.",
    privacy: "نجمع بيانات الحساب والتواصل والاشتراك والدعم والبيانات التقنية اللازمة للخدمة بموافقتك، وكلمة مرور مودمك تبقى في ذاكرة الوسيط المحلي على جهازك فقط، وبيانات كل مشترك معزولة عن غيره، ولا تُباع بياناتك ولا تُستخدم للترويج إلا بموافقتك، ويمكنك طلب تصحيح بياناتك أو أرشفتها عبر الدعم.",
    subscription: "لا توجد باقة مجانية دائمة. أول تسجيل يمنح تجربة 14 يومًا بالخدمات الأساسية فقط، ثم يلزم الترقية لاستمرار خدمات الاشتراك. الخروج من الحساب أو إلغاء التجديد لا يقطع اشتراكًا مدفوعًا؛ يستمر حتى نهاية مدته المدفوعة. التفعيل بعد تأكيد الدفع فقط، وبياناتك لا تُحذف عند الانتهاء.",
    support: "الدعم داخل البوابة بتذكرة موثقة ورد من Administrator أو موظف مخول، ولا تُطلب كلمة مرور المودم أو رمز تحقق في رسائل الدعم.",
    security: "أمن المعلومات: عزل بيانات كل مشترك، صلاحيات حسب الدور، سجل تدقيق، وكلمة مرور المودم في ذاكرة الوسيط المحلي فقط؛ لا ادعاء شهادة امتثال أو اعتماد حكومي قبل تحققه رسميًا.",
    billing: "الدفع والفوترة: السداد تحويل أو محفظة باعتماد Administrator بعد الاستلام، والفاتورة من المنصة ليست فوترة ZATCA معتمدة ما لم يُربط النظام ويُعتمد رسميًا؛ إن سُجل رقم ضريبي صحيح كان السعر شامل الضريبة وتُستخرج منه، وإن لم يوجد فلا ضريبة."
  };
  function renderTerms() {
    var s = (pricingCache && pricingCache.settings) || {}, box = $("#termsBox"); if (!box) return;
    box.innerHTML = '<div class="card"><h2>الشروط والسياسات</h2>' +
      "<p>هذه النصوص يضبطها Administrator (الأدمن) وحده من لوحته، وتظهر لك هنا للقراءة فقط.</p>" +
      "<h3>شروط الاستخدام</h3><p>" + esc(s.terms || DEFAULT_TERMS.terms) + "</p>" +
      "<h3>سياسة الخصوصية</h3><p>" + esc(s.privacy || DEFAULT_TERMS.privacy) + "</p>" +
      "<h3>الاشتراك والتجديد والإلغاء والاسترداد</h3><p>" + esc(s.subscriptionTerms || DEFAULT_TERMS.subscription) + "</p>" +
      "<h3>سياسة الدعم الفني</h3><p>" + esc(s.supportTerms || DEFAULT_TERMS.support) + "</p>" +
      "<h3>سياسة أمن المعلومات</h3><p>" + esc(s.securityTerms || DEFAULT_TERMS.security) + "</p>" +
      "<h3>سياسة الدفع والفوترة</h3><p>" + esc(s.billingTerms || DEFAULT_TERMS.billing) + "</p></div>";
  }
  function show(view) {
    if (VIEWS.indexOf(view) === -1) view = "home";
    // v3.10.0 approved screens: login/reset/signup are one popup.
    if (view === "auth" && !(typeof signedInRole === "function" && signedInRole())) {
      openAuthModal("login"); return;
    }
    if (view === "subscribe" && !(typeof signedInRole === "function" && signedInRole())) {
      openAuthModal("signup"); return;
    }
    if (view === "subscribe") moveAccountBox(false);
    var target = $("#view-" + view);
    if (!target) view = "home", target = $("#view-home");
    // Render BEFORE revealing: a render error can never leave a blank page,
    // because every dynamic section also ships a visible static fallback.
    try {
      if (view === "auth") renderAuth();
      if (view === "subscribe") renderAccount();
      if (view === "login") renderLogin();
      if (view === "owner") renderOwner();
      if (view === "system") renderSystem();
      if (view === "dash" && typeof currentTab !== "undefined" && state.systemUser) renderTab(currentTab);
      if (view === "terms") renderTerms();
    } catch (e) { /* static fallback stays visible; ensureViewContent below */ }
    VIEWS.forEach(function (v) {
      var el = $("#view-" + v);
      if (el) el.classList.toggle("hidden", v !== view);
    });
    ensureViewContent(view);
    var navView = (view === "system" || view === "dash" || view === "login" || view === "owner" || view === "plans" || view === "terms") ? "subscribe" : view;
    document.querySelectorAll("#mainNav button").forEach(function (b) {
      b.classList.toggle("active", b.dataset.view === navView ||
        (b.id === "authBtn" && navView === "auth"));
    });
    try { history.replaceState(null, "", "#" + view); } catch (e) {}
    requestAnimationFrame(function () {
      target.scrollIntoView({ block: "start", behavior: "auto" });
    });
  }
  function moveAccountBox(toModal) {
    var box = $("#accountBox"), slot = $(toModal ? "#accountModalSlot" : "#accountSlot");
    if (box && slot && box.parentNode !== slot) slot.appendChild(box);
  }
  function switchAuthTab(tab) {
    if (["login", "reset", "signup"].indexOf(tab) === -1) tab = "login";
    document.querySelectorAll("[data-auth-tab]").forEach(function (b) {
      var on = b.dataset.authTab === tab;
      b.classList.toggle("active", on); b.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll("[data-auth-panel]").forEach(function (panel) {
      panel.classList.toggle("hidden", panel.dataset.authPanel !== tab);
    });
    if (tab === "login") { try { renderAuth(); } catch (e) {} }
    if (tab === "signup") { moveAccountBox(true); try { renderAccount(); } catch (e) {} }
    var focusEl = tab === "reset" ? $("#authResetEmail") :
      tab === "signup" ? $("#accName") : $("#authEmail");
    if (focusEl) setTimeout(function () { focusEl.focus(); }, 30);
  }
  function openAuthModal(tab) {
    var modal = $("#authModal"); if (!modal) { show("home"); return; }
    modal.classList.add("open"); modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("auth-open");
    switchAuthTab(tab || "login");
  }
  function closeAuthModal() {
    var modal = $("#authModal"); if (!modal) return;
    modal.classList.remove("open"); modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("auth-open");
  }
  document.querySelectorAll("[data-auth-tab]").forEach(function (b) {
    b.onclick = function () { switchAuthTab(b.dataset.authTab); };
  });
  document.querySelectorAll("[data-open-auth]").forEach(function (b) {
    b.onclick = function () { openAuthModal(b.dataset.openAuth); };
  });
  var authModalEl = $("#authModal");
  if (authModalEl) authModalEl.addEventListener("click", function (ev) {
    if (ev.target === authModalEl) closeAuthModal();
  });
  var authCloseEl = $("#authModalClose");
  if (authCloseEl) authCloseEl.onclick = closeAuthModal;
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") closeAuthModal();
  });
  var authResetForm = $("#authResetForm");
  if (authResetForm) authResetForm.onsubmit = function (ev) {
    ev.preventDefault();
    requestPasswordReset($("#authResetEmail").value, $("#authResetSend"),
      $("#authResetModalStatus"));
  };
  document.querySelectorAll("#mainNav button[data-view]").forEach(function (b) { b.onclick = function () { show(b.dataset.view); }; });
  document.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { show(b.dataset.go); }; });
  var sideToggle = $("#sideToggle");
  if (sideToggle) sideToggle.onclick = function () {
    var nav = $("#dashTabs"), open = nav.classList.toggle("open");
    sideToggle.setAttribute("aria-expanded", open ? "true" : "false");
    sideToggle.textContent = open ? "✕ إغلاق القائمة" : "☰ قائمة الخدمات";
  };
  bindAuthButton();
  var theme = store.get("theme", "mint");
  document.body.dataset.theme = theme; $("#themeSel").value = theme;
  $("#themeSel").onchange = function () { document.body.dataset.theme = this.value; store.set("theme", this.value);
    setActionStatus("ok", "تم تغيير الثيم إلى «" + this.options[this.selectedIndex].text + "» وحُفظ اختيارك."); };

  // ---- limited free services: visible daily counters, gentle upgrade ----
  var FREE_LIMITS = { support: 2, speed: 2, coverage: 5, qr: 3, schedule: 5, dns: 2, diag: 2 };
  // Restrictions are admin-controlled only (owner panel -> platform settings);
  // subscribers/visitors only see the resulting limits, never edit them.
  function freeLimit(key) {
    var s = (pricingCache && pricingCache.settings && pricingCache.settings.freeLimits) || {};
    var v = +s[key]; return isFinite(v) && v >= 0 ? v : (FREE_LIMITS[key] || 0);
  }
  function freeUnlimited() {
    return !!(ownerSession || (subscriberSession && state.account &&
      ["active","trial"].indexOf(C.effectiveSubscriptionStatus(state.account))!==-1));
  }
  function freeUsage(key) {
    var today = new Date().toISOString().slice(0, 10);
    var all = store.get("freeUsage", {});
    if (all.day !== today) all = { day: today };
    return { all: all, used: all[key] || 0, limit: freeLimit(key) };
  }
  function freeCounterText(key) {
    if (freeUnlimited()) return ownerSession ? "Administrator: كامل خدمات أعلى باقة دون حد يومي ودون اشتراك." : "اشتراكك يفتح هذه الخدمة دون حد يومي.";
    var u = freeUsage(key);
    return "المجاني اليوم: استخدمت " + u.used + " من " + u.limit + "، المتبقي " + Math.max(0, u.limit - u.used) + ".";
  }
  function useFree(key, label) {
    if (freeUnlimited()) return true;
    var u = freeUsage(key);
    if (u.used >= u.limit) {
      toast("بلغت حد الخدمة المجانية اليومي (" + u.limit + ") في «" + label +
        "». اشترك أو ابدأ تجربتك 14 يومًا بالخدمات الأساسية لفتحها دون حد، أو عد غدًا.");
      setActionStatus("fail", "حد مجاني يومي: " + label + " " + u.used + "/" + u.limit +
        " — الترقية أو تجربة 14 يومًا بالخدمات الأساسية تفتحها دون حد.");
      return false;
    }
    u.all[key] = u.used + 1;
    store.set("freeUsage", u.all);
    updateFreeCounters();
    return true;
  }
  function updateFreeCounters() {
    var el = $("#freeSpeedCounter");
    if (el) el.textContent = freeCounterText("speed");
  }

  // ---- free homepage tools (real, no account) ----
  function bindFreeTools() {
    var b;
    b = document.getElementById("freeGuestBtn"); if (b) b.onclick = function () {
      var ssid = document.getElementById("freeGuestSsid").value.trim();
      var pass = document.getElementById("freeGuestPass").value;
      if (!ssid) return toast("أدخل اسم شبكة الضيوف.");
      if (pass.length < 8) return toast("كلمة مرور الضيوف 8 أحرف على الأقل.");
      try {
        var matrix = C.qrMatrix(C.wifiQrPayload(ssid, pass, "WPA"));
        document.getElementById("freeGuestOut").innerHTML = '<div class="qr-box">' + matrix.map(function (row) {
          return '<div class="qr-row">' + row.map(function (c) { return '<span class="' + (c ? "on" : "") + '"></span>'; }).join("") + "</div>";
        }).join("") + "</div><p>امسح QR للانضمام لشبكة " + esc(ssid) + ". وُلّد محليًا ولم يُرسل لأي خادم.</p>";
        toast("وُلّد QR ضيوف لشبكة " + ssid + ".");
      } catch (e) { toast(e.message); }
    };
  }
  bindFreeTools();
  function bindServiceCenter() {
    var I=window.NetProInsights, fields=$("#capacityFields"), result=$("#capacityResult");
    if(!I||!fields||!result)return;
    fields.innerHTML=I.activities.map(function(a){
      return '<div><label for="capacity-'+a.id+'">'+esc(a.label)+'</label>'+
        '<input id="capacity-'+a.id+'" data-capacity="'+a.id+'" type="number" min="0" max="100" step="1" value="0"></div>';
    }).join("");
    function update(){
      var counts={}; fields.querySelectorAll("[data-capacity]").forEach(function(el){counts[el.dataset.capacity]=el.value;});
      var r=I.capacity(counts);
      result.textContent=r.sessions ? "التقدير المقترح للتنزيل "+r.recommendedDown+" Mbps والرفع "+r.recommendedUp+" Mbps لعدد "+r.sessions+" جلسات متزامنة." :
        "أدخل عدد الجلسات المتزامنة لعرض التقدير.";
    }
    fields.addEventListener("input",update); update();
    var check=$("#connectionCheck"), out=$("#connectionResult");
    if(check)check.onclick=function(){
      check.disabled=true; out.textContent="جارٍ فحص الوسيط المحلي…";
      refreshAgentHealth({pair:false,manual:true}).then(function(found){
        out.textContent="حالة المتصفح: "+(navigator.onLine?"متصل بواجهة شبكة":"غير متصل بواجهة شبكة")+
          " | الوسيط: "+(found?"يستجيب":"لم يستجب")+
          ". اتصال المتصفح لا يؤكد وصول الإنترنت. استخدم فحص السرعة لقياسه.";
      }).catch(function(){out.textContent="تعذر فحص الوسيط المحلي. تحقق من تثبيته وإذن الشبكة المحلية.";})
        .then(function(){check.disabled=false;});
    };
  }
  bindServiceCenter();

  // ---- remember-me + forgot-password (shared by owner & subscriber) ----
  // Only the remember *choice* (a boolean) and the last reset timestamp
  // are kept locally. Passwords are never written to localStorage or
  // Firestore; the browser/password manager saves them through the
  // credential forms' autocomplete attributes, as in his previous apps.
  function rememberPref() { return store.get("rememberMe", true) !== false; }
  function rememberHtml(id) {
    return '<label class="remember"><input type="checkbox" id="' + id + '"' +
      (rememberPref() ? " checked" : "") + '><span>تذكرني على هذا الجهاز' +
      '<small>تبقى مسجلًا دون إعادة كلمة المرور، وقد يعرض متصفحك حفظها كما في تطبيقاتك السابقة. زر الخروج يمسح الجلسة.</small></span></label>';
  }
  function bindRemember(box, id) {
    var c = box.querySelector("#" + id); if (!c) return;
    c.onchange = function () {
      store.set("rememberMe", c.checked);
      setActionStatus("ok", c.checked
        ? "«تذكرني على هذا الجهاز» مفعّل: ستبقى جلستك محفوظة بعد الدخول."
        : "«تذكرني على هذا الجهاز» متوقف: جلستك تنتهي بإغلاق المتصفح.");
    };
  }
  function rememberValue(box, id) {
    var c = box.querySelector("#" + id);
    return c ? c.checked : rememberPref();
  }
  var RESET_COOLDOWN_MS = 60000, RESET_TIMEOUT_MS = 15000;
  function requestPasswordReset(email, btn, statusEl) {
    email = String(email || "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
      return toast("أدخل بريد حسابك أولًا لإرسال رابط إعادة ضبط كلمة المرور.");
    var saved = store.get("passwordResetCooldown", null);
    var now = Date.now();
    if (saved && saved.email === email && saved.until > now) {
      var wait = Math.ceil((saved.until - now) / 1000);
      if (statusEl) statusEl.innerHTML = '<div class="notice warn">أُرسل رابط إعادة الضبط قبل قليل؛ افتح أحدث رسالة في بريدك. يمكنك طلب رابط جديد بعد ' + wait + ' ثانية حتى لا تُلغى الروابط السابقة.</div>';
      return toast("انتظر " + wait + " ثانية قبل طلب رابط إعادة ضبط جديد، وافتح أحدث رسالة وصلتك.");
    }
    if (btn) { btn.disabled = true; btn.textContent = "جارٍ إرسال رابط إعادة الضبط…"; }
    if (statusEl) statusEl.innerHTML = '<div class="notice"><span class="spinner"></span> جارٍ إرسال رابط إعادة ضبط كلمة المرور إلى ' + esc(email) + '…</div>';
    var timed = Promise.race([
      Cloud.resetPassword(email),
      new Promise(function (_, reject) {
        setTimeout(function () { reject(new Error("انتهت مهلة إرسال رابط إعادة الضبط (15 ثانية)؛ تحقق من الإنترنت ثم أعد المحاولة.")); }, RESET_TIMEOUT_MS);
      })
    ]);
    return timed.then(function () {
      store.set("passwordResetCooldown", { email: email, until: Date.now() + RESET_COOLDOWN_MS });
      if (statusEl) statusEl.innerHTML = '<div class="notice">✅ أُرسل رابط إعادة ضبط كلمة المرور إلى ' + esc(email) +
        '. افتح أحدث رسالة فقط واضغط الرابط لتعيين كلمة جديدة، ثم عد وسجّل دخولك. إن لم تجدها فافحص البريد المزعج.</div>';
      toast("أُرسل رابط إعادة ضبط كلمة المرور إلى بريدك؛ افتح أحدث رسالة فقط.");
      startResetCooldown(btn, email);
    }).catch(function (e) {
      var msg = Cloud.errAr(e);
      // A burst of requests locks Firebase reset mail too; cool down so
      // repeated clicks cannot cancel the newest usable link.
      if ((e && e.code) === "auth/too-many-requests")
        store.set("passwordResetCooldown", { email: email, until: Date.now() + RESET_COOLDOWN_MS });
      if (statusEl) statusEl.innerHTML = '<div class="notice err">تعذر إرسال رابط إعادة الضبط: ' + esc(msg) + '</div>';
      toast("تعذر إرسال رابط إعادة الضبط: " + msg);
      startResetCooldown(btn, email);
    });
  }
  function startResetCooldown(btn, email) {
    if (!btn) return;
    var saved = store.get("passwordResetCooldown", null);
    if (!saved || saved.email !== email || saved.until <= Date.now()) {
      btn.disabled = false; btn.textContent = "نسيت كلمة المرور؟"; return;
    }
    var tick = function () {
      var left = Math.ceil((saved.until - Date.now()) / 1000);
      if (left <= 0 || !btn.isConnected) {
        clearInterval(timer);
        if (btn.isConnected) { btn.disabled = false; btn.textContent = "نسيت كلمة المرور؟"; }
        return;
      }
      btn.disabled = true;
      btn.textContent = "نسيت كلمة المرور؟ (رابط جديد بعد " + left + " ثانية)";
    };
    var timer = setInterval(tick, 1000); tick();
  }



  // ---- home speed dashboard: real agent measurement, dynamic chart ----
  function homeSpeedHistory() { return store.get("homeSpeedHistory", []); }
  function renderHomeSpeed(sample) {
    var hist = homeSpeedHistory();
    var last = sample || hist[hist.length - 1] || null;
    var d = $("#homeSpeedDown"), u = $("#homeSpeedUp"), pg = $("#homeSpeedPing");
    if (d) d.textContent = last ? last.down : "--";
    if (u) u.textContent = last ? last.up : "--";
    if (pg) pg.textContent = last && last.ping != null ? last.ping : "--";
    var ks = $("#kpiSpeed"); if (ks) ks.textContent = last ? last.down : "--";
    var nd = $("#homeNetDown"); if (nd) nd.textContent = last ? last.down + " Mbps" : "--";
    var nu = $("#homeNetUp"); if (nu) nu.textContent = last ? last.up + " Mbps" : "--";
    var np = $("#homeNetPing"); if (np) np.textContent = last && last.ping != null ? last.ping + " ms" : "--";
    var chart = $("#homeSpeedChart");
    if (chart) {
      if (!hist.length) chart.innerHTML = "<p>لا سجل سرعة بعد — اضغط «افحص السرعة الآن» لقياس حقيقي أول.</p>";
      else {
        var max = Math.max.apply(null, hist.map(function (x) { return Math.max(x.down || 0, x.up || 0); })) * 1.15 || 1;
        var W = 640, H = 180;
        function pts(key) {
          if (hist.length === 1) return "0," + (H - 20 - (hist[0][key] || 0) / max * (H - 40)) +
            " " + W + "," + (H - 20 - (hist[0][key] || 0) / max * (H - 40));
          return hist.map(function (x, i) {
            return (i / (hist.length - 1) * W) + "," + (H - 20 - (x[key] || 0) / max * (H - 40));
          }).join(" ");
        }
        chart.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart speed-chart" role="img" ' +
          'aria-label="رسم بياني ديناميكي لسرعة التنزيل والرفع">' +
          '<polyline class="speed-line down" points="' + pts("down") + '" fill="none" stroke="var(--brand)" stroke-width="4"/>' +
          '<polyline class="speed-line up" points="' + pts("up") + '" fill="none" stroke="var(--accent)" stroke-width="4"/>' +
          hist.map(function (x, i) {
            var cx = hist.length === 1 ? W / 2 : i / (hist.length - 1) * W;
            return '<circle cx="' + cx + '" cy="' + (H - 20 - (x.down || 0) / max * (H - 40)) + '" r="5" fill="var(--brand)"/>';
          }).join("") + "</svg>" +
          '<p><span class="badge">تنزيل Mbps</span> <span class="badge demo">رفع Mbps</span> ' +
          "آخر قياس حقيقي: " + esc(last.at || "--") + "</p>";
      }
    }
    var histEl = $("#homeSpeedHistory");
    if (histEl) histEl.innerHTML = hist.length
      ? "<h4>سجل آخر القياسات</h4><ul>" + hist.slice(-5).reverse().map(function (x) {
          return "<li>" + esc(x.at || "--") + " — تنزيل <strong>" + x.down + "</strong> Mbps، رفع <strong>" +
            x.up + "</strong> Mbps، بنق <strong>" + (x.ping == null ? "--" : x.ping + "ms") + "</strong></li>";
        }).join("") + "</ul>"
      : "";
  }
  function bindHomeSpeed() {
    var btn = $("#homeSpeedBtn"); if (!btn) return;
    renderHomeSpeed(null); updateFreeCounters();
    btn.onclick = function () {
      var status = $("#homeSpeedStatus");
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner light"></span> جارٍ فحص السرعة الحقيقي…';
      if (status) status.innerHTML = '<div class="notice"><span class="spinner"></span> نقيس التنزيل والرفع والبنق باتصالات متوازية نحو 15 ثانية (حتى ~125 ميغابايت بيانات)؛ لا تغلق الصفحة.</div>';
      function browserSpeed() {
        // Parallel streams + steady-window rate (warmup discarded),
        // mirroring the agent: one small fetch under-read a 206 Mbps
        // line as 28.5. Browser HTTP/2 may still share one connection
        // to Cloudflare, so the agent path stays the reference.
        function steady(samples, warmup) {
          var last = samples[samples.length - 1];
          if (last[0] <= warmup) return Math.round(last[1] * 8 / Math.max(last[0], 0.001) / 1e5) / 10;
          var bw = samples[0][1];
          for (var i = 1; i < samples.length; i++) {
            if (samples[i][0] >= warmup) {
              var t0 = samples[i - 1][0], b0 = samples[i - 1][1], t1 = samples[i][0], b1 = samples[i][1];
              bw = b0 + (b1 - b0) * ((warmup - t0) / Math.max(t1 - t0, 1e-9));
              break;
            }
          }
          return Math.round(Math.max(last[1] - bw, 0) * 8 / (last[0] - warmup) / 1e5) / 10;
        }
        function transfer(kind, cap, maxSec, warmup, streams) {
          return new Promise(function (resolve, reject) {
            var total = 0, samples = [[0, 0]], t0 = performance.now(), stop = false, finished = 0;
            var ctrl = window.AbortController ? new AbortController() : null;
            var payload = kind === "up" ? new Uint8Array(524288) : null;
            function worker() {
              if (stop) { finished++; return; }
              if (kind === "down") {
                fetch("https://speed.cloudflare.com/__down?bytes=10000000&r=" + Date.now() + Math.random(),
                  { cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
                  .then(function (r) {
                    if (!r.body || !r.body.getReader) {
                      return r.arrayBuffer().then(function (b) { total += b.byteLength; worker(); });
                    }
                    var reader = r.body.getReader();
                    (function read() {
                      reader.read().then(function (res) {
                        if (res.done) { worker(); return; }
                        total += res.value.byteLength;
                        if (stop) { try { reader.cancel(); } catch (e) {} finished++; return; }
                        read();
                      }).catch(function () { if (!stop) finished++; });
                    })();
                  }).catch(function () { if (!stop) finished++; });
              } else {
                fetch("https://speed.cloudflare.com/__up",
                  { method: "POST", body: payload, cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
                  .then(function () { total += payload.byteLength; worker(); })
                  .catch(function () { if (!stop) finished++; });
              }
            }
            for (var i = 0; i < streams; i++) worker();
            var iv = setInterval(function () {
              var el = (performance.now() - t0) / 1000;
              samples.push([el, total]);
              if (total >= cap || el >= maxSec || finished >= streams) {
                clearInterval(iv); stop = true;
                if (ctrl) { try { ctrl.abort(); } catch (e) {} }
                if (total <= 0) reject(new Error("تعذر نقل بيانات القياس"));
                else resolve(steady(samples, warmup));
              }
            }, 100);
          });
        }
        function pingOnce() {
          var t0 = performance.now();
          return fetch("https://speed.cloudflare.com/__down?bytes=1000&r=" + Date.now(), { cache: "no-store" })
            .then(function (r) { return r.arrayBuffer(); })
            .then(function () { return performance.now() - t0; });
        }
        return pingOnce().then(function (p1) {
          return pingOnce().then(function (p2) {
            return pingOnce().then(function (p3) {
              var ping = Math.round([p1, p2, p3].sort(function (a, b) { return a - b; })[1]);
              return transfer("down", 100000000, 8, 1.2, 8).then(function (down) {
                return transfer("up", 25000000, 7, 1.0, 6).then(function (up) {
                  return { ok: true, sample: { down: down, up: up, ping: ping, at: Date.now(), source: "browser" } };
                });
              });
            });
          });
        });
      }
      var isMobile = window.matchMedia && window.matchMedia("(max-width: 820px)").matches;
      (isMobile ? browserSpeed() : ensurePaired(status).then(function () { return agentPost("/api/speedtest", {}, 65000); })
        .catch(function () { return browserSpeed(); }))
        .then(function (r) {
          if (!r.ok) throw new Error(r.error || "تعذر قياس السرعة");
          var sample = r.sample;
          var hist = (r.speedHistory && r.speedHistory.length) ? r.speedHistory
            : C.recordSpeed(homeSpeedHistory(), sample);
          store.set("homeSpeedHistory", hist.slice(-30));
          renderHomeSpeed(sample);
          window.dispatchEvent(new CustomEvent("netpro-speed",{detail:{sample:sample}}));
          if (status) status.innerHTML = '<div class="notice">✅ اكتمل فحص السرعة الحقيقي: تنزيل <strong>' +
            sample.down + ' Mbps</strong>، رفع <strong>' + sample.up + ' Mbps</strong>، بنق <strong>' +
            (sample.ping == null ? "--" : sample.ping + "ms") + '</strong>.</div>';
          toast("فحص السرعة الحقيقي: تنزيل " + sample.down + " Mbps، رفع " + sample.up + " Mbps" + (sample.source === "browser" ? " — قياس من متصفح جهازك مباشرة دون وسيط." : "."));
        }).catch(function (e) {
          window.dispatchEvent(new CustomEvent("netpro-speed",{detail:{error:e.message}}));
          if (status) status.innerHTML = '<div class="notice err">تعذر فحص السرعة: ' + esc(e.message) +
            ' الخطوة التالية: تأكد من الإنترنت وأن الوسيط يعمل في الخلفية، ثم أعد المحاولة. لم نعرض أي قيمة وهمية.</div>';
          toast("تعذر فحص السرعة: " + e.message);
        }).then(function () {
          btn.disabled = false; btn.textContent = "افحص السرعة الآن";
        });
    };
  }
  bindHomeSpeed();

  // ---- live Riyadh clock + Tak Alkhaleej latest episode ----
  function startClock() {
    var el = $("#liveClock"); if (!el) return;
    function tick() {
      var now = new Date();
      try {
        var time = new Intl.DateTimeFormat("ar-SA", { timeZone: "Asia/Riyadh",
          hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(now);
        var greg = new Intl.DateTimeFormat("ar-SA", { timeZone: "Asia/Riyadh",
          weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
        var hijri = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { timeZone: "Asia/Riyadh",
          day: "numeric", month: "long", year: "numeric" }).format(now);
        el.textContent = "🕐 " + time + " بتوقيت الرياض — " + greg + " — " + hijri;
        var fu = $("#footerUpdated"); if (fu) fu.textContent = time + " " + greg;
      } catch (e) { el.textContent = now.toLocaleString("ar-SA"); }
    }
    tick(); setInterval(tick, 1000);
  }
  startClock();
  // ---- unified login: one «دخول» button, owner vs subscriber by email ----
  function signedInRole() {
    if (ownerSession && cloudUser && Cloud && Cloud.isOwner(cloudUser))
      return { kind: "owner", label: "حسين — Administrator" };
    if (subscriberSession && state.account)
      return { kind: "subscriber", label: state.account.name + " — مشترك" };
    if (cloudUser && Cloud && Cloud.isOwner(cloudUser) && cloudUser.emailVerified)
      return { kind: "owner", label: "حسين — Administrator" };
    return null;
  }
  function updateAuthButton() {
    var btn = $("#authBtn"), chip = $("#authUserChip"); if (!btn) return;
    var role = signedInRole();
    btn.textContent = role ? "خروج" : "دخول";
    btn.setAttribute("aria-label", role ? "خروج من الحساب" : "دخول");
    if (chip) {
      chip.textContent = role ? role.label : "";
      chip.classList.toggle("hidden", !role);
    }
  }
  function signOutAll() {
    var done = function () {
      ownerSession = false; subscriberSession = false;
      state.account = null; cloudProfile = null; state.systemUser = null; cloudUser = null;
      updateAuthButton(); show("home");
      toast("خرجت من الحساب ومُسحت جلستك من هذا الجهاز فقط؛ اشتراكك المدفوع — إن وجد — مستمر حتى نهاية مدته ولم يُلغَ.");
    };
    if (Cloud && Cloud.ready) Cloud.signOut().then(done).catch(done); else done();
  }
  function bindAuthButton() {
    var btn = $("#authBtn"); if (!btn) return;
    btn.onclick = function () {
      if (signedInRole()) signOutAll(); else openAuthModal("login");
    };
    updateAuthButton();
  }
  function ownerSignInFlow(pw, remember) {
    return Cloud.signIn(OWNER_EMAIL, pw, remember).then(function (u) {
      if (!u.emailVerified) {
        return Cloud.sendVerify(u).then(function () { return Cloud.signOut(); })
          .then(function () { throw new Error("بريد Administrator غير موثّق بعد؛ أعدنا إرسال رسالة التوثيق إلى بريدك. وثّقه ثم سجّل دخولك."); });
      }
      ownerSession = true; cloudUser = u; Cloud.loginLog({email:u.email,role:"super_admin"});
      return Cloud.ensureOwnerRecord().catch(function () {})
        .then(function () { return loadPricing(); })
        .then(function (pricing) {
          if (pricing && pricing.plans) return null;
          return Cloud.savePricing({ plans: defaultPlans(), annualDiscountPercent: 0, trialDays: 14 })
            .then(function () { return loadPricing(); });
        }).catch(function () {})
        .then(function () {
          updateAuthButton(); closeAuthModal(); show("owner");
          toast("أهلًا حسين، دخلت لوحة Administrator." + (remember ? " جلستك محفوظة على هذا الجهاز." : " جلستك لهذا المتصفح فقط."));
        });
    });
  }
  function renderAuth() {
    var box = $("#authBox"); if (!box) return;
    updateAuthButton();
    var role = signedInRole();
    if (role && role.kind === "owner") {
      box.innerHTML = '<div class="card"><h3>أهلًا حسين ✅</h3>' +
        ownerPlanCardHtml() + '<p>أنت داخل بصفتك <strong>Administrator الأساسي</strong> (' + OWNER_EMAIL + ').</p>' +
        '<div class="row"><button class="btn" id="authGoSystemOwner">دخول نظام الشبكة — كل الخدمات</button>' +
        '<button class="btn ghost" id="authGoOwner">إدارة البوابة</button>' +
        '<button class="btn ghost" id="authLogout">خروج</button></div></div>';
      box.querySelector("#authGoOwner").onclick = function () { show("owner"); };
      box.querySelector("#authGoSystemOwner").onclick = function () { show("system"); }; bindGo(box);
      box.querySelector("#authLogout").onclick = signOutAll;
      return;
    }
    if (role && role.kind === "subscriber") {
      box.innerHTML = '<div class="card"><h3>أهلًا ' + esc(state.account.name) + ' ✅</h3>' +
        '<p>أنت داخل حساب اشتراكك (' + esc(state.account.email) + ').</p>' +
        '<div class="row"><button class="btn" id="authGoSystem">دخول نظام الشبكة</button>' +
        '<button class="btn ghost" data-go="subscribe">حساب الاشتراك والترقية والدعم</button>' +
        '<button class="btn ghost" id="authLogout">خروج</button></div></div>';
      box.querySelector("#authGoSystem").onclick = function () { show("system"); };
      box.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { show(b.dataset.go); }; });
      box.querySelector("#authLogout").onclick = signOutAll;
      return;
    }
    box.innerHTML = '<div class="card"><h3>دخول</h3>' +
      '<p>أدخل بريدك وكلمة مرورك؛ يميّز النظام Administrator عن المشترك تلقائيًا بالبريد.</p>' +
      '<form id="authLoginForm" method="post" autocomplete="on">' +
      '<label>البريد الإلكتروني</label><input id="authEmail" name="username" type="email" dir="ltr" autocomplete="username" placeholder="بريد حسابك">' +
      '<label>كلمة المرور</label><div class="pw"><input id="authPass" name="password" type="password" autocomplete="current-password"><button type="button" data-eye="authPass" aria-label="إظهار كلمة المرور">👁</button></div>' +
      rememberHtml("authRemember") +
      '<p><button class="btn" id="authLoginBtn" type="submit">دخول</button></p>' +
      '<p id="authOwnerFirst" class="hidden">أول مرة لدى Administrator؟ ' +
      '<button class="btn ghost" id="authOwnerSetPass" type="button">ضبط كلمة المرور وتوثيق البريد</button></p>' +
      '<div id="authResetStatus" aria-live="polite"></div></form></div>';
    bindEyes(box); bindRemember(box, "authRemember");
    box.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { show(b.dataset.go); }; });
    var emailEl = box.querySelector("#authEmail");
    emailEl.oninput = function () {
      box.querySelector("#authOwnerFirst").classList.toggle("hidden",
        emailEl.value.trim().toLowerCase() !== OWNER_EMAIL);
    };
    box.querySelector("#authOwnerSetPass").onclick = function () {
      var pw = box.querySelector("#authPass").value;
      if (pw.length < 8) return toast("كلمة المرور 8 أحرف على الأقل.");
      Cloud.signUp(OWNER_EMAIL, pw, rememberValue(box, "authRemember"))
        .then(function (u) { return Cloud.sendVerify(u); })
        .then(function () { return Cloud.signOut(); })
        .then(function () { toast("ضُبطت كلمة مرور Administrator وأُرسل بريد التوثيق. وثّق بريدك ثم ادخل من زر «دخول»."); })
        .catch(function (e) { toast(Cloud.errAr(e)); });
    };
    box.querySelector("#authLoginForm").onsubmit = function (ev) {
      ev.preventDefault();
      var email = emailEl.value.trim().toLowerCase();
      var pw = box.querySelector("#authPass").value;
      if (!email) return toast("أدخل بريدك الإلكتروني.");
      if (!pw) return toast("أدخل كلمة المرور.");
      var remember = rememberValue(box, "authRemember");
      if (email === OWNER_EMAIL) {
        ownerSignInFlow(pw, remember).catch(function (e) { toast(Cloud.errAr(e)); });
        return;
      }
      Cloud.signIn(email, pw, remember)
        .then(function (u) { cloudUser = u; return loadCloudProfile(u); })
        .then(function () {
          updateAuthButton(); closeAuthModal(); show("system");
          toast("أهلًا " + state.account.name + "، دخلت حساب اشتراكك." +
            (remember ? " جلستك محفوظة على هذا الجهاز." : " جلستك لهذا المتصفح فقط."));
        })
        .catch(function (e) { toast(Cloud.errAr(e)); });
    };
  }

  // ---- platform owner: primary & sole, Firebase Auth, verified email ----
  var OWNER_EMAIL = "halshuhiyb@gmail.com";
  var ownerSession = false;
  function platformOwner() { return { email: OWNER_EMAIL, role: "platform_owner", primary: true }; }
  function renderOwner() {
    var box = $("#ownerBox"); if (!box) return;
    if (!Cloud || !Cloud.ready) {
      box.innerHTML = '<div class="card"><h3>دخول Administrator</h3><div class="notice err">' +
        esc(Cloud ? Cloud.initError : "Firebase غير محمّل") + ' حدّث الصفحة وتحقق من الإنترنت.</div></div>';
      return;
    }
    if (ownerSession && cloudUser && Cloud.isOwner(cloudUser)) {
      box.innerHTML = ownerPlanCardHtml() + '<div class="card"><h3>لوحة Administrator ✅</h3>' +
        '<p>أهلًا حسين — حسابك Administrator الأساسي الوحيد في Firebase: <strong dir="ltr">' + OWNER_EMAIL + '</strong> ' +
        '(مالك فقط، لا مشترك، ولا يدخل عدّ العملاء أو الإيرادات، ولا يرى شبكات المشتركين).</p>' +
        '<div class="row"><button class="btn ghost" id="ownerLogout">خروج Administrator</button></div>' +
        '<div id="ownerPanel"><p><span class="spinner"></span> جارٍ تحميل بيانات المنصة من Firestore…</p></div></div>';
      bindGo(box); renderOwnerPanel(box.querySelector("#ownerPanel"));
      box.querySelector("#ownerLogout").onclick = function () {
        Cloud.signOut().then(function () { ownerSession = false; cloudUser = null; updateAuthButton(); renderOwner(); toast("خرجت من لوحة Administrator ومُسحت جلستك من هذا الجهاز."); });
      };
      return;
    }
    box.innerHTML = '<div class="card"><h3>حساب Administrator منشأ ✅ — دخول Firebase</h3>' +
      '<p>حسابك Administrator الأساسي الوحيد: <strong dir="ltr">' + OWNER_EMAIL + '</strong>. ' +
      'أول مرة: اضبط كلمة مرورك بنفسك وسيصلك بريد توثيق؛ لا توجد كلمة مرور جاهزة في الكود، واللوحة لا تُفتح قبل توثيق بريدك.</p>' +
      '<form id="ownerLoginForm" method="post" autocomplete="on">' +
      '<label>بريد Administrator</label><input id="ownerEmail" name="username" type="email" dir="ltr" autocomplete="username" value="' + OWNER_EMAIL + '" readonly>' +
      '<label>كلمة المرور (8 أحرف على الأقل)</label><div class="pw"><input id="ownerPass" name="password" type="password" autocomplete="current-password"><button type="button" data-eye="ownerPass" aria-label="إظهار كلمة المرور">👁</button></div>' +
      rememberHtml("ownerRemember") +
      '<p><button class="btn" id="ownerLogin" type="submit">دخول لوحة Administrator</button> ' +
      '<button class="btn ghost" id="ownerSetPass" type="submit">أول مرة: ضبط كلمة المرور وتوثيق البريد</button> ' +
      '<button class="btn ghost" id="ownerReset" type="button">نسيت كلمة المرور؟</button></p>' +
      '<div id="ownerResetStatus" aria-live="polite"></div></form></div>';
    bindEyes(box); bindRemember(box, "ownerRemember");
    startResetCooldown(box.querySelector("#ownerReset"), OWNER_EMAIL);
    box.querySelector("#ownerLoginForm").onsubmit = function (ev) {
      ev.preventDefault();
      var action = ev.submitter && ev.submitter.id === "ownerSetPass" ? "set" : "login";
      if (action === "set") box.querySelector("#ownerSetPass").dataset.armed = "1";
      else box.querySelector("#ownerLogin").dataset.armed = "1";
    };
    box.querySelector("#ownerSetPass").onclick = function () {
      var pw = box.querySelector("#ownerPass").value;
      if (pw.length < 8) return toast("كلمة المرور 8 أحرف على الأقل.");
      Cloud.signUp(OWNER_EMAIL, pw, rememberValue(box, "ownerRemember")).then(function (u) { return Cloud.sendVerify(u); })
        .then(function () { return Cloud.signOut(); })
        .then(function () { toast("ضُبطت كلمة مرور Administrator وأُرسل بريد التوثيق إلى " + OWNER_EMAIL + ". افتح بريدك ووثّقه ثم عد وسجّل دخولك."); })
        .catch(function (e) { toast(Cloud.errAr(e)); });
    };
    box.querySelector("#ownerLogin").onclick = function () {
      var pw = box.querySelector("#ownerPass").value;
      if (!pw) return toast("أدخل كلمة مرور Administrator.");
      Cloud.signIn(OWNER_EMAIL, pw, rememberValue(box, "ownerRemember")).then(function (u) {
        if (!u.emailVerified) {
          return Cloud.sendVerify(u).then(function () { return Cloud.signOut(); })
            .then(function () { toast("بريد Administrator غير موثّق بعد؛ أعدنا إرسال رسالة التوثيق. وثّق بريدك ثم سجّل دخولك."); });
        }
        ownerSession = true;
        return Cloud.ensureOwnerRecord().catch(function () {})
          .then(function () { return loadPricing(); })
          .then(function (pricing) {
            if (pricing && pricing.plans) return null;
            return Cloud.savePricing({ plans: defaultPlans(), annualDiscountPercent: 0, trialDays: 14 })
              .then(function () { return loadPricing(); });
          })
          .catch(function () {})
          .then(function () {
            updateAuthButton(); renderOwner(); toast("أهلًا حسين، دخلت لوحة Administrator من Firebase." + (rememberValue(box, "ownerRemember") ? " جلستك محفوظة على هذا الجهاز." : " جلستك لهذا المتصفح فقط."));
          });
      }).catch(function (e) { toast(Cloud.errAr(e)); });
    };
    box.querySelector("#ownerReset").onclick = function () {
      requestPasswordReset(OWNER_EMAIL, this, box.querySelector("#ownerResetStatus"));
    };
  }
  // ---- subscriber login (Firebase Auth) ----
  var subscriberSession = false;
  function renderLogin() {
    var box = $("#loginBox"); if (!box) return;
    if (subscriberSession && state.account) {
      box.innerHTML = '<div class="card"><h3>أهلًا ' + esc(state.account.name) + ' ✅</h3>' +
        '<p>أنت داخل حساب اشتراكك السحابي (' + esc(state.account.email) + '). الخطوة التالية: دخول نظام الشبكة بصلاحية كل مختص.</p>' +
        '<div class="row"><button class="btn" id="loginGoSystem">دخول نظام الشبكة</button>' +
        '<button class="btn ghost" data-go="subscribe">حساب الاشتراك والترقية والدعم</button>' +
        '<button class="btn ghost" id="loginLogout">خروج المشترك</button></div></div>';
      box.querySelector("#loginGoSystem").onclick = function () { show("system"); };
      box.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { show(b.dataset.go); }; });
      box.querySelector("#loginLogout").onclick = function () {
        Cloud.signOut().then(function () {
          subscriberSession = false; state.account = null; cloudProfile = null; state.systemUser = null; cloudUser = null;
          updateAuthButton(); renderLogin(); toast("خرجت من الحساب ومُسحت جلستك من هذا الجهاز فقط؛ اشتراكك المدفوع مستمر حتى نهاية مدته.");
        });
      };
      return;
    }
    box.innerHTML = '<div class="card"><h3>دخول المشترك</h3>' +
      '<form id="loginForm" method="post" autocomplete="on">' +
      '<label>البريد الإلكتروني</label><input id="loginEmail" name="username" type="email" dir="ltr" autocomplete="username" placeholder="بريد حساب اشتراكك">' +
      '<label>كلمة المرور</label><div class="pw"><input id="loginPass" name="password" type="password" autocomplete="current-password"><button type="button" data-eye="loginPass" aria-label="إظهار كلمة المرور">👁</button></div>' +
      rememberHtml("loginRemember") +
      '<p><button class="btn" id="loginBtn" type="submit">دخول</button> <button class="btn ghost" id="loginReset" type="button">نسيت كلمة المرور؟</button></p>' +
      '<div id="loginResetStatus" aria-live="polite"></div></form>' +
      '<p>لا حساب بعد؟ <button class="btn ghost" data-go="subscribe">طلب اشتراك — تجربة مجانية 14 يومًا</button></p></div>';
    bindEyes(box); bindRemember(box, "loginRemember");
    box.querySelector("#loginForm").onsubmit = function (ev) { ev.preventDefault(); };
    box.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { show(b.dataset.go); }; });
    box.querySelector("#loginReset").onclick = function () {
      requestPasswordReset(box.querySelector("#loginEmail").value, this,
        box.querySelector("#loginResetStatus"));
    };
    box.querySelector("#loginBtn").onclick = function () {
      var email = box.querySelector("#loginEmail").value.trim().toLowerCase();
      if (email === OWNER_EMAIL) { show("auth"); return toast("هذا بريد Administrator؛ ادخل من لوحة «دخول» الموحدة وسيتعرف النظام عليك تلقائيًا."); }
      Cloud.signIn(email, box.querySelector("#loginPass").value, rememberValue(box, "loginRemember"))
        .then(function (u) { return loadCloudProfile(u); })
        .then(function () { updateAuthButton(); renderLogin(); toast("أهلًا " + state.account.name + "، دخلت حساب اشتراكك السحابي." + (rememberValue(box, "loginRemember") ? " جلستك محفوظة على هذا الجهاز." : " جلستك لهذا المتصفح فقط.")); })
        .catch(function (e) { toast(Cloud.errAr(e)); });
    };
  }
  function loadCloudProfile(u) {
    return Cloud.getSubscriber(u.uid).then(function (prof) {
      if (!prof) throw new Error("لا ملف اشتراك لهذا الحساب في Firestore؛ اطلب اشتراكًا أولًا.");
      cloudProfile = prof;
      state.account = { uid: u.uid, name: prof.name, mobile: prof.mobile, email: prof.email,
        marketingConsent: !!prof.marketingConsent, plan: prof.planName || "تجربة مجانية 14 يومًا",
        planId: prof.planId, status: prof.status, trialStart: prof.trialStart,
        referralCode: prof.referralCode || null, archived: !!prof.archived,
        expiresAt: prof.expiresAt || null, trialEndsAt: prof.trialEndsAt || null, autoRenew: prof.autoRenew, cancelRenewalAt: prof.cancelRenewalAt || null, paidAmount: prof.paidAmount || 0, billing: prof.billing || null,
        trialUsed: !!prof.trialUsed, serviceOverrides: prof.serviceOverrides || {},
        history: prof.history || [] };
      subscriberSession = true; Cloud.loginLog({email:u.email,role:"subscriber"});
      return Cloud.loadTenantSettings(u.uid).then(function (settings) {
        if (settings) store.set("servicesReal", settings);
      }).catch(function () {});
    });
  }
  // Single source of pricing: Firestore platform/pricing; defaults only
  // until the owner saves prices there.
  function defaultPlans() { return [
    { id:"basic",name:"الأساسية",price:19,desc:"شبكة واحدة: جدولة واي فاي وإدارة مواقع وتشخيص وتنبيهات.",services:["overview","devices","wifi","sites","alerts","diagnostics","support"],maxDevices:30,maxRouters:1,supportLevel:"أساسي",sortOrder:1 },
    { id:"advanced",name:"المتقدمة",price:29,desc:"التحكم بالسرعة والضيوف والتقارير.",services:["overview","devices","wifi","sites","speed","guests","alerts","reports","diagnostics","support"],maxDevices:60,maxRouters:2,supportLevel:"متقدم",sortOrder:2 },
    { id:"family",name:"العائلية",price:39,desc:"كل الشبكات والموسعات: سرعة أجهزة ومجموعات وتقارير ودعم أولوية.",services:C.SERVICE_CATALOG.map(function(x){return x.id;}),maxDevices:100,maxRouters:3,parental:true,supportLevel:"أولوية",sortOrder:3 },
    { id:"pro",name:"الاحترافية",price:59,desc:"جميع الخدمات المتقدمة وحدود أوسع ودعم أولوية.",services:C.SERVICE_CATALOG.map(function(x){return x.id;}),maxDevices:250,maxRouters:5,parental:true,supportLevel:"أولوية قصوى",sortOrder:4 }]; }
  function allPlatformPlans() { return ((pricingCache && pricingCache.plans) || defaultPlans())
    .map(function(pl,i){return C.normalizePlan(pl,i);})
    // No permanent free plan: legacy free/zero-price plans never render or save.
    .filter(function(pl){return pl.id!=="free"&&pl.price>0;})
    .sort(function(a,b){return a.sortOrder-b.sortOrder;}); }
  function platformPlans() { return allPlatformPlans().filter(function(pl){return pl.active&&!pl.archived;}); }
  function trialConfig() { var t=(pricingCache&&pricingCache.trial)||{};
    return { enabled:t.enabled!==false, days:14,
      services:C.trialServicesFor(t.services) }; }
  function platformSettings() { return (pricingCache&&pricingCache.settings)||{}; }
  function annualDiscount() { return pricingCache ? (+pricingCache.annualDiscountPercent || 0) : 0; }
  function vatRegistered() { return /^3\d{13}3$/.test(String((pricingCache && pricingCache.vatNumber) || "")); }
  function priceVatNote(price) {
    if (!price) return "";
    if (!vatRegistered()) return "<p>السعر المعلن نهائي دون ضريبة؛ لا رقم ضريبي صحيح مسجل.</p>";
    var tax = Math.round(price * 15 / 115 * 100) / 100;
    return "<p>السعر المعلن <strong>شامل ضريبة القيمة المضافة</strong> حسب قوانين هيئة الزكاة والضريبة؛ " +
      "تُستخرج منه في الفاتورة: خاضع " + (Math.round((price - tax) * 100) / 100) +
      " ر.س + ضريبة " + tax + " ر.س، دون أي إضافة فوق السعر المعلن عند الدفع.</p>";
  }
  function annualPrice(plan) { return C.subscriptionPricing(plan,"annual",annualDiscount(),null).finalPrice; }
  function loadPricing() {
    if (!Cloud || !Cloud.ready) { pricingConnection="unavailable"; return Promise.resolve(null); }
    return Cloud.getPricing().then(function (pricing) {
      pricingConnection=pricing&&pricing.plans?"connected":"empty";
      if (pricing && pricing.plans) { pricingCache = pricing; renderPlans(); }
      return pricing;
    }).catch(function () { pricingConnection="error"; return null; });
  }

  function subscriptionExpired() {
    if (!state.account) return false;
    return ["expired","cancelled","suspended","archived"].indexOf(C.effectiveSubscriptionStatus(state.account))!==-1;
  }
  function currentPlanObj() {
    if (!state.account) return null;
    return platformPlans().filter(function (pl) { return pl.id === state.account.planId; })[0] || null;
  }
  function topPlan() {
    return platformPlans().slice().sort(function (a, b) { return (+b.price || 0) - (+a.price || 0); })[0] || null;
  }
  function ownerPlanCardHtml() {
    var top = topPlan();
    return '<div class="card owner-plan-card"><h3>باقتي الحالية</h3>' +
      '<div class="price">Administrator</div>' +
      '<p><span class="badge">تعمل الآن</span> لك كامل مواصفات أعلى باقة' +
      (top ? ' «' + esc(top.name) + '»' : '') + ' بجميع خدماتها دون حدود مجانية ودون اشتراك، ' +
      'بالإضافة إلى إدارة البوابة. لا باقة اشتراك تشتريها، ولا تدخل عدّ العملاء أو الإيرادات، ولا ترى شبكات المشتركين.</p>' +
      '<p><button class="btn" type="button" data-go="system">استخدم كل خدمات أعلى باقة</button> ' +
      '<button class="btn ghost" type="button" data-go="owner">إدارة البوابة</button></p></div>';
  }
  function bindGo(scope) {
    scope.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { show(b.dataset.go); }; });
  }
  function subscriberPlanCardHtml() {
    var cur = currentPlanObj(), expired = subscriptionExpired();
    var name = state.account.status === "trial" && !expired ? "تجربة 14 يومًا — الخدمات الأساسية فقط" :
      (cur ? cur.name : state.account.plan);
    return '<div class="card current-plan-card"><h3>باقتي الحالية</h3><div class="price">' + esc(name) + '</div>' +
      '<p>' + (expired ? '<span class="badge off">انتهت الفترة</span> يحق لك الآن اختيار أي باقة تريدها.'
        : state.account.status === "trial" ? '<span class="badge">تجربة أساسية تعمل الآن</span> لا باقة مجانية دائمة؛ رقِّ قبل انتهاء 14 يومًا لاستمرار الخدمات وفتح الأعلى.'
        : '<span class="badge">تعمل الآن</span> لا اشتراك جديد بباقتك الحالية؛ متاح تمديدها بنفس الباقة أو الترقية أثناء اشتراكك.') +
      '</p></div>';
  }
  function syncAccountPlans(){var a=$("#plansGrid"),b=$("#accountPlansGrid");if(a&&b){b.innerHTML=a.innerHTML;bindGo(b);b.querySelectorAll("[data-plan-action]").forEach(function(x){x.onclick=function(){show("subscribe");toast("اختر مدة الاشتراك والكوبون ثم اضغط زر باقتك لإرسال الطلب لاعتماد Administrator.");};});}}
  function renderPlans() {
    var grids = [$("#plansGrid"), $("#accountPlansGrid")].filter(Boolean); if (!grids.length) return; var g = grids[0];
    var role = signedInRole();
    if (role && role.kind === "owner") {
      g.innerHTML = ownerPlanCardHtml() + platformPlans().map(function (pl) {
        return '<div class="card"><h3>' + esc(pl.name) + '</h3><div class="price">' + pl.price +
          ' ر.س' + (pl.price ? '<small>/شهر</small>' : '') + '</div>' + priceVatNote(pl.price) +
          '<p>' + esc(pl.desc) + '</p><p><span class="badge off">للمشتركين فقط — أنت Administrator</span> ' +
          '<button class="btn ghost" data-go="owner">إدارة هذه الباقة من لوحتي</button></p></div>';
      }).join("");
      g.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { show(b.dataset.go); }; });
      syncAccountPlans(); return;
    }
    var cur = currentPlanObj(), expired = subscriptionExpired();
    var opts = { isOwner: false, status: state.account ? state.account.status : null,
      currentPlanId: state.account ? state.account.planId : null, expired: expired };
    g.innerHTML = (state.account ? subscriberPlanCardHtml() : "") + platformPlans().map(function (pl) {
      var act = state.account ? C.planActionFor(opts, pl, cur) : null;
      var btn;
      if (!state.account) btn = '<button class="btn" data-go="subscribe">سجّل وابدأ تجربة 14 يومًا أساسية</button>';
      else if (act.disabled) btn = '<span class="badge off">' + esc(act.label) + '</span>';
      else btn = '<button class="btn" data-plan-action="' + act.action + '"">' + esc(act.label) + '</button>';
      return '<div class="card"><h3>' + esc(pl.name) + (act && act.current ? ' <span class="badge">باقتي الحالية</span>' : '') + '</h3><div class="price">' + pl.price +
        ' ر.س' + (pl.price ? '<small>/شهر</small>' : '') + '</div>' +
        (pl.price ? '<p>سنويًا: <strong>' + annualPrice(pl) + ' ر.س</strong>' +
          (annualDiscount() ? ' (خصم سنوي ' + annualDiscount() + '٪؛ ويمكن منح كود خصم للسنوي من إعدادات الأكواد دون جمع الخصمين)' : ' (يمكن منح كود خصم للاشتراك السنوي من إعدادات الأكواد)') + '</p>' : '') +
        priceVatNote(pl.price) + '<p>' + esc(pl.desc) + '</p><p class="plan-actions">' + btn + '</p></div>';
    }).join("");
    g.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { show(b.dataset.go); }; });
    g.querySelectorAll("[data-plan-action]").forEach(function (b) {
      b.onclick = function () { show("subscribe"); toast("اختر مدة الاشتراك والكوبون ثم اضغط زر باقتك لإرسال الطلب لاعتماد Administrator."); };
    });
    syncAccountPlans();
  }
  renderPlans();

  // ---- Saudi modem database UI: auto-detection primary, manual fallback ----
  function modemAuthLabel(authType) {
    return authType === "password-only" ? "كلمة مرور فقط" : "اسم مستخدم وكلمة مرور";
  }
  function modemOptionsHtml(selected, onlyEntryIds) {
    var groups = {};
    C.MODEM_DATABASE.forEach(function (e) {
      if (onlyEntryIds && onlyEntryIds.indexOf(e.id) === -1) return;
      var g = e.category + " — " + e.manufacturer;
      groups[g] = groups[g] || [];
      e.models.forEach(function (model) {
        var value = e.id + "::" + model;
        groups[g].push('<option value="' + esc(value) + '"' + (value === selected ? " selected" : "") + ">" +
          esc(e.manufacturer + " " + model + " — " + e.isp.join("/") + " — " + modemAuthLabel(e.authType)) + "</option>");
      });
    });
    return Object.keys(groups).map(function (g) {
      return '<optgroup label="' + esc(g) + '">' + groups[g].join("") + "</optgroup>";
    }).join("");
  }
  function dynamicModemFieldsHtml(prefix, sel) {
    sel = sel || { mode: "auto", selection: "auto", address: "", username: "" };
    if (!sel.selection || sel.selection === "auto") {
      return '<div class="row"><div><label>عنوان المودم (اختياري للكشف)</label>' +
        '<input id="' + prefix + 'Addr" dir="ltr" placeholder="اتركه فارغًا ليكشف النظام عناوين القاعدة" value="' + esc(sel.address || "") + '"></div></div>' +
        "<p><strong>الكشف التلقائي هو الأساسي:</strong> سيتعرف النظام على عائلة مودمك وطرازه دون كلمة مرور، " +
        "ثم تظهر حقول الدخول حسب نوعه فقط. الاختيار اليدوي احتياطي عند تعذر الكشف.</p>";
    }
    var f = C.modemLoginFields(sel.selection);
    var addr = sel.address || f.gateways[0] || "";
    var html = '<div class="row"><div><label>عنوان المودم</label><input id="' + prefix + 'Addr" dir="ltr" value="' + esc(addr) + '">' +
      "<small>عناوين هذا الطراز في القاعدة: " + esc(f.gateways.join(" أو ")) + "</small></div>";
    if (f.fields.indexOf("username") !== -1)
      html += '<div><label>اسم مستخدم المودم</label><input id="' + prefix + 'User" dir="ltr" autocomplete="off" value="' +
        esc(sel.username || f.usernameHint || "") + '"><small>قيمة مقترحة من القاعدة قابلة للتعديل؛ ليست كلمة مرور.</small></div>';
    html += '<div><label>كلمة مرور المودم</label><div class="pw"><input id="' + prefix +
      'Pass" type="password" autocomplete="off"><button type="button" data-eye="' + prefix + 'Pass">👁</button></div>' +
      "<small>" + esc(f.passwordHint) + "</small></div></div>" +
      "<p>" + esc(f.entry.manufacturer + " " + f.modelName) + " — " + esc(f.family.label) + " — الدخول: <strong>" +
      esc(modemAuthLabel(f.authType)) + "</strong>. " + esc(f.family.note) +
      " كلمة المرور تذهب للوسيط على جهازك فقط ولا تُحفظ في المتصفح أو السحابة أو أي رابط.</p>";
    return html;
  }
  function applyDetection(sel, detection) {
    sel.detection = detection || null; sel.candidates = [];
    if (!detection) return false;
    sel.address = detection.address || sel.address || "";
    var entryId = detection.entryId || ((detection.candidates || []).length === 1 ? detection.candidates[0].entryId : "");
    if (entryId) {
      var entry = C.modemEntry(entryId);
      var hint = String(detection.modelHint || "");
      var model = entry && entry.models.indexOf(hint) !== -1 ? hint :
        (entry ? (entry.models.filter(function (m) {
          var base = m.replace(/\s*\([^)]*\)\s*/g, " ").trim();
          return hint && (m.indexOf(hint) !== -1 || hint.indexOf(base) !== -1);
        })[0] || (entry.models.length === 1 ? entry.models[0] : "")) : "");
      if (model) {
        sel.mode = "auto"; sel.selection = entryId + "::" + model;
        sel.username = entry.usernameHint || "";
        return true;
      }
    }
    sel.candidates = detection.candidates || [];
    return false;
  }
  function detectionHint(result) {
    var gateways = (result && result.gateways) || [];
    var checked = (result && result.checkedAddresses) || [];
    return (gateways.length ? "بوابة الجهاز: " + gateways.join("، ") + ". " : "") +
      (checked.length ? "العناوين المفحوصة: " + checked.join("، ") + ". " : "") +
      "تأكد أن الجهاز متصل بشبكة المودم، أو أدخل عنوان صفحة المودم يدويًا. لم تُرسل كلمة مرور أثناء الكشف.";
  }
  function collectModemCreds(prefix, sel) {
    var addrEl = $("#" + prefix + "Addr"), userEl = $("#" + prefix + "User"), passEl = $("#" + prefix + "Pass");
    var resolved = sel.selection && sel.selection !== "auto" ? C.resolveModem(sel.selection) : null;
    return { selection: sel.selection || "auto",
      entryId: resolved ? resolved.entry.id : "", modelName: resolved ? resolved.modelName : "",
      model: resolved ? resolved.entry.id : "auto",
      address: addrEl ? addrEl.value.trim() : (sel.address || ""),
      username: userEl ? userEl.value.trim() : "",
      password: passEl ? passEl.value : "" };
  }
  // ---- modem wizard: step by step, verified before advancing (v3.12.5); old agent gets update file in-step ----
  // One next button. A step is marked done only after its real check
  // passes, with completion time; failure stays on the same step with an
  // explicit reason, a fix step and retry. Final summary lists every op.
  var WIZ_STEPS = [
    { id: "support", title: "الكشف التلقائي", sub: "الأساسي دون كلمة مرور", next: "ابدأ الكشف التلقائي" },
    { id: "agent", title: "شغّل الوسيط", sub: "زر واحد", next: "شغّل الوسيط الآن" },
    { id: "pair", title: "اقتران تلقائي", sub: "دون نسخ رمز", next: "اقترن بالوسيط الآن" },
    { id: "modem", title: "بيانات المودم", sub: "حسب نوعه المكتشف", next: "اتصل بالمودم الآن" },
    { id: "verify", title: "تحقق واعرض", sub: "أجهزة حقيقية أو --", next: "تحقق واعرض الأجهزة" }
  ];
  var wiz = null;
  var wizWatchTimer = null;
  function wizStopWatch() { if (wizWatchTimer) { clearInterval(wizWatchTimer); wizWatchTimer = null; } }
  function wizReset() {
    wizStopWatch();
    wiz = { step: 0, busy: false, verdict: null, devices: null, agentFix: false, watching: false,
      modem: { mode: "auto", selection: "auto", address: "", username: "", detection: null, candidates: [] },
      steps: WIZ_STEPS.map(function () { return { state: "pending", at: null, detail: "" }; }) };
    wiz.steps[0].state = "active";
    $("#capResult").innerHTML = ""; $("#supportRequestBox").innerHTML = "";
    wizRender();
  }
  function wizNow() { return new Date().toLocaleTimeString("ar-SA"); }
  function wizRender() {
    var flow = $("#wizFlow"); if (!flow) return;
    flow.innerHTML = WIZ_STEPS.map(function (s, i) {
      var st = wiz.steps[i];
      var mark = st.state === "done" ? "✓" : (st.state === "failed" ? "⚠" : String(i + 1));
      var cls = st.state === "done" ? "done" : (st.state === "failed" ? "failed" : (i === wiz.step ? "active" : ""));
      return '<li class="' + cls + '"><strong>' + mark + "</strong><span>" + esc(s.title) + "</span><small>" +
        esc(st.state === "done" ? "تمت ✅" : (st.state === "failed" ? "فشلت — أعد المحاولة" : s.sub)) + "</small>" +
        (st.at ? '<small class="wiz-time">وقت الإتمام: ' + esc(st.at) + "</small>" : "") + "</li>";
    }).join("");
    var panel = $("#wizPanel"), next = $("#wizNext");
    var i = wiz.step, st = wiz.steps[i];
    if (i >= WIZ_STEPS.length) {
      panel.innerHTML = '<div class="wiz-summary"><h3>✅ ملخص نهائي — تمت جميع العمليات</h3><ol>' +
        WIZ_STEPS.map(function (s, j) {
          return "<li>✅ " + esc(s.title) + " — " + esc(wiz.steps[j].detail || "تم") +
            " <small>(وقت الإتمام: " + esc(wiz.steps[j].at || "--") + ")</small></li>";
        }).join("") + "</ol>" +
        "<p>الوسيط يعمل في الخلفية بصمت دون نبضات، وجلسة المودم في ذاكرته فقط. التحكم بالكتابة ينتظر إثبات دعم الطراز حيًا.</p>" +
        (wiz.verdict && !wiz.verdict.canSubscribe
          ? "<p><strong>مودمك غير مدعوم للتحكم بعد، وخدماتك المجانية المذكورة في الخطوة الأولى تعمل وتتابع بها.</strong></p>" : "") +
        '<p><button class="btn" data-go="subscribe">ابدأ تجربتك 14 يومًا بالخدمات الأساسية</button></p></div>';
      panel.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { show(b.dataset.go); }; });
      next.classList.add("hidden"); return;
    }
    next.classList.remove("hidden");
    var bodies = [
      '<div class="notice"><strong>الكشف التلقائي هو الأساسي:</strong> بعد تشغيل الوسيط والاقتران سيتعرف النظام على مودمك من قاعدة المودمات السعودية دون كلمة مرور، ثم يعرض حقول الدخول حسب نوعه فقط.</div>' +
        '<label><input type="radio" name="wizModemMode" value="auto" checked> كشف تلقائي (موصى به)</label> ' +
        '<label><input type="radio" name="wizModemMode" value="manual"> اختيار يدوي احتياطي عند تعذر الكشف</label>' +
        '<div id="wizManualBox" class="hidden"><label for="capSel">طراز المودم من قاعدة المودمات السعودية</label><select id="capSel"></select>' +
        "<p>القاعدة منظمة بالمزود والفئة والشركة والطراز والعائلة والعنوان وطريقة الدخول، دون أي كلمة مرور افتراضية.</p></div>",
      "<p>نشغّل الوسيط المحلي على جهازك أو نكتشفه إن كان يعمل أصلًا في الخلفية، ونتحقق من رده وإصداره قبل الانتقال.</p>" +
        '<div class="notice warn"><strong>ملف التحديث والربط هنا لإتمام هذه الخطوة:</strong> إن لم يكن الوسيط مثبتًا أو كان إصداره قديمًا، اضغط الزر لتنزيل الملف ثم شغّله مرة واحدة من التنزيلات؛ بعدها نعيد التحقق تلقائيًا هنا ونتابع المعالج.' +
        '<p><a class="btn warn" id="wizAgentUpdate" href="NetPro-Setup.bat" download>⬇ نزّل وشغّل ملف التحديث والربط الآن</a></p>' +
        '<small id="wizWatchNote">' + "عند الضغط يبدأ عدّاد إعادة التحقق التلقائية." + "</small></div>",
      "<p>اقتران تلقائي آمن بالوسيط دون أي رمز تنسخه، ونتحقق منه بطلب مصادق فعلي قبل الانتقال.</p>",
      dynamicModemFieldsHtml("wiz", wiz.modem) +
        ((wiz.modem.candidates || []).length > 0
          ? '<div class="notice warn"><strong>كُشفت العائلة تلقائيًا والطراز غامض؛ الاختيار اليدوي احتياطي الآن:</strong>' +
            '<label for="wizCandidateSel">اختر طرازك من المرشحين</label><select id="wizCandidateSel">' +
            '<option value="" selected disabled>اختر طراز المودم</option>' + modemOptionsHtml("", wiz.modem.candidates.map(function (c) { return c.entryId; })) + "</select></div>" : ""),
      "<p>نقرأ الأجهزة الحقيقية من الوسيط ونعرض عددها؛ إن لم توجد بعد تظهر «--» دون أي قيمة وهمية.</p>"
    ];
    panel.innerHTML = '<div class="wiz-step-card"><h3>الخطوة ' + (i + 1) + " من 5: " + esc(WIZ_STEPS[i].title) + "</h3>" +
      bodies[i] +
      (st.state === "done" ? '<div class="notice">✅ تمت هذه الخطوة في ' + esc(st.at) + " — " + esc(st.detail) + "</div>" : "") +
      (st.state === "failed" ? '<div class="notice err">⚠️ ' + esc(st.detail) + "</div>" : "") +
"</div>";
    if (i === 0) {
      var sel = $("#capSel");
      sel.innerHTML = modemOptionsHtml(wiz.modem.selection) +
        '<option value="other">أخرى — طراز غير مدرج</option>';
      if (wiz.modem.selection && wiz.modem.selection !== "auto") sel.value = wiz.modem.selection;
      panel.querySelectorAll('input[name="wizModemMode"]').forEach(function (r) {
        r.checked = r.value === wiz.modem.mode;
        r.onchange = function () {
          wiz.modem.mode = r.value;
          $("#wizManualBox").classList.toggle("hidden", r.value !== "manual");
        };
      });
      $("#wizManualBox").classList.toggle("hidden", wiz.modem.mode !== "manual");
    }
    if (i === 3) {
      var cand = $("#wizCandidateSel");
      if (cand) cand.onchange = function () {
        wiz.modem.mode = "manual"; wiz.modem.selection = cand.value; wiz.modem.candidates = [];
        var f = C.modemLoginFields(cand.value);
        wiz.modem.username = f.usernameHint || "";
        wizRender();
        $("#wizStatus").innerHTML = '<div class="notice">اخترت الطراز يدويًا كاحتياطي؛ حقول الدخول الآن حسب نوعه. أدخل كلمة مرورك ثم اضغط الاتصال.</div>';
      };
    }
    bindEyes(panel);
    var upd = $("#wizAgentUpdate");
    if (upd) upd.onclick = function () { wizWatchAgentUpdate(); };
    next.disabled = wiz.busy;
    if (i === 3 && st.state !== "done" && (!wiz.modem.selection || wiz.modem.selection === "auto"))
      WIZ_STEPS[3].next = "اكشف المودم تلقائيًا الآن";
    else WIZ_STEPS[3].next = "اتصل بالمودم الآن";
    next.innerHTML = wiz.busy ? '<span class="spinner light"></span> جارٍ التنفيذ والتحقق…'
      : (st.state === "done" ? "التالي: " + esc(WIZ_STEPS[i + 1] ? WIZ_STEPS[i + 1].title : "الملخص النهائي")
        : (st.state === "failed" ? "إعادة المحاولة: " + esc(WIZ_STEPS[i].title) : esc(WIZ_STEPS[i].next)));
  }
  function wizDone(detail) {
    var st = wiz.steps[wiz.step];
    st.state = "done"; st.at = wizNow(); st.detail = detail;
    wiz.busy = false; wizRender();
    $("#wizStatus").innerHTML = '<div class="notice">✅ تمت الخطوة ' + (wiz.step + 1) +
      " وتُحقق منها في " + esc(st.at) + ". اضغط «التالي» للمتابعة.</div>";
  }
  function wizFail(detail, opts) {
    var st = wiz.steps[wiz.step];
    st.state = "failed"; st.at = null; st.detail = detail;
    wiz.agentFix = !!(opts && opts.agentFix); wiz.watching = false;
    wiz.busy = false; wizRender();
    $("#wizStatus").innerHTML = '<div class="notice err">⚠️ لم تتم الخطوة ' + (wiz.step + 1) +
      "، ولم ننتقل للتالية. " + esc(detail) + "</div>";
  }
  function wizWatchAgentUpdate() {
    // User clicked the in-step update file: poll the agent automatically
    // (elapsed/remaining shown) until the NEW version answers, then mark
    // step 2 done and continue the wizard to pairing by itself.
    wizStopWatch(); wiz.watching = true;
    var started = Date.now(), limitMs = 60000, checking = false;
    function tick() {
      var remain = Math.max(0, Math.ceil((limitMs - (Date.now() - started)) / 1000));
      var note = $("#wizWatchNote");
      if (note) note.innerHTML = '<span class="spinner"></span> شغّل الملف المنزّل مرة واحدة؛ نعيد التحقق تلقائيًا هنا كل ثانية ' +
        "(منقضٍ " + Math.floor((Date.now() - started) / 1000) + " ث، متبقٍ " + remain + " ث كحد أقصى)…";
      if (remain <= 0) {
        wizStopWatch();
        wizFail("لم يرد الوسيط الجديد بعد تشغيل ملف التحديث والربط خلال 60 ثانية. خطوة الحل: تأكد أنك شغّلت الملف المنزّل ووافقت على أي تأكيد، ثم اضغط ملف التحديث والربط هنا من جديد.", { agentFix: true });
        return;
      }
      if (checking) return; checking = true;
      refreshAgentHealth({ pair: true }).then(function (found) {
        checking = false;
        if (found && state.agent.health.kind === "current") {
          wizStopWatch(); wiz.watching = false; wiz.agentFix = false;
          wizDone("حُدّث الوسيط بملف التحديث والربط من داخل هذه الخطوة، وأعيد التحقق كل ثانية: يعمل الآن بالإصدار " +
            state.agent.health.version + " على " + state.agent.base + ".");
          if (state.agent.paired && state.agent.token) {
            wiz.step = 2; wiz.steps[2].state = "active";
            wizDone("اقتران فوري تلقائي فور رد الوسيط الجديد، دون نسخ أي رمز.");
            wiz.step = 3; wiz.steps[3].state = "active"; wizRender();
            $("#wizStatus").innerHTML = '<div class="notice">✅ اكتمل التحديث والاقتران الفوري تلقائيًا، وتابعنا بك إلى بيانات المودم.</div>';
          } else {
            wiz.step = 2; wiz.steps[2].state = "active"; wizRender();
            $("#wizStatus").innerHTML = '<div class="notice">✅ اكتمل تحديث الوسيط والتحقق منه تلقائيًا، وتابعنا بك إلى خطوة الاقتران.</div>';
          }
        }
      }).catch(function () { checking = false; });
    }
    tick(); wizWatchTimer = setInterval(tick, 1000);
  }
  function wizRun() {
    if(!agentOriginAllowed()){
      $("#wizStatus").textContent=originConnectionError().message;
      $("#originNotice").scrollIntoView({block:"start"});return;
    }
    if (wiz.busy) return;
    var i = wiz.step, st = wiz.steps[i];
    if (st.state === "done") { wiz.step++; if (wiz.step < 5) wiz.steps[wiz.step].state = "active"; wizRender(); return; }
    // Read the form before wizRender replaces its DOM. Keep credentials in
    // this request's closure only, and clear them after the request settles.
    var submittedCreds = null;
    if (i === 3 && wiz.modem.selection && wiz.modem.selection !== "auto") {
      submittedCreds = collectModemCreds("wiz", wiz.modem);
      if (!submittedCreds.address || !submittedCreds.password) {
        $("#wizStatus").textContent = !submittedCreds.address ? "أدخل عنوان المودم." :
          "أدخل كلمة مرور إدارة المودم الحالية.";
        submittedCreds.password = "";
        return;
      }
    }
    wiz.busy = true; st.state = "active"; wizRender();
    $("#wizStatus").innerHTML = '<div class="notice"><span class="spinner"></span> جارٍ تنفيذ الخطوة ' +
      (i + 1) + " والتحقق منها فعليًا…</div>";
    if (i === 0) {
      if (!useFree("support", "فحص دعم المودم")) { wiz.busy = false; wizRender(); return; }
      var modeEl = document.querySelector('input[name="wizModemMode"]:checked');
      wiz.modem.mode = modeEl ? modeEl.value : "auto";
      if (wiz.modem.mode === "auto") {
        wiz.modem.selection = "auto"; wiz.modem.address = ""; wiz.modem.candidates = [];
        wiz.verdict = C.supportVerdict("auto");
        $("#capResult").innerHTML = '<div class="notice"><strong>' + esc(wiz.verdict.label) + "</strong><br>" +
          "قاعدة المودمات السعودية: " + C.MODEM_DATABASE.length + " مجموعة و" +
          C.MODEM_DATABASE.reduce(function (a, e) { return a + e.models.length; }, 0) +
          " طرازًا. لا كلمات مرور افتراضية فيها.</div>";
        wizDone("الكشف التلقائي هو المسار الأساسي؛ الاختيار اليدوي احتياطي عند تعذر الكشف.");
        return;
      }
      wiz.modem.selection = $("#capSel").value;
      var f0 = C.modemLoginFields(wiz.modem.selection);
      wiz.modem.address = f0.gateways ? f0.gateways[0] : "192.168.1.1";
      wiz.modem.username = f0.usernameHint || "";
      var v = C.supportVerdict(wiz.modem.selection); wiz.verdict = v;
      var cls = v.level === "proven" ? "" : (v.level === "partial" ? "warn" : "err");
      $("#capResult").innerHTML = '<div class="notice ' + cls + '"><strong>' + esc(v.label) + "</strong><br>" +
        esc(v.cap ? v.cap.note : "") + "</div>";
      if (v.canSubscribe) { $("#supportRequestBox").innerHTML = ""; wizDone(v.label + " — " + (v.cap ? v.cap.brand + " " + v.cap.model : "")); }
      else {
        // Unsupported for control but free services still work: name them
        // explicitly and CONTINUE linking; never block the wizard.
        var freeSvcs = "فحص دعم المودم، قياس سرعة الإنترنت، حاسبة جدولة الواي فاي، فاحص تغطية الغرفة، دليل DNS العائلي، QR واي فاي الضيوف الأساسي، مساعد التشخيص السريع، وقراءة الأجهزة من الوسيط";
        $("#capResult").innerHTML += '<div class="notice"><strong>مودمك غير مدعوم للتحكم بعد، لكنه يدعم الخدمات المجانية التالية:</strong> ' +
          esc(freeSvcs) + ".<br>نتابع الربط الآن دون منعك؛ التحكم المدفوع بالكتابة لا يُوعد به حتى يثبت طرازك حيًا، ويمكنك أيضًا طلب إدراجه بموافقتك أسفل.</div>";
        renderSupportForm(v.cap);
        wizDone(v.label + " — يدعم الخدمات المجانية: " + freeSvcs + " — ونتابع الربط دون منع.");
      }
      return;
    }
    if (i === 1) {
      refreshAgentHealth({ pair: true }).then(function (found) {
        if (found && state.agent.health.kind === "current")
          return wizDone("الوسيط يعمل الآن بالإصدار " + state.agent.health.version + " على " + state.agent.base + ".");
        if (found && state.agent.health.kind === "old")
          return wizFail("الوسيط يعمل لكنه إصدار قديم (" + state.agent.health.version + "). خطوة الحل هنا: نزّل وشغّل ملف التحديث والربط أسفل هذه الخطوة، وسنعيد التحقق تلقائيًا ونتابع المعالج.", { agentFix: true });
        return autoStartAgent($("#wizStatus"), { embedded: true }).then(function () {
          return refreshAgentHealth({ pair: true });
        }).then(function (f2) {
          if (f2 && state.agent.health.kind === "current")
            wizDone("شُغّل الوسيط وتُحقق من رده، الإصدار " + state.agent.health.version + ".");
          else wizFail("لم يرد الوسيط بعد التشغيل. خطوة الحل هنا: نزّل وشغّل ملف التحديث والربط أسفل هذه الخطوة، وسنعيد التحقق تلقائيًا ونتابع المعالج.", { agentFix: true });
        });
      }).catch(function (e) {
        wizFail("تعذر تشغيل الوسيط: " + e.message + " خطوة الحل هنا: نزّل وشغّل ملف التحديث والربط أسفل هذه الخطوة، وسنعيد التحقق تلقائيًا ونتابع المعالج.", { agentFix: true });
      });
      return;
    }
    if (i === 2) {
      refreshAgentHealth({ pair: true }).then(function () {
        if (!(state.agent.paired && state.agent.token))
          throw new Error("لم يكتمل الاقتران التلقائي.");
        return agentGet("/api/autostart");
      }).then(function (r) {
        if (!r || !r.ok) throw new Error("رفض الوسيط الطلب المصادق.");
        wizDone("اقتران تلقائي مُتحقق بطلب مصادق فعلي، دون نسخ أي رمز.");
      }).catch(function (e) {
        wizFail("تعذر الاقتران: " + e.message + " خطوة الحل: تأكد أن الوسيط يعمل من الخطوة السابقة، ثم أعد المحاولة؛ وإن ظهر تأكيد متصفح فوافق عليه.");
      });
      return;
    }
    if (i === 3) {
      if (!wiz.modem.selection || wiz.modem.selection === "auto") {
        var addrEl = $("#wizAddr");
        wiz.modem.address = addrEl ? addrEl.value.trim() : "";
        agentPost("/api/modem/detect", { consent: true, address: wiz.modem.address }, 15000).then(function (r) {
          if (!r.ok) throw new Error(r.error || "تعذر الكشف التلقائي.");
          var resolved = applyDetection(wiz.modem, r.best);
          wiz.busy = false; wizRender();
          if (resolved) {
            var f = C.modemLoginFields(wiz.modem.selection);
            wiz.verdict = C.supportVerdict(wiz.modem.selection);
            $("#wizStatus").innerHTML = '<div class="notice">✅ كُشف المودم تلقائيًا: <strong>' +
              esc(f.entry.manufacturer + " " + f.modelName) + "</strong> على " + esc(wiz.modem.address) +
              " — الدخول: " + esc(modemAuthLabel(f.authType)) + ". أدخل بياناتك ثم اضغط الاتصال.</div>";
          } else if ((wiz.modem.candidates || []).length > 0) {
            $("#wizStatus").innerHTML = '<div class="notice warn">كُشفت عائلة المودم تلقائيًا لكن الطراز غامض؛ اختره يدويًا من المرشحين كاحتياطي.</div>';
          } else {
            wiz.modem.mode = "manual";
            $("#wizStatus").innerHTML = '<div class="notice err">' + esc(detectionHint(r)) + '</div>';
          }
        }).catch(function (e) {
          wizFail("تعذر الكشف التلقائي: " + e.message + " خطوة الحل: تأكد أن الكمبيوتر على شبكة المودم وأن الوسيط محدّث، أو اختر الطراز يدويًا كاحتياطي.");
        });
        return;
      }
      var creds = submittedCreds || collectModemCreds("wiz", wiz.modem);
      wiz.modem.address = creds.address; wiz.modem.username = creds.username;
      if (!creds.address) { wizFail("أدخل عنوان المودم من عناوين طرازه في القاعدة، ثم أعد المحاولة."); return; }
      if (!creds.password) { wizFail("أدخل كلمة مرور المودم الحالية؛ لا توجد كلمة مرور افتراضية في النظام."); return; }
      agentPost("/api/modem/connect", creds, 20000).then(function (r) {
        creds.password = ""; if ($("#wizPass")) $("#wizPass").value = "";
        if (!r.ok) throw new Error(r.error || "فشل الاتصال بالمودم.");
        state.agent.modemConnected = true;
        state.agent.modemSnapshot = r.modem || null; state.agent.modemSnapshotAt=Date.now();
        state.agent.modemSelection = wiz.modem;
        wizDone(r.message || ("دخل NetPro إلى المودم مباشرة على " + creds.address + " وتُحقق من الجلسة."));
      }).catch(function (e) {
        creds.password = ""; if ($("#wizPass")) $("#wizPass").value = "";
        wizFail("تعذر الاتصال بالمودم: " + e.message + " خطوة الحل: " + modemFailureHint(e));
      });
      return;
    }
    // step 5: verify + display real devices or --
    agentGet("/api/devices").then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || "تعذر قراءة الأجهزة.");
      wiz.devices = r.devices || [];
      wizDone(wiz.devices.length
        ? "قُرئت " + wiz.devices.length + " جهازًا حقيقيًا من الوسيط."
        : "الوسيط يرد، ولا أجهزة في جدول الشبكة بعد — العدد: -- دون قيمة وهمية.");
    }).catch(function (e) {
      wizFail("تعذر التحقق: " + e.message + " خطوة الحل: تأكد أن جهازك على شبكة المنزل وأن الوسيط مقترن، ثم أعد المحاولة.");
    });
  }
  $("#wizNext").onclick = wizRun;
  $("#wizRestart").onclick = function () { if (!wiz.busy) wizReset(); };
  wizReset();


  // ---- unlisted modem: consent-based support request ----
  function supportRequests() { return store.get("supportRequests", []); }
  function renderRequestedModels() {
    var box = $("#requestedModels"); if (!box) return;
    var agg = C.aggregateSupportRequests(supportRequests());
    box.innerHTML = agg.length ? agg.map(function (r) {
      return '<div class="card"><strong>' + esc(r.brand) + " " + esc(r.model) + '</strong> ' +
        '<span class="badge off">' + esc(r.status) + "</span><br>البرنامج: " + esc(r.firmware) +
        " — المزود: " + esc(r.provider) + " — الاتصال: " + esc(r.connectionType) +
        "<br>طلبات: " + r.count + " — أول طلب: " + esc(r.firstAt || "--") + " — آخر طلب: " + esc(r.lastAt || "--") + "</div>";
    }).join("") : '<div class="notice">لا طرازات مطلوبة بعد.</div>';
  }
  function renderSupportForm(cap) {
    var box = $("#supportRequestBox");
    box.innerHTML = '<div class="card"><h3>طلب إدراج هذا الطراز</h3>' +
      '<p><span class="badge off">' + esc(C.UNSUPPORTED_LABEL) + '</span> دون وعد بموعد أو اشتراك مدفوع له.</p>' +
      '<p>بموافقتك يتصل النظام بمودمك عبر الوسيط المحلي ويجمع بيانات تقنية لازمة فقط: الطراز والشركة وإصدار البرنامج والمزود ونوع الاتصال والقدرات المكتشفة. لا كلمة مرور مودم ولا كلمة مرور واي فاي ولا أسماء أجهزة الأسرة ولا محتوى تصفح.</p>' +
      '<div class="row"><div><label>عنوان المودم</label><input id="srAddr" value="' + esc(cap && cap.gateways ? cap.gateways[0] : "192.168.1.1") + '"></div>' +
      '<div><label>المزود</label><input id="srProvider" placeholder="مثال: زين / STC / موبايلي"></div>' +
      '<div><label>نوع الاتصال</label><select id="srConn"><option>ألياف</option><option>5G</option><option>4G</option><option>DSL</option><option>أخرى</option></select></div></div>' +
      '<div class="row"><div><label>الشركة</label><input id="srBrand"></div>' +
      '<div><label>الطراز</label><input id="srModel"></div>' +
      '<div><label>إصدار البرنامج</label><input id="srFirmware"></div></div>' +
      '<div class="row"><button class="btn" id="srCollect">أوافق: اتصل بالمودم واجمع البيانات التقنية</button>' +
      '<button class="btn ghost" id="srManual">إدخال يدوي دون اتصال</button></div>' +
      '<div id="srPreview"></div></div>';
    var caps = [];
    function preview() {
      var req = C.sanitizeSupportRequest({ brand: $("#srBrand").value, model: $("#srModel").value,
        firmware: $("#srFirmware").value, provider: $("#srProvider").value,
        connectionType: $("#srConn").value, capabilities: caps });
      $("#srPreview").innerHTML = '<div class="notice warn" style="text-align:start"><strong>هذا بالضبط ما سيُرسل لمدير النظام داخل المنصة:</strong>' +
        "<pre>" + esc(JSON.stringify(req, null, 2)) + "</pre>" +
        '<div class="row"><button class="btn" id="srApprove">موافق — أرسل طلب الإدراج</button>' +
        '<button class="btn ghost" id="srCancel">إلغاء — لا ترسل شيئًا</button></div></div>';
      $("#srCancel").onclick = function () { $("#srPreview").innerHTML = '<div class="notice">أُلغي؛ لم يُرسل شيء.</div>'; };
      $("#srApprove").onclick = function () {
        this.disabled = true; this.innerHTML = '<span class="spinner light"></span> جارٍ إرسال طلب الإدراج…';
        var list = supportRequests();
        list.push(Object.assign({}, req, { at: new Date().toISOString() }));
        store.set("supportRequests", list);
        var done = function (msg) { toast(msg); renderRequestedModels();
          $("#srPreview").innerHTML = '<div class="notice">✅ أُدرج في قائمة الطرازات المطلوبة: ' + esc(C.UNSUPPORTED_LABEL) + "</div>"; };
        var cloudSave = (Cloud && Cloud.ready)
          ? Cloud.createModelRequest(Object.assign({}, req, { consent: true }))
          : Promise.reject(new Error("cloud unavailable"));
        cloudSave.then(function () { done("وصل طلب الإدراج إلى Administrator في Firestore."); })
          .catch(function () {
            if (state.agent.paired) {
              agentPost("/api/support-request", { consent: true, request: req })
                .then(function (r) { done(r.ok ? r.message : "حُفظ الطلب على هذا الجهاز؛ تعذر إرساله سحابيًا الآن."); })
                .catch(function () { done("حُفظ الطلب على هذا الجهاز؛ تعذر إرساله سحابيًا الآن."); });
            } else done("حُفظ الطلب على هذا الجهاز؛ تعذر إرساله سحابيًا الآن، أعد المحاولة عند عودة الإنترنت.");
          });
      };
    }
    $("#srManual").onclick = preview;
    $("#srCollect").onclick = function () {
      var btn = this; btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> جارٍ تشغيل الوسيط والاقتران ثم الاتصال بالمودم…';
      ensurePaired($("#srPreview")).then(function () {
        btn.innerHTML = '<span class="spinner"></span> جارٍ الاتصال بالمودم…';
        return agentPost("/api/modem/fingerprint", { consent: true, address: $("#srAddr").value });
      })
        .then(function (r) {
          btn.disabled = false; btn.textContent = "أوافق: اتصل بالمودم واجمع البيانات التقنية";
          if (!r.ok) return toast(r.error || "تعذر الاتصال بالمودم.");
          var f = r.fingerprint; caps = f.capabilities || [];
          if (f.brand !== "--") $("#srBrand").value = f.brand;
          if (f.model !== "--") $("#srModel").value = f.model;
          if (f.firmware !== "--") $("#srFirmware").value = f.firmware;
          toast(f.reachable ? "اتصل النظام بالمودم وجمع بياناته التقنية؛ راجع المعاينة قبل الإرسال."
                            : "لم يرد المودم؛ أكمل البيانات يدويًا ثم راجع المعاينة.");
          preview();
        }).catch(function (e) { btn.disabled = false; btn.textContent = "أوافق: اتصل بالمودم واجمع البيانات التقنية"; toast("تعذر إكمال التسلسل: " + e.message + " الخطوة التالية: ثبّت الوسيط من لوحة التثبيت أو أعد المحاولة ووافق على تأكيد المتصفح."); });
    };
  }
  renderRequestedModels();

  // ---- subscription account (stage 1, Firestore) ----
  function fmtDate(v) {
    if (!v) return "--";
    var d;
    if (v instanceof Date) d = v;
    else if (typeof v === "object" && typeof v.toDate === "function") d = v.toDate();
    else if (typeof v === "object" && (v.seconds != null || v._seconds != null)) d = new Date(+(v.seconds != null ? v.seconds : v._seconds) * 1000);
    else if (typeof v === "number") d = new Date(v < 1e12 ? v * 1000 : v);
    else d = new Date(String(v));
    return isNaN(d) ? "--" : d.toLocaleString("ar-SA");
  }
  function addSubRequest(kind, plan, billing, coupon) {
    var priced = C.subscriptionPricing(plan, billing, annualDiscount(), coupon);
    var price = priced.basePrice;
    var discount = priced.discountPercent;
    var finalPrice = priced.finalPrice;
    return Cloud.createRequest({ tenantId: cloudUser.uid, kind: kind,
      username: state.account.name, email: state.account.email, mobile: state.account.mobile,
      marketingConsent: !!state.account.marketingConsent, planId: plan.id, planName: plan.name,
      billing: billing || "monthly", price: price, couponCode: priced.couponPercent && discount === priced.couponPercent ? coupon.id : null,
      discountPercent: discount, finalPrice: finalPrice, status: "pending" });
  }
  function businessSectionHtml(mod, records, subs) {
    var mine = records.filter(function (r) { return r.module === mod.id; });
    var active = mine.filter(function (r) { return !r.archived; });
    var total = active.reduce(function (a, r) { return a + (+r.amount || 0); }, 0);
    var policyHint = mod.id === "governance"
      ? '<p>السياسات الـ17 المطلوبة: ' + C.POLICY_TITLES.map(function (t) {
          var found = active.some(function (r) { return r.title === t; });
          return '<span class="badge' + (found ? '' : ' off') + '">' + esc(t) + (found ? ' ✅' : ' — لم تُنشأ') + '</span>';
        }).join(' ') + '</p><p>لكل سياسة إصدار وتاريخ سريان ومراجعة وحالة اعتماد/نشر في الحقول أدناه؛ لا تُستبدل موافقة قديمة دون سجل، والأرشفة تحفظ النسخ السابقة.</p>' : '';
    return '<section class="business-module" id="biz-' + mod.id + '"><h4>' + mod.icon + ' ' + esc(mod.label) + '</h4>' +
      '<p>سجلات نشطة: <strong>' + active.length + '</strong> — مجموع المبالغ المسجلة: <strong>' + (active.length ? total + ' ر.س' : '--') + '</strong> — الصلاحية: <span dir="ltr">' + mod.permission + '</span>. الأرشفة والاستعادة بدل الحذف، وكل إجراء يُدقق.</p>' + policyHint +
      '<div class="card biz-form"><h3>سجل جديد — ' + esc(mod.label) + '</h3><div class="row">' +
      '<div><label>النوع</label><select data-biz-kind="' + mod.id + '">' + mod.kinds.map(function (k) { return '<option>' + esc(k) + '</option>'; }).join('') + '</select></div>' +
      '<div><label>العنوان *</label><input data-biz-title="' + mod.id + '" placeholder="عنوان واضح"></div>' +
      '<div><label>الحالة</label><select data-biz-status="' + mod.id + '"><option>مفتوحة</option><option>قيد المعالجة</option><option>معتمدة</option><option>منشورة</option><option>مكتملة</option><option>متأخرة</option><option>موقوفة</option></select></div></div>' +
      '<div class="row"><div><label>المبلغ ر.س (إن وجد)</label><input data-biz-amount="' + mod.id + '" type="number" min="0"></div>' +
      '<div><label>التاريخ / الاستحقاق / المراجعة</label><input data-biz-date="' + mod.id + '" type="date"></div>' +
      '<div><label>المسؤول / الطرف</label><input data-biz-assignee="' + mod.id + '"></div></div>' +
      '<div class="row"><div><label>مشترك مرتبط (اختياري)</label><select data-biz-subscriber="' + mod.id + '"><option value="">— لا ربط —</option>' +
      subs.filter(function (x) { return !x.archived; }).map(function (x) { return '<option value="' + esc(x.email) + '">' + esc(x.name || x.email) + '</option>'; }).join('') + '</select></div>' +
      '<div><label>الإصدار / المرجع</label><input data-biz-ref="' + mod.id + '" placeholder="v1 أو رقم عقد/فاتورة"></div></div>' +
      '<label>التفاصيل والملاحظات</label><textarea data-biz-notes="' + mod.id + '" rows="2"></textarea>' +
      '<p><button type="button" class="btn" data-biz-add="' + mod.id + '">حفظ السجل في ' + esc(mod.label) + '</button></p></div>' +
      (mine.length ? mine.slice().reverse().map(function (r) {
        return '<div class="card biz-record"><strong>' + esc(r.title) + '</strong> <span class="badge' + (r.archived ? ' off' : '') + '">' + esc(r.kind) + ' — ' + esc(r.status || '--') + (r.archived ? ' — مؤرشف' : '') + '</span>' +
          '<br>' + (r.amount ? 'المبلغ: ' + (+r.amount) + ' ر.س — ' : '') + (r.date ? 'التاريخ: ' + esc(r.date) + ' — ' : '') +
          (r.assignee ? 'المسؤول/الطرف: ' + esc(r.assignee) + ' — ' : '') + (r.subscriber ? 'المشترك: ' + esc(r.subscriber) + ' — ' : '') +
          (r.ref ? 'المرجع/الإصدار: ' + esc(r.ref) : '') + (r.notes ? '<br>' + esc(r.notes) : '') +
          '<br><button type="button" class="btn ghost" data-biz-archive="' + r.id + '">' + (r.archived ? 'استعادة السجل' : 'أرشفة السجل') + '</button></div>';
      }).join('') : '<p>لا سجلات بعد في ' + esc(mod.label) + '؛ أنشئ أول سجل من النموذج أعلاه.</p>') + '</section>';
  }
  function renderOwnerPanel(panel) {
    if (!panel) return;
    Promise.all([Cloud.listSubscribers(), Cloud.allRequests(), Cloud.listModelRequests(),
                 Cloud.allTickets(), Cloud.allMail(), Cloud.listCoupons(), loadPricing(),
                 Cloud.allReferrals().catch(function () { return []; }),
                 Cloud.listLedger().catch(function () { return []; }),
                 Cloud.listCollection("staffUsers").catch(function(){return [];}),
                 Cloud.listCollection("staffRoles").catch(function(){return [];}),
                 Cloud.listCollection("auditLogs").catch(function(){return [];}),
                 Cloud.listCollection("loginLogs").catch(function(){return [];}),
                 Cloud.listCollection("businessRecords").catch(function(){return [];})])
    .then(function (res) {
      var subs = res[0].filter(function (x) { return x.email !== OWNER_EMAIL; });
      var reqs = res[1], models = C.aggregateSupportRequests(res[2].map(function (r) {
        return Object.assign({}, r, { at: fmtDate(r.createdAt) }); }));
      var tickets = res[3], mail = res[4], coupons = res[5], plans = allPlatformPlans(), referrals = res[7] || [], ledger = res[8] || [];
      var staffUsers=res[9]||[], staffRoles=res[10]||[], auditLogs=res[11]||[], loginLogs=res[12]||[], businessRecords=res[13]||[];
      var stats=C.executiveStats(subs,reqs,ledger,businessRecords,tickets), tc=trialConfig(), pset=platformSettings();
      var roles=C.DEFAULT_ROLES.map(function(r){var saved=staffRoles.filter(function(x){return x.id===r.id;})[0];return saved?Object.assign({},r,saved,{locked:r.locked}):r;})
        .concat(staffRoles.filter(function(x){return !C.DEFAULT_ROLES.some(function(r){return r.id===x.id;});}));
      var pending = reqs.filter(function (r) { return r.status === "pending" && !r.archived; });
      var activeSubs = subs.filter(function (x) { return !x.archived; });
      var archivedSubs = subs.filter(function (x) { return x.archived; });
      // v3.9.2 SaaS overview (second reference image): MRR, growth, active
      // subscriptions — real ledger/subscriber data only, or --.
      var saasNow = new Date(), monthNames = [];
      var monthlyRev = [];
      for (var mi = 11; mi >= 0; mi--) {
        var md = new Date(saasNow.getFullYear(), saasNow.getMonth() - mi, 1);
        monthNames.push(md.toLocaleDateString("ar-SA", { month: "short" }));
        monthlyRev.push(ledger.filter(function (e) {
          if (e.kind !== "revenue") return false;
          var t = e.createdAt && e.createdAt.seconds ? e.createdAt.seconds * 1000 : Date.parse(e.createdAt || "");
          var d = new Date(t);
          return !isNaN(d) && d.getFullYear() === md.getFullYear() && d.getMonth() === md.getMonth();
        }).reduce(function (a, e) { return a + (+e.amount || 0); }, 0));
      }
      var maxMonthly = Math.max.apply(null, monthlyRev);
      var activeList = subs.filter(function (x) {
        return !x.archived && ["active", "trial"].indexOf(C.effectiveSubscriptionStatus(x)) !== -1;
      });
      var newMrr = subs.filter(function (x) {
        var t = x.createdAt && x.createdAt.seconds ? x.createdAt.seconds * 1000 : Date.parse(x.createdAt || "");
        return t && Date.now() - t < 30 * 86400000 && +x.paidAmount > 0;
      }).reduce(function (a, x) { return a + (x.billing === "annual" ? x.paidAmount / 12 : +x.paidAmount); }, 0);
      var saasOverviewHtml =
        '<div class="saas-overview"><div class="saas-main">' +
        '<section class="saas-card saas-mrr"><h3>الإيرادات المتكررة الشهرية MRR</h3>' +
        '<div class="saas-mrr-value">' + (stats.mrr == null ? "--" : Math.round(stats.mrr) + ' <small>ر.س / شهر</small>') + '</div>' +
        '<p>' + (stats.mrr == null ? "لا اشتراكات مدفوعة مثبتة بعد؛ يظهر MRR الحقيقي بعد أول سداد مؤكد." :
          "ARR: " + Math.round(stats.arr) + " ر.س — من اشتراكات مدفوعة مثبتة فقط.") + '</p></section>' +
        '<section class="saas-card"><h3>نمو الإيرادات — آخر 12 شهرًا</h3>' +
        (maxMonthly > 0 ? '<div class="saas-growth">' + monthlyRev.map(function (val, i) {
            return '<span style="height:' + Math.max(4, Math.round(val / maxMonthly * 100)) + '%" title="' +
              esc(monthNames[i]) + ': ' + val + ' ر.س"><small>' + esc(monthNames[i]) + '</small></span>';
          }).join("") + '</div>' :
          '<div class="picture-empty"><strong>--</strong><p>لا إيرادات مثبتة بعد لرسم النمو؛ لا أرقام وهمية.</p></div>') +
        '</section>' +
        '<div class="saas-mini-row">' +
        [["MRR جديد", newMrr ? Math.round(newMrr) + " ر.س" : "--"],
         ["MRR توسع", "--"], ["MRR مفقود", "--"], ["صافي MRR جديد", "--"]].map(function (x) {
          return '<section class="saas-card saas-mini"><h3>' + x[0] + '</h3><div class="saas-mini-value">' + x[1] + '</div></section>';
        }).join("") + '</div></div>' +
        '<aside class="saas-card saas-active"><h3>الاشتراكات النشطة <span class="badge">' + activeList.length + '</span>' +
        ' <button type="button" class="panel-all" data-owner-jump="ownerContact">عرض الكل</button></h3>' +
        (activeList.length ? activeList.slice(0, 6).map(function (x) {
          var pl = plans.filter(function (pp) { return pp.id === x.planId || pp.name === x.planName; })[0];
          var amount = +x.paidAmount > 0 ? x.paidAmount + " ر.س" :
            C.effectiveSubscriptionStatus(x) === "trial" ? "تجربة مجانية" :
            pl ? pl.price + " ر.س / شهر" : "--";
          return '<div class="saas-sub"><span class="dash-avatar" aria-hidden="true">👤</span>' +
            '<span><strong>' + esc(x.name || x.email) + '</strong><small>' + esc(x.planName || "--") + '</small></span>' +
            '<strong>' + amount + '</strong></div>';
        }).join("") : '<div class="picture-empty"><strong>--</strong><p>لا اشتراكات نشطة أو تجريبية بعد.</p></div>') +
        '<p><button type="button" class="btn ghost saas-add" data-owner-jump="ownerContact">+ إدارة الاشتراكات</button></p></aside></div>';
      panel.innerHTML =
        '<div class="portal-layout saas-layout"><aside class="side-nav saas-side approved-side" aria-label="قائمة Administrator Super Admin">' +
        '<h3>👑 Administrator</h3><span class="badge">Super Admin — كامل الصلاحيات</span>' +
         '<p class="side-subtitle">باقتي: Administrator · أعلى باقة كاملة</p>' +
        '<div class="side-group">التشغيل</div>' +
        '<button type="button" data-owner-jump="ownerHome">🏠 الرئيسية والإحصائيات</button>' +
        '<button type="button" data-owner-jump="ownerContact">👥 إدارة المشتركين</button>' +
         '<div class="side-group">المال</div>' +
        '<button type="button" data-owner-jump="ownerPlans">📦 إدارة الباقات</button>' +
        '<button type="button" data-owner-jump="ownerSubscriptions">🔁 الاشتراكات</button>' +
        '<button type="button" data-owner-jump="ownerFinance">💳 المدفوعات والفواتير</button>' +
        '<button type="button" data-owner-jump="ownerNetworks">🌐 الشبكات والراوترات</button>' +
        '<button type="button" data-owner-jump="ownerServices">🧩 إدارة الخدمات</button>' +
        '<button type="button" data-owner-jump="ownerCoupons">🏷️ إدارة الخصومات</button>' +
         '<div class="side-group">الحوكمة</div>' +
        '<button type="button" data-owner-jump="ownerUsers">🔐 المستخدمون والصلاحيات RBAC</button>' +
        '<button type="button" data-owner-jump="ownerSupport">🛟 الدعم الفني</button>' +
        '<button type="button" data-owner-jump="ownerNotifications">🔔 الإشعارات</button>' +
        '<button type="button" data-owner-jump="ownerReports">📊 التقارير</button>' +
        '<button type="button" data-owner-jump="ownerSettings">⚙️ إعدادات النظام</button>' +
        C.BUSINESS_MODULES.map(function(m){return '<button type="button" data-owner-jump="biz-'+m.id+'">'+m.icon+' '+esc(m.label)+'</button>';}).join("")+
        '<button type="button" data-owner-jump="ownerAudit">🧾 سجل العمليات</button></aside>' +
        '<div class="portal-content">' +
        '<div class="notice"><strong>Firebase مربوط ✅</strong> مشروع netpro-a4814 (Spark مجاني). ' +
        'أنت Administrator الأساسي الوحيد، وبيانات شبكات المشتركين معزولة عنك بقواعد Firestore.</div>' +
        '<h4 id="ownerHome">رئيسية Administrator — إحصائيات المنصة SaaS</h4>' +
        saasOverviewHtml +
        '<div class="grid saas-stats">' +
        '<div class="card stat-card"><h3>إجمالي المشتركين</h3><div class="price">'+stats.total+'</div><p>لا تشملك كمالك بوابة، والمؤرشفون مستبعدون.</p></div>' +
        '<div class="card stat-card"><h3>اشتراكات نشطة</h3><div class="price">'+stats.active+'</div><p>تجريبية: '+stats.trial+' — منتهية: '+stats.expired+'</p></div>' +
        '<div class="card stat-card"><h3>إيرادات مثبتة</h3><div class="price">'+stats.netRevenue+' ر.س</div><p>بعد الاستردادات الموثقة '+stats.refunds+' ر.س.</p></div>' +
        '<div class="card stat-card"><h3>MRR / ARR</h3><div class="price">'+(stats.mrr==null?'--':Math.round(stats.mrr)+' / '+Math.round(stats.arr)+' ر.س')+'</div><p>من اشتراكات مدفوعة مثبتة فقط؛ لا قيم وهمية.</p></div>' +
        '<div class="card stat-card"><h3>طلبات بانتظارك</h3><div class="price">'+stats.pendingRequests+'</div><p>الاعتماد لا يفعّل؛ التفعيل بعد تأكيد الدفع.</p></div>' +
        '<div class="card stat-card"><h3>الأكثر مبيعًا</h3><div class="price">'+esc(stats.bestPlan||"--")+'</div><p>إلغاء: '+stats.cancelled+' — معدل الإلغاء: '+(stats.cancellationRate==null?"--":stats.cancellationRate+"٪")+'</p></div></div>' +
        '<div class="grid saas-stats">'+[['إيرادات اليوم',stats.revenueDay+' ر.س'],['إيرادات 30 يومًا',stats.revenueMonth+' ر.س'],['إيرادات السنة',stats.revenueYear+' ر.س'],['المصروفات',stats.expenses+' ر.س'],['صافي الربح التقديري',stats.netProfit+' ر.س'],['مشتركون جدد 30 يومًا',stats.newSubscribers],['ARPU',stats.arpu==null?'--':stats.arpu+' ر.س'],['Churn',stats.churnRate==null?'--':stats.churnRate+'٪'],['تذاكر مفتوحة',stats.openTickets],['مهام مفتوحة',stats.tasksOpen],['سياسات منشأة',stats.policies+' / 17'],['سجلات الإدارة المركزية',stats.businessRecords]].map(function(x){return '<div class="card stat-card"><h3>'+x[0]+'</h3><div class="price">'+x[1]+'</div></div>';}).join("")+'</div>'+
        '<div class="card"><h3>نمو الاشتراكات</h3><p>الرسم من طلبات حقيقية فقط؛ إن لم توجد بيانات يظهر --.</p><div class="saas-bars">' +
        (reqs.length?reqs.slice(-8).map(function(r){return '<span title="'+esc(r.planName)+'"></span>';}).join(""):'<strong>--</strong>')+'</div></div>' +
        '<h4 id="ownerPlans">إدارة الباقات التجارية — مرنة وغير محدودة دون تعديل كود</h4>' +
        '<p>لكل باقة: اسم ووصف وسعر شهري وسنوي وخدمات وحد أجهزة وراوترات واستهلاك ورقابة أبوية وأمان وتشخيص ودعم وحالة وترتيب. الأرشفة بدل الحذف.</p>' +
        plans.map(function(pl,i){return '<div class="card plan-editor"><h3>'+esc(pl.name)+' '+(pl.archived?'<span class="badge off">مؤرشفة</span>':pl.active?'<span class="badge">تعمل الآن</span>':'<span class="badge off">موقوفة</span>')+'</h3>' +
          '<div class="row"><div><label>اسم الباقة</label><input data-plan="'+i+'" data-field="name" value="'+esc(pl.name)+'"></div>' +
          '<div><label>الوصف</label><input data-plan="'+i+'" data-field="desc" value="'+esc(pl.desc)+'"></div></div>' +
          '<div class="row"><div><label>السعر الشهري ر.س</label><input data-plan="'+i+'" data-field="price" type="number" min="0" value="'+pl.price+'"></div>' +
          '<div><label>السعر السنوي ر.س (فارغ=تلقائي)</label><input data-plan="'+i+'" data-field="annualPrice" type="number" min="0" value="'+(pl.annualPrice==null?"":pl.annualPrice)+'"></div>' +
          '<div><label>ترتيب العرض</label><input data-plan="'+i+'" data-field="sortOrder" type="number" value="'+pl.sortOrder+'"></div></div>' +
          '<div class="row"><div><label>عدد الأجهزة</label><input data-plan="'+i+'" data-field="maxDevices" type="number" min="0" value="'+(pl.maxDevices==null?"":pl.maxDevices)+'"></div>' +
          '<div><label>عدد الراوترات</label><input data-plan="'+i+'" data-field="maxRouters" type="number" min="0" value="'+pl.maxRouters+'"></div>' +
          '<div><label>حد الاستهلاك GB</label><input data-plan="'+i+'" data-field="usageLimitGb" type="number" min="0" value="'+(pl.usageLimitGb==null?"":pl.usageLimitGb)+'"></div></div>' +
          '<div class="row"><div><label>الأمان</label><input data-plan="'+i+'" data-field="security" value="'+esc(pl.security)+'"></div>' +
          '<div><label>التشخيص</label><input data-plan="'+i+'" data-field="diagnostics" value="'+esc(pl.diagnostics)+'"></div>' +
          '<div><label>مستوى الدعم</label><input data-plan="'+i+'" data-field="supportLevel" value="'+esc(pl.supportLevel)+'"></div></div>' +
          '<label>الخدمات المتاحة</label><div class="check-grid">'+C.SERVICE_CATALOG.map(function(sv){return '<label><input type="checkbox" style="width:auto" data-plan-service="'+i+'" value="'+sv.id+'"'+(pl.services.indexOf(sv.id)!==-1?' checked':'')+'> '+esc(sv.label)+'</label>';}).join("")+'</div>' +
          '<p><label><input type="checkbox" style="width:auto" data-plan="'+i+'" data-field="parental"'+(pl.parental?' checked':'')+'> رقابة أبوية</label> ' +
          '<label><input type="checkbox" style="width:auto" data-plan="'+i+'" data-field="active"'+(pl.active?' checked':'')+'> باقة مفعلة</label> ' +
          '<button class="btn ghost" data-plan-archive="'+i+'">'+(pl.archived?'استعادة الباقة من الأرشفة':'أرشفة الباقة')+'</button></p></div>';}).join("") +
        '<div class="row"><div><label>خصم الاشتراك السنوي ٪</label><input id="annualDiscount" type="number" min="0" max="90" value="'+annualDiscount()+'"></div></div>' +
        '<p><button class="btn" id="plansSave">حفظ الباقات في Firestore</button> <button class="btn ghost" id="planAdd">إنشاء باقة جديدة</button></p>' +
        '<h4>إعدادات الفترة التجريبية</h4><p>لا توجد باقة مجانية دائمة. أول تسجيل يمنح 14 يومًا بالخدمات الأساسية فقط، ثم يُطالب المشترك بالترقية. منع تكرار التجربة للحساب نفسه.</p>' +
        '<div class="row"><div><label>مدة التجربة بالأيام (ثابتة)</label><input id="trialDays" type="number" value="14" readonly></div>' +
        '<div><label><input type="checkbox" id="trialEnabled" style="width:auto"'+(tc.enabled?' checked':'')+'> التجربة مفعلة</label></div></div>' +
        '<label>خدمات التجربة</label><div class="check-grid">'+C.SERVICE_CATALOG.filter(function(sv){return C.BASIC_TRIAL_SERVICES.indexOf(sv.id)!==-1;}).map(function(sv){return '<label><input type="checkbox" style="width:auto" data-trial-service value="'+sv.id+'"'+(tc.services.indexOf(sv.id)!==-1?' checked':'')+'> '+esc(sv.label)+'</label>';}).join("")+'</div>' +
        '<h4 id="ownerCoupons">إدارة الخصومات — أكواد الخصم</h4><p>الافتراضي عند العميل «بلا خصم» حتى يختار الكود ويضغط تطبيق. يمكنك منح كود خصم للاشتراك السنوي من هنا؛ لا يُجمع خصم الكود مع الخصم السنوي العام، بل يُطبق الأعلى منهما.</p>' +
        (coupons.length ? coupons.map(function (c) {
          return '<p><strong dir="ltr">' + esc(c.id) + '</strong> — خصم ' + c.discountPercent + '٪ — ' + (c.billingScope==='annual'?'للاشتراك السنوي':c.billingScope==='monthly'?'للاشتراك الشهري':'للشهري والسنوي') + ' — ' +
            (c.active ? 'يعمل الآن' : 'موقوف') + ' — ينتهي ' + fmtDate(c.expiresAt) +
            ' <button class="btn ghost" data-coupon-toggle="' + esc(c.id) + '">' + (c.active ? 'إيقاف الكود' : 'تفعيل الكود') + '</button></p>';
        }).join("") : '<p>لا أكواد خصم بعد.</p>') +
        '<div class="row"><div><label>الكود</label><input id="couponCode" dir="ltr" placeholder="AHLAN20"></div>' +
        '<div><label>نسبة الخصم ٪</label><input id="couponPct" type="number" min="1" max="100" value="20"></div>' +
        '<div><label>مدة الصلاحية بالأيام (أقلها 5)</label><input id="couponDays" type="number" min="5" value="30"></div>' +
        '<div><label>يُطبق على</label><select id="couponScope"><option value="annual" selected>الاشتراك السنوي</option><option value="monthly">الاشتراك الشهري</option><option value="both">الشهري والسنوي</option></select></div></div>' +
        '<p><button class="btn" id="couponCreate">إنشاء كود خصم</button></p>' +
        '<h4 id="ownerContact">مركز التواصل — بيانات تواصل المشتركين</h4>' +
        '<p>تواصل فردي بالبريد الداخلي أو واتساب (للموافقين على الترويج فقط)، وتواصل جماعي أسفل القائمة يستبعد من لم يوافق على الترويج تلقائيًا.</p>' +
        (activeSubs.length ? activeSubs.map(function (x) {
          var wa = String(x.mobile || "").replace(/[^0-9]/g, "");
          return '<p><strong>' + esc(x.name) + '</strong> — ' + esc(x.email) + ' — ' + esc(x.mobile) +
            '<br>الباقة: ' + esc(x.planName || "--") + ' — الحالة: ' + esc(x.status) +
            ' — التجربة تنتهي: ' + fmtDate(x.trialEndsAt) + ' — الاشتراك ينتهي: ' + fmtDate(x.expiresAt) +
            ' — موافقة ترويج: ' + (x.marketingConsent ? 'نعم' : 'لا') +
            ' — كود إحالته: ' + esc(x.referralCode || "--") +
            '<br><button class="btn ghost" data-contact-mail="' + x.id + '">مراسلة داخلية</button> ' +
            (x.marketingConsent && wa ? '<a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/' + wa + '">واتساب</a> ' : '') +
            '<button class="btn ghost" data-archive-sub="' + x.id + '">أرشفة المشترك</button> ' +
            '<button class="btn ghost" data-sub-action="extend-trial" data-sub-id="'+x.id+'">تمديد التجربة 14 يومًا</button> ' +
            '<button class="btn ghost" data-sub-action="grant-trial" data-sub-id="'+x.id+'">منح/استثناء تجربة</button> ' +
            '<button class="btn ghost" data-sub-action="suspend" data-sub-id="'+x.id+'">إيقاف مؤقت</button> ' +
            '<button class="btn ghost" data-sub-action="reactivate" data-sub-id="'+x.id+'">إعادة تفعيل</button> ' +
           '</p>';
        }).join("") : '<p>لا مشتركين نشطين بعد.</p>') +
        (archivedSubs.length ? '<h4>المشتركون المؤرشفون (أرشفة لا حذف)</h4>' + archivedSubs.map(function (x) {
          return '<p><strong>' + esc(x.name) + '</strong> — ' + esc(x.email) +
            ' <button class="btn ghost" data-restore-sub="' + x.id + '">استعادة من الأرشفة</button></p>';
        }).join("") : '') +
        '<h4 id="ownerBroadcast">تواصل جماعي</h4>' +
        '<label>الجمهور</label><select id="broadcastAudience">' +
        '<option value="marketing">الموافقون على الترويج فقط</option>' +
        '<option value="active">المشتركون النشطون</option>' +
        '<option value="trial">في تجربة 14 يومًا الأساسية</option>' +
        '<option value="all">كل المشتركين غير المؤرشفين</option></select>' +
        '<label>موضوع الرسالة الجماعية</label><input id="broadcastSubject" placeholder="موضوع الرسالة">' +
        '<textarea id="broadcastBody" rows="3" placeholder="نص الرسالة دون كلمات مرور"></textarea>' +
        '<p><button class="btn" id="broadcastSend">إرسال جماعي بالبريد الداخلي والإشعارات</button></p>' +
        '<h4 id="ownerReferrals">الإحالات</h4>' + (referrals.length ? referrals.slice().reverse().map(function (r) {
          return '<p>مشترك جديد ' + esc(r.newEmail) + ' بكود <strong dir="ltr">' + esc(r.referrerCode) +
            '</strong> — الحالة: ' + esc(r.status) + ' — ' + fmtDate(r.createdAt) +
            (r.status === 'pending' ? '<br><button class="btn" data-referral-approve="' + r.id + '">اعتماد الإحالة (+10 أيام للطرفين)</button> ' +
              '<button class="btn ghost" data-referral-reject="' + r.id + '">رفض الإحالة</button>' : '') + '</p>';
        }).join("") : '<p>لا إحالات بعد.</p>') +
        '<h4 id="ownerRequests">طلبات الاشتراك والترقية والتجديد</h4>' + (reqs.length ? reqs.slice().reverse().map(function (r) {
          return '<p><strong>' + esc(r.kind) + ' — ' + esc(r.planName) + '</strong> (' +
            (r.billing === "annual" ? 'سنوي' : 'شهري') + ' — ' + r.finalPrice + ' ر.س' +
            (r.discountPercent ? ' بعد خصم ' + r.discountPercent + '٪ بكود ' + esc(r.couponCode || "") : '') + ')<br>' +
            esc(r.username) + ' — ' + esc(r.email) + ' — ' + esc(r.mobile) +
            ' — موافقة ترويج: ' + (r.marketingConsent ? 'نعم' : 'لا') + '<br>الحالة: ' + esc(r.status) +
            ' — ' + fmtDate(r.createdAt) +
            (r.status === 'pending'
              ? '<br><button class="btn" data-approve="' + r.id + '">اعتماد الطلب</button> <button class="btn ghost" data-reject="' + r.id + '">رفض بملاحظة</button>' : '') + '</p>';
        }).join("") : '<p>لا طلبات بعد.</p>') +
        '<h4 id="ownerMail">البريد الداخلي</h4>' + (mail.length ? mail.slice().reverse().map(function (m) {
          return '<p>' + fmtDate(m.createdAt) + ' — من ' + esc(m.fromEmail) + ' إلى ' + esc(m.toEmail) +
            '<br><strong>' + esc(m.subject) + '</strong><br>' + esc(m.body) + '</p>';
        }).join("") : '<p>لا رسائل داخلية بعد.</p>') +
        '<label>الرد على مشترك (اختره)</label><select id="ownerMailTo">' +
        (subs.length ? subs.map(function (x) { return '<option value="' + x.id + '">' + esc(x.name) + ' — ' + esc(x.email) + '</option>'; }).join("")
                     : '<option value="">لا مشتركين بعد</option>') + '</select>' +
        '<label>موضوع الرد</label><input id="ownerMailSubject" placeholder="موضوع الرد">' +
        '<textarea id="ownerMailBody" rows="3" placeholder="اكتب الرد دون كلمات مرور"></textarea>' +
        '<p><button class="btn" id="ownerMailSend">إرسال الرد بالبريد الداخلي</button></p>' +

        '<h4 id="ownerFinance">الإدارة المالية والفوترة</h4>' +
        '<p>لا بيع أو قبض قبل حسمك النظامي؛ اعتماد الطلب لا يعني قبضًا. السداد تحويل/محفظة برقم الجوال ويثبت هنا باعتمادك بعد الاستلام فقط. لا ضريبة عليك حاليًا؛ تفعيلها برقم ضريبي صحيح فقط، ولا اعتماد ZATCA مدّعى.</p>' +
        (function () {
          var rev = ledger.filter(function (e) { return e.kind === "revenue"; })
            .reduce(function (a, e) { return a + (+e.amount || 0); }, 0);
          var exp = ledger.filter(function (e) { return e.kind === "expense"; })
            .reduce(function (a, e) { return a + (+e.amount || 0); }, 0);
          var revd = ledger.filter(function (e) { return e.kind === "reversal"; })
            .reduce(function (a, e) { return a + (+e.amount || 0); }, 0);
          return '<div class="grid"><div class="card"><h3>إيرادات مثبتة</h3><div class="price">' + rev + ' ر.س</div></div>' +
            '<div class="card"><h3>مصروفات</h3><div class="price">' + exp + ' ر.س</div></div>' +
            '<div class="card"><h3>عكوس موثقة</h3><div class="price">' + revd + ' ر.س</div></div>' +
            '<div class="card"><h3>الربح</h3><div class="price">' + (rev - exp - revd) + ' ر.س</div></div></div>';
        })() +
        '<h4>فواتير الاشتراك والترقية والتجديد</h4>' +
        (reqs.length ? reqs.slice().reverse().map(function (r, i) {
          var invNo = "INV-" + (1001 + reqs.length - 1 - i);
          var paid = ledger.some(function (e) { return e.requestId === r.id && e.kind === "revenue"; });
          var credited = ledger.some(function (e) { return e.requestId === r.id && e.kind === "reversal"; });
          return '<p><strong>فاتورة ' + invNo + '</strong> — ' + esc(r.kind) + ' — ' + esc(r.username) +
            ' (' + esc(r.email) + ' — ' + esc(r.mobile) + ')<br>الباقة: ' + esc(r.planName) +
            ' (' + (r.billing === "annual" ? "سنوي" : "شهري") + ') — قبل الخصم ' + r.price + ' ر.س' +
            (r.discountPercent ? ' — خصم ' + r.discountPercent + '٪ بكود ' + esc(r.couponCode || "") : ' — بلا خصم') +
            ' — <strong>الإجمالي ' + r.finalPrice + ' ر.س</strong> — السداد: تحويل/محفظة برقم الجوال' +
            ' — الحالة: ' + esc(r.status) + (paid ? ' — مسددة مثبتة ✅' : ' — غير مثبتة السداد') +
            (credited ? ' — صدر إشعار دائن' : '') +
            '<br><button class="btn ghost" data-invoice-print="' + r.id + '">طباعة / PDF الفاتورة</button> ' +
            '<button class="btn ghost" data-invoice-share="' + r.id + '">مشاركة الفاتورة</button> ' +
            (!paid && r.status === "approved" ? '<button class="btn" data-record-payment="' + r.id + '">إثبات سداد التحويل</button> ' : '') +
            (paid && !credited ? '<button class="btn ghost" data-credit-note="' + r.id + '">إلغاء/استرداد — إشعار دائن وعكس موثق</button>' : '') + '</p>';
        }).join("") : '<p>لا فواتير بعد؛ تظهر هنا طلبات الاشتراك والترقية والتجديد كفواتير.</p>') +
        '<h4>مصروف جديد</h4><div class="row"><div><label>بيان المصروف</label><input id="expTitle" placeholder="مثال: نطاق/استضافة"></div>' +
        '<div><label>المبلغ ر.س</label><input id="expAmount" type="number" min="0"></div></div>' +
        '<p><button class="btn ghost" id="expAdd">تسجيل مصروف (قيد مزدوج)</button> ' +
        '<button class="btn ghost" id="financeExport">تصدير التقرير المالي CSV</button></p>' +
        '<h4>بيانات السجل الضريبي</h4><p>القاعدة حرفيًا: إن سجلت رقمًا ضريبيًا صحيحًا (15 رقمًا يبدأ وينتهي بـ3) فُرضت ضريبة 15% إجبارية على الفواتير، وسعر الباقة شامل وتُستخرج منه مع QR. وإن كان الحقل فارغًا أو غير صحيح فلا ضريبة إطلاقًا ولا تفعيل يدوي.</p>' +
        '<div class="row"><div><label>الرقم الضريبي لدى Administrator</label><input id="vatNumber" dir="ltr" placeholder="3xxxxxxxxxxxxx3" value="' +
        esc((pricingCache && pricingCache.vatNumber) || "") + '"></div></div>' +
        '<p><span class="badge">' + (/^3\d{13}3$/.test((pricingCache && pricingCache.vatNumber) || "")
          ? "الضريبة مفروضة 15% برقم ضريبي صحيح مسجل" : "لا ضريبة — لا رقم ضريبي صحيح مسجل") + '</span></p>' +
        '<p><button class="btn ghost" id="vatSave">حفظ بيانات السجل الضريبي</button> ' +
        '<button class="btn ghost" id="vatOff">مسح الرقم الضريبي (لا ضريبة)</button></p>' +
        '<h4>سجل القيود والتدقيق (قيد مزدوج، عكس موثق بدل حذف)</h4>' +
        (ledger.length ? ledger.slice().reverse().map(function (e) {
          return '<p>' + fmtDate(e.createdAt) + ' — <strong>' + esc(e.title) + '</strong> — ' + e.amount + ' ر.س' +
            '<br>مدين: ' + esc(e.debit) + ' — دائن: ' + esc(e.credit) + ' — بواسطة ' + esc(e.by || OWNER_EMAIL) +
            (e.note ? ' — ' + esc(e.note) : '') + '</p>';
        }).join("") : '<p>لا قيود مالية بعد.</p>') +
        '<h4 id="ownerSubscriptions">إدارة الاشتراكات</h4><p>تجريبية '+stats.trial+' — نشطة '+stats.active+' — منتهية '+stats.expired+' — ملغاة '+stats.cancelled+' — موقوفة '+stats.suspended+'. الترقية والتمديد والتخفيض بعد الانتهاء، وسجل كل اشتراك في بطاقة المشترك وتاريخه.</p>' +
        '<h4 id="ownerNetworks">إدارة الشبكات والراوترات</h4><p>طلبات الطرازات '+res[2].length+' ببيانات تقنية وبموافقة العميل. بيانات شبكات المشتركين معزولة عنك بقواعد Firestore فلا تراها؛ حالة الاتصال الحقيقية تظهر للمشترك من وسيطه أو --.</p>' +
        '<h4 id="ownerServices">التحكم المركزي بالخدمات</h4><p>فعّل أو عطّل أو قيّد خدمة لكل باقة من محرر الباقات، وامنح استثناء لمشترك من إعدادات خدمته، أو أوقف خدمة للصيانة على مستوى المنصة.</p>' +
        '<div class="check-grid">'+C.SERVICE_CATALOG.map(function(sv){var off=(pset.maintenanceServices||[]).indexOf(sv.id)!==-1;return '<label><input type="checkbox" style="width:auto" data-maintenance-service value="'+sv.id+'"'+(off?' checked':'')+'> صيانة/إيقاف '+esc(sv.label)+'</label>';}).join("")+'</div>' +
        '<p><button class="btn ghost" id="maintenanceSave">حفظ إيقاف الخدمات للصيانة</button></p>' +
        '<h4 id="ownerUsers">إدارة المستخدمين والصلاحيات RBAC</h4><p>Administrator Super Admin كامل الصلاحيات ولا يُعطّل ولا تُسحب صلاحياته. بقية الأدوار قابلة للتعديل وإنشاء أدوار جديدة.</p>' +
        roles.map(function(r){return '<div class="card"><h3>'+esc(r.label)+' <small dir="ltr">'+esc(r.id)+'</small></h3><div class="check-grid">'+C.PERMISSIONS.map(function(pm){return '<label><input type="checkbox" style="width:auto" data-role-perm="'+esc(r.id)+'" value="'+pm+'"'+(r.locked||r.permissions.indexOf(pm)!==-1?' checked':'')+(r.locked?' disabled':'')+'> '+pm+'</label>';}).join("")+'</div>'+(r.locked?'<span class="badge">مقفل — Administrator</span>':'<button class="btn ghost" data-role-save="'+esc(r.id)+'">حفظ صلاحيات الدور</button>')+'</div>';}).join("") +
        '<div class="row"><div><label>اسم دور جديد</label><input id="newRoleName" placeholder="مثال: مشرف منطقة"></div><div><label>معرف الدور</label><input id="newRoleId" dir="ltr" placeholder="region_admin"></div></div>' +
        '<p><button class="btn ghost" id="roleCreate">إنشاء دور جديد</button></p>' +
        '<h4>الموظفون</h4>'+(staffUsers.length?staffUsers.map(function(u){return '<p><strong>'+esc(u.name||"--")+'</strong> — '+esc(u.email)+' — الدور: '+esc(u.role)+' — '+(u.archived?'مؤرشف':'يعمل الآن')+' <button class="btn ghost" data-staff-archive="'+u.id+'">'+(u.archived?'استعادة الموظف':'أرشفة الموظف')+'</button></p>';}).join(""):'<p>لا موظفين بعد؛ أنشئ حساباتهم في Firebase Auth ثم عيّن الدور هنا ببريدهم.</p>') +
        '<div class="row"><div><label>اسم الموظف</label><input id="staffName"></div><div><label>بريد الموظف</label><input id="staffEmail" type="email" dir="ltr"></div>' +
        '<div><label>الدور</label><select id="staffRole">'+roles.filter(function(r){return r.id!=="super_admin"&&r.id!=="subscriber";}).map(function(r){return '<option value="'+r.id+'">'+esc(r.label)+'</option>';}).join("")+'</select></div></div>' +
        '<p><button class="btn ghost" id="staffAdd">تعيين دور موظف</button></p>' +
        '<h4 id="ownerNotifications">الإشعارات</h4><p>إشعارات النظام والبريد الداخلي تعمل الآن. SMS وبوابات الدفع قابلة للتكامل لاحقًا دون ادعاء ربط أو تكلفة الآن.</p>' +
        '<h4 id="ownerReports">مركز التقارير التنفيذية</h4><p>مالي ومشتركون واشتراكات وباقات وتحويل تجربة وإلغاء وتجديد وموظفون ومبيعات ودعم وتشغيل وموردون وجودة — من بيانات حقيقية أو --. الإيرادات الصافية '+stats.netRevenue+' ر.س، المصروفات '+stats.expenses+'، الربح '+stats.netProfit+'، الأكثر مبيعًا '+esc(stats.bestPlan||"--")+'.</p><p><button type="button" class="btn" id="businessCsvBtn">تصدير سجلات الإدارة Excel/CSV</button> <button type="button" class="btn ghost" id="businessPrintBtn">طباعة / PDF التقرير</button></p>' +
        '<h4 id="ownerSettings">إعدادات النظام والقيود والشروط — تحكم الأدمن فقط</h4><p>كل إعدادات النظام والقيود والشروط من هنا بيدك وحدك يا Administrator؛ المشترك والزائر يريان نتيجتها قراءة فقط ولا يعدّلانها. الدفع تحويل باعتمادك بعد الاستلام، والأمان عزل Multi-Tenant وقواعد Firestore وتدقيق.</p>' +
        '<div class="row"><div><label>اسم المنصة</label><input id="platformName" value="'+esc(pset.name||"نت برو NetPro")+'"></div></div>' +
        '<h5>قيود الخدمات المجانية اليومية (0 = إيقاف الخدمة مجانًا)</h5><div class="row">' +
        [["support","فحص الدعم"],["speed","فحص السرعة"],["coverage","فاحص التغطية"],["qr","QR الضيوف"],["schedule","حاسبة الجدولة"],["dns","دليل DNS"],["diag","التشخيص"]].map(function(f){
          var v=(pset.freeLimits&&pset.freeLimits[f[0]]!=null)?pset.freeLimits[f[0]]:FREE_LIMITS[f[0]];
          return '<div><label>'+f[1]+'</label><input type="number" min="0" data-free-limit="'+f[0]+'" value="'+v+'"></div>';}).join("") + '</div>' +
        '<label>شروط الاستخدام</label><textarea id="termsText" rows="3">'+esc(pset.terms||DEFAULT_TERMS.terms)+'</textarea>' +
        '<label>سياسة الخصوصية</label><textarea id="privacyText" rows="3">'+esc(pset.privacy||DEFAULT_TERMS.privacy)+'</textarea>' +
        '<label>شروط الاشتراك والتجديد والإلغاء والاسترداد</label><textarea id="subscriptionTermsText" rows="3">'+esc(pset.subscriptionTerms||DEFAULT_TERMS.subscription)+'</textarea>' +
        '<label>سياسة الدعم الفني</label><textarea id="supportTermsText" rows="3">'+esc(pset.supportTerms||DEFAULT_TERMS.support)+'</textarea>' +
        '<label>سياسة أمن المعلومات</label><textarea id="securityTermsText" rows="3">'+esc(pset.securityTerms||DEFAULT_TERMS.security)+'</textarea>' +
        '<label>سياسة الدفع والفوترة</label><textarea id="billingTermsText" rows="3">'+esc(pset.billingTerms||DEFAULT_TERMS.billing)+'</textarea>' +
        '<p><button class="btn" id="platformSettingsSave">حفظ إعدادات النظام والقيود والشروط</button></p>' +
        C.BUSINESS_MODULES.map(function(m){return businessSectionHtml(m,businessRecords,subs);}).join("")+
        '<h4 id="ownerAudit">سجل العمليات والتدقيق</h4>' +
        (auditLogs.length?auditLogs.slice().reverse().slice(0,30).map(function(a){return '<p>'+fmtDate(a.createdAt)+' — '+esc(a.action)+' — '+esc(a.by||"--")+' — '+esc(a.detail||"")+'</p>';}).join(""):'<p>لا عمليات مدققة بعد أو قواعد التدقيق لم تُنشر بعد.</p>') +
        '<h4>سجل تسجيل الدخول</h4>' +
        (loginLogs.length?loginLogs.slice().reverse().slice(0,20).map(function(a){return '<p>'+fmtDate(a.createdAt)+' — '+esc(a.email||"--")+' — '+esc(a.role||"--")+'</p>';}).join(""):'<p>لا سجلات دخول بعد أو قواعدها لم تُنشر بعد.</p>') +
        '<h4 id="ownerModels">طلبات إدراج الطرازات</h4>' + (models.length ? models.map(function (r) {
          return '<p><strong>' + esc(r.brand) + ' ' + esc(r.model) + '</strong> (' + esc(r.firmware) + ') — ' +
            r.count + ' طلب — ' + esc(r.status) + '</p>';
        }).join("") : '<p>لا طلبات إدراج بعد.</p>') +
        '<h4 id="ownerSupport">طلبات الدعم</h4>' + (tickets.length ? tickets.slice().reverse().map(function (tk) {
          return '<p>' + fmtDate(tk.createdAt) + ' — ' + esc(tk.email || "") + ' — ' + esc(tk.category) +
            ' — ' + esc(tk.status) + '<br>' + esc(tk.message) +
            (tk.status.indexOf('مفتوح') === 0 ? '<br><button class="btn ghost" data-ticket-close="' + tk.id + '">إغلاق وأرشفة الطلب</button>' : '') +
            (tk.archived ? ' <span class="badge">مؤرشف</span>' : '') + '</p>';
        }).join("") : '<p>لا طلبات دعم بعد.</p>') + '</div></div>';
      // v3.9.2: owner sections are tab panels (18+ sections), no long scroll.
      (function () {
        var content = panel.querySelector(".portal-content"); if (!content) return;
        var heads = Array.prototype.slice.call(content.querySelectorAll(":scope > h4[id], :scope > section.business-module[id]"));
        heads.forEach(function (head, i) {
          var wrap = document.createElement("div");
          wrap.className = "owner-panel" + (head.id === "ownerHome" ? "" : " hidden");
          wrap.dataset.ownerPanel = head.id;
          content.insertBefore(wrap, head);
          var node = head;
          while (node && !(node !== head && ((node.tagName === "H4" && node.id) || (node.classList && node.classList.contains("business-module"))))) {
            var next = node.nextSibling; wrap.appendChild(node); node = next;
          }
        });
      })();
      panel.querySelectorAll("[data-owner-jump]").forEach(function (b) {
        b.onclick = function () {
          var name = b.dataset.ownerJump, found = false;
          panel.querySelectorAll("[data-owner-panel]").forEach(function (p) {
            var on = p.dataset.ownerPanel === name; if (on) found = true;
            p.classList.toggle("hidden", !on);
          });
          panel.querySelectorAll(".saas-side [data-owner-jump]").forEach(function (x) {
            x.classList.toggle("active", x.dataset.ownerJump === name);
          });
          if (!found) { var el = panel.querySelector("#" + name); if (el) el.scrollIntoView({ behavior: "auto", block: "start" }); }
        };
      });

      panel.querySelectorAll("[data-biz-add]").forEach(function (b) {
        b.onclick = function () {
          var mid = b.dataset.bizAdd, mod = C.BUSINESS_MODULES.filter(function(m){return m.id===mid;})[0];
          var q = function (attr) { var el = panel.querySelector("[" + attr + '="' + mid + '"]'); return el ? el.value.trim() : ""; };
          var title = q("data-biz-title");
          if (!title) return toast("اكتب عنوان السجل أولًا؛ لم يُحفظ شيء.");
          var rec = { module: mid, kind: q("data-biz-kind"), title: title, status: q("data-biz-status"),
            amount: q("data-biz-amount") === "" ? null : Math.max(0, +q("data-biz-amount") || 0),
            date: q("data-biz-date") || null, assignee: q("data-biz-assignee"), subscriber: q("data-biz-subscriber"),
            ref: q("data-biz-ref"), notes: q("data-biz-notes"), archived: false, by: OWNER_EMAIL, at: new Date().toISOString() };
          Cloud.addCollection("businessRecords", rec).then(function () {
            return Cloud.audit({ action: "business.create", by: OWNER_EMAIL, detail: mod.label + " — " + rec.kind + " — " + title });
          }).then(function () { toast("حُفظ سجل «" + title + "» في " + mod.label + " ✅"); renderOwnerPanel(panel); })
            .catch(function (e) { toast("تعذر الحفظ: " + Cloud.errAr(e) + " — تحقق من نشر قواعد businessRecords."); });
        };
      });
      panel.querySelectorAll("[data-biz-archive]").forEach(function (b) {
        b.onclick = function () {
          var r = businessRecords.filter(function (x) { return x.id === b.dataset.bizArchive; })[0]; if (!r) return;
          confirmAction(r.archived ? "استعادة سجل" : "أرشفة سجل",
            (r.archived ? "ستعود «" : "ستُؤرشف «") + r.title + "» دون حذف بياناتها.",
            function () { Cloud.updateDoc("businessRecords/" + r.id, { archived: !r.archived }).then(function () {
              return Cloud.audit({ action: r.archived ? "business.restore" : "business.archive", by: OWNER_EMAIL, detail: r.module + " — " + r.title });
            }).then(function () { toast((r.archived ? "استُعيد" : "أُرشف") + " سجل «" + r.title + "» ✅"); renderOwnerPanel(panel); })
              .catch(function (e) { toast(Cloud.errAr(e)); }); });
        };
      });
      var csvBtn = panel.querySelector("#businessCsvBtn");
      if (csvBtn) csvBtn.onclick = function () {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([C.businessCsv(businessRecords)], { type: "text/csv;charset=utf-8" }));
        a.download = "netpro-business-report.csv"; a.click(); setTimeout(function(){URL.revokeObjectURL(a.href);},1000);
        toast("نُزّل تقرير سجلات الإدارة المركزية Excel/CSV ✅");
      };
      var printBtn = panel.querySelector("#businessPrintBtn");
      if (printBtn) printBtn.onclick = function () { toast("افتح نافذة الطباعة واختر حفظ PDF للتقرير."); window.print(); };
      function collectPlans(){return plans.map(function(pl,i){var out=Object.assign({},pl);
        panel.querySelectorAll('[data-plan="'+i+'"]').forEach(function(el){var f=el.dataset.field;
          out[f]=el.type==="checkbox"?el.checked:(el.value===""?null:(el.type==="number"?+el.value:el.value));});
        out.services=[];panel.querySelectorAll('[data-plan-service="'+i+'"]:checked').forEach(function(el){out.services.push(el.value);});
        return C.normalizePlan(out,i);});}
      function savePricingAll(nextPlans,msg){var disc=Math.min(90,Math.max(0,+panel.querySelector("#annualDiscount").value||0));
        var trial={enabled:panel.querySelector("#trialEnabled").checked,days:14,services:[]};
        panel.querySelectorAll("[data-trial-service]:checked").forEach(function(el){trial.services.push(el.value);});trial.services=C.trialServicesFor(trial.services);
        var next=Object.assign({},pricingCache||{},{plans:nextPlans,annualDiscountPercent:disc,trialDays:trial.days,trial:trial,vatNumber:(pricingCache&&pricingCache.vatNumber)||null});
        return Cloud.savePricing(next).then(function(){pricingCache=next;renderPlans();Cloud.audit({action:"plans.save",by:OWNER_EMAIL,detail:msg});
          toast(msg);renderOwnerPanel(panel);}).catch(function(e){toast(Cloud.errAr(e));});}
      panel.querySelector("#plansSave").onclick=function(){var next=collectPlans();if(next.some(function(pl){return !(pl.price>0);}))return toast("لا توجد باقة مجانية؛ سعر كل باقة يجب أن يكون أكبر من صفر.");savePricingAll(next,"حُفظت الباقات وخدمات التجربة الأساسية في Firestore وظهرت فورًا دون تعديل كود.");};
      panel.querySelector("#planAdd").onclick=function(){var next=collectPlans();next.push(C.normalizePlan({id:"plan-"+Date.now(),name:"باقة جديدة",price:19,desc:"وصف الباقة",services:["overview","support"],sortOrder:next.length},next.length));
        savePricingAll(next,"أُنشئت باقة جديدة؛ عدّل اسمها وسعرها وخدماتها ثم احفظ.");};
      panel.querySelectorAll("[data-plan-archive]").forEach(function(b){b.onclick=function(){var next=collectPlans();var pl=next[+b.dataset.planArchive];
        confirmAction(pl.archived?"استعادة باقة":"أرشفة باقة",(pl.archived?"ستُستعاد باقة ":"ستُؤرشف باقة ")+pl.name+" دون حذف ودون مساس باشتراكات قائمة.",function(){pl.archived=!pl.archived;savePricingAll(next,pl.archived?"أُرشفت الباقة دون حذف.":"استُعيدت الباقة من الأرشفة.");});};});
      panel.querySelectorAll("[data-sub-action][data-sub-id]").forEach(function(b){b.onclick=function(){var x=subs.filter(function(y){return y.id===b.dataset.subId;})[0];var act=b.dataset.subAction;
        var labels={"extend-trial":"تمديد التجربة","grant-trial":"منح/استثناء تجربة","suspend":"إيقاف مؤقت","reactivate":"إعادة تفعيل"};
        confirmAction(labels[act],"سيُنفذ «"+labels[act]+"» للمشترك "+x.name+" ("+x.email+") دون حذف بياناته، ويُسجل في التدقيق.",function(){
          var patch={};var now=Date.now();
          if(act==="extend-trial"||act==="grant-trial")patch={status:"trial",trialUsed:true,trialStart:x.trialStart||now,trialEndsAt:Math.max(now,x.trialEndsAt||0)+trialConfig().days*86400000};
          if(act==="suspend")patch={status:"suspended"};
          if(act==="reactivate")patch={status:(x.expiresAt&&x.expiresAt>now)?"active":"expired",archived:false};
          Cloud.updateSubscriber(x.id,patch).then(function(){Cloud.audit({action:"subscriber."+act,by:OWNER_EMAIL,detail:x.email});
            Cloud.notify({toUid:x.id,title:labels[act],body:"حدّث Administrator حالة اشتراكك: "+labels[act]+". بياناتك محفوظة."}).catch(function(){});
            toast("تم «"+labels[act]+"» للمشترك "+x.name+".");renderOwnerPanel(panel);}).catch(function(e){toast(Cloud.errAr(e));});});};});
      panel.querySelectorAll("[data-role-save]").forEach(function(b){b.onclick=function(){var role=roles.filter(function(r){return r.id===b.dataset.roleSave;})[0];var perms=[];
        panel.querySelectorAll('[data-role-perm="'+role.id+'"]:checked').forEach(function(el){perms.push(el.value);});
        Cloud.setDoc("staffRoles/"+role.id,{id:role.id,label:role.label,permissions:perms}).then(function(){Cloud.audit({action:"role.save",by:OWNER_EMAIL,detail:role.id});
          toast("حُفظت صلاحيات دور "+role.label+".");renderOwnerPanel(panel);}).catch(function(e){toast(Cloud.errAr(e));});};});
      panel.querySelector("#roleCreate").onclick=function(){var id=panel.querySelector("#newRoleId").value.trim().toLowerCase();var name=panel.querySelector("#newRoleName").value.trim();
        if(!/^[a-z][a-z0-9_]{2,40}$/.test(id)||!name)return toast("أدخل اسم دور ومعرفًا إنجليزيًا صحيحًا.");
        Cloud.setDoc("staffRoles/"+id,{id:id,label:name,permissions:["dashboard.view"]}).then(function(){toast("أُنشئ الدور "+name+"; حدد صلاحياته ثم احفظ.");renderOwnerPanel(panel);}).catch(function(e){toast(Cloud.errAr(e));});};
      panel.querySelector("#staffAdd").onclick=function(){var email=panel.querySelector("#staffEmail").value.trim().toLowerCase();var name=panel.querySelector("#staffName").value.trim();var role=panel.querySelector("#staffRole").value;
        if(email===OWNER_EMAIL)return toast("Administrator Super Admin لا يُعيّن موظفًا ولا تُسحب صلاحياته.");
        if(!name||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return toast("أدخل اسم الموظف وبريدًا صحيحًا.");
        Cloud.setDoc("staffUsers/"+email.replace(/[^a-z0-9]/g,"_"),{name:name,email:email,role:role,archived:false}).then(function(){Cloud.audit({action:"staff.assign",by:OWNER_EMAIL,detail:email+" "+role});
          toast("عُيّن دور الموظف "+name+".");renderOwnerPanel(panel);}).catch(function(e){toast(Cloud.errAr(e));});};
      panel.querySelectorAll("[data-staff-archive]").forEach(function(b){b.onclick=function(){var u=staffUsers.filter(function(x){return x.id===b.dataset.staffArchive;})[0];
        confirmAction(u.archived?"استعادة موظف":"أرشفة موظف","سيُ"+(u.archived?"ستعاد":"ؤرشف")+" الموظف "+u.name+" دون حذف.",function(){
          Cloud.updateDoc("staffUsers/"+u.id,{archived:!u.archived}).then(function(){toast(u.archived?"استُعيد الموظف.":"أُرشف الموظف دون حذف.");renderOwnerPanel(panel);}).catch(function(e){toast(Cloud.errAr(e));});});};});
      panel.querySelector("#maintenanceSave").onclick=function(){var off=[];panel.querySelectorAll("[data-maintenance-service]:checked").forEach(function(el){off.push(el.value);});
        var next=Object.assign({},pricingCache||{plans:collectPlans()},{settings:Object.assign({},platformSettings(),{maintenanceServices:off})});
        Cloud.savePricing(next).then(function(){pricingCache=next;Cloud.audit({action:"services.maintenance",by:OWNER_EMAIL,detail:off.join(",")});
          toast(off.length?"أُوقفت خدمات الصيانة المحددة على مستوى المنصة.":"لا خدمات موقوفة للصيانة؛ كل الخدمات تعمل حسب الباقات.");renderOwnerPanel(panel);}).catch(function(e){toast(Cloud.errAr(e));});};
      panel.querySelector("#platformSettingsSave").onclick=function(){
        var limits={};panel.querySelectorAll("[data-free-limit]").forEach(function(el){limits[el.dataset.freeLimit]=Math.max(0,+el.value||0);});
        var next=Object.assign({},pricingCache||{plans:collectPlans()},
        {settings:Object.assign({},platformSettings(),{name:panel.querySelector("#platformName").value.trim()||"نت برو NetPro",
          freeLimits:limits,terms:panel.querySelector("#termsText").value.trim(),
          privacy:panel.querySelector("#privacyText").value.trim(),
          subscriptionTerms:panel.querySelector("#subscriptionTermsText").value.trim(),
          supportTerms:panel.querySelector("#supportTermsText").value.trim(),
          securityTerms:panel.querySelector("#securityTermsText").value.trim(),
          billingTerms:panel.querySelector("#billingTermsText").value.trim()})});
        Cloud.savePricing(next).then(function(){pricingCache=next;Cloud.audit({action:"settings.save",by:OWNER_EMAIL,detail:"system settings, free limits and terms"});
          toast("حُفظت إعدادات النظام والقيود والشروط، وتظهر للمشتركين قراءة فقط.");renderOwnerPanel(panel);}).catch(function(e){toast(Cloud.errAr(e));});};
      panel.querySelector("#couponCreate").onclick = function () {
        var code = panel.querySelector("#couponCode").value.trim().toUpperCase();
        var pct = +panel.querySelector("#couponPct").value;
        var days = Math.max(5, +panel.querySelector("#couponDays").value || 5);
        if (!/^[A-Z0-9_-]{3,24}$/.test(code)) return toast("الكود أحرف إنجليزية وأرقام، 3 على الأقل.");
        if (!(pct >= 1 && pct <= 100)) return toast("نسبة الخصم بين 1 و100.");
        Cloud.saveCoupon(code, { discountPercent: pct, billingScope: panel.querySelector("#couponScope").value, active: true,
          expiresAt: Date.now() + days * 86400000 })
          .then(function () { toast("أُنشئ كود الخصم " + code + " بنسبة " + pct + "٪ لمدة " + days + " يومًا للنطاق المحدد."); renderOwnerPanel(panel); })
          .catch(function (e) { toast(Cloud.errAr(e)); });
      };
      panel.querySelectorAll("[data-coupon-toggle]").forEach(function (b) {
        b.onclick = function () {
          var c = coupons.filter(function (x) { return x.id === b.dataset.couponToggle; })[0];
          confirmAction(c.active ? "إيقاف كود خصم" : "تفعيل كود خصم",
            (c.active ? "سيتوقف كود " : "سيعمل كود ") + c.id + " فورًا عند العملاء.",
            function () { Cloud.saveCoupon(c.id, { discountPercent: c.discountPercent, billingScope: c.billingScope || "both", active: !c.active, expiresAt: c.expiresAt })
            .then(function () { toast(c.active ? "أُوقف الكود " + c.id + "." : "فُعّل الكود " + c.id + " ويعمل الآن."); renderOwnerPanel(panel); })
            .catch(function (e) { toast(Cloud.errAr(e)); }); });
        };
      });
      panel.querySelectorAll("[data-approve],[data-reject]").forEach(function (b) {
        b.onclick = function () {
          var approve = b.hasAttribute("data-approve");
          var r = reqs.filter(function (x) { return x.id === (b.dataset.approve || b.dataset.reject); })[0];
          var note = approve ? "معتمد من Administrator — التفعيل بعد الاستلام والحسم النظامي"
                             : "مرفوض من Administrator — تواصل بالبريد الداخلي";
          confirmAction(approve ? "اعتماد طلب" : "رفض طلب",
            (approve ? "سيُعتمد طلب " : "سيُرفض طلب ") + r.kind + " — " + r.planName +
            " للمشترك " + r.username + ". الاعتماد لا يعني قبضًا؛ لا بيع أو قبض قبل الحسم النظامي.",
            function () { Cloud.updateRequest(r.id, { status: approve ? "approved" : "rejected", ownerNote: note })
            .then(function () {
              return null; // approval alone never activates; payment confirmation does
            })
            .then(function () {
              Cloud.notify({ toUid: r.tenantId, title: approve ? "اعتُمد طلبك ✅" : "حالة طلبك",
                body: approve ? "اعتُمد طلب " + r.planName + " وبانتظار تأكيد الدفع؛ لن تُفعّل الباقة قبل تأكيده." : "رُفض طلب " + r.planName + "؛ راسلنا بالبريد الداخلي للاستفسار." }).catch(function () {});
              toast(approve
              ? "اعتُمد الطلب فقط؛ التفعيل بعد تأكيد الدفع والاستلام والحسم النظامي."
              : "رُفض الطلب وسُجلت حالته للمشترك."); renderOwnerPanel(panel); })
            .catch(function (e) { toast(Cloud.errAr(e)); }); });
        };
      });
      panel.querySelectorAll("[data-ticket-close]").forEach(function (b) {
        b.onclick = function () {
          confirmAction("إغلاق وأرشفة طلب دعم", "سيُغلق الطلب ويُؤرشف دون حذف، ويبقى ظاهرًا في سجل الدعم.",
            function () {
              Cloud.updateTicket(b.dataset.ticketClose, { status: "مغلق — رد Administrator", archived: true })
                .then(function () { toast("أُغلق طلب الدعم وأُرشف دون حذف."); renderOwnerPanel(panel); })
                .catch(function (e) { toast(Cloud.errAr(e)); });
            });
        };
      });

      panel.querySelectorAll("[data-contact-mail]").forEach(function (b) {
        b.onclick = function () {
          var sel = panel.querySelector("#ownerMailTo");
          if (sel) sel.value = b.dataset.contactMail;
          panel.querySelector("#ownerMailSubject").focus();
          toast("اخترت المشترك للمراسلة الداخلية؛ اكتب الموضوع والرد ثم أرسل.");
        };
      });
      panel.querySelectorAll("[data-archive-sub],[data-restore-sub]").forEach(function (b) {
        b.onclick = function () {
          var archive = b.hasAttribute("data-archive-sub");
          var x = subs.filter(function (y) { return y.id === (b.dataset.archiveSub || b.dataset.restoreSub); })[0];
          confirmAction(archive ? "أرشفة مشترك" : "استعادة مشترك",
            (archive ? "سيُؤرشف " : "ستُستعاد أرشفة ") + x.name + " (" + x.email + ") دون حذف بياناته، " +
            (archive ? "ويخرج من القوائم والعدّادات النشطة. يمكنك استعادته لاحقًا." : "ويرجع للقوائم النشطة."),
            function () {
              Cloud.updateSubscriber(x.id, { archived: archive })
                .then(function () { toast(archive ? "أُرشف المشترك دون حذف؛ زر الاستعادة في قسم المؤرشفين." : "استُعيد المشترك من الأرشفة."); renderOwnerPanel(panel); })
                .catch(function (e) { toast(Cloud.errAr(e)); });
            });
        };
      });
      var broadcastBtn = panel.querySelector("#broadcastSend");
      if (broadcastBtn) broadcastBtn.onclick = function () {
        var audience = panel.querySelector("#broadcastAudience").value;
        var subject = panel.querySelector("#broadcastSubject").value.trim();
        var body = panel.querySelector("#broadcastBody").value.trim();
        if (!subject || body.length < 3) return toast("اكتب موضوعًا ونص رسالة جماعية.");
        var targets = activeSubs.filter(function (x) {
          if (audience === "marketing") return !!x.marketingConsent;
          if (audience === "active") return x.status === "active";
          if (audience === "trial") return x.status === "trial";
          return true;
        });
        if (!targets.length) return toast("لا مشتركين في هذا الجمهور؛ لم تُرسل أي رسالة.");
        confirmAction("إرسال جماعي", "ستصل الرسالة إلى " + targets.length +
          " مشتركًا بالبريد الداخلي والإشعارات، مع استبعاد المؤرشفين" +
          (audience === "marketing" ? " ومن لم يوافق على الترويج" : "") + ".",
          function () {
            Promise.all(targets.map(function (x) {
              return Promise.all([
                Cloud.sendMail({ fromUid: cloudUser.uid, fromEmail: OWNER_EMAIL, toUid: x.id,
                  toEmail: x.email, subject: subject, body: body }),
                Cloud.notify({ toUid: x.id, title: subject, body: body }).catch(function () {})
              ]);
            })).then(function () {
              toast("أُرسلت الرسالة الجماعية إلى " + targets.length + " مشتركًا.");
              renderOwnerPanel(panel);
            }).catch(function (e) { toast(Cloud.errAr(e)); });
          });
      };
      panel.querySelectorAll("[data-referral-approve],[data-referral-reject]").forEach(function (b) {
        b.onclick = function () {
          var approve = b.hasAttribute("data-referral-approve");
          var r = referrals.filter(function (x) { return x.id === (b.dataset.referralApprove || b.dataset.referralReject); })[0];
          var referrer = subs.filter(function (x) { return x.referralCode === r.referrerCode; })[0];
          var approvedCount = referrals.filter(function (x) {
            return x.referrerCode === r.referrerCode && x.status === "approved"; }).length;
          if (approve && !referrer) return toast("صاحب كود الإحالة غير موجود بين المشتركين؛ لم تُعتمد الإحالة.");
          if (approve && referrer.id === r.newUid) return toast("إحالة ذاتية مرفوضة؛ لم يُمنح أي أيام.");
          if (approve && approvedCount >= 5) return toast("بلغ صاحب الكود حد 5 إحالات معتمدة؛ لم تُعتمد هذه الإحالة.");
          confirmAction(approve ? "اعتماد إحالة" : "رفض إحالة",
            approve ? "سيحصل المشترك الجديد وصاحب الكود على 10 أيام إضافية لكل منهما."
                    : "ستُرفض إحالة " + r.newEmail + " دون منح أيام.",
            function () {
              var jobs = [Cloud.updateReferral(r.id, { status: approve ? "approved" : "rejected" })];
              if (approve) {
                var newSub = subs.filter(function (x) { return x.id === r.newUid; })[0];
                [newSub, referrer].forEach(function (x) {
                  if (!x) return;
                  var base = Math.max(Date.now(), x.expiresAt || 0, x.trialEndsAt || 0);
                  jobs.push(Cloud.updateSubscriber(x.id, { expiresAt: base + 10 * 86400000 }));
                  jobs.push(Cloud.notify({ toUid: x.id, title: "إحالة معتمدة 🎉",
                    body: "أُضيفت 10 أيام إلى اشتراكك من برنامج الإحالة." }).catch(function () {}));
                });
              }
              Promise.all(jobs).then(function () {
                toast(approve ? "اعتُمدت الإحالة وأُضيفت 10 أيام للطرفين." : "رُفضت الإحالة.");
                renderOwnerPanel(panel);
              }).catch(function (e) { toast(Cloud.errAr(e)); });
            });
        };
      });

      function vatInfo(r) {
        var vat = String((pricingCache && pricingCache.vatNumber) || "").trim();
        var ok = /^3\d{13}3$/.test(vat);
        var tax = ok ? Math.round(r.finalPrice * 15 / 115 * 100) / 100 : 0;
        return { vat: vat, ok: ok, tax: tax, taxable: Math.round((r.finalPrice - tax) * 100) / 100 };
      }
      function invoiceQrData(r) {
        var v = vatInfo(r);
        if (!v.ok) return "";
        function tlv(tag, value) {
          var bytes = new TextEncoder().encode(String(value));
          return String.fromCharCode(tag, bytes.length) +
            Array.from(bytes).map(function (b) { return String.fromCharCode(b); }).join("");
        }
        var payload = tlv(1, "نت برو NetPro") + tlv(2, v.vat) +
          tlv(3, new Date(r.createdAt && r.createdAt.toDate ? r.createdAt.toDate() : Date.now()).toISOString()) +
          tlv(4, r.finalPrice.toFixed(2)) + tlv(5, v.tax.toFixed(2));
        return btoa(payload);
      }
      function invoiceText(r) {
        var idx = reqs.indexOf(r);
        var v = vatInfo(r), vat = v.vat, vatOk = v.ok, tax = v.tax;
        return "فاتورة نت برو NetPro\nرقم الفاتورة: INV-" + (1001 + idx) +
          "\nالنوع: " + r.kind + "\nالمشترك: " + r.username + " — " + r.email + " — " + r.mobile +
          "\nالباقة: " + r.planName + " (" + (r.billing === "annual" ? "سنوي" : "شهري") + ")" +
          "\nقبل الخصم: " + r.price + " ر.س" +
          (r.discountPercent ? "\nخصم " + r.discountPercent + "% بكود " + (r.couponCode || "") : "\nبلا خصم") +
          (vatOk ? "\nالرقم الضريبي: " + vat + "\nالمبلغ الخاضع للضريبة: " + v.taxable + " ر.س" +
                   "\nضريبة القيمة المضافة 15% إجبارية (السعر شامل وتُستخرج منه): " + tax + " ر.س" +
                   "\nQR: " + invoiceQrData(r)
                 : "\nدون ضريبة قيمة مضافة — لا رقم ضريبي صحيح مسجل") +
          "\nالإجمالي: " + r.finalPrice + " ر.س\nطريقة السداد: تحويل/محفظة برقم الجوال" +
          "\nالحالة: " + r.status + "\nالتاريخ: " + fmtDate(r.createdAt) +
          "\nملاحظة: فاتورة اشتراك إلكترونية من المنصة، ليست فوترة ZATCA معتمدة.";
      }
      panel.querySelectorAll("[data-invoice-print]").forEach(function (b) {
        b.onclick = function () {
          var r = reqs.filter(function (x) { return x.id === b.dataset.invoicePrint; })[0];
          var w = window.open("", "_blank");
          if (!w) return toast("حجب المتصفح نافذة الطباعة؛ اسمح بالنوافذ المنبثقة ثم أعد المحاولة.");
          var qrHtml = "";
          var qrData = invoiceQrData(r);
          if (qrData) {
            try {
              var matrix = C.qrMatrix(qrData);
              qrHtml = '<div style="margin-top:16px">' + matrix.map(function (row) {
                return '<div style="display:flex">' + row.map(function (c) {
                  return '<span style="width:6px;height:6px;background:' + (c ? "#000" : "#fff") + '"></span>';
                }).join("") + "</div>";
              }).join("") + "<p>QR الفاتورة الضريبية</p></div>";
            } catch (e) { qrHtml = ""; }
          }
          w.document.write('<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>فاتورة نت برو</title>' +
            '<style>body{font-family:sans-serif;padding:32px;line-height:2}pre{white-space:pre-wrap;font:inherit}</style></head><body><pre>' +
            esc(invoiceText(r)) + "</pre>" + qrHtml + "</body></html>");
          w.document.close(); w.focus(); w.print();
          toast("فُتحت الفاتورة للطباعة أو الحفظ PDF.");
        };
      });
      panel.querySelectorAll("[data-invoice-share]").forEach(function (b) {
        b.onclick = function () {
          var r = reqs.filter(function (x) { return x.id === b.dataset.invoiceShare; })[0];
          var text = invoiceText(r);
          if (navigator.share) navigator.share({ title: "فاتورة نت برو", text: text })
            .then(function () { toast("شُوركت الفاتورة."); })
            .catch(function () { toast("أُلغيت مشاركة الفاتورة."); });
          else if (navigator.clipboard) navigator.clipboard.writeText(text)
            .then(function () { toast("نُسخت الفاتورة؛ الصقها في واتساب أو البريد لمشاركتها."); })
            .catch(function () { toast("تعذر نسخ الفاتورة؛ استخدم الطباعة/PDF."); });
          else toast("المشاركة غير متاحة في هذا المتصفح؛ استخدم الطباعة/PDF.");
        };
      });
      panel.querySelectorAll("[data-record-payment]").forEach(function (b) {
        b.onclick = function () {
          var r = reqs.filter(function (x) { return x.id === b.dataset.recordPayment; })[0];
          confirmAction("إثبات سداد تحويل", "ستُثبت استلام " + r.finalPrice + " ر.س من " + r.username +
            " تحويلًا/محفظة، ويُسجل قيد مزدوج مدين نقدية/محفظة ودائن إيرادات اشتراكات. لا تثبت إلا بعد الاستلام الفعلي والحسم النظامي.",
            function () {
              Cloud.addLedger({ kind: "revenue", requestId: r.id, amount: r.finalPrice,
                title: "إيراد " + r.kind + " — " + r.planName + " — " + r.username,
                debit: "نقدية/محفظة", credit: "إيرادات اشتراكات", by: OWNER_EMAIL,
                note: "سداد تحويل مثبت باعتماد Administrator" })
                .then(function () { var months=r.billing==="annual"?12:1;
                  return Promise.all([Cloud.updateRequest(r.id,{status:"paid",paymentConfirmedAt:Date.now()}),
                    Cloud.updateSubscriber(r.tenantId,{planId:r.planId,planName:r.planName,status:"active",
                      expiresAt:Date.now()+months*30*86400000})]); })
                .then(function () { Cloud.notify({toUid:r.tenantId,title:"تأكد الدفع وفُعّلت باقتك ✅",body:"فُعّلت باقة "+r.planName+" بعد تأكيد الدفع."}).catch(function(){});
                  toast("تأكد الدفع وفُعّلت الباقة وسُجل القيد المزدوج."); renderOwnerPanel(panel); })
                .catch(function (e) { toast(Cloud.errAr(e)); });
            });
        };
      });
      panel.querySelectorAll("[data-credit-note]").forEach(function (b) {
        b.onclick = function () {
          var r = reqs.filter(function (x) { return x.id === b.dataset.creditNote; })[0];
          confirmAction("إشعار دائن وعكس موثق", "سيصدر إشعار دائن بقيمة " + r.finalPrice +
            " ر.س ويُعكس القيد بقيد موثق بدل حذف الأصل، ويبقى كلاهما في سجل التدقيق.",
            function () {
              Cloud.addLedger({ kind: "reversal", requestId: r.id, amount: r.finalPrice,
                title: "إشعار دائن CN-" + (1001 + reqs.indexOf(r)) + " — إلغاء/استرداد " + r.planName + " — " + r.username,
                debit: "إيرادات اشتراكات (عكس)", credit: "نقدية/محفظة (استرداد)", by: OWNER_EMAIL,
                note: "عكس موثق بدل حذف القيد الأصلي" })
                .then(function () { toast("صدر الإشعار الدائن وسُجل العكس الموثق دون حذف."); renderOwnerPanel(panel); })
                .catch(function (e) { toast(Cloud.errAr(e)); });
            });
        };
      });
      var expBtn = panel.querySelector("#expAdd");
      if (expBtn) expBtn.onclick = function () {
        var title = panel.querySelector("#expTitle").value.trim();
        var amount = +panel.querySelector("#expAmount").value;
        if (!title || !(amount > 0)) return toast("أدخل بيان المصروف ومبلغًا أكبر من صفر.");
        confirmAction("تسجيل مصروف", "سيُسجل مصروف «" + title + "» بقيمة " + amount +
          " ر.س قيدًا مزدوجًا في سجل التدقيق دون حذف لاحق.",
          function () {
            Cloud.addLedger({ kind: "expense", amount: amount, title: "مصروف: " + title,
              debit: "مصروفات تشغيل", credit: "نقدية/محفظة", by: OWNER_EMAIL, note: "" })
              .then(function () { toast("سُجل المصروف قيدًا مزدوجًا."); renderOwnerPanel(panel); })
              .catch(function (e) { toast(Cloud.errAr(e)); });
          });
      };
      var exportBtn = panel.querySelector("#financeExport");
      if (exportBtn) exportBtn.onclick = function () {
        var rows = [["التاريخ", "النوع", "البيان", "المبلغ", "مدين", "دائن", "بواسطة", "ملاحظة"]]
          .concat(ledger.map(function (e) {
            return [fmtDate(e.createdAt), e.kind, e.title, e.amount, e.debit, e.credit, e.by || "", e.note || ""];
          }));
        var csv = "\ufeff" + rows.map(function (row) {
          return row.map(function (c) { return '"' + String(c == null ? "" : c).replace(/"/g, '""') + '"'; }).join(",");
        }).join("\n");
        var a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        a.download = "netpro-finance-report.csv"; a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
        toast("نُزّل التقرير المالي CSV بسجل القيود والتدقيق.");
      };
      var vatBtn = panel.querySelector("#vatSave");
      if (vatBtn) vatBtn.onclick = function () {
        var vat = panel.querySelector("#vatNumber").value.replace(/[٠-٩]/g, function (d) {
          return "٠١٢٣٤٥٦٧٨٩".indexOf(d); }).trim();
        if (vat && !/^3\d{13}3$/.test(vat))
          return toast("الرقم الضريبي غير صحيح؛ يجب أن يكون 15 رقمًا يبدأ وينتهي بـ3، أو اتركه فارغًا فلا ضريبة إطلاقًا.");
        confirmAction("حفظ بيانات السجل الضريبي", vat
          ? "سيُسجل الرقم الضريبي " + vat + " في Firestore وتُفرض ضريبة 15% إجبارية على الفواتير، والسعر شامل وتُستخرج منه مع QR. هذا ليس اعتماد ZATCA."
          : "الحقل فارغ: لن تُحتسب أي ضريبة في الفواتير.",
          function () {
            var next = Object.assign({}, pricingCache || { plans: platformPlans(), annualDiscountPercent: annualDiscount(), trialDays: 14 },
              { vatNumber: vat || null });
            Cloud.savePricing(next).then(function () {
              pricingCache = next;
              toast(vat ? "سُجل الرقم الضريبي الصحيح؛ الضريبة 15% مفروضة إجباريًا على الفواتير."
                        : "لا رقم ضريبي مسجل؛ لا ضريبة إطلاقًا في الفواتير.");
              renderOwnerPanel(panel);
            }).catch(function (e) { toast(Cloud.errAr(e)); });
          });
      };
      var vatOff = panel.querySelector("#vatOff");
      if (vatOff) vatOff.onclick = function () {
        confirmAction("مسح الرقم الضريبي", "سيُمسح الرقم الضريبي المسجل، فلا تُحتسب أي ضريبة في الفواتير الجديدة، وتبقى السابقة كما صدرت.",
          function () {
            var next = Object.assign({}, pricingCache || { plans: platformPlans(), annualDiscountPercent: annualDiscount(), trialDays: 14 },
              { vatNumber: null });
            Cloud.savePricing(next).then(function () {
              pricingCache = next;
              toast("مُسح الرقم الضريبي؛ لا ضريبة إطلاقًا في الفواتير الجديدة.");
              renderOwnerPanel(panel);
            }).catch(function (e) { toast(Cloud.errAr(e)); });
          });
      };
      panel.querySelector("#ownerMailSend").onclick = function () {
        var toUid = panel.querySelector("#ownerMailTo").value;
        var subject = panel.querySelector("#ownerMailSubject").value.trim();
        var body = panel.querySelector("#ownerMailBody").value.trim();
        if (!toUid) return toast("لا مشترك للرد عليه بعد.");
        if (!subject || body.length < 3) return toast("اكتب موضوعًا ونص رد قصيرًا.");
        var to = subs.filter(function (x) { return x.id === toUid; })[0];
        Cloud.sendMail({ fromUid: cloudUser.uid, fromEmail: OWNER_EMAIL,
          toUid: toUid, toEmail: to ? to.email : "", subject: subject, body: body })
          .then(function () { toast("أُرسل الرد بالبريد الداخلي داخل البوابة."); renderOwnerPanel(panel); })
          .catch(function (e) { toast(Cloud.errAr(e)); });
      };
    }).catch(function (e) {
      panel.innerHTML = '<div class="notice err">تعذر تحميل بيانات Firestore: ' + esc(Cloud.errAr(e)) +
        ' الخطوة التالية: تحقق من نشر قواعد Firestore وتوثيق بريدك ثم حدّث الصفحة.</div>';
    });
  }
  function couponFieldHtml() {
    return '<label>كوبون الخصم</label><select id="couponMode"><option value="none" selected>بلا خصم</option>' +
      '<option value="code">لدي كود خصم</option></select>' +
      '<div id="couponBox" class="hidden"><div class="row"><div><label>الكود</label>' +
      '<input id="couponInput" dir="ltr" placeholder="اكتب الكود"></div></div>' +
      '<p><button class="btn ghost" id="couponApply" type="button">تطبيق الكود</button></p>' +
      '<div id="couponOut" aria-live="polite"></div></div>';
  }
  function bindCoupon(box, holder) {
    var mode = box.querySelector("#couponMode"); if (!mode) return;
    function billingNow() {
      var sel = box.querySelector("#upBilling");
      return sel ? sel.value : "monthly";
    }
    mode.onchange = function () {
      box.querySelector("#couponBox").classList.toggle("hidden", mode.value !== "code");
      if (mode.value === "none") { holder.coupon = null;
        setActionStatus("ok", "الكوبون: بلا خصم — السعر كما هو دون خصم."); }
    };
    box.querySelector("#couponApply").onclick = function () {
      var code = box.querySelector("#couponInput").value.trim().toUpperCase();
      if (!code) return toast("اكتب كود الخصم أولًا ثم اضغط تطبيق.");
      Cloud.getCoupon(code).then(function (c) {
        if (!c || !c.active || (c.expiresAt && c.expiresAt < Date.now())) {
          holder.coupon = null;
          box.querySelector("#couponOut").innerHTML = '<div class="notice err">الكود غير صالح أو منتهٍ؛ بقي السعر بلا خصم.</div>';
          return toast("الكود غير صالح أو منتهٍ؛ لم يُطبق أي خصم.");
        }
        if (!C.couponAppliesTo(c, billingNow())) {
          holder.coupon = null;
          var scopeLabel = c.billingScope === "annual" ? "الاشتراك السنوي فقط" : "الاشتراك الشهري فقط";
          box.querySelector("#couponOut").innerHTML = '<div class="notice err">هذا الكود مخصص لـ' + scopeLabel + '؛ اختر تلك المدة ثم طبّقه.</div>';
          return toast("الكود مخصص لـ" + scopeLabel + ".");
        }
        holder.coupon = c;
        box.querySelector("#couponOut").innerHTML = '<div class="notice">✅ طُبق خصم ' + c.discountPercent +
          '٪ على الاشتراك ' + (billingNow() === "annual" ? "السنوي" : "الشهري") +
          '. لا يُجمع مع الخصم السنوي العام؛ يُطبق الأعلى منهما.</div>';
        toast("طُبق كود الخصم بنسبة " + c.discountPercent + "٪ على الاشتراك " + (billingNow() === "annual" ? "السنوي" : "الشهري") + ".");
      }).catch(function (e) { toast(Cloud.errAr(e)); });
    };
  }
  function renderAccount() {
    var box = $("#accountBox");
    if (signedInRole() && signedInRole().kind === "owner") {
      box.innerHTML = ownerPlanCardHtml() +
        '<div class="notice">أنت Administrator؛ لا طلب اشتراك لك. استخدم كل خدمات أعلى باقة من نظام الشبكة، وأدر البوابة من لوحة Administrator.</div>';
      bindGo(box); return;
    }
    if (!state.account) {
      box.innerHTML = '<div class="card"><h3>اشتراك جديد — تجربة 14 يومًا بالخدمات الأساسية فقط</h3>' +
        '<form id="subscribeForm" method="post" autocomplete="on">' +
        '<label>اسم المستخدم *</label><input id="accName" name="name" autocomplete="name">' +
        '<label>رقم الجوال *</label><input id="accMobile" name="tel" inputmode="tel" placeholder="05xxxxxxxx" autocomplete="tel">' +
        '<label>البريد الإلكتروني *</label><input id="accEmail" name="username" type="email" autocomplete="username">' +
        '<label>كود إحالة صديق (اختياري)</label><input id="accReferral" dir="ltr" placeholder="NP-XXXXXX">' +
        '<p>الإحالة: إن اعتمد Administrator إحالتك تحصل أنت وصاحب الكود على 10 أيام إضافية (بحد 5 إحالات معتمدة لصاحب الكود).</p>' +
        '<p><label><input type="checkbox" id="accMarketing" style="width:auto"> أوافق على رسائل الترويج والعروض بالبريد أو واتساب (اختياري، ويمكن إلغاؤه)</label></p>' +
        '<p>لا توجد باقة مجانية دائمة. عند إنشاء حسابك تُمنح تجربة 14 يومًا بكامل الخدمات الأساسية فقط دون بطاقة، وبعدها تُطالب بالترقية لاستمرار خدمات الاشتراك. اختيار الباقة والمدة والكوبون يكون بعد انتهاء التجربة عند الترقية فقط، ولا بيع أو قبض قبل الحسم النظامي.</p>' +
        '<label>كلمة المرور</label><div class="pw"><input id="accPass" name="password" type="password" autocomplete="new-password"><button type="button" data-eye="accPass" aria-label="إظهار كلمة المرور">👁</button></div>' +
        rememberHtml("accRemember") +
        '<p><button class="btn" id="accCreate" type="submit">إنشاء الحساب وبدء تجربة 14 يومًا أساسية</button></p></form>' +
        '</div>';
      bindEyes(box); bindRemember(box, "accRemember");
      box.querySelector("#subscribeForm").onsubmit = function (ev) { ev.preventDefault(); };
      $("#accCreate").onclick = function () {
        var mobile = C.normalizeSaudiMobile($("#accMobile").value);
        var email = $("#accEmail").value.trim().toLowerCase();
        if (!$("#accName").value.trim()) return toast("اسم المستخدم إلزامي؛ أدخله من فضلك.");
        if (!mobile) return toast("رقم الجوال غير صحيح؛ أدخل رقمًا سعوديًا يبدأ بـ05.");
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast("البريد الإلكتروني غير صحيح.");
        if (email === OWNER_EMAIL) { show("auth");
          return toast("هذا الحساب مسجل مسبقًا؛ سجّل دخولك من «دخول» وسيتعرف النظام على حسابك تلقائيًا."); }
        if ($("#accPass").value.length < 8) return toast("كلمة المرور 8 أحرف على الأقل.");
        var now = Date.now();
        Cloud.signUp(email, $("#accPass").value, rememberValue(box, "accRemember")).then(function (u) {
          cloudUser = u;
          return Cloud.createSubscriber(u.uid, { name: $("#accName").value.trim(), mobile: mobile,
            email: email, marketingConsent: $("#accMarketing").checked, planId: "basic", requestedPlanId: null, autoRenew: false, cancelRenewalAt: null,
            referralCode: "NP-" + u.uid.slice(0, 6).toUpperCase(),
            referredByCode: ($("#accReferral").value || "").trim().toUpperCase() || null,
            archived: false,
            planName: trialConfig().enabled ? "تجربة 14 يومًا — الخدمات الأساسية فقط" : "حساب دون باقة — اختر باقتك عند الترقية",
            status: trialConfig().enabled ? "trial" : "expired", trialUsed: trialConfig().enabled,
            trialStart: trialConfig().enabled ? now : null,
            trialEndsAt: trialConfig().enabled ? now + 14 * 86400000 : null,
            expiresAt: null, serviceOverrides: {}, history: [{at:now,action:trialConfig().enabled?"بدء تجربة 14 يومًا بالخدمات الأساسية فقط":"إنشاء حساب دون تجربة"}] })
          .then(function () { return loadCloudProfile(u); });
        }).then(function () {
          var refCode = ($("#accReferral").value || "").trim().toUpperCase();
          var jobs = [Cloud.notify({ toUid: cloudUser.uid, title: "أهلًا بك في نت برو",
              body: "بدأت تجربتك 14 يومًا بالخدمات الأساسية فقط. اختيار الباقة والمدة والكوبون يكون بعد انتهاء التجربة عند الترقية فقط." }).catch(function () {})];
          if (refCode) jobs.push(Cloud.createReferral({ newUid: cloudUser.uid, newEmail: email,
            referrerCode: refCode, status: "pending" }).catch(function () {}));
          return Promise.all(jobs);
        })
        .then(function () {
          toast("أهلًا بك " + state.account.name + "، بدأت تجربتك 14 يومًا بالخدمات الأساسية فقط في حسابك السحابي. اختيار الباقة والمدة والكوبون بعد انتهاء التجربة عند الترقية فقط.");
          closeAuthModal(); show("subscribe");
        }).catch(function (e) { toast(Cloud.errAr(e)); });
      };
      return;
    }
    var t = C.trialState(state.account.trialStart, Date.now());
    var exp = state.account.expiresAt;
    var remind = "";
    if (state.account.status === "trial" && t.active && t.daysLeft <= 3)
      remind = '<div class="notice warn">⏳ تنبيه: متبقي من تجربتك الأساسية ' + t.daysLeft + ' يوم؛ رقِّ باقتك قبل انتهائها حتى تستمر خدمات الاشتراك.</div>';
    if (state.account.status === "trial" && !t.active)
      remind = '<div class="notice err">انتهت تجربتك الأساسية 14 يومًا؛ لا توجد باقة مجانية دائمة. بياناتك محفوظة ويمكنك الدخول والاطلاع على فواتيرك، ورقِّ باقتك الآن لاستمرار خدمات الاشتراك.</div>';
    if (exp && exp - Date.now() < 7 * 86400000 && exp > Date.now())
      remind = '<div class="notice warn">⏳ تنبيه: اشتراكك ينتهي خلال ' + Math.ceil((exp - Date.now()) / 86400000) + ' يوم؛ جدّد قبل الانتهاء.</div>';
    box.innerHTML = subscriberPlanCardHtml() + '<div class="card"><h3>أهلًا ' + esc(state.account.name) + '</h3>' + remind +
      "<p>الباقة: <strong>" + esc(state.account.plan) + "</strong> — الحالة: " + esc(state.account.status) + " — " +
      (state.account.status === "trial"
        ? (t.active ? "متبقي من التجربة " + t.daysLeft + " يوم" : "انتهت التجربة")
        : "ينتهي الاشتراك " + fmtDate(exp)) + "</p>" +
      (C.effectiveSubscriptionStatus(state.account) === "active" && exp
        ? '<div class="notice">✅ اشتراكك المدفوع مستمر حتى <strong>' + fmtDate(exp) + '</strong>. الخروج من الحساب أو إلغاء التجديد لا يقطعه ولا يخرجك من النظام قبل نهاية مدته.' +
          (state.account.autoRenew === false
            ? '<br>التجديد التلقائي ملغي؛ ستستمر الخدمة حتى نهاية المدة المدفوعة فقط.</div>'
            : '</div><p><button class="btn ghost" id="cancelRenewal">إلغاء التجديد فقط — مع استمرار اشتراكي حتى نهايته</button></p>')
        : '') +
      '<div class="row"><button class="btn" id="goSystem">دخول نظام الشبكة</button>' +
      '<button class="btn ghost" id="accLogout">خروج من الحساب فقط</button></div>' +
      "<p>حساب الاشتراك للإدارة والترقية والدعم فقط؛ التشغيل اليومي من دخول النظام بحساب كل مختص.</p>" +
      "<p>اسم المستخدم: " + esc(state.account.name) + " — الجوال: " + esc(state.account.mobile) +
      " — البريد: " + esc(state.account.email) + " — موافقة الترويج: " + (state.account.marketingConsent ? "نعم" : "لا") + "</p></div>" +
      '<div class="card"><h3>الترقية والتمديد</h3><p>أثناء اشتراكك: تمديد باقتك الحالية أو الترقية لباقة أعلى فقط، ولا اشتراك جديد بباقتك الحالية أو أقل منها. بعد انتهاء الفترة يحق لك اختيار أي باقة.</p>' +
      '<p>الطلبات المدفوعة بانتظار اعتماد Administrator؛ لا بيع أو قبض قبل الحسم النظامي، والتفعيل بعد الاستلام واعتماده.</p>' +
      '<label>مدة الاشتراك</label><select id="upBilling"><option value="monthly">شهري</option>' +
      '<option value="annual">سنوي' + (annualDiscount() ? ' — خصم ' + annualDiscount() + '٪' : '') + '</option></select>' +
      couponFieldHtml() +
      platformPlans().filter(function (pl) { return pl.price > 0; }).map(function (pl) {
        var act = C.planActionFor({ status: state.account.status, currentPlanId: state.account.planId,
          expired: subscriptionExpired() }, pl, currentPlanObj());
        var btn = act.disabled ? '<span class="badge off">' + esc(act.label) + '</span>'
          : act.action === "extend" ? '<span class="badge">باقتك الحالية — تعمل الآن</span> <button class="btn" data-renew="' + pl.id + '">طلب تمديد باقتي الحالية</button>'
          : act.action === "upgrade" ? '<button class="btn" data-upgrade="' + pl.id + '">طلب ترقية إلى ' + esc(pl.name) + '</button>'
          : '<button class="btn" data-upgrade="' + pl.id + '">اختيار باقة ' + esc(pl.name) + '</button>';
        return '<p><strong>' + esc(pl.name) + '</strong> — ' + pl.price + ' ر.س/شهر' + (vatRegistered() ? ' شامل الضريبة' : '') + ' — سنويًا ' + annualPrice(pl) + ' ر.س ' + btn + '</p>';
      }).join("") + '<div id="myRequests"><p><span class="spinner"></span> جارٍ تحميل طلباتي من Firestore…</p></div></div>' +
      '<div class="card"><h3>الإحالة والإشعارات</h3>' +
      '<p>كود إحالتك: <strong dir="ltr">' + esc(state.account.referralCode || "--") + '</strong> — شاركه مع صديق؛ عند اعتماد Administrator إحالته تحصلان على 10 أيام إضافية (بحد 5 إحالات معتمدة).</p>' +
      '<div id="myNotifications"><p><span class="spinner"></span> جارٍ تحميل إشعاراتك…</p></div></div>' +
      '<div class="card"><h3>الدعم والبريد الداخلي</h3>' +
      '<label>موضوع الرسالة لدى Administrator</label><input id="mailSubject" placeholder="مثال: سؤال عن الترقية">' +
      '<label>رسالتك</label><textarea id="mailBody" rows="4" placeholder="اشرح طلبك دون كلمات مرور"></textarea>' +
      '<p><button class="btn" id="mailSend">إرسال لدى Administrator بالبريد الداخلي</button></p>' +
      '<div id="myMail"><p><span class="spinner"></span> جارٍ تحميل البريد الداخلي…</p></div></div>';
    var holder2 = { coupon: null }; bindCoupon(box, holder2);
    $("#goSystem").onclick = function () { show("system"); };
    var cancelRenewalBtn = $("#cancelRenewal");
    if (cancelRenewalBtn) cancelRenewalBtn.onclick = function () {
      confirmAction("إلغاء التجديد فقط",
        "لن يُقطع اشتراكك المدفوع ولن تخرج من النظام؛ سيستمر حتى " + fmtDate(exp) + "، ويُلغى التجديد التلقائي فقط.",
        function () {
          Cloud.updateSubscriber(cloudUser.uid, { autoRenew: false, cancelRenewalAt: Date.now() })
            .then(function () {
              state.account.autoRenew = false; state.account.cancelRenewalAt = Date.now();
              toast("أُلغي التجديد فقط؛ اشتراكك المدفوع مستمر حتى " + fmtDate(exp) + ".");
              renderAccount();
            }).catch(function (e) { toast(Cloud.errAr(e)); });
        });
    };
    box.querySelectorAll("[data-upgrade],[data-renew]").forEach(function (b) {
      b.onclick = function () {
        var plan = platformPlans().filter(function (pl) { return pl.id === (b.dataset.upgrade || b.dataset.renew); })[0];
        var kind = b.hasAttribute("data-upgrade") ? (subscriptionExpired() ? "طلب اشتراك" : "طلب ترقية") : "طلب تمديد";
        var billing = $("#upBilling").value;
        confirmAction(kind + " إلى " + plan.name,
          "سيُرسل الطلب لدى Administrator بانتظار اعتماده. لا بيع أو قبض الآن، والتفعيل بعد الاستلام والحسم النظامي.",
          function () {
            addSubRequest(kind, plan, billing, holder2.coupon)
              .then(function () { toast("أُرسل " + kind + " إلى " + plan.name + " وهو بانتظار اعتماد Administrator."); renderAccount(); })
              .catch(function (e) { toast(Cloud.errAr(e)); });
          });
      };
    });
    $("#mailSend").onclick = function () {
      var subject = $("#mailSubject").value.trim(), body = $("#mailBody").value.trim();
      if (!subject || body.length < 3) return toast("اكتب موضوعًا ورسالة قصيرة لدى Administrator.");
      Cloud.sendMail({ fromUid: cloudUser.uid, fromEmail: state.account.email,
        toUid: "platform-owner", toEmail: OWNER_EMAIL, subject: subject, body: body })
        .then(function () { toast("أُرسلت رسالتك لدى Administrator بالبريد الداخلي."); renderAccount(); })
        .catch(function (e) { toast(Cloud.errAr(e)); });
    };
    $("#accLogout").onclick = function () {
      confirmAction("خروج من الحساب فقط", "سيُقفل دخولك على هذا الجهاز فقط. لن يُلغى اشتراكك المدفوع ولن تُقطع خدمتك؛ يستمر حتى نهاية مدته، وبياناتك محفوظة في حسابك السحابي.", function () {
        Cloud.signOut().then(function () {
          state.systemUser = null; subscriberSession = false; state.account = null; cloudProfile = null;
          cloudUser = null; updateAuthButton(); show("home"); toast("خرجت من الحساب ومُسحت جلستك من هذا الجهاز فقط؛ اشتراكك المدفوع مستمر حتى نهاية مدته.");
        });
      });
    };
    Cloud.myRequests(cloudUser.uid).then(function (reqs) {
      var el = $("#myRequests"); if (!el) return;
      el.innerHTML = reqs.length ? '<h4>طلباتي</h4>' + reqs.slice().reverse().map(function (r) {
        return '<p>' + esc(r.kind) + ' — ' + esc(r.planName) + ' — ' + r.finalPrice + ' ر.س — ' +
          esc(r.status === "pending" ? "بانتظار اعتماد Administrator" : r.status) +
          (r.ownerNote ? ' — ' + esc(r.ownerNote) : '') + ' — ' + fmtDate(r.createdAt) + '</p>';
      }).join("") : '<p>لا طلبات ترقية أو تجديد بعد.</p>';
    }).catch(function (e) { var el = $("#myRequests"); if (el) el.innerHTML = '<div class="notice err">' + esc(Cloud.errAr(e)) + '</div>'; });
    Cloud.myNotifications(cloudUser.uid).then(function (notes) {
      var el = $("#myNotifications"); if (!el) return;
      var unread = notes.filter(function (n) { return !n.read; });
      el.innerHTML = '<h4>إشعاراتي' + (unread.length ? ' (' + unread.length + ' غير مقروء)' : '') + '</h4>' +
        (notes.length ? notes.slice().reverse().map(function (n) {
          return '<p>' + (n.read ? '' : '<span class="badge">جديد</span> ') + fmtDate(n.createdAt) +
            ' — <strong>' + esc(n.title) + '</strong><br>' + esc(n.body) +
            (n.read ? '' : ' <button class="btn ghost" data-note-read="' + n.id + '">تحديد مقروء</button>') + '</p>';
        }).join("") : '<p>لا إشعارات بعد.</p>');
      el.querySelectorAll("[data-note-read]").forEach(function (b) {
        b.onclick = function () {
          Cloud.markNotificationRead(b.dataset.noteRead)
            .then(function () { toast("حُدد الإشعار مقروءًا."); renderAccount(); })
            .catch(function (e) { toast(Cloud.errAr(e)); });
        };
      });
    }).catch(function () { var el = $("#myNotifications"); if (el) el.innerHTML = '<p>الإشعارات غير متاحة بعد؛ تُفعّل بعد نشر قواعد Firestore المحدثة.</p>'; });
    Cloud.myMail(cloudUser.uid).then(function (mail) {
      var el = $("#myMail"); if (!el) return;
      el.innerHTML = mail.length ? '<h4>صندوق البريد الداخلي</h4>' + mail.slice().reverse().map(function (m) {
        return '<p>' + fmtDate(m.createdAt) + ' — من ' + esc(m.fromEmail) + '<br><strong>' + esc(m.subject) + '</strong><br>' + esc(m.body) + '</p>';
      }).join("") : '<p>لا رسائل داخلية بعد.</p>';
    }).catch(function () {});
  }
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return "h" + h; }
  function bindEyes(scope) {
    scope.querySelectorAll("[data-eye]").forEach(function (b) {
      b.setAttribute("aria-pressed", "false");
      b.onclick = function () { var i = document.getElementById(b.dataset.eye);
        i.type = i.type === "password" ? "text" : "password";
        b.setAttribute("aria-pressed", i.type === "text" ? "true" : "false");
        b.setAttribute("aria-label", i.type === "text" ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"); };
    });
  }

  // ---- system login (stage 2) ----
  var ROLES = [
    { id: "owner", label: "مالك الشبكة / المدير", tabs: ["overview", "wifi", "sites", "speed", "devices", "services", "diag"] },
    { id: "family", label: "مسؤول الأسرة", tabs: ["overview", "wifi", "sites", "devices", "services"] },
    { id: "viewer", label: "مشاهدة فقط", tabs: ["overview", "devices", "diag"] }
  ];
  function allowedSystemTabs() {
    if (signedInRole() && signedInRole().kind === "owner")
      return ["overview", "wifi", "sites", "speed", "devices", "services", "diag"];
    if (!state.account) return [];
    var eff = C.effectiveSubscriptionStatus(state.account);
    if (eff !== "trial" && eff !== "active") return [];
    var services = eff === "trial" ? trialConfig().services
      : ((currentPlanObj() && currentPlanObj().services) || []);
    var tabs = [];
    if (services.indexOf("overview") !== -1) tabs.push("overview");
    if (services.indexOf("wifi") !== -1) tabs.push("wifi");
    if (services.indexOf("sites") !== -1) tabs.push("sites");
    if (services.indexOf("speed") !== -1) tabs.push("speed");
    if (services.indexOf("devices") !== -1) tabs.push("devices");
    if (["alerts", "guests", "reports", "parental"].some(function (x) { return services.indexOf(x) !== -1; })) tabs.push("services");
    if (services.indexOf("diagnostics") !== -1) tabs.push("diag");
    return tabs;
  }
  function renderSystem() {
    var box = $("#systemBox");
    if (signedInRole() && signedInRole().kind === "owner") {
      box.innerHTML = ownerPlanCardHtml() + '<div class="card"><h3>دخول نظام الشبكة — Administrator</h3>' +
        '<p>تدخل بكامل مواصفات أعلى باقة وجميع خدماتها دون حدود مجانية ودون اشتراك، ' +
        'وتظهر أقسام إدارة البوابة منفصلة في القائمة الجانبية.</p>' +
        '<p><button class="btn" id="ownerEnterSystem">دخول كل الخدمات الآن</button></p></div>';
      bindGo(box);
      box.querySelector("#ownerEnterSystem").onclick = function () {
        state.systemUser = { id: "owner", label: "Administrator — أعلى باقة كاملة",
          tabs: ["overview", "wifi", "sites", "speed", "devices", "services", "diag"] };
        state.net = C.emptyNetwork(); state.net.services = store.get("servicesReal", C.emptyServices());
        openDash();
      };
      return;
    }
    if (!state.account && !state.demo) {
      box.innerHTML = '<div class="notice warn">ادخل من زر «دخول» أولًا، ثم عد هنا لدخول النظام. لا دخول تجريبي؛ اللوحة لشبكتك الحقيقية فقط.</div><p><button class="btn" data-go="auth">دخول</button></p>';
      box.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { show(b.dataset.go); }; });
      return;
    }
    var effStatus = C.effectiveSubscriptionStatus(state.account);
    if (effStatus !== "trial" && effStatus !== "active") {
      box.innerHTML = '<div class="notice err">انتهت تجربتك أو اشتراكك؛ لا توجد باقة مجانية دائمة. بياناتك محفوظة ويمكنك الدخول لحسابك وفواتيرك، ورقِّ باقتك لاستمرار خدمات النظام.</div>' +
        '<p><button class="btn" data-go="subscribe">الترقية الآن</button></p>';
      box.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { show(b.dataset.go); }; });
      return;
    }
    box.innerHTML = '<div class="card"><h3>من يدخل الآن؟</h3>' +
      (effStatus === "trial" ? '<p>تجربتك 14 يومًا بالخدمات الأساسية فقط؛ الخدمات الأعلى تُفتح بالترقية.</p>' : '') + ROLES.map(function (r) {
      return '<p><button class="btn ghost" data-role="' + r.id + '">' + r.label + "</button></p>";
    }).join("") + "<p>لكل مختص صلاحياته؛ المشاهدة فقط لا تغيّر شيئًا.</p></div>";
    box.querySelectorAll("[data-role]").forEach(function (b) {
      b.onclick = function () {
        var role = ROLES.filter(function (r) { return r.id === b.dataset.role; })[0];
        var allowed = allowedSystemTabs();
        state.systemUser = { id: role.id, label: role.label,
          tabs: role.tabs.filter(function (t) { return allowed.indexOf(t) !== -1; }) };
        if (!state.systemUser.tabs.length) return toast("لا خدمات نظام متاحة في حالتك الحالية؛ رقِّ باقتك لاستمرار الخدمات.");
        if (!state.demo) { state.net = C.emptyNetwork(); state.net.services = store.get("servicesReal", C.emptyServices()); }
        openDash();
      };
    });
  }
  $("#switchUser").onclick = function () { state.systemUser = null; show("system"); };
  var dashBell = $("#dashBell"); if (dashBell) dashBell.onclick = function () { renderTab("services"); };
  var dashGear = $("#dashGear"); if (dashGear) dashGear.onclick = function () { renderTab("diag"); };

  // ---- dashboard ----
  var currentTab = "overview";
  var selectedDeviceId = null;
  function openDash() {
    if (!state.net) { state.net = C.emptyNetwork(); state.net.services = store.get("servicesReal", C.emptyServices()); }
    $("#dashTitle").textContent = "بوابة إدارة الشبكة المنزلية الذكية";
    var banner = $("#modeBanner");
    banner.className = "notice real-mode";
    banner.innerHTML = "✅ <strong>شبكتك الحقيقية فقط:</strong> لا بطاقات تجريبية. ما لم يأتِ من مودمك عبر الوسيط يظهر فارغًا أو «--».";
    var oldOwnerGroup = document.querySelector("#ownerSideGroup");
    if (oldOwnerGroup) oldOwnerGroup.remove();
    if (signedInRole() && signedInRole().kind === "owner") {
      var grp = document.createElement("div"); grp.id = "ownerSideGroup";
      grp.innerHTML = '<div class="side-group">إدارة البوابة — Administrator</div>' +
        '<button type="button" data-go="owner">👑 لوحة Administrator</button>' +
        '<button type="button" data-go="owner">📦 إدارة الباقات والمشتركين</button>' +
        '<button type="button" data-go="owner">💰 الإدارة المالية والفوترة</button>' +
        '<button type="button" data-go="owner">💬 التواصل والدعم</button>';
      $("#dashTabs").appendChild(grp); bindGo(grp);
      $("#dashTitle").textContent = "بوابة إدارة الشبكة المنزلية الذكية";
      banner.innerHTML = "👑 <strong>Administrator:</strong> كامل مواصفات أعلى باقة بجميع خدماتها دون حدود مجانية ودون اشتراك، وأقسام إدارة البوابة منفصلة أسفل القائمة الجانبية. شبكتك الحقيقية فقط؛ ما لم يأتِ من مودمك يظهر فارغًا أو «--».";
    }
    document.querySelectorAll("#dashTabs button[data-tab]").forEach(function (b) {
      b.classList.toggle("hidden", state.systemUser.tabs.indexOf(b.dataset.tab) === -1);
      b.onclick = function () { renderTab(b.dataset.tab); };
    });
    renderAgent(); renderTab(state.systemUser.tabs[0] || "overview"); show("dash"); updateDashHero(); startLiveDash();
  }
  function canWrite() { return state.systemUser && state.systemUser.id !== "viewer"; }

  function modemFields() {
    var sel = state.agent.modemSelection;
    return '<label for="modemSel">المودم</label><select id="modemSel">' +
      '<option value="auto"' + (sel.selection === "auto" ? " selected" : "") +
      '>🔎 كشف تلقائي من قاعدة المودمات السعودية (الأساسي)</option>' +
      modemOptionsHtml(sel.selection) + "</select>" +
      '<div id="modemDynamicFields">' + dynamicModemFieldsHtml("modem", sel) + "</div>" +
      ((sel.candidates || []).length > 0
        ? '<div class="notice warn"><strong>كُشفت العائلة تلقائيًا والطراز غامض؛ الاختيار اليدوي احتياطي:</strong>' +
          '<select id="modemCandidateSel"><option value="" selected disabled>اختر طراز المودم</option>' + modemOptionsHtml("", sel.candidates.map(function (c) { return c.entryId; })) +
          "</select></div>" : "");
  }
  function autostartLine() {
    var a = state.agent;
    if (!a.autostart) return "<p>جارٍ قراءة حالة البدء التلقائي مع ويندوز…</p>";
    return "<p>البدء التلقائي مع ويندوز: <strong>" +
      (a.autostart.enabled ? "مفعّل ✅ يعمل في الخلفية مع تسجيل الدخول ويعيد تشغيل نفسه إن تعطل"
                           : "معطّل — لن يعمل وحده بعد إعادة تشغيل الكمبيوتر") + "</strong></p>";
  }
  function agentGet(path) {
    var headers = {};
    if (state.agent.token) headers["X-NetPro-Token"] = state.agent.token;
    var opts = { method: "GET", headers: headers, mode: "cors", credentials: "omit", cache: "no-store" };
    try { opts.targetAddressSpace = "loopback"; } catch (e) {}
    return fetch(state.agent.base + path, opts).then(function (r) { return r.json(); });
  }
  function fetchAutostart() {
    return agentGet("/api/autostart").then(function (r) {
      state.agent.autostart = (r && r.autostart) || { enabled: null };
      renderAgent();
    }).catch(function () { state.agent.autostart = { enabled: null }; renderAgent(); });
  }
  // ---- single source of truth for agent status ----
  // Banner, diagnostics and the connection card all render state.agent.health.
  // Nothing else may invent its own running/stopped verdict.
  function agentHealthLine() {
    var h = state.agent.health;
    if (h.kind === "checking")
      return '<span class="badge off">جارٍ فحص الوسيط</span> لحظات ونعرض حالة واحدة مؤكدة.';
    if (h.kind === "old")
      return '<span class="badge warn">الوسيط يعمل لكنه إصدار قديم</span> يعمل الآن على ' + esc(h.base) +
        ' بالإصدار ' + esc(h.version) + '، والصفحة بالإصدار ' + esc(C.VERSION) +
        '. حدّث الوسيط مرة واحدة بالمثبّت الجديد، وبعدها سيعمل تلقائيًا في الخلفية مع تشغيل ويندوز.' +
        (h.paired ? ' (الوسيط القديم يفيد أنه مقترن.)' : '');
    if (h.kind === "current")
      return '<span class="badge">الوسيط يعمل الآن</span> الإصدار ' + esc(h.version) + ' على ' + esc(h.base) +
        (state.agent.paired ? ' — مقترن تلقائيًا' : ' — جارٍ الاقتران التلقائي') +
        (state.agent.startedAt ? ' — يعمل منذ ' + esc(state.agent.startedAt) : '') + '.';
    return '<span class="badge off">الوسيط متوقف</span> لا يرد الوسيط الآن. إن ثبّته من قبل فشغّله الآن أو أصلحه بالمثبّت؛ وبعد التثبيت سيعمل وحده في الخلفية مع كل تسجيل دخول لويندوز.';
  }
  function renderAgentHealth() {
    var h = state.agent.health, box = $("#agentLiveStatus");
    var ka = $("#kpiAgent"), na = $("#homeNetAgent"), nc = $("#homeNetCheck"), nv = $("#homeNetVerdict");
    var running = h.kind === "current" || h.kind === "old";
    if (ka) ka.textContent = h.kind === "checking" ? "…" : running ? "يعمل الآن" : "متوقف";
    if (na) na.textContent = h.kind === "checking" ? "جارٍ الفحص…" : running ? "يعمل الآن" : "متوقف";
    if (nc) nc.textContent = running ? "✓" : "--";
    if (nv) nv.textContent = running ? "متصل بالوسيط المحلي" : "الوسيط متوقف — شغّله من بطاقة الحالة";
    if (box) {
      var actions = '<button class="btn ghost" id="refreshAgentBtn" type="button">تحديث الحالة</button>';
      if (h.kind === "old")
        actions += '<a class="btn warn updateAgentLink" href="NetPro-Setup.bat" download>تحديث الوسيط مرة واحدة</a>';
      else if (h.kind === "current" && state.agent.paired)
        actions += '<button class="btn" id="liveConnectBtn" type="button">اتصال بالمودم</button>';
      else if (h.kind === "stopped")
        actions += '<button class="btn" id="liveStartBtn" type="button">تشغيله الآن</button>' +
          '<a class="btn warn" href="NetPro-Setup.bat" download>إصلاح / إعادة تثبيت</a>';
      box.innerHTML = '<div class="notice ' + (h.kind === "current" ? "" : "warn") + '">' + agentHealthLine() +
        (h.checkedAt ? ' <small>آخر فحص: ' + esc(h.checkedAt) + ' — يُعاد الفحص تلقائيًا كل 10 ثوانٍ.</small>' : '') +
        '<div class="row" style="justify-content:center">' + actions + '</div></div>';
      var updStart = store.get("agentUpdateStartedAt", null);
      if (h.kind === "current" && store.get("agentUpdateDoneVersion", null) === h.version)
        box.innerHTML += '<p class="agent-update-done" id="agentUpdateDone">✅ نجح تحديث الوسيط إلى الإصدار ' +
          esc(h.version) + ' ويعمل الآن في الخلفية.</p>';
      if ((h.kind === "old" || h.kind === "stopped") && updStart) {
        var el = Math.max(0, Math.floor((Date.now() - updStart) / 1000));
        box.innerHTML += '<div class="notice">⏱️ التحديث جارٍ منذ ' + el + ' ثانية — المهلة القصوى المتوقعة 35 ثانية، المتبقي ' + Math.max(0, 35 - el) + ' ثانية. المرحلة الحالية: انتظار رد الوسيط الجديد.</div>';
      }
      box.querySelectorAll(".updateAgentLink").forEach(function (a) { a.onclick = function () { store.set("agentUpdateStartedAt", Date.now()); setTimeout(renderAgentHealth, 300); }; });
      var rb = $("#refreshAgentBtn");
      if (rb) rb.onclick = function () { refreshAgentHealth({ pair: true, manual: true }); };
      var cb = $("#liveConnectBtn");
      if (cb) cb.onclick = function () {
        if (!state.systemUser) state.systemUser = ROLES[0];
        state.demo = false; if (!state.net) state.net = C.emptyNetwork();
        openDash();
      };
      var sb = $("#liveStartBtn");
      if (sb) sb.onclick = function () { autoStartAgent($("#autoStartStatus")); };
    }
    document.querySelectorAll("#autoStartBtn,#autoStartBtn2").forEach(function (b) {
      b.removeAttribute("aria-busy");
      if (running) { b.disabled = true; b.innerHTML = "✅ الوسيط يعمل الآن" + (state.agent.startedAt ? " — منذ " + esc(state.agent.startedAt) : ""); }
      else if (!autoStartRun) { b.disabled = false; b.innerHTML = "▶ تشغيل الوسيط تلقائيًا"; }
    });
    var stopBtn = $("#autoStopBtn");
    if (stopBtn) stopBtn.classList.toggle("hidden", !running);
    var diag = $("#diagHealth");
    if (diag) diag.innerHTML = '<div class="notice ' + (h.kind === "current" ? "" : "warn") +
      '" style="text-align:start"><strong>حالة الوسيط (المصدر نفسه أعلاه):</strong> ' + agentHealthLine() + '</div>';
    if (!$("#view-dash").classList.contains("hidden")) renderAgent();
  }
  function setAgentHealth(found, opts) {
    opts = opts || {};
    var h = C.agentHealth(found, C.VERSION);
    h.base = found ? found.base : null;
    h.checkedAt = new Date().toLocaleTimeString("ar-SA");
    h.error = opts.error || null;
    if (found) {
      state.agent.base = found.base;
      state.agent.startedAt = found.status.startedAt || state.agent.startedAt;
      state.agent.startedAtEpoch = found.status.startedAtEpoch || state.agent.startedAtEpoch;
      if (opts.paired === true) h.paired = true;
      if (!state.agent.token) state.agent.paired = false;
    } else {
      state.agent.paired = false; state.agent.token = null; state.agent.modemConnected = false;
    }
    var prevHealth = state.agent.health || {};
    state.agent.health = h;
    // Agent-update success: small inline note in the agent card only,
    // once per version, never a popup and never repeated on refresh.
    if (h.kind === "current" && store.get("agentUpdateStartedAt", null) &&
        store.get("agentUpdateDoneVersion", null) !== h.version) {
      store.set("agentUpdateStartedAt", null);
      store.set("agentUpdateDoneVersion", h.version);
    }
    diagState.agent = found; diagState.scannedAt = new Date().toISOString();
    renderAgentHealth();
    return h;
  }
  var healthRefresh = null;
  function refreshAgentHealth(opts) {
    if(!agentOriginAllowed())return Promise.resolve(null);
    opts = opts || {};
    if (healthRefresh) return healthRefresh;
    healthRefresh = scanAgentOnce().then(function (found) {
      // Manual refresh updates the inline agent card only; no popup.
      if (!found) { setAgentHealth(null); return null; }
      var h = setAgentHealth(found);
      // Old agent (e.g. 2.3.1) lacks /api/pair-auto: it is running, not
      // stopped. Do not attempt pairing that would fail and flip the banner.
      if (h.old || !opts.pair || (state.agent.paired && state.agent.token)) return found;
      var pairOpts = { method: "POST",
        headers: { "Content-Type": "application/json", "X-NetPro-Page": "1" },
        body: "{}", mode: "cors", credentials: "omit", cache: "no-store" };
      try { pairOpts.targetAddressSpace = "loopback"; } catch (e) {}
      if (window.AbortController) { var pairCtl = new AbortController(); pairOpts.signal = pairCtl.signal;
        setTimeout(function () { pairCtl.abort(); }, 800); }
      return fetch(found.base + "/api/pair-auto", pairOpts)
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j.ok) throw new Error(j.error || "pair-auto");
          state.agent.token = j.token; state.agent.paired = true;
          if (j.startedAt) state.agent.startedAt = j.startedAt;
          store.set("lastAutoStart", { ok: true, msg: "اكتشاف واقتران تلقائي بالوسيط العامل في الخلفية",
            at: new Date().toISOString(), origin: location.origin, agentBase: state.agent.base });
          setAgentHealth(found, { paired: true });
          return found;
        })
        .catch(function (e) {
          // Responding agent + pairing failure is still "running".
          setAgentHealth(found, { error: String(e && e.message || e) });
          return found;
        });
    }).catch(function () { setAgentHealth(null); return null; })
      .then(function (r) { healthRefresh = null; return r; },
            function (e) { healthRefresh = null; throw e; });
    return healthRefresh;
  }
  function discoverAndPair() { return refreshAgentHealth({ pair: true }); }
  function renderAgent() {
    var a = state.agent;
    $("#agentBox").innerHTML = "<h3>الاتصال بمودمك الحقيقي</h3>" +
      '<p>' + agentHealthLine() + '</p>' +
      (a.health.kind === "old"
        ? '<p><a class="btn warn" href="NetPro-Setup.bat" download>تحديث الوسيط مرة واحدة</a> ' +
          '<button class="btn ghost" id="agentRefreshBtn" type="button">تحديث الحالة</button></p>'
        : (a.paired ? autostartLine() : '<p>لا خطوة منفصلة عليك: زر الاتصال بالمودم سيشغّله ويقترن به تلقائيًا أولًا.</p>')) +
      (a.modemConnected
        ? "<p>✅ جلسة المودم متصلة ومحفوظة في ذاكرة الوسيط فقط.</p>"
        : modemFields() +
          '<p><button class="btn" id="modemConnectBtn" style="font-size:19px;padding:14px 30px">اتصال بالمودم</button></p>' +
          '<div id="modemFlowStatus" class="flow-status" aria-live="polite"><p>تسلسل واحد عند الضغط: تشغيل الوسيط إن لزم ← الاقتران التلقائي ← الاتصال بالمودم.</p></div>') +
      '<div class="row">' +
      (a.paired ? '<button class="btn ghost" id="agentDisconnect">فصل جلسة المودم ومسح كلمة مروره</button>' +
                  '<button class="btn danger" id="agentStop">إيقاف الوسيط الآن</button>' +
                  (a.autostart && a.autostart.enabled === false
                    ? '<button class="btn" id="autostartEnable">تفعيل البدء التلقائي مع ويندوز</button>'
                    : '<button class="btn warn" id="autostartDisable">تعطيل البدء التلقائي مع ويندوز</button>')
                : '<button class="btn ghost" id="autoStartBtn2">▶ تشغيله الآن</button>') +
      "</div>" +
      (a.paired ? "" :
        '<div id="autoStartStatus2" aria-live="polite"></div>' +
        "<details><summary>الطريقة اليدوية الاحتياطية</summary>" +
        "<p>نزّل الوسيط وشغّل <b>start_netpro.bat</b> واترك نافذته مفتوحة، ثم أدخل رمز الاقتران الظاهر فيها.</p>" +
        '<div class="row"><div><label>عنوان الوسيط</label><input id="agentBase" value="' + esc(a.base) + '"></div>' +
        '<div><label>رمز الاقتران لمرة واحدة</label><input id="pairCode" inputmode="numeric" placeholder="6 أرقام"></div></div>' +
        '<p><button class="btn ghost" id="pairBtn">اقتران يدوي واتصال بالمودم</button></p></details>');
    bindEyes($("#agentBox"));
    var arb = $("#agentRefreshBtn");
    if (arb) arb.onclick = function () { refreshAgentHealth({ pair: true, manual: true }); };
    var ab = $("#autoStartBtn2");
    if (ab) ab.onclick = function () { autoStartAgent($("#autoStartStatus2")); };
    var mc = $("#modemConnectBtn");
    if (mc) mc.onclick = connectModem;
    var msel = $("#modemSel");
    if (msel) msel.onchange = function () {
      var sel = state.agent.modemSelection;
      sel.selection = msel.value; sel.mode = msel.value === "auto" ? "auto" : "manual"; sel.candidates = [];
      if (msel.value === "auto") { sel.address = ""; sel.detection = null; }
      if (msel.value !== "auto") {
        var f = C.modemLoginFields(msel.value);
        sel.address = f.gateways[0] || ""; sel.username = f.usernameHint || "";
      }
      renderAgent();
    };
    var mcand = $("#modemCandidateSel");
    if (mcand) mcand.onchange = function () {
      var sel = state.agent.modemSelection;
      sel.mode = "manual"; sel.selection = mcand.value; sel.candidates = [];
      var f = C.modemLoginFields(mcand.value); sel.username = f.usernameHint || "";
      renderAgent();
      toast("اخترت الطراز يدويًا كاحتياطي؛ حقول الدخول الآن حسب نوعه.");
    };
    var pb = $("#pairBtn");
    if (pb) pb.onclick = pairAgent;
    var dc = $("#agentDisconnect");
    if (dc) dc.onclick = function () { agentPost("/api/modem/disconnect", {})
      .then(function (r) { state.agent.modemConnected = false; state.agent.modemSnapshot=null; renderAgent(); toast(r.message || "تم الفصل ومسح كلمة مرور المودم."); })
      .catch(function (e) { toast("تعذر فصل جلسة المودم: " + e.message + " الخطوة التالية: حدّث الحالة ثم أعد المحاولة."); }); };
    var st = $("#agentStop");
    if (st) st.onclick = function () {
      confirmAction("إيقاف الوسيط الآن", "سيتوقف الوسيط وتُمسح جلسة المودم وكلمة مروره، ولن يعيد المشرف تشغيله حتى تشغّله يدويًا أو تسجل دخول ويندوز من جديد. البدء التلقائي نفسه يبقى مفعّلًا.", function () {
        agentPost("/api/stop", {}).then(function () { state.agent.paired = false; state.agent.token = null; state.agent.modemConnected = false; setAgentHealth(null); renderAgent(); toast("توقف الوسيط الآن."); })
          .catch(function (e) { toast("تعذر إيقاف الوسيط: " + e.message + " الخطوة التالية: حدّث الحالة ثم أعد المحاولة."); });
      });
    };
    var ad = $("#autostartDisable");
    if (ad) ad.onclick = function () {
      confirmAction("تعطيل البدء التلقائي", "لن يعمل الوسيط مع تشغيل ويندوز بعد الآن، وسيُوقف الآن وتُمسح جلسة المودم. يمكنك إعادة تفعيله لاحقًا من المثبّت.", function () {
        agentPost("/api/autostart/disable", { confirmed: true }).then(function (r) {
          state.agent.paired = false; state.agent.token = null; state.agent.modemConnected = false;
          if (state.agent.autostart) state.agent.autostart.enabled = false;
          setAgentHealth(null); renderAgent(); toast(r.message || "عُطّل البدء التلقائي.");
        }).catch(function (e) { toast("تعذر تعطيل البدء التلقائي: " + e.message); });
      });
    };
    var ae = $("#autostartEnable");
    if (ae) ae.onclick = function () {
      confirmAction("تفعيل البدء التلقائي", "سيعمل الوسيط في الخلفية مع كل تسجيل دخول لويندوز دون نافذة، ويعيد تشغيل نفسه إن تعطل.", function () {
        agentPost("/api/autostart/enable", { confirmed: true }).then(function (r) {
          if (state.agent.autostart) state.agent.autostart.enabled = true;
          renderAgent(); toast(r.message || "فُعّل البدء التلقائي.");
        }).catch(function (e) { toast("تعذر تفعيل البدء التلقائي: " + e.message); });
      });
    };
    if (a.paired && !a.autostart) fetchAutostart();
  }
  function agentPost(path, data, timeoutMs) {
    var headers = { "Content-Type": "application/json" };
    if (state.agent.token) headers["X-NetPro-Token"] = state.agent.token;
    var opts = { method: "POST", headers: headers, body: JSON.stringify(data),
      mode: "cors", credentials: "omit", cache: "no-store" };
    try { opts.targetAddressSpace = "loopback"; } catch (e) {}
    var timer = null;
    if (window.AbortController) {
      var ctl = new AbortController(); opts.signal = ctl.signal;
      timer = setTimeout(function () { ctl.abort(); }, timeoutMs || 12000);
    }
    return fetch(state.agent.base + path, opts)
      .then(function (r) { return r.json().then(function (j) { j._status = r.status; return j; }); })
      .then(function (j) { if (timer) clearTimeout(timer); return j; },
            function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  function flowStatus(el, msg, hint, failed) {
    if (!el) return;
    el.innerHTML = '<div class="auto-status" role="status"><div class="auto-head">' +
      (failed ? "⚠️ " : '<span class="spinner"></span>') + "<strong>" + esc(msg) + "</strong></div>" +
      (hint ? "<p>" + esc(hint) + "</p>" : "") + "</div>";
  }
  // Single sequence used by every real action: start agent if needed,
  // auto-pair, only then talk to the modem. No separate pairing step.
  function ensurePaired(statusEl) {
    if(!agentOriginAllowed())return Promise.reject(originConnectionError());
    if (state.agent.paired && state.agent.token) return Promise.resolve();
    flowStatus(statusEl, "المرحلة 1 من 3: تشغيل الوسيط إن لزم…",
      "إن ظهر تأكيد من ويندوز أو المتصفح لفتح «نت برو» فوافق عليه.");
    return autoStartAgent(statusEl, { embedded: true });
  }
  function modemFailureHint(e) {
    var m = String(e && e.message || e || "");
    if (/401|الاقتران/.test(m)) return "انتهت جلسة الاقتران؛ أعد الضغط وسيعيد النظام الاقتران تلقائيًا قبل الاتصال.";
    if (/abort|timeout|مهلة|Failed to fetch|NetworkError/i.test(m)) return "لم يرد الوسيط أو المودم في المهلة. تأكد أن جهازك على شبكة المنزل، ثم أعد المحاولة؛ وإن لم يكن الوسيط مثبّتًا فثبّته من لوحة التثبيت في الرئيسية.";
    if (/عنوان|address|غير صالح/.test(m)) return "راجع عنوان المودم من عناوين طرازه في القاعدة، وتأكد أن جهازك متصل بشبكة المودم نفسها.";
    return "راجع حقول الدخول حسب نوع مودمك المكتشف، وتأكد أن جهازك على شبكة المودم، ثم أعد المحاولة.";
  }
  function connectModem() {
    var btn = $("#modemConnectBtn"), statusEl = $("#modemFlowStatus");
    var sel = state.agent.modemSelection;
    var creds = collectModemCreds("modem", sel);
    sel.address = creds.address; sel.username = creds.username;
    if (state.demo) { state.demo = false; state.net = C.emptyNetwork(); openDash();
      btn = $("#modemConnectBtn"); statusEl = $("#modemFlowStatus"); }
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner light"></span> جارٍ التسلسل التلقائي…';
    var retriedPairing = false;
    function attempt() {
      return ensurePaired(statusEl).then(function () {
        if (!sel.selection || sel.selection === "auto") {
          flowStatus(statusEl, "الكشف التلقائي عن المودم من قاعدة المودمات السعودية…",
            "دون كلمة مرور؛ بعد الكشف تظهر حقول الدخول حسب نوع مودمك فقط.");
          return agentPost("/api/modem/detect", { consent: true, address: sel.address || "" }, 15000)
            .then(function (r) {
              if (!r.ok) throw new Error(r.error || "تعذر الكشف التلقائي.");
              var resolved = applyDetection(sel, r.best);
              renderAgent();
              btn = $("#modemConnectBtn"); statusEl = $("#modemFlowStatus");
              if (!resolved) {
                btn.disabled = false; btn.textContent = "اتصال بالمودم — إعادة المحاولة";
                flowStatus(statusEl, (sel.candidates || []).length > 0
                  ? "كُشفت عائلة المودم تلقائيًا والطراز غامض؛ اختره يدويًا من المرشحين كاحتياطي ثم اضغط الاتصال."
                  : "تعذر الكشف التلقائي؛ تأكد أن الكمبيوتر على شبكة المودم أو اختر الطراز يدويًا كاحتياطي.",
                  detectionHint(r), true);
                return null;
              }
              var f = C.modemLoginFields(sel.selection);
              btn.disabled = false; btn.textContent = "اتصال بالمودم الآن";
              flowStatus(statusEl, "كُشف المودم تلقائيًا: " + f.entry.manufacturer + " " + f.modelName +
                " — الدخول: " + modemAuthLabel(f.authType) + ".",
                "أدخل بياناتك في الحقول الظاهرة الآن ثم اضغط الاتصال.", false);
              return null;
            });
        }
        creds = collectModemCreds("modem", sel);
        if (!creds.address) throw new Error("أدخل عنوان المودم من عناوين طرازه في القاعدة.");
        if (!creds.password) throw new Error("أدخل كلمة مرور المودم الحالية؛ لا توجد كلمة مرور افتراضية في النظام.");
        flowStatus(statusEl, "الاتصال بالمودم حسب نوعه في القاعدة…",
          "الوسيط مقترن. نتصل الآن على " + creds.address + " وكلمة المرور تبقى على جهازك فقط.");
        return agentPost("/api/modem/connect", creds, 20000);
      }).then(function (r) {
        if (!r) return null;
        if (r._status === 401 && !retriedPairing) {
          retriedPairing = true;
          state.agent.paired = false; state.agent.token = null; state.agent.modemConnected = false;
          flowStatus(statusEl, "انتهت جلسة الاقتران — إعادة الاقتران تلقائيًا ثم الاتصال…",
            "لن نطلب منك رمزًا أو خطوة منفصلة.");
          return attempt();
        }
        if (!r.ok) throw new Error(r.error || "فشل الاتصال بالمودم.");
        return r;
      });
    }
    attempt().then(function (r) {
      creds.password = "";
      if (!r) return;
      state.agent.modemConnected = true;
      state.agent.modemSnapshot = r.modem || null; state.agent.modemSnapshotAt=Date.now();
      if (state.net && state.net.modem) state.net.modem.address = creds.address;
      renderAgent(); renderTab(currentTab);
      toast(r.message || "تم الاتصال بالمودم.");
    }).catch(function (e) {
      creds.password = "";
      if ($("#modemPass")) $("#modemPass").value = "";
      btn = $("#modemConnectBtn"); statusEl = $("#modemFlowStatus");
      if (btn) { btn.disabled = false; btn.textContent = "اتصال بالمودم — إعادة المحاولة"; }
      flowStatus(statusEl, "تعذر إكمال الاتصال بالمودم: " + e.message,
        "الخطوة التالية: " + modemFailureHint(e), true);
    });
  }
  // One-button auto start: mint a one-time nonce, hand it to the local
  // netpro:// protocol handler, discover the agent port, redeem the nonce.
  // The modem password is never in the protocol URL.
  var autoStartRun = null;
  function autoStartAgent(statusEl, opts) {
    opts = opts || {};
    if (state.agent.paired && state.agent.token) return Promise.resolve();
    if (autoStartRun && autoStartRun.promise) return autoStartRun.promise;
    var nonceBytes = new Uint8Array(18);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(nonceBytes);
    else for (var i = 0; i < nonceBytes.length; i++) nonceBytes[i] = Math.floor(Math.random() * 256);
    var nonce = Array.prototype.map.call(nonceBytes, function (b) {
      return ("0" + b.toString(16)).slice(-2);
    }).join("");
    var TOTAL = 8, started = Date.now(), cancelled = false, foundAgent = false, hinted = false;
    var btns = Array.prototype.slice.call(document.querySelectorAll("#autoStartBtn,#autoStartBtn2"));
    btns.forEach(function (b) { b.disabled = true; b.innerHTML = '<span class="spinner light"></span> جارٍ تشغيل الوسيط…'; });
    if (statusEl) {
      statusEl.innerHTML =
        '<div class="auto-status" role="status">' +
        '<div class="auto-head"><span class="spinner"></span><strong id="autoPhase">المرحلة 1 من 3: تشغيل الوسيط على جهازك…</strong>' +
        '<span class="auto-count" id="autoCount"></span></div>' +
        '<div class="auto-bar"><div id="autoBarFill"></div></div>' +
        '<p id="autoHint">إن ظهر تأكيد من ويندوز أو المتصفح لفتح «نت برو» فوافق عليه؛ هذا التأكيد الأمني لا يمكن تجاوزه.</p>' +
        '<div class="row" style="justify-content:center"><button class="btn ghost" id="autoCancel" type="button">إلغاء</button>' +
        '<button class="btn hidden" id="autoRetry" type="button">إعادة المحاولة</button></div></div>';
      statusEl.scrollIntoView({ behavior: "auto", block: "center" });
      var cancelBtn = statusEl.querySelector("#autoCancel");
      if (cancelBtn) cancelBtn.onclick = function () { cancelled = true; finish(false, "أُلغي تشغيل الوسيط. يمكنك إعادة المحاولة متى شئت."); };
      var retryBtn = statusEl.querySelector("#autoRetry");
      if (retryBtn) retryBtn.onclick = function () { autoStartAgent(statusEl); };
    }
    function phase(msg, hint) {
      if (!statusEl) return;
      var ph = statusEl.querySelector("#autoPhase"); if (ph) ph.textContent = msg;
      if (hint) { var h = statusEl.querySelector("#autoHint"); if (h) h.textContent = hint; }
    }
    function finish(ok, msg) {
      if (!autoStartRun) return;
      autoStartRun = null;
      store.set("lastAutoStart", { ok: ok, msg: msg, at: new Date().toISOString(),
        origin: location.origin, agentBase: state.agent.base });
      clearInterval(tick);
      window.removeEventListener("blur", onBlur);
      btns.forEach(function (b) { b.removeAttribute("aria-busy"); if (!ok) { b.disabled = false; b.innerHTML = "▶ تشغيل الوسيط تلقائيًا"; } });
      if (ok) renderAgentHealth();
      if (statusEl) {
        var head = statusEl.querySelector(".auto-head");
        if (head) head.innerHTML = "<strong>" + (ok ? "✅ " : "⚠️ ") + esc(msg) + "</strong>";
        var bar = statusEl.querySelector("#autoBarFill"); if (bar) bar.style.width = "100%";
        var c = statusEl.querySelector("#autoCancel"); if (c) c.classList.add("hidden");
        var r = statusEl.querySelector("#autoRetry"); if (r && !ok) r.classList.remove("hidden");
        if (!ok) { var hint = statusEl.querySelector("#autoHint");
          if (hint) hint.textContent = "الخطوة التالية: إن لم تثبّت الوسيط بعد فنزّل المثبّت من لوحة التثبيت أسفل وشغّله مرة واحدة، ثم اضغط «إعادة المحاولة». وإن رفضت تأكيد المتصفح فأعد المحاولة ووافق عليه."; }
      }
    }
    function onBlur() { phase("المرحلة 1 من 3: بانتظار تأكيد المتصفح أو ويندوز…", "وافق على فتح «نت برو» في نافذة التأكيد، ثم عد لهذه الصفحة؛ الاقتران سيكمل تلقائيًا."); }
    window.addEventListener("blur", onBlur);
    var tick = setInterval(function () {
      var left = Math.max(0, TOTAL - Math.floor((Date.now() - started) / 1000));
      if (statusEl) {
        var c = statusEl.querySelector("#autoCount"); if (c) c.textContent = "منقضٍ " + Math.floor((Date.now() - started) / 1000) + " ثانية — متبقٍ " + left + " من " + TOTAL + " ثوانٍ كحد أقصى";
        var bar = statusEl.querySelector("#autoBarFill");
        if (bar) bar.style.width = Math.min(100, (Date.now() - started) / (TOTAL * 10)) + "%";
      }
      if (!foundAgent && !hinted && Date.now() - started > 3500) {
        hinted = true;
        phase("المرحلة 2 من 3: لم يظهر الوسيط بعد — جارٍ البحث عنه على المنافذ…",
          "إن لم تثبّت الوسيط على هذا الجهاز بعد، فلوحة التثبيت أسفل فيها المثبّت المجاني؛ نزّله وشغّله مرة واحدة ثم عد واضغط إعادة المحاولة. ما زلنا نبحث في الخلفية.");
        var panel = $("#installPanel");
        if (panel) panel.classList.remove("hidden");
      }
    }, 250);
    autoStartRun = { cancel: function () { cancelled = true; } };
    phase("المرحلة 1 من 3: فحص سريع هل الوسيط يعمل أصلًا…", "إن كان يعمل في الخلفية سنقترن به فورًا دون إعادة تشغيل؛ المهلة القصوى " + TOTAL + " ثوانٍ.");
    // Instant path first: round() scans/pairs immediately. Only if no
    // running agent answers do we invoke netpro:// (top-level anchor, as
    // Chrome swallows custom-protocol loads inside hidden iframes).
    var protocolLaunched = false;
    function launchProtocol() {
      if (protocolLaunched || cancelled || foundAgent) return;
      protocolLaunched = true;
      var a = document.createElement("a");
      a.href = "netpro://start?nonce=" + nonce;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { a.remove(); }, 1000);
    }
    setTimeout(function () {
      if (autoStartRun && !foundAgent)
        phase("المرحلة 2 من 3: جارٍ البحث عن الوسيط على المنافذ المحلية…",
          "إن ظهر تأكيد فتح «نت برو» فوافق عليه. نبحث الآن عن الوسيط على جهازك ونقترن به تلقائيًا دون أي رمز تنسخه.");
    }, 2500);
    function fetchTimeout(url, opts, ms) {
      opts = opts || {};
      opts.mode = "cors"; opts.credentials = "omit"; opts.cache = "no-store";
      try { opts.targetAddressSpace = "loopback"; } catch (e) {}
      if (window.AbortController) {
        var ctl = new AbortController(); opts.signal = ctl.signal;
        setTimeout(function () { ctl.abort(); }, ms || 700);
      }
      return fetch(url, opts);
    }
    function pairFound(found) {
      foundAgent = true;
      phase("المرحلة 2 من 3: وُجد الوسيط يعمل — جارٍ الاقتران الفوري…", "لا إعادة تشغيل؛ نقترن بالعامل في الخلفية مباشرة.");
      return fetchTimeout(found.base + "/api/pair-auto", { method: "POST",
        headers: { "Content-Type": "application/json", "X-NetPro-Page": "1" }, body: "{}" }, 800)
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j.ok && j.token) return { base: found.base, token: j.token, status: found.status };
          return fetchTimeout(found.base + "/api/autopair", { method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nonce: nonce }) }, 800)
            .then(function (r) { return r.json(); })
            .then(function (j2) {
              if (!j2.ok) throw new Error(j2.error || "autopair");
              return { base: found.base, token: j2.token, status: found.status };
            });
        });
    }
    function round() {
      if (cancelled || !autoStartRun) return Promise.reject(new Error("cancelled"));
      if (Date.now() - started > TOTAL * 1000) return Promise.reject(new Error("timeout"));
      return scanAgentOnce().then(function (found) {
        if (found) return pairFound(found);
        launchProtocol();
        if (Date.now() - started > TOTAL * 1000) throw new Error("timeout");
        return new Promise(function (res) { setTimeout(res, 200); }).then(round);
      });
    }
    autoStartRun.promise = round().then(function (r) {
      state.agent.base = r.base; state.agent.token = r.token; state.agent.paired = true;
      if (r.status && r.status.startedAt) state.agent.startedAt = r.status.startedAt;
      finish(true, "يعمل الآن — اقترن الوسيط تلقائيًا دون أي رمز تنسخه."); refreshAgentHealth({ pair: true });
      if (!opts.embedded) {
        if (state.demo || !state.net) { state.demo = false; state.net = C.emptyNetwork(); }
        if (!state.systemUser) state.systemUser = ROLES[0];
        openDash();
        toast("يعمل الوسيط الآن واقترن تلقائيًا. اضغط «اتصال بالمودم» وسيكمل التسلسل تلقائيًا.");
      }
      return r;
    }).catch(function (e) {
      if (!cancelled) {
        finish(false, "لم يكتمل التشغيل التلقائي خلال " + TOTAL + " ثانية.");
        refreshAgentHealth({ pair: true });
        var panel = $("#installPanel");
        if (panel) { panel.classList.remove("hidden"); if (!opts.embedded) panel.scrollIntoView({ behavior: "auto" }); }
      }
      throw new Error(cancelled ? "أُلغي تشغيل الوسيط." :
        "لم يرد الوسيط خلال " + TOTAL + " ثانية؛ قد يكون غير مثبّت أو كروم حجب إذن الشبكة المحلية.");
    });
    return autoStartRun.promise;
  }
  discoverAndPair();
  setInterval(function () { if (!document.hidden && !autoStartRun) refreshAgentHealth({ pair: true }); }, 10000);
  setInterval(function () { if (!document.hidden && store.get("agentUpdateStartedAt", null)) renderAgentHealth(); }, 1000);
  var heroAuto = $("#autoStartBtn");
  if (heroAuto) heroAuto.onclick = function () { autoStartAgent($("#autoStartStatus")); };
  var heroStop = $("#autoStopBtn");
  if (heroStop) heroStop.onclick = function () {
    confirmAction("إيقاف الوسيط الآن", "سيتوقف الوسيط وتُمسح جلسة المودم وكلمة مروره. البدء التلقائي يبقى مفعّلًا ليعمل مع تسجيل دخول ويندوز.", function () {
      heroStop.disabled = true; heroStop.textContent = "جارٍ إيقاف الوسيط…";
      refreshAgentHealth({ pair: true }).then(function () { return agentPost("/api/stop", {}, 3000); })
        .then(function () { state.agent.paired = false; state.agent.token = null; state.agent.modemConnected = false;
          heroStop.disabled = false; heroStop.textContent = "إيقاف الوسيط"; setAgentHealth(null); toast("توقف الوسيط الآن."); })
        .catch(function (e) { heroStop.disabled = false; heroStop.textContent = "إيقاف الوسيط";
          toast("تعذر إيقاف الوسيط: " + e.message + " الخطوة التالية: حدّث الحالة ثم أعد المحاولة."); });
    });
  };
  // ---- diagnostics: honest page-side checks + report (no secrets) ----
  function loopbackPermission() {
    if (!navigator.permissions || !navigator.permissions.query) return Promise.resolve("unsupported");
    return navigator.permissions.query({ name: "loopback-network" })
      .then(function (r) { return r.state; })
      .catch(function () {
        return navigator.permissions.query({ name: "local-network-access" })
          .then(function (r) { return r.state; }).catch(function () { return "unknown"; });
      });
  }
  function scanAgentOnce() {
    var ports = []; for (var p = 8765; p < 8785; p++) ports.push(p);
    var known = parseInt((state.agent.base.match(/:(\d+)$/) || [])[1], 10);
    if (known && ports.indexOf(known) !== -1) { ports.splice(ports.indexOf(known), 1); ports.unshift(known); }
    function probe(port, ms) {
      var base = "http://127.0.0.1:" + port;
      var opts = { mode: "cors", credentials: "omit", cache: "no-store" };
      try { opts.targetAddressSpace = "loopback"; } catch (e) {}
      if (window.AbortController) { var c = new AbortController(); opts.signal = c.signal;
        setTimeout(function () { c.abort(); }, ms); }
      return fetch(base + "/api/status", opts).then(function (r) { return r.json(); })
        .then(function (j) { return j.service === "netpro-agent" ? { base: base, status: j } : null; })
        .catch(function () { return null; });
    }
    // Fast parallel batch discovery: known/default first (180ms), then
    // batches of 10 in parallel (200ms each) — full discovery ~0.6s max,
    // without a 20-request loopback storm.
    return probe(ports[0], 180).then(function (hit) {
      if (hit) return hit;
      var rest = ports.slice(1);
      function batch(i) {
        if (i >= rest.length) return Promise.resolve(null);
        return Promise.all(rest.slice(i, i + 10).map(function (port) { return probe(port, 200); }))
          .then(function (hits) { return hits.filter(Boolean)[0] || batch(i + 10); });
      }
      return batch(0);
    });
  }
  function runSelfTest() {
    var box = $("#diagResult"); if (!box) return;
    box.innerHTML = '<div class="notice"><span class="spinner"></span> جارٍ الفحص الذاتي: إذن الشبكة المحلية ثم تحديث حالة الوسيط من مصدرها الواحد…</div>';
    loopbackPermission().then(function (perm) {
      diagState.permission = perm;
      return refreshAgentHealth({ pair: true, manual: true });
    }).then(function () {
      var h = state.agent.health, last = store.get("lastAutoStart", null), rows = [];
      rows.push("إذن الوصول للشبكة المحلية في كروم: <strong>" +
        ({ granted: "مسموح ✅", denied: "مرفوض ❌ — اسمح به من إعدادات الموقع بجانب شريط العنوان ثم أعد المحاولة",
           prompt: "سيطلب كروم الإذن — وافق عليه عند ظهوره", unsupported: "غير مدعوم في هذا المتصفح",
           unknown: "تعذر قراءته" }[diagState.permission] || diagState.permission) + "</strong>");
      rows.push(agentHealthLine());
      if (h.kind === "old")
        rows.push('الخطوة التالية واحدة فقط: <a class="btn warn" href="NetPro-Setup.bat" download>تحديث الوسيط مرة واحدة</a> ثم افتح الصفحة؛ سيعمل بعدها تلقائيًا في الخلفية مع تشغيل ويندوز.');
      rows.push("تسجيل بروتوكول netpro:// في ويندوز: الصفحة لا تستطيع قراءة سجل ويندوز، لكن المثبّت يتحقق منه ويعرض [OK]، وملف NetPro-SelfTest.bat في مجلد NetPro يفحصه في أي وقت.");
      if (last) rows.push("آخر محاولة تشغيل تلقائي: " + (last.ok ? "نجحت" : "فشلت") + " — " + esc(last.msg) + " (" + esc(last.at) + ").");
      box.innerHTML = '<div class="notice" style="text-align:start"><strong>نتيجة الفحص الذاتي</strong><ul>' +
        rows.map(function (r) { return "<li>" + r + "</li>"; }).join("") + "</ul></div>";
    });
  }
  function downloadReport() {
    var report = { product: "NetPro", pageVersion: C.VERSION, at: new Date().toISOString(),
      origin: location.origin, userAgent: navigator.userAgent,
      loopbackPermission: diagState.permission,
      agentHealth: state.agent.health, agentFound: diagState.agent ? { base: diagState.agent.base, status: diagState.agent.status } : null,
      scannedAt: diagState.scannedAt, lastAutoStart: store.get("lastAutoStart", null),
      note: "No passwords, pairing codes or nonces are included." };
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
    a.download = "netpro-diagnostic-report.json"; a.click();
    toast("نُزّل تقرير التشخيص دون أي كلمات مرور أو رموز اقتران.");
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  var stBtn = $("#selfTestBtn"); if (stBtn) stBtn.onclick = runSelfTest;
  var repBtn = $("#reportBtn"); if (repBtn) repBtn.onclick = downloadReport;
  var drBtn = $("#diagRefreshBtn"); if (drBtn) drBtn.onclick = function () { refreshAgentHealth({ pair: true, manual: true }); };
  // Optional explicit local page (#autopair=<nonce>, --open-local only): redeem same-origin,
  // clear the fragment, enter the dashboard paired. Nonce is one-time/2min.
  (function fragmentAutopair() {
    var m = /#autopair=([A-Za-z0-9_\-]{16,64})/.exec(location.hash || "");
    if (!m) return;
    history.replaceState(null, "", location.pathname + location.search);
    fetch(state.agent.base + "/api/autopair", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nonce: m[1] }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error || "autopair");
        state.agent.token = j.token; state.agent.paired = true; refreshAgentHealth({ pair: true });
        store.set("lastAutoStart", { ok: true, msg: "اقتران محلي من المثبّت", at: new Date().toISOString(), origin: location.origin, agentBase: state.agent.base });
        state.demo = false; state.net = C.emptyNetwork();
        if (!state.systemUser) state.systemUser = ROLES[0];
        openDash();
        toast("يعمل الوسيط الآن واقترن تلقائيًا. اضغط «اتصال بالمودم» وسيكمل التسلسل تلقائيًا.");
      })
      .catch(function (e) { toast("تعذر الاقتران المحلي: " + e.message + " اضغط زر التشغيل التلقائي لإعادة المحاولة."); });
  })();
  function pairAgent() {
    state.agent.base = $("#agentBase").value.replace(/\/$/, "");
    var btn = $("#pairBtn"); btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> جارٍ الاقتران…';
    var sel = state.agent.modemSelection;
    var creds = collectModemCreds("modem", sel);
    agentPost("/api/pair", { code: $("#pairCode").value.trim() }).then(function (r) {
      if (!r.ok) throw new Error(r.error || "فشل الاقتران.");
      state.agent.token = r.token; state.agent.paired = true;
      if (!sel.selection || sel.selection === "auto") {
        return agentPost("/api/modem/detect", { consent: true, address: creds.address || "" }, 15000)
          .then(function (d) {
            var resolved = d.ok && applyDetection(sel, d.best);
            renderAgent();
            toast(resolved ? "اقترن الوسيط وكُشف المودم تلقائيًا؛ أدخل بيانات الدخول حسب نوعه ثم اضغط الاتصال."
                           : "اقترن الوسيط وتعذر الكشف التلقائي؛ اختر الطراز يدويًا كاحتياطي.");
            return null;
          });
      }
      return agentPost("/api/modem/connect", creds, 20000);
    }).then(function (r) {
      if (!r) return;
      if ($("#modemPass")) $("#modemPass").value = "";
      state.agent.modemConnected = !!r.ok;
      state.agent.modemSnapshot=r.modem||null; state.agent.modemSnapshotAt=Date.now();
      renderAgent();
      toast(r.message || r.error || "تم الاتصال.");
    }).catch(function (e) {
      btn.disabled = false; btn.textContent = "اقتران يدوي واتصال بالمودم";
      toast("تعذر الاقتران: " + e.message + " تأكد أن نافذة الوسيط مفتوحة والرمز جديد وعنوان الوسيط يطابق منفذه.");
    });
  }
  // Real write path: demo applies locally (labeled); real goes to agent (honest 409).
  function applyAction(action, demoApply, label) {
    if (!canWrite()) return toast("حساب المشاهدة فقط لا يغيّر شيئًا.");
    confirmAction("تأكيد: " + label, state.demo
      ? "سيطبق على الشبكة التجريبية فقط، ويمكنك التراجع أو إعادة الضبط."
      : "سيُرسل للوسيط المحلي. إن لم يثبت دعم مودمك سيُرفض صراحة دون تنفيذ وهمي.", function () {
      if (state.demo) { demoApply(); renderTab(currentTab); toast("طُبق على الشبكة التجريبية فقط."); return; }
      ensurePaired($("#modemFlowStatus")).then(function () {
        return agentPost("/api/apply", { action: action, confirmed: true });
      }).then(function (r) {
        toast(r.ok ? "تم التنفيذ." : r.error);
      }).catch(function (e) { toast("تعذر إكمال التسلسل: " + e.message + " الخطوة التالية: " + modemFailureHint(e)); });
    });
  }


  function persistDeviceSettings(d) {
    if (state.demo || !d.mac) return;
    var all = store.get("deviceSettings", {});
    all[d.mac] = { label: d.label, type: d.type, group: d.group, owner: d.owner,
      down: d.down, up: d.up, priority: d.priority, schedule: d.schedule,
      sites: d.sites, history: d.history };
    store.set("deviceSettings", all);
  }
  // Per-device settings are real local data (saved on this device by MAC);
  // enforcing them on the modem still goes through the agent honest gate.
  function deviceApply(action, applyFn, label, d) {
    if (!canWrite()) return toast("حساب المشاهدة فقط لا يغيّر شيئًا.");
    confirmAction("تأكيد: " + label, state.demo
      ? "سيطبق على الجهاز التجريبي فقط، ويمكنك التراجع أو إعادة الضبط."
      : "تُحفظ إعدادات الجهاز على هذا الجهاز، ويُرسل التنفيذ للوسيط؛ إن لم يثبت دعم مودمك سيُرفض صراحة دون تنفيذ وهمي.", function () {
      applyFn(); persistDeviceSettings(d); renderTab("devices");
      if (state.demo) { toast("طُبق على الجهاز التجريبي فقط."); return; }
      ensurePaired($("#modemFlowStatus")).then(function () {
        return agentPost("/api/apply", { action: action, confirmed: true });
      }).then(function (r) {
        toast(r.ok ? "حُفظت الإعدادات ونُفذت على المودم."
                   : "حُفظت إعدادات الجهاز على هذا الجهاز. تنفيذها على المودم: " + r.error);
      }).catch(function (e) {
        toast("حُفظت إعدادات الجهاز على هذا الجهاز. تعذر إرسال التنفيذ للوسيط: " + e.message);
      });
    });
  }
  function displayedDeviceState(d, date) {
    if(state.demo)return C.deviceStateAt(d,date);
    return {on:!!d.online,label:d.online?"ظاهر في آخر قراءة":"غير ظاهر في آخر قراءة",next:null};
  }
  function renderDeviceDetail(body, n, d) {
    var st = displayedDeviceState(d, new Date());
    var ro = canWrite() ? "" : " disabled";
    d.schedule = d.schedule || C.defaultDeviceSettings().schedule;
    d.sites = d.sites || { block: [], allow: [] };
    d.history = d.history || [];
    body.innerHTML =
      '<p><button class="btn ghost" id="backDevices">← عودة لقائمة الأجهزة</button></p>' +
      '<div class="card' + (state.demo ? ' demo-card' : '') + '"><h3>' + (state.demo ? 'تجريبي — ' : '') +
      'إدارة مستقلة: ' + esc(d.label || d.name) +
      ' <span class="badge' + (st.on ? "" : " off") + '">' + esc(st.label) + "</span></h3>" +
      "<p>MAC: <span dir='ltr'>" + esc(d.mac || "--") + "</span> — IP: " + esc(d.ip || "--") +
      " — النوع: " + esc(d.type || "--") + " — الشبكة: " + esc(d.ssid || "--") +
      "<br>آخر ظهور: " + esc(d.lastSeen || "--") +
      (st.next ? "<br>الموعد التالي لأوقات الاتصال: " + st.next.toLocaleString("ar-SA") : "") + "</p>" +
      (state.demo ? '<div class="notice warn">جهاز تجريبي موسوم؛ تعديلاته للتجربة فقط.</div>'
                  : '<div class="notice warn">إعدادات هذا الجهاز الحقيقي تُحفظ على هذا الجهاز، وتنفيذها على المودم ينتظر إثبات دعم طرازه حيًا — لن ندّعي تنفيذًا وهميًا.</div>') +
      "<h4>التسمية والمجموعة والمالك</h4>" +
      '<div class="row"><div><label>تسمية الجهاز</label><input id="devLabel" value="' + esc(d.label || d.name || "") + '"' + ro + '></div>' +
      '<div><label>النوع</label><input id="devType" value="' + esc(d.type || "") + '" placeholder="جوال / تابلت / تلفاز"' + ro + '></div>' +
      '<div><label>المجموعة</label><input id="devGroup" value="' + esc(d.group || "") + '" placeholder="الأبناء / الكبار / المنزل"' + ro + '></div>' +
      '<div><label>المالك</label><input id="devOwner" value="' + esc(d.owner || "") + '"' + ro + '></div></div>' +
      "<h4>حد السرعة والأولوية</h4>" +
      '<div class="row"><div><label>تنزيل Mbps (فارغ = كاملة)</label><input id="devDown" type="number" min="0" value="' + (d.down == null ? "" : d.down) + '"' + ro + '></div>' +
      '<div><label>رفع Mbps (فارغ = كاملة)</label><input id="devUp" type="number" min="0" value="' + (d.up == null ? "" : d.up) + '"' + ro + '></div>' +
      '<div><label>الأولوية</label><select id="devPriority"' + ro + '>' +
      ["عالية", "عادية", "منخفضة"].map(function (x) {
        return '<option' + (d.priority === x ? " selected" : "") + ">" + x + "</option>";
      }).join("") + "</select></div></div>" +
      "<h4>جدول أوقات الاتصال</h4>" +
      "<div class='days'>" + C.DAYS.map(function (day, di) {
        return '<button data-dev-day="' + di + '" class="' + (d.schedule.days.indexOf(di) !== -1 ? "on" : "") + '"' + ro + ">" + day + "</button>";
      }).join("") + "</div>" +
      '<div class="row"><div><label>يبدأ الاتصال</label><input type="time" id="devOn" value="' + d.schedule.on + '"' + ro + '></div>' +
      '<div><label>يتوقف الاتصال</label><input type="time" id="devOff" value="' + d.schedule.off + '"' + ro + '></div></div>' +
      '<p><label><input type="checkbox" id="devSched" ' + (d.schedule.enabled ? "checked" : "") + ' style="width:auto"' + ro + '> تفعيل جدول أوقات الاتصال لهذا الجهاز</label></p>' +
      "<h4>قوائم مواقع خاصة بهذا الجهاز</h4>" +
      "<p>محظورة لهذا الجهاز: " + (d.sites.block.length ? d.sites.block.map(esc).join("، ") : "--") +
      "<br>مسموحة دائمًا لهذا الجهاز: " + (d.sites.allow.length ? d.sites.allow.map(esc).join("، ") : "--") + "</p>" +
      '<div class="row"><div><label>أضف موقعًا لقائمة هذا الجهاز</label><input id="devDomain" placeholder="example.com" dir="ltr"' + ro + '></div></div>' +
      '<div class="row"><button class="btn ghost" id="devBlockSite"' + ro + '>حظر الموقع لهذا الجهاز</button>' +
      '<button class="btn ghost" id="devAllowSite"' + ro + '>سماح دائم لهذا الجهاز</button></div>' +
      '<div class="row" style="margin-top:14px"><button class="btn" id="devSave"' + ro + '>حفظ إعدادات هذا الجهاز</button>' +
      '<button class="btn ghost" id="devOverride"' + ro + '>استثناء مؤقت ساعة</button>' +
      '<button class="btn warn" id="devReset"' + ro + '>عودة للإعدادات العامة</button></div>' +
      "<p>في الوضع الحقيقي تُحفظ الجداول والحدود محليًا، ويظل تنفيذها على المودم قيد الإثبات.</p></div>" +
      '<div class="card"><h3>سجل تغييرات هذا الجهاز</h3>' +
      (d.history.length ? "<ul>" + d.history.map(function (h) {
          return "<li>" + esc(h.at) + " — " + esc(h.action) + "</li>";
        }).join("") + "</ul>" : "<p>لا تغييرات مسجلة بعد.</p>") + "</div>";
    $("#backDevices").onclick = function () { selectedDeviceId = null; renderTab("devices"); };
    body.querySelectorAll("[data-dev-day]").forEach(function (b) {
      b.setAttribute("aria-pressed", b.classList.contains("on") ? "true" : "false");
      b.onclick = function () { b.classList.toggle("on");
        b.setAttribute("aria-pressed", b.classList.contains("on") ? "true" : "false"); };
    });
    function collect() {
      var days = Array.prototype.slice.call(body.querySelectorAll("[data-dev-day]"))
        .filter(function (x) { return x.classList.contains("on"); })
        .map(function (x) { return +x.dataset.devDay; });
      return { label: $("#devLabel").value.trim(), type: $("#devType").value.trim(),
        group: $("#devGroup").value.trim(), owner: $("#devOwner").value.trim(),
        down: $("#devDown").value === "" ? null : +$("#devDown").value,
        up: $("#devUp").value === "" ? null : +$("#devUp").value,
        priority: $("#devPriority").value,
        schedule: { enabled: $("#devSched").checked, days: days,
          on: $("#devOn").value, off: $("#devOff").value,
          overrideUntil: d.schedule.overrideUntil || null } };
    }
    var save = $("#devSave");
    if (save) save.onclick = function () {
      var v = collect();
      if ((v.down != null && !(v.down >= 0)) || (v.up != null && !(v.up >= 0)))
        return toast("حد السرعة يجب أن يكون صفرًا أو أكثر، أو فارغًا للسرعة الكاملة.");
      deviceApply("device.update", function () {
        d.label = v.label || d.name; d.type = v.type || "--"; d.group = v.group || "--";
        d.owner = v.owner || "--"; d.down = v.down; d.up = v.up; d.priority = v.priority;
        d.schedule = v.schedule;
        C.logDeviceChange(d, "حفظ إعدادات الجهاز المستقلة");
      }, "حفظ إعدادات " + (d.label || d.name), d);
    };
    function siteAction(listName, label) {
      var dom = $("#devDomain").value.trim().toLowerCase();
      if (!C.validDomain(dom)) return toast("أدخل نطاقًا صحيحًا مثل example.com");
      deviceApply("device.sites", function () {
        if (d.sites[listName].indexOf(dom) === -1) d.sites[listName].push(dom);
        C.logDeviceChange(d, label + ": " + dom);
      }, label + " " + dom + " لـ" + (d.label || d.name), d);
    }
    var bs = $("#devBlockSite"); if (bs) bs.onclick = function () { siteAction("block", "حظر موقع لهذا الجهاز"); };
    var as = $("#devAllowSite"); if (as) as.onclick = function () { siteAction("allow", "سماح دائم لهذا الجهاز"); };
    var ov = $("#devOverride");
    if (ov) ov.onclick = function () {
      deviceApply("device.schedule", function () {
        d.schedule.overrideUntil = Date.now() + 3600000;
        C.logDeviceChange(d, "استثناء مؤقت ساعة");
      }, "استثناء مؤقت ساعة لـ" + (d.label || d.name), d);
    };
    var rs = $("#devReset");
    if (rs) rs.onclick = function () {
      deviceApply("device.reset", function () {
        C.resetDeviceToGeneral(d, n.general);
      }, "عودة " + (d.label || d.name) + " للإعدادات العامة", d);
    };
  }


  // ---- v2.7 dynamic dashboard + services ----
  function svc(){ if(!state.net.services) state.net.services = state.demo?C.demoServices():store.get("servicesReal",C.emptyServices()); return state.net.services; }
  function persistSvc(){ if(!state.demo){ store.set("servicesReal", svc());
    if(cloudUser && state.account) Cloud.saveTenantSettings(cloudUser.uid, C.sanitizeBackup(svc())).catch(function(){}); } }
  function fmtNum(v,suffix){ return v==null?"--":v+(suffix||""); }
  function lineChart(hist){
    if(!hist||hist.length<2) return '<p>لا سجل سرعة بعد — قس السرعة من تبويب الخدمات.</p>';
    var max=Math.max.apply(null,hist.map(function(x){return x.down;}))*1.15||1;
    function pts(key){return hist.map(function(x,i){return (i/(hist.length-1)*300)+","+(90-(x[key]||0)/max*80);}).join(" ");}
    return '<svg viewBox="0 0 300 100" class="chart" role="img" aria-label="رسم سرعة التنزيل والرفع">'+
      '<polyline points="'+pts("down")+'" fill="none" stroke="var(--brand)" stroke-width="3"/>'+
      '<polyline points="'+pts("up")+'" fill="none" stroke="var(--accent)" stroke-width="3"/></svg>'+
      '<p><span class="badge">تنزيل</span> <span class="badge demo">رفع</span> آخر قياس: '+esc(hist[hist.length-1].at)+'</p>';
  }
  function barChart(usage){
    if(!usage||!usage.length) return '<p>الاستهلاك: -- حتى تتوفر بيانات حقيقية من المودم.</p>';
    var max=Math.max.apply(null,usage.map(function(x){return x.gb;}))||1;
    return usage.map(function(x){return '<div class="bar-row"><span>'+esc(x.name)+'</span><div class="bar"><div style="width:'+Math.round(x.gb/max*100)+'%"></div></div><strong>'+x.gb+' GB</strong></div>';}).join("");
  }
  // ---- v3.9.2 picture dashboard: exact layout/services of the reference
  // image, real values only (or --), every card/button works or explains ----
  function bindDashPicture(scope) {
    if (!scope) return;
    scope.querySelectorAll("[data-dash-jump]").forEach(function (b) {
      b.onclick = function () { if (b.dataset.dashJump === "plans") show("plans"); else renderTab(b.dataset.dashJump); };
    });
    scope.querySelectorAll("[data-go]").forEach(function (b) {
      b.onclick = function () { show(b.dataset.go); };
    });
    scope.querySelectorAll("[data-manage]").forEach(function (b) {
      b.onclick = function () { selectedDeviceId = b.dataset.manage; renderTab("devices"); };
    });
  }
  function updateDashHero() {
    var role = signedInRole(), h = state.agent.health, v = state.net ? svc() : null;
    var name = $("#dashUserName"), r = $("#dashUserRole"), st = $("#dashSystemStatus"),
        pst = $("#portalSystemStatus"), bell = $("#dashBellCount");
    var userName = role && role.kind === "owner" ? "حسين الشهيب" :
      (state.account ? state.account.name : "--");
    var userRole = role && role.kind === "owner" ? "Administrator" :
      (state.systemUser ? state.systemUser.label : "--");
    if (name) name.textContent = userName;
    if (r) r.textContent = userRole;
    var status = !h || h.kind === "checking" ? "حالة الأنظمة: جارٍ الفحص…" :
      h.running ? "جميع الأنظمة تعمل بشكل طبيعي" : "الوسيط متوقف — افتح التشخيص";
    [st, pst].forEach(function (el) {
      if (el) el.innerHTML = '<span class="status-dot' + (h && h.running ? "" : " off") + '"></span> ' + esc(status);
    });
    var unread = v ? (v.alerts || []).filter(function (a) { return !a.read; }).length : 0;
    if (bell) { bell.textContent = unread; bell.classList.toggle("hidden", !unread); }
    var fu = $("#footerUpdated");
    if (fu) fu.textContent = new Date().toLocaleString("ar-SA", { timeZone: "Asia/Riyadh" });
  }
  function pictureDashboardHtml() {
    var snap = C.dashboardSnapshot(state.net, state.agent.health, new Date());
    var v = svc(), n = state.net, role = signedInRole();
    var signalPct = snap.signalDbm == null ? null :
      Math.max(0, Math.min(100, Math.round((snap.signalDbm + 100) * 2)));
    var threats = (v.alerts || []).filter(function (a) { return !a.read && a.level === "danger"; }).length;
    var uptime = "--";
    if (state.agent.startedAtEpoch) {
      var mins = Math.max(0, Math.floor((Date.now() - state.agent.startedAtEpoch) / 60000));
      uptime = Math.floor(mins / 1440) + " يوم و" + Math.floor(mins % 1440 / 60) + " ساعة";
    }
    function kpi(cls, icon, value, label, sub, jump, btn) {
      return '<div class="kpi-card ' + cls + '"><span class="kpi-icon">' + icon + '</span>' +
        '<div class="kpi-value">' + value + '</div><div class="kpi-label">' + label + '</div>' +
        '<p>' + sub + '</p><button type="button" class="kpi-btn" data-dash-jump="' + jump + '">' + btn + ' ←</button></div>';
    }
    var subName, subNote, subPct = null, subBtn;
    if (role && role.kind === "owner") {
      subName = "Administrator"; subNote = "كامل مواصفات أعلى باقة بجميع خدماتها دون اشتراك";
      subBtn = '<button type="button" class="btn picture-upgrade" data-go="owner">إدارة البوابة</button>';
    } else if (state.account) {
      var eff = C.effectiveSubscriptionStatus(state.account);
      subName = eff === "trial" ? "مجاني" : esc(state.account.plan || "--");
      var end = eff === "trial" ? state.account.trialEndsAt : state.account.expiresAt;
      var remain = end ? Math.max(0, Math.ceil((end - Date.now()) / 86400000)) : null;
      subNote = eff === "trial" ? "فترة تجريبية لمدة 14 يوم" :
        eff === "active" ? "اشتراك يعمل الآن" : "انتهت الفترة — بياناتك محفوظة ويمكنك التجديد";
      if (remain != null) { subNote += "<br>يتبقى " + remain + " يوم"; subPct = Math.max(0, Math.min(100, remain / 14 * 100)); }
      subBtn = '<button type="button" class="btn picture-upgrade" data-go="plans">الترقية إلى اشتراك مدفوع</button>';
    } else {
      subName = "--"; subNote = "ادخل حسابك لعرض اشتراكك الحقيقي";
      subBtn = '<button type="button" class="btn picture-upgrade" data-go="auth">دخول</button>';
    }
    var usage = (v.usage || []).filter(function (x) { return x.gb != null; });
    var usageChart;
    if (usage.length) {
      var umax = Math.max.apply(null, usage.map(function (x) { return x.gb; })) || 1;
      usageChart = '<div class="usage-bars">' + usage.map(function (x) {
        return '<span style="height:' + Math.max(8, Math.round(x.gb / umax * 100)) + '%" title="' +
          esc(x.name) + ': ' + x.gb + ' GB"><small>' + esc(x.name) + '</small></span>';
      }).join("") + '</div>';
    } else usageChart = '<div class="picture-empty"><strong>--</strong><p>لا بيانات استهلاك حقيقية بعد؛ تظهر هنا من مودمك فقط دون أرقام وهمية.</p></div>';
    var devices = (n.devices || []).slice(0, 5);
    var activities = [];
    (v.alerts || []).forEach(function (a) { activities.push({ at: a.at, text: a.title + (a.detail ? ": " + a.detail : ""), level: a.level }); });
    (n.devices || []).forEach(function (d) { (d.history || []).forEach(function (hh) {
      activities.push({ at: hh.at, text: (d.label || d.name) + ": " + hh.action, level: "info" }); }); });
    (v.tickets || []).forEach(function (t) { activities.push({ at: t.at, text: "طلب دعم: " + t.category, level: "info" }); });
    activities.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    function actTime(at) {
      var d = new Date(at); return isNaN(d) ? "--" :
        d.toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" });
    }
    var quick = [
      ["purple", "📱", "إدارة الأجهزة", "devices"], ["blue", "📶", "إعدادات Wi-Fi", "wifi"],
      ["green", "🚀", "اختبار سرعة الإنترنت", "services"], ["blue", "🛡️", "فحص أمان الشبكة", "services"],
      ["teal", "👨‍👩‍👧", "الرقابة الأبوية", "sites"], ["orange", "👥", "شبكة الضيوف", "services"]];
    var features = [
      ["🚀", "إدارة شاملة", "لكل خدمات الشبكة", "overview"], ["📊", "تقارير مفصلة", "واحترافية", "services"],
      ["🛡️", "أمان وحماية", "على مدار الساعة", "services"], ["🎧", "دعم فني", "متخصص", "services"],
      ["🎁", "باقات اشتراك مرنة", "ومزايا متعددة", "plans"], ["☁️", "إدارة عن بُعد", "من أي مكان", "diag"]];
    return '<div class="live-head"><strong>الرئيسية</strong> ' +
      (state.demo ? '<span class="badge demo">تجريبي موسوم</span>' : '<span class="badge">حقيقي</span>') +
      ' <span class="live-dot"></span> يتحدث تلقائيًا كل 5 ثوانٍ دون تحديث الصفحة — آخر تحديث ' +
      new Date().toLocaleTimeString("ar-SA") + '</div>' +
      '<div class="kpi-row">' +
      kpi("kpi-blue", "🛜", snap.internet == null ? "--" : snap.internet ? "متصل" : "منقطع",
        "حالة الاتصال", snap.internet == null ? "بانتظار فحص الوسيط الحقيقي" : esc(n.modem.model), "diag", "عرض الحالة") +
      kpi("kpi-green", "⏱️", snap.speed ? snap.speed.down + " Mbps" : "--",
        "سرعة الإنترنت", snap.speed ? "رفع " + fmtNum(snap.speed.up, " Mbps") + " — بنق " + fmtNum(snap.speed.ping, "ms") : "قسها لعرض سرعتك الحقيقية", "services", "اختبار السرعة") +
      kpi("kpi-sky", "⇅", snap.usageGb == null ? "--" : snap.usageGb + " GB",
        "استهلاك البيانات هذا الشهر", snap.usageGb == null ? "حتى تتوفر بيانات مودم حقيقية" : "من بيانات شبكتك المسجلة", "services", "عرض التقرير") +
      kpi("kpi-orange", "💻📱", snap.devicesActive == null ? "--" : snap.devicesActive,
        "أجهزة متصلة", snap.devicesIdle == null ? "ساكنة: --" : "ساكنة: " + snap.devicesIdle, "devices", "عرض الأجهزة") +
      kpi("kpi-lime", "📶", signalPct == null ? "--" : signalPct + "%",
        "جودة الإشارة", snap.signalDbm == null ? "-- حتى يثبتها المودم" : snap.signalDbm + " dBm", "services", "خريطة التغطية") +
      kpi("kpi-purple", "🛡️", threats, "تهديدات أمنية",
        threats ? "تنبيهات خطرة غير مقروءة" : "لا تنبيهات خطرة غير مقروءة", "services", "عرض التفاصيل") +
      '</div>' +
      '<div class="picture-row3">' +
      '<section class="picture-panel subscription-panel"><h3>👑 اشتراكك الحالي</h3>' +
      '<div class="subscription-gift" aria-hidden="true">🎁</div><div class="subscription-name">' + subName + '</div>' +
      '<p>' + subNote + '</p>' +
      (subPct == null ? "" : '<div class="subscription-bar"><span style="width:' + subPct + '%"></span></div>') +
      subBtn + '</section>' +
      '<section class="picture-panel"><h3>✅ حالة الشبكة</h3><div class="network-status">' +
      '<div class="network-check">' + (snap.internet == null ? "--" : snap.internet ? "✓" : "✕") + '</div>' +
      '<dl><div><dt>🌐 نوع الاتصال</dt><dd>' + esc(n.modem.model) + '</dd></div>' +
      '<div><dt>⬇️ سرعة التحميل</dt><dd>' + (snap.speed ? snap.speed.down + " Mbps" : "--") + '</dd></div>' +
      '<div><dt>⬆️ سرعة الرفع</dt><dd>' + (snap.speed ? fmtNum(snap.speed.up, " Mbps") : "--") + '</dd></div>' +
      '<div><dt>🕐 مدة التشغيل</dt><dd>' + uptime + '</dd></div></dl></div>' +
      '<p class="network-verdict">' + (snap.internet == null ? "حالة الاتصال: --" :
        snap.internet ? "متصل بالإنترنت" : "غير متصل بالإنترنت") + '</p></section>' +
      '<section class="picture-panel"><h3>📊 استهلاك البيانات</h3>' + usageChart +
      '<p><button type="button" class="btn ghost" data-dash-jump="services">عرض تقرير الاستهلاك</button></p></section></div>' +
      '<div class="picture-row3">' +
      '<section class="picture-panel"><h3>⚡ الخدمات السريعة</h3><div class="quick-grid">' +
      quick.map(function (q) {
        return '<button type="button" class="quick-card quick-' + q[0] + '" data-dash-jump="' + q[3] + '">' +
          '<span>' + q[1] + '</span>' + q[2] + '</button>';
      }).join("") + '</div></section>' +
      '<section class="picture-panel"><h3>💻 الأجهزة المتصلة <button type="button" class="panel-all" data-dash-jump="devices">عرض الكل ←</button></h3>' +
      (devices.length ? devices.map(function (d) {
        var on = C.deviceStateAt(d, new Date()).on;
        return '<div class="picture-device"><span class="dot' + (on ? "" : " off") + '"></span>' +
          '<strong>' + esc(d.label || d.name) + '</strong><span>' +
          (d.down == null ? "سرعة كاملة" : "حد " + d.down + " Mbps") + '</span>' +
          '<button type="button" class="panel-all" data-manage="' + esc(d.id) + '">إدارة</button></div>';
      }).join("") : '<div class="picture-empty"><strong>--</strong><p>لا أجهزة حقيقية بعد؛ حدّثها من إدارة الشبكة والأجهزة بعد الاتصال بالمودم.</p></div>') +
      '</section>' +
      '<section class="picture-panel"><h3>🕐 أحدث الأنشطة <button type="button" class="panel-all" data-dash-jump="services">عرض الكل ←</button></h3>' +
      (activities.length ? activities.slice(0, 5).map(function (a) {
        return '<div class="picture-activity"><span class="dot ' + esc(a.level || "info") + '"></span>' +
          '<span>' + esc(a.text) + '</span><time>' + actTime(a.at) + '</time></div>';
      }).join("") : '<div class="picture-empty"><strong>--</strong><p>لا أنشطة مسجلة بعد في شبكتك.</p></div>') +
      '</section></div>' +
      '<h3 class="features-title">مميزات البوابة</h3><div class="features-row">' +
      features.map(function (f) {
        return '<button type="button" class="feature-card" data-dash-jump="' + f[3] + '"' +
          '><span>' + f[0] + '</span><strong>' + f[1] + '</strong><small>' + f[2] + '</small></button>';
      }).join("") + '</div>' +
      (n.ssids.length ? '<h3>شبكاتي</h3><div class="grid">' + n.ssids.map(function (s) {
        var st = C.wifiStateAt(s.schedule, new Date());
        return '<div class="card"><h3>' + esc(s.name) + ' <span class="badge' + (st.on ? "" : " off") + '">' +
          (st.on ? "يعمل الآن" : "متوقف الآن") + '</span></h3><p>' + esc(s.band) + ' — قناة ' + esc(s.channel) +
          ' — ' + s.clients + ' جهاز' + (st.next ? '<br>الموعد التالي: ' + st.next.toLocaleString("ar-SA") : '') + '</p></div>';
      }).join("") + '</div>' : '<div class="notice">لا بيانات شبكات حقيقية بعد — اتصل بالمودم من بطاقة الاتصال، ولن نعرض بطاقات تجريبية مكان مودمك.</div>');
  }
  function liveDashHtml(){ return pictureDashboardHtml(); }
  function legacyLiveDashHtml(){
    var snap=C.dashboardSnapshot(state.net,state.agent.health,new Date());
    var h=state.agent.health;
    function card(title,value,sub,cls){return '<div class="card live-card '+(cls||"")+'"><h3>'+title+'</h3><div class="live-value">'+value+'</div><p>'+sub+'</p></div>';}
    return '<div class="live-head"><strong>داش بورد ديناميكي</strong> '+(state.demo?'<span class="badge demo">تجريبي موسوم</span>':'<span class="badge">حقيقي</span>')+
      ' <span class="live-dot"></span> يتحدث تلقائيًا كل 5 ثوانٍ دون تحديث الصفحة — آخر تحديث '+new Date().toLocaleTimeString("ar-SA")+'</div>'+
      '<div class="grid live-grid">'+
      card("الوسيط",h.kind==="checking"?"جارٍ الفحص":(h.running?"يعمل الآن":"متوقف"),esc(h.label)+(h.version?" — "+esc(h.version):""))+
      card("المودم",esc(snap.modem.model),esc(snap.modem.address))+
      card("الإنترنت",snap.internet==null?"--":(snap.internet?"متصل ✅":"منقطع ❌"),state.demo?"حالة تجريبية":"من فحص الوسيط الحقيقي")+
      card("السرعة",snap.speed?snap.speed.down+" Mbps":"--",snap.speed?("رفع "+fmtNum(snap.speed.up," Mbps")+" — بنق "+fmtNum(snap.speed.ping,"ms")):"قسها من الخدمات")+
      card("الأجهزة",snap.devicesActive==null?"--":snap.devicesActive+" تعمل",snap.devicesIdle==null?"ساكنة: --":"ساكنة: "+snap.devicesIdle)+
      card("التنبيهات",snap.alerts,"تنبيهات غير مقروءة")+
      card("الاستهلاك",snap.usageGb==null?"--":snap.usageGb+" GB",state.demo?"استهلاك تجريبي":"حتى بيانات مودم حقيقية")+
      card("الوضع الحالي",snap.mode?snap.mode.icon+" "+snap.mode.label:"--","أوضاع جاهزة من الخدمات")+
      card("الجدولة القادمة",snap.next?esc(snap.next.label):"--",snap.next?((snap.next.on?"تشغيل ":"إيقاف ")+snap.next.at.toLocaleString("ar-SA")):"لا جدولة مفعّلة")+
      card("حرارة المودم",fmtNum(snap.temperatureC,"°C"),snap.temperatureC==null?"-- حتى يثبتها المودم":"")+
      card("الإشارة",fmtNum(snap.signalDbm," dBm"),snap.signalDbm==null?"-- حتى يثبتها المودم":"")+
      '</div><div class="grid"><div class="card"><h3>سرعة آخر الأيام</h3>'+lineChart(svc().speedHistory)+'</div>'+
      '<div class="card"><h3>الاستهلاك</h3>'+barChart(svc().usage)+'</div></div>';
  }
  var liveTimer=null, liveFetchAt=0;
  function startLiveDash(){
    if(liveTimer) clearInterval(liveTimer);
    liveTimer=setInterval(function(){
      var el=document.getElementById("liveDash");
      if(!el||document.hidden||currentTab!=="overview"||$("#view-dash").classList.contains("hidden"))return;
      el.innerHTML=liveDashHtml(); bindDashPicture(el); updateDashHero();
      if(!state.demo&&state.agent.paired&&Date.now()-liveFetchAt>15000){
        liveFetchAt=Date.now();
        agentGet("/api/dashboard").then(function(r){
          if(!r.ok)return; var v=svc();
          v.internet=r.internet; v.alerts=r.alerts||v.alerts; v.speedHistory=r.speedHistory||v.speedHistory;
          v.temperatureC=r.temperatureC; v.signalDbm=r.signalDbm; persistSvc();
          var el2=document.getElementById("liveDash"); if(el2){el2.innerHTML=liveDashHtml();bindDashPicture(el2);updateDashHero();}
        }).catch(function(){});
      }
    },5000);
  }
  function serviceAction(action, demoApply, label, payload){
    if(!canWrite()) return toast("حساب المشاهدة فقط لا يغيّر شيئًا.");
    confirmAction("تأكيد: "+label,state.demo?"سيطبق على الشبكة التجريبية فقط.":
      "تُحفظ الإعدادات على هذا الجهاز، ويُرسل التنفيذ للوسيط؛ إن لم يثبت دعم مودمك سيُرفض صراحة دون تنفيذ وهمي.",function(){
      demoApply(); persistSvc(); renderTab(currentTab);
      if(state.demo){toast("طُبق على الشبكة التجريبية فقط.");return;}
      ensurePaired($("#modemFlowStatus")).then(function(){return agentPost("/api/apply",Object.assign({action:action,confirmed:true},payload||{}));})
        .then(function(r){toast(r.ok?"نُفذ على المودم.":"حُفظت الإعدادات. تنفيذها على المودم: "+r.error);})
        .catch(function(e){toast("حُفظت الإعدادات. تعذر إرسال التنفيذ: "+e.message);});
    });
  }
  var insightDays=7;
  function reportEntitlement(){
    return C.canUseService({isOwner:!!ownerSession,subscription:state.account,
      plan:currentPlanObj(),trialServices:trialConfig().services,serviceId:"reports",
      maintenance:(platformSettings().maintenanceServices||[]).indexOf("reports")!==-1});
  }
  function renderPremiumInsights(body,v){
    var I=window.NetProInsights;
    if(!I)return;
    var allowed=reportEntitlement().allowed;
    body.insertAdjacentHTML("afterbegin",'<div class="card" id="premiumInsights"><h3>📊 تحليل الشبكة المتقدم</h3>'+
      '<span class="badge">تقارير الباقات</span>'+
      (allowed ? '<p>تحليل القياسات المسجلة والتنبيهات خلال الفترة المختارة.</p>'+
        '<label for="insightPeriod">الفترة</label><select id="insightPeriod"><option value="7">7 أيام</option><option value="30">30 يومًا</option></select>'+
        '<div id="insightResult" aria-live="polite"></div><div class="row">'+
        '<button class="btn" id="insightRefresh" type="button">تحديث من الوسيط</button>'+
        '<button class="btn ghost" id="insightCsv" type="button">تصدير القياسات CSV</button></div>'+
        '<p id="insightStatus" aria-live="polite"></p>' :
        '<p>تتوفر التحليلات ضمن الباقات التي تشمل التقارير.</p>')+'</div>');
    if(!allowed)return;
    var period=$("#insightPeriod"), result=$("#insightResult"), csvBtn=$("#insightCsv"), status=$("#insightStatus"), report;
    period.value=String(insightDays);
    function update(){
      report=I.report(state.demo?[]:v.speedHistory,state.demo?[]:v.alerts,insightDays,Date.now());
      function val(x,unit){return x==null?"--":x+" "+unit;}
      result.innerHTML='<div class="grid">'+
        [["القياسات",report.samples],["وسيط التنزيل",val(report.down.median,"Mbps")],
         ["وسيط الرفع",val(report.up.median,"Mbps")],["وسيط البنق",val(report.ping.median,"ms")],
         ["البنق عند المئين 95",val(report.ping.p95,"ms")],["الانقطاعات المسجلة",report.outages],
         ["الأجهزة الجديدة المسجلة",report.newDevices],
         ["تغير وسيط التنزيل عن الفترة السابقة",val(report.downChangePercent,"%")]].map(function(row){
           return '<div class="card live-card"><h4>'+esc(row[0])+'</h4><strong>'+esc(row[1])+'</strong></div>';
         }).join("")+'</div>'+
        (report.tips.length?'<ul>'+report.tips.map(function(t){return '<li>'+esc(t)+'</li>';}).join("")+'</ul>':"")+
        '<small>قياسات الفترة السابقة '+report.previousSamples+'. تعتمد النتائج على القياسات والتنبيهات المتاحة فقط. عدد الانقطاعات يمثل أحداثًا مسجلة.</small>';
      csvBtn.disabled=!report.samples;
    }
    period.onchange=function(){insightDays=Number(period.value);update();};
    csvBtn.onclick=function(){
      if(!reportEntitlement().allowed||!report.samples)return;
      var a=document.createElement("a"), url=URL.createObjectURL(new Blob([I.csv(report)],{type:"text/csv;charset=utf-8"}));
      a.href=url;a.download="netpro-measurements-"+insightDays+"d.csv";a.click();
      setTimeout(function(){URL.revokeObjectURL(url);},2000);
    };
    $("#insightRefresh").onclick=function(){
      var btn=this;
      if(state.demo||!state.agent.paired){status.textContent="اربط الوسيط في الوضع الحقيقي لتحديث القياسات.";return;}
      if(!reportEntitlement().allowed)return;
      btn.disabled=true;status.textContent="جارٍ تحديث السجل…";
      agentGet("/api/dashboard").then(function(r){
        if(!r.ok)throw new Error(r.error||"تعذر قراءة السجل");
        v.speedHistory=r.speedHistory||[];v.alerts=r.alerts||[];update();status.textContent="حُدث السجل من الوسيط.";
      }).catch(function(e){status.textContent="تعذر التحديث: "+e.message;})
        .then(function(){btn.disabled=false;});
    };
    update();
  }
  function renderServices(body,only){
    var v=svc(), n=state.net, ro=canWrite()?"":" disabled";
    var report=C.weeklyReport(v,n.devices,Date.now());
    var cov=C.coverageVerdict(v.coverage);
    body.innerHTML=
    '<div class="card"><h3>1) التنبيهات</h3><p>انقطاع الإنترنت وضعف الإشارة وجهاز جديد وحرارة المودم. الوسيط في الخلفية يفحص الإنترنت والأجهزة كل دقيقة.</p>'+
      (v.alerts.length?v.alerts.slice().reverse().map(function(a){return '<div class="notice '+(a.level==="danger"?"err":a.level==="warn"?"warn":"")+'"><strong>'+esc(a.title)+'</strong> — '+esc(a.detail)+'<br><small>'+esc(a.at)+(a.demo?" — تجريبي":"")+'</small></div>';}).join(""):'<p>لا تنبيهات بعد.</p>')+
      '<div class="row"><button class="btn" id="checkAlerts">فحص التنبيهات الآن</button><button class="btn ghost" id="readAlerts">تحديد الكل مقروءًا</button></div><div id="alertStatus" aria-live="polite"></div></div>'+
    '<div class="card"><h3>2) قياس سرعة حقيقي وسجل يومي</h3>'+lineChart(v.speedHistory)+
      '<p><button class="btn" id="speedBtn">قياس السرعة الآن</button></p><div id="speedStatus" aria-live="polite"></div>'+
      '<p>القياس الحقيقي من جهازك عبر الوسيط؛ لا رقم وهمي عند الفشل.</p></div>'+
    '<div class="card"><h3>3) أوضاع جاهزة</h3><p>الوضع الحالي: <strong>'+(v.mode?esc((C.MODES.filter(function(m){return m.id===v.mode;})[0]||{}).label||v.mode):"--")+'</strong></p><div class="grid">'+
      C.MODES.map(function(m){return '<div class="card mode-card"><h3>'+m.icon+' '+m.label+'</h3><p>'+m.desc+'</p><button class="btn" data-mode="'+m.id+'"'+ro+'>تفعيل وضع '+m.label+'</button></div>';}).join("")+'</div></div>'+
    '<div class="card"><h3>4) نسخ احتياطي للإعدادات واستعادتها</h3><p>يحفظ الشبكات والجدولة والمواقع وإعدادات الأجهزة والخدمات دون أي كلمة مرور. نسخة إعدادات المودم الداخلية نفسها تنتظر إثبات الطراز.</p>'+
      '<div class="row"><button class="btn" id="backupBtn">تنزيل نسخة احتياطية</button><div><label>استعادة نسخة</label><input type="file" id="restoreFile" accept=".json,application/json"'+ro+'></div></div></div>'+
    '<div class="card"><h3>5) تقرير أسبوعي</h3><p>من '+esc(report.from.slice(0,10))+' إلى '+esc(report.to.slice(0,10))+(report.demo?' — <span class="badge demo">تجريبي</span>':'')+
      '<br>متوسط التنزيل: '+fmtNum(report.avgDown," Mbps")+' — الرفع: '+fmtNum(report.avgUp," Mbps")+' — البنق: '+fmtNum(report.avgPing,"ms")+
      '<br>ساعة الذروة: '+(report.peakHour==null?"--":report.peakHour+":00")+' — انقطاعات: '+report.outages+' — أجهزة جديدة: '+report.newDevices+
      '<br>إجمالي الاستهلاك: '+fmtNum(report.totalGb," GB")+'</p>'+barChart(report.topUsage)+
      '<p><button class="btn ghost" id="reportDownload">تنزيل التقرير الأسبوعي</button></p></div>'+
    '<div class="card"><h3>6) مساعد إصلاح خطوة بخطوة</h3><p>يفحص الوسيط والمودم والإنترنت وDNS بالترتيب ويعطيك الخطوة التالية بلغة بسيطة.</p>'+
      '<p><button class="btn" id="repairBtn">ابدأ الإصلاح</button></p><div id="repairOut" aria-live="polite"></div></div>'+
    '<div class="card"><h3>7) QR ضيوف مؤقت وجدولة ضيوف</h3>'+
      '<div class="row"><div><label>اسم شبكة الضيوف</label><input id="guestSsid" value="'+esc(v.guest.ssid||"")+'" placeholder="NetPro-Guest"'+ro+'></div>'+
      '<div><label>كلمة مرور الضيوف</label><input id="guestPass" type="text" autocomplete="off" placeholder="لا تُحفظ في النسخة الاحتياطية"'+ro+'></div>'+
      '<div><label>تنتهي بعد (ساعات)</label><input id="guestHours" type="number" min="1" max="168" value="24"'+ro+'></div></div>'+
      '<div class="row"><div><label>تبدأ</label><input type="time" id="guestOn" value="'+v.guest.schedule.on+'"'+ro+'></div>'+
      '<div><label>تتوقف</label><input type="time" id="guestOff" value="'+v.guest.schedule.off+'"'+ro+'></div></div>'+
      '<p><button class="btn" id="guestBtn"'+ro+'>تشغيل شبكة الضيوف على المودم وإنشاء QR</button> <button class="btn ghost" id="guestOffBtn"'+ro+'>إيقاف شبكة الضيوف على المودم</button></p><div id="guestOut"></div>'+
      '<p>انتهاء الضيوف الحالي: '+(v.guest.expiresAt?new Date(v.guest.expiresAt).toLocaleString("ar-SA"):"--")+'</p></div>'+
    '<div class="card"><h3>8) حرارة المودم وإعادة تشغيل مجدولة آمنة</h3><p>الحرارة: <strong>'+fmtNum(v.temperatureC,"°C")+'</strong>'+(v.temperatureC==null?" — -- حتى يثبتها المودم حيًا":"")+'</p>'+
      '<div class="row"><div><label>يوم إعادة التشغيل</label><select id="rebootDay"'+ro+'>'+C.DAYS.map(function(d,i){return '<option value="'+i+'"'+(v.rebootSchedule.day===i?" selected":"")+'>'+d+'</option>';}).join("")+'</select></div>'+
      '<div><label>الوقت</label><input type="time" id="rebootTime" value="'+v.rebootSchedule.time+'"'+ro+'></div></div>'+
      '<p><label><input type="checkbox" id="rebootOn" '+(v.rebootSchedule.enabled?"checked":"")+' style="width:auto"'+ro+'> تفعيل إعادة تشغيل مجدولة آمنة</label></p>'+
      '<p><button class="btn warn" id="rebootSave"'+ro+'>حفظ جدولة إعادة التشغيل</button></p><p>لن تُنفذ على مودم حقيقي قبل إثبات دعمه؛ لا إعادة تشغيل وهمية.</p></div>'+
    '<div class="card"><h3>9) خريطة تغطية المنزل ونقاط الضعف</h3><p>'+esc(cov.label)+(cov.avg!=null?" — متوسط الإشارة "+cov.avg+" dBm":"")+'</p>'+
      (v.coverage.length?'<div class="coverage-grid">'+v.coverage.map(function(p){var cls=p.signalDbm<=-75?"weak":p.signalDbm<=-65?"mid":"good";
        return '<div class="coverage '+cls+'"><strong>'+esc(p.room)+'</strong><br>'+p.signalDbm+' dBm'+(p.demo?' <span class="badge demo">تجريبي</span>':'')+'</div>';}).join("")+'</div>':'<p>لا نقاط قياس بعد.</p>')+
      '<div class="row"><div><label>الغرفة</label><input id="covRoom" placeholder="المجلس"'+ro+'></div>'+
      '<div><label>الإشارة dBm</label><input id="covSignal" type="number" min="-100" max="-20" placeholder="-65"'+ro+'></div></div>'+
      '<p><button class="btn" id="covAdd"'+ro+'>إضافة نقطة قياس</button></p><p>قس الإشارة من جوالك في كل غرفة وأدخلها؛ نقاط أضعف من -75 تحتاج موسّعًا أو نقل المودم.</p></div>'+
    '<div class="card"><h3>10) دعم داخل النظام وطلب تطوير طراز</h3>'+
      '<label>نوع الطلب</label><select id="ticketCat"><option>مشكلة اتصال</option><option>طلب تطوير طراز مودم</option><option>سؤال عن خدمة</option><option>أخرى</option></select>'+
      '<label>رسالتك لدى Administrator</label><textarea id="ticketMsg" rows="4" placeholder="اشرح المشكلة أو طراز مودمك دون كلمات مرور"></textarea>'+
      '<p><button class="btn" id="ticketBtn">إرسال طلب الدعم</button> <button class="btn ghost" data-go-support="1">طلب إدراج طراز غير مدرج</button></p>'+
      (v.tickets.length?'<h4>طلباتي</h4>'+v.tickets.slice().reverse().map(function(t){return '<p>'+esc(t.at)+' — '+esc(t.category)+' — '+esc(t.status)+'<br>'+esc(t.message)+'</p>';}).join(""):'<p>لا طلبات دعم بعد.</p>')+'</div>';
    if(only){var keep={alerts:0,modes:2,backup:3,reports:4,guests:6,coverage:8,supportSvc:9}[only];
      Array.prototype.forEach.call(body.children,function(c,i){if(i!==keep)c.style.display="none";});}
    else renderPremiumInsights(body,v);
    // bindings
    var ca=$("#checkAlerts"); if(ca)ca.onclick=function(){
      if(state.demo){toast("تنبيهات تجريبية موسومة؛ الفحص الحقيقي من الوسيط في الوضع الحقيقي.");return;}
      ca.disabled=true;ca.innerHTML='<span class="spinner light"></span> جارٍ فحص الإنترنت والأجهزة…';
      ensurePaired($("#alertStatus")).then(function(){return agentPost("/api/alerts/check",{});})
      .then(function(r){v.internet=r.internet;v.alerts=r.alerts||v.alerts;persistSvc();renderTab("services");
        toast(r.newAlerts&&r.newAlerts.length?"تنبيهات جديدة: "+r.newAlerts.length:"لا تنبيهات جديدة؛ الإنترنت "+(r.internet?"متصل":"منقطع")+".");})
      .catch(function(e){ca.disabled=false;ca.textContent="فحص التنبيهات الآن";toast("تعذر الفحص: "+e.message);});};
    var ra=$("#readAlerts"); if(ra)ra.onclick=function(){var n=v.alerts.filter(function(a){return !a.read;}).length;
      v.alerts.forEach(function(a){a.read=true;});persistSvc();renderTab("services");
      toast(n?"حُدّدت "+n+" تنبيهات مقروءة.":"لا تنبيهات غير مقروءة أصلًا.");};
    var sb=$("#speedBtn"); if(sb)sb.onclick=function(){
      if(state.demo){var sample={at:new Date().toISOString(),down:Math.round(90+Math.random()*30),up:28,ping:16,demo:true};
        v.speedHistory=C.recordSpeed(v.speedHistory,sample);renderTab("services");
        toast("قياس تجريبي موسوم: تنزيل "+sample.down+" Mbps. القياس الحقيقي في الوضع الحقيقي عبر الوسيط.");return;}
      sb.disabled=true;sb.innerHTML='<span class="spinner light"></span> جارٍ قياس السرعة الحقيقي… مهلة حتى 60 ثانية';
      $("#speedStatus").innerHTML='<div class="notice"><span class="spinner"></span> نقيس التنزيل ثم الرفع باتصالات متوازية نحو 15 ثانية (حتى ~125 ميغابايت بيانات)؛ لا تغلق الصفحة.</div>';
      ensurePaired($("#speedStatus")).then(function(){return agentPost("/api/speedtest",{},65000);})
      .then(function(r){if(!r.ok)throw new Error(r.error);v.speedHistory=r.speedHistory||C.recordSpeed(v.speedHistory,r.sample);
        v.internet=true;persistSvc();renderTab("services");
        toast("السرعة الحقيقية: تنزيل "+r.sample.down+" Mbps، رفع "+r.sample.up+" Mbps.");})
      .catch(function(e){sb.disabled=false;sb.textContent="قياس السرعة الآن — إعادة المحاولة";
        $("#speedStatus").innerHTML='<div class="notice err">تعذر القياس: '+esc(e.message)+' الخطوة التالية: تأكد من الإنترنت والوسيط ثم أعد المحاولة.</div>';});};
    body.querySelectorAll("[data-mode]").forEach(function(b){b.onclick=function(){
      var mode=C.MODES.filter(function(m){return m.id===b.dataset.mode;})[0];
      serviceAction("mode.apply",function(){C.applyMode(n,mode.id);},"تفعيل وضع "+mode.label);};});
    var bb=$("#backupBtn"); if(bb)bb.onclick=function(){
      var a=document.createElement("a");
      a.href=URL.createObjectURL(new Blob([JSON.stringify(C.makeBackup(n),null,2)],{type:"application/json"}));
      a.download="netpro-backup.json";a.click();setTimeout(function(){URL.revokeObjectURL(a.href);},2000);
      toast("نُزّلت النسخة الاحتياطية دون أي كلمة مرور.");};
    var rf=$("#restoreFile"); if(rf)rf.onchange=function(){
      var f=rf.files[0]; if(!f){setActionStatus("fail","لم تختر ملف نسخة احتياطية؛ اختر ملف JSON من نت برو.");return;}
      setActionStatus("working","جارٍ قراءة ملف النسخة الاحتياطية «"+f.name+"»…");
      f.text().then(function(txt){var backup=JSON.parse(txt);
        confirmAction("استعادة النسخة الاحتياطية","ستُستبدل إعدادات الشبكات والجدولة والمواقع والأجهزة والخدمات بما في الملف. لا كلمات مرور في النسخة.",function(){
          try{C.restoreBackup(n,backup);persistSvc();renderTab("services");toast("استُعيدت الإعدادات على هذا الجهاز؛ تنفيذها على المودم ينتظر إثبات دعمه.");}
          catch(e){toast(e.message);}});})
      .catch(function(){toast("تعذر قراءة ملف النسخة؛ تأكد أنه JSON من نت برو.");});};
    var rd=$("#reportDownload"); if(rd)rd.onclick=function(){
      var a=document.createElement("a");
      a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
      a.download="netpro-weekly-report.json";a.click();setTimeout(function(){URL.revokeObjectURL(a.href);},2000);
      toast("نُزّل التقرير الأسبوعي.");};
    var rp=$("#repairBtn"); if(rp)rp.onclick=function(){
      var out=$("#repairOut"); out.innerHTML='<div class="notice"><span class="spinner"></span> الخطوة 1: فحص الوسيط…</div>';
      function step(html){out.innerHTML=html;}
      refreshAgentHealth({pair:true}).then(function(found){
        if(!found){step('<div class="notice err"><strong>الوسيط لا يرد.</strong> الخطوة التالية: نزّل وشغّل ملف التحديث والربط من خطوة الوسيط، أو اضغط تشغيل الوسيط تلقائيًا ووافق على تأكيد المتصفح.</div>');return null;}
        step('<div class="notice"><span class="spinner"></span> الوسيط يعمل ✅ الخطوة 2: بنق المودم والإنترنت…</div>');
        return Promise.all([agentPost("/api/ping",{host:"192.168.1.1"}).catch(function(e){return{ok:false,error:e.message};}),
                            agentPost("/api/ping",{host:"1.1.1.1"}).catch(function(e){return{ok:false,error:e.message};})]);
      }).then(function(res){
        if(!res)return; var gw=res[0], net2=res[1];
        if(gw.ok&&net2.ok)step('<div class="notice">✅ المودم يرد ('+gw.avgMs+'ms) والإنترنت يرد ('+net2.avgMs+'ms). إن بقي البطء فقِس السرعة من الخدمة 2 وجرّب وضع عمل أو ألعاب.</div>');
        else if(gw.ok&&!net2.ok)step('<div class="notice warn"><strong>المودم يرد لكن الإنترنت لا يرد.</strong> الخطوة التالية: تأكد من شريحة/ألياف المزود، انتظر دقيقتين، ثم أعد تشغيل المودم يدويًا مرة واحدة إن استمر الانقطاع.</div>');
        else step('<div class="notice err"><strong>المودم لا يرد على 192.168.1.1.</strong> الخطوة التالية: تأكد أن جهازك على شبكة المنزل نفسها، وأن عنوان المودم صحيح، وجرّب كابلًا إن أمكن.</div>');
      }).catch(function(e){step('<div class="notice err">تعذر الإصلاح التلقائي: '+esc(e.message)+'</div>');});};
    var gb=$("#guestBtn"); if(gb)gb.onclick=function(){
      var ssid=$("#guestSsid").value.trim(), pass=$("#guestPass").value, hours=+$("#guestHours").value||24;
      if(!ssid)return toast("أدخل اسم شبكة الضيوف.");
      if(pass.length<8)return toast("كلمة مرور الضيوف 8 أحرف على الأقل.");
      var payload; try{payload=C.wifiQrPayload(ssid,pass,"WPA"); var matrix=C.qrMatrix(payload);}
      catch(e){return toast(e.message);}
      serviceAction("guest.update",function(){
        v.guest.ssid=ssid; v.guest.expiresAt=Date.now()+hours*3600000;
        v.guest.schedule={enabled:true,days:[0,1,2,3,4,5,6],on:$("#guestOn").value,off:$("#guestOff").value,overrideUntil:null};
        setTimeout(function(){var out=$("#guestOut"); if(out)out.innerHTML='<div class="qr-box">'+matrix.map(function(row){return '<div class="qr-row">'+row.map(function(c){return '<span class="'+(c?"on":"")+'"></span>';}).join("")+'</div>';}).join("")+'</div><p>امسح QR للانضمام لشبكة الضيوف '+esc(ssid)+' — ينتهي '+new Date(v.guest.expiresAt).toLocaleString("ar-SA")+'. كلمة المرور داخل QR فقط ولا تُحفظ في النسخة الاحتياطية.</p>';},50);
      },"تشغيل شبكة الضيوف "+ssid,{enabled:true});};
    var go=$("#guestOffBtn"); if(go)go.onclick=function(){serviceAction("guest.update",function(){v.guest.expiresAt=null;},"إيقاف شبكة الضيوف",{enabled:false});};
    var rb=$("#rebootSave"); if(rb)rb.onclick=function(){
      serviceAction("modem.reboot.schedule",function(){
        v.rebootSchedule={enabled:$("#rebootOn").checked,day:+$("#rebootDay").value,time:$("#rebootTime").value};
      },"جدولة إعادة تشغيل المودم");};
    var cv=$("#covAdd"); if(cv)cv.onclick=function(){
      var room=$("#covRoom").value.trim(), sig=+$("#covSignal").value;
      if(!room||!(sig>=-100&&sig<=-20))return toast("أدخل غرفة وإشارة بين -100 و -20 dBm.");
      v.coverage.push({room:room,signalDbm:sig,demo:state.demo});persistSvc();renderTab("services");
      toast(sig<=-75?"نقطة ضعف في "+room+": قرّب الموسّع أو انقل المودم.":"أُضيفت نقطة التغطية.");};
    var tb=$("#ticketBtn"); if(tb)tb.onclick=function(){
      var msg=$("#ticketMsg").value.trim();
      if(msg.length<5)return toast("اكتب وصفًا قصيرًا للمشكلة دون كلمات مرور.");
      confirmAction("إرسال طلب الدعم","سيُحفظ طلبك لدى Administrator داخل النظام. لا ترسل كلمة مرور مودمك أبدًا.",function(){
        var ticket={at:new Date().toISOString(),category:$("#ticketCat").value,message:msg,status:"مفتوح — بانتظار Administrator"};
        v.tickets.push(ticket);persistSvc();
        var send=(cloudUser&&state.account)?Cloud.createTicket({tenantId:cloudUser.uid,email:state.account.email,
          category:ticket.category,message:msg,status:ticket.status}):Promise.reject(new Error("no cloud session"));
        send.then(function(){renderTab("services");toast("وصل طلب الدعم إلى Administrator في Firestore.");})
          .catch(function(){renderTab("services");toast("حُفظ طلب الدعم على هذا الجهاز؛ تعذر إرساله سحابيًا الآن.");});});};
    body.querySelectorAll("[data-go-support]").forEach(function(b){b.onclick=function(){show("support");};});
  }

  function renderLiveWifi(body) {
    var snap=state.agent.modemConnected?state.agent.modemSnapshot:null, networks=(snap&&snap.networks)||[];
    var connection=(snap&&snap.connection)||{};
    var guestAccess=C.canUseService({isOwner:!!ownerSession,subscription:state.account,
      plan:currentPlanObj(),trialServices:trialConfig().services,serviceId:"guests",
      maintenance:(platformSettings().maintenanceServices||[]).indexOf("guests")!==-1}).allowed;
    var guest=networks.filter(function(n){return n.guest;});
    var h155=/H155/i.test(String((snap&&snap.model)||"")+" "+String(state.agent.modemSelection.selection||""));
    body.innerHTML='<div class="card"><h3>إدارة الشبكة والواي فاي</h3>'+
      '<p>تُعرض هنا بيانات جلسة المودم المحلية. تتغير القدرات حسب الطراز والبرنامج.</p>'+
      '<div class="grid">'+
      [["الطراز",snap&&snap.model],["البرنامج",snap&&snap.firmware],
       ["نوع الاتصال",connection.CurrentNetworkTypeEx||connection.CurrentNetworkType||connection.network_type],
       ["شبكات مقروءة",snap?networks.length:null]].map(function(row){
         return '<div class="card live-card"><h4>'+esc(row[0])+'</h4><strong>'+esc(row[1]==null?"--":row[1])+'</strong></div>';
       }).join("")+'</div>'+
      (state.agent.modemSnapshotAt&&snap?'<small>آخر قراءة '+esc(new Date(state.agent.modemSnapshotAt).toLocaleString("ar-SA"))+'</small>':"")+
      '<p><button class="btn" id="liveWifiRefresh" type="button">قراءة الشبكات من المودم</button> '+
      '<button class="btn ghost" id="liveWifiConnect" type="button">ربط المودم</button></p>'+
      '<p id="liveWifiStatus" aria-live="polite"></p></div>'+
      '<div class="card"><h3>شبكات Wi-Fi المقروءة</h3>'+
      (networks.length?networks.map(function(n){
        return '<div class="notice"><strong>'+esc(n.ssid||"شبكة دون اسم ظاهر")+'</strong> — '+
          (n.guest?"ضيوف":"رئيسية")+' — '+(n.enabled?"تعمل":"متوقفة")+
          (n.broadcast===false?" — الاسم مخفي":"")+'</div>';
      }).join(""):'<p>لا تتوفر قراءة شبكات لهذا المودم بعد. اربطه ثم حدّث القراءة.</p>')+
      (guest.length&&h155&&guestAccess&&canWrite()?
        '<p><button class="btn" id="liveGuestOn" type="button">تشغيل الضيوف</button> '+
        '<button class="btn ghost" id="liveGuestOff" type="button">إيقاف الضيوف</button></p>':"")+
      '</div><div class="card"><h3>قدرات التحكم</h3><ul>'+
      '<li>تشغيل وإيقاف شبكات الضيوف مهيأ لـ H155 عند وجود شبكة ضيوف واستحقاق خدمة الضيوف في الباقة.</li>'+
      '<li>تغيير اسم الشبكة وكلمتها وجدولة الشبكات وDNS وسرعة الأجهزة ينتظر دعمًا مثبتًا للطراز.</li>'+
      '<li>تظهر الأجهزة من جدول الشبكة المحلي، وقد لا يشمل جميع أجهزة المنزل.</li></ul></div>';
    $("#liveWifiConnect").onclick=function(){show("support");};
    $("#liveWifiRefresh").onclick=function(){
      var btn=this, status=$("#liveWifiStatus");
      if(!state.agent.paired||!state.agent.modemConnected){status.textContent="اربط المودم أولًا من زر ربط المودم.";return;}
      btn.disabled=true;status.textContent="جارٍ قراءة المودم…";
      agentGet("/api/modem/read").then(function(r){
        if(!r.ok)throw new Error(r.error||"تعذر قراءة المودم");
        state.agent.modemSnapshot=r.modem;state.agent.modemSnapshotAt=Date.now();
        if(currentTab==="wifi")renderTab("wifi");
      }).catch(function(e){status.textContent="تعذر التحديث: "+e.message;btn.disabled=false;});
    };
    function bindGuest(id,enabled){
      var b=$(id); if(!b)return;
      b.onclick=function(){
        if(!canWrite()||!guestAccess)return;
        confirmAction(enabled?"تشغيل شبكة الضيوف":"إيقاف شبكة الضيوف",
          "قد يعيد المودم تشغيل Wi-Fi مؤقتًا أثناء التغيير. سيُتحقق من الحالة بعد التنفيذ.",function(){
          b.disabled=true;
          agentPost("/api/apply",{action:"guest.update",confirmed:true,enabled:enabled},30000)
            .then(function(r){
              if(!r.ok)throw new Error(r.error||"تعذر التغيير");
              toast(r.message||"تم تغيير حالة الضيوف.");
              return agentGet("/api/modem/read");
            }).then(function(r){
              if(!r.ok)throw new Error(r.error||"تعذر تحديث القراءة");
              state.agent.modemSnapshot=r.modem;state.agent.modemSnapshotAt=Date.now();
              if(currentTab==="wifi")renderTab("wifi");
            }).catch(function(e){b.disabled=false;toast("تعذر إكمال التحديث: "+e.message);});
        });
      };
    }
    bindGuest("#liveGuestOn",true);bindGuest("#liveGuestOff",false);
  }
  function renderTab(tab) {
    currentTab = tab;
    document.querySelectorAll("#dashTabs button[data-tab]").forEach(function (b) { b.classList.toggle("active", b.dataset.tab === tab); });
    var n = state.net, body = $("#tabBody");
    if(tab==="wifi"&&!state.demo){renderLiveWifi(body);return;}
    if (tab === "overview") {
      body.innerHTML = '<div id="liveDash">' + liveDashHtml() + '</div>';
      bindDashPicture(body); updateDashHero();
    }
    if (tab === "subscription") {
      body.innerHTML = '<div class="card"><h3>👑 اشتراكي وباقتي — بوابة المشترك الداخلية</h3><p>اشتراكك الحالي وباقات الترقية والتمديد من داخل بوابتك، دون خروج منها.</p><div class="grid" id="dashPlansGrid"></div><p><button class="btn" type="button" data-go="plans">كل الباقات والاشتراكات</button> <button class="btn ghost" type="button" data-go="subscribe">فواتيري وحسابي</button></p></div>';
      var src=$("#plansGrid"),dst=$("#dashPlansGrid"); if(src&&dst){dst.innerHTML=src.innerHTML;bindGo(body);}
    }
    if (tab === "wifi") {
      body.innerHTML = n.ssids.map(function (s, i) {
        var st = C.wifiStateAt(s.schedule, new Date());
        return '<div class="card"><h3>' + esc(s.name) + " (" + esc(s.band) + ') <span class="badge' + (st.on ? "" : " off") + '">' + (st.on ? "يعمل الآن" : "متوقف الآن") + "</span></h3>" +
          '<div class="row"><div><label>اسم الشبكة</label><input id="ssidName' + i + '" value="' + esc(s.name) + '"></div>' +
          '<div><label>القناة</label><input id="ssidCh' + i + '" value="' + esc(s.channel) + '"></div></div>' +
          "<label>أوقات العمل</label><div class='days'>" + C.DAYS.map(function (d, di) {
            return '<button data-day="' + i + ":" + di + '" class="' + (s.schedule.days.indexOf(di) !== -1 ? "on" : "") + '">' + d + "</button>";
          }).join("") + "</div>" +
          '<div class="row"><div><label>يبدأ</label><input type="time" id="on' + i + '" value="' + s.schedule.on + '"></div>' +
          '<div><label>يتوقف</label><input type="time" id="off' + i + '" value="' + s.schedule.off + '"></div></div>' +
          '<p><label><input type="checkbox" id="sched' + i + '" ' + (s.schedule.enabled ? "checked" : "") + ' style="width:auto"> تفعيل الجدولة</label></p>' +
          '<div class="row"><button class="btn" data-save-wifi="' + i + '">حفظ الواي فاي والجدولة</button>' +
          '<button class="btn ghost" data-override="' + i + '">تشغيل استثنائي ساعة</button>' +
          '<button class="btn ghost" data-always="' + i + '">إيقاف الجدولة — تشغيل دائم</button></div></div>';
      }).join("");
      body.querySelectorAll("[data-day]").forEach(function (b) {
        b.setAttribute("aria-pressed", b.classList.contains("on") ? "true" : "false");
        b.onclick = function () { b.classList.toggle("on");
          b.setAttribute("aria-pressed", b.classList.contains("on") ? "true" : "false"); }; });
      body.querySelectorAll("[data-save-wifi]").forEach(function (b) {
        b.onclick = function () {
          var i = +b.dataset.saveWifi, s = n.ssids[i];
          var days = Array.prototype.slice.call(body.querySelectorAll('[data-day^="' + i + ':"]'))
            .filter(function (x) { return x.classList.contains("on"); })
            .map(function (x) { return +x.dataset.day.split(":")[1]; });
          applyAction("wifi.schedule", function () {
            s.name = $("#ssidName" + i).value || s.name; s.channel = $("#ssidCh" + i).value || s.channel;
            s.schedule = { enabled: $("#sched" + i).checked, days: days, on: $("#on" + i).value, off: $("#off" + i).value, overrideUntil: null };
          }, "حفظ واي فاي " + s.name);
        };
      });
      body.querySelectorAll("[data-override]").forEach(function (b) {
        b.onclick = function () { var s = n.ssids[+b.dataset.override];
          applyAction("wifi.schedule", function () { s.schedule.overrideUntil = Date.now() + 3600000; }, "تشغيل استثنائي ساعة لـ" + s.name); };
      });
      body.querySelectorAll("[data-always]").forEach(function (b) {
        b.onclick = function () { var s = n.ssids[+b.dataset.always];
          applyAction("wifi.schedule", function () { s.schedule.enabled = false; s.schedule.overrideUntil = null; }, "تشغيل دائم لـ" + s.name); };
      });
    }
    if (tab === "sites") {
      body.innerHTML = '<div class="card"><h3>إدارة المواقع عبر DNS</h3><p>مزود DNS الحالي: <strong>' + esc(n.dns.provider) + "</strong></p>" +
        "<h4>مواقع محظورة</h4><ul>" + n.dns.block.map(function (d, i) { return "<li>" + esc(d) + ' <button data-unblock="' + i + '">إلغاء الحظر</button></li>'; }).join("") + "</ul>" +
        "<h4>مواقع مسموحة دائمًا</h4><ul>" + n.dns.allow.map(function (d) { return "<li>" + esc(d) + "</li>"; }).join("") + "</ul>" +
        '<label>أضف موقعًا للحظر</label><input id="blockDomain" placeholder="example.com" dir="ltr">' +
        '<p><button class="btn" id="addBlock">حظر الموقع</button></p>' +
        "<p>حظر المواقع يقلل الوصول ولا يضمن منعه تمامًا؛ الأجهزة قد تستخدم DNS مشفرًا.</p></div>";
      $("#addBlock").onclick = function () {
        var d = $("#blockDomain").value.trim().toLowerCase();
        if (!C.validDomain(d)) return toast("أدخل نطاقًا صحيحًا مثل example.com");
        applyAction("dns.update", function () { if (n.dns.block.indexOf(d) === -1) n.dns.block.push(d); }, "حظر " + d);
      };
      body.querySelectorAll("[data-unblock]").forEach(function (b) {
        b.onclick = function () { var d = n.dns.block[+b.dataset.unblock];
          applyAction("dns.update", function () { n.dns.block.splice(+b.dataset.unblock, 1); }, "إلغاء حظر " + d); };
      });
    }
    if (tab === "speed") {
      body.innerHTML = '<div class="card"><h3>سرعة الأجهزة والمجموعات</h3><p>حدّد سقف تنزيل ورفع أو أولوية، دون حظر أي جهاز. فارغ = سرعة كاملة.</p>' +
        "<table><tr><th>الجهاز</th><th>المجموعة</th><th>تنزيل Mbps</th><th>رفع Mbps</th><th>الأولوية</th><th></th></tr>" +
        n.devices.map(function (d, i) {
          return "<tr><td>" + esc(d.name) + "</td><td>" + esc(d.group) + '</td><td><input id="down' + i + '" type="number" min="0" value="' + (d.down == null ? "" : d.down) + '"></td>' +
            '<td><input id="up' + i + '" type="number" min="0" value="' + (d.up == null ? "" : d.up) + '"></td><td>' + esc(d.priority) + "</td>" +
            '<td><button class="btn ghost" data-speed="' + i + '">حفظ</button> <button class="btn ghost" data-full="' + i + '">سرعة كاملة</button> <button class="btn" data-manage="' + esc(d.id) + '">إدارة مستقلة</button></td></tr>';
        }).join("") + "</table></div>";
      body.querySelectorAll("[data-speed]").forEach(function (b) {
        b.onclick = function () { var i = +b.dataset.speed, d = n.devices[i];
          applyAction("qos.update", function () {
            d.down = $("#down" + i).value === "" ? null : +$("#down" + i).value;
            d.up = $("#up" + i).value === "" ? null : +$("#up" + i).value;
          }, "سرعة " + d.name); };
      });
      body.querySelectorAll("[data-manage]").forEach(function (b) {
        b.onclick = function () { selectedDeviceId = b.dataset.manage; renderTab("devices"); };
      });
      body.querySelectorAll("[data-full]").forEach(function (b) {
        b.onclick = function () { var d = n.devices[+b.dataset.full];
          applyAction("qos.update", function () { d.down = null; d.up = null; }, "سرعة كاملة لـ" + d.name); };
      });
    }
    if (tab === "devices") {
      var sel = n.devices.filter(function (d) { return d.id === selectedDeviceId; })[0];
      if (sel) { renderDeviceDetail(body, n, sel); return; }
      var nowD = new Date();
      function deviceCard(d) {
        var st = displayedDeviceState(d, nowD);
        return '<div data-device-card class="card' + (state.demo ? ' demo-card' : '') + '"><h3>' + (state.demo ? 'تجريبي — ' : '') +
          esc(d.label || d.name) + ' <span class="badge' + (st.on ? "" : " off") + '">' + esc(st.label) + "</span></h3>" +
          "<p>النوع: " + esc(d.type || "--") + " — الشبكة: " + esc(d.ssid || "--") +
          "<br>IP: " + esc(d.ip || "--") + " — MAC: <span dir='ltr'>" + esc(d.mac || "--") + "</span>" +
          "<br>المجموعة: " + esc(d.group || "--") + " — المالك: " + esc(d.owner || "--") +
          "<br>آخر ظهور: " + esc(d.lastSeen || "--") +
          "<br>السرعة: تنزيل " + (d.down == null ? "كاملة" : d.down + " Mbps") + " / رفع " +
          (d.up == null ? "كاملة" : d.up + " Mbps") + " — الأولوية " + esc(d.priority || "--") + "</p>" +
          '<button class="btn" data-manage="' + esc(d.id) + '">إدارة هذا الجهاز مستقلًا</button></div>';
      }
      var active = n.devices.filter(function (d) { return displayedDeviceState(d, nowD).on; });
      var idle = n.devices.filter(function (d) { return !displayedDeviceState(d, nowD).on; });
      body.innerHTML = '<div class="card"><h3>إدارة الأجهزة — لكل جهاز إعداداته المستقلة</h3>' +
        "<p>تسمية ومجموعة ومالك وحد سرعة وأولوية وجدول أوقات اتصال وقوائم مواقع خاصة واستثناء مؤقت وعودة للإعدادات العامة وسجل تغييرات — دون حظر أي جهاز إطلاقًا.</p>" +
        (state.demo ? '<div class="notice warn"><strong>أجهزة تجريبية موسومة</strong> للتجربة فقط وليست أجهزة منزلك.</div>'
          : (n.devices.length ? "" : '<div class="notice">لا أجهزة حقيقية بعد — اتصل بالمودم ثم حدّث الأجهزة من الوسيط، ولن نعرض أجهزة تجريبية مكان أجهزتك.</div>') +
            '<p><button class="btn" id="refreshDevices">تحديث الأجهزة من الوسيط</button></p><div id="refreshDevicesStatus" aria-live="polite"></div>') +
        "</div>" +
        '<div class="row"><div><label for="deviceSearch">ابحث عن جهاز</label>'+
        '<input id="deviceSearch" placeholder="الاسم أو IP أو MAC أو المجموعة"></div>'+
        (!state.demo?'<button class="btn ghost" id="deviceExport" type="button">تصدير قائمة الأجهزة CSV</button>':"")+'</div>'+
        "<h3>" + (state.demo?"تعمل الآن":"ظاهرة في آخر قراءة") + " (" + active.length + ")</h3>" +
        (active.length ? '<div class="grid">' + active.map(deviceCard).join("") + "</div>" : '<div class="notice">لا أجهزة تعمل الآن.</div>') +
        "<h3>" + (state.demo?"ساكنة":"لم تظهر في آخر قراءة") + " (" + idle.length + ")</h3>" +
        (idle.length ? '<div class="grid">' + idle.map(deviceCard).join("") + "</div>" : '<div class="notice">لا أجهزة ساكنة.</div>');
      body.querySelectorAll("[data-manage]").forEach(function (b) {
        b.onclick = function () { selectedDeviceId = b.dataset.manage; renderTab("devices"); };
      });
      var search=$("#deviceSearch");
      if(search)search.oninput=function(){
        var q=search.value.trim().toLowerCase();
        body.querySelectorAll("[data-device-card]").forEach(function(card){card.hidden=!!q&&card.textContent.toLowerCase().indexOf(q)===-1;});
      };
      var exportDevices=$("#deviceExport");
      if(exportDevices)exportDevices.onclick=function(){
        if(!window.NetProInsights)return;
        var url=URL.createObjectURL(new Blob([window.NetProInsights.inventoryCsv(n.devices)],{type:"text/csv;charset=utf-8"}));
        var a=document.createElement("a");a.href=url;a.download="netpro-device-inventory.csv";a.click();
        setTimeout(function(){URL.revokeObjectURL(url);},2000);
      };
      var rd = $("#refreshDevices");
      if (rd) rd.onclick = function () {
        rd.disabled = true; rd.innerHTML = '<span class="spinner light"></span> جارٍ تشغيل الوسيط والاقتران ثم قراءة الأجهزة…';
        ensurePaired($("#refreshDevicesStatus")).then(function () {
          return agentGet("/api/devices");
        }).then(function (r) {
          if (!r.ok) throw new Error(r.error || "تعذر قراءة الأجهزة.");
          var known = {}, previous=n.devices.slice(), seen={};
          n.devices.forEach(function (d) { known[d.mac] = d; });
          n.devices = (r.devices || []).map(function (raw) {
            var fresh = C.deviceFromAgent(raw);
            seen[fresh.mac]=true;
            var old = known[fresh.mac] || store.get("deviceSettings", {})[fresh.mac];
            if (old) { fresh.label = old.label; fresh.group = old.group; fresh.owner = old.owner;
              fresh.type = old.type; fresh.down = old.down; fresh.up = old.up; fresh.priority = old.priority;
              fresh.schedule = old.schedule; fresh.sites = old.sites; fresh.history = old.history; }
            return fresh;
          });
          previous.forEach(function(d){
            if(!seen[d.mac]){d.online=false;n.devices.push(d);}
          });
          renderTab("devices");
          toast((r.devices||[]).length ? "ظهر في آخر قراءة: " + r.devices.length + " جهازًا."
                                 : "لم يجد الوسيط أجهزة في جدول الشبكة بعد؛ تأكد أن جهازك على شبكة المنزل ثم أعد التحديث.");
        }).catch(function (e) {
          rd.disabled = false; rd.textContent = "تحديث الأجهزة من الوسيط — إعادة المحاولة";
          toast("تعذر تحديث الأجهزة: " + e.message + " الخطوة التالية: " + modemFailureHint(e));
        });
      };
    }
    if (["services","guests","modes","alerts","reports","backup","coverage","supportSvc"].indexOf(tab) !== -1) { renderServices(body, tab === "services" ? null : tab); }
    if (tab === "diag") {
      body.innerHTML = '<div class="card"><h3>التشخيص</h3>' +
        '<label>عنوان للبنق</label><input id="pingHost" value="192.168.1.1" dir="ltr">' +
        '<p><button class="btn" id="pingBtn">بنق</button> <span id="pingOut">' + (n.diagnostics.pingMs == null ? "--" : n.diagnostics.pingMs + "ms") + "</span></p>" +
        "<p>البوابة: " + esc(n.diagnostics.gateway) + " — القيم الحقيقية تأتي من الوسيط المحلي؛ دون اقتران تظهر --.</p></div>";
      $("#pingBtn").onclick = function () {
        $("#pingOut").innerHTML = '<span class="spinner"></span> تشغيل الوسيط والاقتران ثم البنق…';
        ensurePaired($("#modemFlowStatus")).then(function () {
          return agentPost("/api/ping", { host: $("#pingHost").value });
        }).then(function (r) {
          $("#pingOut").textContent = r.ok ? r.avgMs + "ms" : r.error;
        }).catch(function (e) { $("#pingOut").textContent = "تعذر إكمال التسلسل: " + e.message; });
      };
    }
  }
  // ---- Firebase session restore ----
  if (Cloud && Cloud.ready) {
    loadPricing();
    Cloud.onAuth(function (u) {
      cloudUser = u;
      if (!u) { ownerSession = false; subscriberSession = false; updateAuthButton(); return; }
      if (Cloud.isOwner(u)) {
        ownerSession = !!u.emailVerified;
        updateAuthButton();
        if (visibleView().split("/")[0] === "owner") renderOwner();
        if (visibleView().split("/")[0] === "auth") renderAuth();
        return;
      }
      if (!state.account) loadCloudProfile(u).then(function () {
        updateAuthButton();
        var v = visibleView().split("/")[0];
        if (v === "auth") renderAuth();
        if (v === "login") renderLogin();
        if (v === "subscribe") renderAccount();
      }).catch(function () {});
    });
  }

  // ---- v3.16.0 vibrant service suite (H155 link proven; writes gated) ----
  function applyUnproven(action, payload, label, statusEl) {
    return ensurePaired(statusEl).then(function () {
      return agentPost("/api/apply", Object.assign({ action: action, confirmed: true }, payload || {}));
    }).then(function (r) {
      var msg = r.ok ? (r.message || "نُفذ وتُحقق منه.") :
        ((r.code === "capability_unproven" ? "قيد الإثبات: " : "") + (r.error || "تعذر التنفيذ."));
      if (statusEl) statusEl.innerHTML = '<div class="notice ' + (r.ok ? "" : "warn") + '">' + esc(msg) + "</div>";
      toast(msg); return r;
    }).catch(function (e) {
      var msg = "تعذر " + label + ": " + e.message + " الخطوة التالية: تأكد أن الوسيط يعمل والمودم مربوط ثم أعد المحاولة.";
      if (statusEl) statusEl.innerHTML = '<div class="notice err">' + esc(msg) + "</div>"; toast(msg);
    });
  }
  function deviceTypeGuess(name, mac) {
    var n = String(name || "").toLowerCase();
    if (/iphone|ipad|galaxy|pixel|huawei|phone|android/.test(n)) return "📱 جوال/لوحي";
    if (/tv|chromecast|apple-tv|shield/.test(n)) return "📺 تلفزيون";
    if (/laptop|pc|desktop|macbook|windows/.test(n)) return "💻 كمبيوتر";
    if (/printer|hp-|canon|epson/.test(n)) return "🖨️ طابعة";
    return "📡 جهاز شبكة";
  }
  function cleanNetworks(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (n) {
      if (!n || !n.ssid) return;
      var key = n.ssid + "|" + (n.guest ? "g" : "m");
      if (seen[key]) { var m = seen[key];
        (n.indexes || [n.index]).forEach(function (ix) { if (m.indexes.indexOf(ix) < 0) m.indexes.push(ix); });
        m.enabled = m.enabled || n.enabled; return; }
      var c = Object.assign({}, n, { indexes: (n.indexes || [n.index]).slice() });
      seen[key] = c; out.push(c); });
    return out;
  }
  function cleanDevices(list, gateway) {
    var seen = {};
    return (list || []).filter(function (d) {
      var ip = String(d.ip || ""), mac = String(d.mac || "").toUpperCase(), first = +ip.split(".")[0];
      if (!ip || !mac || seen[mac] || ip === gateway || first >= 224 || ip.slice(-4) === ".255"
          || mac === "FF:FF:FF:FF:FF:FF" || mac.indexOf("01:00:5E") === 0) return false;
      seen[mac] = 1; return true; });
  }
  function renderControlData(modem, devices) {
    var names = store.get("deviceNames", {}), blocked = store.get("blockedDevices", {});
    var nets = cleanNetworks(modem && modem.networks);
    $("#networksBox").innerHTML = nets.length ? '<div class="grid">' + nets.map(function (n, i) {
      return '<div class="card net-card"><h3>' + (n.guest ? "👥 شبكة ضيوف" : "📶 شبكة") + " " + esc(n.ssid || "--") + '</h3>' +
        '<p><span class="badge' + (n.enabled ? "" : " off") + '">' + (n.enabled ? "تعمل الآن" : "متوقفة") + "</span> " +
        (n.broadcast ? "ظاهرة" : "مخفية") + " — فهرس " + esc(n.index) + "</p>" +
        '<label>اسم الشبكة الجديد</label><input id="netSsid' + i + '" value="' + esc(n.ssid || "") + '">' +
        '<label>رقم الاتصال الجديد (كلمة مرور الواي فاي)</label><div class="pw"><input id="netPass' + i + '" type="password" autocomplete="new-password" placeholder="اتركه فارغًا إن لم تغيّره"><button type="button" data-eye="netPass' + i + '" aria-label="إظهار كلمة المرور">👁</button></div>' +
        '<p><button class="btn" type="button" data-net-save="' + i + '">حفظ الاسم ورقم الاتصال</button> ' +
        '<button class="btn ghost" type="button" data-net-undo="' + i + '">العودة للاسم السابق</button></p>' +
        '<div id="netStatus' + i + '" aria-live="polite"></div></div>';
    }).join("") + "</div>" : '<div class="notice warn">المودم مربوط لكن لم تُقرأ شبكات بعد؛ حدّث من جديد.</div>';
    document.querySelectorAll("[data-eye]").forEach(function (b) { b.onclick = function () {
      var inp = document.getElementById(b.dataset.eye); if (inp) inp.type = inp.type === "password" ? "text" : "password"; }; });
    document.querySelectorAll("[data-net-save]").forEach(function (b) { b.onclick = function () {
      var i = b.dataset.netSave, ssid = $("#netSsid" + i).value.trim(), pass = $("#netPass" + i).value;
      if (!ssid) { toast("أدخل اسم الشبكة الجديد أولًا."); return; }
      if (pass && pass.length < 8) { toast("رقم الاتصال يجب أن يكون 8 أحرف على الأقل."); return; }
      confirmAction("تحذير: تغيير شبكة الواي فاي", "سيتغير اسم الشبكة إلى «" + ssid + "»" + (pass ? " ورقم اتصالها" : "") + "، وقد تنقطع الأجهزة حتى تعيد الاتصال. الزر المعاكس يعيد الاسم السابق. متابعة؟", function () {
        applyUnproven(pass ? "network.update" : "wifi.rename", { index: nets[i].index, indexes: nets[i].indexes, ssid: ssid, password: pass }, "تغيير الشبكة", $("#netStatus" + i));
      }); }; });
    document.querySelectorAll("[data-net-undo]").forEach(function (b) { b.onclick = function () {
      confirmAction("العودة للاسم السابق", "إعادة اسم الشبكة إلى «" + nets[b.dataset.netUndo].ssid + "»؟", function () {
        applyUnproven("wifi.rename", { index: nets[b.dataset.netUndo].index, indexes: nets[b.dataset.netUndo].indexes, ssid: nets[b.dataset.netUndo].ssid }, "العودة للاسم السابق", $("#netStatus" + b.dataset.netUndo));
      }); }; });
    var devs = cleanDevices(devices, modem && modem.address);
    $("#controlDevicesBox").innerHTML = devs.length ? '<div class="grid">' + devs.map(function (d, i) {
      var mac = String(d.mac || ""), label = names[mac] || d.name || "--", isBlocked = !!blocked[mac];
      return '<div class="card dev-card"><h3>' + esc(label === "--" && d.vendor ? "جهاز " + d.vendor : label) + '</h3><p>' + esc(d.type || deviceTypeGuess(d.name, mac)) + (d.vendor ? " — " + esc(d.vendor) : "") +
        '<br>IP: ' + esc(d.ip || "--") + ' — MAC: <span dir="ltr">' + esc(mac || "--") + "</span>" +
        (isBlocked ? '<br><span class="badge off">محظور (محليًا بانتظار إثبات المودم)</span>' : "") + "</p>" +
        '<label>اسم سهل لهذا الجهاز</label><input id="devName' + i + '" value="' + esc(names[mac] || "") + '" placeholder="مثال: جوال حسين">' +
        '<p><button class="btn" type="button" data-dev-name="' + i + '">حفظ التسمية</button> ' +
        (isBlocked ? '<button class="btn" type="button" data-dev-unblock="' + i + '">فك الحظر</button>'
                   : '<button class="btn danger" type="button" data-dev-block="' + i + '">حظر الجهاز</button>') + "</p>" +
        '<div id="devStatus' + i + '" aria-live="polite"></div></div>';
    }).join("") + "</div>" : '<div class="notice">لم يجد الوسيط أجهزة في جدول الشبكة بعد؛ تأكد أن أجهزتك على شبكة المنزل ثم حدّث.</div>';
    document.querySelectorAll("[data-dev-name]").forEach(function (b) { b.onclick = function () {
      var d = devs[+b.dataset.devName], v = $("#devName" + b.dataset.devName).value.trim();
      if (!v) { toast("اكتب اسمًا للجهاز أولًا."); return; }
      names[d.mac] = v; store.set("deviceNames", names);
      toast("حُفظت تسمية الجهاز «" + v + "» على هذا الجهاز."); renderControlData(modem, devs); }; });
    document.querySelectorAll("[data-dev-block],[data-dev-unblock]").forEach(function (b) { b.onclick = function () {
      var i = +(b.dataset.devBlock || b.dataset.devUnblock), d = devs[i], un = b.hasAttribute("data-dev-unblock");
      var label = names[d.mac] || d.name || d.mac;
      confirmAction(un ? "تحذير: فك حظر جهاز" : "تحذير: حظر جهاز",
        (un ? "سيُسمح لجهاز «" : "سيُمنع جهاز «") + label + "» من الشبكة. الزر المعاكس " + (un ? "الحظر" : "فك الحظر") + " جاهز. متابعة؟", function () {
          applyUnproven(un ? "device.unblock" : "device.block", { mac: d.mac }, un ? "فك الحظر" : "الحظر", $("#devStatus" + i))
            .then(function (r) { if (r && r.ok) { if (un) delete blocked[d.mac]; else blocked[d.mac] = true;
              store.set("blockedDevices", blocked); renderControlData(modem, devs); } });
        }); }; });
  }
  function refreshControl() {
    var st = $("#controlStatus"); st.innerHTML = '<span class="spinner"></span> تحديث الشبكات والأجهزة الحقيقية…';
    return ensurePaired(st).then(function () {
      return Promise.all([agentPost("/api/modem/read", {}), agentGet("/api/devices")]);
    }).then(function (rs) {
      if (!rs[0].ok) throw new Error(rs[0].error || "اربط المودم أولًا من المعالج.");
      renderControlData(rs[0].modem, rs[1].devices || []);
      st.textContent = "✅ حُدّثت البيانات الحقيقية: " + cleanNetworks(rs[0].modem.networks).length + " شبكة، " + cleanDevices(rs[1].devices, rs[0].modem.address).length + " جهازًا.";
    }).catch(function (e) { st.innerHTML = '<span class="notice err">تعذر التحديث: ' + esc(e.message) + "</span>"; toast("تعذر تحديث الشبكات والأجهزة: " + e.message); });
  }
  function renderSchedules() {
    var list = store.get("wifiSchedules", []);
    $("#schedList").innerHTML = list.length ? list.map(function (s, i) {
      return '<div class="notice">⏸️ <strong>' + esc(s.label) + "</strong>: إيقاف الواي فاي من " + esc(s.from) + " إلى " + esc(s.to) +
        ' <button class="btn ghost" type="button" data-sched-del="' + i + '">حذف الفترة</button></div>'; }).join("")
      : '<div class="notice">لا فترات جدولة بعد — أضف أول فترة أعلاه.</div>';
    document.querySelectorAll("[data-sched-del]").forEach(function (b) { b.onclick = function () {
      confirmAction("حذف فترة جدولة", "حذف هذه الفترة من الجدولة المحلية؟", function () {
        list.splice(+b.dataset.schedDel, 1); store.set("wifiSchedules", list); renderSchedules(); toast("حُذفت الفترة."); }); }; });
  }
  function bindServiceSuite() {
    var suite = $("#controlSuite");
    var obs = new MutationObserver(function () {
      var sup = $("#view-support"); if (suite && sup) suite.classList.toggle("hidden", sup.classList.contains("hidden"));
    });
    var sup = $("#view-support"); if (sup) obs.observe(sup, { attributes: true, attributeFilter: ["class"] });
    if (suite && sup) suite.classList.toggle("hidden", sup.classList.contains("hidden"));
    var rc = $("#refreshControlBtn"); if (rc) rc.onclick = refreshControl;
    ["heroSpeedBtn", "hubSpeedBtn"].forEach(function (id) { var b = document.getElementById(id);
      if (b) b.onclick = function () { show("home"); var s = $("#homeSpeedBtn"); if (s) s.click(); }; });
    var add = $("#addSchedBtn"); if (add) add.onclick = function () {
      var label = $("#schedLabel").value.trim() || "فترة إيقاف", from = $("#schedFrom").value, to = $("#schedTo").value;
      if (!from || !to || from === to) { toast("حدد وقت بداية ونهاية مختلفين للفترة."); return; }
      var list = store.get("wifiSchedules", []); list.push({ label: label, from: from, to: to });
      store.set("wifiSchedules", list); renderSchedules();
      toast("أُضيفت فترة «" + label + "» محليًا؛ التطبيق على المودم بزر التطبيق."); };
    var ap = $("#applySchedBtn"); if (ap) ap.onclick = function () {
      var list = store.get("wifiSchedules", []);
      if (!list.length) { toast("أضف فترة جدولة واحدة على الأقل أولًا."); return; }
      confirmAction("تحذير: تطبيق جدولة الواي فاي", "ستُطبق " + list.length + " فترة إيقاف يوميًا على الواي فاي. زر «إلغاء الجدولة» هو المعاكس. متابعة؟", function () {
        applyUnproven("wifi.schedule.multi", { periods: list }, "تطبيق الجدولة", $("#schedStatus")); }); };
    var cl = $("#clearSchedBtn"); if (cl) cl.onclick = function () {
      confirmAction("إلغاء الجدولة", "إلغاء كل فترات إيقاف الواي فاي والعودة للتشغيل الدائم؟", function () {
        applyUnproven("wifi.schedule.multi", { periods: [] }, "إلغاء الجدولة", $("#schedStatus")).then(function (r) {
          if (r && r.ok) { store.set("wifiSchedules", []); renderSchedules(); } }); }); };
    renderSchedules();
    // Daily network tip (deterministic by Riyadh date)
    var tips = ["ضع المودم في مكان مرتفع ومفتوح بعيدًا عن الجدران السميكة لتحسين التغطية.",
      "غيّر كلمة مرور الواي فاي دوريًا ولا تشاركها إلا عبر شبكة الضيوف.",
      "أعد تشغيل المودم مرة أسبوعيًا في وقت لا تحتاج فيه الإنترنت.",
      "قرّب الأجهزة المهمة من المودم أو صلها بسلك لثبات أعلى.",
      "سمِّ أجهزتك في NetPro لتعرف أي جهاز يستهلك شبكتك بسرعة.",
      "فعّل شبكة الضيوف لزوارك وأوقفها بعد مغادرتهم.",
      "جدول إيقاف الواي فاي وقت المذاكرة والنوم لراحة الأسرة."];
    var day = Math.floor(Date.now() / 86400000);
    var tip = $("#dailyTip"); if (tip) tip.textContent = tips[day % tips.length];
    var td = $("#dailyTipDate"); if (td) td.textContent = new Intl.DateTimeFormat("ar-SA", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long" }).format(new Date());
    // Arabic tech news (Google News Arabic RSS via rss2json; sourced, honest empty state)
    var news = $("#techNews");
    if (news) {
      var rss = "https://news.google.com/rss/search?q=" + encodeURIComponent('"تقنية المعلومات" OR "ذكاء اصطناعي" OR "أمن سيبراني" OR "شبكات اتصالات"') + "&hl=ar&gl=SA&ceid=SA:ar";
      fetch("https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(rss))
        .then(function (r) { if (!r.ok) throw new Error("news"); return r.json(); })
        .then(function (j) {
          var items = (j.items || []).filter(function (h) { return h.title && /[\u0600-\u06FF]/.test(h.title); }).slice(0, 5);
          news.innerHTML = items.length ? "<ul>" + items.map(function (h) {
            var parts = String(h.title).split(" - "), source = parts.length > 1 ? parts.pop() : "أخبار Google", title = parts.join(" - ");
            return '<li><a href="' + esc(h.link || "#") + '" target="_blank" rel="noopener">' + esc(title) + "</a> <small>— " + esc(source) + "</small></li>"; }).join("") + "</ul>"
            : "<p>لا أخبار عربية متاحة الآن من المصدر.</p>"; })
        .catch(function () { news.innerHTML = "<p>تعذر جلب الأخبار العربية الآن؛ تحقق من الإنترنت وحدّث الصفحة. لا نعرض أخبارًا وهمية.</p>"; });
    }
    // Home conversions + fun tech (local, real calculations)
    var convOut = $("#convOut");
    function convCalc() { var mbps = +($("#convMbps") || {}).value || 0, gb = +($("#convGb") || {}).value || 0;
      if (!convOut) return;
      convOut.textContent = mbps > 0 ? ("سرعتك تعادل " + (mbps / 8).toFixed(1) + " MB/s، وتنزيل " + gb + " GB يستغرق نحو " +
        Math.max(1, Math.round(gb * 8000 / mbps / 60)) + " دقيقة بسرعة ثابتة.") : "أدخل سرعة أكبر من صفر."; }
    ["convMbps", "convGb"].forEach(function (id) { var el = document.getElementById(id); if (el) el.oninput = convCalc; });
    convCalc();
    var facts = ["أول موقع إلكتروني في العالم ما زال يعمل منذ 1991.", "إشارة الواي فاي تضعف عبر الماء، وجسم الإنسان معظمه ماء!",
      "كلمة مرور من 4 كلمات عشوائية أقوى غالبًا من رموز قصيرة معقدة.", "شبكة 5GHz أسرع لكن مداها أقصر من 2.4GHz.",
      "أعد تشغيل المودم يمسح أخطاء مؤقتة كثيرة في دقيقة واحدة."];
    var ff = $("#funFactBtn"); if (ff) ff.onclick = function () {
      $("#funFact").textContent = facts[Math.floor(Math.random() * facts.length)]; };
    var pg = $("#passGenBtn"); if (pg) pg.onclick = function () {
      var chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%", out = "", buf = new Uint32Array(16);
      crypto.getRandomValues(buf); buf.forEach(function (n) { out += chars[n % chars.length]; });
      $("#passGenOut").textContent = out; toast("وُلدت كلمة مرور محليًا على جهازك؛ انسخها واحفظها في مدير كلمات مرور."); };
    // Podcast latest episode play button
    var audio = null, ep = null, pBtn = $("#podcastBtn");
    fetch("https://halshuhib.github.io/netguard-pro/podcast/latest.json", { cache: "no-cache" }).then(function (r) { return r.json(); })
      .then(function (j) { ep = j; var t = $("#podcastTitle");
        if (t) t.textContent = j.title || "أحدث حلقة تك الخليج"; })
      .catch(function () { var t = $("#podcastTitle"); if (t) t.textContent = "تعذر جلب أحدث حلقة الآن"; });
    if (pBtn) pBtn.onclick = function () {
      hideActionStatus(); pBtn.disabled = false; pBtn.removeAttribute("aria-busy");
      if (!ep || !(ep.audioUrl || ep.url || ep.spotifyUrl)) { toast("أحدث حلقة لم تُجلب بعد؛ انتظر لحظات أو حدّث الصفحة."); return; }
      if (audio && !audio.paused) { audio.pause(); pBtn.textContent = "▶"; return; }
      if (!audio && ep.audioUrl) { audio = new Audio(ep.audioUrl);
        audio.ontimeupdate = function () { var el = $("#podcastTime");
          if (el) el.textContent = Math.floor(audio.currentTime / 60) + ":" + String(Math.floor(audio.currentTime % 60)).padStart(2, "0"); };
        audio.onended = function () { pBtn.textContent = "▶"; };
        audio.onplaying = function () { hideActionStatus(); pBtn.disabled = false;
          pBtn.removeAttribute("aria-busy"); pBtn.textContent = "⏸"; }; }
      if (audio) { audio.play().then(function () { pBtn.textContent = "⏸"; })
        .catch(function () { window.open(ep.spotifyUrl || ep.url, "_blank"); }); }
      else window.open(ep.spotifyUrl || ep.url, "_blank");
    };
  }
  bindServiceSuite();

  // ---- PWA install + service worker ----
  var deferredInstall = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); deferredInstall = e;
    var b = $("#mobileInstallBtn"); if (b) b.classList.remove("hidden");
  });
  var mobileInstallBtn = $("#mobileInstallBtn");
  if (mobileInstallBtn) mobileInstallBtn.onclick = function () {
    if (!deferredInstall) { toast("التثبيت غير متاح الآن من هذا المتصفح؛ من قائمة المتصفح اختر «إضافة إلى الشاشة الرئيسية»."); return; }
    deferredInstall.prompt();
    deferredInstall.userChoice.then(function (r) {
      toast(r && r.outcome === "accepted" ? "بدأ تثبيت NetPro على جوالك." : "أُلغي التثبيت؛ يمكنك المحاولة لاحقًا من نفس الزر.");
      deferredInstall = null; mobileInstallBtn.classList.add("hidden");
    });
  };
  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").then(function (reg) {
        reg.update();
        document.addEventListener("visibilitychange", function () {
          if (!document.hidden) reg.update();
        });
      }).catch(function () {});
      var swReloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", function () {
        if (swReloaded) return; swReloaded = true; location.reload();
      });
    });
  }
  // Read-only console bridge. Modem writes retain the existing entitlement and confirmation checks.
  window.NetProConsoleBridge = {
    status: function () {
      var a=state.agent, snap=a.modemConnected?a.modemSnapshot:null, h=homeSpeedHistory();
      return {originAllowed:agentOriginAllowed(),connected:!!a.modemConnected,paired:!!a.paired,health:a.health.kind,
        modem:snap,readAt:a.modemSnapshotAt||null,lastSpeed:h.length?h[h.length-1]:null};
    },
    connect: function(){if(!agentOriginAllowed()){var n=$("#originNotice");if(n)n.scrollIntoView({block:"start"});return;}show("support");},
    history: function(){return homeSpeedHistory().slice();},
    cloudStatus: function(){
      var u=Cloud&&Cloud.ready?Cloud.currentUser():null;
      var uid=u&&subscriberSession&&state.account&&state.account.uid===u.uid&&!ownerSession?u.uid:null;
      return {ready:!!(Cloud&&Cloud.ready),pricing:pricingConnection,uid:uid,
        email:uid?u.email:null,owner:!!ownerSession};
    },
    cloudLogin: function(){openAuthModal("login");},
    cloudLoad: function(){
      var uid=this.cloudStatus().uid;
      if(!uid)return Promise.reject(new Error("سجّل الدخول بحساب المشترك أولًا."));
      return Cloud.loadConsole(uid).then(function(d){
        if(!Cloud.consoleIdentity()||Cloud.consoleIdentity()!==uid)throw new Error("تغير الحساب أثناء القراءة.");
        return {uid:uid,data:d};
      });
    },
    cloudSave: function(profiles,revision){
      var uid=this.cloudStatus().uid;
      if(!uid)return Promise.reject(new Error("سجّل الدخول بحساب المشترك أولًا."));
      return Cloud.saveConsole(uid,window.NetProConsoleData.cleanProfiles(profiles),revision)
        .then(function(r){return {uid:uid,revision:r};});
    },
    qr: function(ssid,password){return C.qrMatrix(C.wifiQrPayload(ssid,password,"WPA"));},
    canReport: function(){return reportEntitlement().allowed;},
    plans: function(){show("plans");},
    planList: function(){return platformPlans().map(function(p){return {name:p.name,price:p.price,desc:p.desc};});},
    account: function(){show("subscribe");},
    speed: function(){
      var b=$("#homeSpeedBtn"); if(b&&!b.disabled)b.click();
    },
    readDevices: function(){
      return ensurePaired($("#ncStatus")).then(function(){return agentGet("/api/devices");})
        .then(function(r){if(!r.ok)throw new Error(r.error||"تعذر قراءة الأجهزة");return r.devices||[];});
    },
    readWifi: function(){
      if(!state.agent.paired||!state.agent.modemConnected)return Promise.reject(new Error("اربط المودم أولًا."));
      return agentGet("/api/modem/read").then(function(r){
        if(!r.ok)throw new Error(r.error||"تعذر قراءة المودم");
        state.agent.modemSnapshot=r.modem;state.agent.modemSnapshotAt=Date.now();return r.modem;
      });
    },
    wifiRename: function(index,ssid){
      var a=state.agent,snap=a.modemSnapshot;
      if((state.systemUser&&!canWrite())||!a.paired||!a.modemConnected||!snap||!snap.capabilities||!snap.capabilities.wifiRename)
        return Promise.reject(new Error("اربط مودم H155 بوسيط NetPro 3.18 أو أحدث بصلاحية الإدارة."));
      return agentPost("/api/apply",{action:"wifi.rename",confirmed:true,index:String(index),ssid:ssid},30000)
        .then(function(r){if(!r.ok)throw new Error(r.error||"تعذر تغيير الاسم");});
    },
    guest: function(enabled){
      var allowed=C.canUseService({isOwner:!!ownerSession,subscription:state.account,plan:currentPlanObj(),
        trialServices:trialConfig().services,serviceId:"guests",
        maintenance:(platformSettings().maintenanceServices||[]).indexOf("guests")!==-1}).allowed;
      if((state.systemUser&&!canWrite())||(!allowed&&subscriberSession))return Promise.reject(new Error("يتطلب التحكم صلاحية مناسبة واشتراكًا يشمل الضيوف."));
      var snap=state.agent.modemSnapshot;
      if(!state.agent.modemConnected||!snap||!/H155/i.test(String(snap.model||"")))
        return Promise.reject(new Error("التحكم مثبت حاليًا لمودم H155 فقط."));
      return agentPost("/api/apply",{action:"guest.update",confirmed:true,enabled:enabled},30000)
        .then(function(r){if(!r.ok)throw new Error(r.error||"تعذر التغيير");return r;});
    },
    report: function(days){
      if(!reportEntitlement().allowed)return null;
      return agentGet("/api/dashboard").then(function(r){
        if(!r.ok)throw new Error(r.error||"تعذر قراءة السجل");
        return window.NetProInsights.report(r.speedHistory||[],r.alerts||[],days,Date.now());
      });
    }
  };
  var initialView = (location.hash || "").replace("#", "");
  show(VIEWS.indexOf(initialView) !== -1 ? initialView : "home");
})();
