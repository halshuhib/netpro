// NetPro v2 core: pure logic shared by UI and tests. No fake execution here.
(function (root) {
  "use strict";
  var VERSION = "3.23.1";

  // Saudi modem database (owner-supplied list, sanitized 2026-12-20):
  // login shape + gateways + family + honest adapter state only.  No default
  // password and no super-admin account is stored anywhere; the client types
  // their own current modem password.  Auto-detection is the main path and
  // manual selection is only a fallback when detection is inconclusive.
  var MODEM_REGISTRY_VERSION = "2026-12-20.1";
  var MODEM_FAMILIES = {
    "huawei-hilink-5g": { label: "Huawei/Brovi HiLink 5G", authType: "password-only", adapter: "implemented",
      implementedServices: ["login", "read"],
      note: "دخول بكلمة المرور فقط عبر HiLink؛ تشغيل/إيقاف الضيوف مهيأ لطرازات H155 فقط وقيد الإثبات حيًا." },
    "huawei-ont-ftth": { label: "Huawei ONT ألياف", authType: "username-password", adapter: "implemented",
      implementedServices: ["login", "read"],
      note: "دخول باسم مستخدم وكلمة مرور العميل؛ القراءة أساسية والكتابة قيد الإثبات حيًا." },
    "zte-cpe-ont": { label: "ZTE CPE/ONT", authType: null, adapter: "implemented",
      implementedServices: ["login", "read"],
      note: "دخول ZTE عبر goform؛ الحقول حسب نوع الجهاز في القاعدة، والكتابة قيد الإثبات حيًا." },
    "nokia-ont-ftth": { label: "Nokia/Alcatel ONT ألياف", authType: "username-password", adapter: "fingerprint",
      implementedServices: ["detect"],
      note: "مدرج للكشف والتعرف؛ محوّل الدخول لم يُبنَ بعد فلا ندّعي التحكم." },
    "tplink-archer-5g": { label: "TP-Link Archer/Deco 5G", authType: "password-only", adapter: "fingerprint",
      implementedServices: ["detect"],
      note: "مدرج للكشف والتعرف؛ دخوله المشفر لم يُبنَ بعد فلا ندّعي التحكم." },
    "generic-web-ui": { label: "واجهة ويب عامة", authType: "username-password", adapter: "fingerprint",
      implementedServices: ["detect"],
      note: "مدرج للكشف والتعرف؛ محوّل الدخول لم يُبنَ بعد فلا ندّعي التحكم." }
  };
  var MODEM_ROWS = [
    ["stc_huawei_hg8245q", ["STC","Mobily"], "FTTH_ONT", "Huawei", ["HG8245Q","HG8245W5","HG8245H5"], "huawei-ont-ftth", ["192.168.100.1","192.168.1.1"], "username-password", "admin"],
    ["stc_huawei_hg8145x6", ["STC","Mobily","Zain","Salam"], "FTTH_ONT_WIFI6", "Huawei", ["OptiXstar HG8145X6","OptiXstar EG8145X6","OptiXstar LG8245X6-10"], "huawei-ont-ftth", ["192.168.100.1","192.168.1.1"], "username-password", "user"],
    ["stc_nokia_ont", ["STC","Salam","Dawiyat"], "FTTH_ONT", "Nokia", ["G-240W-C","G-2425G-A","G-140W-F","G-2426G-A"], "nokia-ont-ftth", ["192.168.1.254","192.168.1.1"], "username-password", "AdminGPON"],
    ["stc_alcatel_ont", ["STC"], "FTTH_ONT", "Alcatel-Lucent", ["I-240W-A","I-240W-Q"], "nokia-ont-ftth", ["192.168.1.254"], "username-password", "admin"],
    ["mobily_zte_ont", ["Mobily","Dawiyat"], "FTTH_ONT", "ZTE", ["ZXHN F660","ZXHN F670L","ZXHN F680"], "zte-cpe-ont", ["192.168.1.1"], "username-password", "admin"],
    ["mobily_calix_ont", ["Mobily"], "FTTH_ONT", "Calix", ["GigaCenter 844G-1","GigaCenter 844E-1"], "generic-web-ui", ["192.168.1.1"], "username-password", "admin"],
    ["ksa_huawei_brovi_5g_cpe", ["STC","Zain","Mobily","Salam","Unlocked"], "5G_CPE", "Huawei / Brovi", ["5G CPE Pro (H112-370)","5G CPE Pro 2 (H122-373)","5G CPE Pro 3 (H138-380)","5G CPE 5 (H155-381)","5G CPE 5 Ultra (H158-381)"], "huawei-hilink-5g", ["192.168.8.1"], "password-only", null],
    ["ksa_zte_5g_cpe", ["STC","Mobily","Zain","Salam","Unlocked"], "5G_CPE", "ZTE", ["MC801A","MC801A1","MC8020","MC888","MC888 Pro","MC888 Ultra"], "zte-cpe-ont", ["192.168.0.1","192.168.1.1"], "password-only", null],
    ["zain_oppo_5g_cpe", ["Zain","Unlocked"], "5G_CPE", "OPPO", ["5G CPE T1a","5G CPE T2"], "generic-web-ui", ["192.168.1.1","192.168.8.1"], "username-password", "admin"],
    ["mobily_fiberhome_5g_cpe", ["Mobily"], "5G_CPE", "FiberHome", ["5G CPE LG6121F"], "generic-web-ui", ["192.168.8.1","192.168.1.1"], "username-password", "admin"],
    ["unlocked_tplink_5g_cpe", ["Unlocked"], "5G_CPE", "TP-Link", ["Archer NX200","Archer NX600","Deco X50-5G"], "tplink-archer-5g", ["192.168.1.1","192.168.68.1"], "password-only", null],
    ["ksa_zte_5g_mifi", ["STC","Zain","Mobily","Unlocked"], "5G_MIFI_PORTABLE", "ZTE", ["MU5001A","U30 Pro","U60 Pro (MU5250)"], "zte-cpe-ont", ["192.168.0.1"], "password-only", null]
  ];
  var MODEM_DATABASE = MODEM_ROWS.map(function (r) {
    var fam = MODEM_FAMILIES[r[5]];
    return { id: r[0], isp: r[1], category: r[2], manufacturer: r[3], models: r[4],
      familyId: r[5], gateways: r[6], authType: r[7], usernameHint: r[8],
      passwordHint: "كلمة مرور المودم الحالية التي غيّرتها أو المطبوعة على ملصقه؛ تدخلها أنت ولا تُحفظ في القاعدة.",
      adapter: fam.adapter, implementedServices: fam.implementedServices.slice(), provenServices: [] };
  });
  var MODEM_LEGACY = { "huawei-h155": ["ksa_huawei_brovi_5g_cpe", "5G CPE 5 (H155-381)"],
    "huawei-lg8245x6": ["stc_huawei_hg8145x6", "OptiXstar LG8245X6-10"],
    "huawei-hg8245": ["stc_huawei_hg8245q", "HG8245Q"],
    "nokia-g240": ["stc_nokia_ont", "G-240W-C"] };
  function modemEntry(id) {
    for (var i = 0; i < MODEM_DATABASE.length; i++) if (MODEM_DATABASE[i].id === id) return MODEM_DATABASE[i];
    return null;
  }
  function resolveModem(selection, modelName) {
    var sel = String(selection || "").trim(), entry = null, model = modelName || "";
    if (sel.indexOf("::") !== -1) { var parts = sel.split("::"); entry = modemEntry(parts[0]); model = model || parts.slice(1).join("::"); }
    else if (MODEM_LEGACY[sel]) { entry = modemEntry(MODEM_LEGACY[sel][0]); model = model || MODEM_LEGACY[sel][1]; }
    else entry = modemEntry(sel);
    if (!entry) return null;
    return { entry: entry, family: MODEM_FAMILIES[entry.familyId], modelName: model || entry.models[0] };
  }
  // Dynamic login fields per detected/selected modem: password-only modems
  // never show a username field; username modems prefill only the editable
  // non-secret hint.  The password field is always empty for the client.
  function modemLoginFields(selection, modelName) {
    var r = resolveModem(selection, modelName);
    if (!r) return { known: false, fields: ["address", "password"], authType: "password-only" };
    var fields = ["address"];
    if (r.entry.authType === "username-password") fields.push("username");
    fields.push("password");
    return { known: true, entry: r.entry, family: r.family, modelName: r.modelName,
      authType: r.entry.authType, fields: fields, gateways: r.entry.gateways.slice(),
      usernameHint: r.entry.usernameHint, passwordHint: r.entry.passwordHint,
      adapter: r.entry.adapter, implementedServices: r.entry.implementedServices.slice(),
      provenServices: [] };
  }
  var CAPABILITIES = [];
  MODEM_DATABASE.forEach(function (e) {
    e.models.forEach(function (model) {
      CAPABILITIES.push({ id: e.id + "::" + model, entryId: e.id, modelName: model,
        brand: e.manufacturer, model: model, familyId: e.familyId, authType: e.authType,
        gateways: e.gateways.slice(), adapter: e.adapter,
        read: e.adapter === "implemented" ? "known" : "detect-only",
        wifiWrite: "unknown", schedule: "unknown", qos: "unknown", dns: "unknown",
        note: MODEM_FAMILIES[e.familyId].note });
    });
  });
  CAPABILITIES.push({ id: "other", entryId: null, modelName: "طراز غير مدرج", brand: "أخرى",
    model: "طراز غير مدرج", familyId: null, authType: "username-password", gateways: ["192.168.1.1"],
    adapter: "fingerprint", read: "unknown", wifiWrite: "unknown", schedule: "unknown",
    qos: "unknown", dns: "unknown",
    note: "غير مدرج بعد؛ الكشف التلقائي أولًا، ثم اطلب تطويره بموافقتك دون كلمة مرور." });

  function supportVerdict(capId, modelName) {
    if (capId === "auto") return { level: "auto", canSubscribe: true, cap: null,
      label: "الكشف التلقائي هو الأساسي: سيتعرف النظام على مودمك وعائلته وحقول دخوله دون كلمة مرور، والاختيار اليدوي احتياطي عند تعذر الكشف." };
    var r = resolveModem(capId, modelName);
    if (!r) {
      if (capId === "other") return { level: "unknown", label: "طراز غير مدرج بعد", canSubscribe: false,
        cap: CAPABILITIES[CAPABILITIES.length - 1] };
      return { level: "unknown", label: "تعذر التعرّف على الطراز", canSubscribe: false, cap: null };
    }
    var cap = null;
    for (var i = 0; i < CAPABILITIES.length; i++)
      if (CAPABILITIES[i].entryId === r.entry.id && CAPABILITIES[i].modelName === r.modelName) cap = CAPABILITIES[i];
    cap = cap || { id: r.entry.id + "::" + r.modelName, entryId: r.entry.id, modelName: r.modelName,
      brand: r.entry.manufacturer, model: r.modelName, familyId: r.entry.familyId,
      authType: r.entry.authType, gateways: r.entry.gateways.slice(), adapter: r.entry.adapter,
      note: r.family.note };
    if (r.entry.adapter === "implemented")
      return { level: "partial", canSubscribe: true, cap: cap,
        label: "مدرج في قاعدة المودمات السعودية: الدخول والقراءة مهيآن حسب نوعه، والتحكم بالكتابة قيد الإثبات حيًا" };
    return { level: "detect-only", canSubscribe: false, cap: cap,
      label: "مدرج ومعروف للكشف، لكن محوّل دخوله لم يُبنَ بعد؛ الخدمات المجانية تعمل ولا ندّعي التحكم" };
  }

  var DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

  function toMinutes(hhmm) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }

  // schedule: {enabled, days:[0..6], on:"06:00", off:"23:00", overrideUntil: epochMs|null}
  function wifiStateAt(schedule, date) {
    if (!schedule || !schedule.enabled) return { on: true, reason: "always", next: null };
    var now = date.getTime();
    if (schedule.overrideUntil && now < schedule.overrideUntil)
      return { on: true, reason: "override", next: new Date(schedule.overrideUntil) };
    var on = toMinutes(schedule.on), off = toMinutes(schedule.off);
    if (on === null || off === null || on === off) return { on: true, reason: "invalid", next: null };
    var mins = date.getHours() * 60 + date.getMinutes();
    var todayActive = schedule.days.indexOf(date.getDay()) !== -1;
    var isOn;
    if (on < off) isOn = todayActive && mins >= on && mins < off;
    else { // overnight window
      var yDay = (date.getDay() + 6) % 7;
      isOn = (todayActive && mins >= on) || (schedule.days.indexOf(yDay) !== -1 && mins < off);
    }
    // next transition within 8 days
    for (var d = 0; d < 8; d++) {
      var base = new Date(date.getFullYear(), date.getMonth(), date.getDate() + d);
      if (schedule.days.indexOf(base.getDay()) === -1) continue;
      var tOn = new Date(base); tOn.setHours(Math.floor(on / 60), on % 60, 0, 0);
      var tOff = new Date(base); tOff.setHours(Math.floor(off / 60), off % 60, 0, 0);
      if (off <= on) tOff.setDate(tOff.getDate() + 1);
      var cands = isOn ? [tOff] : [tOn];
      for (var c = 0; c < cands.length; c++) if (cands[c].getTime() > now) return { on: isOn, reason: "schedule", next: cands[c] };
    }
    return { on: isOn, reason: "schedule", next: null };
  }

  function normalizeSaudiMobile(input) {
    var s = String(input || "").replace(/[٠-٩]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); }).replace(/[\s-]/g, "");
    var m = /^(?:\+966|00966|966|0)?(5\d{8})$/.exec(s);
    return m ? "+966" + m[1] : null;
  }

  function validDomain(d) {
    return /^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i.test(String(d || "").trim());
  }

  function trialState(startedAt, now) {
    if (!startedAt) return { active: false, daysLeft: 0 };
    var end = startedAt + 14 * 24 * 3600 * 1000;
    var left = Math.ceil((end - now) / (24 * 3600 * 1000));
    return { active: now < end, daysLeft: Math.max(0, left), endsAt: end };
  }


  // Plan actions by role/state. Owner is never a subscriber; an active
  // subscriber may extend the same plan or upgrade to a higher one, never
  // re-subscribe to the current/lower plan; after expiry any plan is open.
  function planActionState(opts) {
    opts = opts || {};
    if (opts.isOwner) return { kind: "owner", currentPlanName: "Administrator",
      canSubscribe: false, canExtend: false, canUpgrade: false, canChooseAny: false };
    var expired = !!opts.expired || opts.status === "expired" || opts.status === "cancelled";
    if (expired || !opts.currentPlanId)
      return { kind: "choose", canSubscribe: true, canExtend: false, canUpgrade: false, canChooseAny: true };
    if (opts.status === "trial")
      return { kind: "trial", canSubscribe: true, canExtend: false, canUpgrade: true, canChooseAny: true };
    return { kind: "active", canSubscribe: false, canExtend: true, canUpgrade: true, canChooseAny: false };
  }
  function planActionFor(opts, plan, currentPlan) {
    var st = planActionState(opts);
    if (st.kind === "owner") return { action: "owner", label: "باقتك الحالية: Administrator", disabled: true };
    if (st.canChooseAny) return { action: "choose", label: "اختيار باقة " + plan.name, disabled: false };
    if (currentPlan && plan.id === currentPlan.id)
      return { action: "extend", label: "تمديد باقتي الحالية " + plan.name, disabled: false, current: true };
    if (currentPlan && (+plan.price || 0) > (+currentPlan.price || 0))
      return { action: "upgrade", label: "ترقية إلى " + plan.name, disabled: false };
    return { action: "unavailable", label: "غير متاحة أثناء اشتراكك الحالي", disabled: true };
  }

  function demoNetwork() {
    return {
      demo: true,
      modem: { model: "Huawei OptiXstar LG8245X6 (تجريبي)", address: "192.168.1.1", firmware: "--" },
      ssids: [
        { id: "s1", name: "Home-5G", band: "5GHz", channel: "36", clients: 6, schedule: { enabled: true, days: [0,1,2,3,4,5,6], on: "06:00", off: "23:30", overrideUntil: null } },
        { id: "s2", name: "Home-2.4G", band: "2.4GHz", channel: "6", clients: 4, schedule: { enabled: false, days: [0,1,2,3,4,5,6], on: "06:00", off: "23:00", overrideUntil: null } },
        { id: "s3", name: "Kids", band: "2.4GHz", channel: "11", clients: 3, schedule: { enabled: true, days: [0,1,2,3,4], on: "15:00", off: "21:00", overrideUntil: null } }
      ],
      extenders: [{ id: "e1", name: "موسّع الصالة (تجريبي)", clients: 2 }],
      general: { down: null, up: null, priority: "عادية",
        schedule: { enabled: false, days: [0,1,2,3,4,5,6], on: "06:00", off: "23:00", overrideUntil: null },
        sites: { block: [], allow: [] } },
      devices: [
        { id: "d1", name: "آيفون الأب", label: "آيفون الأب", mac: "AA:BB:CC:00:00:01", ip: "192.168.1.10", type: "جوال", ssid: "Home-5G", group: "الكبار", owner: "الأب", online: true, lastSeen: "الآن (تجريبي)", down: null, up: null, priority: "عالية",
          schedule: { enabled: false, days: [0,1,2,3,4,5,6], on: "06:00", off: "23:30", overrideUntil: null },
          sites: { block: [], allow: [] }, history: [{ at: "تجريبي", action: "أُنشئ الجهاز التجريبي" }] },
        { id: "d2", name: "تابلت الابن", label: "تابلت الابن", mac: "AA:BB:CC:00:00:02", ip: "192.168.1.11", type: "تابلت", ssid: "Kids", group: "الأبناء", owner: "الابن", online: true, lastSeen: "الآن (تجريبي)", down: 10, up: 2, priority: "عادية",
          schedule: { enabled: true, days: [0,1,2,3,4], on: "15:00", off: "21:00", overrideUntil: null },
          sites: { block: ["example-bad.com"], allow: ["school.edu.sa"] }, history: [{ at: "تجريبي", action: "جدولة أوقات اتصال الأبناء" }] },
        { id: "d3", name: "تلفاز الصالة", label: "تلفاز الصالة", mac: "AA:BB:CC:00:00:03", ip: "192.168.1.12", type: "تلفاز", ssid: "Home-5G", group: "المنزل", owner: "العائلة", online: false, lastSeen: "قبل ساعة (تجريبي)", down: null, up: null, priority: "عادية",
          schedule: { enabled: false, days: [0,1,2,3,4,5,6], on: "06:00", off: "23:00", overrideUntil: null },
          sites: { block: [], allow: [] }, history: [] }
      ],
      dns: { provider: "عائلي آمن", block: ["example-bad.com"], allow: ["school.edu.sa"] },
      diagnostics: { pingMs: 18, gateway: "192.168.1.1" },
      services: demoServices()
    };
  }

  // Real dashboard before modem data is proven: explicit empty state, never
  // demo SSIDs/devices dressed up as the customer's modem.
  function emptyNetwork() {
    return { demo: false,
      modem: { model: "--", address: "--", firmware: "--" },
      ssids: [], extenders: [], devices: [],
      general: defaultDeviceSettings(),
      dns: { provider: "--", block: [], allow: [] },
      diagnostics: { pingMs: null, gateway: "--" }, services: emptyServices() };
  }

  function defaultDeviceSettings() {
    return { down: null, up: null, priority: "عادية",
      schedule: { enabled: false, days: [0,1,2,3,4,5,6], on: "06:00", off: "23:00", overrideUntil: null },
      sites: { block: [], allow: [] } };
  }
  function deviceStateAt(device, date) {
    if (!device || !device.online) return { on: false, label: "ساكن", next: null };
    var st = wifiStateAt(device.schedule, date || new Date());
    return { on: st.on, label: st.on ? "يعمل الآن" : "ساكن (خارج أوقات الاتصال)", next: st.next, reason: st.reason };
  }
  function logDeviceChange(device, action, at) {
    if (!device) return device;
    device.history = device.history || [];
    device.history.unshift({ at: at || new Date().toISOString(), action: String(action || "") });
    device.history = device.history.slice(0, 50);
    return device;
  }
  function resetDeviceToGeneral(device, general, at) {
    var g = general || defaultDeviceSettings();
    device.down = g.down; device.up = g.up; device.priority = g.priority;
    device.schedule = JSON.parse(JSON.stringify(g.schedule));
    device.sites = JSON.parse(JSON.stringify(g.sites));
    return logDeviceChange(device, "عودة إلى الإعدادات العامة", at);
  }
  function deviceFromAgent(raw, at) {
    var mac = String((raw && raw.mac) || "--").toUpperCase();
    var d = { id: "mac-" + mac.replace(/[^A-Z0-9]/g, ""), name: (raw && raw.name && raw.name !== "--") ? raw.name : "جهاز " + mac.slice(-5),
      label: "", mac: mac, ip: (raw && raw.ip) || "--", type: "--", ssid: "--",
      group: "--", owner: "--", online: true, lastSeen: at || new Date().toISOString(),
      history: [] };
    var g = defaultDeviceSettings();
    d.down = g.down; d.up = g.up; d.priority = g.priority; d.schedule = g.schedule; d.sites = g.sites;
    return d;
  }

  var UNSUPPORTED_LABEL = "غير مدعوم حاليًا — سيتم إدراجه مستقبلًا";
  // Only technical fields may leave the device, and only with consent.
  var SUPPORT_FIELDS = ["brand", "model", "firmware", "provider", "connectionType", "capabilities"];
  function sanitizeSupportRequest(input) {
    var out = {};
    SUPPORT_FIELDS.forEach(function (f) {
      var v = input ? input[f] : null;
      if (f === "capabilities") out[f] = Array.isArray(v) ? v.slice(0, 20).map(function (x) { return String(x).slice(0, 80); }) : [];
      else out[f] = String(v == null ? "" : v).trim().slice(0, 120) || "--";
    });
    out.status = UNSUPPORTED_LABEL;
    return out;
  }
  function aggregateSupportRequests(list) {
    var map = {}, order = [];
    (list || []).forEach(function (r) {
      var clean = sanitizeSupportRequest(r);
      var key = (clean.brand + "|" + clean.model + "|" + clean.firmware).toLowerCase();
      if (!map[key]) { map[key] = { brand: clean.brand, model: clean.model, firmware: clean.firmware,
        provider: clean.provider, connectionType: clean.connectionType, capabilities: clean.capabilities,
        status: UNSUPPORTED_LABEL, count: 0, firstAt: r.at || null, lastAt: r.at || null }; order.push(key); }
      map[key].count += (r.count || 1);
      if (r.at && (!map[key].firstAt || r.at < map[key].firstAt)) map[key].firstAt = r.at;
      if (r.at && (!map[key].lastAt || r.at > map[key].lastAt)) map[key].lastAt = r.at;
    });
    return order.map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.count - a.count || String(a.firstAt).localeCompare(String(b.firstAt)); });
  }

  function compareVersion(a, b) {
    var pa = String(a || "0").split("."), pb = String(b || "0").split(".");
    for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
      var d = (parseInt(pa[i], 10) || 0) - (parseInt(pb[i], 10) || 0);
      if (d) return d < 0 ? -1 : 1;
    }
    return 0;
  }
  // Single classification for every agent-status surface. A responding
  // old agent is running, never "stopped", even if pairing is unavailable.
  function agentHealth(found, pageVersion) {
    if (!found || !found.status) return { kind: "stopped", running: false, old: false,
      version: null, paired: false, label: "الوسيط متوقف" };
    var v = found.status.version || null;
    var old = compareVersion(v, pageVersion || VERSION) < 0;
    return { kind: old ? "old" : "current", running: true, old: old, version: v,
      paired: !!found.status.paired,
      label: old ? "الوسيط يعمل لكنه إصدار قديم" : "الوسيط يعمل الآن" };
  }


  // ---- v2.7 services + dynamic dashboard (pure logic) ----
  var MODES = [
    { id:"kids-sleep", label:"نوم الأطفال", icon:"🌙", desc:"إيقاف شبكة الأبناء ليلًا وحظر مواقع غير مناسبة وسرعة هادئة.", ssidMatch:"Kids", schedule:{enabled:true,days:[0,1,2,3,4,5,6],on:"06:00",off:"21:00",overrideUntil:null}, down:10, up:2, block:["example-bad.com"] },
    { id:"study", label:"دراسة", icon:"📚", desc:"أولوية للتعليم ومواقع مسموحة وسرعة متوازنة للأبناء.", ssidMatch:"Kids", schedule:{enabled:true,days:[0,1,2,3,4],on:"15:00",off:"20:00",overrideUntil:null}, down:25, up:5, allow:["school.edu.sa"] },
    { id:"guests", label:"ضيوف", icon:"👋", desc:"شبكة ضيوف مؤقتة بسرعة محدودة وجدولة انتهاء.", ssidMatch:"Guest", schedule:{enabled:true,days:[0,1,2,3,4,5,6],on:"10:00",off:"23:00",overrideUntil:null}, down:20, up:5 },
    { id:"work", label:"عمل", icon:"💼", desc:"أولوية عالية لأجهزة العمل وسرعة كاملة.", ssidMatch:"Home-5G", schedule:{enabled:false,days:[0,1,2,3,4,5,6],on:"06:00",off:"23:00",overrideUntil:null}, down:null, up:null, priority:"عالية" },
    { id:"gaming", label:"ألعاب", icon:"🎮", desc:"أولوية قصوى لجهاز الألعاب وتقليل التنافس على السرعة.", ssidMatch:"Home-5G", schedule:{enabled:false,days:[0,1,2,3,4,5,6],on:"06:00",off:"23:00",overrideUntil:null}, down:null, up:null, priority:"عالية" }
  ];
  function emptyServices(){ return { mode:null, alerts:[], speedHistory:[], guest:{ssid:"",expiresAt:null,schedule:{enabled:false,days:[0,1,2,3,4,5,6],on:"10:00",off:"23:00",overrideUntil:null}},
    rebootSchedule:{enabled:false,day:5,time:"04:00"}, coverage:[], tickets:[], usage:[], temperatureC:null, signalDbm:null, internet:null }; }
  function demoServices(){
    var now=Date.now(), hist=[];
    for(var i=6;i>=0;i--) hist.push({at:new Date(now-i*86400000).toISOString(),down:82+i*7,up:24+i,ping:22-i,demo:true});
    return { mode:"study", demo:true,
      alerts:[{id:"demo-a1",at:new Date(now-3600000).toISOString(),kind:"new-device",level:"info",title:"جهاز جديد على الشبكة (تجريبي)",detail:"تابلت الابن انضم لشبكة Kids",read:false,demo:true},
              {id:"demo-a2",at:new Date(now-7200000).toISOString(),kind:"weak-signal",level:"warn",title:"ضعف إشارة (تجريبي)",detail:"موسّع الصالة عند -78 dBm",read:false,demo:true}],
      speedHistory:hist,
      guest:{ssid:"NetPro-Guest (تجريبي)",expiresAt:now+86400000,schedule:{enabled:true,days:[0,1,2,3,4,5,6],on:"10:00",off:"23:00",overrideUntil:null}},
      rebootSchedule:{enabled:true,day:5,time:"04:00"},
      coverage:[{room:"الصالة",signalDbm:-48,demo:true},{room:"المجلس",signalDbm:-61,demo:true},{room:"غرفة الأبناء",signalDbm:-74,demo:true},{room:"المطبخ",signalDbm:-82,demo:true}],
      tickets:[], temperatureC:46, signalDbm:-58, internet:true,
      usage:[{name:"آيفون الأب",gb:42,demo:true},{name:"تلفاز الصالة",gb:96,demo:true},{name:"تابلت الابن",gb:18,demo:true}] };
  }
  function applyMode(net, modeId){
    var mode=MODES.filter(function(m){return m.id===modeId;})[0]; if(!mode||!net) return null;
    net.services=net.services||emptyServices(); net.services.mode=mode.id;
    (net.ssids||[]).forEach(function(s){ if(s.name.indexOf(mode.ssidMatch)!==-1) s.schedule=JSON.parse(JSON.stringify(mode.schedule)); });
    (net.devices||[]).forEach(function(d){
      if(mode.id==="work"||mode.id==="gaming"){ if(d.group==="الكبار"||d.type==="جوال") d.priority="عالية"; }
      else if(d.group==="الأبناء"){ d.down=mode.down; d.up=mode.up; d.schedule=JSON.parse(JSON.stringify(mode.schedule)); }
    });
    if(mode.block) mode.block.forEach(function(x){ if(net.dns.block.indexOf(x)===-1) net.dns.block.push(x); });
    if(mode.allow) mode.allow.forEach(function(x){ if(net.dns.allow.indexOf(x)===-1) net.dns.allow.push(x); });
    return mode;
  }
  function evaluateAlerts(prev, cur, at){
    var out=[], when=at||new Date().toISOString(); prev=prev||{}; cur=cur||{};
    if(prev.internet===true && cur.internet===false) out.push({id:"outage-"+when,at:when,kind:"outage",level:"danger",title:"انقطع الإنترنت",detail:"لا رد من الإنترنت؛ جرّب مساعد الإصلاح.",read:false});
    if(prev.internet===false && cur.internet===true) out.push({id:"back-"+when,at:when,kind:"back",level:"info",title:"عاد الإنترنت",detail:"الاتصال يعمل الآن.",read:false});
    if(cur.signalDbm!=null && cur.signalDbm<=-75 && !(prev.signalDbm!=null&&prev.signalDbm<=-75))
      out.push({id:"weak-"+when,at:when,kind:"weak-signal",level:"warn",title:"ضعف إشارة الواي فاي",detail:"الإشارة "+cur.signalDbm+" dBm؛ قرّب الموسّع أو غيّر القناة.",read:false});
    var known={}; (prev.deviceMacs||[]).forEach(function(m){known[m]=1;});
    (cur.deviceMacs||[]).forEach(function(m){ if(prev.deviceMacs && !known[m])
      out.push({id:"new-"+m+"-"+when,at:when,kind:"new-device",level:"info",title:"جهاز جديد على الشبكة",detail:"MAC: "+m,read:false}); });
    if(cur.temperatureC!=null && cur.temperatureC>=70 && !(prev.temperatureC>=70))
      out.push({id:"hot-"+when,at:when,kind:"temperature",level:"warn",title:"حرارة المودم مرتفعة",detail:cur.temperatureC+"°C؛ تأكد من التهوية.",read:false});
    return out;
  }
  function recordSpeed(history, sample, cap){
    var h=(history||[]).slice(); if(!sample||!(sample.down>=0)) return h;
    h.push({at:sample.at||new Date().toISOString(),down:+sample.down,up:sample.up==null?null:+sample.up,ping:sample.ping==null?null:+sample.ping,demo:!!sample.demo});
    return h.slice(-(cap||90));
  }
  function weeklyReport(services, devices, now){
    services=services||emptyServices(); var end=now||Date.now(), start=end-7*86400000;
    var hist=(services.speedHistory||[]).filter(function(x){return new Date(x.at).getTime()>=start;});
    var alerts=(services.alerts||[]).filter(function(x){return new Date(x.at).getTime()>=start;});
    function avg(k){ var v=hist.map(function(x){return x[k];}).filter(function(x){return x!=null;});
      return v.length?Math.round(v.reduce(function(a,b){return a+b;},0)/v.length*10)/10:null; }
    var byHour={}; hist.forEach(function(x){var hr=new Date(x.at).getHours();byHour[hr]=(byHour[hr]||0)+1;});
    var peak=null; Object.keys(byHour).forEach(function(h){ if(peak===null||byHour[h]>byHour[peak]) peak=+h; });
    var usage=(services.usage||[]).slice().sort(function(a,b){return b.gb-a.gb;});
    return {from:new Date(start).toISOString(),to:new Date(end).toISOString(),samples:hist.length,
      avgDown:avg("down"),avgUp:avg("up"),avgPing:avg("ping"),peakHour:peak,
      outages:alerts.filter(function(a){return a.kind==="outage";}).length,
      newDevices:alerts.filter(function(a){return a.kind==="new-device";}).length,
      topUsage:usage.slice(0,5), totalGb:usage.length?Math.round(usage.reduce(function(a,x){return a+x.gb;},0)*10)/10:null,
      devices:(devices||[]).length, demo:!!services.demo};
  }
  function sanitizeBackup(obj){
    var s=JSON.stringify(obj||{}), clean=JSON.parse(s);
    (function walk(o){ if(!o||typeof o!=="object")return;
      Object.keys(o).forEach(function(k){ if(/pass|token|secret|nonce/i.test(k)) delete o[k]; else walk(o[k]); }); })(clean);
    return clean;
  }
  function makeBackup(net, at){
    return sanitizeBackup({product:"NetPro",version:VERSION,at:at||new Date().toISOString(),demo:!!(net&&net.demo),
      modem:{model:net&&net.modem?net.modem.model:"--",address:net&&net.modem?net.modem.address:"--"},
      ssids:net?net.ssids:[],dns:net?net.dns:null,general:net?net.general:null,
      devices:(net&&net.devices||[]).map(function(d){return {mac:d.mac,label:d.label,group:d.group,owner:d.owner,down:d.down,up:d.up,priority:d.priority,schedule:d.schedule,sites:d.sites};}),
      services:net?net.services:null});
  }
  function restoreBackup(net, backup){
    if(!backup||backup.product!=="NetPro") throw new Error("ملف نسخة غير صالح لنت برو.");
    var clean=sanitizeBackup(backup);
    if(Array.isArray(clean.ssids)&&clean.ssids.length) net.ssids=clean.ssids;
    if(clean.dns) net.dns=clean.dns; if(clean.general) net.general=clean.general;
    if(clean.services) net.services=clean.services;
    (clean.devices||[]).forEach(function(bd){ var d=(net.devices||[]).filter(function(x){return x.mac===bd.mac;})[0];
      if(d) Object.assign(d,bd); });
    return net;
  }
  function wifiQrPayload(ssid,password,security){
    function escQr(v){return String(v||"").replace(/([\\;,:"])/g,"\\$1");}
    return "WIFI:T:"+(security||"WPA")+";S:"+escQr(ssid)+";P:"+escQr(password)+";;";
  }
  // QR encoder (byte mode, EC level M, versions 1-6, fixed mask 0 - valid QR).
  var QR_TABLE=[null,{total:26,ec:10,blocks:[16],align:[],rem:0},{total:44,ec:16,blocks:[28],align:[6,18],rem:7},
    {total:70,ec:26,blocks:[44],align:[6,22],rem:7},{total:100,ec:18,blocks:[32,32],align:[6,26],rem:7},
    {total:134,ec:24,blocks:[43,43],align:[6,30],rem:7},{total:172,ec:16,blocks:[27,27,27,27],align:[6,34],rem:7}];
  var GF_EXP=[],GF_LOG=[]; (function(){var x=1;for(var i=0;i<255;i++){GF_EXP[i]=x;GF_LOG[x]=i;x<<=1;if(x&256)x^=0x11d;}for(var j=255;j<512;j++)GF_EXP[j]=GF_EXP[j-255];})();
  function gfMul(a,b){return a&&b?GF_EXP[GF_LOG[a]+GF_LOG[b]]:0;}
  function rsGen(n){var p=[1];for(var i=0;i<n;i++){var q=[0];for(var j=0;j<p.length;j++){q[j]^=gfMul(p[j],GF_EXP[i]);q[j+1]=(q[j+1]||0)^p[j];}p=q;}return p;}
  function rsEc(data,n){var gen=rsGen(n),res=new Array(n).fill(0);
    data.forEach(function(b){var f=b^res.shift();res.push(0);for(var i=0;i<n;i++)res[i]^=gfMul(gen[i],f);});return res;}
  function qrMatrix(text){
    var bytes=[]; var utf=unescape(encodeURIComponent(String(text||"")));
    for(var i=0;i<utf.length;i++)bytes.push(utf.charCodeAt(i));
    var ver=0; for(var v=1;v<=6;v++){var cap=QR_TABLE[v].blocks.reduce(function(a,b){return a+b;},0);
      if(bytes.length+2<=cap){ver=v;break;}}
    if(!ver) throw new Error("بيانات QR طويلة؛ قصّر اسم شبكة الضيوف أو كلمة مرورها.");
    var T=QR_TABLE[ver], dataCap=T.blocks.reduce(function(a,b){return a+b;},0);
    var bits=[]; function put(val,len){for(var i=len-1;i>=0;i--)bits.push((val>>>i)&1);}
    put(4,4); put(bytes.length,8); bytes.forEach(function(b){put(b,8);});
    put(0,Math.min(4,dataCap*8-bits.length)); while(bits.length%8)bits.push(0);
    var data=[]; for(var i=0;i<bits.length;i+=8){var b=0;for(var j=0;j<8;j++)b=(b<<1)|bits[i+j];data.push(b);}
    var pads=[0xec,0x11],pi=0; while(data.length<dataCap)data.push(pads[pi++%2]);
    var blocks=[],ecs=[],off=0;
    T.blocks.forEach(function(len){var blk=data.slice(off,off+len);off+=len;blocks.push(blk);ecs.push(rsEc(blk,T.ec));});
    var cw=[]; var maxLen=Math.max.apply(null,T.blocks);
    for(var i=0;i<maxLen;i++)blocks.forEach(function(b){if(i<b.length)cw.push(b[i]);});
    for(var i=0;i<T.ec;i++)ecs.forEach(function(e){cw.push(e[i]);});
    var finalBits=[]; cw.forEach(function(b){put2(finalBits,b,8);});
    function put2(arr,val,len){for(var i=len-1;i>=0;i--)arr.push((val>>>i)&1);}
    for(var i=0;i<T.rem;i++)finalBits.push(0);
    var size=ver*4+17, m=[],fn=[];
    for(var y=0;y<size;y++){m.push(new Array(size).fill(0));fn.push(new Array(size).fill(false));}
    function set(x,y,val){if(x>=0&&x<size&&y>=0&&y<size){m[y][x]=val;fn[y][x]=true;}}
    function finder(x,y){for(var dy=-1;dy<8;dy++)for(var dx=-1;dx<8;dx++){
      var xx=x+dx,yy=y+dy; if(xx<0||xx>=size||yy<0||yy>=size)continue;
      var v=(dx>=0&&dx<7&&(dy===0||dy===6))||(dy>=0&&dy<7&&(dx===0||dx===6))||(dx>=2&&dx<5&&dy>=2&&dy<5)?1:0; set(xx,yy,v);}}
    finder(0,0);finder(size-7,0);finder(0,size-7);
    for(var i=8;i<size-8;i++){set(i,6,i%2===0?1:0);set(6,i,i%2===0?1:0);}
    T.align.forEach(function(cy){T.align.forEach(function(cx){
      if((cx<9&&cy<9)||(cx>size-10&&cy<9)||(cx<9&&cy>size-10))return;
      for(var dy=-2;dy<3;dy++)for(var dx=-2;dx<3;dx++)
        set(cx+dx,cy+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1?1:0);});});
    set(8,size-8,1);
    // reserve format areas
    for(var i=0;i<9;i++){if(!fn[8][i])set(i,8,0);if(!fn[i][8])set(8,i,0);}
    for(var i=0;i<8;i++){set(size-1-i,8,0);set(8,size-1-i,0);}
    // data placement zigzag, mask 0: (x+y)%2==0 flip
    var bitIdx=0, upward=true;
    for(var x=size-1;x>0;x-=2){ if(x===6)x--;
      for(var n=0;n<size;n++){ var y=upward?size-1-n:n;
        for(var dx=0;dx<2;dx++){ var xx=x-dx; if(fn[y][xx])continue;
          var bit=bitIdx<finalBits.length?finalBits[bitIdx++]:0;
          if((xx+y)%2===0)bit^=1; m[y][xx]=bit; fn[y][xx]=true; } }
      upward=!upward; }
    // format info: EC M=00, mask 0 -> data 00000, BCH(15,5), xor mask
    var fmtData=0, d=fmtData<<10;
    for(var i=14;i>=10;i--) if(d&(1<<i)) d^=(0x537<<(i-10));
    var fmt=((fmtData<<10)|d)^0x5412;
    function fbit(i){return (fmt>>>i)&1;}
    var pos1=[[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
    pos1.forEach(function(p,i){m[p[1]][p[0]]=fbit(14-i);});
    for(var i=0;i<8;i++)m[8][size-1-i]=fbit(14-i);
    for(var i=8;i<15;i++)m[size-15+i][8]=fbit(14-i);
    m[size-8][8]=1;
    return m;
  }
  function coverageVerdict(points){
    if(!points||!points.length)return{label:"--",weak:[]};
    var weak=points.filter(function(p){return p.signalDbm<=-75;});
    return {label:weak.length?"توجد نقاط ضعف":"التغطية جيدة",weak:weak,
      avg:Math.round(points.reduce(function(a,p){return a+p.signalDbm;},0)/points.length)};
  }
  function nextSchedule(net, now){
    var best=null; now=now||new Date();
    function consider(label,schedule){ if(!schedule||!schedule.enabled)return;
      var st=wifiStateAt(schedule,now); if(st.next&&(!best||st.next<best.at))best={label:label,at:st.next,on:!st.on}; }
    (net&&net.ssids||[]).forEach(function(s){consider(s.name,s.schedule);});
    (net&&net.devices||[]).forEach(function(d){consider(d.label||d.name,d.schedule);});
    if(net&&net.services&&net.services.guest)consider("شبكة الضيوف",net.services.guest.schedule);
    return best;
  }
  function dashboardSnapshot(net, agentHealthObj, now){
    net=net||emptyNetwork(); var svc=net.services||emptyServices(); now=now||new Date();
    var active=(net.devices||[]).filter(function(d){return deviceStateAt(d,now).on;}).length;
    var hist=svc.speedHistory||[], latest=hist.length?hist[hist.length-1]:null;
    var mode=MODES.filter(function(m){return m.id===svc.mode;})[0]||null;
    return {demo:!!net.demo,agent:agentHealthObj||null,modem:net.modem,internet:svc.internet,
      speed:latest,devicesActive:net.devices.length?active:null,devicesIdle:net.devices.length?net.devices.length-active:null,
      alerts:(svc.alerts||[]).filter(function(a){return !a.read;}).length,
      usageGb:svc.usage&&svc.usage.length?Math.round(svc.usage.reduce(function(a,x){return a+x.gb;},0)*10)/10:null,
      next:nextSchedule(net,now),mode:mode,temperatureC:svc.temperatureC,signalDbm:svc.signalDbm,
      updatedAt:now.toISOString()};
  }

  // ---- SaaS engine: subscriptions/permissions independent of router engine ----
  var SERVICE_CATALOG=[
    {id:"overview",label:"نظرة عامة ومراقبة الشبكة"},{id:"devices",label:"إدارة الأجهزة"},
    {id:"wifi",label:"الواي فاي وأوقاته"},{id:"sites",label:"إدارة المواقع وDNS"},
    {id:"speed",label:"سرعة الأجهزة والمجموعات"},{id:"guests",label:"شبكة الضيوف وQR"},
    {id:"alerts",label:"التنبيهات"},{id:"reports",label:"التقارير الأسبوعية"},
    {id:"diagnostics",label:"التشخيص والإصلاح"},{id:"backup",label:"نسخ إعدادات المودم"},
    {id:"support",label:"الدعم والبريد الداخلي"},{id:"prioritySupport",label:"دعم أولوية"}];
  var PERMISSIONS=["dashboard.view","subscribers.view","subscribers.manage","plans.manage","subscriptions.manage","payments.manage","networks.view","services.manage","discounts.manage","users.manage","support.manage","notifications.send","reports.view","settings.manage","audit.view","finance.manage","admin.manage","crm.manage","sales.manage","marketing.manage","governance.manage","legal.manage","vendors.manage","operations.manage"];
  var DEFAULT_ROLES=[
    {id:"super_admin",label:"Administrator",permissions:PERMISSIONS.slice(),locked:true},
    {id:"executive",label:"المدير التنفيذي",permissions:PERMISSIONS.filter(function(x){return x!=="users.manage";})},
    {id:"finance_manager",label:"المدير المالي",permissions:["dashboard.view","subscribers.view","subscriptions.manage","payments.manage","finance.manage","discounts.manage","reports.view","vendors.manage"]},
    {id:"subscriptions_manager",label:"مدير الاشتراكات",permissions:["dashboard.view","subscribers.view","subscribers.manage","plans.manage","subscriptions.manage","discounts.manage","notifications.send","reports.view","crm.manage"]},
    {id:"sales_manager",label:"مدير المبيعات",permissions:["dashboard.view","subscribers.view","plans.manage","discounts.manage","reports.view","crm.manage","sales.manage","marketing.manage"]},
    {id:"support_manager",label:"مدير الدعم الفني",permissions:["dashboard.view","subscribers.view","networks.view","support.manage","notifications.send","operations.manage","reports.view"]},
    {id:"support",label:"موظف الدعم الفني",permissions:["dashboard.view","subscribers.view","networks.view","support.manage","notifications.send","operations.manage"]},
    {id:"accountant",label:"المحاسب",permissions:["dashboard.view","subscribers.view","payments.manage","finance.manage","reports.view"]},
    {id:"sales",label:"موظف المبيعات",permissions:["dashboard.view","subscribers.view","subscribers.manage","crm.manage","sales.manage","notifications.send"]},
    {id:"auditor",label:"مراقب النظام",permissions:["dashboard.view","subscribers.view","networks.view","reports.view","audit.view"]},
    {id:"subscriber",label:"مشترك",permissions:[]}];
  function hasPermission(role,permission,roles){
    if(role==="super_admin")return true;
    var r=(roles||DEFAULT_ROLES).filter(function(x){return x.id===role;})[0];
    return !!(r&&(r.permissions||[]).indexOf(permission)!==-1);
  }
  function normalizePlan(pl,i){
    pl=pl||{}; var price=Math.max(0,+pl.price||0);
    return {id:String(pl.id||("plan-"+(i+1))).replace(/[^a-zA-Z0-9_-]/g,"-"),name:String(pl.name||"باقة").slice(0,60),
      desc:String(pl.desc||"").slice(0,300),price:price,
      annualPrice:pl.annualPrice==null?null:Math.max(0,+pl.annualPrice||0),
      services:Array.isArray(pl.services)?pl.services.filter(function(x){return SERVICE_CATALOG.some(function(s){return s.id===x;});}):[],
      maxDevices:pl.maxDevices==null?null:Math.max(0,+pl.maxDevices||0),
      maxRouters:pl.maxRouters==null?1:Math.max(0,+pl.maxRouters||0),
      usageLimitGb:pl.usageLimitGb==null?null:Math.max(0,+pl.usageLimitGb||0),
      parental:!!pl.parental,security:String(pl.security||"").slice(0,120),
      diagnostics:String(pl.diagnostics||"").slice(0,120),supportLevel:String(pl.supportLevel||"أساسي").slice(0,60),
      active:pl.active!==false,archived:!!pl.archived,sortOrder:pl.sortOrder==null?i:+pl.sortOrder||0};
  }
  var BASIC_TRIAL_SERVICES=["overview","devices","wifi","sites","alerts","diagnostics","support"];
  function trialServicesFor(configured){
    var list=Array.isArray(configured)&&configured.length?configured:BASIC_TRIAL_SERVICES;
    return BASIC_TRIAL_SERVICES.filter(function(id){return list.indexOf(id)!==-1;});
  }
  function couponAppliesTo(coupon,billing){
    if(!coupon)return false;
    var scope=coupon.billingScope||coupon.scope||"both";
    return scope==="both"||scope===billing;
  }
  function subscriptionPricing(plan,billing,annualDiscountPercent,coupon){
    plan=plan||{}; billing=billing==="annual"?"annual":"monthly";
    var monthly=Math.max(0,+plan.price||0);
    var base=billing==="annual"?(plan.annualPrice!=null?Math.max(0,+plan.annualPrice||0):monthly*12):monthly;
    var annualPct=billing==="annual"&&plan.annualPrice==null?Math.min(90,Math.max(0,+annualDiscountPercent||0)):0;
    var couponPct=couponAppliesTo(coupon,billing)?Math.min(100,Math.max(0,+coupon.discountPercent||0)):0;
    // No stacking: the customer receives the better single discount.
    var discountPercent=Math.max(annualPct,couponPct);
    return {billing:billing,basePrice:base,discountPercent:discountPercent,
      couponPercent:couponPct,annualDiscountPercent:annualPct,
      finalPrice:Math.round(base*(1-discountPercent/100))};
  }
  function effectiveSubscriptionStatus(sub,now){
    if(!sub)return "none"; if(sub.archived)return "archived";
    now=now||Date.now();
    // A paid term is honoured to its expiry: logout or cancelling renewal
    // never cuts service already paid for.
    if((sub.status==="active"||sub.status==="cancelled")&&sub.expiresAt&&sub.expiresAt>now)return "active";
    if(sub.status==="suspended")return "suspended"; if(sub.status==="cancelled")return "cancelled";
    if(sub.status==="trial")return (sub.trialEndsAt&&sub.trialEndsAt>now)?"trial":"expired";
    if(sub.status==="active")return (!sub.expiresAt||sub.expiresAt>now)?"active":"expired";
    return sub.status||"none";
  }
  function trialNotice(sub,now){
    now=now||Date.now(); if(!sub||sub.status!=="trial"||!sub.trialEndsAt)return null;
    var days=Math.ceil((sub.trialEndsAt-now)/86400000);
    if(days<=0)return {kind:"expired",daysLeft:0,label:"انتهت تجربتك الأساسية 14 يومًا؛ بياناتك محفوظة ويمكنك الدخول وعرض فواتيرك وتجديد اشتراكك."};
    if(days<=3)return {kind:"ending",daysLeft:days,label:"تجربتك الأساسية تنتهي خلال "+days+" يوم؛ جدّد قبل إيقاف الخدمات المدفوعة."};
    return {kind:"active",daysLeft:days,label:"تجربتك الأساسية تعمل الآن، متبقي "+days+" يوم."};
  }
  function canUseService(opts){
    opts=opts||{}; if(opts.isOwner)return {allowed:true,reason:"owner-top-plan"};
    var st=effectiveSubscriptionStatus(opts.subscription,opts.now);
    if(st!=="trial"&&st!=="active")return {allowed:false,reason:"subscription-"+st};
    if(opts.maintenance)return {allowed:false,reason:"platform-maintenance"};
    var overrides=opts.subscription&&opts.subscription.serviceOverrides||{};
    if(overrides[opts.serviceId]===false)return {allowed:false,reason:"disabled-for-subscriber"};
    if(overrides[opts.serviceId]===true)return {allowed:true,reason:"exception-grant"};
    var services=st==="trial"?trialServicesFor(opts.trialServices):(opts.plan&&opts.plan.services||[]);
    return services.indexOf(opts.serviceId)!==-1?{allowed:true,reason:st}:{allowed:false,reason:"not-in-plan"};
  }
  function paymentActivation(request,paymentConfirmed){
    if(!paymentConfirmed)return {activate:false,status:"awaiting_payment_confirmation"};
    return {activate:true,status:"active",planId:request&&request.planId};
  }
  function saasStats(subs,requests,ledger,now){
    subs=(subs||[]).filter(function(x){return !x.archived&&x.email!=="halshuhiyb@gmail.com";});
    var by={trial:0,active:0,expired:0,cancelled:0,suspended:0},plans={};
    subs.forEach(function(x){var st=effectiveSubscriptionStatus(x,now);if(by[st]!=null)by[st]++;
      if(x.planName)plans[x.planName]=(plans[x.planName]||0)+1;});
    var rev=(ledger||[]).filter(function(e){return e.kind==="revenue";}).reduce(function(a,e){return a+(+e.amount||0);},0);
    var refunds=(ledger||[]).filter(function(e){return e.kind==="reversal";}).reduce(function(a,e){return a+(+e.amount||0);},0);
    var best=Object.keys(plans).sort(function(a,b){return plans[b]-plans[a];})[0]||null;
    return {total:subs.length,active:by.active,trial:by.trial,expired:by.expired,cancelled:by.cancelled,
      suspended:by.suspended,pendingRequests:(requests||[]).filter(function(r){return r.status==="pending"&&!r.archived;}).length,
      revenue:rev,refunds:refunds,netRevenue:rev-refunds,bestPlan:best,
      cancellationRate:subs.length?Math.round(by.cancelled/subs.length*1000)/10:null};
  }

  var BUSINESS_MODULES=[
    {id:"finance",label:"الإدارة المالية",icon:"💰",permission:"finance.manage",kinds:["إيراد","مصروف","حساب بنكي/خزينة","فاتورة","تسوية","موازنة","توقع مالي"]},
    {id:"admin",label:"الإدارة الإدارية",icon:"🏢",permission:"admin.manage",kinds:["إدارة/قسم","وظيفة","موظف","مهمة","اجتماع","قرار","مستند"]},
    {id:"crm",label:"إدارة المشتركين CRM",icon:"👥",permission:"crm.manage",kinds:["عميل محتمل","اتصال","شكوى","ملاحظة","طلب استعادة","قياس رضا"]},
    {id:"sales",label:"المبيعات والتسويق",icon:"📈",permission:"sales.manage",kinds:["فرصة بيع","حملة","شريك تسويق","عمولة شريك","عرض تجديد","إحالة"]},
    {id:"governance",label:"السياسات والحوكمة",icon:"📜",permission:"governance.manage",kinds:["سياسة"]},
    {id:"legal",label:"القانونية والعقود",icon:"⚖️",permission:"legal.manage",kinds:["عقد","اتفاقية","التزام تعاقدي","مطالبة/نزاع"]},
    {id:"vendors",label:"الموردون والتكاليف التقنية",icon:"🧾",permission:"vendors.manage",kinds:["مورد","ترخيص","عقد خدمة","تقييم مورد"]},
    {id:"operations",label:"الدعم ومركز العمليات",icon:"🛟",permission:"operations.manage",kinds:["بلاغ","عطل عام","صيانة","قاعدة معرفة","تصعيد"]}];
  var POLICY_TITLES=["سياسة الاستخدام المقبول","سياسة الخصوصية","سياسة حماية البيانات","سياسة الاشتراكات والتجديد","سياسة الفترة التجريبية","سياسة الإلغاء والاسترداد","سياسة الدفع والفوترة","سياسة الاستخدام العادل","سياسة الرقابة الأبوية","سياسة التعامل مع بيانات الأجهزة","سياسة الاحتفاظ بالبيانات","سياسة حذف الحساب","سياسة الدعم الفني","سياسة الأعطال والصيانة","سياسة أمن المعلومات","سياسة صلاحيات الموظفين","سياسة النسخ الاحتياطي والتعافي من الكوارث"];
  function recordTime(r){var t=r&&(r.at||r.date||r.createdAt);if(t&&t.seconds)return t.seconds*1000;var n=Date.parse(t||"");return isNaN(n)?null:n;}
  function executiveStats(subs,requests,ledger,records,tickets,now){
    now=now||Date.now();var base=saasStats(subs,requests,ledger,now);
    subs=(subs||[]).filter(function(x){return !x.archived&&x.email!=="halshuhiyb@gmail.com";});
    records=(records||[]).filter(function(r){return !r.archived;});
    var day=86400000,rev=(ledger||[]).filter(function(e){return e.kind==="revenue";});
    function sumSince(ms){return rev.filter(function(e){var t=recordTime(e);return t&&t>now-ms;}).reduce(function(a,e){return a+(+e.amount||0);},0);}
    var paidActive=subs.filter(function(x){return effectiveSubscriptionStatus(x,now)==="active"&&+x.paidAmount>0;});
    var mrr=paidActive.length?paidActive.reduce(function(a,x){return a+(x.billing==="annual"?(+x.paidAmount||0)/12:(+x.paidAmount||0));},0):null;
    var expenses=(ledger||[]).filter(function(e){return e.kind==="expense";}).reduce(function(a,e){return a+(+e.amount||0);},0)
      +records.filter(function(r){return r.module==="finance"&&r.kind==="مصروف";}).reduce(function(a,r){return a+(+r.amount||0);},0);
    var budgets=records.filter(function(r){return r.module==="finance"&&r.kind==="موازنة";}).reduce(function(a,r){return a+(+r.amount||0);},0);
    var openTickets=(tickets||[]).filter(function(t){return !t.archived&&String(t.status||"").indexOf("مفتوح")===0;}).length;
    var newSubs=subs.filter(function(x){var t=recordTime(x);return t&&t>now-30*day;}).length;
    return Object.assign({},base,{revenueDay:sumSince(day),revenueMonth:sumSince(30*day),revenueYear:sumSince(365*day),
      mrr:mrr,arr:mrr==null?null:mrr*12,expenses:expenses,netProfit:base.netRevenue-expenses,
      arpu:base.active?Math.round(base.netRevenue/base.active*100)/100:null,newSubscribers:newSubs,
      renewalRate:null,churnRate:base.cancellationRate,openTickets:openTickets,
      businessRecords:records.length,budget:budgets||null,budgetVariance:budgets?expenses-budgets:null,
      policies:records.filter(function(r){return r.module==="governance";}).length,
      tasksOpen:records.filter(function(r){return r.module==="admin"&&r.kind==="مهمة"&&r.status!=="مكتملة";}).length});
  }
  function csvCell(v){return '"'+String(v==null?"":v).replace(/"/g,'""')+'"';}
  function businessCsv(records){var head=["الوحدة","النوع","العنوان","الحالة","المبلغ","التاريخ","المسؤول","المشترك المرتبط","ملاحظات","مؤرشف"];
    return "\ufeff"+[head].concat((records||[]).map(function(r){return [r.module,r.kind,r.title,r.status,r.amount||"",r.date||"",r.assignee||"",r.subscriber||"",r.notes||"",r.archived?"نعم":"لا"];}))
      .map(function(row){return row.map(csvCell).join(",");}).join("\n");}

  var api = { VERSION: VERSION, compareVersion: compareVersion, agentHealth: agentHealth, UNSUPPORTED_LABEL: UNSUPPORTED_LABEL,
    sanitizeSupportRequest: sanitizeSupportRequest, aggregateSupportRequests: aggregateSupportRequests, CAPABILITIES: CAPABILITIES, MODEM_DATABASE: MODEM_DATABASE, MODEM_FAMILIES: MODEM_FAMILIES, MODEM_REGISTRY_VERSION: MODEM_REGISTRY_VERSION, modemEntry: modemEntry, resolveModem: resolveModem, modemLoginFields: modemLoginFields, DAYS: DAYS, supportVerdict: supportVerdict,
    wifiStateAt: wifiStateAt, toMinutes: toMinutes, normalizeSaudiMobile: normalizeSaudiMobile,
    validDomain: validDomain, trialState: trialState, planActionState: planActionState, planActionFor: planActionFor, demoNetwork: demoNetwork, emptyNetwork: emptyNetwork,
    defaultDeviceSettings: defaultDeviceSettings, deviceStateAt: deviceStateAt,
    logDeviceChange: logDeviceChange, resetDeviceToGeneral: resetDeviceToGeneral,
    deviceFromAgent: deviceFromAgent, MODES: MODES, emptyServices: emptyServices, demoServices: demoServices,
    applyMode: applyMode, evaluateAlerts: evaluateAlerts, recordSpeed: recordSpeed, weeklyReport: weeklyReport,
    makeBackup: makeBackup, restoreBackup: restoreBackup, sanitizeBackup: sanitizeBackup,
    wifiQrPayload: wifiQrPayload, qrMatrix: qrMatrix, coverageVerdict: coverageVerdict,
    nextSchedule: nextSchedule, dashboardSnapshot: dashboardSnapshot, SERVICE_CATALOG:SERVICE_CATALOG, PERMISSIONS:PERMISSIONS, DEFAULT_ROLES:DEFAULT_ROLES, hasPermission:hasPermission, normalizePlan:normalizePlan, effectiveSubscriptionStatus:effectiveSubscriptionStatus, trialNotice:trialNotice, canUseService:canUseService, BASIC_TRIAL_SERVICES:BASIC_TRIAL_SERVICES, trialServicesFor:trialServicesFor, couponAppliesTo:couponAppliesTo, subscriptionPricing:subscriptionPricing, paymentActivation:paymentActivation, saasStats:saasStats, BUSINESS_MODULES:BUSINESS_MODULES, POLICY_TITLES:POLICY_TITLES, executiveStats:executiveStats, businessCsv:businessCsv };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NetProCore = api;
})(typeof window !== "undefined" ? window : globalThis);
