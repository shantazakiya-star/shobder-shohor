/* শব্দের শহর — গেটওয়ে (স্ট্যাটিক)
   ড্যাশবোর্ডের পাবলিক /api/stories থেকে গল্প আসে (fetch); ড্যাশবোর্ড
   না-জাগলে বা নেট না থাকলে ফিড খালি থাকে — পুরনো STORIES অ্যারে
   শুধু ফলব্যাক। আলাদা গল্পের তালিকার পাতা নেই — ফিডই আছে, আর
   লেখকের প্রোফাইলে তার গল্পগুলো ফিডের মতোই আসে। */

'use strict';

/* ---------- ঠিকানা ---------- */
var ADS_API_URL = 'https://shobder-shohor-dashboard.onrender.com';
var STORIES_URL = ADS_API_URL + '/api/stories';
var LETTERS_URL = ADS_API_URL + '/api/letters';
var DONATIONS_URL = ADS_API_URL + '/api/donations';
var WRITERS_API_URL = ADS_API_URL + '/api/writers';
var HEALTH_URL = ADS_API_URL + '/health';
var ADS_URL = ADS_API_URL + '/api/ads';
var ADVERTISE_URL = ADS_API_URL + '/advertise';
var JOIN_URL = ADS_API_URL + '/join';
var LOGIN_URL = ADS_API_URL + '/'; /* লেখক লগইন — ড্যাশবোর্ডের মুখেই লগইন */
var FB_PAGE_URL = 'https://www.facebook.com/61570767668269';
var DASHBOARD_URL = ADS_API_URL;

/* ---------- গল্পের তথ্য ----------
   আপাতত খালি — লাইব্রেরিতে কোনো গল্প নেই (v13-এর মতোই)।
   গল্পের আকার (ড্যাশবোর্ড থেকে এলে):
   { id, title, author, synopsis, genre: 'romantic'|'drama'|'thriller'|'letter',
     coverVariant: 1|2, createdAt: মিলিসেকেন্ড, status: 'চলমান'|'সমাপ্ত',
     featured: true|false,
     chapters: [{ id, title, body }],
     comments: [{ id, name, text, createdAt, likes, replies: [{ id, name, text, createdAt, likes }] }] } */
var STORIES = [];

var LAZY_STEP = 4;      /* v13: একবারে ৪টি পোস্ট */
var AD_EVERY_POSTS = 4; /* তারপর প্রতি ৪টি পোস্ট পর বিজ্ঞাপন স্লট — হাউস বিজ্ঞাপনও ঘুরে ঘুরে আসে */
var AD_FIRST_AFTER = 2; /* প্রথম স্লট ২টি পোস্ট পরেই — ডেমো/পেইড বিজ্ঞাপন চোখে পড়ে, তারপর ৪ পরপর (স্প্যাম নয়) */
var GENRES = [
  { key: 'all', label: 'সব' },
  { key: 'romantic', label: 'রোমান্টিক' },
  { key: 'drama', label: 'নাটকীয়' },
  { key: 'thriller', label: 'রহস্য' },
  { key: 'letter', label: 'চিঠি' }
];
var GENRE_LABEL = { romantic: 'রোমান্টিক', drama: 'নাটকীয়', thriller: 'রহস্য', letter: 'চিঠি' };

/* ---------- স্থানীয় অবস্থা (শুধু এই ডিভাইসে থাকে) ---------- */
var LS_KEY = 'shobder-shohor-local-v1';
var local = { reactions: {}, bookmarks: {}, comments: {}, commentLikes: {}, progress: {}, name: '' };
try {
  var saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
  if (saved) local = saved;
} catch (e) {}
/* পুরনো একটিমাত্র লাইক (boolean) থাকলে সেটাই 'like' রিঅ্যাকশন হয়ে যায় */
if (local.likes && !local.reactions) {
  local.reactions = {};
  Object.keys(local.likes).forEach(function (id) { if (local.likes[id]) local.reactions[id] = 'like'; });
  delete local.likes;
  persist();
}
if (!local.reactions) local.reactions = {};
/* পাঠকের স্থায়ী পরিচয়-চাবি — নাম ছাড়া প্রতিক্রিয়া/মন্তব্য ডিডুপের জন্য */
if (!local.readerId) {
  local.readerId = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  persist();
}
function persist() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(local)); } catch (e) {}
}

/* ---------- বাংলা সংখ্যা ও সময় ---------- */
var BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
function toBn(n) { return String(n).replace(/[0-9]/g, function (d) { return BN_DIGITS[+d]; }); }
function compactBn(n) { n = +n || 0; return n >= 1000 ? toBn(Math.round(n / 1000)) + 'k' : toBn(n); }
function relTime(ts) {
  var s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return 'এইমাত্র';
  var m = Math.floor(s / 60);
  if (m < 60) return toBn(m) + ' মিনিট আগে';
  var h = Math.floor(m / 60);
  if (h < 24) return toBn(h) + ' ঘণ্টা আগে';
  var d = Math.floor(h / 24);
  if (d < 30) return toBn(d) + ' দিন আগে';
  return new Date(ts).toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' });
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/* ---------- গল্পের লেখা — ফেসবুকের মতো ভেসে চলা অনুচ্ছেদ ----------
   BEGIN STORY TEXT
   জমা লেখায় প্রতিটা বাক্য আলাদা লাইনে থাকে, আর প্রতিটা পর্বের গোড়ায়
   তথ্যের তিন লাইন থাকে (লেখা / পর্ব / কপি-নিষেধ)। দেখানোর সময়:
   তথ্যের লাইনগুলো গল্পের মুখ থেকে সরিয়ে ছোট ম্লান মেটা হিসেবে ওপরে
   রাখা হয়; একটানা লাইনগুলো জোড়া লেগে অনুচ্ছেদ হয় (ফাঁকা লাইন =
   নতুন অনুচ্ছেদ)। জমা লেখা একটুও বদলায় না — শুধু দেখানোটা বদলায়। */
function isBylineLine(line) {
  if (/^লেখা\s*:/.test(line)) return true;
  if (/^পর্ব[-\s]*[০-৯0-9]+/.test(line)) return true;
  /* নিষেধ-নোটিশ: ❌ থাকলেই, বা 'কপি করা' + 'নিষিদ্ধ' দুটোই থাকলে —
     শুধু একটা শব্দ থাকলে গল্পের লাইন হতে পারে, তাই দুটোই চাই */
  if (line.indexOf('❌') !== -1) return true;
  if (line.indexOf('কপি করা') !== -1 && line.indexOf('নিষিদ্ধ') !== -1) return true;
  if (/^#/.test(line)) return true;
  return false;
}
function formatStoryText(raw) {
  var lines = String(raw || '').split(/\r?\n/);
  var byline = [];
  var i = 0;
  /* গোড়ার তথ্য-ব্লক: ফাঁকা লাইন পেরিয়ে শুধু তথ্যের লাইন নেওয়া */
  while (i < lines.length) {
    var t = lines[i].trim();
    if (!t) { i++; continue; }
    if (isBylineLine(t)) { byline.push(t); i++; continue; }
    break;
  }
  /* বাকি লেখা: একটানা লাইন জোড়া লেগে অনুচ্ছেদ; ফাঁকা লাইন ভাঙে।
     মাঝখানে পড়ে থাকা তথ্যের লাইনও (ক্রেডিট/নোটিশ) গল্প নয় — বাদ
     যায়, অনুচ্ছেদ ভাঙে না; তাই ঝলকে তা কোনোভাবেই আসতে পারে না। */
  var paras = [];
  var buf = [];
  for (; i < lines.length; i++) {
    var l = lines[i].trim();
    if (!l) {
      if (buf.length) { paras.push(buf.join(' ')); buf = []; }
      continue;
    }
    if (isBylineLine(l)) continue;
    buf.push(l);
  }
  if (buf.length) paras.push(buf.join(' '));
  /* একই তথ্যের লাইন দুবার থাকলেও একবারই দেখাবে — দুইবারের অপশন নেই */
  byline = byline.filter(function (t, idx) { return byline.indexOf(t) === idx; });
  /* ক্রেডিট/পর্বের সংখ্যাও বাংলায় — পর্ব 2 নয়, পর্ব ২ */
  return { byline: toBn(byline.join(' · ')), paras: paras };
}
/* ফিডের ঝলক — লেখকের লেখা প্রথম দুই লাইন (এন্টারে ভাঙা লাইনই লাইন)।
   তথ্যের লাইন বাদ; লেখকের এন্টারের ভাঙন থাকে — জোড়া লাগে না। */
function storyFirstLines(raw, n) {
  var lines = String(raw || '').split(/\r?\n/);
  var i = 0;
  /* গোড়ার তথ্য-ব্লক বাদ — formatStoryText-এর মতোই */
  while (i < lines.length) {
    var t = lines[i].trim();
    if (!t) { i++; continue; }
    if (isBylineLine(t)) { i++; continue; }
    break;
  }
  var out = [];
  var more = false;
  for (; i < lines.length; i++) {
    var l = lines[i].trim();
    if (!l) continue;
    /* মাঝের তথ্য-লাইনও বাদ — ঝলক/সারাংশে ক্রেডিট কখনো আসে না */
    if (isBylineLine(l)) continue;
    if (out.length < n) { out.push(l); continue; }
    more = true;
    break;
  }
  return { lines: out, hasMore: more };
}
function storyExcerpt(raw) {
  return storyFirstLines(raw, 2).lines.join('\n');
}
/* ঝলকের লাইন-নিয়ম — ছবিটাই সেফ মার্জিন (2026-12-06, বাধ্যতামূলক):
   লেখা ছবির শুরু থেকে শুরু, ছবির শেষ মাথায় গিয়ে শেষ; লাইন পুরো
   ভরার আগে পরের লাইনে যায় না; বড় শব্দ আস্তটাই নিচে নামে (মাঝখানে
   ভাঙে না, ছবির বাইরে যায় না)। প্রতি লাইনে ~১৮ শব্দ লক্ষ্য — শব্দ
   বড় হলে কম শব্দও চলবে, কারণ মাপটাই ঠিক করে কতটা ধরবে। দুই লাইন;
   দ্বিতীয় লাইনের শেষে দুই শব্দের মতো ফাঁকা রেখে সেখানেই "আরও পড়ুন"
   বসে। চাপলে পোস্টটা একই পাতায় ফেসবুকের মতো বড় হয়ে খোলে ("কম পড়ুন"
   চাপলে আবার দুই লাইনে ফেরে); অন্য কোনো পাতায় যায় না। */
var PREVIEW_TARGET_WORDS = 18;
var PREVIEW_MORE_RESERVE_WORDS = 2; /* ২য় লাইনে দুই শব্দের ফাঁকা */
var _pvSizer = null, _pvSpan = null, _pvMoreW = 60;
function previewSizer() {
  if (_pvSizer) return _pvSizer;
  var d = document.createElement('div');
  d.setAttribute('aria-hidden', 'true');
  d.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none;margin:0;padding:0;';
  var sp = document.createElement('span');
  sp.style.cssText = 'font-family:\'Noto Serif Bengali\',Georgia,serif;font-size:.98rem;line-height:1.9;white-space:normal;word-break:normal;overflow-wrap:normal;';
  var mo = document.createElement('span');
  mo.style.cssText = 'font-family:\'Noto Serif Bengali\',Georgia,serif;font-size:.8rem;line-height:1.5;white-space:nowrap;';
  mo.textContent = 'আরও পড়ুন';
  d.appendChild(sp); d.appendChild(mo);
  document.body.appendChild(d);
  _pvMoreW = mo.offsetWidth || 60;
  mo.style.display = 'none';
  _pvSizer = d; _pvSpan = sp;
  return d;
}
function previewTextWidth() {
  /* দেখা যাচ্ছে এমন প্রথম .post-text-এর আসল প্রস্থ; না থাকলে দেখা
     যাচ্ছে এমন প্রথম ফিডের প্রস্থ (লেখকের প্রোফাইলে #writerFeed) —
     শুধু প্রথম .feed নিলে হোম ফিড লুকোনো থাকলে ভুল প্রস্থ আসত;
     শেষে ভিউপোর্ট থেকে পাতার পাশের প্যাডিং (১২+১২) বাদ দিয়ে। */
  var els = document.querySelectorAll('.post-text, .post, .feed');
  for (var i = 0; i < els.length; i++) {
    if (els[i].clientWidth) return els[i].clientWidth;
  }
  return Math.max(120, (document.documentElement.clientWidth || 360) - 24);
}
function twoLinePreviewWords(paras) {
  var lines = [], cur = [], more = false;
  function target(idx) { return idx === 0 ? PREVIEW_TARGET_WORDS : PREVIEW_TARGET_WORDS - PREVIEW_MORE_RESERVE_WORDS - 3; }
  for (var pi = 0; pi < paras.length && !more; pi++) {
    var words = paras[pi].split(/\s+/).filter(Boolean);
    for (var wi = 0; wi < words.length; wi++) {
      if (cur.length >= target(lines.length)) {
        lines.push(cur); cur = [];
        if (lines.length === 2) { more = true; break; }
      }
      cur.push(words[wi]);
    }
    if (more) break;
    if (pi < paras.length - 1 && cur.length) {
      lines.push(cur); cur = [];
      if (lines.length === 2) { more = true; break; }
    }
  }
  if (cur.length) lines.push(cur);
  return { lines: lines.slice(0, 2).map(function (l) { return l.join(' '); }), hasMore: more };
}
function twoLinePreview(raw) {
  var paras = formatStoryText(raw).paras;
  if (!paras.length) return { lines: [], hasMore: false };
  if (!document.body) return twoLinePreviewWords(paras);
  var sizer = previewSizer();
  var w = previewTextWidth();
  sizer.style.width = w + 'px';
  _pvSpan.textContent = 'অ';
  var lineH = sizer.offsetHeight || 30;
  var lines = [], cur = [], avgW = 40, used = 0, total = 0;
  paras.forEach(function (p) { total += p.split(/\s+/).filter(Boolean).length; });
  function text(ws) { return ws.join(' '); }
  function fits(ws) { _pvSpan.textContent = text(ws); return sizer.offsetHeight <= lineH; }
  function spanW(ws) { _pvSpan.textContent = text(ws); return _pvSpan.offsetWidth || 0; }
  function pushLine() {
    if (!cur.length) return;
    if (lines.length === 0) avgW = (spanW(cur) / cur.length) || 40;
    lines.push(cur); cur = [];
  }
  for (var pi = 0; pi < paras.length && lines.length < 2; pi++) {
    var words = paras[pi].split(/\s+/).filter(Boolean);
    for (var wi = 0; wi < words.length; wi++) {
      var word = words[wi];
      if (!cur.length) { cur.push(word); used++; continue; }
      var test = cur.concat([word]);
      if (lines.length === 0) {
        if (!fits(test)) { pushLine(); cur = [word]; used++; }
        else { cur = test; used++; }
      } else {
        var reserve = _pvMoreW + PREVIEW_MORE_RESERVE_WORDS * avgW;
        if (!fits(test) || (spanW(test) + reserve > w)) {
          pushLine();
          return { lines: lines.slice(0, 2).map(text), hasMore: used < total };
        }
        cur = test; used++;
      }
    }
    if (lines.length < 2 && cur.length) pushLine();
  }
  if (cur.length && lines.length < 2) pushLine();
  return { lines: lines.slice(0, 2).map(text), hasMore: used < total };
}
/* ফিডের ঝলকের HTML — বহমান লেখা থেকে দুই লাইন (ছবির শুরু থেকে
   শেষ মাথা পর্যন্ত ভরে); "আরও পড়ুন" লেখাটাই দুই লাইনের শেষ মাথায়
   বসে (বাটনের আকার নয়) — শুধু দুই লাইন পূর্ণ হলে আর আরও লেখা
   থাকলে; দুই লাইন না ভরলে আরও পড়ুন থাকে না। চাপলে একই পাতায়
   পোস্টটা বড় হয়ে খোলে (পাঠক পাতায় যায় না)। */
function storyExcerptHTML(raw, storyId) {
  var pv = twoLinePreview(raw);
  if (!pv.lines.length) return '';
  var html = '<p class="post-text" data-preview="' + storyId + '">' +
    pv.lines.map(function (l) { return esc(l); }).join('<br>');
  if (pv.hasMore) html += ' <button type="button" class="see-more" data-expand="' + storyId + '">আরও পড়ুন</button>';
  return html + '</p>';
}
/* আরও পড়ুন — একই পাতায় পোস্টটা বড় করে খোলে (ফেসবুকের মতো) */
function expandPost(storyId, postEl) {
  var story = STORIES.find(function (s) { return s.id === storyId; });
  /* একই গল্প হোম ফিডে আর লেখকের প্রোফাইলে দুই জায়গায় থাকতে পারে —
     যেই পোস্টে চাপ পড়েছে সেই পোস্টটাই খুলবে, প্রথমটা নয় */
  var post = postEl || document.querySelector('.post[data-story="' + storyId + '"]');
  if (!story || !post) return;
  post.classList.add('open'); /* খোলা পোস্ট — লেখকের প্রোফাইলে ঝলক শেষ, কাজের সারি দেখায় */
  /* পাঠক পাতা উঠে গেছে — পড়া মানেই আরও পড়ুনে খোলা। ভিউ গোনা হয়
     শুধু গল্প খোলা রেখে ৬০ সেকেন্ড পড়লে (এক সেশনে একবার)। */
  scheduleView(storyId);
  var p = post.querySelector('.post-text[data-preview]');
  if (!p) return;
  /* আগের খোলা-বন্ধের ফেলে যাওয়া তথ্য-লাইন থাকলে সরাও — নইলে জমে দুবার হয় */
  post.querySelectorAll('.story-byline').forEach(function (el) { el.remove(); });
  var firstBody = ((story.chapters || [])[0] || {}).body || '';
  var tmp = document.createElement('div');
  tmp.innerHTML = storyTextHTML(firstBody, 'post-text');
  var paras = tmp.querySelectorAll('.post-text');
  if (!paras.length) return;
  paras.forEach(function (el) { el.classList.add('expanded'); });
  var last = paras[paras.length - 1];
  last.insertAdjacentHTML('beforeend', ' <button type="button" class="see-more" data-collapse="' + storyId + '">কম পড়ুন</button>');
  /* ট্যাগ — শুধু খোলা গল্পে, পুরো লেখার নিচে; ঝলকে ট্যাগের আকৃতি
     লেখার নিচে বসে থাকত, সেটাই তুলে দেওয়া হলো। */
  var tags = storyTags(story);
  if (tags.length) {
    last.insertAdjacentHTML('afterend', '<p class="post-tags">' + tags.map(function (t) { return '<button class="tag" type="button" data-tag="' + esc(t) + '">#' + esc(t) + '</button>'; }).join(' ') + '</p>');
  }
  p.outerHTML = tmp.innerHTML;
}
/* কম পড়ুন — আবার দুই লাইনের ঝলকে ফেরে */
function collapsePost(storyId, postEl) {
  var story = STORIES.find(function (s) { return s.id === storyId; });
  var post = postEl || document.querySelector('.post[data-story="' + storyId + '"]');
  if (!story || !post) return;
  post.classList.remove('open'); /* আবার ঝলক — লেখকের প্রোফাইলে কাজের সারি লুকায় */
  /* বন্ধ করলে ৬০ সেকেন্ডের টাইমার বাতিল — ভিউ গোনা হবে না। */
  cancelView(storyId);
  var firstBody = ((story.chapters || [])[0] || {}).body || '';
  var expanded = post.querySelectorAll('.post-text.expanded');
  if (!expanded.length) return;
  var html = storyExcerptHTML(firstBody, storyId);
  expanded[0].outerHTML = html;
  for (var i = 1; i < expanded.length; i++) expanded[i].remove();
  /* ঝলকে তথ্য-লাইন থাকে না — খোলার সময়ের তথ্য-লাইনটাও সরিয়ে দাও */
  post.querySelectorAll('.story-byline').forEach(function (el) { el.remove(); });
  /* খোলা গল্পের ট্যাগও ঝলকে থাকে না */
  post.querySelectorAll('.post-tags').forEach(function (el) { el.remove(); });
}
/* ফন্ট/আকার বদলালে ঝলক আবার মেপে নিই — ছবির মার্জিন বদলালে লাইনও বদলায় */
function refitPreviews() {
  if (!window.STORIES || !document.body) return;
  document.querySelectorAll('.post-text[data-preview]').forEach(function (p) {
    var id = +p.getAttribute('data-preview');
    var story = STORIES.find(function (s) { return s.id === id; });
    if (!story) return;
    var firstBody = ((story.chapters || [])[0] || {}).body || '';
    var html = storyExcerptHTML(firstBody, id);
    if (!html) return;
    var post = p.closest('.post');
    p.outerHTML = html;
    /* ঝলকে তথ্য-লাইন থাকে না — পুরোনো বিল্ডের ফেলে যাওয়া তথ্য-লাইন
       থাকলে এখানেই সরিয়ে দাও, যাতে ঝলক কখনো দাগি না থাকে */
    if (post) post.querySelectorAll('.story-byline').forEach(function (el) { el.remove(); });
  });
}
var _refitT = null;
function scheduleRefit() { clearTimeout(_refitT); _refitT = setTimeout(refitPreviews, 200); }
if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { refitPreviews(); });
window.addEventListener('load', function () { setTimeout(refitPreviews, 300); });
window.addEventListener('resize', scheduleRefit);
/* গল্পের লেখা HTML-এ: তথ্য-মেটা + প্রতি অনুচ্ছেদ আলাদা <p> */
function storyTextHTML(raw, paraClass, paraAttr) {
  var f = formatStoryText(raw);
  var html = '';
  if (f.byline) html += '<div class="story-byline">' + esc(f.byline) + '</div>';
  html += f.paras.map(function (p, idx) {
    return '<p class="' + paraClass + (idx === 0 ? ' first' : '') + '"' + (paraAttr || '') + '>' + esc(p) + '</p>';
  }).join('');
  return html;
}
/* END STORY TEXT */

/* ---------- টোস্ট ---------- */
var toastEl = document.getElementById('toast');
var toastTimer = null;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2600);
}

/* ---------- বিজ্ঞাপন ---------- */
var paidAds = [];
var adCursor = 0;
var adSlotCursor = 0; /* বিজ্ঞাপন স্লটের পালা — জোড় স্লটে পেইড, বিজোড় স্লটে হাউস */
/* বিজ্ঞাপন — পাকাপোক্ত: ড্যাশবোর্ড ধীর/বন্ধ থাকলেও ফিড কখনো ভাঙে না;
   খারাপ এন্ট্রি, ভাঙা ছবি/ভিডিও, ভুল লিংক — সবকিছুর ফলব্যাক আছে। */
