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
// v3.28.18 finance independent main-menu page
assert(html.includes('data-screen="s12"')&&html.includes('🏦 الإدارة المالية')&&html.includes('id="s12"'));
assert(html.indexOf('id="financePanel"')>html.indexOf('id="s12"'),'financePanel inside independent page');
assert(js.includes('window.openFinancePage'));
console.log('FINANCE PAGE TESTS PASSED');
