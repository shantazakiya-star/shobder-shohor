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
var HEALTH_URL = ADS_API_URL + '/health';
var ADS_URL = ADS_API_URL + '/api/ads';
var ADVERTISE_URL = ADS_API_URL + '/advertise';
var JOIN_URL = ADS_API_URL + '/join';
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
var AD_EVERY_POSTS = 7; /* v13: প্রতি ৭টি পোস্ট পর বিজ্ঞাপন */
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
  if (line.indexOf('কপি করা') !== -1 || line.indexOf('নিষিদ্ধ') !== -1) return true;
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
  /* বাকি লেখা: একটানা লাইন জোড়া লেগে অনুচ্ছেদ; ফাঁকা লাইন ভাঙে */
  var paras = [];
  var buf = [];
  for (; i < lines.length; i++) {
    var l = lines[i].trim();
    if (!l) {
      if (buf.length) { paras.push(buf.join(' ')); buf = []; }
      continue;
    }
    buf.push(l);
  }
  if (buf.length) paras.push(buf.join(' '));
  return { byline: byline.join(' · '), paras: paras };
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
    if (out.length < n) { out.push(l); continue; }
    more = true;
    break;
  }
  return { lines: out, hasMore: more };
}
function storyExcerpt(raw) {
  return storyFirstLines(raw, 2).lines.join('\n');
}
/* ফিডের ঝলকের HTML — দুই লাইন, এন্টারের ভাঙন <br> দিয়ে;
   "আরও পড়ুন" লেখাটাই দুই লাইনের শেষ মাথায় বসে (বাটনের আকার নয়),
   চাপ দিলে পুরো গল্প খোলে। */
function storyExcerptHTML(raw, storyId, hasMore) {
  var lines = String(raw || '').split('\n').filter(function (l) { return l.trim(); });
  if (!lines.length) return '';
  var html = '<p class="post-text" data-open-story="' + storyId + '">' +
    lines.map(function (l) { return esc(l); }).join('<br>');
  if (hasMore) html += ' <button type="button" class="see-more" data-open-story="' + storyId + '">আরও পড়ুন</button>';
  return html + '</p>';
}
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
function fetchAds() {
  var ctrl = new AbortController();
  var timer = setTimeout(function () { ctrl.abort(); }, 8000);
  fetch(ADS_URL, { signal: ctrl.signal, cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('ads ' + r.status); return r.json(); })
    .then(function (data) {
      /* শুধু ঠিকঠাক এন্ট্রিই নেওয়া হয় — ভাঙা কিছু ফিডে আসে না */
      paidAds = ((data && data.ads) || []).filter(function (a) {
        return a && typeof a === 'object' && (a.title || a.image_url || a.video_url);
      });
      houseBanner = (data && data.house_banner) || null;
      bookUrl = (data && data.book_url) || '';
    })
    .catch(function () { paidAds = []; houseBanner = null; /* নীরবে হাউস স্লট */ })
    .finally(function () {
      clearTimeout(timer);
      /* ফিড খালি থাকলে পেইড বিজ্ঞাপন এলে হাউস স্লটের বদলে সেটাই দেখাও */
      if (!STORIES.length) renderEmptyFeed();
    });
}
function nextAd() {
  if (!paidAds.length) return null;
  var ad = paidAds[adCursor % paidAds.length];
  adCursor++;
  return ad;
}
function adCardHTML(ad) {
  if (ad) {
    /* পেইড বিজ্ঞাপন — বোতাম লিংক অনুযায়ী: WhatsApp/কল/Facebook/ওয়েবসাইট,
       লেবেল আর আসল ব্র্যান্ড আইকন সহ; ভাঙা ছবি/ভিডিও/লিংকের ফলব্যাক আছে */
    var link = safeAdLink(ad.link);
    var media = '';
    if (ad.video_url) {
      media = '<video class="ad-media" src="' + esc(ad.video_url) + '" muted loop playsinline autoplay onerror="window.__adVideoFallback && window.__adVideoFallback(this)"></video>';
    } else if (ad.image_url) {
      media = '<img class="ad-media" src="' + LAZY_PLACEHOLDER + '" data-src="' + esc(thumbURL(ad.image_url, 800)) + '" alt="" loading="lazy" onerror="window.__adFallback && window.__adFallback(this)">';
    } else {
      media = '<div class="ad-media-fallback">' + megaphoneSVG() + '</div>';
    }
    var btype = ad.button_type || adButtonType(ad.link);
    return '<article class="ad-banner">' +
      '<a href="' + esc(link) + '" target="_blank" rel="noopener">' + media + '</a>' +
      '<div class="ad-body"><span class="ad-label">বিজ্ঞাপন</span>' +
      '<h3 class="ad-title">' + esc(ad.title || 'বিজ্ঞাপন') + '</h3>' +
      '<p class="ad-text">' + esc(ad.text || '') + '</p>' +
      '<a class="ad-cta" href="' + esc(link) + '" target="_blank" rel="noopener">' + adButtonIcon(btype) + ' ' + esc(adButtonLabel(ad)) + '</a></div></article>';
  }
  /* হাউস স্লট — কোনো পেইড বিজ্ঞাপন না থাকলে। অ্যাডমিন নিজের ব্যানার
     বসালে সেটাই দেখাবে; বুকিং বোতাম যায় /advertise ফর্মে। */
  var houseMedia = '<div class="ad-media-fallback">' + megaphoneSVG() + '</div>';
  var houseLink = (houseBanner && houseBanner.link) || bookUrl || ADVERTISE_URL;
  if (houseBanner && houseBanner.image_url) {
    houseMedia = '<img class="ad-media" src="' + LAZY_PLACEHOLDER + '" data-src="' + esc(thumbURL(houseBanner.image_url, 800)) + '" alt="" loading="lazy" onerror="window.__adFallback && window.__adFallback(this)">';
  }
  return '<article class="ad-banner">' +
    '<a href="' + esc(safeAdLink(houseLink)) + '" target="_blank" rel="noopener">' + houseMedia + '</a>' +
    '<div class="ad-body"><span class="ad-label">বিজ্ঞাপন</span>' +
    '<h3 class="ad-title">মাত্র দশ টাকায় বিজ্ঞাপন দিন</h3>' +
    '<p class="ad-text">এখান থেকে বুক করুন</p>' +
    '<div class="ad-cta-row"><a class="ad-cta" href="' + esc(safeAdLink(houseLink)) + '" target="_blank" rel="noopener">বিজ্ঞাপন দিন</a>' +
    '<a class="ad-cta ad-cta-ghost" href="' + JOIN_URL + '" target="_blank" rel="noopener">লেখক লেখিকা হতে চান</a></div></div></article>';
}
/* বিজ্ঞাপন আইকন — ব্যবহারকারীর বাছাই করা ৫ নম্বর: মিনিমাল লাইন মেগাফোন
   (স্টক ছবি থেকে ট্রেস করা — ঘণ্টা + হাতল + ৩টি রেখা)। সাদা, গোলাপির ওপরে। */
