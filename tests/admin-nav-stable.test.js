// v3.28.26 admin nav buttons must not flicker/disappear on refresh
const fs=require('fs'),assert=require('assert');
const idx=fs.readFileSync('index.html','utf8'),js=fs.readFileSync('assets/hussein-design.js','utf8');
assert(js.includes('"s12","s13"]'),'s13 in admin ROLE_SCREENS');
assert(idx.includes('role-admin-hint')&&idx.includes('.admin-nav{display:none!important}'));
assert((idx.match(/admin-nav/g)||[]).length>=4,'admin buttons marked');
for(const t of ['النظام المالي والاشتراكات','الإدارة المالية','إدارة المشتركين','كل الخدمات'])assert(idx.includes(t),t);
assert(idx.includes('v3.28.26'));
console.log('admin-nav-stable PASS');
