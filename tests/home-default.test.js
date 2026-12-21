const fs=require('fs'),assert=require('assert');
const js=fs.readFileSync('assets/hussein-design.js','utf8');
const html=fs.readFileSync('index.html','utf8');
// v3.28.40 (Hussein): home is default on open/refresh for every role,
// explicit deep link respected, explicit login still goes to dashboard.
assert(js.includes('home page is the default on open/refresh'),'home default rule');
assert(js.includes('if(restore){var deep='),'restore path goes home');
assert(js.includes('showScreenByIndex("s1",0)'),'home screen s1');
assert(js.includes('allowed.indexOf(deep)>=0'),'deep link respected only if allowed');
assert(js.includes('applyRole(u);goDashboard();'),'explicit login still dashboard');
assert(html.includes('id="s1" class="screen active'),'home active in initial HTML');
assert(html.includes('v3.28.40'),'version bumped');
console.log('HOME DEFAULT TESTS PASSED');
