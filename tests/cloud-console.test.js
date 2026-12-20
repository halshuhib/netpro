const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
let user={uid:"tenant-a",email:"test@example.org"},docs=new Map();
const db={
  doc(path){return {path,get:async()=>snapshot(path)};},
  async runTransaction(fn){
    const writes=[];
    const result=await fn({get:async ref=>snapshot(ref.path),set:(ref,data)=>writes.push([ref.path,data])});
    writes.forEach(([path,data])=>docs.set(path,data));return result;
  }
};
function snapshot(path){return {exists:docs.has(path),data:()=>docs.get(path)};}
const firebase={initializeApp:()=>({}),apps:[{}],auth:()=>({currentUser:user}),firestore:()=>db};
firebase.firestore.FieldValue={serverTimestamp:()=>({server:true})};
const context={firebase};vm.runInNewContext(fs.readFileSync("assets/cloud.js","utf8"),context);
const cloud=context.NetProCloud;
(async()=>{
  assert.equal(cloud.consoleIdentity(),"tenant-a");
  await assert.rejects(cloud.loadConsole("tenant-b"));
  assert.equal(await cloud.loadConsole("tenant-a"),null);
  const profiles=[{name:"Family",mac:"",start:"08:00",end:"21:00",days:[1]}];
  assert.equal(await cloud.saveConsole("tenant-a",profiles,0),1);
  assert.equal((await cloud.loadConsole("tenant-a")).revision,1);
  await assert.rejects(cloud.saveConsole("tenant-a",profiles,0),/تغيرت/);
  assert.equal(await cloud.saveConsole("tenant-a",profiles,1),2);
  user=null;
  assert.equal(cloud.consoleIdentity(),null);
  await assert.rejects(cloud.saveConsole("tenant-a",profiles,2));
  console.log("Firebase console sync tests passed");
})().catch(e=>{console.error(e);process.exitCode=1;});

