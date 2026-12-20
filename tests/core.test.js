const assert = require("assert");
const C = require("../assets/core.js");
assert.strictEqual(C.VERSION, "3.15.0");
// support verdicts are honest: nothing proven yet
assert.strictEqual(C.supportVerdict("huawei-lg8245x6").level, "partial");
assert.strictEqual(C.supportVerdict("other").level, "unknown");
assert.strictEqual(C.supportVerdict("nope").canSubscribe, false);
// Saudi modem database: auto-detection primary, dynamic fields, no defaults
assert.strictEqual(C.MODEM_DATABASE.length, 12);
assert.strictEqual(C.MODEM_DATABASE.reduce((a,e)=>a+e.models.length,0), 37);
assert.strictEqual(C.supportVerdict("auto").level, "auto");
assert.deepStrictEqual(C.modemLoginFields("ksa_huawei_brovi_5g_cpe","5G CPE 5 (H155-381)").fields, ["address","password"]);
assert.deepStrictEqual(C.modemLoginFields("stc_huawei_hg8145x6").fields, ["address","username","password"]);
assert.deepStrictEqual(C.modemLoginFields("ksa_zte_5g_cpe").fields, ["address","password"]);
assert.deepStrictEqual(C.modemLoginFields("mobily_zte_ont").fields, ["address","username","password"]);
assert.strictEqual(C.supportVerdict("unlocked_tplink_5g_cpe").level, "detect-only");
assert.ok(C.MODEM_DATABASE.every(e=>e.provenServices.length===0 && !("defaultPasswords" in e) && !("superAdmin" in e)));
// schedule: kids wifi 15:00-21:00 weekdays
const sched = { enabled: true, days: [0,1,2,3,4], on: "15:00", off: "21:00", overrideUntil: null };
const mon16 = new Date(2026, 11, 21, 16, 0); // Monday
assert.strictEqual(C.wifiStateAt(sched, mon16).on, true);
assert.strictEqual(C.wifiStateAt(sched, new Date(2026, 11, 21, 22, 0)).on, false);
assert.ok(C.wifiStateAt(sched, mon16).next instanceof Date);
// overnight window
const night = { enabled: true, days: [1], on: "22:00", off: "06:00", overrideUntil: null };
assert.strictEqual(C.wifiStateAt(night, new Date(2026, 11, 22, 2, 0)).on, true); // Tue 02:00 from Mon window
// override wins
assert.strictEqual(C.wifiStateAt({ ...sched, overrideUntil: new Date(2026, 11, 21, 23, 0).getTime() }, new Date(2026, 11, 21, 22, 0)).reason, "override");
// mobile + domain + trial
assert.strictEqual(C.normalizeSaudiMobile("0500000011"), "+966500000011");
assert.strictEqual(C.normalizeSaudiMobile("٠٥٠٠٠٠٠٠١١"), "+966500000011");
assert.strictEqual(C.normalizeSaudiMobile("123"), null);
assert.ok(C.validDomain("school.edu.sa")); assert.ok(!C.validDomain("not a domain"));
assert.strictEqual(C.trialState(Date.now(), Date.now()).daysLeft, 14);
assert.strictEqual(C.trialState(Date.now() - 15 * 86400000, Date.now()).active, false);
// demo labeled, no blocking concept
const demo = C.demoNetwork();
assert.strictEqual(demo.demo, true);
assert.ok(!JSON.stringify(demo).includes("blocked"));
console.log("ALL NETPRO V2 CORE TESTS PASSED");
const empty=C.emptyNetwork();
assert.strictEqual(empty.demo,false); assert.deepStrictEqual(empty.ssids,[]);
assert.deepStrictEqual(empty.devices,[]); assert.strictEqual(empty.modem.model,'--');