var houseBanner = null, bookUrl = '';
function adButtonType(link) {
  var l = (link || '').toLowerCase();
  if (l.indexOf('wa.me') !== -1 || l.indexOf('api.whatsapp.com') !== -1) return 'whatsapp';
  if (l.indexOf('tel:') === 0) return 'call';
  if (l.indexOf('facebook.com') !== -1 || l.indexOf('fb.com') !== -1) return 'facebook';
  return 'website';
}
function adButtonLabel(ad) {
  if (ad && ad.button_label) return ad.button_label;
  return { whatsapp: 'WhatsApp', facebook: 'Facebook', call: 'Call Now', website: 'Visit Website' }[adButtonType(ad && ad.link)];
}
function adButtonIcon(type) {
  var paths = {
    whatsapp: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z',
    facebook: 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z',
    call: 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z'
  };
  if (type === 'website') return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.9 5.7 3.9 9s-1.4 6.4-3.9 9c-2.5-2.6-3.9-5.7-3.9-9S9.5 5.6 12 3z"/></svg>';
  return '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="' + paths[type] + '"/></svg>';
}
function safeAdLink(link) {
  var l = (link || '').trim();
  if (/^(https?:\/\/|tel:)/i.test(l)) return l;
  return FB_PAGE_URL;
}
function fetchAds(attempt) {
  attempt = attempt || 0;
  var ctrl = new AbortController();
  /* Render ঘুম থেকে উঠতে সময় নেয় — ৮ সেকেন্ডে ছেড়ে দিলে ডেমো/পেইড
     বিজ্ঞাপন ফিডে আসতই না। ১৫ সেকেন্ড অপেক্ষা, একবার আবার চেষ্টা। */
  var timer = setTimeout(function () { ctrl.abort(); }, 15000);
  fetch(ADS_URL, { signal: ctrl.signal, cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('ads ' + r.status); return r.json(); })
    .then(function (data) {
      /* শুধু ঠিকঠাক এন্ট্রিই নেওয়া হয় — ভাঙা কিছু ফিডে আসে না */
      paidAds = ((data && data.ads) || []).filter(function (a) {
        return a && typeof a === 'object' && (a.title || a.image_url || a.video_url || a.demo);
      });
      houseBanner = (data && data.house_banner) || null;
      bookUrl = (data && data.book_url) || '';
      clearTimeout(timer);
      if (!STORIES.length) renderEmptyFeed(); /* লোডিং চললে কঙ্কালই থাকে */
      else refillAdSlots();
    })
    .catch(function () {
      clearTimeout(timer);
      if (attempt < 1) { setTimeout(function () { fetchAds(attempt + 1); }, 2000); return; }
      paidAds = []; houseBanner = null; /* নীরবে হাউস স্লট */
      if (!STORIES.length) renderEmptyFeed();
      else refillAdSlots();
    });
}
var recentAdKeys = []; /* শেষ কয়েকটা স্লটে দেখানো বিজ্ঞাপন — একইটা পরপর/একসঙ্গে নয় */
function adKey(ad) { return String((ad && (ad.id || ad.title || ad.link || ad.image_url)) || ''); }
function nextAd(preferDemo) {
  if (!paidAds.length) return null;
  /* প্রথম স্লটে ডেমো থাকলে ডেমোটাই আগে — মেয়াদ শেষ হলেও ডেমো
     ফিডে "ডেমো" লেবেলসহ দেখা যাবে (প্রদর্শন মাত্র, আয় নয়)। */
  if (preferDemo) {
    for (var di = 0; di < paidAds.length; di++) {
      if (paidAds[di].demo) {
        adCursor = di + 1;
        recentAdKeys.push(adKey(paidAds[di]));
        return paidAds[di];
      }
    }
  }
  var ad = null, tries = 0;
  /* একাধিক পেইড বিজ্ঞাপন থাকলে সম্প্রতি দেখানো একই বিজ্ঞাপন আবার নয় —
     ফিডে একসঙ্গে একই বিজ্ঞাপন দুবার চোখে পড়ে না; একটাই থাকলে সেটাই ঘোরে */
  while (tries < paidAds.length) {
    var cand = paidAds[adCursor % paidAds.length];
    adCursor++; tries++;
    if (paidAds.length === 1 || recentAdKeys.indexOf(adKey(cand)) === -1) { ad = cand; break; }
    if (!ad) ad = cand;
  }
  recentAdKeys.push(adKey(ad));
  var keep = Math.min(paidAds.length - 1, 3);
  while (recentAdKeys.length > keep) recentAdKeys.shift();
  return ad;
}
function adCardHTML(ad, slotNo) {
  var slotAttr = (typeof slotNo === 'number') ? ' data-adslot="' + slotNo + '"' : '';
  if (ad) {
    /* পেইড বিজ্ঞাপন — বোতাম লিংক অনুযায়ী: WhatsApp/কল/Facebook/ওয়েবসাইট,
       লেবেল আর আসল ব্র্যান্ড আইকন সহ; ভাঙা ছবি/ভিডিও/লিংকের ফলব্যাক আছে */
    var link = safeAdLink(ad.link);
    var media = '';
    if (ad.demo) {
      media = '<img class="ad-media demo-brand-media demo-brand-img" width="1200" height="628" src="data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%221200%22%20height%3D%22628%22%20viewBox%3D%220%200%201200%20628%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22g%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%221%22%20y2%3D%221%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23880D1E%22%2F%3E%3Cstop%20offset%3D%22.55%22%20stop-color%3D%22%23DD2D4A%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23F26A8D%22%2F%3E%3C%2FlinearGradient%3E%3CradialGradient%20id%3D%22s%22%20cx%3D%22.85%22%20cy%3D%220%22%20r%3D%22.7%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23CBEEF3%22%20stop-opacity%3D%22.55%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23CBEEF3%22%20stop-opacity%3D%220%22%2F%3E%3C%2FradialGradient%3E%3C%2Fdefs%3E%3Crect%20width%3D%221200%22%20height%3D%22628%22%20fill%3D%22url%28%23g%29%22%2F%3E%3Crect%20width%3D%221200%22%20height%3D%22628%22%20fill%3D%22url%28%23s%29%22%2F%3E%3Ccircle%20cx%3D%221030%22%20cy%3D%22110%22%20r%3D%22150%22%20fill%3D%22%23F49CBB%22%20opacity%3D%22.35%22%2F%3E%3Ccircle%20cx%3D%22120%22%20cy%3D%22540%22%20r%3D%22180%22%20fill%3D%22%23880D1E%22%20opacity%3D%22.35%22%2F%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%23fff%22%20stroke-width%3D%2210%22%20stroke-linecap%3D%22round%22%20opacity%3D%22.95%22%3E%3Cpath%20d%3D%22M600%20430c-70-42-150-52-230-30v-190c80-22%20160-12%20230%2030%2070-42%20150-52%20230-30v190c-80-22-160-12-230%2030z%22%2F%3E%3Cpath%20d%3D%22M600%20240v190%22%2F%3E%3C%2Fg%3E%3Ctext%20x%3D%22600%22%20y%3D%22165%22%20text-anchor%3D%22middle%22%20font-family%3D%22%27Noto%20Serif%20Bengali%27%2Cserif%22%20font-size%3D%22104%22%20font-weight%3D%22800%22%20fill%3D%22%23fff%22%3E%E0%A6%B6%E0%A6%AC%E0%A7%8D%E0%A6%A6%E0%A7%87%E0%A6%B0%20%E0%A6%B6%E0%A6%B9%E0%A6%B0%3C%2Ftext%3E%3Crect%20x%3D%22505%22%20y%3D%22478%22%20width%3D%22190%22%20height%3D%2262%22%20rx%3D%2231%22%20fill%3D%22%23fff%22%2F%3E%3Ctext%20x%3D%22600%22%20y%3D%22521%22%20text-anchor%3D%22middle%22%20font-family%3D%22%27Noto%20Serif%20Bengali%27%2Cserif%22%20font-size%3D%2238%22%20font-weight%3D%22800%22%20fill%3D%22%23880D1E%22%3E%E0%A6%A1%E0%A7%87%E0%A6%AE%E0%A7%8B%3C%2Ftext%3E%3C%2Fsvg%3E" alt="শব্দের শহর ডেমো বিজ্ঞাপন">';
    } else if (ad.video_url) {
      media = '<video class="ad-media" src="' + esc(ad.video_url) + '" muted loop playsinline autoplay onerror="window.__adVideoFallback && window.__adVideoFallback(this)"></video>';
    } else if (ad.image_url) {
      media = '<img class="ad-media" src="' + LAZY_PLACEHOLDER + '" data-src="' + esc(thumbURL(ad.image_url, 800)) + '" alt="" loading="lazy" onerror="window.__adFallback && window.__adFallback(this)">';
    } else {
      media = '<div class="ad-media-fallback">' + megaphoneSVG() + '</div>';
    }
    var btype = ad.button_type || adButtonType(ad.link);
    return '<article class="ad-banner"' + slotAttr + '>' +
      '<a href="' + esc(link) + '" target="_blank" rel="noopener">' + media + '</a>' +
      '<div class="ad-body"><span class="ad-label">বিজ্ঞাপন</span>' +
      (ad.demo ? '<span class="pill-demo">ডেমো</span>' : '') +
      '<h3 class="ad-title">' + esc(ad.title || 'বিজ্ঞাপন') + '</h3>' +
      '<p class="ad-text">' + esc(ad.text || '') + '</p>' +
      '<a class="ad-cta btn-primary" href="' + esc(link) + '" target="_blank" rel="noopener">' + adButtonIcon(btype) + ' ' + esc(adButtonLabel(ad)) + '</a></div></article>';
  }
  /* হাউস স্লট — কোনো পেইড বিজ্ঞাপন না থাকলে। অ্যাডমিন নিজের ব্যানার
     বসালে সেটাই দেখাবে; বুকিং বোতাম যায় /advertise ফর্মে। */
  var houseMedia = '<div class="ad-media-fallback">' + megaphoneSVG() + '</div>';
  var houseLink = (houseBanner && houseBanner.link) || bookUrl || ADVERTISE_URL;
  if (houseBanner && houseBanner.image_url) {
    houseMedia = '<img class="ad-media" src="' + LAZY_PLACEHOLDER + '" data-src="' + esc(thumbURL(houseBanner.image_url, 800)) + '" alt="" loading="lazy" onerror="window.__adFallback && window.__adFallback(this)">';
  }
  return '<article class="ad-banner house-ad"' + slotAttr + '>' +
    '<a href="' + esc(safeAdLink(houseLink)) + '" target="_blank" rel="noopener">' + houseMedia + '</a>' +
    '<div class="ad-body"><span class="ad-label">বিজ্ঞাপন</span>' +
    '<h3 class="ad-title">মাত্র দশ টাকায় বিজ্ঞাপন দিন</h3>' +
    '<p class="ad-text">এখান থেকে বুক করুন</p>' +
    '<div class="ad-cta-row"><a class="ad-cta btn-primary" href="' + esc(safeAdLink(houseLink)) + '" target="_blank" rel="noopener">বিজ্ঞাপন দিন</a>' +
    '<a class="ad-cta ad-cta-ghost btn-secondary" href="' + JOIN_URL + '" target="_blank" rel="noopener">লেখক লেখিকা হতে চান</a></div></div></article>';
}
/* একটা বিজ্ঞাপন স্লট — জোড় নম্বরে পেইড (না থাকলে হাউস),
   বিজোড় নম্বরে সবসময় হাউস; হাউস বিজ্ঞাপন তাই স্ক্রল করতে
   করতে বারবার চোখে পড়ে। */
function adSlotHTML() {
  var n = adSlotCursor++;
  var ad = (n % 2 === 0) ? nextAd(n === 0) : null;
  return adCardHTML(ad, n);
}
/* বিজ্ঞাপন আসার পর: গল্প আগে লোড হয়ে গেলে জোড় স্লটগুলো হাউস
   হিসেবে বসে গেছে (ক্যাশ থেকে গল্প তাড়াতাড়ি আসে, বিজ্ঞাপন
   Render থেকে দেরিতে আসতে পারে) — সেই স্লটগুলোতে এখন পেইড
   বিজ্ঞাপন বসাও। বিজোড় হাউস স্লট যেমন ছিল তেমনই থাকে। */
function refillAdSlots() {
  if (!paidAds.length) return;
  document.querySelectorAll('.ad-banner[data-adslot]').forEach(function (card) {
    var n = +card.getAttribute('data-adslot');
    if (n % 2 !== 0) return; /* বিজোড় = হাউস স্লট, বদলাবে না */
    if (!card.classList.contains('house-ad')) return; /* আগেই পেইড বসেছে */
    var ad = nextAd(n === 0);
    if (!ad) return;
    var holder = document.createElement('div');
    holder.innerHTML = adCardHTML(ad, n);
    var fresh = holder.firstChild;
    card.replaceWith(fresh);
    armLazy(fresh);
  });
}
/* বিজ্ঞাপন আইকন — ব্যবহারকারীর বাছাই করা ৫ নম্বর: মিনিমাল লাইন মেগাফোন
   (স্টক ছবি থেকে ট্রেস করা — ঘণ্টা + হাতল + ৩টি রেখা)। সাদা, গোলাপির ওপরে। */
function megaphoneSVG() {
  return '<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true">' +
    '<path fill-rule="evenodd" d="M16.66 0.93 L16.35 1.15 L15.49 2.43 L15.49 2.84 L15.79 3.10 L16.11 3.08 L16.35 2.86 L17.17 1.65 L17.26 1.22 L16.98 0.96 L16.68 0.93 Z M11.97 2.67 L11.51 2.85 L11.11 3.32 L11.02 3.64 L11.04 4.87 L10.81 5.80 L10.22 6.96 L9.13 8.38 L7.91 9.46 L6.88 10.12 L2.32 12.44 L1.72 13.00 L1.36 13.50 L1.11 14.03 L0.92 14.80 L0.92 15.51 L1.08 16.24 L1.45 16.99 L1.83 17.47 L2.48 18.01 L3.28 18.37 L4.01 18.51 L5.45 18.39 L8.19 22.60 L8.55 22.93 L9.05 23.11 L9.62 23.07 L10.03 22.88 L10.36 22.53 L10.52 22.07 L10.36 21.05 L8.99 18.15 L10.06 17.31 L10.15 17.06 L10.10 16.27 L11.19 15.95 L12.42 15.77 L14.75 15.84 L15.61 16.07 L16.30 16.39 L17.44 17.28 L17.98 17.48 L18.39 17.44 L18.78 17.23 L19.18 16.60 L19.11 15.87 L16.81 10.97 L17.29 10.54 L17.63 9.95 L17.68 9.42 L17.49 8.85 L17.12 8.39 L16.75 8.18 L16.36 8.09 L15.46 8.13 L13.12 3.16 L12.65 2.76 L11.99 2.67 Z M12.10 3.46 L11.84 3.68 L11.79 5.14 L11.52 6.19 L10.63 7.85 L9.95 8.67 L8.96 9.60 L6.02 11.65 L6.05 11.91 L8.07 16.16 L9.28 15.68 L11.01 15.18 L12.28 14.97 L13.68 14.93 L15.07 15.09 L16.02 15.36 L17.03 15.89 L17.78 16.50 L18.26 16.59 L18.38 16.31 L18.22 15.87 L12.64 4.00 L12.41 3.57 L12.13 3.46 Z M20.90 6.45 L19.34 7.40 L19.23 7.74 L19.42 8.09 L19.85 8.16 L21.37 7.19 L21.50 6.99 L21.41 6.67 L21.15 6.47 L20.92 6.45 Z M16.14 8.89 L15.87 9.01 L16.46 10.19 L16.79 9.86 L16.85 9.42 L16.64 9.05 L16.16 8.89 Z M5.15 11.92 L2.69 13.17 L2.22 13.64 L1.83 14.37 L1.72 15.40 L2.11 16.54 L2.69 17.19 L3.46 17.60 L3.87 17.69 L4.74 17.64 L7.35 16.56 L5.16 11.93 Z M21.15 13.86 L20.92 13.95 L20.73 14.23 L20.73 14.48 L20.95 14.75 L22.50 15.18 L23.03 15.05 L23.12 14.64 L22.93 14.34 L21.17 13.86 Z M9.19 16.57 L8.42 16.92 L8.62 17.30 L9.29 17.01 L9.20 16.58 Z M7.66 17.28 L6.19 17.99 L8.76 22.01 L9.07 22.27 L9.48 22.25 L9.74 21.94 L9.70 21.55 L7.67 17.29 Z"/></svg>';
}
function bookSVG() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="#DD2D4A" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 6.5C10.5 5 8.5 4.5 5 4.5c-1 0-2 .1-2.5.2v13.1c.5-.1 1.5-.2 2.5-.2 3.5 0 5.5.5 7 2 1.5-1.5 3.5-2 7-2 1 0 2 .1 2.5.2V4.7c-.5-.1-1.5-.2-2.5-.2-3.5 0-5.5.5-7 2z"/>' +
    '<path d="M12 6.5v13.1"/></svg>';
}
function heartSVG() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="#DD2D4A" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 20.5C7 16.5 3.5 13.3 3.5 9.6 3.5 7 5.5 5 8 5c1.6 0 3.1.8 4 2.1C12.9 5.8 14.4 5 16 5c2.5 0 4.5 2 4.5 4.6 0 3.7-3.5 6.9-8.5 10.9z"/></svg>';
}
/* ব্যাচ ১৮ (নূর): লাভ রিঅ্যাকশন বাদ — আয়ের নামও ভালোবাসা।
   পিকারে Like (শুধু ভেতরের অংশ, বাইরের গোল নেই), Sad ও Haha
   তার দেওয়া ডিস্কসহ হুবহু। পুরনো লাভ সংখ্যা মোটে/হিসাবে থাকে। */
var REACTS = {
  like: { label: 'লাইক', color: '#DD2D4A', fill: '#DD2D4A' },
  sad: { label: 'স্যাড', color: '#F26A8D', fill: '#F26A8D' },
  haha: { label: 'হাহা', color: '#DD2D4A', fill: '#DD2D4A' },
  angry: { label: 'রাগী', color: '#880D1E', fill: '#880D1E' }
};
/* ---------- মন্তব্য / শেয়ার / বুকমার্ক আইকন — তার দেওয়া SVG, হুবহু ---------- */
/* ---------- তার দেওয়া আইকন — হুবহু, কোনো রং বদল নয় ----------
   গ্রেডিয়েন্ট তার SVG-র নিজের; একটাই লুকানো defs ব্লক পাতায় একবার বসে,
   প্রতিটা আইকন সেই defs-এর দিকে তাকিয়ে আঁকে (হালকা + ডার্ক — একই আর্ট)। */
