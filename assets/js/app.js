/* শব্দের শহর — গেটওয়ে (স্ট্যাটিক)
   v13-এর আচরণের স্ট্যাটিক রূপ। ড্যাশবোর্ডে গল্পের কোনো পাবলিক API
   (/api/stories) নেই — শুধু /api/ads আর /health আছে। তাই ফিড আর
   লেখকদের প্রোফাইল — দুটোই একই STORIES অ্যারে থেকে পড়ে; গল্প এলে
   STORIES-এ বসবে (পরে ড্যাশবোর্ড থেকে পাবলিক API এলে fetch দিয়ে
   বদলানো যাবে)। আলাদা গল্পের তালিকার পাতা নেই — ফিডই আছে, আর
   লেখকের প্রোফাইলে তার গল্পগুলো ফিডের মতোই আসে। */

'use strict';

/* ---------- ঠিকানা ---------- */
var ADS_API_URL = 'https://shobder-shohor-dashboard.onrender.com';
var HEALTH_URL = ADS_API_URL + '/health';
var ADS_URL = ADS_API_URL + '/api/ads';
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
var local = { likes: {}, bookmarks: {}, comments: {}, commentLikes: {}, progress: {}, name: '' };
try {
  var saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
  if (saved) local = saved;
} catch (e) {}
function persist() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(local)); } catch (e) {}
}

/* ---------- বাংলা সংখ্যা ও সময় ---------- */
var BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
function toBn(n) { return String(n).replace(/[0-9]/g, function (d) { return BN_DIGITS[+d]; }); }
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
function fetchAds() {
  var ctrl = new AbortController();
  var timer = setTimeout(function () { ctrl.abort(); }, 8000);
  fetch(ADS_URL, { signal: ctrl.signal, cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      paidAds = (data && data.ads) || [];
    })
    .catch(function () { paidAds = []; /* নীরবে হাউস স্লট */ })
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
  var media = '';
  if (ad && ad.video_url) {
    media = '<video class="ad-media" src="' + esc(ad.video_url) + '" muted loop playsinline autoplay></video>';
  } else if (ad && ad.image_url) {
    media = '<img class="ad-media" src="' + LAZY_PLACEHOLDER + '" data-src="' + esc(thumbURL(ad.image_url, 800)) + '" alt="" loading="lazy" onerror="window.__adFallback && window.__adFallback(this)">';
  } else {
    media = '<div class="ad-media-fallback">' + megaphoneSVG() + '</div>';
  }
  if (ad) {
    return '<article class="ad-banner">' +
      '<a href="' + esc(ad.link || FB_PAGE_URL) + '" target="_blank" rel="noopener">' + media + '</a>' +
      '<div class="ad-body"><span class="ad-label">বিজ্ঞাপন</span>' +
      '<h3 class="ad-title">' + esc(ad.title) + '</h3>' +
      '<p class="ad-text">' + esc(ad.text || '') + '</p>' +
      '<a class="ad-cta" href="' + esc(ad.link || FB_PAGE_URL) + '" target="_blank" rel="noopener">বিস্তারিত দেখুন</a></div></article>';
  }
  /* হাউস স্লট — কোনো পেইড বিজ্ঞাপন না থাকলে */
  return '<article class="ad-banner">' +
    '<a href="' + FB_PAGE_URL + '" target="_blank" rel="noopener"><div class="ad-media-fallback">' + megaphoneSVG() + '</div></a>' +
    '<div class="ad-body"><span class="ad-label">বিজ্ঞাপন</span>' +
    '<h3 class="ad-title">মাত্র দশ টাকায় বিজ্ঞাপন দিন</h3>' +
    '<p class="ad-text">ফেসবুক পেজে মেসেজ করে বিজ্ঞাপন বুক করুন</p>' +
    '<div class="ad-cta-row"><a class="ad-cta" href="' + FB_PAGE_URL + '" target="_blank" rel="noopener">যোগাযোগ করুন</a>' +
    '<a class="ad-cta ad-cta-ghost" href="' + FB_PAGE_URL + '" target="_blank" rel="noopener">লেখক লেখিকা হতে চান</a></div></div></article>';
}
function megaphoneSVG() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M3 11v3a1 1 0 0 0 1 1h2l4 4V6L6 10H4a1 1 0 0 0-1 1z" fill="#fff" stroke="none"/>' +
    '<path d="M14 9a4 4 0 0 1 0 6"/><path d="M17 6.5a8 8 0 0 1 0 11"/></svg>';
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
var feedEl = document.getElementById('feed');
var shelfFeedEl = document.getElementById('shelfFeed');
var searchWrap = document.getElementById('searchWrap');
var genreChipsEl = document.getElementById('genreChips');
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
  return (story.likes || 0) + (local.likes[story.id] ? 1 : 0);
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
  var liked = !!local.likes[story.id];
  var saved = !!local.bookmarks[story.id];
  var comments = getComments(story);
  var cover = lazyImgHTML(coverURL(story), 'post-cover' + (eps === 0 ? ' plain' : ''));
  var coverHTML = eps === 0
    ? cover
    : '<button class="post-cover-btn" type="button" data-open-story="' + story.id + '">' + cover + '</button>';
  var pinned = story.featured ? '<span class="post-pinned">★ আজকের গল্প</span>' : '';
  var meta = (GENRE_LABEL[story.genre] || '') + ' · ' + toBn(eps) + ' পর্ব · ' + (story.status || 'চলমান');
  var tags = storyTags(story);
  var body = '<div class="post-body"><h3 class="post-title">' + esc(story.title) + '</h3>' +
    '<p class="post-meta">' + esc(story.author || '') + ' · ' + esc(meta) + '</p>' +
    '<p class="post-text">' + esc(story.synopsis || '') + '</p>' +
    (tags.length ? '<p class="post-tags">' + tags.map(function (t) { return '<button class="tag" type="button" data-tag="' + esc(t) + '">#' + esc(t) + '</button>'; }).join(' ') + '</p>' : '');
  if (eps === 0) body += '<p class="post-coming">প্রথম পর্ব শীঘ্রই আসছে</p>';
  body += '</div>';
  return '<article class="post" data-story="' + story.id + '">' +
    '<div class="post-head"><div class="post-avatar">শ</div>' +
    '<div><div class="post-name">শব্দের শহর</div><div class="post-time">' + relTime(story.createdAt) + '</div></div>' + pinned + '</div>' +
    coverHTML + body +
    '<div class="post-actions">' +
      '<button class="action-btn' + (liked ? ' on' : '') + '" type="button" data-like="' + story.id + '" aria-label="পছন্দ করুন">♥ <span class="count">' + toBn(storyLikes(story)) + '</span></button>' +
      '<button class="action-btn" type="button" data-focus-comment="' + story.id + '" aria-label="মন্তব্য করুন">💬 <span class="count">' + toBn(comments.length) + '</span></button>' +
      '<button class="action-btn' + (saved ? ' on' : '') + '" type="button" data-bookmark="' + story.id + '" aria-label="বুকমার্ক করুন">' + (saved ? '★' : '☆') + '</button>' +
      '<button class="action-btn share" type="button" data-share="' + story.id + '" aria-label="শেয়ার করুন">↗</button>' +
    '</div>' +
    '<div class="comments" data-comments="' + story.id + '">' + commentsHTML(story, false) + '</div>' +
    '</article>';
}