// Per-device independent management
const demoNet = C.demoNetwork();
assert.strictEqual(demoNet.devices.length, 3);
for (const d of demoNet.devices) {
  for (const k of ['label','mac','ip','type','ssid','group','owner','online','lastSeen','schedule','sites','history'])
    assert(k in d, 'device field ' + k);
}
assert.strictEqual(C.deviceStateAt(demoNet.devices[0], new Date()).label, 'يعمل الآن');
assert.strictEqual(C.deviceStateAt(demoNet.devices[2], new Date()).label, 'ساكن');
const kid = demoNet.devices[1];
kid.down = 5; C.logDeviceChange(kid, 'اختبار', '2026-12-18T00:00:00');
assert.strictEqual(kid.history[0].action, 'اختبار');
C.resetDeviceToGeneral(kid, demoNet.general, '2026-12-18T01:00:00');
assert.strictEqual(kid.down, null);
assert.strictEqual(kid.schedule.enabled, false);
assert.deepStrictEqual(kid.sites, {block:[], allow:[]});
assert.strictEqual(kid.history[0].action, 'عودة إلى الإعدادات العامة');
const real = C.deviceFromAgent({ip:'192.168.1.50', mac:'aa:bb:cc:00:00:09', name:'--'});
assert.strictEqual(real.online, true);
assert.strictEqual(real.ssid, '--');
assert.strictEqual(C.emptyNetwork().devices.length, 0, 'real mode empty until modem data');
console.log('NETPRO PER-DEVICE CORE TESTS PASSED');

// Single agent-health classification: old != stopped.
assert.strictEqual(C.compareVersion("2.3.1", "3.15.0"), -1);
assert.strictEqual(C.compareVersion("3.15.0", "3.15.0"), 0);
let oldH = C.agentHealth({base:"http://127.0.0.1:8765",status:{version:"2.3.1",paired:true}}, "3.15.0");
assert.deepStrictEqual([oldH.kind, oldH.running, oldH.old, oldH.label],
  ["old", true, true, "الوسيط يعمل لكنه إصدار قديم"]);
let curH = C.agentHealth({base:"http://127.0.0.1:8765",status:{version:"3.15.0",paired:true}}, "3.15.0");
assert.deepStrictEqual([curH.kind, curH.running, curH.old], ["current", true, false]);
let stopH = C.agentHealth(null, "3.15.0");
assert.deepStrictEqual([stopH.kind, stopH.running, stopH.label], ["stopped", false, "الوسيط متوقف"]);
console.log('NETPRO AGENT HEALTH TESTS PASSED');

// v2.7 services + dynamic dashboard
assert.strictEqual(C.MODES.length,5);
const svcNet=C.demoNetwork(); const mode=C.applyMode(svcNet,'kids-sleep');
assert.strictEqual(svcNet.services.mode,'kids-sleep');
assert.strictEqual(svcNet.ssids[2].schedule.off,'21:00');
let alerts=C.evaluateAlerts({internet:true,deviceMacs:['AA']},{internet:false,signalDbm:-80,temperatureC:72,deviceMacs:['AA','BB']},'2026-12-18T00:00:00');
assert.deepStrictEqual(alerts.map(a=>a.kind),['outage','weak-signal','new-device','temperature']);
let hist=C.recordSpeed([],{down:100,up:30,ping:10,at:new Date().toISOString()});
assert.strictEqual(hist[0].down,100);
const rep=C.weeklyReport(C.demoServices(),svcNet.devices,Date.now());
assert.ok(rep.avgDown>0&&rep.topUsage[0].name.includes('تلفاز'));
const backup=C.makeBackup(svcNet);
assert.ok(!JSON.stringify(backup).toLowerCase().includes('password'));
const restored=C.emptyNetwork(); C.restoreBackup(restored,backup);
assert.strictEqual(restored.ssids.length,3);
assert.throws(()=>C.restoreBackup(restored,{product:'x'}));
const payload=C.wifiQrPayload('Guest;Net','pass:123');
assert.ok(payload.includes('Guest\\;Net')&&payload.includes('pass\\:123'));
const qr=C.qrMatrix(payload); assert.ok(qr.length>=21&&qr.length%4===1);
assert.strictEqual(qr[0].slice(0,7).join(''),'1111111');
assert.strictEqual(C.coverageVerdict(C.demoServices().coverage).weak.length,1);
const snap=C.dashboardSnapshot(svcNet,{kind:'current',running:true},new Date());
assert.strictEqual(snap.demo,true); assert.ok(snap.next&&snap.mode);
const emptySnap=C.dashboardSnapshot(C.emptyNetwork(),null,new Date());
assert.strictEqual(emptySnap.speed,null); assert.strictEqual(emptySnap.devicesActive,null);
console.log('NETPRO V2.7 SERVICES CORE TESTS PASSED');
// SaaS engine: RBAC, trial, service gating, payment-only activation, stats
assert.strictEqual(C.hasPermission("super_admin","anything"),true);
assert.strictEqual(C.hasPermission("support","payments.manage"),false);
assert.strictEqual(C.hasPermission("finance_manager","payments.manage"),true);
assert.strictEqual(C.effectiveSubscriptionStatus({status:"trial",trialEndsAt:Date.now()-1}),"expired");
assert.strictEqual(C.trialNotice({status:"trial",trialEndsAt:Date.now()+2*86400000}).kind,"ending");
assert.strictEqual(C.canUseService({subscription:{status:"active",expiresAt:Date.now()+86400000},plan:{services:["wifi"]},serviceId:"speed"}).allowed,false);
assert.strictEqual(C.canUseService({isOwner:true,serviceId:"speed"}).allowed,true);
assert.strictEqual(C.paymentActivation({planId:"basic"},false).activate,false);
assert.strictEqual(C.paymentActivation({planId:"basic"},true).activate,true);
const st=C.saasStats([{status:"active",planName:"العائلية"},{status:"trial",trialEndsAt:Date.now()+86400000,planName:"الأساسية"},{archived:true,status:"active"}],[],[{kind:"revenue",amount:100},{kind:"reversal",amount:20}]);
assert.deepStrictEqual([st.total,st.active,st.trial,st.netRevenue,st.bestPlan],[2,1,1,80,"العائلية"]);
console.log("NETPRO SAAS CORE TESTS PASSED");

