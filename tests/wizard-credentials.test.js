const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const src=fs.readFileSync("assets/app.js","utf8");
const run=src.slice(src.indexOf("  function wizRun()"),src.indexOf('  $("#wizNext").onclick = wizRun;'));
assert(run.includes("submittedCreds"));
function simulate(password){
  let form={address:"192.168.8.1",username:"",password},renders=0,sent=null,status={};
  const ctx={
    wiz:{step:3,busy:false,steps:[{},{},{},{state:"active"}],modem:{selection:"H155"}},
    agentOriginAllowed:()=>true,
    collectModemCreds:()=>({...form}),
    wizRender:()=>{renders++;form.password="";},
    $:()=>status,
    agentPost:(path,creds)=>{sent={path,password:creds.password};return Promise.resolve({ok:true});},
    wizDone:()=>{},wizFail:()=>{},modemFailureHint:()=>"",Error
  };
  vm.runInNewContext(run+";wizRun();",ctx);
  return {renders,sent,status};
}
const valid=simulate("test-only-password");
assert.equal(valid.sent.path,"/api/modem/connect");
assert.equal(valid.sent.password,"test-only-password");
const empty=simulate("");
assert.equal(empty.renders,0);
assert.equal(empty.sent,null);
console.log("Modem wizard credential regression passed");
