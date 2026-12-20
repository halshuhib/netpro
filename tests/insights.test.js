const assert = require("node:assert/strict");
const I = require("../assets/insights.js");
const now = Date.parse("2026-12-20T12:00:00Z");
const day = 86400000;
assert.deepEqual(I.capacity({video:2,meeting:1,browse:1}), {
  sessions:4,down:57,up:7,recommendedDown:75,recommendedUp:10
});
assert.equal(I.capacity({video:-3,hd:200,meeting:"bad"}).sessions,100);
const history = [
  {at:new Date(now-day).toISOString(),down:50,up:10,ping:90},
  {at:new Date(now-2*day).toISOString(),down:100,up:20,ping:30},
  {at:new Date(now-10*day).toISOString(),down:80,up:15,ping:40},
  {at:new Date(now-day).toISOString(),down:999,demo:true},
  {at:"invalid",down:999},
  {at:new Date(now+day).toISOString(),down:999}
];
const alerts = [{at:new Date(now-day).toISOString(),kind:"outage"},
  {at:new Date(now-day).toISOString(),kind:"new-device",demo:true}];
const r=I.report(history,alerts,7,now);
assert.equal(r.samples,2);
assert.equal(r.down.median,75);
assert.equal(r.ping.p95,87);
assert.equal(r.outages,1);
assert.equal(r.newDevices,0);
assert.equal(I.report(history,alerts,30,now).samples,3);
const comparison=I.report([{at:new Date(now-day).toISOString(),down:80},
  {at:new Date(now-9*day).toISOString(),down:40}],[],7,now);
assert.equal(comparison.previousSamples,1);
assert.equal(comparison.downChangePercent,100);
assert.equal(I.report([],[],7,now).down.median,null);
assert.equal(I.csv(r).split("\r\n").length,4);
assert(!I.csv(r).includes("999"));
const inventory=I.inventoryCsv([{name:"=1+1",mac:"AA:BB",ip:"192.168.1.2",online:true}]);
assert(inventory.includes('"\'=1+1"'));
assert(inventory.includes('"yes"'));
console.log("NetPro service center tests passed");
