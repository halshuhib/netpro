const fs=require('fs'),assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const js=fs.readFileSync('assets/hussein-design.js','utf8');
const plus=fs.readFileSync('assets/services-plus.js','utf8');
// v3.28.17 independent page per service
assert(html.includes('id="s11"')&&html.includes('servicePageBody')&&html.includes('رجوع للخدمات'));
assert((html.match(/backToServices\(\)/g)||[]).length>=2,'back button top+bottom');
const pages=[...js.matchAll(/^ "([a-z-]+)":\{(?:el|cardOf):"([A-Za-z]+)"/gm)];
assert.strictEqual(pages.length,28,'28 independent service pages, got '+pages.length);
const catalog=[...js.matchAll(/\["([a-z-]+)","[^"]+"\] \]/g)];
for(const [,id,el] of pages){
  assert(html.includes('id="'+el+'"')||js.includes('"'+el+'"')||plus.includes('"'+el+'"')||js.includes("id='"+el+"'")||plus.includes("card(\""+el+"\""),id+' tool '+el+' exists');
  assert(js.includes('"'+id+'":{'),id+' page defined');
}
for(const x of ['window.openService','window.backToServices','restoreServiceTool','servicePageTitle','showScreenByIndex("s11",9)'])
  assert(js.includes(x),x);
const openBody=js.slice(js.indexOf('window.openService'),js.indexOf('window.renderAllServices'));
assert(!openBody.includes('scrollIntoView'),'openService must not scroll within a generic page');
console.log('SERVICE PAGES TESTS PASSED: 28/28');
// v3.28.26 finance independent main-menu page
assert(html.includes('data-screen="s12"')&&html.includes('🏦 الإدارة المالية')&&html.includes('id="s12"'));
assert(html.indexOf('id="financePanel"')>html.indexOf('id="s12"'),'financePanel inside independent page');
assert(js.includes('window.openFinancePage'));
console.log('FINANCE PAGE TESTS PASSED');
// v3.28.46 runtime regression: hussein-design.js exports NP_BRIDGE and services-plus.js mounts all plus* cards cleanly
const vm=require('vm');
assert(js.includes('window.NP_BRIDGE='),'hussein-design.js must export window.NP_BRIDGE');
for(const key of ['getState','setServiceState','esc','toast','req','pair','busy','pickFive','download','csvCell'])
  assert(js.includes(key+':'),'NP_BRIDGE missing '+key);
const els=new Map();
function makeEl(id,tag='div'){
  const o={id,tagName:tag.toUpperCase(),_h:'',textContent:'',value:'',checked:false,className:'',style:{},dataset:{},children:[],parentNode:null,nextSibling:null,
    classList:{_s:new Set(),add(c){this._s.add(c)},remove(c){this._s.delete(c)},contains(c){return this._s.has(c)}},
    set innerHTML(v){this._h=String(v);for(const m of this._h.matchAll(/\bid=["']([^"']+)["']/g))if(!els.has(m[1])){const c=makeEl(m[1]);c.parentNode=this;els.set(m[1],c);}},
    get innerHTML(){return this._h;},
    appendChild(c){this.children.push(c);c.parentNode=this;if(c.id)els.set(c.id,c);return c;},
    insertBefore(c){this.children.push(c);c.parentNode=this;if(c.id)els.set(c.id,c);return c;},
    closest(){return makeEl('card');},querySelector(){return null;},querySelectorAll(){return [];},getAttribute(){return null;},addEventListener(){},setAttribute(){}};
  return o;
}
for(const id of ['s3','s4','s5','scheduleTarget','paidSpeedResult','devicesBody','qrBox','speedHistoryList','freeToolResult']){const e=makeEl(id);e.parentNode=makeEl(id+'_p');els.set(id,e);}
const sbx={console,setTimeout,clearTimeout,Math,Date,JSON,Object,Array,String,Number,RegExp,Promise,Error,
  localStorage:{_d:{},getItem(k){return this._d[k]||null},setItem(k,v){this._d[k]=String(v)},removeItem(k){delete this._d[k]}},
  document:{readyState:'complete',activeElement:null,getElementById(id){return els.get(id)||null},createElement(t){return makeEl('',t)},querySelector(){return null},querySelectorAll(){return []},addEventListener(){}},
  navigator:{userAgent:'Test',clipboard:null},Notification:{permission:'default'},URL:{createObjectURL(){return 'blob:t'},revokeObjectURL(){}},Blob:function(){}};
sbx.window=sbx;
sbx.window.NP_BRIDGE={getState:()=>null,setServiceState:()=>{},esc:x=>String(x==null?'':x),toast:()=>{},req:()=>Promise.resolve({}),pair:()=>Promise.resolve({}),busy:()=>()=>{},pickFive:n=>(n&&n[1])||null,download:()=>{},csvCell:x=>String(x),renderSchedules:()=>{}};
sbx.window.serviceAccess=()=>({allowed:true});sbx.window.guardService=()=>true;sbx.window.applyServiceLocks=()=>{};sbx.window.refreshServices=()=>Promise.resolve({});
vm.runInNewContext(plus,sbx,{filename:'services-plus.js'});
const mustExist=['plusPrayer','plusModes','plusGroups','plusLimits','plusSites','plusAlerts','plusScreenReport','plusReport','plusSecurity','plusCoverage','plusPrioritySupport','plusRemoteTech','plusReboot','plusWifiPwd','plusBackup','plusWeeklyTimetable','scheduleDays'];
for(const id of mustExist)assert(els.has(id),'services-plus failed to mount #'+id);
assert(els.get('scheduleTarget').innerHTML.includes('all-wifi'),'scheduleTarget missing all-wifi');
assert(els.get('weeklyReportOut').innerHTML.includes('تقرير NetPro الأسبوعي'),'weeklyReportOut empty');
sbx.window.renderPlus();
assert.strictEqual(els.get('s4').children.length,1,'s4 must not duplicate plus wrapper');
console.log('SERVICES-PLUS RUNTIME TESTS PASSED: '+mustExist.length+'/'+mustExist.length+' mounted');
