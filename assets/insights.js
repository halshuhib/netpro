// Local calculations for the service center. No network requests or storage.
(function(root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NetProInsights = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  var activities = [
    { id:"video", label:"فيديو 4K", down:25, up:1 },
    { id:"hd", label:"فيديو HD", down:8, up:1 },
    { id:"meeting", label:"اجتماع مرئي", down:4, up:4 },
    { id:"gaming", label:"ألعاب عبر الإنترنت", down:5, up:2 },
    { id:"browse", label:"تصفح واستخدام عادي", down:3, up:1 }
  ];
  function capacity(counts) {
    var down=0, up=0, sessions=0;
    activities.forEach(function(a) {
      var n=Number(counts && counts[a.id]);
      n=Number.isFinite(n)?Math.min(100,Math.max(0,Math.floor(n))):0;
      down+=n*a.down; up+=n*a.up; sessions+=n;
    });
    return {sessions:sessions, down:down, up:up,
      recommendedDown:Math.ceil(down*1.3), recommendedUp:Math.ceil(up*1.3)};
  }
  function percentile(values, p) {
    if (!values.length) return null;
    var sorted=values.slice().sort(function(a,b){return a-b;});
    var pos=(sorted.length-1)*p, lo=Math.floor(pos), hi=Math.ceil(pos);
    return Math.round((sorted[lo]+(sorted[hi]-sorted[lo])*(pos-lo))*10)/10;
  }
  function report(history, alerts, days, now) {
    now=Number.isFinite(now)?now:Date.now();
    days=days===30?30:7;
    var start=now-days*86400000;
    function inRange(x) { var t=Date.parse(x && x.at); return Number.isFinite(t)&&t>=start&&t<=now; }
    var samples=(Array.isArray(history)?history:[]).filter(function(x){
      return x && !x.demo && inRange(x) && typeof x.down==="number" && Number.isFinite(x.down) && x.down>=0;
    }).sort(function(a,b){return Date.parse(a.at)-Date.parse(b.at);});
    var events=(Array.isArray(alerts)?alerts:[]).filter(function(x){return x&&!x.demo&&inRange(x);});
    function stats(key) {
      var v=samples.map(function(x){return x[key];}).filter(function(x){return typeof x==="number"&&Number.isFinite(x)&&x>=0;});
      return {count:v.length, median:percentile(v,0.5), p95:percentile(v,0.95)};
    }
    var down=stats("down"), up=stats("up"), ping=stats("ping");
    var previous=(Array.isArray(history)?history:[]).filter(function(x){
      var t=Date.parse(x && x.at);
      return x&&!x.demo&&Number.isFinite(t)&&t>=start-days*86400000&&t<start&&
        typeof x.down==="number"&&Number.isFinite(x.down)&&x.down>=0;
    });
    var previousDown=percentile(previous.map(function(x){return x.down;}),0.5);
    var change=previousDown!==null&&previousDown>0&&down.median!==null ?
      Math.round((down.median-previousDown)/previousDown*1000)/10 : null;
    var outages=events.filter(function(x){return x.kind==="outage";}).length;
    var newDevices=events.filter(function(x){return x.kind==="new-device";}).length;
    var tips=[];
    if(samples.length<3) tips.push("أجرِ ثلاثة قياسات على الأقل في أوقات مختلفة لتحسين المقارنة.");
    if(ping.median!==null && ping.median>=80) tips.push("جرّب اتصال كابل وقارن البنق في وقت الازدحام.");
    if(down.median!==null && down.median>0 && percentile(samples.map(function(x){return x.down;}),0.1)<down.median*0.6)
      tips.push("توجد قياسات منخفضة مقارنة بالوسيط. قارن القياس قرب المودم وعبر الكابل.");
    if(outages) tips.push("راجع توصيلات الخط وسجل مزود الخدمة عند أوقات الانقطاع المسجلة.");
    return {days:days,from:new Date(start).toISOString(),to:new Date(now).toISOString(),
      samples:samples.length,down:down,up:up,ping:ping,outages:outages,newDevices:newDevices,
      previousSamples:previous.length,previousDown:previousDown,downChangePercent:change,
      tips:tips,measurements:samples};
  }
  function csv(report) {
    // Export only validated numeric readings and ISO timestamps.
    var rows=["timestamp,download_mbps,upload_mbps,ping_ms"];
    report.measurements.forEach(function(x){
      function num(v){return typeof v==="number"&&Number.isFinite(v)&&v>=0?String(v):"";}
      rows.push([new Date(x.at).toISOString(),num(x.down),num(x.up),num(x.ping)].join(","));
    });
    return rows.join("\r\n")+"\r\n";
  }
  function inventoryCsv(devices) {
    function cell(value) {
      var s=String(value==null?"":value);
      if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;
      return '"'+s.replace(/"/g,'""')+'"';
    }
    var rows=[["name","mac","ip","group","last_seen","observed"]];
    (Array.isArray(devices)?devices:[]).forEach(function(d){
      rows.push([d.label||d.name,d.mac,d.ip,d.group,d.lastSeen,d.online?"yes":"no"]);
    });
    return rows.map(function(row){return row.map(cell).join(",");}).join("\r\n")+"\r\n";
  }
  return {activities:activities,capacity:capacity,report:report,csv:csv,inventoryCsv:inventoryCsv};
});
