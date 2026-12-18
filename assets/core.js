// NetPro v2 core: pure logic shared by UI and tests. No fake execution here.
(function (root) {
  "use strict";
  var VERSION = "2.6.0";

  // Capability matrix: honest support states per modem family.
  // proven = tested live end-to-end; known = interface known, write unproven;
  // unsupported = known not controllable; unknown = not yet identified.
  var CAPABILITIES = [
    { id: "huawei-lg8245x6", brand: "Huawei", model: "OptiXstar LG8245X6", read: "known", wifiWrite: "unknown", schedule: "unknown", qos: "unknown", dns: "unknown",
      note: "قراءة الأجهزة معروفة؛ كتابة الواي فاي والجدولة والسرعة لم تثبت حيًا بعد." },
    { id: "huawei-hg8245", brand: "Huawei", model: "HG8245 (Q/T/W5)", read: "known", wifiWrite: "unknown", schedule: "unknown", qos: "unknown", dns: "unknown",
      note: "واجهة معروفة؛ التنفيذ يحتاج إثباتًا على الجهاز." },
    { id: "huawei-h155", brand: "Huawei", model: "H155-381/382/383 (5G)", read: "known", wifiWrite: "unknown", schedule: "unknown", qos: "unknown", dns: "unknown",
      note: "راوتر 5G؛ لم يثبت التحكم حيًا بعد." },
    { id: "nokia-g240", brand: "Nokia", model: "G-240W-B / I-240W-A", read: "known", wifiWrite: "unknown", schedule: "unknown", qos: "unknown", dns: "unknown",
      note: "واجهة معروفة؛ التنفيذ يحتاج إثباتًا على الجهاز." },
    { id: "other", brand: "أخرى", model: "طراز غير مدرج", read: "unknown", wifiWrite: "unknown", schedule: "unknown", qos: "unknown", dns: "unknown",
      note: "غير معروف بعد؛ افحص الدعم أولًا وسنطلب تطويره بموافقتك." }
  ];

  function supportVerdict(capId) {
    var cap = null;
    for (var i = 0; i < CAPABILITIES.length; i++) if (CAPABILITIES[i].id === capId) cap = CAPABILITIES[i];
    if (!cap) return { level: "unknown", label: "تعذر التعرّف على الطراز", canSubscribe: false, cap: null };
    var writes = [cap.wifiWrite, cap.schedule, cap.qos, cap.dns];
    var proven = writes.every(function (w) { return w === "proven"; });
    if (proven) return { level: "proven", label: "مدعوم ومثبت للتحكم", canSubscribe: true, cap: cap };
    if (cap.read === "unsupported") return { level: "unsupported", label: "معروف غير مدعوم للتحكم", canSubscribe: false, cap: cap };
    if (cap.read === "known") return { level: "partial", label: "القراءة والتشخيص معروفان، والتحكم قيد الإثبات", canSubscribe: true, cap: cap };
    return { level: "unknown", label: "غير معروف بعد", canSubscribe: false, cap: cap };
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
      diagnostics: { pingMs: null, gateway: "192.168.1.1" }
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
      diagnostics: { pingMs: null, gateway: "--" } };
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

  var api = { VERSION: VERSION, compareVersion: compareVersion, agentHealth: agentHealth, UNSUPPORTED_LABEL: UNSUPPORTED_LABEL,
    sanitizeSupportRequest: sanitizeSupportRequest, aggregateSupportRequests: aggregateSupportRequests, CAPABILITIES: CAPABILITIES, DAYS: DAYS, supportVerdict: supportVerdict,
    wifiStateAt: wifiStateAt, toMinutes: toMinutes, normalizeSaudiMobile: normalizeSaudiMobile,
    validDomain: validDomain, trialState: trialState, demoNetwork: demoNetwork, emptyNetwork: emptyNetwork,
    defaultDeviceSettings: defaultDeviceSettings, deviceStateAt: deviceStateAt,
    logDeviceChange: logDeviceChange, resetDeviceToGeneral: resetDeviceToGeneral,
    deviceFromAgent: deviceFromAgent };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NetProCore = api;
})(typeof window !== "undefined" ? window : globalThis);