var ICON_DEFS = '<svg id="shobder-icon-defs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs><style xmlns=\"http://www.w3.org/2000/svg\">\n      .st0 {\n        fill: #20023b;\n      }\n\n      .st1 {\n        fill: #f9f9fa;\n      }\n\n      .st2 {\n        fill: url(#linear-gradient2);\n      }\n\n      .st3 {\n        fill: url(#linear-gradient10);\n      }\n\n      .st4 {\n        fill: url(#linear-gradient21);\n      }\n\n      .st5 {\n        fill: url(#linear-gradient1);\n      }\n\n      .st6 {\n        fill: url(#linear-gradient9);\n      }\n\n      .st7 {\n        fill: #1f013a;\n      }\n\n      .st8 {\n        fill: url(#linear-gradient18);\n      }\n\n      .st9 {\n        fill: #f14194;\n      }\n\n      .st10 {\n        fill: url(#linear-gradient23);\n      }\n\n      .st11 {\n        fill: url(#linear-gradient8);\n      }\n\n      .st12 {\n        fill: #20023c;\n      }\n\n      .st13 {\n        fill: url(#linear-gradient11);\n      }\n\n      .st14 {\n        fill: url(#linear-gradient16);\n      }\n\n      .st15 {\n        fill: url(#linear-gradient22);\n      }\n\n      .st16 {\n        fill: url(#linear-gradient19);\n      }\n\n      .st17 {\n        fill: url(#linear-gradient12);\n      }\n\n      .st18 {\n        fill: #1f0139;\n      }\n\n      .st19 {\n        fill: url(#linear-gradient7);\n      }\n\n      .st20 {\n        fill: url(#linear-gradient20);\n      }\n\n      .st21 {\n        fill: url(#linear-gradient4);\n      }\n\n      .st22 {\n        fill: #333;\n      }\n\n      .st23 {\n        fill: #efefef;\n      }\n\n      .st24 {\n        fill: url(#linear-gradient14);\n      }\n\n      .st25 {\n        fill: url(#linear-gradient5);\n      }\n\n      .st26 {\n        fill: url(#linear-gradient3);\n      }\n\n      .st27 {\n        fill: #ebebeb;\n      }\n\n      .st28 {\n        fill: url(#linear-gradient15);\n      }\n\n      .st29 {\n        fill: #f9f8f9;\n      }\n\n      .st30 {\n        fill: #f24395;\n      }\n\n      .st31 {\n        fill: url(#linear-gradient17);\n      }\n\n      .st32 {\n        fill: url(#linear-gradient6);\n      }\n\n      .st33 {\n        fill: #ececec;\n      }\n\n      .st34 {\n        fill: #20023a;\n      }\n\n      .st35 {\n        fill: #fefefe;\n      }\n\n      .st36 {\n        fill: url(#linear-gradient13);\n      }\n\n      .st37 {\n        fill: url(#linear-gradient);\n      }\n\n      .st38 {\n        fill: #fdfefe;\n      }\n\n      .st39 {\n        fill: #fdfdfd;\n      }\n    </style>\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" id=\"linear-gradient\" x1=\"8986.03\" y1=\"988.94\" x2=\"9788.3\" y2=\"988.94\" gradientUnits=\"userSpaceOnUse\">\n      <stop offset=\".01\" stop-color=\"#F26A8D\" />\n      <stop offset=\"1\" stop-color=\"#DD2D4A\" />\n    </linearGradient>\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" id=\"linear-gradient1\" x1=\"5979.03\" y1=\"530.13\" x2=\"5543.02\" y2=\"1418\" gradientTransform=\"translate(2384.5087 -3778.8418) rotate(45)\" gradientUnits=\"userSpaceOnUse\">\n      <stop offset=\".01\" stop-color=\"#af1f8e\" />\n      <stop offset=\"1\" stop-color=\"#7e0f91\" />\n    </linearGradient>\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient2\" x1=\"5123.39\" y1=\"-618.87\" x2=\"4742.82\" y2=\"41.04\" gradientTransform=\"translate(-390.8315 1277.7103)\" xlink:href=\"#linear-gradient1\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" id=\"linear-gradient3\" x1=\"6563.73\" y1=\"969.31\" x2=\"7366\" y2=\"969.31\" gradientUnits=\"userSpaceOnUse\">\n      <stop offset=\".01\" stop-color=\"#3d0153\" />\n      <stop offset=\"1\" stop-color=\"#992c70\" />\n    </linearGradient>\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient4\" x1=\"6852.79\" y1=\"975.75\" x2=\"7349.06\" y2=\"975.75\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient5\" x1=\"6579.58\" y1=\"844.75\" x2=\"7323.09\" y2=\"844.75\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient6\" x1=\"6765.81\" y1=\"1133.44\" x2=\"6884.97\" y2=\"1133.44\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient7\" x1=\"8039.77\" y1=\"1082.2\" x2=\"8577.15\" y2=\"1082.2\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient8\" x1=\"7774.88\" y1=\"924.79\" x2=\"8378.21\" y2=\"924.79\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient9\" x1=\"3003.52\" y1=\"989.68\" x2=\"3802.67\" y2=\"989.68\" gradientTransform=\"matrix(1,0,0,1,0,0)\" xlink:href=\"#linear-gradient1\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient10\" x1=\"1934.36\" y1=\"985.81\" x2=\"2730.46\" y2=\"985.81\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient11\" y1=\"2259.52\" y2=\"2259.52\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient12\" x1=\"780.27\" y1=\"988.94\" x2=\"1730.54\" y2=\"988.94\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient13\" x1=\"780.27\" y1=\"2259.52\" x2=\"1730.54\" y2=\"2259.52\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient14\" x1=\"5979.03\" y1=\"1800.71\" y2=\"2688.59\" gradientTransform=\"translate(3282.9503 -3406.6951) rotate(45)\" xlink:href=\"#linear-gradient1\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient15\" x1=\"5123.39\" y1=\"651.71\" x2=\"4742.82\" y2=\"1311.63\" gradientTransform=\"translate(-390.8315 1277.7103)\" xlink:href=\"#linear-gradient1\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient16\" y1=\"2239.9\" y2=\"2239.9\" xlink:href=\"#linear-gradient3\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient17\" x1=\"6852.79\" y1=\"2246.34\" x2=\"7349.06\" y2=\"2246.34\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient18\" x1=\"6579.58\" y1=\"2115.33\" x2=\"7323.09\" y2=\"2115.33\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient19\" x1=\"6765.81\" y1=\"2404.03\" x2=\"6884.97\" y2=\"2404.03\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient20\" x1=\"8039.77\" y1=\"2352.79\" x2=\"8577.15\" y2=\"2352.79\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient21\" x1=\"7774.88\" y1=\"2195.38\" x2=\"8378.21\" y2=\"2195.38\" xlink:href=\"#linear-gradient\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient22\" x1=\"3003.52\" y1=\"2260.27\" x2=\"3802.67\" y2=\"2260.27\" gradientTransform=\"matrix(1,0,0,1,0,0)\" xlink:href=\"#linear-gradient1\" />\n    <linearGradient xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" id=\"linear-gradient23\" x1=\"1934.36\" y1=\"2256.4\" x2=\"2730.46\" y2=\"2256.4\" xlink:href=\"#linear-gradient\" />\n  </defs></svg>';
var ICON_INNER_LOVE = '<g xmlns=\"http://www.w3.org/2000/svg\">\n    <circle class=\"st5\" cx=\"5753.72\" cy=\"988.94\" r=\"401.14\" transform=\"translate(985.9423 4358.1469) rotate(-45)\" />\n    <path class=\"st35\" d=\"M5679.83,819.79c29.68,12.07,52.33,31.81,68.9,63.59,139.5-195.16,366,43.07,152.99,228.47-35.4,35.13-112.05,100.81-151.72,131.34-76.6-65.46-181.66-136.69-226.64-229.45-47.31-106.46,34.81-238.07,156.47-193.94Z\" />\n  </g>\n  ';
var ICON_INNER_LIKE = '<g xmlns=\"http://www.w3.org/2000/svg\">\n    <path class=\"st2\" d=\"M4143.4,1025.03c-25.51-613.86,899.22-553.93,789.86,55.43-97.38,431.05-748.03,396.88-789.86-55.43Z\" />\n    <path class=\"st39\" d=\"M4741.98,1103.07c.38,17.14.6,32.07-8.71,44.27-6.89,9.03-19.95,17.07-35.95,18.41-69.96,5.87-218.77-2.69-221.69-34.97-5.88-65.25-5.05-128.85-1.98-193.44,35-29.39,68.62-58.08,87.14-99.55l17.17-77.47c3.69-16.65,20.32-19.16,36.29-16.56,37.03,6.03,28.17,94.99,12.32,157.1,36.39-2.4,67.33-.04,99.33,9.49,25.97,8.64,32.75,37.68,18.11,63.14,22.29,19.59,23.52,43.86,5.63,66.38,13.52,21.22,14.2,45.5-7.67,63.21Z\" />\n    <path class=\"st38\" d=\"M4460.44,1127.9c.03,15.3-9.13,25.87-22.44,25.61l-112.03-2.2-.82-238.7c43.43-5.58,82.43-4.24,123.96-.7,7.83.67,10.91,15.6,10.93,22.25l.4,193.74Z\" />\n  </g>\n  ';
var ICON_INNER_SAD = '<g xmlns=\"http://www.w3.org/2000/svg\">\n      <ellipse class=\"st6\" cx=\"3403.09\" cy=\"989.68\" rx=\"399.57\" ry=\"399.61\" />\n      <path class=\"st9\" d=\"M3698.71,1231.54c-15.59,23.73-43.68,32.99-70.76,27.67-24.42-4.8-45.07-23.37-52.68-49.94-5.55-19.35-2.54-39.57,5.87-58.43,14.22-31.9,33.44-60.29,53.94-88.43,1.77-2.43,5.56-3.92,7.51-3.85,11.95.42,48.53,65.56,59.48,89.95,12.14,27.05,13.63,57.17-3.36,83.03Z\" />\n      <path class=\"st34\" d=\"M3485,1193.07c-17.91-26.15-48.37-40.94-78.9-40.97-30.93-.03-61.28,14.24-79.26,40.56-7.44,10.88-17.63,16-30.93,11.35-8.66-3.03-19.82-16.22-13.53-28.42,22.7-44.04,67.83-73.49,118.36-75.04,53.64-1.65,102.76,27.84,128.06,74.05,6.37,11.63-3.23,24.62-11.41,28.53-13.6,6.5-24.7,1.14-32.38-10.07Z\" />\n      <path class=\"st34\" d=\"M3655.24,846.63c16.4.14,23.9,13.5,22.15,26.5-1.83,13.65-12.95,20.53-27.5,20.22-48.02-1-94.61-14.08-132.42-43.3-9.16-7.08-13.45-16.71-10.52-25.79,3.71-11.49,13.84-17.6,25.76-16.04,13.36,1.75,41.1,37.72,122.53,38.4Z\" />\n      <path class=\"st34\" d=\"M3163.42,893.57c-16.07.19-26.42-8.73-27.02-22.27-.56-12.73,9.23-24.89,23.5-24.65,42.09.71,81.32-11.76,114.9-35.55,10.27-7.28,24.91-1.18,29.73,7.22,6.22,10.84,3.59,22.5-6.6,30.6-37.86,30.07-84.69,44.05-134.51,44.65Z\" />\n      <g>\n        <ellipse class=\"st18\" cx=\"3578.38\" cy=\"990.59\" rx=\"82.44\" ry=\"82.45\" />\n        <circle class=\"st1\" cx=\"3575.81\" cy=\"953.03\" r=\"22.77\" />\n      </g>\n      <g>\n        <ellipse class=\"st18\" cx=\"3235.87\" cy=\"990.66\" rx=\"82.4\" ry=\"82.4\" />\n        <circle class=\"st29\" cx=\"3233.26\" cy=\"953.19\" r=\"22.87\" />\n      </g>\n    </g>\n    ';
var ICON_INNER_HAHA = '<g xmlns=\"http://www.w3.org/2000/svg\">\n      <path class=\"st3\" d=\"M2477.09,1352.82c-456.59,155.87-756.85-417.39-353.86-692.7,491.75-296.51,884.39,462.87,353.86,692.7Z\" />\n      <path class=\"st12\" d=\"M2589.27,897.06c12.42,6.78,12.94,22.91,6.91,32.69-6.82,11.07-20.11,14.47-32.63,8.6-42.89-20.09-86.96-34.4-133.8-42.79-10.28-1.84-16.3-11.4-17.04-19.96-.87-10.16,4.35-18.12,13.75-23.14l128.87-68.71c13.24-7.06,28.25-3.14,34.66,9.74,5.91,11.85,2.23,25.99-10.83,33.13l-69.73,38.1c27.46,8.84,53.66,18.05,79.83,32.35Z\" />\n      <path class=\"st0\" d=\"M2115.52,941.05c-15.77,8.09-32.41,3.66-37.97-11.59-5.64-15.47,3.26-28.67,18.29-34.73l72.06-29.05-66.04-32.11c-13.75-6.69-22.37-17.63-17.77-32.7,3.81-12.49,19.63-21.78,33.42-14.64l133.04,68.86c9.38,4.85,12.76,14.96,10.73,24.51-1.8,8.51-8.53,15.41-18.79,17.36-44.22,8.43-86.09,23.11-126.98,44.09Z\" />\n      <g>\n        <path class=\"st7\" d=\"M2222.86,1229.45c-24.19-13.89-43.52-28.47-61.67-48.58-38.25-42.39-62.14-95.39-68.98-152.47-1.51-12.62,5.94-24.35,17.74-27.73,149.77-42.86,304.02-48.74,454.49-8.06,11.9,3.22,18.82,12.67,17.89,24.92-7.53,98.44-67.57,183.89-158.18,222.89-65.32,28.12-138.87,24.88-201.29-10.97Z\" />\n        <path class=\"st30\" d=\"M2491.49,1174.04c-85.9,84.16-209.02,92.83-300.38,9.63,46.54-79.96,148.34-105.18,231.15-67.63,28.12,12.75,51.6,31.32,69.23,58Z\" />\n      </g>\n    </g>\n  ';
var ICON_INNER_COMMENT = '<g xmlns=\"http://www.w3.org/2000/svg\">\n    <path class=\"st19\" d=\"M8499.05,1261l-392.06-2.71c-46.06-.32-74.18-46.54-65.74-85.63l270.82-2.62c59.01-.57,116.39-56.93,116.98-115.54l2-198.15,60.3-1.67c44.59-1.24,85.3,28.88,85.36,75.15l.44,379.95c-33.55-13.38-50.68-28.93-78.1-48.77Z\" />\n    <g>\n      <path class=\"st11\" d=\"M8298.25,1118.38l-423.03,2.78c-34.35,7.44-60.5,41.92-99.47,60.32l-.87-424.03c-.08-40.1,27.01-87.84,70.23-87.98l448.55-1.38c39.77-.12,82.78,29.49,82.99,70.77l1.56,297.03c.23,44.48-30.61,82.16-79.96,82.48Z\" />\n      <circle class=\"st27\" cx=\"8219.96\" cy=\"894.61\" r=\"36.36\" />\n      <circle class=\"st33\" cx=\"7942.33\" cy=\"894.59\" r=\"36.04\" />\n      <path class=\"st23\" d=\"M8070.1,861.02c21.66-8.53,42.26,8.27,46.49,26.26,3.82,16.23-5.18,36.72-27.27,44.72-12.82,4.65-30.88-5.31-40.73-23.97-7.11-13.47-3.41-37.19,21.51-47.01Z\" />\n    </g>\n  </g>\n  ';
var ICON_INNER_SHARE = '<g xmlns=\"http://www.w3.org/2000/svg\">\n    <path d=\"M6720.18,1293.55h-9.17c1.81-4.93,6.61-12.3,10.22-16.22.96-1.05,5.66-.64,6.04.62.31,1.02.29,3.74-.34,4.76l-6.75,10.84Z\" />\n    <path class=\"st26\" d=\"M6738.91,1090.39l-1.39-18.55-1.17-15.39-1.42-20.49-1.04-15.53-2.43-22.46-21.75-20.99-26.9-25.61-25.61-24.35-24.42-23.06-31.98-30.75-28.75-27.74c-3.26-3.14-9.79-5.72-8.01-12.01,2.88-2.82,9.7-3.37,14.68-4.29l239.86-44.48,179.48-33.32,193.54-35.8,167.68-31.24,5.39.93c1.37.24,1.69,4.01.94,5.86l-153.38,380.67-57.65,143.58-15.46,37.39c-3.36,3.65-9.07-.05-12.06-1.98l-18.34-11.79-208.89-135.18c-4.71-3.05-7.39-3.2-11.72.56l-108.11,93.88-21.93,19.41c-1.71,1.52-4.55,3.44-6.47,2.86-1.71-.51-3.63-4.26-3.76-6.19l-1.44-22.05-1.19-16.63-1.16-12.82-1.36-19.28-1.37-20.44-1.21-16.66-1.2-16.04ZM6802.36,1167.58l64.72-56.2,17.9-17.1-16.74-10.73c-7.23-4.63-14.14-9.74-22.53-13.76l-54.81,90.79-15.4,26.56c6.15.52,8.09-2.97,11.5-5.98l15.36-13.58Z\" />\n    <path class=\"st21\" d=\"M7134.8,1241c-1.13,2.8-7.81.74-8.78-1.15-55.86-35.8-215.34-139.18-273.22-176.71,57.57-36.17,437.47-329.95,496.27-353.99-66.25,165.32-147.54,366.15-214.26,531.85Z\" />\n    <path class=\"st25\" d=\"M6703.71,959.32c-39.82-37.6-84.44-80.39-124.12-118.09,220.35-51.6,517.78-96.05,743.51-141.42-182.66,98.07-395.58,194.69-581.02,289-9.38,6.62-32.02-26.37-38.37-29.49Z\" />\n    <path class=\"st32\" d=\"M6802.36,1167.58l-15.36,13.58c-3.41,3.02-12.33,10.43-21.19,15.93l25.09-36.5,54.81-90.79c8.38,4.02,15.3,9.13,22.53,13.76l16.74,10.73-17.9,17.1-64.72,56.2Z\" />\n  </g>\n  ';
var ICON_INNER_STAR_OUTLINE = '<path xmlns=\"http://www.w3.org/2000/svg\" class=\"st17\" d=\"M1079.27,1450.07c-40.17,0-78.79-12.63-111.67-36.52-30-21.8-52.78-51.32-65.91-85.38-13.13-34.06-16.05-71.24-8.44-107.52l19.25-91.81-69.53-62.96c-27.48-24.88-46.98-56.68-56.38-91.96-9.4-35.28-8.31-72.57,3.16-107.82,11.45-35.23,32.48-66.03,60.82-89.04,28.33-23.01,62.79-37.27,99.65-41.25l93.26-10.06,38.39-85.59c15.17-33.82,39.38-62.19,70.02-82.03,30.64-19.84,66.43-30.33,103.51-30.33s72.86,10.49,103.51,30.33c30.64,19.84,54.85,48.2,70.02,82.03l38.39,85.59,93.25,10.06c36.85,3.97,71.31,18.23,99.66,41.25,28.33,23.01,49.37,53.8,60.83,89.05,11.46,35.25,12.55,72.53,3.15,107.81-9.4,35.27-28.88,67.07-56.35,91.95l-69.56,62.97,19.25,91.8c7.61,36.27,4.69,73.45-8.43,107.51-13.13,34.07-35.91,63.59-65.9,85.38-32.94,23.9-71.54,36.51-111.68,36.51-33.05,0-65.83-8.79-94.8-25.43l-81.32-46.66-81.37,46.68c-28.97,16.63-61.74,25.43-94.76,25.43ZM1255.4,675.8c-17.36,0-31.39,9.08-38.49,24.92l-53.36,118.98c-12.2,27.18-38.15,46.04-67.72,49.27l-129.73,13.99c-17.25,1.86-30.23,12.4-35.59,28.9-5.37,16.52-1.07,32.67,11.8,44.32l96.66,87.52c22.09,20.03,32.01,50.56,25.9,79.7l-26.76,127.63c-3.56,16.99,2.45,32.59,16.5,42.8,7.53,5.47,15.83,8.24,24.66,8.24,7.2,0,14.5-2,21.1-5.79l113.44-65.07c12.65-7.17,27.03-10.97,41.59-10.97s28.85,3.77,41.48,10.9l.44.25,113.09,64.88c6.6,3.79,13.9,5.79,21.12,5.79,8.84,0,17.16-2.78,24.72-8.27,14-10.17,20.01-25.77,16.45-42.77l-26.76-127.62c-6.11-29.16,3.81-59.69,25.87-79.69l96.71-87.55c12.86-11.65,17.16-27.8,11.8-44.31-5.37-16.51-18.34-27.05-35.59-28.9l-129.64-13.98c-29.66-3.22-55.62-22.09-67.81-49.24l-53.38-119.01c-7.1-15.84-21.13-24.92-38.49-24.92Z\" />\n  ';
var ICON_INNER_STAR_FILLED = '<path xmlns=\"http://www.w3.org/2000/svg\" class=\"st37\" d=\"M9211.04,1376.07c-24.45,0-48.02-7.75-68.17-22.38-37.54-27.28-54.94-72.44-45.42-117.85l26.76-127.62c.73-3.48-.5-7.28-3.14-9.67l-96.66-87.51c-34.41-31.15-46.87-77.92-32.52-122.05,14.34-44.12,51.9-74.62,98.04-79.6l129.64-13.98c3.54-.39,6.77-2.74,8.23-5.98l53.36-118.98c18.99-42.33,59.61-68.64,106.01-68.64s87.03,26.31,106.01,68.64l53.36,118.98c1.46,3.25,4.69,5.6,8.24,5.98l129.63,13.98c46.14,4.97,83.7,35.48,98.05,79.6,14.34,44.12,1.88,90.88-32.51,122.05l-96.67,87.51c-2.64,2.39-3.87,6.19-3.14,9.67l26.76,127.62c9.52,45.4-7.88,90.57-45.41,117.85-20.18,14.64-43.74,22.37-68.18,22.37-20.13,0-40.17-5.39-57.95-15.6l-113.09-64.88c-1.53-.87-3.29-1.33-5.09-1.33s-3.56.47-5.08,1.33l-113.1,64.88c-17.78,10.21-37.82,15.62-57.94,15.62Z\" />\n  ';
var ICON_INNER_ANGRY = '<g xmlns="http://www.w3.org/2000/svg"><ellipse class="st6" cx="3403.09" cy="989.68" rx="399.57" ry="399.61" /><path class="st34" d="M3120,845 L3362,928 L3342,978 L3100,895 Z" /><path class="st34" d="M3686,845 L3444,928 L3464,978 L3706,895 Z" /><ellipse class="st18" cx="3235.87" cy="1005" rx="70" ry="70" /><ellipse class="st18" cx="3578.38" cy="1005" rx="70" ry="70" /><path class="st34" d="M3485,1225c-17.91-26.15-48.37-40.94-78.9-40.97-30.93-.03-61.28,14.24-79.26,40.56-7.44,10.88-17.63,16-30.93,11.35-8.66-3.03-19.82-16.22-13.53-28.42,22.7-44.04,67.83-73.49,118.36-75.04,53.64-1.65,102.76,27.84,128.06,74.05,6.37,11.63-3.23,24.62-11.41,28.53-13.6,6.5-24.7,1.14-32.38-10.07Z" /></g>';
var ICON_VB = { love: '5321.75 553.97 863.96 867.96', like: '4109.81 561.97 863.96 855.96', sad: '2969.86 557.97 863.96 863.96', haha: '1901.91 561.97 859.96 847.96', angry: '2969.86 557.97 863.96 863.96', comment: '7741.64 637.97 867.96 703.97', share: '6533.69 653.97 863.96 631.97', starOutline: '749.96 493.98 1011.96 987.96', starFilled: '8953.58 569.97 867.96 835.96' };
function herIconSVG(kind, s) { return '<svg viewBox="' + ICON_VB[kind] + '" width="' + s + '" height="' + s + '" aria-hidden="true">' + ({ love: ICON_INNER_LOVE, like: ICON_INNER_LIKE, sad: ICON_INNER_SAD, haha: ICON_INNER_HAHA, angry: ICON_INNER_ANGRY, comment: ICON_INNER_COMMENT, share: ICON_INNER_SHARE, starOutline: ICON_INNER_STAR_OUTLINE, starFilled: ICON_INNER_STAR_FILLED })[kind] + '</svg>'; }
var COMMENT_SVG = herIconSVG('comment', 20);
/* শেয়ার আইকন — তার দেওয়া Share.icon.svg-র প্লেনটাই হুবহু (পথ বদলানো নয়),
   রং শুধু লাইটে কালো, ডার্কে সাদা (CSS)। */
var SHARE_SVG = '<svg class="share-ic-svg" viewBox="6533.69 653.97 863.96 631.97" width="20" height="20" aria-hidden="true">' + ICON_INNER_SHARE + '</svg>';
var STAR_OUTLINE_SVG = herIconSVG('starOutline', 20);
var STAR_FILLED_SVG = herIconSVG('starFilled', 20);
if (document.body && !document.getElementById('shobder-icon-defs')) { document.body.insertAdjacentHTML('afterbegin', ICON_DEFS); }
else if (!document.getElementById('shobder-icon-defs')) { document.addEventListener('DOMContentLoaded', function () { if (!document.getElementById('shobder-icon-defs')) document.body.insertAdjacentHTML('afterbegin', ICON_DEFS); }); }
/* ব্যাচ ১৪ (নূর): রিঅ্যাকশন আইকন ফেসবুকের মতো শুধু ভেতরেরটুকু —
   বাইরের গোল ডিস্ক নেই, মিনিমাল। ভেতরের আকৃতি তার দেওয়া আর্টেরই
   হুবহু পথ, শুধু ডিস্কের উপাদানটা বাদ; viewBox ভেতরেরটুকু ঘিরে
   টানটান, যাতে ছোট মাপেও মানানসই দেখায়। রিঅ্যাকশন না থাকলে
   লাইক শুধু আউটলাইন (একই পথ, ভরা নয় — CSS-এ)। */