function megaphoneSVG() {
  return '<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true">' +
    '<path fill-rule="evenodd" d="M16.66 0.93 L16.35 1.15 L15.49 2.43 L15.49 2.84 L15.79 3.10 L16.11 3.08 L16.35 2.86 L17.17 1.65 L17.26 1.22 L16.98 0.96 L16.68 0.93 Z M11.97 2.67 L11.51 2.85 L11.11 3.32 L11.02 3.64 L11.04 4.87 L10.81 5.80 L10.22 6.96 L9.13 8.38 L7.91 9.46 L6.88 10.12 L2.32 12.44 L1.72 13.00 L1.36 13.50 L1.11 14.03 L0.92 14.80 L0.92 15.51 L1.08 16.24 L1.45 16.99 L1.83 17.47 L2.48 18.01 L3.28 18.37 L4.01 18.51 L5.45 18.39 L8.19 22.60 L8.55 22.93 L9.05 23.11 L9.62 23.07 L10.03 22.88 L10.36 22.53 L10.52 22.07 L10.36 21.05 L8.99 18.15 L10.06 17.31 L10.15 17.06 L10.10 16.27 L11.19 15.95 L12.42 15.77 L14.75 15.84 L15.61 16.07 L16.30 16.39 L17.44 17.28 L17.98 17.48 L18.39 17.44 L18.78 17.23 L19.18 16.60 L19.11 15.87 L16.81 10.97 L17.29 10.54 L17.63 9.95 L17.68 9.42 L17.49 8.85 L17.12 8.39 L16.75 8.18 L16.36 8.09 L15.46 8.13 L13.12 3.16 L12.65 2.76 L11.99 2.67 Z M12.10 3.46 L11.84 3.68 L11.79 5.14 L11.52 6.19 L10.63 7.85 L9.95 8.67 L8.96 9.60 L6.02 11.65 L6.05 11.91 L8.07 16.16 L9.28 15.68 L11.01 15.18 L12.28 14.97 L13.68 14.93 L15.07 15.09 L16.02 15.36 L17.03 15.89 L17.78 16.50 L18.26 16.59 L18.38 16.31 L18.22 15.87 L12.64 4.00 L12.41 3.57 L12.13 3.46 Z M20.90 6.45 L19.34 7.40 L19.23 7.74 L19.42 8.09 L19.85 8.16 L21.37 7.19 L21.50 6.99 L21.41 6.67 L21.15 6.47 L20.92 6.45 Z M16.14 8.89 L15.87 9.01 L16.46 10.19 L16.79 9.86 L16.85 9.42 L16.64 9.05 L16.16 8.89 Z M5.15 11.92 L2.69 13.17 L2.22 13.64 L1.83 14.37 L1.72 15.40 L2.11 16.54 L2.69 17.19 L3.46 17.60 L3.87 17.69 L4.74 17.64 L7.35 16.56 L5.16 11.93 Z M21.15 13.86 L20.92 13.95 L20.73 14.23 L20.73 14.48 L20.95 14.75 L22.50 15.18 L23.03 15.05 L23.12 14.64 L22.93 14.34 L21.17 13.86 Z M9.19 16.57 L8.42 16.92 L8.62 17.30 L9.29 17.01 L9.20 16.58 Z M7.66 17.28 L6.19 17.99 L8.76 22.01 L9.07 22.27 L9.48 22.25 L9.74 21.94 L9.70 21.55 L7.67 17.29 Z"/></svg>';
}
function bookSVG() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="#8e2a46" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 6.5C10.5 5 8.5 4.5 5 4.5c-1 0-2 .1-2.5.2v13.1c.5-.1 1.5-.2 2.5-.2 3.5 0 5.5.5 7 2 1.5-1.5 3.5-2 7-2 1 0 2 .1 2.5.2V4.7c-.5-.1-1.5-.2-2.5-.2-3.5 0-5.5.5-7 2z"/>' +
    '<path d="M12 6.5v13.1"/></svg>';
}
function heartSVG() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="#8e2a46" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 20.5C7 16.5 3.5 13.3 3.5 9.6 3.5 7 5.5 5 8 5c1.6 0 3.1.8 4 2.1C12.9 5.8 14.4 5 16 5c2.5 0 4.5 2 4.5 4.6 0 3.7-3.5 6.9-8.5 10.9z"/></svg>';
}
/* ---------- রিঅ্যাকশন — ফেসবুকের হুবহু আকৃতি, আমাদের গোলাপি রঙে ----------
   Like = থাম্বস-আপ, Love = হার্ট, Care = হার্ট জড়িয়ে ধরা মুখ।
   রং এক নয় — তিনটে আলাদা গোলাপি: Like গাঢ় রোজ বৃত্তে সাদা থাম্বস-আপ,
   Love গাঢ় মূল রোজ, Care নরম ব্লাশ। আইকন সুন্দর হওয়া খুব জরুরি — তাই
   Facebook-এর আসল আকৃতি পরিষ্কার SVG-তে আঁকা, কোনো ইমোজি নয়। */