// Central business management v3.15.0
assert.strictEqual(C.BUSINESS_MODULES.length,8);
assert.strictEqual(C.POLICY_TITLES.length,17);
assert.strictEqual(C.DEFAULT_ROLES.filter(r=>r.id!=="subscriber").length,10);
assert.strictEqual(C.hasPermission("auditor","finance.manage"),false);
assert.strictEqual(C.hasPermission("finance_manager","finance.manage"),true);
const ex=C.executiveStats([{status:"active",expiresAt:Date.now()+86400000,paidAmount:120,billing:"monthly"}],[],[{kind:"revenue",amount:120,at:new Date().toISOString()}],[{module:"finance",kind:"مصروف",amount:20},{module:"governance",kind:"سياسة",title:C.POLICY_TITLES[0]}], [{status:"مفتوح"}]);
assert.deepStrictEqual([ex.mrr,ex.arr,ex.expenses,ex.netProfit,ex.policies,ex.openTickets],[120,1440,20,100,1,1]);
assert.ok(C.businessCsv([{module:"finance",kind:"مصروف",title:'أ "ب"',amount:5}]).includes('""'));
// v3.15.0 no free plan policy: basic-only trial, annual coupon, paid term honoured
assert.deepStrictEqual(C.trialServicesFor(C.SERVICE_CATALOG.map(x=>x.id)), C.BASIC_TRIAL_SERVICES);
assert.strictEqual(C.canUseService({subscription:{status:"trial",trialEndsAt:Date.now()+86400000},serviceId:"speed"}).allowed,false);
assert.strictEqual(C.canUseService({subscription:{status:"trial",trialEndsAt:Date.now()+86400000},serviceId:"wifi"}).allowed,true);
assert.strictEqual(C.couponAppliesTo({billingScope:"annual"},"annual"),true);
assert.strictEqual(C.couponAppliesTo({billingScope:"annual"},"monthly"),false);
let annualCoupon=C.subscriptionPricing({price:19,annualPrice:null},"annual",10,{discountPercent:20,billingScope:"annual"});
assert.strictEqual(annualCoupon.basePrice,228); assert.strictEqual(annualCoupon.discountPercent,20); assert.strictEqual(annualCoupon.finalPrice,182);
assert.strictEqual(C.effectiveSubscriptionStatus({status:"cancelled",expiresAt:Date.now()+86400000,autoRenew:false}),"active");
assert.strictEqual(C.effectiveSubscriptionStatus({status:"cancelled",expiresAt:Date.now()-1000}),"cancelled");
console.log("NETPRO CENTRAL BUSINESS TESTS PASSED");