var REACT_GLYPH = {
  love: '<g xmlns=\"http://www.w3.org/2000/svg\">\n    \n    <path class=\"st35\" d=\"M5679.83,819.79c29.68,12.07,52.33,31.81,68.9,63.59,139.5-195.16,366,43.07,152.99,228.47-35.4,35.13-112.05,100.81-151.72,131.34-76.6-65.46-181.66-136.69-226.64-229.45-47.31-106.46,34.81-238.07,156.47-193.94Z\" />\n  </g>\n',
  like: '<g xmlns=\"http://www.w3.org/2000/svg\">\n    \n    <path class=\"st39\" d=\"M4741.98,1103.07c.38,17.14.6,32.07-8.71,44.27-6.89,9.03-19.95,17.07-35.95,18.41-69.96,5.87-218.77-2.69-221.69-34.97-5.88-65.25-5.05-128.85-1.98-193.44,35-29.39,68.62-58.08,87.14-99.55l17.17-77.47c3.69-16.65,20.32-19.16,36.29-16.56,37.03,6.03,28.17,94.99,12.32,157.1,36.39-2.4,67.33-.04,99.33,9.49,25.97,8.64,32.75,37.68,18.11,63.14,22.29,19.59,23.52,43.86,5.63,66.38,13.52,21.22,14.2,45.5-7.67,63.21Z\" />\n    <path class=\"st38\" d=\"M4460.44,1127.9c.03,15.3-9.13,25.87-22.44,25.61l-112.03-2.2-.82-238.7c43.43-5.58,82.43-4.24,123.96-.7,7.83.67,10.91,15.6,10.93,22.25l.4,193.74Z\" />\n  </g>\n',
  sad: '<g xmlns=\"http://www.w3.org/2000/svg\">\n      \n      <path class=\"st9\" d=\"M3698.71,1231.54c-15.59,23.73-43.68,32.99-70.76,27.67-24.42-4.8-45.07-23.37-52.68-49.94-5.55-19.35-2.54-39.57,5.87-58.43,14.22-31.9,33.44-60.29,53.94-88.43,1.77-2.43,5.56-3.92,7.51-3.85,11.95.42,48.53,65.56,59.48,89.95,12.14,27.05,13.63,57.17-3.36,83.03Z\" />\n      <path class=\"st34\" d=\"M3485,1193.07c-17.91-26.15-48.37-40.94-78.9-40.97-30.93-.03-61.28,14.24-79.26,40.56-7.44,10.88-17.63,16-30.93,11.35-8.66-3.03-19.82-16.22-13.53-28.42,22.7-44.04,67.83-73.49,118.36-75.04,53.64-1.65,102.76,27.84,128.06,74.05,6.37,11.63-3.23,24.62-11.41,28.53-13.6,6.5-24.7,1.14-32.38-10.07Z\" />\n      <path class=\"st34\" d=\"M3655.24,846.63c16.4.14,23.9,13.5,22.15,26.5-1.83,13.65-12.95,20.53-27.5,20.22-48.02-1-94.61-14.08-132.42-43.3-9.16-7.08-13.45-16.71-10.52-25.79,3.71-11.49,13.84-17.6,25.76-16.04,13.36,1.75,41.1,37.72,122.53,38.4Z\" />\n      <path class=\"st34\" d=\"M3163.42,893.57c-16.07.19-26.42-8.73-27.02-22.27-.56-12.73,9.23-24.89,23.5-24.65,42.09.71,81.32-11.76,114.9-35.55,10.27-7.28,24.91-1.18,29.73,7.22,6.22,10.84,3.59,22.5-6.6,30.6-37.86,30.07-84.69,44.05-134.51,44.65Z\" />\n      <g>\n        <ellipse class=\"st18\" cx=\"3578.38\" cy=\"990.59\" rx=\"82.44\" ry=\"82.45\" />\n        <circle class=\"st1\" cx=\"3575.81\" cy=\"953.03\" r=\"22.77\" />\n      </g>\n      <g>\n        <ellipse class=\"st18\" cx=\"3235.87\" cy=\"990.66\" rx=\"82.4\" ry=\"82.4\" />\n        <circle class=\"st29\" cx=\"3233.26\" cy=\"953.19\" r=\"22.87\" />\n      </g>\n    </g>\n',
  haha: '<g xmlns=\"http://www.w3.org/2000/svg\">\n      \n      <path class=\"st12\" d=\"M2589.27,897.06c12.42,6.78,12.94,22.91,6.91,32.69-6.82,11.07-20.11,14.47-32.63,8.6-42.89-20.09-86.96-34.4-133.8-42.79-10.28-1.84-16.3-11.4-17.04-19.96-.87-10.16,4.35-18.12,13.75-23.14l128.87-68.71c13.24-7.06,28.25-3.14,34.66,9.74,5.91,11.85,2.23,25.99-10.83,33.13l-69.73,38.1c27.46,8.84,53.66,18.05,79.83,32.35Z\" />\n      <path class=\"st0\" d=\"M2115.52,941.05c-15.77,8.09-32.41,3.66-37.97-11.59-5.64-15.47,3.26-28.67,18.29-34.73l72.06-29.05-66.04-32.11c-13.75-6.69-22.37-17.63-17.77-32.7,3.81-12.49,19.63-21.78,33.42-14.64l133.04,68.86c9.38,4.85,12.76,14.96,10.73,24.51-1.8,8.51-8.53,15.41-18.79,17.36-44.22,8.43-86.09,23.11-126.98,44.09Z\" />\n      <g>\n        <path class=\"st7\" d=\"M2222.86,1229.45c-24.19-13.89-43.52-28.47-61.67-48.58-38.25-42.39-62.14-95.39-68.98-152.47-1.51-12.62,5.94-24.35,17.74-27.73,149.77-42.86,304.02-48.74,454.49-8.06,11.9,3.22,18.82,12.67,17.89,24.92-7.53,98.44-67.57,183.89-158.18,222.89-65.32,28.12-138.87,24.88-201.29-10.97Z\" />\n        <path class=\"st30\" d=\"M2491.49,1174.04c-85.9,84.16-209.02,92.83-300.38,9.63,46.54-79.96,148.34-105.18,231.15-67.63,28.12,12.75,51.6,31.32,69.23,58Z\" />\n      </g>\n    </g>\n'
};
var REACT_VB = { love: '5479 757 540 540', like: '4294 705 500 500', sad: '3104 714 640 640', haha: '2043 725 590 590' };
function reactIconSVG(kind, size) {
  var s = size || 20;
  if (kind === 'sad' || kind === 'haha' || kind === 'angry') {
    return herIconSVG(kind, s).replace('<svg ', '<svg class="react-ic-svg react-' + kind + '" ');
  }
  /* Like শুধু ভেতরের অংশ; রিঅ্যাকশন না থাকলে আউটলাইন, পুরনো
     লাভ থাকলেও ভরা লাইক দেখায় (চাপলে লাভ থেকে লাইকে যায়)। */
  var cls = kind ? 'react-like' : 'react-like-off';
  return '<svg class="react-ic-svg ' + cls + '" viewBox="' + REACT_VB.like + '" width="' + s + '" height="' + s + '" aria-hidden="true">' + REACT_GLYPH.like + '</svg>';
}
function reactButtonHTML(story) {
  var react = local.reactions[story.id] === 'love' ? 'like' : (REACTS[local.reactions[story.id]] ? local.reactions[story.id] : '');
  var cls = react ? ' on react-' + react : '';
  var picker = ['like', 'sad', 'haha', 'angry'].map(function (k) {
    return '<button type="button" class="react-pick react-pick-' + k + '" data-react-pick="' + story.id + ':' + k + '" aria-label="' + REACTS[k].label + '">' + reactIconSVG(k, 34) + '<span>' + REACTS[k].label + '</span></button>';
  }).join('');
  return '<div class="react-wrap">' +
    '<button class="action-btn react-btn' + cls + '" type="button" data-react="' + story.id + '" aria-label="রিঅ্যাকশন দিন">' + reactIconSVG(react, 20) + '<span class="count">' + toBn(storyLikes(story)) + '</span></button>' +
    '<div class="react-picker">' + picker + '</div>' +
    '</div>';
}
function reactSummaryHTML(story) {
  var total = storyLikes(story);
  var comments = getComments(story).length;
  if (!comments) return ''; /* সারাংশে শুধু মন্তব্যের সংখ্যা; প্রতিক্রিয়ার আইকন/সংখ্যা বোতামেই একবার */
  return '<div class="react-summary" data-react-summary="' + story.id + '">' +
    '<span class="rs-left"></span>' +
    (comments ? '<button type="button" class="rs-comments" data-toggle-comments="' + story.id + '">' + toBn(comments) + 'টি মন্তব্য</button>' : '') +
    '</div>';
}
function updateReactUI(storyId, postEl) {
  var story = STORIES.find(function (s) { return s.id === storyId; });
  if (!story) return;
  var post = postEl || document.querySelector('.post[data-story="' + storyId + '"]');
  if (!post) return;
  var btn = post.querySelector('[data-react]');
  if (btn) {
    var react = local.reactions[storyId] === 'love' ? 'like' : (REACTS[local.reactions[storyId]] ? local.reactions[storyId] : '');
    btn.className = 'action-btn react-btn' + (react ? ' on react-' + react : '');
    btn.innerHTML = reactIconSVG(react, 20) + '<span class="count">' + toBn(storyLikes(story)) + '</span>';
  }
  var sum = post.querySelector('[data-react-summary]');
  var freshHtml = reactSummaryHTML(story);
  if (sum) {
    if (freshHtml) {
      var tmp = document.createElement('div');
      tmp.innerHTML = freshHtml;
      if (tmp.firstChild) sum.replaceWith(tmp.firstChild);
    } else {
      sum.remove();
    }
  } else if (freshHtml) {
    var actions = post.querySelector('.post-actions');
    if (actions) actions.insertAdjacentHTML('beforebegin', freshHtml);
  }
  var cbtn = post.querySelector('[data-toggle-comments] .count');
  if (cbtn) cbtn.textContent = toBn(getComments(story).length);
}
/* ---------- পাঠকের পরিচয় — নাম ঐচ্ছিক, ছবি নেই, বেনামে সুন্দর ----------
   নাম দিলে: মানুষের সিলুয়েট (গোলাপি) + নাম। নাম না দিলে: একই
   সিলুয়েট + মুখের জায়গায় প্রশ্নবোধক চিহ্ন = বেনামে। দুটো একই
   জোড়া — দেখেই বোঝা যায় কে নাম দিয়েছে, কে বেনামে। */
/* ---------- সার্ভারে প্রতিক্রিয়া/মন্তব্য — নাম-মাত্র, অ্যাকাউন্ট ছাড়া ----------
   প্রতিক্রিয়া: সার্ভারে জমা হয় (set — এক ব্রাউজারে একটাই থাকে); না
   গেলে নিজের চাপটা ফিরিয়ে নেওয়া হয়, সংখ্যা ভুল দেখায় না।
   মন্তব্য: সার্ভারে জমা হয়; সফল হলে সার্ভারের তালিকাই আসল হয়। */
function postReaction(storyId, kind, prevKind) {
  var fd = new FormData();
  fd.append('kind', kind || '');
  fd.append('name', (local.name || '').trim());
  fd.append('client', local.readerId || '');
  fetch(ADS_API_URL + '/api/stories/' + storyId + '/react', { method: 'POST', mode: 'cors', body: fd })
    .then(function (r) { if (!r.ok) throw new Error('bad'); return r.json(); })
    .then(function (d) {
      var story = STORIES.find(function (s) { return s.id === storyId; });
      if (d && d.ok && story) { story.likes = d.likes; updateReactUI(storyId); }
      else { throw new Error('bad'); }
    })
    .catch(function () {
      if (prevKind) local.reactions[storyId] = prevKind; else delete local.reactions[storyId];
      persist(); updateReactUI(storyId);
      toast('আবার চেষ্টা করো');
    });
}
function removeLocalComment(storyId, cid) {
  var list = local.comments[storyId] || [];
  list.forEach(function (x) { if (x.replies) x.replies = x.replies.filter(function (r) { return r.id !== cid; }); });
  local.comments[storyId] = list.filter(function (x) { return x.id !== cid; });
  STORIES.forEach(function (s) {
    (s.comments || []).forEach(function (c) {
      if (c.replies) c.replies = c.replies.filter(function (r) { return r.id !== cid; });
    });
  });
}
function postComment(storyId, cmt, replyTo) {
  var fd = new FormData();
  fd.append('name', (local.name || '').trim());
  fd.append('text', cmt.text);
  fd.append('client', local.readerId || '');
  if (replyTo) fd.append('reply_to', replyTo);
  fetch(ADS_API_URL + '/api/stories/' + storyId + '/comment', { method: 'POST', mode: 'cors', body: fd })
    .then(function (r) { if (!r.ok) throw new Error('bad'); return r.json(); })
    .then(function (d) {
      var story = STORIES.find(function (s) { return s.id === storyId; });
      if (d && d.ok && story) {
        removeLocalComment(storyId, cmt.id);
        story.comments = mapServerComments(d.comments_list || []);
        persist(); refreshComments(storyId); updateReactUI(storyId);
      } else { throw new Error('bad'); }
    })
    .catch(function () {
      /* জমা হয়নি — আশাবাদী মন্তব্যটা (আর তার উত্তর) তুলে নেওয়া হয়,
         নইলে মন্তব্যের সংখ্যা সার্ভারের চেয়ে ১ বেশি দেখাত। */
      removeLocalComment(storyId, cmt.id);
      persist(); refreshComments(storyId); updateReactUI(storyId);
      toast('মন্তব্য পাঠানো যায়নি, আবার চেষ্টা করো');
    });
}
function personIconSVG(size) {
  var s = size || 20;
  return '<svg viewBox="0 0 48 48" width="' + s + '" height="' + s + '" aria-hidden="true"><circle cx="24" cy="17" r="11" fill="#DD2D4A"/><path d="M6 44c0-10 8-16 18-16s18 6 18 16z" fill="#DD2D4A"/></svg>';
}
function anonIconSVG(size) {
  var s = size || 20;
  return '<svg viewBox="0 0 48 48" width="' + s + '" height="' + s + '" aria-hidden="true"><circle cx="24" cy="17" r="11" fill="#d98aa5"/><path d="M6 44c0-10 8-16 18-16s18 6 18 16z" fill="#d98aa5"/><text x="24" y="24" text-anchor="middle" font-size="16" font-weight="700" fill="#fff" font-family="Georgia, serif">?</text></svg>';
}
function displayName(name) {
  var n = (name || '').trim();
  return (n && n !== 'পাঠক') ? n : 'বেনামে';
}
function isAnonName(name) {
  var n = (name || '').trim();
  return !n || n === 'পাঠক';
}
function readerIdentityIconHTML(size) {
  return isAnonName(local.name) ? anonIconSVG(size || 22) : personIconSVG(size || 22);
}
/* গল্প লোড হচ্ছে কি না — ক্যাশে গল্প থাকলে লোডিং নয়; না থাকলে
   সার্ভারের উত্তর আসা পর্যন্ত কঙ্কাল (skeleton) দেখায়, মিথ্যে
   "প্রথম গল্প শীঘ্রই আসছে" নয়। সত্যিই গল্প না থাকলে তবেই খালি অবস্থা। */
var storiesLoading = true;
function gaugeHTML() { return '<div class="love-loading" role="status" aria-label="লোড হচ্ছে"><div class="love-gauge" aria-hidden="true"><img alt="" src="data:image/png;base64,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"><img class="gauge-needle-img" alt="" src="data:image/png;base64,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"></div><div class="love-loading-label">লোড হচ্ছে…</div></div>'; }
function skeletonHTML(n) {
  var one = '<div class="skeleton" aria-hidden="true"><div class="sk-head"><span class="sk-avatar"></span><span class="sk-line sk-w40"></span></div>' +
    '<div class="sk-cover"></div><div class="sk-line sk-w90"></div><div class="sk-line sk-w70"></div></div>';
  var out = gaugeHTML();
  for (var i = 0; i < (n || 3); i++) out += one;
  return out;
}
function renderLoadingFeed() {
  feedEl.innerHTML = skeletonHTML(3);
  loadingMoreEl.hidden = true;
}
/* ফিড একদম খালি হলে: বিজ্ঞাপন (পেইড থাকলে সেটা, নইলে হাউস স্লট)
   সবার আগে, তার নিচে একটাই নরম ভিজ্যুয়াল আর এক লাইন। */
function renderEmptyFeed() {
  if (storiesLoading) { renderLoadingFeed(); return; }
  feedEl.innerHTML = adSlotHTML() +
    '<div class="empty-state"><div class="empty-visual">' + bookSVG() + '</div>' +
    '<p class="empty-line">প্রথম গল্প শীঘ্রই আসছে</p></div>';
  armLazy(feedEl);
  loadingMoreEl.hidden = true;
}
/* বিজ্ঞাপনের ছবি না খুললে গোলাপি গ্রেডিয়েন্ট ফলব্যাক */
window.__adFallback = function (img) {
  var d = document.createElement('div');
  d.className = 'ad-media-fallback';
  d.innerHTML = megaphoneSVG();
  img.replaceWith(d);
};
/* বিজ্ঞাপনের ভিডিও না চললে একই ফলব্যাক — ফাঁকা জায়গা থাকে না */
window.__adVideoFallback = function (vid) {
  var d = document.createElement('div');
  d.className = 'ad-media-fallback';
  d.innerHTML = megaphoneSVG();
  vid.replaceWith(d);
};

/* ---------- ছবি — Cloudinary ছোট থাম্বনেইল + লেজি লোড ----------
   সাইট ভারী হবে না — Cloudinary ছবি সবসময় ছোট থাম্বনেইল হিসেবে আসে
   (w_800,q_auto,f_auto; ছোট জায়গায় w_200)। Cloudinary নয় এমন
   URL যেমন আছে তেমনই থাকে — বড় করা হয় না। পর্দার বাইরের ছবি
   ঘুমিয়ে থাকে: <img>-এ আসল ঠিকানা data-src-এ থাকে, src-এ শুধু ১px
   স্বচ্ছ জায়গা — IntersectionObserver স্ক্রলে কাছে এলেই src বসায়।
   loading="lazy" বাড়তি সুরক্ষা হিসেবেও থাকে। */
var CLOUDINARY_CLOUD = 'brvurzjg';
var LAZY_PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
function thumbURL(url, w) {
  if (!url) return url;
  var u = String(url);
  var m = u.match(/^(https?:\/\/res\.cloudinary\.com\/[^\/]+\/image\/upload\/)(.+)$/);
  if (!m) return u; /* Cloudinary নয় — যেমন আছে তেমনই, বড় করা হবে না */
  var rest = m[2].split('/');
  var first = rest[0];
  /* আগের ট্রান্সফর্ম থাকলে সরিয়ে ছোট থাম্বনেইল বসাও (v123... ভার্সন নয়) */
  if (!/^v\d+$/.test(first) && (first.indexOf(',') !== -1 || /^[a-z]+_[A-Za-z0-9]+$/.test(first))) rest.shift();
  return m[1] + 'w_' + w + ',q_auto,f_auto/' + rest.join('/');
}
function lazyImgHTML(src, cls) {
  return '<img class="' + cls + '" src="' + LAZY_PLACEHOLDER + '" data-src="' + esc(src) + '" loading="lazy" alt="">';
}
var lazyObserver = null;
function armLazy(scope) {
  var imgs = scope.querySelectorAll('img[data-src]');
  if (!('IntersectionObserver' in window)) {
    imgs.forEach(function (img) { img.src = img.dataset.src; img.removeAttribute('data-src'); });
    return;
  }
  if (!lazyObserver) {
    lazyObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var img = en.target;
        lazyObserver.unobserve(img);
        img.src = img.dataset.src;
        img.removeAttribute('data-src');
      });
    }, { rootMargin: '400px' });
  }
  imgs.forEach(function (img) { lazyObserver.observe(img); });
}

/* ---------- কভার ---------- */
function coverURL(story, w) {
  /* ড্যাশবোর্ড থেকে আসা আসল কভার থাকলে (Cloudinary লিংক) সেটাই,
     ছোট থাম্বনেইল হিসেবে; না থাকলে স্থানীয় হালকা SVG মলাট। */
  var c = (story.cover || '').trim();
  if (c) return thumbURL(c, w || 800);
  var v = story.coverVariant === 2 ? 2 : 1;
  return 'assets/images/cover-' + (story.genre || 'romantic') + '-' + v + '.svg';
}

/* ---------- ফিড ---------- */
/* পোস্টের মাথা — লেখকের ছবি + নাম, পাতার নয়। ছবি থাকলে ছোট
   Cloudinary থাম্বনেইল (w_200), লেজি-লোড; ছবি না থাকলে বা খুলতে
   না পারলে নামের প্রথম অক্ষরের গোলাপি বৃত্ত। লেখক না থাকলে শুধু
   তখনই পাতার নাম (শব্দের শহর) আর "শ" অবতার। */
function postAvatarHTML(story) {
  var name = (story.author || '').trim();
  var photo = (story.author_photo || story.authorPhoto || '').trim();
  if (!name) return '<div class="post-avatar">শ</div>';
  var initial = esc(name[0]);
  if (photo) {
    /* সরাসরি src — লেজি নয়: অবতার ছোট আর পাতার ওপরেই থাকে */
    return '<div class="post-avatar"><img src="' + esc(thumbURL(photo, 200)) + '" data-initial="' + initial + '" alt="" onerror="window.__postAvatarFallback && window.__postAvatarFallback(this)"></div>';
  }
  return '<div class="post-avatar">' + initial + '</div>';
}
window.__postAvatarFallback = function (img) {
  var box = img.parentElement;
  if (box) box.textContent = img.dataset.initial || 'শ';
};
var feedEl = document.getElementById('feed');
var shelfFeedEl = document.getElementById('shelfFeed');
var searchWrap = document.getElementById('searchWrap');
var searchSugEl = document.getElementById('searchSug');
var loadingMoreEl = document.getElementById('loadingMore');
if (loadingMoreEl) loadingMoreEl.innerHTML = gaugeHTML();
var sentinelEl = document.getElementById('sentinel');

var activeGenre = 'all';
var searchText = '';
var renderedCount = 0;
var filteredStories = [];

function getComments(story) {
  var extra = local.comments[story.id] || [];
  var base = (story.comments || []).slice();
  return base.concat(extra);
}
function storyLikes(story) {
  /* সার্ভারের সংখ্যাই আসল — নিজের প্রতিক্রিয়া সার্ভারে জমা হয়, তাই +১ যোগ করা চলবে না */
  return (story.likes || 0);
}
/* ---------- সার্চ — নাম লিখলেই গল্প চলে আসে, ভুল লিখলেও সাজেশন ----------
   norm: বাংলা বানানের সাধারণ ভুল সহ্য করে (শ/ষ→স, ণ→ন, য়→য, যতি-চিহ্ন বাদ)
   — "রক্তজবা" লিখলে রক্তজবা আসেই, "রক্তজোবা" লিখলেও সাজেশনে আসে। */