var REACTS = {
  like: { label: 'লাইক', color: '#8e2a46', fill: '#8e2a46' },
  love: { label: 'লাভ', color: '#8e2a46', fill: '#8e2a46' },
  care: { label: 'কেয়ার', color: '#a8435f', fill: '#d98aa0' }
};
var THUMB_UP_PATH = 'M313.4 32.9c26 5.2 42.9 30.5 37.7 56.5l-2.3 11.4c-5.3 26.7-15.1 52.1-28.8 75.2H464c26.5 0 48 21.5 48 48c0 18.5-10.5 34.4-25.9 42.6C497 275.4 504 288.9 504 304c0 23.4-16.8 42.9-38.9 47.1c4.4 7.3 6.9 15.8 6.9 24.9c0 21.3-13.9 39.4-33.1 45.6c.7 3.3 1.1 6.8 1.1 10.4c0 26.5-21.5 48-48 48H294.5c-19 0-37.5-5.6-53.3-16.1l-38.5-25.7C176 420.4 160 390.4 160 358.3V320 272 247.1c0-29.2 13.3-56.7 36-75l7.4-5.9c26.5-21.2 44.6-51 51.2-84.2l2.3-11.4c5.2-26 30.5-42.9 56.5-37.7zM32 192H96c17.7 0 32 14.3 32 32V448c0 17.7-14.3 32-32 32H32c-17.7 0-32-14.3-32-32V224c0-17.7 14.3-32 32-32z';
var HEART_PATH = 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z';
/* ---------- মন্তব্য / শেয়ার / বুকমার্ক আইকন — তার নিজের SVG, শুধু রং আমাদের গোলাপি ---------- */
var COMMENT_SVG = '<svg viewBox="0 0 512 512" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M123.6 391.3c12.9-9.4 29.6-11.8 44.6-6.4c26.5 9.6 56.2 15.1 87.8 15.1c124.7 0 208-80.5 208-160S380.7 80 256 80S48 160.5 48 240c0 32 12.4 62.8 35.7 89.2c8.6 9.7 12.8 22.5 11.8 35.5c-1.4 18.1-5.7 34.7-11.3 49.4c17-7.9 31.1-16.7 39.4-22.7zM21.2 431.9q2.7-4.05 5.1-8.1c10-16.6 19.5-38.4 21.4-62.9C17.7 326.8 0 285.1 0 240C0 125.1 114.6 32 256 32s256 93.1 256 208s-114.6 208-256 208c-37.1 0-72.3-6.4-104.1-17.9c-11.9 8.7-31.3 20.6-54.3 30.6c-15.1 6.6-32.3 12.6-50.1 16.1c-.8.2-1.6.3-2.4.5c-4.4.8-8.7 1.5-13.2 1.9c-.2 0-.5.1-.7.1c-5.1.5-10.2.8-15.3.8c-6.5 0-12.3-3.9-14.8-9.9S0 457.4 4.5 452.8c4.1-4.2 7.8-8.7 11.3-13.5q2.55-3.45 4.8-6.9l.3-.5z"/></svg>';
var SHARE_SVG = '<svg viewBox="6333.42 1151.87 512.02 511.99" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M6835.17,1162.13c-8.94-8.93-21.56-12.31-33.76-9.04l-439.33,117.72c-13.49,3.61-23.7,13.82-27.31,27.31-3.62,13.49.12,27.44,10,37.31l113.89,113.89c4.13,4.13,9.61,6.41,15.42,6.41,4.62,0,9.05-1.44,12.82-4.17l213.63-154.79-154.79,213.63c-6.33,8.73-5.39,20.61,2.24,28.23l113.89,113.89c5.79,5.79,13.04,9.52,20.87,10.82v.52h6.3c3.4,0,6.82-.45,10.14-1.35,13.49-3.61,23.7-13.82,27.32-27.31l117.72-439.33c3.27-12.2-.11-24.82-9.04-33.76v.02h-.01ZM6677.56,1636.86l-113.68-113.68,167.65-231.37c5.49-7.58,4.7-17.49-1.91-24.1-3.56-3.56-8.22-5.52-13.13-5.52h0c-3.92,0-7.71,1.25-10.97,3.61l-231.37,167.65-113.68-113.68c-4.21-4.21-5.8-10.15-4.26-15.89,1.54-5.75,5.89-10.1,11.63-11.63l439.33-117.72c4.46-1.19,9.07.04,12.33,3.31,3.26,3.27,4.5,7.88,3.31,12.33l-117.72,439.33c-1.54,5.74-5.89,10.09-11.63,11.63-5.75,1.54-11.69-.05-15.89-4.26h0Z"/></svg>';
var STAR_OUTLINE_SVG = '<svg viewBox="79.54 33.46 56.92 54.96" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M95.5,88.42c-1.74,0-3.41-.55-4.84-1.59-2.66-1.94-3.9-5.14-3.22-8.37l1.9-9.06c.05-.25-.04-.52-.22-.69l-6.86-6.21c-2.44-2.21-3.33-5.53-2.31-8.66,1.02-3.13,3.68-5.3,6.96-5.65l9.2-.99c.25-.03.48-.19.58-.42l3.79-8.45c1.35-3,4.23-4.87,7.52-4.87s6.18,1.87,7.52,4.87l3.79,8.45c.1.23.33.4.58.42l9.2.99c3.27.35,5.94,2.52,6.96,5.65s.13,6.45-2.31,8.66l-6.86,6.21c-.19.17-.27.44-.22.69l1.9,9.06c.68,3.22-.56,6.43-3.22,8.37-1.43,1.04-3.1,1.59-4.84,1.59-1.43,0-2.85-.38-4.11-1.11l-8.03-4.61c-.11-.06-.23-.09-.36-.09s-.25.03-.36.09l-8.03,4.61c-1.26.72-2.68,1.11-4.11,1.11ZM108,75.09c1.44,0,2.86.38,4.1,1.09l8.03,4.61c.13.07.25.11.37.11.14,0,.28-.05.42-.15.26-.19.35-.43.28-.74l-1.9-9.06c-.6-2.86.37-5.85,2.54-7.81l6.86-6.21c.23-.21.3-.46.2-.76s-.3-.46-.61-.5l-9.2-.99c-2.9-.31-5.45-2.16-6.64-4.82l-3.79-8.45c-.13-.29-.35-.43-.66-.43s-.53.14-.66.43l-3.79,8.45c-1.19,2.66-3.74,4.51-6.64,4.82l-9.2.99c-.31.03-.51.2-.61.5-.1.3-.03.55.2.76l6.86,6.21c2.16,1.96,3.14,4.95,2.54,7.81l-1.9,9.06c-.06.31.03.55.28.74.14.1.28.15.42.15h0c.12,0,.24-.04.37-.11l8.03-4.61c1.24-.71,2.66-1.09,4.1-1.09Z"/></svg>';
var STAR_FILLED_SVG = '<svg viewBox="159.13 33.46 56.92 54.96" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M175.09,88.42c-1.74,0-3.41-.55-4.84-1.59-2.66-1.94-3.9-5.14-3.22-8.37l1.9-9.06c.05-.25-.04-.52-.22-.69l-6.86-6.21c-2.44-2.21-3.33-5.53-2.31-8.66,1.02-3.13,3.68-5.3,6.96-5.65l9.2-.99c.25-.03.48-.19.58-.42l3.79-8.45c1.35-3,4.23-4.87,7.52-4.87s6.18,1.87,7.52,4.87l3.79,8.45c.1.23.33.4.58.42l9.2.99c3.27.35,5.94,2.52,6.96,5.65s.13,6.45-2.31,8.66l-6.86,6.21c-.19.17-.27.44-.22.69l1.9,9.06c.68,3.22-.56,6.43-3.22,8.37-1.43,1.04-3.1,1.59-4.84,1.59-1.43,0-2.85-.38-4.11-1.11l-8.03-4.61c-.11-.06-.23-.09-.36-.09s-.25.03-.36.09l-8.03,4.61c-1.26.72-2.68,1.11-4.11,1.11Z"/></svg>';
function reactIconSVG(kind, size) {
  var s = size || 20;
  if (kind === 'like') {
    return '<svg viewBox="0 0 64 64" width="' + s + '" height="' + s + '" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="' + REACTS.like.fill + '"/><g transform="translate(14,14) scale(0.0703125)"><path fill="#fff" d="' + THUMB_UP_PATH + '"/></g></svg>';
  }
  if (kind === 'love') {
    return '<svg viewBox="0 0 64 64" width="' + s + '" height="' + s + '" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="' + REACTS.love.fill + '"/><g transform="translate(14,14) scale(1.5)"><path fill="#fff" d="' + HEART_PATH + '"/></g></svg>';
  }
  if (kind === 'care') {
    return '<svg viewBox="0 0 64 64" width="' + s + '" height="' + s + '" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#f2c4cf"/><path d="M19 28q4.5-5 9 0M36 28q4.5-5 9 0" fill="none" stroke="#8e2a46" stroke-width="2.6" stroke-linecap="round"/><g transform="translate(21,33) scale(0.9167)"><path fill="#8e2a46" d="' + HEART_PATH + '"/></g><path d="M7 41q9 11 20 9M57 41q-9 11-20 9" fill="none" stroke="#a8435f" stroke-width="4" stroke-linecap="round"/></svg>';
  }
  /* কিছু না দিলে — ফাঁকা থাম্বস-আপ; বোতামের গোলাপি রঙেই আঁকে (দুই থিমেই) */
  return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3z"/><path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>';
}
function reactButtonHTML(story) {
  var react = local.reactions[story.id] || '';
  var label = react ? REACTS[react].label : 'লাইক';
  var cls = react ? ' on react-' + react : '';
  var picker = ['like', 'love', 'care'].map(function (k) {
    return '<button type="button" class="react-pick" data-react-pick="' + story.id + ':' + k + '" aria-label="' + REACTS[k].label + '">' + reactIconSVG(k, 34) + '<span>' + REACTS[k].label + '</span></button>';
  }).join('');
  return '<div class="react-wrap">' +
    '<button class="action-btn react-btn' + cls + '" type="button" data-react="' + story.id + '" aria-label="রিঅ্যাকশন দিন">' + reactIconSVG(react, 20) + '<span class="react-label">' + label + '</span> <span class="count">' + toBn(storyLikes(story)) + '</span></button>' +
    '<div class="react-picker">' + picker + '</div>' +
    '</div>';
}
function reactSummaryHTML(story) {
  var total = storyLikes(story);
  var comments = getComments(story).length;
  if (!total && !comments) return '';
  var react = local.reactions[story.id] || '';
  var icons = '';
  if (react) icons += '<span class="rs-ic">' + reactIconSVG(react, 18) + '</span>';
  if (total - (react ? 1 : 0) > 0) icons += '<span class="rs-ic">' + reactIconSVG('like', 18) + '</span>';
  return '<div class="react-summary" data-react-summary="' + story.id + '">' +
    '<span class="rs-left">' + icons + (total ? '<span class="rs-count">' + toBn(total) + '</span>' : '') + '</span>' +
    (comments ? '<button type="button" class="rs-comments" data-toggle-comments="' + story.id + '">' + toBn(comments) + 'টি মন্তব্য</button>' : '') +
    '</div>';
}
function updateReactUI(storyId) {
  var story = STORIES.find(function (s) { return s.id === storyId; });
  if (!story) return;
  var post = document.querySelector('.post[data-story="' + storyId + '"]');
  if (!post) return;
  var btn = post.querySelector('[data-react]');
  if (btn) {
    var react = local.reactions[storyId] || '';
    btn.className = 'action-btn react-btn' + (react ? ' on react-' + react : '');
    btn.innerHTML = reactIconSVG(react, 20) + '<span class="react-label">' + (react ? REACTS[react].label : 'লাইক') + '</span> <span class="count">' + toBn(storyLikes(story)) + '</span>';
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
function personIconSVG(size) {
  var s = size || 20;
  return '<svg viewBox="0 0 48 48" width="' + s + '" height="' + s + '" aria-hidden="true"><circle cx="24" cy="17" r="11" fill="#8e2a46"/><path d="M6 44c0-10 8-16 18-16s18 6 18 16z" fill="#8e2a46"/></svg>';
}
function anonIconSVG(size) {
  var s = size || 20;
  return '<svg viewBox="0 0 48 48" width="' + s + '" height="' + s + '" aria-hidden="true"><circle cx="24" cy="17" r="11" fill="#c9a0ad"/><path d="M6 44c0-10 8-16 18-16s18 6 18 16z" fill="#c9a0ad"/><text x="24" y="24" text-anchor="middle" font-size="16" font-weight="700" fill="#fff" font-family="Georgia, serif">?</text></svg>';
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
/* ফিড একদম খালি হলে: বিজ্ঞাপন (পেইড থাকলে সেটা, নইলে হাউস স্লট)
   সবার আগে, তার নিচে একটাই নরম ভিজ্যুয়াল আর এক লাইন। */
function renderEmptyFeed() {
  feedEl.innerHTML = adCardHTML(nextAd()) +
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
  return (story.likes || 0) + (local.reactions[story.id] ? 1 : 0);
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
function storyFields(s) {
  var ch = (s.chapters || []).map(function (c) { return (c.title || '') + ' ' + (c.body || '').slice(0, 400); }).join(' ');
  return { title: norm(s.title), author: norm(s.author), genre: norm(s.genre), body: norm(ch), tags: norm(storyTags(s).join(' ')) };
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
  feedEl.innerHTML = '';
  renderMore();
}
function renderMore() {
  if (!filteredStories.length) {
    loadingMoreEl.hidden = true;
    if (searchText || activeGenre !== 'all') {
      /* খোঁজা/ধরন ছাঁকার ফল শূন্য হলে বার্তা দেখায় — ভুল খোঁজেও সাজেশন */
      var sug = searchText ? suggestStories(searchText, 4) : [];
      var sugHtml = sug.length ? '<p style="text-align:center;margin:6px 0 2px;color:var(--muted)">আপনি কি এগুলো খুঁজছিলেন?</p><p style="text-align:center">' +
        sug.map(function (s) { return '<button class="chip" type="button" data-suggest="' + esc(s.title) + '">' + esc(s.title) + '</button>'; }).join(' ') + '</p>' : '';
      feedEl.innerHTML = '<p class="comment-empty" style="text-align:center;padding:24px 8px;">' +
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
  slice.forEach(function (story, i) {
    var pos = renderedCount + i + 1; /* ১-ভিত্তিক অবস্থান */
    html += postHTML(story);
    if (pos % AD_EVERY_POSTS === 0) html += adCardHTML(nextAd());
  });
  feedEl.insertAdjacentHTML('beforeend', html);
  armLazy(feedEl);
  renderedCount += slice.length;
  loadingMoreEl.hidden = renderedCount >= filteredStories.length;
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
    coverHTML = eps === 0
      ? cover
      : '<button class="post-cover-btn" type="button" data-open-story="' + story.id + '">' + cover + '</button>';
  }
  var pinned = story.featured ? '<span class="post-pinned">★ আজকের গল্প</span>' : '';
  var meta = [(GENRE_LABEL[story.genre] || ''), toBn(eps) + ' পর্ব', (story.status || 'চলমান')].filter(Boolean).join(' · ');
  var tags = storyTags(story);
  /* ঝলকের চেয়ে আরও লেখা থাকলে (প্রথম পর্বে আরও লাইন, বা আরও পর্ব)
     দুই লাইনের শেষ মাথায় "আরও পড়ুন" লেখাটা বসে; ঝলকের লেখাটা
     নিজেও চাপা যায় (কভারের মতো পাঠক খোলে) */
  var firstFull = eps ? formatStoryText((story.chapters[0] || {}).body || '').paras.join(' ') : '';
  var hasMore = eps > 1 || firstFull.length > (story.synopsis || '').length;
  var body = '<div class="post-body"><h3 class="post-title">' + esc(story.title) + '</h3>' +
    '<p class="post-meta">' + esc(meta) + '</p>' +
    storyExcerptHTML(story.synopsis || '', story.id, hasMore) +
    (tags.length ? '<p class="post-tags">' + tags.map(function (t) { return '<button class="tag" type="button" data-tag="' + esc(t) + '">#' + esc(t) + '</button>'; }).join(' ') + '</p>' : '');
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
function commentHTML(story, c, isReply) {
  var liked = !!local.commentLikes[c.id];
  var count = (c.likes || 0) + (liked ? 1 : 0);
  var mine = !!c.mine || (local.name && c.name === local.name);
  var anon = isAnonName(c.name);
  var html = '<div class="comment"><div class="comment-avatar' + (anon ? ' anon' : '') + '">' + (anon ? anonIconSVG(20) : personIconSVG(20)) + '</div>' +
    '<div class="comment-body"><div class="comment-bubble">' +
    '<div class="comment-name">' + esc(displayName(c.name)) + '</div>' +
    '<div class="comment-text">' + esc(c.text) + '</div></div>' +
    '<div class="comment-tools"><span class="comment-time">' + relTime(c.createdAt) + '</span>' +
    '<button type="button" class="' + (liked ? 'on' : '') + '" data-like-comment="' + c.id + '">পছন্দ · ' + toBn(count) + '</button>' +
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
  if (!saved.length) {
    shelfFeedEl.innerHTML = '<div class="empty-state"><div class="empty-visual empty-visual-small">' + heartSVG() + '</div>' +
      '<p class="empty-line">এখনো কিছু জমা হয়নি</p></div>';
    return;
  }
  shelfFeedEl.innerHTML = saved.map(function (s) { return postHTML(s); }).join('');
  armLazy(shelfFeedEl);
}

/* ---------- পড়া চালিয়ে যান ---------- */
function renderContinue() {
  var section = document.getElementById('continueSection');
  var list = document.getElementById('continueList');
  var items = STORIES.filter(function (s) { return local.progress[s.id] != null && (s.chapters || []).length; });
  if (!items.length) { section.hidden = true; list.innerHTML = ''; return; }
  section.hidden = false;
  list.innerHTML = items.map(function (s) {
    var last = local.progress[s.id];
    var total = s.chapters.length;
    var pct = Math.round(((last + 1) / total) * 100);
    return '<button class="continue-card" type="button" data-open-chapter="' + s.id + ':' + last + '">' +
      lazyImgHTML(coverURL(s, 200), '') +
      '<span style="flex:1;min-width:0"><span class="cc-title">' + esc(s.title) + '</span><br>' +
      '<span class="cc-meta">পর্ব ' + toBn(last + 1) + ' / ' + toBn(total) + '</span>' +
      '<span class="progress-track" style="display:block"><span class="progress-fill" style="display:block;width:' + pct + '%"></span></span></span></button>';
  }).join('');
  armLazy(list);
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
      return '<button class="chip" type="button" data-sug-story="' + esc(s.title) + '">' + esc(s.title) + '</button>';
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
    views: mine.reduce(function (n, s) { return n + (s.views || 0); }, 0)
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
   শুধু ব্যাজের #ba497b → সাইটের রোজ #8e2a46। ছবি (embedded <image>)
   নেওয়া হয়নি — প্রত্যেক কার্ডে লেখকের নিজের ছবি বসে। */
var WC_BADGE_SVG = '<svg viewBox="0 0 64.41 65.33" aria-hidden="true"><g transform="translate(-1008.99 -1358.48)"><path fill="#8e2a46" d="M1068.69,1382.81l-.96-.46c-3.35-1.6-5.23-5.23-4.6-8.89l.18-1.05c1.15-6.65-5.71-11.81-11.78-8.86l-.96.47c-3.34,1.63-7.35.83-9.81-1.95l-.71-.8c-4.48-5.05-12.79-2.9-14.27,3.69l-.23,1.04c-.81,3.62-3.93,6.26-7.64,6.46l-1.07.06c-6.74.35-10.24,8.19-6.01,13.45l.67.83c2.33,2.89,2.44,6.98.28,10l-.62.87c-3.93,5.49.02,13.12,6.77,13.09h1.07c3.71-.02,6.98,2.44,8,6.01l.29,1.03c1.85,6.49,10.27,8.16,14.45,2.87l.66-.84c2.3-2.91,6.26-3.94,9.69-2.5l.98.41c6.23,2.61,12.78-2.94,11.25-9.51l-.24-1.04c-.84-3.62.83-7.35,4.08-9.13l.94-.51c5.92-3.24,5.67-11.83-.42-14.73Z"/><polyline fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" points="1029.5 1391.15 1037.65 1399.29 1053.45 1383.49"/></g></svg>';
var WC_STACKS_SVG = '<svg viewBox="0 0 58.12 57.49" aria-hidden="true"><g transform="translate(-804.16 -1562.37)"><path fill="#a3a3a3" d="M852.9,1619.86h-25.27c-5.18,0-9.38-4.21-9.38-9.38v-25.27c0-5.18,4.21-9.38,9.38-9.38h25.27c5.17,0,9.38,4.21,9.38,9.38v25.27c0,5.18-4.21,9.38-9.38,9.38ZM827.63,1581.96c-1.79,0-3.25,1.46-3.25,3.25v25.27c0,1.79,1.46,3.25,3.25,3.25h25.27c1.79,0,3.25-1.46,3.25-3.25v-25.27c0-1.79-1.46-3.25-3.25-3.25h-25.27Z"/><path fill="#a3a3a3" d="M813.19,1606.65c-1.39,0-2.65-.95-2.98-2.36l-5.8-24.59c-.57-2.44-.16-4.96,1.16-7.09s3.39-3.62,5.84-4.19l24.59-5.8c2.44-.57,4.96-.16,7.09,1.16,2.13,1.32,3.62,3.39,4.19,5.83.39,1.65-.63,3.3-2.28,3.69-1.64.39-3.3-.63-3.69-2.28-.41-1.75-2.17-2.84-3.9-2.43l-24.59,5.8c-.85.2-1.57.71-2.03,1.45-.46.74-.6,1.61-.4,2.45l5.8,24.59c.39,1.65-.63,3.3-2.28,3.69-.24.06-.47.08-.71.08Z"/></g></svg>';
var WC_VIEWS_SVG = '<svg viewBox=\"0 0 52.78 52.78\" aria-hidden=\"true\"><g transform=\"translate(-554.56 -1564.72)\"><path fill=\"#a3a3a3\" d=\"M580.95,1607.79c-9.2,0-16.68-7.48-16.68-16.68s7.48-16.68,16.68-16.68,16.68,7.48,16.68,16.68-7.48,16.68-16.68,16.68ZM580.95,1579.43c-6.44,0-11.68,5.24-11.68,11.68s5.24,11.68,11.68,11.68,11.68-5.24,11.68-11.68-5.24-11.68-11.68-11.68Z\"/><path fill=\"#a3a3a3\" d=\"M593.15,1617.5h-24.4c-7.83,0-14.19-6.37-14.19-14.19v-24.4c0-7.83,6.37-14.19,14.19-14.19h24.4c7.83,0,14.19,6.37,14.19,14.19v24.4c0,7.83-6.37,14.19,14.19,14.19ZM568.75,1569.72c-5.07,0-9.19,4.12-9.19,9.19v24.4c0,5.07,4.12,9.19,9.19,9.19h24.4c5.07,0,9.19-4.12,9.19-9.19v-24.4c0-5.07-4.12-9.19-9.19-9.19h-24.4Z\"/></g></svg>';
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
function renderWriters() {
  var names = writerNames();
  if (writersSearch) {
    var words = norm(writersSearch).split(' ').filter(Boolean);
    names = names.filter(function (a) {
      var na = norm(a);
      return words.every(function (w) { return na.indexOf(w) !== -1; });
    });
  }
  names.sort(function (a, b) { return writerStats(b).stories - writerStats(a).stories || (a < b ? -1 : 1); });
  writersListEl.innerHTML = names.map(function (a) {
    var st = writerStats(a);
    return '<article class="writer-card" data-writer-row="' + esc(a) + '">' +
      '<span class="wc-photo">' + writerAvatarHTML(a) + '</span>' +
      '<span class="wc-name-row"><span class="wc-name">' + esc(a) + '</span>' +
      '<span class="wc-verified" title="ভেরিফায়েড লেখক">' + WC_BADGE_SVG + '</span></span>' +
      '<span class="wc-stats"><span class="wc-stat">' + WC_VIEWS_SVG + '<b>' + compactBn(st.views) + '</b></span><span class="wc-stat">' + WC_STACKS_SVG + '<b>' + toBn(st.stories) + '</b></span></span></article>';
  }).join('');
  armLazy(writersListEl);
}
/* চিঠি — শুধু লেখকের প্রোফাইলে। পাঠক এখান থেকে লেখে, লেখক
   ড্যাশবোর্ডে গল্পের পাতা থেকে উত্তর দেয়। নেভে চিঠি নেই। */
var LETTER_ICON_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M15.2 2.4c.75.04 1.4.7 1.5 1.44l.01 5.98c-.12.91-.71 1.5-1.62 1.62l-7.9.02c-.19-.02-.34.03-.46.13l-3.32 4.41c-.41.41-1.01.31-1.14-.26V3.94c.01-.77.7-1.51 1.48-1.54z"/><path opacity=".55" d="M21.6 8.2l-.01 11.85c-.03.83-.79 1.59-1.64 1.51H8.85c-.91.07-1.56-.7-1.72-1.54l-.01-5.86c.13-.89.68-1.46 1.56-1.65l7.96-.01c.19.02.35-.03.48-.14l3.39-4.48c.37-.33.98-.2 1.06.31z"/></svg>';
var letterWriter = null, letterStoryId = null;
function openWriter(name) {
  if (!name) return;
  var st = writerStats(name);
  var mine0 = STORIES.filter(function (s) { return (s.author || '') === name; });
  writerHeadEl.innerHTML =
    '<button class="writers-back" type="button" data-writers-back><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg> সব লেখক</button>' +
    '<span class="wc-photo">' + writerAvatarHTML(name) + '</span>' +
    '<span class="wc-name-row"><span class="wc-name">' + esc(name) + '</span>' +
    '<span class="wc-verified" title="ভেরিফায়েড লেখক">' + WC_BADGE_SVG + '</span></span>' +
    '<span class="wc-stats"><span class="wc-stat">' + WC_VIEWS_SVG + '<b>' + compactBn(st.views) + '</b></span><span class="wc-stat">' + WC_STACKS_SVG + '<b>' + toBn(st.stories) + '</b></span></span>' +
    (mine0.length ? '<button class="letter-btn" type="button" data-letter-writer="' + esc(name) + '">' + LETTER_ICON_SVG + ' চিঠি পাঠান</button>' : '');
  var mine = STORIES.filter(function (s) { return (s.author || '') === name; });
  mine.sort(function (a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (b.createdAt - a.createdAt); });
  writerFeedEl.innerHTML = mine.map(postHTML).join('');
  armLazy(writerHeadEl);
  armLazy(writerFeedEl);
  writersListWrap.hidden = true;
  writerProfileWrap.hidden = false;
  mastheadTitle.innerHTML = 'লেখক <span class="title-accent">লেখিকা</span>';
  mastheadTitle.setAttribute('title', 'লেখক লেখিকা');
  document.title = name + ' — শব্দের শহর';
  window.scrollTo(0, 0);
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

/* ---------- পাঠক ---------- */
var readerEl = document.getElementById('reader');
var readerBody = document.getElementById('readerBody');
var readerTitle = document.getElementById('readerTitle');
var readerProgress = document.getElementById('readerProgress');
var fontSize = 19;
var currentStory = null;
var currentChapter = 0;

/* ভিউ — গল্প খুললে এক সেশনে একবার গোনা হয়। */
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
    }).catch(function () {});
}
function openReader(storyId, chapterIdx) {
  var story = STORIES.find(function (s) { return s.id === storyId; });
  if (!story || !(story.chapters || []).length) return;
  countView(storyId);
  currentStory = story;
  currentChapter = Math.max(0, Math.min(chapterIdx || 0, story.chapters.length - 1));
  local.progress[story.id] = currentChapter;
  persist();
  renderReader();
  readerEl.hidden = false;
  document.getElementById('pillNav').style.display = 'none';
  readerEl.scrollTop = 0;
  window.scrollTo(0, 0);
}
function renderReader() {
  var story = currentStory;
  var ch = story.chapters[currentChapter];
  var total = story.chapters.length;
  readerTitle.textContent = story.title;
  var html = '<h2>' + esc(story.title) + '</h2>' +
    '<p class="reader-episode">পর্ব ' + toBn(currentChapter + 1) + ' / ' + toBn(total) + '</p>' +
    '<p class="reader-ornament">✦</p>' +
    '<h3 style="text-align:center;margin:0 0 10px;">' + esc(ch.title || ('পর্ব ' + toBn(currentChapter + 1))) + '</h3>' +
    storyTextHTML(ch.body || '', 'chapter-text', ' style="font-size:' + fontSize + 'px"') +
    '<p class="reader-ornament">✦</p>' +
    '<div class="reader-nav">' +
    (currentChapter > 0 ? '<button class="reader-prev" type="button" data-chapter-nav="-1">← আগের পর্ব</button>' : '') +
    (currentChapter < total - 1 ? '<button class="reader-next" type="button" data-chapter-nav="1">পরের পর্ব →</button>' : '') +
    '</div>';
  if (currentChapter === total - 1) {
    html += '<p class="reader-end">আপাতত এখানেই শেষ<br><button type="button" id="backToStory">গল্পের পাতায় ফিরুন</button></p>';
  }
  html += '<button class="reader-share-dashed" type="button" data-share="' + story.id + '">' + SHARE_SVG + ' গল্পটি শেয়ার করুন</button>';
  readerBody.innerHTML = html;
  var back = document.getElementById('backToStory');
  if (back) back.addEventListener('click', closeReader);
}
function closeReader() {
  readerEl.hidden = true;
  document.getElementById('pillNav').style.display = '';
  renderContinue();
}
readerEl.addEventListener('scroll', function () {
  var h = readerEl.scrollHeight - readerEl.clientHeight;
  readerProgress.style.width = (h > 0 ? Math.round((readerEl.scrollTop / h) * 100) : 0) + '%';
});
document.getElementById('readerBack').addEventListener('click', closeReader);
document.getElementById('fontMinus').addEventListener('click', function () {
  fontSize = Math.max(16, fontSize - 1); renderReader();
});
document.getElementById('fontPlus').addEventListener('click', function () {
  fontSize = Math.min(26, fontSize + 1); renderReader();
});
document.getElementById('readerShare').addEventListener('click', function () {
  if (currentStory) openShare(currentStory);
});

/* ---------- শেয়ার ---------- */
var shareSheet = document.getElementById('shareSheet');
var shareBackdrop = document.getElementById('sheetBackdrop');
var shareStory = null;
function shareText(story) {
  var eps = (story.chapters || []).length;
  var meta = (GENRE_LABEL[story.genre] || '') + ' · ' + toBn(eps) + ' পর্ব';
  return story.title + ' — ' + (story.author || 'শব্দের শহর') + '\n' + meta + '\n' + (story.synopsis || '') +
    '\nশব্দের শহরে পড়ুন: ' + FB_PAGE_URL + '\n#শব্দেরশহর #বাংলাগল্প';
}
function openShare(story) {
  shareStory = story;
  document.getElementById('sharePreview').innerHTML =
    lazyImgHTML(coverURL(story, 200), '') +
    '<div><div class="sp-title">' + esc(story.title) + '</div>' +
    '<div class="sp-text">' + esc(story.author || '') + ' · ' + esc(GENRE_LABEL[story.genre] || '') + ' · ' + toBn((story.chapters || []).length) + ' পর্ব</div></div>';
  var text = shareText(story);
  var url = FB_PAGE_URL;
  document.getElementById('shareFb').href = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url) + '&quote=' + encodeURIComponent(text);
  document.getElementById('shareWa').href = 'https://wa.me/?text=' + encodeURIComponent(text);
  document.getElementById('shareTg').href = 'https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text);
  document.getElementById('shareX').href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(text);
  document.getElementById('copyInput').value = text;
  document.getElementById('copyDone').hidden = true;
  /* ফোনে নেটিভ শেয়ার থাকলে বাড়তি বোতাম দেখাও */
  document.getElementById('nativeShareBtn').hidden = !navigator.share;
  shareSheet.hidden = false;
  shareBackdrop.hidden = false;
  armLazy(document.getElementById('sharePreview'));
}
function closeShare() { shareSheet.hidden = true; shareBackdrop.hidden = true; shareStory = null; }
document.getElementById('shareClose').addEventListener('click', closeShare);
shareBackdrop.addEventListener('click', closeShare);
document.getElementById('copyBtn').addEventListener('click', function () {
  var input = document.getElementById('copyInput');
  var done = document.getElementById('copyDone');
  function ok() { done.textContent = '✓ কপি হয়েছে'; done.hidden = false; }
  function fail() { done.textContent = 'কপি হয়নি — আবার চেষ্টা করুন'; done.hidden = false; }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(input.value).then(ok, fail);
  } else {
    input.select();
    try { document.execCommand('copy') ? ok() : fail(); } catch (e) { fail(); }
  }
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
  if (w) { openWriter(w.dataset.writerRow); return; }
  /* প্রোফাইল থেকে সব লেখকের তালিকায় ফেরা */
  var wb = e.target.closest('[data-writers-back]');
  if (wb) { showWritersList(); return; }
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
  var t = e.target.closest('[data-react],[data-react-pick],[data-toggle-comments],[data-bookmark],[data-share],[data-open-story],[data-open-chapter],[data-send-comment],[data-show-all],[data-like-comment],[data-reply-comment],[data-reply-cancel],[data-delete-comment],[data-genre],[data-sug-recent],[data-sug-story],[data-chapter-nav],[data-letter-writer],[data-identity]');
  if (!t) return;
  var story, id;
  if (t.dataset.react) {
    /* এক চাপে Like — লং-প্রেসের পরের চাপ নয় */
    if (suppressReactClick) { suppressReactClick = false; return; }
    id = +t.dataset.react;
    if (local.reactions[id] === 'like') delete local.reactions[id];
    else local.reactions[id] = 'like';
    persist();
    /* Like-ই একটা পছন্দ — পিকার বন্ধ হয় */
    var rwrap = t.closest('.react-wrap');
    if (rwrap) rwrap.classList.remove('picker-open');
    updateReactUI(id);
  } else if (t.dataset.reactPick) {
    var rpk = t.dataset.reactPick.split(':');
    id = +rpk[0];
    var kind = rpk[1];
    if (local.reactions[id] === kind) delete local.reactions[id];
    else local.reactions[id] = kind;
    persist();
    var wrap = t.closest('.react-wrap');
    if (wrap) wrap.classList.remove('picker-open');
    updateReactUI(id);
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
  } else if (t.dataset.openStory) {
    /* লেখা টেনে নির্বাচন করলে (সিলেক্ট) পাঠক খোলে না — শুধু চাপে খোলে */
    if (window.getSelection && !window.getSelection().isCollapsed) return;
    openReader(+t.dataset.openStory, 0);
  } else if (t.dataset.openChapter) {
    var parts = t.dataset.openChapter.split(':');
    openReader(+parts[0], +parts[1]);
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
    if (activeReply && activeReply.storyId === id) {
      var rlist = local.comments[id] || [];
      var target = null;
      rlist.forEach(function (x) { if (x.id === activeReply.commentId) target = x; });
      if (target) { (target.replies = target.replies || []).push(cmt); }
      else { rlist.push(cmt); }
      local.comments[id] = rlist;
      activeReply = null;
    } else {
      (local.comments[id] = local.comments[id] || []).push(cmt);
    }
    persist();
    textInput.value = '';
    refreshComments(id);
    updateReactUI(id);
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
  } else if (t.dataset.chapterNav) {
    currentChapter += +t.dataset.chapterNav;
    local.progress[currentStory.id] = currentChapter; persist();
    renderReader();
    readerEl.scrollTop = 0;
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
  if (btn) btn.addEventListener('click', function () {
    var dark = root.getAttribute('data-theme') !== 'dark';
    if (dark) root.setAttribute('data-theme', 'dark'); else root.removeAttribute('data-theme');
    try { localStorage.setItem(key, dark ? 'dark' : 'light'); } catch (e) {}
  });
})();
/* ---------- চিঠি পাঠানো ---------- */
var letterSheet = document.getElementById('letterSheet');
var letterBackdrop = document.getElementById('letterBackdrop');
function closeLetter() { letterSheet.hidden = true; letterBackdrop.hidden = true; letterWriter = null; }
document.getElementById('letterClose').addEventListener('click', closeLetter);
letterBackdrop.addEventListener('click', closeLetter);
document.getElementById('letterSend').addEventListener('click', function () {
  var name = (document.getElementById('letterName').value || '').trim() || (local.name || 'বেনামে');
  var text = (document.getElementById('letterText').value || '').trim();
  if (!text) { toast('চিঠি লিখুন'); return; }
  if (!letterStoryId) { toast('চিঠি পাঠানো যায়নি'); return; }
  local.name = name; persist();
  fetch(LETTERS_URL, { method: 'POST', mode: 'cors', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ story_id: letterStoryId, reader_name: name, text: text }) })
    .then(function (r) { if (!r.ok) throw new Error('bad'); return r.json(); })
    .then(function () {
      document.getElementById('letterText').value = '';
      closeLetter();
      toast('চিঠি পাঠানো হয়েছে');
    })
    .catch(function () { toast('চিঠি পাঠানো যায়নি — আবার চেষ্টা করুন'); });
});
/* ---------- ড্যাশবোর্ড থেকে গল্প আনা ---------- */
var BN_GENRE = { 'রোমান্টিক': 'romantic', 'নাটকীয়': 'drama', 'রহস্য': 'thriller', 'চিঠি': 'letter' };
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
    chapters: chapters, comments: []
  };
}
function fetchStories() {
  fetch(STORIES_URL, { mode: 'cors' })
    .then(function (r) { if (!r.ok) throw new Error('bad'); return r.json(); })
    .then(function (d) {
      var list = (d && d.stories) || [];
      if (!list.length) return;
      STORIES = list.map(mapStory);
      searchWrap.hidden = false;
      renderChips(); renderContinue(); applyFilters();
    })
    .catch(function () { /* ড্যাশবোর্ড ঘুমিয়ে থাকলে ফিড খালিই থাকে */ });
}
fetchStories();

/* ---------- শুরু ---------- */
fetchAds();
/* হোমের সার্চ বাটন — চাপ দিলে খোঁজার বাক্স খুলে, আবার চাপ দিলে বন্ধ হয় */
document.getElementById('homeSearchBtn').addEventListener('click', function () {
  showHome();
  searchWrap.hidden = !searchWrap.hidden;
  if (!searchWrap.hidden) document.getElementById('searchBox').focus();
});
if (STORIES.length) {
  searchWrap.hidden = false;
}
renderChips();
renderContinue();
applyFilters();
