(function(root,factory){
  if(typeof module==="object"&&module.exports)module.exports=factory();
  else root.NetProConsoleData=factory();
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  function minutes(t){
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(t)))return null;
    var a=t.split(":");return Number(a[0])*60+Number(a[1]);
  }
  function inWindow(profile,date){
    var a=minutes(profile.start),b=minutes(profile.end),d=date.getDay(),m=date.getHours()*60+date.getMinutes();
    var days=Array.isArray(profile.days)?profile.days:[0,1,2,3,4,5,6];
    if(a===null||b===null||a===b)return false;
    if(a<b)return days.indexOf(d)!==-1&&m>=a&&m<b;
    return (days.indexOf(d)!==-1&&m>=a)||(days.indexOf((d+6)%7)!==-1&&m<b);
  }
  function recent(history){
    return (Array.isArray(history)?history:[]).filter(function(x){
      return x&&!x.demo&&Number.isFinite(x.down)&&x.down>=0&&Number.isFinite(x.up)&&x.up>=0;
    }).slice(-30);
  }
  function csv(history){
    function n(v){return Number.isFinite(v)&&v>=0?String(v):"";}
    var rows=["timestamp,download_mbps,upload_mbps,ping_ms"];
    recent(history).forEach(function(x){
      var d=new Date(x.at);if(!Number.isFinite(d.getTime()))return;
      rows.push([d.toISOString(),n(x.down),n(x.up),n(x.ping)].join(","));
    });
    return rows.join("\r\n")+"\r\n";
  }
  return {minutes:minutes,inWindow:inWindow,recent:recent,csv:csv};
});