function norm(s) {
  return (s || '').toLowerCase()
    .replace(/[য়]/g, 'য').replace(/[শষ]/g, 'স').replace(/ণ/g, 'ন')
    /* স্বরচিহ্ন (া ি ী ু ূ ৃ ে ৈ ো ৌ ্) বাদ — "রাজনিতি" লিখলেও "রাজনীতি" মেলে */
    .replace(/[\u09BE-\u09CC\u09CD]/g, '')
    .replace(/[^\u0980-\u09ffa-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}
/* নামের পরিচয়-মিল — ফাঁকা আর ইউনিকোডের (NFD) ফারাক সহ্য করে;
   সার্ভারের _norm_name-এর মতোই। সার্চের norm() নয় — ওটা স্বরচিহ্ন
   বাদ দেয়, পরিচয় মেলাতে চলবে না। NFD, NFC নয় — ড়-এর মতো অক্ষর
   NFC-তে এক হয় না, NFD-তে হয়। */
function normName(s) {
  var v = String(s || '').trim().replace(/\s+/g, ' ');
  try { v = v.normalize('NFD'); } catch (e) {}
  return v.toLowerCase();
}
function lev(a, b) {
  var m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  var d = [], i, j;
  for (i = 0; i <= m; i++) d[i] = [i];
  for (j = 0; j <= n; j++) d[0][j] = j;
  for (i = 1; i <= m; i++) for (j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
/* ---------- হ্যাশট্যাগ — গল্পের ট্যাগ + ধরন; চাপ দিলে ওই ট্যাগের সব গল্প ---------- */
function storyTags(s) {
  var tags = ((s.tags || []).slice());
  if (s.genre && tags.indexOf(s.genre) === -1) tags.push(s.genre);
  var seen = {}, out = [];
  tags.forEach(function (t) {
    t = String(t).trim().replace(/^#+/, '').replace(/\s+/g, '');
    if (t && !seen[t]) { seen[t] = 1; out.push(t); }
  });
  return out.slice(0, 4);
}
/* লেখকের নামের বাংলা রূপ — লাতিন নামের লেখককেও বাংলায় খুঁজতে
   (নতুন লাতিন-নামের লেখক এলে এখানে তার বাংলা রূপ যোগ করো) */
var AUTHOR_ALIASES = { 'Zakiya Shanta': ['জাকিয়া শান্তা', 'জাকিয়া', 'শান্তা'] };
function authorAltText(name) {
  var a = AUTHOR_ALIASES[name] || [];
  return a.map(function (x) { return norm(x); }).join(' ');
}
/* দুটি নাম একই লেখক কি না — ফাঁকা/ইউনিকোডের ফারাক আর লাতিন↔বাংলা
   রূপ সহ্য করে (সার্ভারের _author_names_match-এর মতোই)। খালি নাম
   কখনো মেলে না। */
function authorNamesMatch(a, b) {
  var na = normName(a), nb = normName(b), i, j;
  if (!na || !nb) return false;
  if (na === nb) return true;
  function variants(n) {
    var vs = [n], key, aks, k;
    for (key in AUTHOR_ALIASES) {
      aks = AUTHOR_ALIASES[key];
      if (normName(key) === n) {
        for (k = 0; k < aks.length; k++) vs.push(normName(aks[k]));
      } else {
        for (k = 0; k < aks.length; k++) {
          if (normName(aks[k]) === n) vs.push(normName(key));
        }
      }
    }
    return vs;
  }
  var va = variants(na), vb = variants(nb);
  for (i = 0; i < va.length; i++) for (j = 0; j < vb.length; j++) {
    if (va[i] === vb[j]) return true;
  }
  return false;
}
function storyFields(s) {
  var ch = (s.chapters || []).map(function (c) { return (c.title || '') + ' ' + (c.body || '').slice(0, 400); }).join(' ');
  return { title: norm(s.title), author: norm(s.author) + ' ' + authorAltText(s.author), genre: norm(s.genre), body: norm(ch), tags: norm(storyTags(s).join(' ')) };
}
function scoreStory(s, words) {
  var f = storyFields(s), score = 0, i, w;
  for (i = 0; i < words.length; i++) {
    w = words[i];
    var inTitle = f.title.indexOf(w) !== -1, inAuthor = f.author.indexOf(w) !== -1;
    var inGenre = f.genre.indexOf(w) !== -1, inBody = f.body.indexOf(w) !== -1;
    var inTags = f.tags.indexOf(w) !== -1;
    if (!inTitle && !inAuthor && !inGenre && !inBody && !inTags) return -1;
    if (inTitle) score += 10 + (f.title.indexOf(w) === 0 ? 5 : 0);
    if (inAuthor) score += 6;
    if (inTags) score += 8;
    if (inGenre) score += 3;
    if (inBody) score += 2;
  }
  return score;
}
/* ভুল খোঁজে সবচেয়ে কাছের গল্পগুলো — সাজেশন হিসেবে (শব্দে শব্দে মিলিয়ে) */
function suggestStories(q, limit) {
  var nq = norm(q);
  if (!nq) return [];
  var qw = nq.split(' ').filter(Boolean);
  return STORIES.map(function (s) {
    var tw = norm(s.title).split(' ').filter(Boolean);
    var score = 0, firstBest = 99;
    qw.forEach(function (w, wi) {
      var best = 99;
      tw.forEach(function (t) {
        var d = lev(w, t);
        if (t.indexOf(w) !== -1 || w.indexOf(t) !== -1) d = Math.min(d, 1);
        if (d < best) best = d;
      });
      if (wi === 0) firstBest = best;
      score += Math.max(0, 8 - best);
    });
    if (norm(s.title).indexOf(nq) !== -1) score += 20;
    return { s: s, score: score, firstBest: firstBest };
  }).filter(function (x) { return x.score >= 6 && x.firstBest <= 2; })
    .sort(function (a, b) { return b.score - a.score; })
    .slice(0, limit || 4).map(function (x) { return x.s; });
}
function applyFilters() {
  var list = STORIES.slice();
  if (activeGenre !== 'all') list = list.filter(function (s) { return s.genre === activeGenre; });
  if (searchText) {
    var words = norm(searchText).split(' ').filter(Boolean);
    list = list.map(function (s) { return { s: s, score: scoreStory(s, words) }; })
      .filter(function (x) { return x.score >= 0; })
      .sort(function (a, b) { return b.score - a.score || (b.s.featured ? 1 : 0) - (a.s.featured ? 1 : 0) || (b.s.createdAt - a.s.createdAt); })
      .map(function (x) { return x.s; });
  } else {
    list.sort(function (a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (b.createdAt - a.createdAt); });
  }
  filteredStories = list;
  renderedCount = 0;
  adSlotCursor = 0; /* নতুন করে সাজালে বিজ্ঞাপনের পালাও গোড়া থেকে */
  recentAdKeys = [];
  feedEl.innerHTML = '';
  renderMore();
}
/* খোঁজার ফলের শিরোনাম + সংখ্যা (বাংলা সংখ্যায়) */
function searchHeadingHTML(count) {
  var label = searchText ? 'খোঁজার ফল' : ((GENRE_LABEL[activeGenre] || '') + ' গল্প');
  return '<h2 class="search-heading" data-search-heading>' + esc(label) +
    ' · <span class="search-count">' + toBn(count) + 'টি গল্প</span></h2>';
}
function renderMore() {
  if (!filteredStories.length) {
    loadingMoreEl.hidden = true;
    if (searchText || activeGenre !== 'all') {
      /* খোঁজা/ধরন ছাঁকার ফল শূন্য হলেও শিরোনাম+সংখ্যা (০) থাকে */
      var emptyHead = searchHeadingHTML(0);
      /* খোঁজা/ধরন ছাঁকার ফল শূন্য হলে বার্তা দেখায় — ভুল খোঁজেও সাজেশন */
      var sug = searchText ? suggestStories(searchText, 4) : [];
      var sugHtml = sug.length ? '<p style="text-align:center;margin:6px 0 2px;color:var(--muted)">আপনি কি এগুলো খুঁজছিলেন?</p><p style="text-align:center">' +
        sug.map(function (s) { return '<button class="chip" type="button" data-suggest="' + esc(s.title) + '">' + esc(toBn(s.title)) + '</button>'; }).join(' ') + '</p>' : '';
      feedEl.innerHTML = emptyHead + '<p class="comment-empty" style="text-align:center;padding:24px 8px;">' +
        (searchText ? 'এই খোঁজে কোনো গল্প মেলেনি' : 'এই ধরনে এখনো গল্প নেই') +
        '</p>' + sugHtml + '<p style="text-align:center"><button class="chip" id="resetFilters" type="button">সব গল্প দেখুন</button></p>';
      var reset = document.getElementById('resetFilters');
      if (reset) reset.addEventListener('click', function () {
        searchText = ''; document.getElementById('searchBox').value = '';
        activeGenre = 'all'; renderChips(); applyFilters();
      });
      Array.prototype.forEach.call(feedEl.querySelectorAll('[data-suggest]'), function (b) {
        b.addEventListener('click', function () {
          searchText = b.getAttribute('data-suggest');
          document.getElementById('searchBox').value = searchText;
          saveSearch(searchText);
          applyFilters();
        });
      });
    } else {
      /* একদম খালি ফিড: বিজ্ঞাপন সবার আগে, তার নিচে খালি অবস্থা */
      renderEmptyFeed();
    }
    return;
  }
  var slice = filteredStories.slice(renderedCount, renderedCount + LAZY_STEP);
  var html = '';
  var inSearch = !!(searchText || activeGenre !== 'all');
  if (inSearch && renderedCount === 0) html += searchHeadingHTML(filteredStories.length);
  slice.forEach(function (story, i) {
    var pos = renderedCount + i + 1; /* ১-ভিত্তিক অবস্থান */
    html += postHTML(story);
    if (!inSearch && (pos === AD_FIRST_AFTER || (pos > AD_FIRST_AFTER && (pos - AD_FIRST_AFTER) % AD_EVERY_POSTS === 0))) { /* খোঁজার ফলে বিজ্ঞাপন নয় */
      /* বিজ্ঞাপন স্লট পালা করে আসে — জোড় স্লটে পেইড বিজ্ঞাপন
         (না থাকলে হাউস), বিজোড় স্লটে সবসময় হাউস; হাউস বিজ্ঞাপন
         তাই স্ক্রল করতে করতে বারবার চোখে পড়ে। */
      html += adSlotHTML();
    }
  });
  feedEl.insertAdjacentHTML('beforeend', html);
  armLazy(feedEl);
  renderedCount += slice.length;
  loadingMoreEl.hidden = renderedCount >= filteredStories.length;
}
/* পর্বের আসল সংখ্যা — প্রতিটা পর্ব আলাদা গল্প হিসেবে থাকে (শিরোনামে
   "— পর্ব N"), তাই অধ্যায় গুনলে ১ দেখাত। একই ধারাবাহিকের সব পর্ব
   গুনে আসল সংখ্যা; ধারাবাহিক না হলে অধ্যায়ের সংখ্যাই। */
function seriesBase(title) {
  return String(title || '').replace(/\s*[\u2014\u2013-]\s*পর্ব\s*[০-৯0-9]+\s*$/, '').trim();
}
function episodeCount(story) {
  var eps = (story.chapters || []).length;
  var base = seriesBase(story.title);
  if (base && base !== String(story.title || '').trim()) {
    var n = STORIES.filter(function (x) { return seriesBase(x.title) === base; }).length;
    if (n > eps) return n;
  }
  return eps;
}
function postHTML(story) {
  var eps = (story.chapters || []).length;
  var saved = !!local.bookmarks[story.id];
  var comments = getComments(story);
  /* ছবি না থাকলে ছবির ঘর একদম নেই — শুধু লেখা, ফেসবুকের মতো।
     আসল কভার থাকলেই ছবি আসে, লেজি-লোডসহ। */
  var coverHTML = '';
  if ((story.cover || '').trim()) {
    var cover = lazyImgHTML(coverURL(story), 'post-cover' + (eps === 0 ? ' plain' : ''));
    coverHTML = cover;
  }
  var pinned = story.featured ? '<span class="post-pinned">★ আজকের গল্প</span>' : '';
  var meta = [(GENRE_LABEL[story.genre] || ''), toBn(episodeCount(story)) + ' পর্ব', (story.status || 'চলমান')].filter(Boolean).join(' · ');
  /* ঝলক: প্রথম পর্বের লেখা থেকে দুই লাইন (ছবির শুরু থেকে শেষ মাথা
     পর্যন্ত ভরে); দুই লাইন পূর্ণ হলে আর আরও লেখা থাকলে তবেই
     দ্বিতীয় লাইনের শেষে "আরও পড়ুন" — দুই লাইন না ভরলে নয়।
     ঝলকের লেখা আর কভার চাপা যায় না — কোথাও যায় না; শুধু "আরও পড়ুন" চাপলে একই পাতায় খোলে।
     ট্যাগ ঝলকে থাকে না — খোলা গল্পেই শুধু, পুরো লেখার নিচে। */
  var firstBody = ((story.chapters || [])[0] || {}).body || '';
  var body = '<div class="post-body"><h3 class="post-title">' + esc(toBn(story.title)) +
    ((story.demo || story.is_demo) ? ' <span class="pill-demo">ডেমো</span>' : '') + '</h3>' +
    '<p class="post-meta">' + esc(meta) + '</p>' +
    storyExcerptHTML(firstBody, story.id);
  if (eps === 0) body += '<p class="post-coming">প্রথম পর্ব শীঘ্রই আসছে</p>';
  body += '</div>';
  return '<article class="post" data-story="' + story.id + '">' +
    '<div class="post-head">' + postAvatarHTML(story) +
    '<div><div class="post-name">' + esc((story.author || '').trim() || 'শব্দের শহর') + '<span class="post-verified" title="ভেরিফায়েড লেখক">' + WC_BADGE_SVG + '</span></div><div class="post-time">' + relTime(story.createdAt) + '</div></div>' + pinned + '</div>' +
    coverHTML + body +
    reactSummaryHTML(story) +
    '<div class="post-actions">' +
      reactButtonHTML(story) +
      '<button class="action-btn comment-btn" type="button" data-toggle-comments="' + story.id + '" aria-expanded="false" aria-label="মন্তব্য দেখুন">' + COMMENT_SVG + ' <span class="count">' + toBn(comments.length) + '</span></button>' +
      '<button class="action-btn' + (saved ? ' on' : '') + '" type="button" data-bookmark="' + story.id + '" aria-label="বুকমার্ক করুন">' + (saved ? STAR_FILLED_SVG : STAR_OUTLINE_SVG) + '</button>' +
      '<button class="action-btn share" type="button" data-share="' + story.id + '" aria-label="শেয়ার করুন">' + SHARE_SVG + '</button>' +
    '</div>' +
    '<div class="comments" data-comments="' + story.id + '">' + commentsHTML(story, false) + '</div>' +
    '</article>';
}

/* ---------- মন্তব্য — ফেসবুকের মতো: একটাই লেখার ঘর, নামের ঘর নেই ----------
   মন্তব্যের বাক্সে নাম লেখা ঝামেলা — তাই নামের ঘর নেই। পরিচয়
   (নাম, ঐচ্ছিক) একবার ঠিক হয় অবতারের চাপে; না দিলে বেনামে।
   মন্তব্যের সেকশন বন্ধ থাকে — মন্তব্য বোতামে চাপ দিলে খোলে। */
var SEND_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>';
var activeReply = null; /* { storyId, commentId, name } — কোন মন্তব্যের উত্তর লেখা হচ্ছে */
function commentsHTML(story, showAll) {
  var comments = getComments(story).slice().sort(function (a, b) { return b.createdAt - a.createdAt; });
  var html = '';
  if (!comments.length) {
    html += '<p class="comment-empty">এখনো কোনো মন্তব্য নেই — গল্পটা কেমন লাগল, জানিয়ে যান।</p>';
  } else {
    var shown = showAll ? comments : comments.slice(0, 2);
    shown.forEach(function (c) { html += commentHTML(story, c, false); });
    if (!showAll && comments.length > 2) {
      html += '<button class="show-all-comments" type="button" data-show-all="' + story.id + '">সব মন্তব্য দেখুন · ' + toBn(comments.length) + 'টি</button>';
    }
  }
  if (activeReply && activeReply.storyId === story.id) {
    html += '<div class="reply-chip"><span>' + esc(activeReply.name) + ' — কে উত্তর দিচ্ছেন</span><button type="button" data-reply-cancel="' + story.id + '" aria-label="উত্তর বাতিল">✕</button></div>';
  }
  html += '<div class="comment-box">' +
    '<button type="button" class="reader-avatar-btn" data-identity="' + story.id + '" aria-label="আপনার পরিচয়">' + readerIdentityIconHTML(22) + '</button>' +
    '<input type="text" placeholder="মন্তব্য লিখুন…" data-comment-input="' + story.id + '">' +
    '<button type="button" class="comment-send" data-send-comment="' + story.id + '" aria-label="মন্তব্য পাঠান">' + SEND_SVG + '</button></div>';
  return html;
}
/* ব্যাজ শুধু নাম মিললেই — সার্ভার যাচাই করে দেয়, তবু গেটওয়েতেও
   নাম দিয়ে আবার দেখা হয় (পুরোনো ক্যাশে ভুল role থাকলেও ব্যাজ ওঠে
   না)। টাইপ করা নামে কখনো ব্যাজ নেই; গেটওয়ে থেকে লেখকের উত্তরও
   সাধারণ মানুষ হিসেবেই দেখায় — টিক আসে শুধু ড্যাশবোর্ড থেকে। */
function commentRoleValid(story, c) {
  if (c.role === 'admin') return (c.name || '').trim() === 'অ্যাডমিন';
  if (c.role === 'writer') return authorNamesMatch(c.name, story.author);
  return false;
}
function commentHTML(story, c, isReply) {
  var liked = !!local.commentLikes[c.id];
  var count = (c.likes || 0) + (liked ? 1 : 0);
  var mine = !!c.mine || (local.name && c.name === local.name);
  var anon = isAnonName(c.name);
  var html = '<div class="comment"><div class="comment-avatar' + (anon ? ' anon' : '') + '">' + (anon ? anonIconSVG(20) : personIconSVG(20)) + '</div>' +
    '<div class="comment-body"><div class="comment-bubble">' +
    '<div class="comment-name">' + esc(displayName(c.name)) + (commentRoleValid(story, c) ? ' <span class="wc-verified" style="width:14px;height:14px;vertical-align:-2px;display:inline-block">' + WC_BADGE_SVG + '</span>' : '') + '</div>' +
    '<div class="comment-text">' + esc(c.text) + '</div></div>' +
    '<div class="comment-tools"><span class="comment-time">' + relTime(c.createdAt) + '</span>' +
    '<button type="button" class="c-like' + (liked ? ' on' : '') + '" data-like-comment="' + c.id + '">' + reactIconSVG(liked ? 'like' : '', 14) + 'পছন্দ · ' + toBn(count) + '</button>' +
    (isReply ? '' : '<button type="button" data-reply-comment="' + story.id + ':' + c.id + '">উত্তর দিন</button>') +
    (mine ? '<button type="button" data-delete-comment="' + story.id + ':' + c.id + '">মুছুন</button>' : '') +
    '</div>';
  if (!isReply && c.replies && c.replies.length) {
    html += '<div class="comment-replies">' +
      c.replies.slice().sort(function (a, b) { return a.createdAt - b.createdAt; })
        .map(function (r) { return commentHTML(story, r, true); }).join('') + '</div>';
  }
  html += '</div></div>';
  return html;
}
function refreshComments(storyId) {
  var story = STORIES.find(function (s) { return s.id === storyId; });
  var box = document.querySelector('[data-comments="' + storyId + '"]');
  if (story && box) box.innerHTML = commentsHTML(story, box.dataset.showAll === '1');
}
/* ---------- পাঠকের পরিচয় — নাম একবার, ঐচ্ছিক, ছবি নেই ----------
   মন্তব্যের বাক্সে নামের ঘর নেই — নাম লেখা ঝামেলা। পরিচয় ঠিক হয়
   একবার, এখানে: নাম দিলে নামে, না দিলে বেনামে। ব্রাউজারে থাকে
   (localStorage), অ্যাকাউন্ট/ইমেইল/পাসওয়ার্ড কিছু লাগে না। */
var identitySheet = null, identityBackdrop = null;
function buildIdentitySheet() {
  identityBackdrop = document.createElement('div');
  identityBackdrop.className = 'sheet-backdrop';
  identityBackdrop.id = 'identityBackdrop';
  identityBackdrop.hidden = true;
  identitySheet = document.createElement('div');
  identitySheet.className = 'share-sheet identity-sheet';
  identitySheet.id = 'identitySheet';
  identitySheet.hidden = true;
  identitySheet.setAttribute('role', 'dialog');
  identitySheet.setAttribute('aria-label', 'আপনার পরিচয়');
  identitySheet.innerHTML =
    '<div class="sheet-handle"></div>' +
    '<h3 class="sheet-title">আপনার নাম</h3>' +
    '<p class="identity-note">ঐচ্ছিক — না দিলে বেনামে দেখাবে</p>' +
    '<input class="letter-input" id="identityName" type="text" placeholder="নাম লিখুন" maxlength="40" autocomplete="name">' +
    '<button class="write-cta" id="identitySave" type="button">সংরক্ষণ করুন</button>' +
    '<button class="sheet-close" id="identityAnon" type="button">বেনামে থাকুন</button>' +
    '<button class="sheet-close" id="identityClose" type="button">বন্ধ করুন</button>';
  document.body.appendChild(identityBackdrop);
  document.body.appendChild(identitySheet);
  identityBackdrop.addEventListener('click', closeIdentitySheet);
  identitySheet.querySelector('#identityClose').addEventListener('click', closeIdentitySheet);
  identitySheet.querySelector('#identityName').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); identitySheet.querySelector('#identitySave').click(); }
  });
  identitySheet.querySelector('#identitySave').addEventListener('click', function () {
    var v = (identitySheet.querySelector('#identityName').value || '').trim().slice(0, 40);
    local.name = v; persist();
    closeIdentitySheet();
    renderReaderAvatars();
    toast(v ? 'পরিচয় সংরক্ষণ হয়েছে' : 'বেনামে থাকছেন');
  });
  identitySheet.querySelector('#identityAnon').addEventListener('click', function () {
    local.name = ''; persist();
    closeIdentitySheet();
    renderReaderAvatars();
    toast('বেনামে থাকছেন');
  });
}
function openIdentitySheet() {
  if (!identitySheet) buildIdentitySheet();
  var input = identitySheet.querySelector('#identityName');
  input.value = local.name || '';
  identitySheet.hidden = false;
  identityBackdrop.hidden = false;
  setTimeout(function () { input.focus(); }, 60);
}
function closeIdentitySheet() {
  if (!identitySheet) return;
  identitySheet.hidden = true;
  identityBackdrop.hidden = true;
}
function renderReaderAvatars() {
  var btns = document.querySelectorAll('[data-identity]');
  for (var i = 0; i < btns.length; i++) btns[i].innerHTML = readerIdentityIconHTML(22);
}

/* ---------- তাক ---------- */
function renderShelf() {
  var saved = STORIES.filter(function (s) { return local.bookmarks[s.id]; });
  var note = '<p class="shelf-note">তারকা চাপা গল্প এখানে থাকে — এই ব্রাউজারেই জমা থাকে।</p>';
  if (!saved.length) {
    var hasBookmarks = Object.keys(local.bookmarks || {}).some(function (k) { return local.bookmarks[k]; });
    shelfFeedEl.innerHTML = note + ((storiesLoading && hasBookmarks) ? skeletonHTML(2)
      : '<div class="empty-state"><div class="empty-visual empty-visual-small">' + STAR_OUTLINE_SVG + '</div>' +
        '<p class="empty-line">এখনো কিছু জমা হয়নি</p></div>');
    return;
  }
  shelfFeedEl.innerHTML = note + saved.map(function (s) { return postHTML(s); }).join('');
  armLazy(shelfFeedEl);
}

/* ---------- পড়া চালিয়ে যান — আপাতত বাদ (ব্যবহারকারীর নির্দেশ, ২০২৬-১২-০৬) ---------- */
function renderContinue() {
  var section = document.getElementById('continueSection');
  if (section) section.hidden = true;
  var list = document.getElementById('continueList');
  if (list) list.innerHTML = '';
}

/* ---------- ধরনের চিপ — বারের নিচে নয়, খোঁজার সাজেশনে ----------
   ধরন ছাঁকার লজিক একই আছে — চিপগুলো এখন শুধু সাজেশন প্যানেলে দেখায়।
   সাজেশন ব্যক্তিগত: এই ব্রাউজারে পাঠক যা যা খুঁজেছে (localStorage,
   শুধু এই ডিভাইসে) সবার আগে, তারপর ধরনের চিপ, তারপর মিলে যাওয়া গল্প। */
var SEARCH_HISTORY_KEY = 'shobder-shohor-searches';
function loadSearchHistory() {
  try {
    var a = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || '[]');
    if (!Array.isArray(a)) return [];
    return a.filter(function (x) { return typeof x === 'string' && x.trim(); }).slice(0, 6);
  } catch (e) { return []; }
}
function saveSearch(q) {
  q = (q || '').trim();
  if (!q) return;
  var h = loadSearchHistory().filter(function (x) { return x !== q; });
  h.unshift(q);
  h = h.slice(0, 6);
  try { localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(h)); } catch (e) {}
}
function renderSearchSug() {
  if (!searchSugEl) return;
  var q = (document.getElementById('searchBox').value || '').trim();
  var html = '';
  var h = loadSearchHistory();
  if (h.length) {
    html += '<div class="sug-row">' + h.map(function (x) {
      return '<button class="chip" type="button" data-sug-recent="' + esc(x) + '">' + esc(x) + '</button>';
    }).join('') + '</div>';
  }
  html += '<div class="sug-row">' + GENRES.map(function (g) {
    return '<button class="chip' + (activeGenre === g.key ? ' active' : '') + '" type="button" data-genre="' + g.key + '">' + g.label + '</button>';
  }).join('') + '</div>';
  var stories = q ? suggestStories(q, 4) : [];
  if (stories.length) {
    html += '<div class="sug-row">' + stories.map(function (s) {
      return '<button class="chip" type="button" data-sug-story="' + esc(s.title) + '">' + esc(toBn(s.title)) + '</button>';
    }).join('') + '</div>';
  }
  searchSugEl.innerHTML = html;
}
function showSearchSug() { renderSearchSug(); if (searchSugEl) searchSugEl.hidden = false; }
function hideSearchSug() { if (searchSugEl) searchSugEl.hidden = true; }
function renderChips() { renderSearchSug(); }

