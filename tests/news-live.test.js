const fs=require('fs'),assert=require('assert');
const js=fs.readFileSync('assets/hussein-design.js','utf8');
const html=fs.readFileSync('index.html','utf8');
// v3.28.40 (Hussein): source is Asharq Al-Awsat newspaper — official feed
// fetched directly first, reader-proxy fallback disclosed in the UI.
assert(js.includes('https://aawsat.com/feed'),'official Asharq Al-Awsat feed');
assert(!js.includes('alarabiya'),'Al Arabiya source fully replaced');
assert(js.includes('المصدر: صحيفة الشرق الأوسط'),'source disclosed as Asharq Al-Awsat');
assert(js.includes('NP_NEWS_TECH')&&js.includes('npNewsKeep'),'technology/science items only');
assert(js.includes('cache:"no-store"')&&js.includes('Date.now()'),'live fetch, no stale cache');
assert(js.includes('Asia/Riyadh')&&js.includes('دون تاريخ من المصدر'),'Riyadh date/time per item, honest missing date');
assert(js.includes('آخر تحديث للأخبار')&&js.includes('تحديث الأخبار'),'refresh button + last-updated stamp');
assert(js.includes('netpro_tech_news_last')&&js.includes('تعذر تحديث الأخبار الآن'),'honest stale fallback');
assert(js.includes('last.source==="aawsat"'),'stale cache from previous source never shown');
assert(js.includes('.sort(function(a,b)'),'newest first');
// Daily tip rotates by Riyadh calendar date and shows its date.
assert(js.includes('npRiyadhYmd')&&js.includes('npTipDateAr'),'tip by Riyadh date with date shown');
assert(html.includes('v3.28.40'),'version bumped');
console.log('LIVE NEWS TESTS PASSED');
