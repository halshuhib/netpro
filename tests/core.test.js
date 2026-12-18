const assert = require("assert");
const C = require("../assets/core.js");
assert.strictEqual(C.VERSION, "2.3.1");
// support verdicts are honest: nothing proven yet
assert.strictEqual(C.supportVerdict("huawei-lg8245x6").level, "partial");
assert.strictEqual(C.supportVerdict("other").level, "unknown");
assert.strictEqual(C.supportVerdict("nope").canSubscribe, false);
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