/* ---------- লেখক — প্রোফাইলের তালিকা, আর প্রোফাইলে তার গল্প ফিড আকারে ----------
   আলাদা গল্পের তালিকার পাতা নেই — ফিডই গল্পের জায়গা। এখানে শুধু
   লেখকদের প্রোফাইল; প্রোফাইলে চাপ দিলে তার সব গল্প হোম ফিডের মতোই
   একটার নিচে আরেকটা আসে (postHTML — একই ফিড ব্যবস্থা, অন্য কিছু নয়)।
   দুটোই একই STORIES থেকে পড়ে; নতুন ডেটা বানানো হয় না। */
var writersView = document.getElementById('writersView');
var writersListEl = document.getElementById('writersList');
var writersListWrap = document.getElementById('writersListWrap');
var writerProfileWrap = document.getElementById('writerProfileWrap');
var writerHeadEl = document.getElementById('writerHead');
var writerFeedEl = document.getElementById('writerFeed');
var writersSearch = '';

function writerStats(name) {
  var mine = STORIES.filter(function (s) { return (s.author || '') === name; });
  return {
    stories: mine.length,
    eps: mine.reduce(function (n, s) { return n + (s.chapters || []).length; }, 0),
    views: mine.reduce(function (n, s) { return n + (s.views || 0); }, 0),
    /* likes-ই মোট প্রতিক্রিয়া (পুরনো Love-সহ Like+Sad+Haha) — সার্ভারেই যোগফল জমে */
    likes: mine.reduce(function (n, s) { return n + (s.likes || 0); }, 0),
    comments: mine.reduce(function (n, s) { return n + getComments(s).length; }, 0)
  };
}
function writerNames() {
  var names = [];
  STORIES.forEach(function (s) {
    var a = s.author || 'শব্দের শহর';
    if (names.indexOf(a) === -1) names.push(a);
  });
  return names;
}
/* লেখকের ছবি — ড্যাশবোর্ডে রাখা লেখক-তথ্য থেকে আসে (গল্পের
   author_photo ফিল্ড; পরে পাবলিক API এলে লেখক-তালিকা থেকেও আসতে
   পারে)। ছবি থাকলে ছোট Cloudinary থাম্বনেইল (w_200), লেজি-লোড;
   না থাকলে নামের প্রথম অক্ষরের গোলাপি বৃত্ত — কখনো ভাঙা ছবি নয়।
   ছবি খুলতে না পারলেও বৃত্তে ফিরে যায় (__avatarFallback)। */
function writerPhoto(name) {
  for (var i = 0; i < STORIES.length; i++) {
    var s = STORIES[i];
    if ((s.author || '') === name) {
      var p = (s.author_photo || s.authorPhoto || '').trim();
      if (p) return p;
    }
  }
  return '';
}
/* লেখক-কার্ডের আইকন — ব্যবহারকারীর ইলাস্ট্রেটর SVG
   (workspace/user/files/Untitled-1.svg) থেকে নেওয়া আসল path হুবহু;
   শুধু ব্যাজের রং → সাইটের প্রাইমারি #DD2D4A। ছবি (embedded <image>)
   নেওয়া হয়নি — প্রত্যেক কার্ডে লেখকের নিজের ছবি বসে। */
var WC_BADGE_SVG = '<svg viewBox="0 0 64.41 65.33" aria-hidden="true"><g transform="translate(-1008.99 -1358.48)"><path fill="#DD2D4A" d="M1068.69,1382.81l-.96-.46c-3.35-1.6-5.23-5.23-4.6-8.89l.18-1.05c1.15-6.65-5.71-11.81-11.78-8.86l-.96.47c-3.34,1.63-7.35.83-9.81-1.95l-.71-.8c-4.48-5.05-12.79-2.9-14.27,3.69l-.23,1.04c-.81,3.62-3.93,6.26-7.64,6.46l-1.07.06c-6.74.35-10.24,8.19-6.01,13.45l.67.83c2.33,2.89,2.44,6.98.28,10l-.62.87c-3.93,5.49.02,13.12,6.77,13.09h1.07c3.71-.02,6.98,2.44,8,6.01l.29,1.03c1.85,6.49,10.27,8.16,14.45,2.87l.66-.84c2.3-2.91,6.26-3.94,9.69-2.5l.98.41c6.23,2.61,12.78-2.94,11.25-9.51l-.24-1.04c-.84-3.62.83-7.35,4.08-9.13l.94-.51c5.92-3.24,5.67-11.83-.42-14.73Z"/><polyline fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" points="1029.5 1391.15 1037.65 1399.29 1053.45 1383.49"/></g></svg>';
var WC_STACKS_SVG = '<svg viewBox="0 0 58.12 57.49" aria-hidden="true"><g transform="translate(-804.16 -1562.37)"><path fill="currentColor" d="M852.9,1619.86h-25.27c-5.18,0-9.38-4.21-9.38-9.38v-25.27c0-5.18,4.21-9.38,9.38-9.38h25.27c5.17,0,9.38,4.21,9.38,9.38v25.27c0,5.18-4.21,9.38-9.38,9.38ZM827.63,1581.96c-1.79,0-3.25,1.46-3.25,3.25v25.27c0,1.79,1.46,3.25,3.25,3.25h25.27c1.79,0,3.25-1.46,3.25-3.25v-25.27c0-1.79-1.46-3.25-3.25-3.25h-25.27Z"/><path fill="currentColor" d="M813.19,1606.65c-1.39,0-2.65-.95-2.98-2.36l-5.8-24.59c-.57-2.44-.16-4.96,1.16-7.09s3.39-3.62,5.84-4.19l24.59-5.8c2.44-.57,4.96-.16,7.09,1.16,2.13,1.32,3.62,3.39,4.19,5.83.39,1.65-.63,3.3-2.28,3.69-1.64.39-3.3-.63-3.69-2.28-.41-1.75-2.17-2.84-3.9-2.43l-24.59,5.8c-.85.2-1.57.71-2.03,1.45-.46.74-.6,1.61-.4,2.45l5.8,24.59c.39,1.65-.63,3.3-2.28,3.69-.24.06-.47.08-.71.08Z"/></g></svg>';
var WC_VIEWS_SVG = '<svg viewBox=\"0 0 52.78 52.78\" aria-hidden=\"true\"><g transform=\"translate(-554.56 -1564.72)\"><path fill=\"currentColor\" d=\"M580.95,1607.79c-9.2,0-16.68-7.48-16.68-16.68s7.48-16.68,16.68-16.68,16.68,7.48,16.68,16.68-7.48,16.68-16.68,16.68ZM580.95,1579.43c-6.44,0-11.68,5.24-11.68,11.68s5.24,11.68,11.68,11.68,11.68-5.24,11.68-11.68-5.24-11.68-11.68-11.68Z\"/><path fill=\"currentColor\" d=\"M593.15,1617.5h-24.4c-7.83,0-14.19-6.37-14.19-14.19v-24.4c0-7.83,6.37-14.19,14.19-14.19h24.4c7.83,0,14.19,6.37,14.19,14.19v24.4c0,7.83-6.37,14.19,14.19,14.19ZM568.75,1569.72c-5.07,0-9.19,4.12-9.19,9.19v24.4c0,5.07,4.12,9.19,9.19,9.19h24.4c5.07,0,9.19-4.12,9.19-9.19v-24.4c0-5.07-4.12-9.19-9.19-9.19h-24.4Z\"/></g></svg>';
function writerAvatarHTML(name) {
  var initial = esc((name || 'শ')[0]);
  var photo = writerPhoto(name);
  if (photo) {
    /* সরাসরি src — লেজি নয়: লেখকের ছবি ছোট আর পাতার ওপরেই থাকে */
    return '<img class="writer-photo" src="' + esc(thumbURL(photo, 200)) + '" data-initial="' + initial + '" alt="" onerror="window.__avatarFallback && window.__avatarFallback(this)">';
  }
  return '<span class="writer-avatar">' + initial + '</span>';
}
window.__avatarFallback = function (img) {
  var s = document.createElement('span');
  s.className = 'writer-avatar';
  s.textContent = img.dataset.initial || 'শ';
  img.replaceWith(s);
};
/* লেখকের সংখ্যা নামসহ — ভিউ/গল্প/ভালোবাসা/মন্তব্য, শুধু সংখ্যা নয় */
function writerStatsHTML(st, short) {
  if (short) return '<span class="wc-stats wc-stats-short">' +
    '<span class="wc-stat">' + WC_VIEWS_SVG + '<b>' + compactBn(st.views) + '</b></span>' +
    '<span class="wc-stat">' + WC_STACKS_SVG + '<b>' + toBn(st.stories) + '</b></span></span>';
  return '<span class="wc-stats">' +
    '<span class="wc-stat">' + WC_VIEWS_SVG + '<b>' + compactBn(st.views) + '</b><small>ভিউ</small></span>' +
    '<span class="wc-stat">' + WC_STACKS_SVG + '<b>' + toBn(st.stories) + '</b><small>গল্প</small></span>' +
    '<span class="wc-stat">' + LOVE_HEART_SVG + '<b>' + compactBn(st.likes) + '</b><small>ভালোবাসা</small></span>' +
    '<span class="wc-stat">' + COMMENT_SVG + '<b>' + compactBn(st.comments) + '</b><small>মন্তব্য</small></span></span>';
}
function renderWriters() {
  var names = writerNames();
  if (writersSearch) {
    var words = norm(writersSearch).split(' ').filter(Boolean);
    names = names.filter(function (a) {
      var na = norm(a) + ' ' + authorAltText(a);
      return words.every(function (w) { return na.indexOf(w) !== -1; });
    });
  }
  names.sort(function (a, b) { return writerStats(b).stories - writerStats(a).stories || (a < b ? -1 : 1); });
  if (!names.length) {
    writersListEl.innerHTML = storiesLoading ? skeletonHTML(2)
      : '<p class="list-empty">' + (writersSearch ? 'এই খোঁজে কোনো লেখক মেলেনি' : 'এখনো কোনো লেখক নেই') + '</p>';
    return;
  }
  writersListEl.innerHTML = names.map(function (a) {
    var st = writerStats(a);
    return '<article class="writer-card" data-writer-row="' + esc(a) + '">' +
      '<span class="wc-photo">' + writerAvatarHTML(a) + '</span>' +
      '<span class="wc-name-row"><span class="wc-name">' + esc(a) + '</span>' +
      '<span class="wc-verified" title="ভেরিফায়েড লেখক">' + WC_BADGE_SVG + '</span></span>' +
      writerStatsHTML(st, true) + '</article>';
  }).join('');
  armLazy(writersListEl);
}
/* চিঠি — শুধু লেখকের প্রোফাইলে। পাঠক এখান থেকে লেখে; চিঠি একমুখী —
   লেখক চিঠির উত্তর দেয় না, মন্তব্যে বা গল্পে উত্তর দেয়। নেভে চিঠি নেই। */
var LETTER_ICON_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M15.2 2.4c.75.04 1.4.7 1.5 1.44l.01 5.98c-.12.91-.71 1.5-1.62 1.62l-7.9.02c-.19-.02-.34.03-.46.13l-3.32 4.41c-.41.41-1.01.31-1.14-.26V3.94c.01-.77.7-1.51 1.48-1.54z"/><path opacity=".55" d="M21.6 8.2l-.01 11.85c-.03.83-.79 1.59-1.64 1.51H8.85c-.91.07-1.56-.7-1.72-1.54l-.01-5.86c.13-.89.68-1.46 1.56-1.65l7.96-.01c.19.02.35-.03.48-.14l3.39-4.48c.37-.33.98-.2 1.06.31z"/></svg>';
/* ভালোবাসা — star_icon-2 শিটের Love হার্টের একই পথ, শুধু হার্টটুকু
   (বৃত্ত নেই), ভরা গোলাপি; প্রতিক্রিয়ার লাভ (বৃত্তে সাদা হার্ট) নয়। */
var LOVE_HEART_SVG = '<svg viewBox="5321.75 553.97 863.96 867.96" width="17" height="17" aria-hidden="true"><path fill="currentColor" d="M5679.83,819.79c29.68,12.07,52.33,31.81,68.9,63.59,139.5-195.16,366,43.07,152.99,228.47-35.4,35.13-112.05,100.81-151.72,131.34-76.6-65.46-181.66-136.69-226.64-229.45-47.31-106.46,34.81-238.07,156.47-193.94Z"/></svg>';
/* /api/writers — লেখকের id আর নিশ্চিত ভালোবাসার সংখ্যা; প্রোফাইল
   খুললে এটা দিয়েই সংখ্যা আর ভালোবাসা বোতাম বসে। তালিকায় লেখক না
   থাকলেও বোতাম বসে (renderWriterProfile দেখো) — তখন নাম দিয়ে
   /api/writers/by-name থেকে বিকাশ নম্বর আনা হয়। */
var writersApi = null;
var writersApiByNorm = {};
function loadWritersApi(cb) {
  if (writersApi) { cb(); return; }
  fetch(WRITERS_API_URL).then(function (r) { return r.json(); }).then(function (d) {
    writersApi = {};
    writersApiByNorm = {};
    (d.writers || []).forEach(function (w) { writersApi[w.name] = w; writersApiByNorm[normName(w.name)] = w; });
    cb();
  }).catch(function () { writersApi = {}; writersApiByNorm = {}; cb(); });
}
var letterWriter = null, letterStoryId = null;
/* প্রোফাইল থেকে ফেরার জায়গা — ফিড থেকে এলে ফিড, লেখক-তালিকা থেকে
   এলে তালিকা; কোথা থেকে আসা, সেটা না জানলে তালিকাই ধরা হয়। */
var writerBackTo = 'writers';
function openWriter(name, from) {
  if (!name) return;
  writerBackTo = (from === 'feed') ? 'feed' : 'writers';
  /* ভিউ বদল — হোম ফিড থেকে এলেও প্রোফাইল দেখা যায় (showWriters-এর মতো)।
     প্রোফাইলের মাথা সব পথে একই: লেখক-খোঁজা বার থাকে না, থিম আইকন থাকে। */
  document.body.classList.remove('writers-open');
  document.getElementById('writersSearchHead').hidden = true;
  homeView.hidden = true; shelfView.hidden = true; writersView.hidden = false;
  setActiveNav(navWriters);
  loadWritersApi(function () { renderWriterProfile(name); });
  document.title = name + ' — শব্দের শহর';
  window.scrollTo(0, 0);
}
function renderWriterProfile(name) {
  var st = writerStats(name);
  var mine0 = STORIES.filter(function (s) { return (s.author || '') === name; });
  /* ভালোবাসা বোতাম — গল্প আছে এমন সব লেখকের প্রোফাইলে আসে। /api/writers-এ
     লেখক থাকলে তার id দিয়ে (নামের বানান একটু আলাদা হলেও normName-এ
     মেলে); না থাকলে — বা তালিকা আনতে না পারলে — নাম দিয়ে। বোতামে চাপ
     দিলে /api/writers/by-name থেকে বিকাশ নম্বর আনা হয়। সংখ্যাটা শুধু
     তালিকা থেকে জানা গেলেই দেখায়; না জানা গেলে সংখ্যা ছাড়া বোতাম। */
  var wApi = writersApi[name] || writersApiByNorm[normName(name)] || null;
  var dnCount = wApi ? (wApi.donations || 0) : 0;
  var backLabel = writerBackTo === 'feed' ? 'ফিড' : 'সব লেখক';
  var loveBtn = '';
  if (mine0.length) {
    var donateAttrs = (wApi && wApi.id) ? ' data-donate-writer="' + wApi.id + '"'
      : ' data-donate-writer="" data-donate-name="' + esc(name) + '"';
    loveBtn = '<button class="love-btn btn-secondary" type="button" aria-label="ভালোবাসা পাঠান"' + donateAttrs + '>' + LOVE_HEART_SVG + (dnCount ? '<span class="love-count">' + toBn(dnCount) + '</span>' : '') + '</button>';
  }
  var headBtns = (mine0.length ? '<button class="letter-btn btn-secondary" type="button" data-letter-writer="' + esc(name) + '">' + LETTER_ICON_SVG + ' চিঠি পাঠান</button>' : '')
    + loveBtn;
  writerHeadEl.innerHTML =
    '<button class="writers-back" type="button" data-writers-back><svg viewBox="165 970 870 610" aria-hidden="true"><defs><linearGradient id="gwBackGradW" x1="171.4" y1="1275.87" x2="1026.23" y2="1275.87" gradientUnits="userSpaceOnUse"><stop offset=".01" stop-color="#F26A8D"/><stop offset="1" stop-color="#DD2D4A"/></linearGradient></defs><path fill="url(#gwBackGradW)" d="M402.69,1338.92l152.31,154.41c15.67,15.88,13.82,60.74,1.35,77.33-13.29,17.67-66.49,31.02-83.43,14.61l-245.59-237.94c-20.27-19.64-78.45-66.26-46.59-97.54l276.11-271.06c24.76-24.31,64.99-25.27,88.64-7.7,25.53,18.97,29.35,67.58,7.66,89.69l-147.76,150.66,557.98,1.34c28.97.07,60.14,28.81,62.6,52.72,3.33,32.42-25.29,72.43-61.26,72.49l-562.02.98Z"/></svg> ' + backLabel + '</button>' +
    '<span class="wc-photo">' + writerAvatarHTML(name) + '</span>' +
    '<span class="wc-name-row"><span class="wc-name">' + esc(name) + '</span>' +
    '<span class="wc-verified" title="ভেরিফায়েড লেখক">' + WC_BADGE_SVG + '</span></span>' +
    writerStatsHTML(st) +
    (headBtns ? '<div class="writer-head-btns">' + headBtns + '</div>' : '');
  var mine = STORIES.filter(function (s) { return (s.author || '') === name; });
  mine.sort(function (a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (b.createdAt - a.createdAt); });
  writerFeedEl.innerHTML = mine.map(postHTML).join('');
  armLazy(writerHeadEl);
  armLazy(writerFeedEl);
  writersListWrap.hidden = true;
  writerProfileWrap.hidden = false;
  mastheadTitle.innerHTML = 'লেখক <span class="title-accent">লেখিকা</span>';
  mastheadTitle.setAttribute('title', 'লেখক লেখিকা');
}
function showWritersList() {
  writerProfileWrap.hidden = true;
  writersListWrap.hidden = false;
  document.body.classList.add('writers-open');
  document.getElementById('writersSearchHead').hidden = false;
  mastheadTitle.innerHTML = 'লেখক <span class="title-accent">লেখিকা</span>';
  mastheadTitle.setAttribute('title', 'লেখক লেখিকা');
  document.title = 'লেখক লেখিকা — শব্দের শহর';
  renderWriters();
  window.scrollTo(0, 0);
}

/* ভিউ — এক নিয়ম, দুই জায়গায়: গল্প খোলা রেখে ৬০ সেকেন্ড পড়লেই
   ভিউ গোনা হয়, এক সেশনে (এক ট্যাবে) একবার। ৬০ সেকেন্ডের আগে
   বন্ধ করলে বা পাতা ছাড়লে ভিউ গোনা হয় না। লুকানো ট্যাবে সময়
   জমে না — শুধু চোখের সামনে খোলা থাকা সময়ই গোনা হয়। */
var VIEW_READ_SECONDS = 60;
var _viewTimers = {}; /* storyId -> {secs, iv} */
function scheduleView(storyId) {
  try { if (sessionStorage.getItem('ss-viewed-' + storyId)) return; } catch (e) {}
  if (_viewTimers[storyId]) return;
  var t = { secs: 0, iv: null };
  _viewTimers[storyId] = t;
  t.iv = setInterval(function () {
    var post = document.querySelector('.post[data-story="' + storyId + '"]');
    if (!post || !post.querySelector('.post-text.expanded')) { cancelView(storyId); return; }
    if (document.hidden) return;
    t.secs++;
    if (t.secs >= VIEW_READ_SECONDS) { cancelView(storyId); countView(storyId); }
  }, 1000);
}
function cancelView(storyId) {
  var t = _viewTimers[storyId];
  if (!t) return;
  clearInterval(t.iv);
  delete _viewTimers[storyId];
}
/* ভিউ পাঠানো — এক সেশনে একবার; ক্যাশের সংখ্যাটাও তাজা করা হয়,
   যাতে ৫ মিনিটের ভেতর রিলোডে পুরোনো সংখ্যা না দেখায়। */
function countView(storyId) {
  try {
    var key = 'ss-viewed-' + storyId;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch (e) {}
  fetch(STORIES_URL + '/' + storyId + '/view', { method: 'POST', mode: 'cors' })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      var s = STORIES.find(function (x) { return x.id === storyId; });
      if (s && d && d.views) s.views = d.views;
      updateCachedStoryViews(storyId, d && d.views);
    }).catch(function () {});
}
function updateCachedStoryViews(storyId, views) {
  if (views === undefined || views === null) return;
  try {
    var raw = JSON.parse(localStorage.getItem(STORIES_CACHE_KEY) || 'null');
    if (!raw || !Array.isArray(raw.list)) return;
    var hit = false;
    raw.list.forEach(function (a) { if (a.id === storyId) { a.views = views; hit = true; } });
    if (hit) localStorage.setItem(STORIES_CACHE_KEY, JSON.stringify(raw));
  } catch (e) {}
}
/* ---------- শেয়ার ---------- */
var shareSheet = document.getElementById('shareSheet');
var shareBackdrop = document.getElementById('sheetBackdrop');
var shareStory = null;
function shareText(story) {
  var eps = (story.chapters || []).length;
  var meta = (GENRE_LABEL[story.genre] || '') + ' · ' + toBn(episodeCount(story)) + ' পর্ব';
  return story.title + ' — ' + (story.author || 'শব্দের শহর') + '\n' + meta + '\n' + (story.synopsis || '') +
    '\nশব্দের শহরে পড়ুন: ' + FB_PAGE_URL + '\n#শব্দেরশহর #বাংলাগল্প';
}
/* শেয়ার লেখা ক্লিপবোর্ডে কপি — কপি বোতাম, Imo আর Instagram একই পথে যায় */
function copyShareText(doneEl) {
  var input = document.getElementById('copyInput');
  function ok() { doneEl.textContent = '✓ কপি হয়েছে'; doneEl.hidden = false; }
  function fail() { doneEl.textContent = 'কপি হয়নি — আবার চেষ্টা করুন'; doneEl.hidden = false; }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(input.value).then(ok, fail);
  } else {
    input.select();
    try { document.execCommand('copy') ? ok() : fail(); } catch (e) { fail(); }
  }
}
function setShareMore(open) {
  document.getElementById('shareMore').hidden = !open;
  var btn = document.getElementById('shareMoreBtn');
  btn.classList.toggle('open', open);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}
