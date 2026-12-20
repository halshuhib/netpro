const fs=require('fs'),assert=require('assert');
const html=fs.readFileSync('index.html','utf8'),js=fs.readFileSync('assets/hussein-design.js','utf8');
assert(html.includes('cdn.tailwindcss.com')&&html.includes('NetPro Portal'));
assert(html.includes('v3.21.0')&&html.includes('192.168.8.1')&&html.includes('H155-381'));
assert(js.includes('/api/pair-auto')&&js.includes('/api/modem/detect')&&js.includes('/api/modem/connect'));
assert(!js.includes('تم ربط الشبكة مع المودم'));
console.log('HUSSEIN DESIGN + REAL LINK TESTS PASSED');
