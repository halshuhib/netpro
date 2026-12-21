const fs=require('fs'),assert=require('assert');
const js=fs.readFileSync('assets/hussein-design.js','utf8');
const html=fs.readFileSync('index.html','utf8');
// v3.28.38 (Hussein): source is Al Arabiya — official tech feed first,
// site-restricted fallback disclosed because alarabiya.net blocks fetching.
assert(js.includes('alarabiya.net/feed/rss2/ar/technology.xml'),'official Al Arabiya tech feed first');
assert(js.includes('site:alarabiya.net'),'fallback restricted to alarabiya.net');
assert(js.includes('المصدر: العربية.نت'),'source disclosed as Al Arabiya');
assert(js.includes('cache:"no-store"')&&js.includes('"&_="+Date.now()'),'live fetch, no stale cache');
assert(js.includes('Asia/Riyadh')&&js.includes('دون تاريخ من المصدر'),'Riyadh date/time per item, honest missing date');
assert(js.includes('آخر تحديث للأخبار')&&js.includes('تحديث الأخبار'),'refresh button + last-updated stamp');
assert(js.includes('netpro_tech_news_last')&&js.includes('تعذر تحديث الأخبار الآن'),'honest stale fallback');
assert(js.includes('.sort(function(a,b)'),'newest first');
// Daily tip rotates by Riyadh calendar date and shows its date.
assert(js.includes('npRiyadhYmd')&&js.includes('npTipDateAr'),'tip by Riyadh date with date shown');
assert(html.includes('v3.28.38'),'version bumped');
console.log('LIVE NEWS TESTS PASSED');