function openShare(story) {
  shareStory = story;
  var text = shareText(story);
  var url = FB_PAGE_URL;
  document.getElementById('shareFb').href = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url) + '&quote=' + encodeURIComponent(text);
  document.getElementById('shareWa').href = 'https://wa.me/?text=' + encodeURIComponent(text);
  document.getElementById('shareTg').href = 'https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text);
  document.getElementById('shareX').href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(text);
  document.getElementById('shareLi').href = 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(url);
  document.getElementById('shareGm').href = 'https://mail.google.com/mail/?view=cm&fs=1&to=&su=' + encodeURIComponent(story.title) + '&body=' + encodeURIComponent(text);
  document.getElementById('copyInput').value = text;
  document.getElementById('copyDone').hidden = true;
  /* ফোনে নেটিভ শেয়ার থাকলে 'See more'-এর ভেতরে বাড়তি বোতাম দেখাও */
  document.getElementById('nativeShareBtn').hidden = !navigator.share;
  setShareMore(false);
  shareSheet.hidden = false;
  shareBackdrop.hidden = false;
}
function closeShare() { shareSheet.hidden = true; shareBackdrop.hidden = true; shareStory = null; setShareMore(false); }
document.getElementById('shareClose').addEventListener('click', closeShare);
shareBackdrop.addEventListener('click', closeShare);
document.getElementById('shareMoreBtn').addEventListener('click', function () {
  setShareMore(document.getElementById('shareMore').hidden);
});
document.getElementById('copyBtn').addEventListener('click', function () {
  copyShareText(document.getElementById('copyDone'));
});
/* Imo আর Instagram-এর ওয়েব শেয়ার ঠিকানা নেই — চাপলে লেখা কপি হয়,
   পাঠক সেখান থেকে অ্যাপে বসিয়ে নেয় */
document.getElementById('shareImo').addEventListener('click', function () {
  copyShareText(document.getElementById('copyDone'));
});
document.getElementById('shareIg').addEventListener('click', function () {
  copyShareText(document.getElementById('copyDone'));
});
document.getElementById('nativeShareBtn').addEventListener('click', function () {
  if (shareStory && navigator.share) {
    navigator.share({ title: shareStory.title, text: shareText(shareStory), url: FB_PAGE_URL }).catch(function () {});
  }
});

/* ---------- লেখার স্টুডিও (টাইটেলে ৫ ট্যাপ) + এক ক্লিকে হোম ---------- */
var tapTimes = [];
var titleNavTimer = null;
document.getElementById('mastheadTitle').addEventListener('click', function () {
  var now = Date.now();
  tapTimes = tapTimes.filter(function (t) { return now - t < 2500; });
  tapTimes.push(now);
  if (tapTimes.length >= 5) {
    tapTimes = [];
    if (titleNavTimer) { clearTimeout(titleNavTimer); titleNavTimer = null; }
    document.getElementById('writeModal').hidden = false;
    document.getElementById('writeBackdrop').hidden = false;
    return;
  }
  if (titleNavTimer) clearTimeout(titleNavTimer);
  titleNavTimer = setTimeout(function () {
    titleNavTimer = null;
    tapTimes = [];
    if (!document.getElementById('shelfView').hidden || !document.getElementById('writersView').hidden) showHome();
  }, 300);
});
function closeWrite() {
  document.getElementById('writeModal').hidden = true;
  document.getElementById('writeBackdrop').hidden = true;
}
document.getElementById('writeClose').addEventListener('click', closeWrite);
document.getElementById('writeBackdrop').addEventListener('click', closeWrite);

/* ---------- নেভিগেশন — মাথার শিরোনামটাই পাতার শিরোনাম ---------- */
var homeView = document.getElementById('homeView');
var shelfView = document.getElementById('shelfView');
var navHome = document.getElementById('navHome');
var navWriters = document.getElementById('navWriters');
var navShelf = document.getElementById('navShelf');
var mastheadTitle = document.getElementById('mastheadTitle');
function setActiveNav(btn) {
  [navHome, navWriters, navShelf].forEach(function (b) { b.classList.toggle('active', b === btn); });
}
function showHome() {
  homeView.hidden = false; shelfView.hidden = true; writersView.hidden = true;
  document.body.classList.remove('writers-open');
  document.getElementById('writersSearchHead').hidden = true;
  setActiveNav(navHome);
  mastheadTitle.innerHTML = 'শব্দের <span class="title-accent">শহর</span>';
  mastheadTitle.setAttribute('title', 'শব্দের শহর');
  document.title = 'শব্দের শহর — City of words';
  window.scrollTo(0, 0);
}
function showShelf() {
  homeView.hidden = true; shelfView.hidden = false; writersView.hidden = true;
  document.body.classList.remove('writers-open');
  document.getElementById('writersSearchHead').hidden = true;
  setActiveNav(navShelf);
  mastheadTitle.innerHTML = 'আমার <span class="title-accent">তাক</span>';
  mastheadTitle.setAttribute('title', 'আমার তাক');
  document.title = 'আমার তাক — শব্দের শহর';
  renderShelf();
  window.scrollTo(0, 0);
}
function showWriters() {
  homeView.hidden = true; shelfView.hidden = true; writersView.hidden = false;
  setActiveNav(navWriters);
  showWritersList();
}
navHome.addEventListener('click', showHome);
navWriters.addEventListener('click', showWriters);
navShelf.addEventListener('click', showShelf);

/* ---------- ক্লিক হ্যান্ডলিং (ইভেন্ট ডেলিগেশন) ---------- */
var suppressReactClick = false;
document.addEventListener('click', function (e) {
  /* রিঅ্যাকশন পিকার — বাইরে চাপ দিলে বন্ধ */
  if (!e.target.closest('.react-wrap')) {
    var openPickers = document.querySelectorAll('.react-wrap.picker-open');
    for (var pi = 0; pi < openPickers.length; pi++) openPickers[pi].classList.remove('picker-open');
  }
  /* লেখকের প্রোফাইলে চাপ — তার গল্পের ফিড খোলে */
  var w = e.target.closest('[data-writer-row]');
  if (w) { openWriter(w.dataset.writerRow, 'writers'); return; }
  /* লেখকের ছবি বা নামে চাপ — তার প্রোফাইল খোলে */
  var ph = e.target.closest('.post-head');
  if (ph) { var pa = ph.closest('[data-story]'); if (pa) { var ps = STORIES.find(function (s) { return s.id === +pa.dataset.story; }); if (ps && (ps.author || '').trim()) { /* প্রোফাইলের নিজের ফিডে চাপ — ফেরার জায়গা বদলায় না */ var inProfile = !!ph.closest('#writerProfileWrap'); openWriter(ps.author.trim(), inProfile ? writerBackTo : 'feed'); return; } } }
  /* প্রোফাইল থেকে ফেরা — যেখান থেকে আসা, সেখানে (ফিড → ফিড, তালিকা → তালিকা) */
  var wb = e.target.closest('[data-writers-back]');
  if (wb) { if (writerBackTo === 'feed') showHome(); else showWritersList(); return; }
  var sb = e.target.closest('[data-shelf-back]');
  if (sb) { showHome(); return; }
  /* হ্যাশট্যাগে চাপ — ওই ট্যাগের সব গল্প খুঁজে দেখায় */
  var tg = e.target.closest('[data-tag]');
  if (tg) {
    searchText = '#' + tg.getAttribute('data-tag');
    document.getElementById('searchBox').value = searchText;
    saveSearch(searchText);
    searchWrap.hidden = false;
    showHome(); applyFilters();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  var t = e.target.closest('[data-react],[data-react-pick],[data-toggle-comments],[data-bookmark],[data-share],[data-expand],[data-collapse],[data-send-comment],[data-show-all],[data-like-comment],[data-reply-comment],[data-reply-cancel],[data-delete-comment],[data-genre],[data-sug-recent],[data-sug-story],[data-letter-writer],[data-donate-writer],[data-identity]');
  if (!t) return;
  var story, id;
  if (t.dataset.react) {
    /* এক চাপে Like — লং-প্রেসের পরের চাপ নয় */
    if (suppressReactClick) { suppressReactClick = false; return; }
    id = +t.dataset.react;
    var prevReact = local.reactions[id] || '';
    if (local.reactions[id] === 'like') delete local.reactions[id];
    else local.reactions[id] = 'like';
    persist();
    /* Like-ই একটা পছন্দ — পিকার বন্ধ হয় */
    var rwrap = t.closest('.react-wrap');
    if (rwrap) rwrap.classList.remove('picker-open');
    updateReactUI(id, t.closest('.post'));
    postReaction(id, local.reactions[id] || '', prevReact);
  } else if (t.dataset.reactPick) {
    var rpk = t.dataset.reactPick.split(':');
    id = +rpk[0];
    var kind = rpk[1];
    var prevPick = local.reactions[id] || '';
    if (local.reactions[id] === kind) delete local.reactions[id];
    else local.reactions[id] = kind;
    persist();
    var wrap = t.closest('.react-wrap');
    if (wrap) wrap.classList.remove('picker-open');
    updateReactUI(id, t.closest('.post'));
    postReaction(id, local.reactions[id] || '', prevPick);
  } else if (t.dataset.toggleComments) {
    /* মন্তব্য বোতাম — সেকশন খোলে/বন্ধ হয়, ফেসবুকের মতো */
    id = +t.dataset.toggleComments;
    var post = t.closest('.post');
    if (post) {
      var open = post.classList.toggle('comments-open');
      t.classList.toggle('on', open);
      t.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        var ci = post.querySelector('[data-comment-input="' + id + '"]');
        if (ci) setTimeout(function () { ci.focus(); }, 60);
      }
    }
  } else if (t.dataset.bookmark) {
    id = +t.dataset.bookmark;
    local.bookmarks[id] = !local.bookmarks[id]; persist();
    t.classList.toggle('on', !!local.bookmarks[id]);
    t.innerHTML = local.bookmarks[id] ? STAR_FILLED_SVG : STAR_OUTLINE_SVG;
    toast(local.bookmarks[id] ? 'তাকে রাখা হয়েছে' : 'তাক থেকে সরানো হয়েছে');
  } else if (t.dataset.share) {
    story = STORIES.find(function (s) { return s.id === +t.dataset.share; });
    if (story) openShare(story);
  } else if (t.dataset.expand) {
    expandPost(+t.dataset.expand, t.closest('.post'));
  } else if (t.dataset.collapse) {
    collapsePost(+t.dataset.collapse, t.closest('.post'));
  } else if (t.dataset.letterWriter) {
    var wn = t.dataset.letterWriter;
    var mine = STORIES.filter(function (s) { return (s.author || '') === wn; });
    if (!mine.length) { toast('এখনো কোনো গল্প নেই'); return; }
    letterWriter = wn;
    letterStoryId = mine[0].id;
    document.getElementById('letterTo').textContent = wn + ' — কে চিঠি';
    document.getElementById('letterName').value = local.name || '';
    letterSheet.hidden = false; letterBackdrop.hidden = false;
    document.getElementById('letterText').focus();
  } else if (t.dataset.donateWriter !== undefined || t.dataset.donateName) {
    /* ভালোবাসা — লেখকের বিকাশ নম্বর ফর্মেই দেখায়; টাকা সরাসরি
       লেখকের বিকাশে যায়, এখানে শুধু হিসাব জমা হয়। id থাকলে সেই
       পথে, না থাকলে (গল্পের লেখক /api/writers-এ নেই) নাম দিয়ে
       /api/writers/by-name থেকে আনা হয়। বিকাশ নম্বর না থাকলে
       ফর্ম খোলে না — টাকা কোথায় যাবে, তা না জেনে ফর্ম নয়। */
    var wid = t.dataset.donateWriter ? +t.dataset.donateWriter : 0;
    var wname = t.dataset.donateName || '';
    var infoUrl = wid ? (ADS_API_URL + '/api/writers/' + wid + '/donate')
      : (ADS_API_URL + '/api/writers/by-name?name=' + encodeURIComponent(wname));
    fetch(infoUrl).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.name) { toast('ভালোবাসা পাঠানো যায়নি'); return; }
      if (!d.bkash) { toast('এই লেখকের বিকাশ নম্বর এখনো যুক্ত হয়নি'); return; }
      donateWriterId = d.id || null;
      donateWriterName = d.name || wname;
      document.getElementById('donateTo').textContent = d.name + ' — কে ভালোবাসা';
      document.getElementById('donateBkash').innerHTML = 'বিকাশ Send Money: <b>' + esc(d.bkash || '') + '</b>';
      resetDonateForm();
      document.getElementById('donateName').value = local.name || '';
      donateSheet.hidden = false; donateBackdrop.hidden = false;
      document.getElementById('donateMobile').focus();
    }).catch(function () { toast('ভালোবাসা পাঠানো যায়নি'); });
  } else if (t.dataset.sendComment) {
    /* নামের ঘর নেই — পরিচয় (ঐচ্ছিক নাম) ব্রাউজার থেকে আসে, না দিলে বেনামে */
    id = +t.dataset.sendComment;
    story = STORIES.find(function (s) { return s.id === id; });
    var textInput = document.querySelector('[data-comment-input="' + id + '"]');
    var text = (textInput.value || '').trim();
    if (!text) { toast('মন্তব্য লিখুন'); return; }
    var cmt = {
      id: 'c' + Date.now(), name: (local.name || '').trim(), text: text,
      createdAt: Date.now(), likes: 0, replies: [], mine: true
    };
    /* উত্তর — সার্ভারের মন্তব্যের উত্তর সার্ভারেই যায় (সাময়িকভাবে
       এখানেও দেখায়); স্থানীয় মন্তব্যের উত্তর আপাতত এখানেই থাকে */
    var replyToServer = '';
    if (activeReply && activeReply.storyId === id) {
      var tgt = null;
      if (story) getComments(story).forEach(function (x) { if (x.id === activeReply.commentId) tgt = x; });
      if (tgt && String(tgt.id).charAt(0) === 's') { replyToServer = tgt.id; (tgt.replies = tgt.replies || []).push(cmt); }
      else if (tgt) { (tgt.replies = tgt.replies || []).push(cmt); }
      else { (local.comments[id] = local.comments[id] || []).push(cmt); }
      activeReply = null;
    } else {
      (local.comments[id] = local.comments[id] || []).push(cmt);
    }
    persist();
    textInput.value = '';
    refreshComments(id);
    updateReactUI(id);
    postComment(id, cmt, replyToServer);
  } else if (t.dataset.showAll) {
    var cbox = document.querySelector('[data-comments="' + t.dataset.showAll + '"]');
    if (cbox) { cbox.dataset.showAll = '1'; refreshComments(+t.dataset.showAll); }
  } else if (t.dataset.likeComment) {
    var cid = t.dataset.likeComment;
    local.commentLikes[cid] = !local.commentLikes[cid]; persist();
    var cwrap = t.closest('[data-comments]');
    if (cwrap) refreshComments(+cwrap.dataset.comments);
  } else if (t.dataset.replyComment) {
    /* উত্তর — একটাই লেখার ঘরে উত্তর লেখা হয়, চিপে দেখায় কাকে উত্তর দিচ্ছেন */
    var rp = t.dataset.replyComment.split(':');
    var rid = +rp[0], rcid = rp[1];
    var rstory = STORIES.find(function (s) { return s.id === rid; });
    var rc = getComments(rstory).filter(function (x) { return x.id === rcid; })[0];
    activeReply = { storyId: rid, commentId: rcid, name: rc ? displayName(rc.name) : 'বেনামে' };
    refreshComments(rid);
    var rpost = document.querySelector('.post[data-story="' + rid + '"]');
    if (rpost) {
      rpost.classList.add('comments-open');
      var rbtn = rpost.querySelector('[data-toggle-comments]');
      if (rbtn) { rbtn.classList.add('on'); rbtn.setAttribute('aria-expanded', 'true'); }
      var rinput = rpost.querySelector('[data-comment-input="' + rid + '"]');
      if (rinput) setTimeout(function () { rinput.focus(); }, 60);
    }
  } else if (t.dataset.replyCancel) {
    activeReply = null;
    refreshComments(+t.dataset.replyCancel);
    var cpost = document.querySelector('.post[data-story="' + t.dataset.replyCancel + '"]');
    var cinput = cpost && cpost.querySelector('[data-comment-input="' + t.dataset.replyCancel + '"]');
    if (cinput) cinput.focus();
  } else if (t.dataset.deleteComment) {
    var dp = t.dataset.deleteComment.split(':');
    if (confirm('মুছুন নিশ্চিত?')) {
      var dlist = (local.comments[+dp[0]] || []).filter(function (c) {
        if (c.id === dp[1]) return false;
        if (c.replies) c.replies = c.replies.filter(function (r) { return r.id !== dp[1]; });
        return true;
      });
      local.comments[+dp[0]] = dlist;
      persist(); refreshComments(+dp[0]);
      updateReactUI(+dp[0]);
    }
  } else if (t.dataset.identity !== undefined) {
    openIdentitySheet();
  } else if (t.dataset.genre) {
    activeGenre = t.dataset.genre; renderChips(); hideSearchSug(); applyFilters();
  } else if (t.dataset.sugRecent || t.dataset.sugStory) {
    /* সাজেশনে চাপ — নিজের আগের খোঁজ বা মিলে যাওয়া গল্প: ওই খোঁজটাই চলে */
    searchText = t.dataset.sugRecent || t.dataset.sugStory;
    document.getElementById('searchBox').value = searchText;
    saveSearch(searchText);
    hideSearchSug();
    applyFilters();
  }
});
/* ---------- লং-প্রেসে রিঅ্যাকশন পিকার (টাচ) — ডেস্কটপে হোভারেই খোলে (CSS) ---------- */
var lpTimer = null, lpWrap = null, lpFired = false;
document.addEventListener('touchstart', function (e) {
  var b = e.target.closest ? e.target.closest('[data-react]') : null;
  if (!b) return;
  lpWrap = b.closest('.react-wrap');
  lpFired = false;
  lpTimer = setTimeout(function () {
    lpFired = true;
    if (lpWrap) lpWrap.classList.add('picker-open');
  }, 500);
}, { passive: true });
function clearLp() {
  if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
  if (lpFired) { suppressReactClick = true; setTimeout(function () { suppressReactClick = false; }, 350); }
  lpFired = false; lpWrap = null;
}
document.addEventListener('touchend', clearLp);
document.addEventListener('touchmove', function () {
  if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
  lpWrap = null;
});
/* ---------- ডাবল-ট্যাপ / ডাবল-ক্লিক — ইনস্টাগ্রামের মতো (2026-12-07) ----------
   কভারে ডাবল-ট্যাপ/ডাবল-ক্লিক → লাভ রিঅ্যাকশন (বড় হার্টের অ্যানিমেশনসহ)।
   লেখায় ডাবল-ট্যাপ/ডাবল-ক্লিক → আরও পড়ুনের মতোই খোলে; আবার ডাবল করলে
   কম পড়ুনের মতোই বন্ধ হয়। এক চাপে লেখা/কভারে কিছুই হয় না — কোনো
   নেভিগেশন নেই। হোম ফিড আর লেখকের প্রোফাইল — দুই জায়গাতেই চলে, কারণ
   দুটোতেই একই postHTML আর একই ডকুমেন্ট-লেভেল হ্যান্ডলার।
   টাচে দুই চাপ ৩০০ মিলিসেকেন্ডের ভেতরে হলে ডাবল-ট্যাপ; মোবাইলে একই
   জেসচারে touchend-এর পর dblclick-ও আসতে পারে — টাচে ফায়ার হলে তার
   পরের একটাই dblclick আটকানো হয়, যাতে কাজ দুবার না হয়; মাউসের
   ডাবল-ক্লিক কখনো আটকায় না, তাই দ্রুত দুবার ডাবল-ক্লিকও চলে। */
