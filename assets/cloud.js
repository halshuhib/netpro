// NetPro cloud layer: Firebase Auth + Firestore (Spark, zero cost).
// Web config is public by design; access is enforced by Firestore rules
// (docs/firestore.rules) and the API key is restricted to the site domain.
(function (root) {
  "use strict";
  var CONFIG = {
    apiKey: "AIzaSyB6Bqj3V_7oSvULSUlZlsolyDDYH126xkc",
    authDomain: "netpro-a4814.firebaseapp.com",
    projectId: "netpro-a4814",
    storageBucket: "netpro-a4814.firebasestorage.app",
    messagingSenderId: "80379275640",
    appId: "1:80379275640:web:a6b519b6ecac9bf179c08d"
  };
  var OWNER_EMAIL = "halshuhiyb@gmail.com";
  var ready = false, initError = null;
  try {
    if (root.firebase && root.firebase.initializeApp) {
      if (!root.firebase.apps.length) root.firebase.initializeApp(CONFIG);
      ready = true;
    } else initError = "لم تُحمّل خدمة الحسابات؛ تحقق من الإنترنت وحدّث الصفحة.";
  } catch (e) { initError = "تعذر تهيئة خدمة الحسابات؛ تحقق من الإنترنت وحدّث الصفحة."; }
  function auth() { return root.firebase.auth(); }
  function db() { return root.firebase.firestore(); }
  function need() { if (!ready) return Promise.reject(new Error(initError || "خدمة الحسابات غير جاهزة؛ تحقق من الإنترنت وحدّث الصفحة.")); return null; }
  function ts() { return root.firebase.firestore.FieldValue.serverTimestamp(); }
  function docs(snap) { var out = []; snap.forEach(function (d) { var o = d.data(); o.id = d.id; out.push(o); }); return out; }
  function errAr(e) {
    var c = String((e && e.code) || "").replace(/^firestore\//, "");
    if (c === "auth/email-already-in-use") return "هذا البريد مسجل أصلًا؛ سجّل دخولك بدل إنشاء حساب جديد.";
    if (c === "auth/invalid-credential" || c === "auth/wrong-password" || c === "auth/user-not-found")
      return "البريد أو كلمة المرور غير صحيحة؛ تحقق منهما أو استخدم «نسيت كلمة المرور».";
    if (c === "auth/weak-password") return "كلمة المرور ضعيفة؛ اجعلها 8 أحرف على الأقل.";
    if (c === "auth/invalid-email") return "البريد الإلكتروني غير صحيح.";
    if (c === "auth/too-many-requests") return "محاولات كثيرة؛ انتظر قليلًا ثم أعد المحاولة.";
    if (c === "auth/network-request-failed") return "لا اتصال بالإنترنت؛ تحقق من الشبكة ثم أعد المحاولة.";
    if (c === "permission-denied") return "رفضت قاعدة البيانات العملية لعدم كفاية الصلاحية؛ تأكد أنك مسجل بالحساب الصحيح ثم حاول مرة أخرى.";
    if (c === "not-found") return "لم يُوجد سجل المشترك في قاعدة البيانات؛ حدّث الصفحة وحاول مرة أخرى.";
    if (c === "unavailable") return "قاعدة البيانات غير متاحة مؤقتًا؛ أعد المحاولة بعد قليل.";
    if (c === "resource-exhausted") return "بلغت قاعدة البيانات حد الاستخدام المجاني اليومي مؤقتًا؛ انتظر ثم أعد المحاولة، ولا حاجة لتغيير أي إعداد.";
    if (c === "unauthenticated") return "انتهت جلسة الدخول؛ سجّل دخولك من جديد ثم حاول مرة أخرى.";
    if (c === "failed-precondition") return "تعذر تنفيذ العملية لأن شرطًا في قاعدة البيانات غير مكتمل؛ حدّث الصفحة وحاول مرة أخرى.";
    if (c === "deadline-exceeded" || c === "cancelled") return "انتهت مهلة الاتصال بقاعدة البيانات؛ تحقق من الإنترنت وحاول مرة أخرى.";
    if (c === "internal" || c === "unknown" || c === "data-loss") return "حدث عطل مؤقت في خدمة قاعدة البيانات؛ أعد المحاولة بعد قليل.";
    if (c === "invalid-argument") return "رفضت قاعدة البيانات صيغة أحد الحقول؛ راجع البيانات المدخلة ثم حاول مرة أخرى.";
    var m=String((e&&e.message)||"");
    if(/permission|insufficient/i.test(m))return "رفضت قاعدة البيانات العملية لعدم كفاية الصلاحية؛ تأكد أنك مسجل بالحساب الصحيح ثم حاول مرة أخرى.";
    if(/network|offline|unavailable|failed to fetch/i.test(m))return "تعذر الاتصال بالخادم؛ تحقق من الإنترنت ثم أعد المحاولة.";
    if(/[\u0600-\u06FF]/.test(m)&&!/[A-Za-z]{3,}/.test(m.replace(/NetPro|VIP|QR|DNS|Ping/g,"")))return m;
    return "حدث خطأ غير متوقع أثناء تنفيذ العملية؛ حدّث الصفحة وحاول مرة أخرى، وإن تكرر الأمر أبلغ الدعم داخل المنصة.";
  }
  // Fix session persistence to LOCAL before any auth listener/sign-in,
  // so a signed-in session survives page refresh and browser restart.
  if (ready) { try { auth().setPersistence(root.firebase.auth.Auth.Persistence.LOCAL).catch(function () {}); } catch (e) {} }
  var api = {
    ready: ready, initError: initError, config: CONFIG, OWNER_EMAIL: OWNER_EMAIL, errAr: errAr,
    isOwner: function (u) { return !!u && String(u.email || "").trim().toLowerCase() === OWNER_EMAIL; },
    onAuth: function (cb) { if (!ready) { cb(null); return; } auth().onAuthStateChanged(cb); },
    currentUser: function () { return ready ? auth().currentUser : null; },
    // Remember-me controls only the Firebase session persistence:
    // LOCAL survives browser restarts on this device, SESSION ends with
    // the browser session. The password itself is never stored by NetPro;
    // the browser/password manager may save it via form autocomplete.
    setPersistence: function (remember) {
      if (need()) return need();
      var P = root.firebase.auth.Auth.Persistence;
      return auth().setPersistence(remember ? P.LOCAL : P.SESSION);
    },
    signUp: function (email, pw, remember) {
      return need() || api.setPersistence(remember !== false).then(function () {
        return auth().createUserWithEmailAndPassword(email, pw);
      }).then(function (r) { return r.user; });
    },
    signIn: function (email, pw, remember) {
      // Persistence failure (blocked storage) must never fail a valid login:
      // fall back to the default session and still sign in.
      return need() || api.setPersistence(remember !== false).catch(function () { return null; }).then(function () {
        return auth().signInWithEmailAndPassword(String(email || "").trim().toLowerCase(), pw);
      }).then(function (r) { return r.user; });
    },
    signOut: function () { return need() || auth().signOut(); },
    sendVerify: function (u) { return u.sendEmailVerification(); },
    resetPassword: function (email) { return need() || auth().sendPasswordResetEmail(email); },
    reloadUser: function () { var u = api.currentUser(); return u ? u.reload().then(function () { return auth().currentUser; }) : Promise.resolve(null); },
    // Single source of pricing: platform/pricing (public read, owner write)
    getPricing: function () { return need() || db().doc("platform/pricing").get()
      .then(function (d) { return d.exists ? d.data() : null; }); },
    savePricing: function (pricing) { return need() || db().doc("platform/pricing")
      .set(Object.assign({}, pricing, { updatedAt: ts() })); },
    // Narrow merge: publish only payment accounts inside platform/pricing,
    // preserving pricing and finance identity fields. Owner-only by rules.
    publishPaymentAccounts: function (accounts) { return need() || db().doc("platform/pricing")
      .set({ finance: { accounts: accounts }, updatedAt: ts() }, { merge: true }); },
    // Single source of plan pricing/policies: platform/pricing.planSettings,
    // written only by the owner from portal admin; finance.html reads it.
    publishPlanSettings: function (settings) { return need() || db().doc("platform/pricing")
      .set({ planSettings: settings, updatedAt: ts() }, { merge: true }); },
    ensureOwnerRecord: function () { return need() || db().doc("platform/owner").set({
      email: OWNER_EMAIL, role: "platform_owner", primary: true, updatedAt: ts() }, { merge: true }); },
    createSubscriber: function (uid, profile) { return need() || db().doc("subscribers/" + uid)
      .set(Object.assign({}, profile, { createdAt: ts(), updatedAt: ts() })); },
    getSubscriber: function (uid) { return need() || db().doc("subscribers/" + uid).get()
      .then(function (d) { return d.exists ? Object.assign({ id: d.id }, d.data()) : null; }); },
    // Live own-subscription watch: approval/upgrade/expiry on any device
    // updates this screen (plan badge, locks) without a page refresh.
    watchSubscriber: function (uid, cb) {
      if (need()) return function () {};
      return db().doc("subscribers/" + uid).onSnapshot(function (d) {
        cb(d.exists ? Object.assign({ id: d.id }, d.data()) : null);
      }, function () {});
    },
    // Upsert (merge): approving a request whose subscriber profile doc is
    // missing must create it, not fail with not-found (NP-DB-02).
    updateSubscriber: function (uid, patch) { return need() || db().doc("subscribers/" + uid)
      .set(Object.assign({}, patch, { updatedAt: ts() }), { merge: true }); },
    listSubscribers: function () { return need() || db().collection("subscribers").get().then(docs); },
    createRequest: function (req) { return need() || db().collection("subscriptionRequests")
      .add(Object.assign({}, req, { createdAt: ts() })).then(function (r) { return r.id; }); },
    myRequests: function (uid) { return need() || db().collection("subscriptionRequests")
      .where("tenantId", "==", uid).get().then(docs); },
    allRequests: function () { return need() || db().collection("subscriptionRequests").get().then(docs); },
    updateRequest: function (id, patch) { return need() || db().doc("subscriptionRequests/" + id).update(patch); },
    getCoupon: function (code) {
      var clean = String(code || "").trim().toUpperCase();
      if (!clean || /[\/\s]/.test(clean) || clean.length > 64)
        return Promise.reject(new Error("رمز الكود غير صالح."));
      return need() || db().doc("coupons/" + clean).get()
        .then(function (d) { return d.exists ? Object.assign({ id: d.id }, d.data()) : null; }); },
    listCoupons: function () { return need() || db().collection("coupons").get().then(docs); },
    saveCoupon: function (code, data) { return need() || db().doc("coupons/" + code)
      .set(Object.assign({}, data, { updatedAt: ts() })); },
    createModelRequest: function (req) { return need() || db().collection("modelRequests")
      .add(Object.assign({}, req, { createdAt: ts() })).then(function (r) { return r.id; }); },
    listModelRequests: function () { return need() || db().collection("modelRequests").get().then(docs); },
    createTicket: function (t) { return need() || db().collection("supportTickets")
      .add(Object.assign({}, t, { createdAt: ts() })).then(function (r) { return r.id; }); },
    myTickets: function (uid) { return need() || db().collection("supportTickets")
      .where("tenantId", "==", uid).get().then(docs); },
    allTickets: function () { return need() || db().collection("supportTickets").get().then(docs); },
    updateTicket: function (id, patch) { return need() || db().doc("supportTickets/" + id).update(patch); },
    sendMail: function (m) { return need() || db().collection("internalMail")
      .add(Object.assign({}, m, { createdAt: ts(), read: false })).then(function (r) { return r.id; }); },
    myMail: function (uid) { return need() || Promise.all([
      db().collection("internalMail").where("toUid", "==", uid).get().then(docs),
      db().collection("internalMail").where("fromUid", "==", uid).get().then(docs)
    ]).then(function (a) { var seen = {}, out = [];
      a[0].concat(a[1]).forEach(function (m) { if (!seen[m.id]) { seen[m.id] = 1; out.push(m); } });
      return out; }); },
    allMail: function () { return need() || db().collection("internalMail").get().then(docs); },
    createReferral: function (r) { return need() || db().collection("referrals")
      .add(Object.assign({}, r, { createdAt: ts() })).then(function (x) { return x.id; }); },
    allReferrals: function () { return need() || db().collection("referrals").get().then(docs); },
    updateReferral: function (id, patch) { return need() || db().doc("referrals/" + id).update(patch); },
    findReferrer: function (code) { return need() || db().collection("subscribers")
      .where("referralCode", "==", code).get().then(docs); },
    notify: function (n) { return need() || db().collection("notifications")
      .add(Object.assign({}, n, { createdAt: ts(), read: false })).then(function (x) { return x.id; }); },
    myNotifications: function (uid) { return need() || db().collection("notifications")
      .where("toUid", "==", uid).get().then(docs); },
    markNotificationRead: function (id) { return need() || db().doc("notifications/" + id).update({ read: true }); },
    addLedger: function (e) { return need() || db().collection("financeLedger")
      .add(Object.assign({}, e, { createdAt: ts() })).then(function (x) { return x.id; }); },
    listLedger: function () { return need() || db().collection("financeLedger").get().then(docs); },

    // SaaS admin collections (owner/RBAC enforced by Firestore rules).
    listCollection: function (name) { return need() || db().collection(name).get().then(docs); },
    addCollection: function (name, data) { return need() || db().collection(name)
      .add(Object.assign({}, data, { createdAt: ts() })).then(function (r) { return r.id; }); },
    setDoc: function (path, data) { return need() || db().doc(path)
      .set(Object.assign({}, data, { updatedAt: ts() }), { merge: true }); },
    updateDoc: function (path, patch) { return need() || db().doc(path)
      .update(Object.assign({}, patch, { updatedAt: ts() })); },
    audit: function (entry) { return api.addCollection("auditLogs", entry).catch(function () { return null; }); },
    loginLog: function (entry) { return api.addCollection("loginLogs", entry).catch(function () { return null; }); },
    // Family plans are uploaded only on an explicit user action. Never include modem credentials.
    consoleIdentity: function () {
      var u=ready?auth().currentUser:null;
      return u&&!api.isOwner(u)?u.uid:null;
    },
    loadConsole: function (uid) {
      if(!uid||api.consoleIdentity()!==uid)return Promise.reject(new Error("سجّل الدخول بحساب المشترك أولًا."));
      return db().doc("tenants/"+uid+"/console/family").get({source:"server"})
        .then(function(d){return d.exists?d.data():null;});
    },
    saveConsole: function (uid, profiles, expectedRevision) {
      if(!uid||api.consoleIdentity()!==uid)return Promise.reject(new Error("سجّل الدخول بحساب المشترك أولًا."));
      var database=db(), ref=database.doc("tenants/"+uid+"/console/family");
      return database.runTransaction(function(tx){
        return tx.get(ref).then(function(d){
          var revision=d.exists?Number(d.data().revision)||0:0;
          if(revision!==expectedRevision)throw new Error("تغيرت النسخة السحابية. اقرأها أولًا قبل الحفظ.");
          tx.set(ref,{schema:1,profiles:profiles,revision:revision+1,updatedAt:ts()});
          return revision+1;
        });
      });
    },
    saveTenantSettings: function (uid, settings) { return need() || db()
      .doc("tenants/" + uid + "/settings/main").set({ data: settings, updatedAt: ts() }); },
    loadTenantSettings: function (uid) { return need() || db().doc("tenants/" + uid + "/settings/main")
      .get().then(function (d) { return d.exists ? d.data().data : null; }); }
  };
  root.NetProCloud = api;
})(typeof window !== "undefined" ? window : globalThis);
