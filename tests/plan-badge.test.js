// v3.28.43 (Hussein): plan badge under the sidebar title + mobile header,
// symbolising the current plan from the real subscription, live-updated.
const fs=require('fs'),assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const js=fs.readFileSync('assets/hussein-design.js','utf8');
const cloud=fs.readFileSync('assets/cloud.js','utf8');
assert(html.includes('v3.28.43'),'version bumped');
// badge hosts: sidebar (under NetPro Portal title) and mobile header
assert(html.includes('id="planBadgeSidebar"'),'sidebar badge host');
assert(html.includes('id="planBadgeMobile"'),'mobile badge host');
assert(html.indexOf('planBadgeSidebar')>html.indexOf('إدارة الشبكة المنزلية'),
 'sidebar badge sits under the title');
assert(html.indexOf('planBadgeSidebar')<html.indexOf('القائمة الرئيسية'),
 'sidebar badge above the main menu');
// every role/state has its symbol, colour and label
for(const x of ['window.renderPlanBadge','Administrator — كل الخدمات',
 'زائر — اشترك للبدء','تجربة 14 يومًا','انتهى الاشتراك','تجديد / ترقية',
 'حساب محظور','🥈','🥇','🔵','🛡️','🎁','⛔','goPlansFromBadge'])
 assert(js.includes(x),x);
// no owner label on the badge
const badge=js.slice(js.indexOf('window.renderPlanBadge'),js.indexOf('if(document.readyState'));
assert(!badge.includes('مالك المنصة'),'no owner label');
// click goes to plans/account
assert(js.includes('showScreenByIndex("s6",5)'),'badge click opens plans');
// live update without refresh: own-doc watcher wired into greeting
assert(cloud.includes('watchSubscriber')&&cloud.includes('onSnapshot'),
 'cloud live watcher');
assert(js.includes('cloud().watchSubscriber(u.uid,showSub)'),
 'watcher updates badge/locks on approval');
// badge re-renders on role, greeting and plan-rule changes
assert((js.match(/renderPlanBadge\(\)/g)||[]).length>=6,'badge refresh hooks');
console.log('PLAN BADGE TESTS PASSED');