if (!document.getElementById('shobder-dbltap-style')) {
  var _dblStyle = document.createElement('style');
  _dblStyle.id = 'shobder-dbltap-style';
  _dblStyle.textContent =
    '.post-cover,.post-text{touch-action:manipulation;-webkit-tap-highlight-color:transparent}' +
    '.shobder-like-burst{color:#DD2D4A;position:fixed;z-index:9999;pointer-events:none;display:flex;align-items:center;justify-content:center;animation:shobder-like-pop .9s ease-out forwards}' +
    '@keyframes shobder-like-pop{0%{transform:scale(.3);opacity:0}25%{transform:scale(1.15);opacity:1}45%{transform:scale(1);opacity:1}100%{transform:scale(1.1) translateY(-14px);opacity:0}}';
  (document.head || document.body).appendChild(_dblStyle);
}
var DBL_TAP_MS = 300;   /* টাচে দুই চাপের মাঝে এই সময়ের ভেতরে হলে ডাবল */
var DBL_SUPPRESS_MS = 500; /* টাচে ফায়ার হলে ব্রাউজার একই জেসচারে একটা dblclick-ও পাঠাতে পারে — সেটা একবারই আটকাও */
var _dblLastTap = { key: '', at: 0 };
var _dblSuppress = { key: '', at: 0 }; /* শুধু টাচ-পথই বসায়; মাউসের ডাবল-ক্লিক কখনো আটকায় না */
function dblKey(kind, storyId) { return kind + ':' + storyId; }
/* টাচে ফায়ার হলো — তার পরপরই আসা একই জেসচারের dblclick-টা ফেলে দাও (একবারই) */
function dblTouchFired(kind, storyId) { _dblSuppress = { key: dblKey(kind, storyId), at: Date.now() }; }
function dblShouldDrop(kind, storyId) {
  if (_dblSuppress.key !== dblKey(kind, storyId)) return false;
  if ((Date.now() - _dblSuppress.at) >= DBL_SUPPRESS_MS) { _dblSuppress = { key: '', at: 0 }; return false; }
  _dblSuppress = { key: '', at: 0 };
  return true;
}
/* কভারের উপরে বড় লাইক — শুধু ভেতরের অংশটুকু (ব্যাচ ১৮) */
function showLikeBurst(img) {
  if (!img || !img.getBoundingClientRect) return;
  var r = img.getBoundingClientRect();
  if (!r.width || !r.height) return;
  var size = Math.max(72, Math.min(120, Math.round(Math.min(r.width, r.height) * 0.45)));
  var el = document.createElement('div');
  el.className = 'shobder-like-burst';
  el.setAttribute('aria-hidden', 'true');
  el.style.left = (r.left + r.width / 2 - size / 2) + 'px';
  el.style.top = (r.top + r.height / 2 - size / 2) + 'px';
  el.style.width = size + 'px';
  el.style.height = size + 'px';
  el.innerHTML = '<svg class="react-ic-svg" viewBox="' + REACT_VB.like + '" width="' + size + '" height="' + size + '" aria-hidden="true">' + REACT_GLYPH.like + '</svg>';
  document.body.appendChild(el);
  setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 950);
}
/* ডাবল-ট্যাপে লাইক — পিকারের মতোই একই রিঅ্যাকশন পথ, সার্ভারেও জমে */
function likeStory(storyId, img) {
  var story = STORIES.find(function (s) { return s.id === storyId; });
  if (!story) return;
  var prev = local.reactions[storyId] || '';
  if (prev !== 'like') {
    local.reactions[storyId] = 'like';
    persist();
    updateReactUI(storyId, img ? img.closest('.post') : null);
    postReaction(storyId, 'like', prev);
  }
  showLikeBurst(img);
}
/* লেখা খোলা/বন্ধ — আরও পড়ুন/কম পড়ুনের হুবহু সমান */
function togglePostText(storyId, postEl) {
  var post = postEl || document.querySelector('.post[data-story="' + storyId + '"]');
  if (!post) return;
  if (post.querySelector('.post-text.expanded')) { collapsePost(storyId, post); return; }
  /* খোলা হয় শুধু তখনই, যখন "আরও পড়ুন" আছেই (আরও পড়ুনে চাপার সমান) */
  if (post.querySelector('[data-expand="' + storyId + '"]')) expandPost(storyId, post);
}
function dblCoverOf(target) {
  var img = target && target.closest ? target.closest('.post-cover') : null;
  if (!img) return null;
  var post = img.closest('.post');
  if (!post) return null;
  return { id: +post.dataset.story, img: img };
}
function dblTextOf(target) {
  /* আরও পড়ুন/কম পড়ুন বাটনে ডাবল-ক্লিক — বাটন নিজেই সামলায়, এখানে নয় */
  if (target && target.closest && target.closest('[data-expand],[data-collapse]')) return null;
  var p = target && target.closest ? target.closest('.post-text') : null;
  if (!p) return null;
  var post = p.closest('.post');
  if (!post) return null;
  return { id: +post.dataset.story, post: post };
}
function dblFireCover(cover) {
  likeStory(cover.id, cover.img);
}
function dblFireText(txt) {
  togglePostText(txt.id, txt.post);
  /* ডাবল-ক্লিকে লেখা সিলেক্ট হয়ে যাওয়া ঠেকাও */
  if (window.getSelection) { try { window.getSelection().removeAllRanges(); } catch (err) {} }
}
/* ডেস্কটপ: ডাবল-ক্লিক */
document.addEventListener('dblclick', function (e) {
  var cover = dblCoverOf(e.target);
  if (cover) { e.preventDefault(); if (!dblShouldDrop('cover', cover.id)) dblFireCover(cover); return; }
  var txt = dblTextOf(e.target);
  if (txt) { e.preventDefault(); if (!dblShouldDrop('text', txt.id)) dblFireText(txt); }
});
/* মোবাইল: দুই টাচ ৩০০ মিলিসেকেন্ডের ভেতরে হলে ডাবল-ট্যাপ (এক টাচে কিছুই নয়) */
document.addEventListener('touchend', function (e) {
  var cover = dblCoverOf(e.target);
  var txt = !cover ? dblTextOf(e.target) : null;
  if (!cover && !txt) return;
  var kind = cover ? 'cover' : 'text';
  var id = cover ? cover.id : txt.id;
  var now = Date.now();
  var key = dblKey(kind, id);
  if (_dblLastTap.key === key && (now - _dblLastTap.at) < DBL_TAP_MS) {
    _dblLastTap = { key: '', at: 0 };
    if (cover) { dblFireCover(cover); dblTouchFired('cover', id); }
    else { dblFireText(txt); dblTouchFired('text', id); }
  } else {
    _dblLastTap = { key: key, at: now };
  }
}, { passive: true });
/* ---------- ডেস্কটপে হোভারে পিকার লেগে থাকে ----------
   বোতামে মাউস উঠলেই পিকার খোলে আর খোলাই থাকে — রিঅ্যাকশন বাছা বা
   বাইরে চাপ দেওয়ার আগ পর্যন্ত বন্ধ হয় না। বোতাম আর পিকারের মাঝে
   কোনো ফাঁক নেই (CSS-এ bottom: 100%), তাই বোতাম থেকে পিকারের দিকে
   উঠলেও পিকার হারায় না। টাচে শুধু লং-প্রেসেই খোলে। */
var finePointer = false;
try { finePointer = window.matchMedia('(pointer: fine)').matches; } catch (e) {}
document.addEventListener('mouseover', function (e) {
  if (!finePointer) return;
  var wrap = e.target && e.target.closest ? e.target.closest('.react-wrap') : null;
  if (!wrap) return;
  if (e.relatedTarget && wrap.contains(e.relatedTarget)) return;
  wrap.classList.add('picker-open');
});
/* মন্তব্যের ঘরে Enter চাপলেই পাঠানো যায় — ফেসবুকের মতো */
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Enter') return;
  var inp = e.target && e.target.closest ? e.target.closest('[data-comment-input]') : null;
  if (!inp) return;
  e.preventDefault();
  var sid = inp.getAttribute('data-comment-input');
  var sendBtn = document.querySelector('[data-send-comment="' + sid + '"]');
  if (sendBtn) sendBtn.click();
});
/* ---------- খোঁজা ---------- */
var sugSaveTimer = null;
document.getElementById('searchBox').addEventListener('input', function (e) {
  searchText = e.target.value.trim();
  applyFilters();
  renderSearchSug();
  /* থেমে লেখা শেষ হলে খোঁজটা নিজের তালিকায় জমে — মাঝপথের অক্ষর নয় */
  clearTimeout(sugSaveTimer);
  sugSaveTimer = setTimeout(function () { saveSearch(searchText); }, 800);
});
/* বারে কার্সর গেলেই সাজেশন খোলে; বাইরে গেলে (চিপে চাপের সুযোগ দিয়ে) বন্ধ হয় */
document.getElementById('searchBox').addEventListener('focus', function () { showSearchSug(); });
document.getElementById('searchBox').addEventListener('blur', function () { setTimeout(hideSearchSug, 180); });
document.getElementById('searchBox').addEventListener('keydown', function (e) {
  if (e.key === 'Enter') { saveSearch(searchText); hideSearchSug(); }
  else if (e.key === 'Escape') { hideSearchSug(); e.target.blur(); }
});
/* সাজেশন প্যানেলের বাইরে চাপ দিলে বন্ধ হয় */
document.addEventListener('click', function (e) {
  if (searchSugEl && !searchSugEl.hidden && !e.target.closest('#searchWrap')) hideSearchSug();
});
/* লেখক খোঁজা — নাম টাইপ করলেই প্রোফাইলের তালিকা ছাঁকা হয়। */
document.getElementById('writersSearchBox').addEventListener('input', function (e) {
  writersSearch = e.target.value.trim();
  renderWriters();
  showWritersSug();
});
/* লেখক খোঁজায় গুগলের মতো সাজেশন — টাইপ করলেই নিচে নাম আসে, চাপ দিলে খোঁজা হয়। */
var writersSugEl = document.getElementById('writersSug');
var writersBoxEl = document.getElementById('writersSearchBox');
function showWritersSug() {
  if (!writersSugEl || !writersBoxEl) return;
  var q = writersBoxEl.value.trim();
  if (!q) { writersSugEl.hidden = true; writersSugEl.innerHTML = ''; return; }
  var nq = norm(q);
  var hits = writerNames().filter(function (a) { return norm(a).indexOf(nq) !== -1; }).slice(0, 5);
  if (!hits.length) { writersSugEl.hidden = true; writersSugEl.innerHTML = ''; return; }
  var MAG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/></svg>';
  writersSugEl.innerHTML = hits.map(function (a) {
    var i = a.toLowerCase().indexOf(q.toLowerCase());
    var label = i >= 0
      ? esc(a.slice(0, i)) + '<b>' + esc(a.slice(i, i + q.length)) + '</b>' + esc(a.slice(i + q.length))
      : esc(a);
    return '<button type="button" data-wsug="' + esc(a) + '">' + MAG + '<span>' + label + '</span></button>';
  }).join('');
  writersSugEl.hidden = false;
}
writersBoxEl.addEventListener('focus', showWritersSug);
writersBoxEl.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && writersSugEl) { writersSugEl.hidden = true; writersBoxEl.blur(); }
});
writersSugEl.addEventListener('mousedown', function (e) {
  var b = e.target.closest ? e.target.closest('[data-wsug]') : null;
  if (!b) return;
  e.preventDefault();
  writersBoxEl.value = b.getAttribute('data-wsug');
  writersSearch = writersBoxEl.value.trim();
  renderWriters();
  writersSugEl.hidden = true;
  writersBoxEl.focus();
});
document.addEventListener('click', function (e) {
  if (writersSugEl && !writersSugEl.hidden && e.target !== writersBoxEl && !writersSugEl.contains(e.target)) writersSugEl.hidden = true;
});

/* ---------- লেজি স্ক্রল — ৪টি করে ---------- */
var observer = new IntersectionObserver(function (entries) {
  if (entries[0].isIntersecting && renderedCount < filteredStories.length) renderMore();
}, { rootMargin: '400px' });
observer.observe(sentinelEl);

/* ---------- Keep-alive — ড্যাশবোর্ডকে জাগিয়ে রাখা ----------
   প্রথম লোডে একবার, তারপর প্রতি ১০ মিনিটে — ট্যাব দেখা গেলে আর
   অনলাইনে থাকলেই। নীরব, কোনো UI নেই, no-cors। */
function pingHealth() {
  if (document.hidden || !navigator.onLine) return;
  fetch(HEALTH_URL, { mode: 'no-cors', cache: 'no-store', keepalive: true }).catch(function () {});
}
pingHealth();
setInterval(pingHealth, 10 * 60 * 1000);
document.addEventListener('visibilitychange', function () { if (!document.hidden) pingHealth(); });
window.addEventListener('online', pingHealth);

/* ---------- থিম — একটাই বোতাম (ইউজারের custom-theme.svg) ---------- */
(function () {
  var key = 'ss-theme';
  var root = document.documentElement;
  try { if (localStorage.getItem(key) === 'dark') root.setAttribute('data-theme', 'dark'); } catch (e) {}
  var btn = document.getElementById('themeToggle');
  /* ব্যাচ ২৬: ডেস্কটপে থিম বোতাম সাইডবারের ভেতরে নিচে, মোবাইলে মাথায় */
  var nav = document.getElementById('pillNav'), head = document.querySelector('.masthead');
  var mq = window.matchMedia('(min-width: 900px)');
  function placeTheme() { if (!btn || !nav || !head) return;
    if (mq.matches) nav.appendChild(btn); else head.appendChild(btn); }
  placeTheme();
  if (mq.addEventListener) mq.addEventListener('change', placeTheme);
  if (btn) btn.addEventListener('click', function () {
    var dark = root.getAttribute('data-theme') !== 'dark';
    if (dark) root.setAttribute('data-theme', 'dark'); else root.removeAttribute('data-theme');
    try { localStorage.setItem(key, dark ? 'dark' : 'light'); } catch (e) {}
  });
})();
/* ---------- চিঠি পাঠানো ---------- */
var letterSheet = document.getElementById('letterSheet');
var letterBackdrop = document.getElementById('letterBackdrop');
var letterSentTimer = null;
function closeLetter() {
  if (letterSentTimer) { clearTimeout(letterSentTimer); letterSentTimer = null; }
  letterSheet.hidden = true; letterBackdrop.hidden = true; letterWriter = null;
  /* পরের চিঠির জন্য ফর্ম আবার আগের মতো করে দাও */
  var sendBtn = document.getElementById('letterSend');
  sendBtn.style.display = ''; sendBtn.hidden = false; sendBtn.disabled = false; sendBtn.textContent = 'পাঠান';
  document.getElementById('letterName').hidden = false;
  document.getElementById('letterText').hidden = false;
  document.getElementById('letterSent').hidden = true;
}
document.getElementById('letterClose').addEventListener('click', closeLetter);
letterBackdrop.addEventListener('click', closeLetter);
document.getElementById('letterSend').addEventListener('click', function () {
  var sendBtn = document.getElementById('letterSend');
  var name = (document.getElementById('letterName').value || '').trim() || (local.name || 'বেনামে');
  var text = (document.getElementById('letterText').value || '').trim();
  if (!text) { toast('চিঠি লিখুন'); return; }
  if (!letterStoryId) { toast('চিঠি পাঠানো যায়নি'); return; }
  /* চাপলেই বোঝা যায় — পাঠানো হচ্ছে; সাড়া না আসা পর্যন্ত আর চাপা যায় না */
  sendBtn.disabled = true;
  sendBtn.textContent = 'পাঠানো হচ্ছে…';
  local.name = name; persist();
  fetch(LETTERS_URL, { method: 'POST', mode: 'cors', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ story_id: letterStoryId, reader_name: name, text: text }) })
    .then(function (r) { if (!r.ok) throw new Error('bad'); return r.json(); })
    .then(function () {
      document.getElementById('letterText').value = '';
      /* কনফার্মেশন শিটের ভেতরেই দেখায় — চোখের সামনে থাকে, টোস্টের
         ওপর ভরসা নয়; একটু পরে শিট বন্ধ হয়। */
      document.getElementById('letterName').hidden = true;
      document.getElementById('letterText').hidden = true;
      sendBtn.style.display = 'none'; /* inline display:block hidden-কে ঢেকে দেয়, তাই style দিয়ে লুকাও */
      document.getElementById('letterSent').hidden = false;
      toast('চিঠি পাঠানো হয়েছে');
      letterSentTimer = setTimeout(function () { letterSentTimer = null; closeLetter(); }, 2400);
    })
    .catch(function () {
      sendBtn.disabled = false;
      sendBtn.textContent = 'পাঠান';
      toast('চিঠি পাঠানো যায়নি — আবার চেষ্টা করুন');
    });
});
/* ---------- ভালোবাসা পাঠানো ---------- */
var donateSheet = document.getElementById('donateSheet');
var donateBackdrop = document.getElementById('donateBackdrop');
var donateWriterId = null;
var donateWriterName = null;
var donateSentTimer = null;
function resetDonateForm() {
  /* ফর্ম আবার আগের মতো — ধন্যবাদ-দৃশ্য নয়, ফর্মই দেখাবে */
  ['donateName', 'donateMobile', 'donateAmount', 'donateTrx'].forEach(function (id) {
    var f = document.getElementById(id);
    if (f) { f.hidden = false; f.value = ''; }
  });
  var sb = document.getElementById('donateSend');
  if (sb) { sb.style.display = ''; sb.hidden = false; sb.disabled = false; sb.textContent = 'পাঠান'; }
  var ds = document.getElementById('donateSent');
  if (ds) ds.hidden = true;
}
function closeDonate() {
  if (donateSentTimer) { clearTimeout(donateSentTimer); donateSentTimer = null; }
  donateSheet.hidden = true; donateBackdrop.hidden = true; donateWriterId = null; donateWriterName = null;
  resetDonateForm();
}
document.getElementById('donateClose').addEventListener('click', closeDonate);
donateBackdrop.addEventListener('click', closeDonate);
document.getElementById('donateSend').addEventListener('click', function () {
  var sendBtn = document.getElementById('donateSend');
  var name = (document.getElementById('donateName').value || '').trim();
  var mobile = (document.getElementById('donateMobile').value || '').replace(/[^0-9০-৯]/g, '').replace(/[০-৯]/g, function (d) { return '০১২৩৪৫৬৭৮৯'.indexOf(d); });
  var amount = parseFloat((document.getElementById('donateAmount').value || '').trim());
  var trx = (document.getElementById('donateTrx').value || '').trim();
  if (!donateWriterId && !donateWriterName) { toast('ভালোবাসা পাঠানো যায়নি'); return; }
  if (!name) { toast('আপনার নাম লিখুন'); return; }
  if (mobile.length !== 11 || mobile.slice(0, 2) !== '01') { toast('সঠিক বিকাশ নম্বর দিন'); return; }
  if (!amount || amount <= 0) { toast('টাকার পরিমাণ লিখুন'); return; }
  if (!trx) { toast('বিকাশ TrxID লিখুন'); return; }
  /* চাপলেই বোঝা যায় — পাঠানো হচ্ছে; সাড়া না আসা পর্যন্ত আর চাপা যায় না */
  sendBtn.disabled = true;
  sendBtn.textContent = 'পাঠানো হচ্ছে…';
  local.name = name; persist();
  fetch(DONATIONS_URL, { method: 'POST', mode: 'cors', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ writer_id: donateWriterId, writer_name: donateWriterName, donor_name: name, sender_mobile: mobile, amount: amount, trxid: trx }) })
    .then(function (r) {
      if (r.status === 409) throw new Error('dup');
      if (!r.ok) throw new Error('bad');
      return r.json();
    })
    .then(function () {
      /* শিট বন্ধ হয়ে গিয়ে থাকলে শুধু টোস্ট — ধন্যবাদ-দৃশ্য আর দেখিয়ো না */
      if (donateSheet.hidden) { toast('ভালোবাসা পাঠানো হয়েছে'); return; }
      /* কনফার্মেশন শিটের ভেতরেই দেখায় — চোখের সামনে থাকে, টোস্টের
         ওপর ভরসা নয়; একটু পরে শিট বন্ধ হয়। */
      ['donateName', 'donateMobile', 'donateAmount', 'donateTrx'].forEach(function (id) {
        document.getElementById(id).hidden = true;
      });
      sendBtn.style.display = 'none'; /* inline display:block hidden-কে ঢেকে দেয় */
      document.getElementById('donateSentName').textContent = donateWriterName || '';
      document.getElementById('donateSent').hidden = false;
      toast('ভালোবাসা পাঠানো হয়েছে');
      donateSentTimer = setTimeout(function () { donateSentTimer = null; closeDonate(); }, 2400);
    })
    .catch(function (e) {
      sendBtn.disabled = false;
      sendBtn.textContent = 'পাঠান';
      toast(e && e.message === 'dup' ? 'এই TrxID আগেই ব্যবহার হয়েছে' : 'ভালোবাসা পাঠানো যায়নি — আবার চেষ্টা করুন');
    });
});
/* ---------- ড্যাশবোর্ড থেকে গল্প আনা ---------- */
var BN_GENRE = { 'রোমান্টিক': 'romantic', 'নাটকীয়': 'drama', 'রহস্য': 'thriller', 'চিঠি': 'letter' };
function mapServerComments(list) {
  /* সার্ভারের মন্তব্য — ড্যাশবোর্ড থেকে লেখা মন্তব্যও এখানেই আসে */
  return (list || []).map(function (c, i) {
    return {
      id: c.id || ('s' + i), name: c.name || '', text: c.text || '',
      createdAt: Date.parse(c.created || '') || Date.now(),
      likes: c.likes || 0, role: c.role || '', mine: false,
      replies: (c.replies || []).map(function (r, j) {
        return {
          id: r.id || ('s' + i + 'r' + j), name: r.name || '', text: r.text || '',
          createdAt: Date.parse(r.created || '') || Date.now(),
          likes: r.likes || 0, role: r.role || '', mine: false, replies: []
        };
      })
    };
  });
}
function mapStory(a) {
  var created = Date.parse(a.created || '') || Date.now();
  var chapters = (a.chapters || []).map(function (c) {
    return { id: c.id, title: c.title || '', body: c.text || '' };
  });
  var first = chapters.length ? (chapters[0].body || '') : '';
  return {
    id: a.id, title: a.title || '', author: a.author || 'শব্দের শহর',
    author_photo: a.author_photo || '',
    synopsis: storyExcerpt(first),
    genre: BN_GENRE[a.genre] || a.genre || 'romantic',
    cover: a.cover || '', coverVariant: 1, createdAt: created,
    status: chapters.length ? 'চলমান' : 'চলমান', featured: !!a.pinned,
    views: a.views || 0, likes: a.likes || 0,
    chapters: chapters, comments: mapServerComments(a.comments_list || [])
  };
}
/* ---------- গল্পের ক্যাশে — দ্রুত খোলার জন্য ---------- */
/* গল্পের তালিকা পাঠকের ব্রাউজারে (localStorage) রেখে দেওয়া হয়, যাতে
   পরের বার সাইট খুললেই গল্পগুলো সঙ্গে সঙ্গে দেখা যায় — Render-এর
   উত্তরের জন্য অপেক্ষা করতে হয় না। Turso গল্প জমা রাখার জায়গা
   (ডেটাবেজ); ক্যাশে হলো পাঠকের কাছে রাখা তৈরি কপি। নতুন গল্প এলে
   পেছনে এনে ফিড বদলে দেওয়া হয় — কিছু না বদলালে ফিড ছোঁয়া হয় না,
   যাতে খোলা আরও পড়ুন বন্ধ না হয়ে যায়। */
var STORIES_CACHE_KEY = 'shobder-shohor-stories-v1';
var STORIES_CACHE_TTL = 5 * 60 * 1000; /* ৫ মিনিট — এর ভেতরের কপি তাজা */
function readStoriesCache() {
  try {
    var raw = JSON.parse(localStorage.getItem(STORIES_CACHE_KEY) || 'null');
    if (!raw || !Array.isArray(raw.list) || !raw.savedAt) return null;
    return raw;
  } catch (e) { return null; }
}
function writeStoriesCache(list) {
  try { localStorage.setItem(STORIES_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), list: list })); } catch (e) {}
}
function fetchStories() {
  fetch(STORIES_URL, { mode: 'cors' })
    .then(function (r) { if (!r.ok) throw new Error('bad'); return r.json(); })
    .then(function (d) {
      var list = (d && d.stories) || [];
      storiesLoading = false;
      if (!list.length) { if (!STORIES.length) applyFilters(); return; }
      var cached = readStoriesCache();
      writeStoriesCache(list);
      if (cached && JSON.stringify(cached.list) === JSON.stringify(list)) return; /* কিছু বদলায়নি — ফিড ছোঁয়া হবে না */
      STORIES = list.map(mapStory);
      searchWrap.hidden = false;
      renderChips(); renderContinue(); applyFilters();
    })
    .catch(function () {
      /* ড্যাশবোর্ড ঘুমিয়ে থাকলে কঙ্কাল সরিয়ে সত্যি খালি অবস্থাই দেখায় */
      storiesLoading = false;
      if (!STORIES.length) applyFilters();
    });
}
/* ক্যাশে থেকে গল্প বসানো — তাজা কপি (৫ মিনিটের ভেতর) থাকলে সঙ্গে সঙ্গে
   ফিড ভরে যায়; পুরোনো কপি থাকলেও সেটাই দেখানো হয়, কারণ গল্প বদলায়
   কদাচিৎ আর পেছনে তাজা গল্প এনে বদলে দেওয়া হয়। */
var _cachedStories = readStoriesCache();
if (_cachedStories && _cachedStories.list.length) storiesLoading = false;
if (_cachedStories && (Date.now() - _cachedStories.savedAt) < STORIES_CACHE_TTL) {
  STORIES = _cachedStories.list.map(mapStory);
} else if (_cachedStories) {
  STORIES = _cachedStories.list.map(mapStory);
}
fetchStories();

/* ---------- শুরু ---------- */
fetchAds();
if (STORIES.length) {
  searchWrap.hidden = false;
}
renderChips();
renderContinue();
applyFilters();