/* ---------- মন্তব্য ---------- */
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
  html += '<div class="comment-box">' +
    '<input type="text" placeholder="আপনার নাম" data-name-input="' + story.id + '" value="' + esc(local.name || '') + '">' +
    '<input type="text" placeholder="মন্তব্য লিখুন…" data-comment-input="' + story.id + '">' +
    '<button type="button" data-send-comment="' + story.id + '">মন্তব্য করুন</button></div>';
  return html;
}
function commentHTML(story, c, isReply) {
  var liked = !!local.commentLikes[c.id];
  var count = (c.likes || 0) + (liked ? 1 : 0);
  var mine = (local.name && c.name === local.name);
  var html = '<div class="comment"><div class="comment-avatar">' + esc((c.name || 'প')[0]) + '</div>' +
    '<div class="comment-body"><div class="comment-bubble">' +
    '<div class="comment-name">' + esc(c.name || 'পাঠক') + '</div>' +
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

/* ---------- ধরনের চিপ ---------- */
function renderChips() {
  genreChipsEl.innerHTML = GENRES.map(function (g) {
    return '<button class="chip' + (activeGenre === g.key ? ' active' : '') + '" type="button" data-genre="' + g.key + '">' + g.label + '</button>';
  }).join('');
}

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
function writerAvatarHTML(name) {
  var initial = esc((name || 'শ')[0]);
  var photo = writerPhoto(name);
  if (photo) {
    return '<img class="writer-photo" src="' + LAZY_PLACEHOLDER + '" data-src="' + esc(thumbURL(photo, 200)) + '" data-initial="' + initial + '" loading="lazy" alt="" onerror="window.__avatarFallback && window.__avatarFallback(this)">';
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
  if (!names.length) {
    var sugW = writersSearch ? writerNames().map(function (a) {
      return { a: a, d: lev(norm(writersSearch), norm(a)) };
    }).filter(function (x) { return x.d <= Math.max(3, Math.floor(norm(writersSearch).length / 2)); })
      .sort(function (a, b) { return a.d - b.d; }).slice(0, 4).map(function (x) { return x.a; }) : [];
    writersListEl.innerHTML = '<p class="list-empty">' + (STORIES.length ? 'এই খোঁজে কোনো লেখক মেলেনি' : 'এখনো কোনো লেখক নেই') + '</p>' +
      (sugW.length ? '<p style="text-align:center;color:var(--muted)">আপনি কি এদের খুঁজছিলেন?</p><p style="text-align:center">' +
        sugW.map(function (a) { return '<button class="chip" type="button" data-writer-suggest="' + esc(a) + '">' + esc(a) + '</button>'; }).join(' ') + '</p>' : '');
    Array.prototype.forEach.call(writersListEl.querySelectorAll('[data-writer-suggest]'), function (b) {
      b.addEventListener('click', function () {
        writersSearch = b.getAttribute('data-writer-suggest');
        document.getElementById('writersSearchBox').value = writersSearch;
        renderWriters();
      });
    });
    return;
  }
  writersListEl.innerHTML = names.map(function (a) {
    var st = writerStats(a);
    return '<article class="list-row" data-writer-row="' + esc(a) + '">' +
      writerAvatarHTML(a) +
      '<span class="lr-body"><span class="lr-title">' + esc(a) + '</span>' +
      '<span class="lr-meta">' + toBn(st.stories) + ' গল্প · ' + toBn(st.eps) + ' পর্ব · ' + toBn(st.views) + ' ভিউ</span></span></article>';
  }).join('');
  armLazy(writersListEl);
}
function openWriter(name) {
  if (!name) return;
  var st = writerStats(name);
  writerHeadEl.innerHTML = writerAvatarHTML(name) +
    '<span class="lr-body"><span class="writer-name">' + esc(name) + '</span>' +
    '<span class="lr-meta">' + toBn(st.stories) + ' গল্প · ' + toBn(st.eps) + ' পর্ব · ' + toBn(st.views) + ' ভিউ</span></span>';
  var mine = STORIES.filter(function (s) { return (s.author || '') === name; });
  mine.sort(function (a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (b.createdAt - a.createdAt); });
  writerFeedEl.innerHTML = mine.map(postHTML).join('');
  armLazy(writerHeadEl);
  armLazy(writerFeedEl);
  writersListWrap.hidden = true;
  writerProfileWrap.hidden = false;
  mastheadTitle.textContent = name;
  mastheadTitle.setAttribute('title', name);
  document.title = name + ' — শব্দের শহর';
  window.scrollTo(0, 0);
}
function showWritersList() {
  writerProfileWrap.hidden = true;
  writersListWrap.hidden = false;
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

function openReader(storyId, chapterIdx) {
  var story = STORIES.find(function (s) { return s.id === storyId; });
  if (!story || !(story.chapters || []).length) return;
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
    '<p class="chapter-text" style="font-size:' + fontSize + 'px">' + esc(ch.body || '') + '</p>' +
    '<p class="reader-ornament">✦</p>' +
    '<div class="reader-nav">' +
    (currentChapter > 0 ? '<button class="reader-prev" type="button" data-chapter-nav="-1">← আগের পর্ব</button>' : '') +
    (currentChapter < total - 1 ? '<button class="reader-next" type="button" data-chapter-nav="1">পরের পর্ব →</button>' : '') +
    '</div>';
  if (currentChapter === total - 1) {
    html += '<p class="reader-end">আপাতত এখানেই শেষ<br><button type="button" id="backToStory">গল্পের পাতায় ফিরুন</button></p>';
  }
  html += '<button class="reader-share-dashed" type="button" data-share="' + story.id + '">↗ গল্পটি শেয়ার করুন</button>';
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
  setActiveNav(navHome);
  mastheadTitle.innerHTML = 'শব্দের <span class="title-accent">শহর</span>';
  mastheadTitle.setAttribute('title', 'শব্দের শহর');
  document.title = 'শব্দের শহর — City of words';
  window.scrollTo(0, 0);
}
function showShelf() {
  homeView.hidden = true; shelfView.hidden = false; writersView.hidden = true;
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
document.addEventListener('click', function (e) {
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
    searchWrap.hidden = false;
    showHome(); applyFilters();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  var t = e.target.closest('[data-like],[data-bookmark],[data-share],[data-open-story],[data-open-chapter],[data-focus-comment],[data-send-comment],[data-show-all],[data-like-comment],[data-reply-comment],[data-delete-comment],[data-genre],[data-chapter-nav]');
  if (!t) return;
  var story, id;
  if (t.dataset.like) {
    id = +t.dataset.like;
    local.likes[id] = !local.likes[id]; persist();
    story = STORIES.find(function (s) { return s.id === id; });
    t.classList.toggle('on', !!local.likes[id]);
    t.querySelector('.count').textContent = toBn(storyLikes(story));
  } else if (t.dataset.bookmark) {
    id = +t.dataset.bookmark;
    local.bookmarks[id] = !local.bookmarks[id]; persist();
    t.classList.toggle('on', !!local.bookmarks[id]);
    t.textContent = local.bookmarks[id] ? '★' : '☆';
    toast(local.bookmarks[id] ? 'তাকে রাখা হয়েছে' : 'তাক থেকে সরানো হয়েছে');
  } else if (t.dataset.share) {
    story = STORIES.find(function (s) { return s.id === +t.dataset.share; });
    if (story) openShare(story);
  } else if (t.dataset.openStory) {
    openReader(+t.dataset.openStory, 0);
  } else if (t.dataset.openChapter) {
    var parts = t.dataset.openChapter.split(':');
    openReader(+parts[0], +parts[1]);
  } else if (t.dataset.focusComment) {
    var box = document.querySelector('[data-comment-input="' + t.dataset.focusComment + '"]');
    if (box) box.focus();
  } else if (t.dataset.sendComment) {
    id = +t.dataset.sendComment;
    story = STORIES.find(function (s) { return s.id === id; });
    var nameInput = document.querySelector('[data-name-input="' + id + '"]');
    var textInput = document.querySelector('[data-comment-input="' + id + '"]');
    var name = (nameInput.value || '').trim() || 'পাঠক';
    var text = (textInput.value || '').trim();
    if (!text) { toast('মন্তব্য লিখুন'); return; }
    local.name = name;
    (local.comments[id] = local.comments[id] || []).push({
      id: 'c' + Date.now(), name: name, text: text, createdAt: Date.now(), likes: 0, replies: []
    });
    persist();
    textInput.value = '';
    refreshComments(id);
    var postEl = document.querySelector('.post[data-story="' + id + '"]');
    var countEl = postEl && postEl.querySelector('[data-focus-comment] .count');
    if (countEl) countEl.textContent = toBn(getComments(story).length);
  } else if (t.dataset.showAll) {
    var cbox = document.querySelector('[data-comments="' + t.dataset.showAll + '"]');
    if (cbox) { cbox.dataset.showAll = '1'; refreshComments(+t.dataset.showAll); }
  } else if (t.dataset.likeComment) {
    var cid = t.dataset.likeComment;
    local.commentLikes[cid] = !local.commentLikes[cid]; persist();
    var cwrap = t.closest('[data-comments]');
    if (cwrap) refreshComments(+cwrap.dataset.comments);
  } else if (t.dataset.replyComment) {
    var rp = t.dataset.replyComment.split(':');
    var input = document.querySelector('[data-comment-input="' + rp[0] + '"]');
    if (input) { input.focus(); input.placeholder = 'উত্তর লিখুন…'; }
  } else if (t.dataset.deleteComment) {
    var dp = t.dataset.deleteComment.split(':');
    if (confirm('মুছুন নিশ্চিত?')) {
      var list = local.comments[+dp[0]] || [];
      local.comments[+dp[0]] = list.filter(function (c) { return c.id !== dp[1]; });
      persist(); refreshComments(+dp[0]);
    }
  } else if (t.dataset.genre) {
    activeGenre = t.dataset.genre; renderChips(); applyFilters();
  } else if (t.dataset.chapterNav) {
    currentChapter += +t.dataset.chapterNav;
    local.progress[currentStory.id] = currentChapter; persist();
    renderReader();
    readerEl.scrollTop = 0;
  }
});
/* ---------- খোঁজা ---------- */
document.getElementById('searchBox').addEventListener('input', function (e) {
  searchText = e.target.value.trim();
  applyFilters();
});
/* লেখক খোঁজা — নাম টাইপ করলেই প্রোফাইলের তালিকা ছাঁকা হয়। */
document.getElementById('writersSearchBox').addEventListener('input', function (e) {
  writersSearch = e.target.value.trim();
  renderWriters();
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
  genreChipsEl.hidden = false;
}
renderChips();
renderContinue();
applyFilters();
