/* ==========================================================================
   איידיר כרטיסים | IDIR Tickets  -  build.js
   גרסת בדיקה (POC) עבור Cloudflare Pages
   קורא shows.json, לוקח את 10 המופעים הראשונים, ומייצר אתר סטטי לתוך dist/
   הרצה:  node build.js
   ========================================================================== */

'use strict';

const fs = require('fs');
const path = require('path');

/* ----------------------------- הגדרות מותג ------------------------------ */
const BRAND = {
  nameHe: 'איידיר כרטיסים',
  nameEn: 'IDIR Tickets',
  domain: 'https://idir.co.il',        // דומיין ראשי
  affiliateBase: 'https://idir.kartisim.co.il', // בסיס רכישה (שותף)
  tagline: 'מה רואים הערב?',
  identity: 'מדריך התרבות והבילוי של ישראל: הופעות, הצגות, מוזיקה, מחול וסטנד אפ לפי תאריך, עיר ואולם, לצד מגזין תרבות.', // משפט הזהות: אותו נוסח בדף הבית, באודות, בפוטר, בסכמה וב-llms.txt
  altSite: 'https://topafisha.co.il',  // האתר ברוסית (מתג שפה + hreflang)
  outDir: path.join(__dirname, 'dist'),
  dataFile: path.join(__dirname, 'shows.json'),
  limit: 0, // 0 = כל המופעים ; מספר חיובי = מגבלה (למשל 10 לפיילוט)
  adsenseClient: 'ca-pub-0718695615942520',
  adsTxt: 'google.com, pub-0718695615942520, DIRECT, f08c47fec0942fa0',
  gtm: 'GTM-56QB7SS5',
};

/* ------------------------------ עזרי טקסט ------------------------------- */
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

// escaping מלא לערכי תכונות (attributes) בלבד, כולל מרכאות
function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// escaping לטקסט גלוי בלבד: משאיר גרשיים ומרכאות כפי שהם (פלט נקי, בלי &#39; ו-&quot;)
function escText(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// משאיר תגיות בסיסיות מהתיאור המקורי, מסיר סקריפטים ותכונות מסוכנות
function safeHtml(html) {
  return String(html || '')
    .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/\son\w+\s*=\s*"[^"]*"/gi, '')
    .replace(/\son\w+\s*=\s*'[^']*'/gi, '');
}

function stripTags(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// meta description למופע: קודם התוכן הייחודי, אחרת התיאור מהפיד בלי משפטי נהלים (פתיחת דלתות, איחורים, גילאים)
// שחוזרים בהרבה מופעים ונראים לגוגל כתוכן כפול
const BOILER_RE = /(не допускают|опоздав|открытие клуба|прибыть|коляск|^внимание!?$|вход с \d+ лет|פתיחת הדלתות|הדלתות (?:והמסעדה )?(?:ייפתחו|יפתחו|נפתחות)|מומלץ להגיע|על מנת (?:לא|שלא) ל|המאחרים|לא תתאפשר|^חשוב לדעת|^שימו לב|יש להגיע)/i;
let BOILER = new Set();
const unent = t => String(t || '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const descSentences = t => unent(stripTags(t)).split(/(?<=[^\s.]{2}[.!?])\s+/).map(x => x.trim()).filter(Boolean);
function computeBoilerplate(shows) {
  const cnt = {};
  for (const s of shows) for (const x of new Set(descSentences(s.description))) cnt[x] = (cnt[x] || 0) + 1;
  BOILER = new Set(Object.keys(cnt).filter(x => cnt[x] >= 3));
}
// בלי מקפים בכותרות (חוק ברזל 2): מקף בין מילים הופך לפסיק. ה-slug לא משתנה
const dashToComma = t => String(t || '').replace(/\s+[—–-]+\s+/g, ', ').replace(/[—–]/g, ' ').replace(/\s{2,}/g, ' ').trim();
function clipDesc(t, n = 155) {
  t = String(t || '').replace(/\s+[—–-]+\s+/g, ', ').replace(/[—–]/g, ' ').trim(); // בלי מקפים (חוק ברזל 2)
  if (t.length <= n) return t;
  const c = t.slice(0, n - 1);
  return c.slice(0, Math.max(c.lastIndexOf(' '), 60)).replace(/[,;:\s]+$/, '') + '…';
}
function showMetaDesc(show, fallback) {
  const e = ENRICHMENTS[String(show.id)];
  if (e && e.paragraph) return clipDesc(unent(stripTags(e.paragraph)));
  const body = descSentences(show.description).filter(x => !BOILER.has(x) && !BOILER_RE.test(x)).join(' ');
  return clipDesc(body.length >= 60 ? body : [unent(stripTags(fallback)), body].filter(Boolean).join(' '));
}

function formatDate(iso) {
  // "2026-12-26" -> "שבת, 26 בדצמבר 2026"
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return esc(iso);
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return `${DAYS[d.getDay()]}, ${Number(m[3])} ב${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

function formatTime(t) {
  // "12:30:00" -> "12:30"
  const m = /^(\d{2}):(\d{2})/.exec(String(t || ''));
  return m ? `${m[1]}:${m[2]}` : esc(t);
}

// מחיר פתיחה אחיד: מחיר יחיד => "X ₪" ; טווח => "החל מ-X ₪" (לעולם לא "בין X ל Y")
function priceLabel(min, max) {
  const a = Number(min), b = Number(max);
  if (!a && !b) return 'מחיר יפורסם בהמשך';
  if (!b || a === b) return `${a} ₪`;
  return `החל מ-${a} ₪`;
}

function affiliateUrl(link) {
  const l = String(link || '');
  return BRAND.affiliateBase + (l.startsWith('/') ? l : '/' + l);
}

// זמינות: מועד אזל כשאין כרטיסים (tickets===0) או אין קישור רכישה
function seanceSoldOut(s) { return Number(s.tickets) === 0 || !s.link; }
// מופע אזל לחלוטין כשכל המועדים אזלו
function showSoldOut(show) {
  const ses = show.Seances || [];
  return ses.length > 0 && ses.every(seanceSoldOut);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

/* ---- עוזרי תאריך בצד השרת (לפי אזור זמן ישראל, חסין DST) ---- */
function pad2(n) { return String(n).padStart(2, '0'); }
function ymdStr(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
function addDays(base, n) { const x = new Date(base); x.setDate(x.getDate() + n); return x; }

// "היום" לפי שעון ישראל, כתאריך מקומי לצורך חישובים
function israelToday() {
  const s = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
// השנה הנוכחית לפי שעון ישראל: הכותרות מתחלפות לבד ב-1.1 (האתר נבנה מחדש כל יום)
const CUR_YEAR = israelToday().getFullYear();

/* ---- מבנה כתובות היררכי: קטגוריה + סלאג מופע ---- */
const CATEGORY_SLUGS = {
  'הופעות': 'shows',
  'הופעות ג\'אז ובלוז': 'jazz-blues',
  'הופעות מוזיקה קלאסית': 'classical',
  'הופעות מחול ובלט': 'dance-ballet',
  'הצגות': 'plays',
  'הצגות ילדים': 'kids',
  'אופרה': 'opera',
  'סטנד אפ': 'standup',
  'קרקס': 'circus',
  'הרצאות וכיתות האמן': 'lectures',
  'סרטים': 'movies',
  'הופעות רוק': 'rock',
  'תערוכות': 'exhibitions',
  'מחזמר': 'musical',
  'קונצרטים לילדים': 'kids-concerts',
  'אטרקציות': 'attractions',
  'שעת סיפור': 'story-time',
};
function categorySlug(section) { return CATEGORY_SLUGS[section] || 'events'; }

// ניקוי שם מופע לסלאג URL: משאיר אותיות/ספרות, רווחים ומקפים -> מקף יחיד
function slugify(str) {
  return String(str || '')
    .replace(/&nbsp;|&#160;|&#x0*a0;| |﻿/gi, ' ') // רווחים לא שבירים / entities נסתרים -> רווח רגיל
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s-]/gu, '') // מסיר מרכאות, סלאשים, פיסוק ותווים מיוחדים
    .trim()
    .replace(/[\s-]+/g, '-')           // רווחים ומקפים כפולים -> מקף אחד
    .replace(/^-+|-+$/g, '');
}

// הגבלת אורך מקטע נתיב לפי בתים (מגבלת Linux/ext4 לשם תיקייה: 255 בתים;
// תו עברי ב-UTF-8 = 2 בתים). קיצוץ על גבול תו, בלי לשבור תו רב-בייטי.
function capSlugBytes(str, maxBytes) {
  if (Buffer.byteLength(str, 'utf8') <= maxBytes) return str;
  let out = '', bytes = 0;
  for (const ch of str) {
    const b = Buffer.byteLength(ch, 'utf8');
    if (bytes + b > maxBytes) break;
    out += ch; bytes += b;
  }
  return out.replace(/-+$/, '');
}

// מקצה לכל מופע נתיב תיקייה (_dir) וכתובת URL (_url) ייחודיים
function assignShowUrls(shows) {
  const used = new Set();
  const SUFFIX = 'כרטיסים-ולוח-הופעות';
  for (const s of shows) {
    const cat = categorySlug(s.section);
    const nameSlug = capSlugBytes(slugify(s.name) || String(s.id), 150);
    let rel = `${cat}/${nameSlug}-${SUFFIX}`;
    if (used.has(rel)) rel = `${cat}/${nameSlug}-${s.id}-${SUFFIX}`;
    used.add(rel);
    s._dir = rel;
    s._url = `/${rel}/`;
  }
}

/* --------------------------- טעינת הנתונים ----------------------------- */
// תיקון תווים משובשים מהפיד (אותיות קיריליות שהוחלפו במקף/מרכאות) + ניקוי רווחים
function fixText(v) {
  return typeof v === 'string' ? v.replace(/[ОШ]/g, '-') : v;
}
function fixCity(v) {
  return typeof v === 'string' ? v.replace(/[ОШ]/g, '-').replace(/\s+/g, ' ').trim() : v;
}

function normalizeShows(shows) {
  shows.forEach(show => {
    show.name = fixText(show.name);
    show.description = fixText(show.description);
    show.announce = fixText(show.announce);
    (show.Seances || []).forEach(se => {
      se.hall = fixText(se.hall);
      se.address = fixText(se.address);
      se.city = fixCity(se.city);
    });
  });
  return shows;
}

function loadShows() {
  const raw = JSON.parse(fs.readFileSync(BRAND.dataFile, 'utf8'));
  const all = Array.isArray(raw) ? raw : (raw.Shows || raw.shows || raw.data || []);
  const selected = BRAND.limit > 0 ? all.slice(0, BRAND.limit) : all;
  return normalizeShows(selected);
}

/* ------------------------------ תבנית עמוד ------------------------------ */
// גרסת נכס לפי תוכן: הדפדפן שומר את /assets ל-4 שעות, והפרמטר משתנה בכל שינוי תוכן
const ASSET_VERSIONS = {};
function assetUrl(name) {
  if (!ASSET_VERSIONS[name]) {
    const src = { 'styles.css': STYLES, 'app.js': APP_JS, 'accessibility.js': A11Y_JS, 'live.js': LIVE_JS }[name];
    ASSET_VERSIONS[name] = require('crypto').createHash('md5').update(src).digest('hex').slice(0, 8);
  }
  return `/assets/${name}?v=${ASSET_VERSIONS[name]}`;
}

/* ------------------- קישורים בין השפות (hreflang) ------------------- */
// מפת מזהה מופע → נתיב באתר השני. נמשכת בזמן הבנייה מ-<altSite>/ids.json,
// וגיבוי נשמר ב-content/alt-urls.json למקרה שאין רשת.
const ALT_CACHE = path.join(__dirname, 'content', 'alt-urls.json');
let ALT_BY_ID = {};
let ALT_PAGES = []; // [נתיב, [מזהי מופעים]] של עמודי רשימה באתר השני
const MY_PAGES = [];
let ALT_HALLS = {}; // מזהה הצגה (seance) → נתיב עמוד האולם באתר השני
const MY_HALLS = {}; // אותו דבר לעמודים שלנו, נכתב ל-ids.json
function loadAltUrls() {
  try {
    const out = require('child_process').execFileSync(process.execPath, ['-e',
      `fetch(${JSON.stringify(BRAND.altSite + '/ids.json')},{signal:AbortSignal.timeout(15000)}).then(r=>{if(!r.ok)throw new Error(r.status);return r.text()}).then(t=>process.stdout.write(t)).catch(()=>process.exit(1))`],
      { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'] });
    const j = JSON.parse(out);
    if (j && typeof j === 'object' && Object.keys(j).length > 50) {
      // האתר השני עוד לא פרס את רשימת העמודים: שומרים את זו שבגיבוי
      if (!Array.isArray(j._pages)) { try { const c = JSON.parse(fs.readFileSync(ALT_CACHE, 'utf8')); j._pages = c._pages; j._halls = c._halls; } catch (e) {} }
      ALT_BY_ID = j;
      ALT_PAGES = Array.isArray(j._pages) ? j._pages : [];
      ALT_HALLS = j._halls || {};
      fs.writeFileSync(ALT_CACHE, JSON.stringify(j, null, 0) + '\n', 'utf8');
      return 'live';
    }
  } catch (e) {}
  try { ALT_BY_ID = JSON.parse(fs.readFileSync(ALT_CACHE, 'utf8')); ALT_PAGES = Array.isArray(ALT_BY_ID._pages) ? ALT_BY_ID._pages : []; ALT_HALLS = ALT_BY_ID._halls || {}; return 'cache'; } catch (e) { return 'none'; }
}
function altUrlOf(show) { const p = ALT_BY_ID[String(show.id)]; return p ? BRAND.altSite + p : ''; }
function writeIdsMap(shows) {
  const m = {}; for (const s of shows) if (s._url) m[s.id] = s._url;
  m._pages = MY_PAGES;
  m._halls = MY_HALLS;
  fs.writeFileSync(path.join(BRAND.outDir, 'ids.json'), JSON.stringify(m), 'utf8');
}
// עמודים בלי רשימת מופעים שיש להם עמוד מקביל קבוע
const STATIC_ALT = { '/about': '/about', '/privacy': '/privacy', '/terms': '/terms', '/contact': '/contact', '/magazine/': '/magazine/', '/magazine/news/': '/magazine/news/' };
let ID_BY_PATH = null;
function pageShowIds(body) {
  if (!ID_BY_PATH) { ID_BY_PATH = new Map(); for (const s of ALL_LIVE_SHOWS) if (s._url) ID_BY_PATH.set(s._url, String(s.id)); }
  const ids = new Set();
  for (const m of body.matchAll(/href="([/][^"#?]+)"/g)) {
    let p = m[1]; try { p = decodeURI(p); } catch (e) {}
    const id = ID_BY_PATH.get(p); if (id) ids.add(id);
  }
  return [...ids];
}
// עמוד רשימה (קטגוריה, עיר, תאריך, אולם, אמן) מותאם לעמוד באתר השני שהמופעים בו הכי חופפים, ורק אם החפיפה יותר מחצי
const pageKind = p => (p.match(/^[/](venues|artist|magazine)[/]/) || [0, 'list'])[1];
function matchAltPage(ids, own) {
  const mine = new Set(ids); let best = '', score = 0, bestOther = '', scoreOther = 0;
  for (const [p, other] of ALT_PAGES) {
    let common = 0; for (const id of other) if (mine.has(String(id))) common++;
    const j = common / (mine.size + other.length - common);
    if (pageKind(p) !== pageKind(own)) { if (j > scoreOther) { scoreOther = j; bestOther = p; } }
    else if (j > score) { score = j; best = p; }
  }
  if (score > 0.5) return BRAND.altSite + best;
  return scoreOther > 0.5 && pageKind(own) === 'list' ? BRAND.altSite + bestOther : '';
}
// עמוד אולם מותאם לפי מזהי ההצגות באולם, שזהים בשני הפידים. מופע שמסתובב בכמה אולמות לא מבלבל.
function venueAlt(v) {
  const votes = {};
  for (const s of v.shows) for (const se of s.Seances || []) {
    if (!v.halls.includes(se.hall)) continue;
    MY_HALLS[se.id] = v.url;
    const p = ALT_HALLS[se.id]; if (p) votes[p] = (votes[p] || 0) + 1;
  }
  const best = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0];
  return best ? BRAND.altSite + best : '';
}
function hreflangLinks(canonical, alt) {
  if (!alt) return '';
  return `<link rel="alternate" hreflang="he" href="${esc(canonical)}">
<link rel="alternate" hreflang="ru" href="${esc(alt)}">
`;
}

function page({ title, description, canonical, head = '', body, alt = '', match = true }) {
  title = dashToComma(title);
  body = body.replace(/(<h1[^>]*>)([^<]*)(<\/h1>)/g, (m, a, b, c) => a + dashToComma(b) + c);
  const own = canonical.slice(BRAND.domain.length);
  if (!alt && match && own !== '/' && own !== '/ok') {
    if (STATIC_ALT[own]) alt = BRAND.altSite + STATIC_ALT[own];
    else {
      const ids = pageShowIds(body);
      if (ids.length) { MY_PAGES.push([own, ids]); alt = matchAltPage(ids, own); }
    }
  }
  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<!-- Google Tag Manager -->
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${BRAND.gtm}');</script>
<!-- מדידת קליקים על "הזמנת כרטיסים" (buy_click) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-SPHBFXVSJW"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-SPHBFXVSJW',{send_page_view:false});
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(!a)return;var u;try{u=new URL(a.href)}catch(x){return}if(u.hostname!=='idir.kartisim.co.il'||u.pathname.indexOf('/help')===0||u.pathname.indexOf('/bravo_heb/client')===0)return;
var card=a.closest('.card,tr,li,article');var h1=document.querySelector('h1');
var name=(card&&card.getAttribute('data-name'))||(h1&&h1.textContent.trim())||document.title;
gtag('event','buy_click',{show_name:name.slice(0,100),page_type:location.pathname==='/'?'home':location.pathname.split('/')[1]||'other',link_url:a.href.slice(0,300),transport_type:'beacon'})},true);</script>
<!-- End Google Tag Manager -->
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${hreflangLinks(canonical, alt)}<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:site_name" content="${esc(BRAND.nameHe)}">
<meta name="theme-color" content="#6d1f4b">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/assets/favicon-48.png" sizes="48x48" type="image/png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
${/og:image/.test(head) ? '' : `<meta property="og:image" content="${BRAND.domain}/assets/og-default.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
`}<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${BRAND.adsenseClient}" crossorigin="anonymous"></script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Heebo:wght@300;400;500;600;700;800&family=Assistant:wght@400;600;700&display=swap">
<link rel="stylesheet" href="${assetUrl('styles.css')}">
<script>try{var _s=JSON.parse(localStorage.getItem('idir-a11y')||'{}'),_r=document.documentElement;if(_s.font)_r.style.zoom=(1+Math.max(-2,Math.min(6,_s.font))*0.1).toFixed(2);if(_s.contrast==='high')_r.classList.add('a11y-contrast-high');if(_s.contrast==='inverted')_r.classList.add('a11y-invert');if(_s.underline)_r.classList.add('a11y-underline');if(_s.readable)_r.classList.add('a11y-readable');}catch(e){}</script>
${head}
</head>
<body>
<!-- Google Tag Manager (noscript) -->
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${BRAND.gtm}"
height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
<!-- End Google Tag Manager (noscript) -->
<a class="skip-link" href="#content">דלג לתוכן הראשי</a>
${siteHeader(alt)}
<div id="content" tabindex="-1"></div>
${body}
<script src="${assetUrl('live.js')}"></script>
${siteFooter()}
${a11yWidget()}
<script src="${assetUrl('accessibility.js')}" defer></script>
</body>
</html>`;
}

function siteHeader(alt = '') {
  return `<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/" aria-label="${esc(BRAND.nameHe)}">
      <img src="/assets/logo.svg" alt="${esc(BRAND.nameHe)}" class="site-logo" width="188" height="40">
    </a>
    <nav class="top-nav">
      <a href="/" class="nav-home">כל המופעים</a>
      <a href="/magazine/">מגזין</a>
      <a href="/רשימת-אמנים/">רשימת אמנים</a>
      <a href="${esc(alt || BRAND.altSite + '/')}" class="lang-switch" hreflang="ru" lang="ru" title="На русском">Русский</a>
    </nav>
  </div>
</header>`;
}

function siteFooter() {
  const year = new Date().getFullYear();
  return `<footer class="site-footer">
  <div class="wrap footer-grid">

    <div class="footer-col footer-about">
      <div class="foot-brand">${escText(BRAND.nameHe)} · ${escText(BRAND.nameEn)}</div>
      <p class="foot-desc">
        <strong>iDir · מדריך התרבות והבילוי</strong><br>
        ${escText(BRAND.identity)} הרשימות מתעדכנות באופן שוטף מלוחות ההופעות הרשמיים, וכל כפתור הזמנה מפנה ישירות לעמוד הרכישה המאובטח.<br><br>
        <strong>iDir · מצאו הופעות לפי תאריך:</strong> חיפוש הופעות להיום, למחר, לסוף השבוע, לחודש זה או לכל שנת ${CUR_YEAR}${CUR_YEAR < 2027 ? ' ו-2027' : ''}, לפי ז'אנר, עיר או שם האולם.<br><br>
        <strong>איך זה עובד:</strong> בוחרים מופע ומועד, משלימים את התשלום במערכת הכרטוס המאובטחת, והכרטיסים הדיגיטליים נשלחים למייל.
      </p>
    </div>

    <div class="footer-col">
      <h3 class="footer-title">אירועים ותרבות</h3>
      <ul class="footer-links">
        <li><a href="/רשימת-אמנים/">רשימת אמנים ומופעים</a></li>
        <li><a href="/shows/">הופעות מוזיקה חיות</a></li>
        <li><a href="/plays/">הצגות תיאטרון</a></li>
        <li><a href="/standup/">מופעי סטנדאפ ובידור</a></li>
        <li><a href="/kids/">הצגות ילדים ומשפחה</a></li>
        <li><a href="/classical/">מוזיקה קלאסית וקונצרטים</a></li>
      </ul>
    </div>

    <div class="footer-col">
      <h3 class="footer-title">כרטיסים לפי אזור</h3>
      <ul class="footer-links">
        <li><a href="/הופעות-בתל-אביב/">מופעים בתל אביב והמרכז</a></li>
        <li><a href="/הופעות-בירושלים/">הופעות והצגות בירושלים</a></li>
        <li><a href="/הופעות-בחיפה/">אירועי תרבות בחיפה והצפון</a></li>
        <li><a href="/הופעות-בבאר-שבע/">מופעים בבאר שבע והדרום</a></li>
        <li><a href="/הופעות-בראשון-לציון/">הופעות והצגות בראשון לציון</a></li>
        <li><a href="/הופעות-בהרצליה/">הופעות והצגות בהרצליה</a></li>
        <li><a href="/הופעות-באשדוד/">הופעות והצגות באשדוד</a></li>
        <li><a href="/venues/אולם-מנזר-אמאוס-ניקופוליס/">קונצרטים במנזר לטרון</a></li>
        <li><a href="/venues/מנזר-בית-גמל/">קונצרטים במנזר בית ג'מל</a></li>
      </ul>
    </div>

    <div class="footer-col">
      <h3 class="footer-title">אולמות מובילים</h3>
      <ul class="footer-links">
        <li><span>היכל התרבות תל אביב</span></li>
        <li><span>תיאטרון הבימה והקאמרי</span></li>
        <li><span>זאפה ומנורה מבטחים</span></li>
        <li><span>המשכן לאמנויות הבמה</span></li>
        <li><span>אמפי קיסריה</span></li>
      </ul>
    </div>

  </div>

  <div class="wrap footer-timing">
    <span class="footer-timing-label">לפי תאריך:</span>
    <a href="/הופעות-היום">הופעות היום</a>
    <a href="/הופעות-בסוף-השבוע">הופעות בסוף השבוע</a>
    <a href="/הופעות-השבוע">הופעות השבוע</a>
    <a href="/הופעות-החודש">הופעות החודש</a>
    ${todayIso() < '2027-01-01' ? '<a href="/הופעות-2026">הופעות 2026</a>' : ''}
    <a href="/הופעות-2027">הופעות 2027</a>
    ${hanukkahSeason() ? `<a href="${HANUKKAH_HUB}">הצגות חנוכה ${HK.year}</a>` : ''}
    ${todayIso() <= '2027-01-01' ? `<a href="/magazine/${encodeURI('סילבסטר-2027-איפה-חוגגים')}/">סילבסטר 2027</a>` : ''}
    ${todayIso() <= '2027-03-24' ? `<a href="/magazine/${encodeURI('הופעות-פורים-2027')}/">הופעות פורים 2027</a>` : ''}
    ${todayIso() <= '2027-04-28' ? `<a href="/magazine/${encodeURI('הופעות-פסח-2027')}/">הופעות פסח 2027</a>` : ''}
  </div>

  <div class="footer-bottom wrap">
    <div class="foot-copy">© ${year} ${escText(BRAND.nameHe)} (idir.co.il). כל הזכויות שמורות.</div>
    <div class="footer-legal-links">
      <a href="/about">אודות</a> ·
      <a href="/privacy">מדיניות פרטיות</a> ·
      <a href="/terms">תנאי שימוש</a> ·
      <a href="/magazine/שאלות-נפוצות-רכישת-כרטיסים/">שאלות נפוצות ועזרה</a> ·
      <a href="/contact">יצירת קשר</a> ·
      <a href="https://t.me/idir_israel" target="_blank" rel="noopener">טלגרם</a>
    </div>
    <div class="foot-disclaimer">רכישת כרטיסים | המידע, לוח ההופעות והכרטיסים מתעדכנים באופן שוטף.</div>
  </div>
</footer>`;
}

/* --------------------------- תוסף נגישות ------------------------------- */
function a11yWidget() {
  return `<!-- תוסף נגישות -->
<div id="a11y-widget" class="a11y-widget">
  <button id="a11y-trigger" class="a11y-btn" aria-label="פתח תפריט נגישות" aria-expanded="false">
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2c1.1 0 2 .9 2 2s-.9 2-2 2-2-.9-2-2 .9-2 2-2zm9 7h-6v13h-2v-6h-2v6H9V9H3V7h18v2z"/>
    </svg>
  </button>

  <div id="a11y-modal" class="a11y-menu" role="dialog" aria-modal="false" aria-label="תפריט נגישות" hidden>
    <div class="a11y-header">
      <h3>הצהרת וכלי נגישות</h3>
      <button id="a11y-close" class="a11y-close-btn" aria-label="סגור תפריט נגישות">&times;</button>
    </div>
    <div class="a11y-tools">
      <button class="a11y-tool" data-action="font-plus">הגדלת טקסט (+)</button>
      <button class="a11y-tool" data-action="font-minus">הקטנת טקסט (-)</button>
      <button class="a11y-tool" data-action="contrast-high" aria-pressed="false">ניגודיות גבוהה</button>
      <button class="a11y-tool" data-action="contrast-inverted" aria-pressed="false">גווני אפור / הפוך</button>
      <button class="a11y-tool" data-action="underline-links" aria-pressed="false">הדגשת קישורים</button>
      <button class="a11y-tool" data-action="readable-font" aria-pressed="false">פונט קריא</button>
      <button class="a11y-tool a11y-reset" data-action="reset">איפוס הגדרות</button>
    </div>
    <div class="a11y-footer">
      <small>אתר זה מותאם לתקן ת"י 5568 ברמת AA</small>
    </div>
  </div>
</div>`;
}

/* --------------------------- כרטיס מופע (גריד) -------------------------- */
// מועד התחלה של הופעה, "YYYY-MM-DDTHH:MM" לפי שעון ישראל. בלי שעה: סוף היום.
function seanceStart(s) {
  const m = /^(\d{2}):(\d{2})/.exec(String(s.time || ''));
  return s.date ? `${s.date}T${m ? m[1] + ':' + m[2] : '23:59'}` : '';
}
function showCard(show) {
  const cities = [...new Set((show.Seances || []).map(s => s.city).filter(Boolean))];
  const cityText = cities.slice(0, 2).join(' · ') + (cities.length > 2 ? ' ועוד' : '');
  const dates = [...new Set((show.Seances || []).map(s => s.date).filter(Boolean))];
  const halls = [...new Set((show.Seances || []).map(s => s.hall).filter(Boolean))];
  const nextDate = dates[0] || show.dateFrom;
  const sold = showSoldOut(show);
  return `<article class="card${sold ? ' is-soldout' : ''}"
    data-name="${esc(show.name)}"
    data-section="${esc(show.section)}"
    data-city="${esc(cities.join('|'))}"
    data-venue="${esc(halls.join('|'))}"
    data-date-from="${esc(show.dateFrom || dates[0] || '')}"
    data-dates="${esc(dates.join(','))}"
    data-starts="${esc((show.Seances || []).map(seanceStart).filter(Boolean).join(','))}">
    <a class="card-media" href="${esc(show._url)}" aria-label="${esc(show.name)}">
      <img loading="lazy" src="${esc(show.image)}" alt="${esc(show.name)}">
      <span class="card-badge">${escText(show.section)}</span>
    </a>
    <div class="card-body">
      <h3 class="card-title"><a href="${esc(show._url)}">${escText(show.name)}</a></h3>
      <p class="card-meta">
        <span class="ico-cal">${formatDate(nextDate)}</span>
        ${cityText ? `<span class="ico-pin">${escText(cityText)}</span>` : ''}
      </p>
      <p class="card-announce">${escText(stripTags(show.announce || show.description))}</p>
      <div class="card-foot">
        <span class="card-price">${sold ? '<span class="soldout">אזלו הכרטיסים</span>' : priceLabel(show.priceMin, show.priceMax)}</span>
        ${sold ? `<a class="btn btn-soldout" href="${esc(show._url)}">אזלו הכרטיסים</a>` : `<a class="btn btn-primary" href="${esc(show._url)}">לפרטים וכרטיסים</a>`}
      </div>
    </div>
  </article>`;
}

/* --------------------- עמודי תשתית (משפטי / אודות) --------------------- */
const STATIC_SLUGS = ['about', 'privacy', 'terms', 'contact'];

function staticPage(slug, title, metaDesc, h1, contentHtml) {
  const canonical = `${BRAND.domain}/${slug}`;
  const body = `
<article class="static">
  <div class="wrap static-inner">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <span class="current">${escText(h1)}</span></nav>
    <h1 class="static-title">${escText(h1)}</h1>
    <div class="rte static-body">${contentHtml}</div>
  </div>
</article>`;
  const html = page({ title, description: metaDesc, canonical, body });
  fs.writeFileSync(path.join(BRAND.outDir, `${slug}.html`), html, 'utf8');
}

function buildStaticPages(shows = []) {
  // ----- אודות -----
  staticPage('about',
    'אודות | איידיר כרטיסים',
    'איידיר כרטיסים, מדריך המופעים ואירועי התרבות של ישראל: מי אנחנו, מה תמצאו באתר, איך מתבצעת הרכישה דרך בראבו, וגילוי נאות.',
    'אודות איידיר כרטיסים (idir)',
    `<p class="static-lead">ברוכים הבאים ל<strong>איידיר כרטיסים</strong>. ${escText(BRAND.identity)}</p>
<p>הצוות שלנו פועל בעולם אירועי התרבות והכרטיסים למעלה מעשור (משנת 2012), ומלווה מקרוב את עולם הבמה בישראל ובחו"ל. את הניסיון וההיכרות המעמיקה עם השוק ריכזנו בפלטפורמה אחת פשוטה, ברורה ומקיפה, שנועדה לעשות סדר בלוח ההופעות ולעזור לכם לבחור את הבילוי הבא שלכם.</p>

<h2>מה אנחנו עושים ולמה הוקם האתר?</h2>
<p>מי שמחפש כרטיס להופעה או להצגה נתקל לא פעם במידע חלקי, לוחות זמנים מפוזרים וקושי להבין מה באמת מתאים לו. איידיר הוקם במטרה לתת מענה מדויק:</p>
<ul>
<li><strong>לוח הופעות ארצי ומעודכן:</strong> מאות מופעי מוזיקה, הצגות תיאטרון, מופעי סטנדאפ, בלט ואירועי ילדים באולמות ובהיכלים ברחבי הארץ.</li>
<li><strong>התאמה אישית לפי אזור וז'אנר:</strong> חיפוש נוח ומהיר לפי עיר, אולם, תאריך או סגנון אהוב.</li>
<li><strong>סקירות תוכן ומדריכים מעמיקים:</strong> הרחבות רקע עובדתיות על האמנים והיצירות, שאלות נפוצות, ו<a href="/magazine/">מדריכי מגזין</a> מעשיים לבחירת מקומות ותכנון הבילוי.</li>
<li><strong>מידע אמין ומסונכרן:</strong> שעות, תאריכים ומחירי כרטיסים שמתעדכנים ישירות ממערכת הכרטיסים הרשמית.</li>
</ul>

<h2>איך מתבצעת הרכישה?</h2>
<p>איידיר הוא מדריך עצמאי לגילוי אירועים ולתוכן תרבותי, ובראבו היא מערכת הכרטוס שמוכרת את הכרטיסים. כדי שהרכישה תהיה מאובטחת והכרטיסים שלכם יהיו תקפים, הרכישה מתבצעת ישירות מול קופת הכרטיסים הרשמית:</p>
<ul>
<li>בלחיצה על כפתור הרכישה באתר, אתם מועברים לעמוד ההזמנה המאובטח של <strong>בראבו (Bravo)</strong>, מערכת הכרטיסים הישראלית, שאיתה התחלנו לעבוד כבר ב-2013.</li>
<li>בחירת המקומות המדויקים באולם, התשלום והנפקת הכרטיסים מתבצעים ישירות במערכת המאובטחת.</li>
<li><strong>גילוי נאות ושקיפות מלאה:</strong> אנו מתוגמלים בעמלת שותפים על הזמנות המתבצעות דרך האתר. אין שום תוספת עמלה או עלות מצדנו למחיר הכרטיס.</li>
</ul>

<h2>שירות לקוחות ופניות</h2>
<ul>
<li><strong>לשאלות בנוגע להזמנה שבוצעה</strong> (שינוי מועד, ביטול, כרטיס שלא התקבל במייל או בירור מקומות): יש לפנות ישירות ל<a href="https://idir.kartisim.co.il/help" target="_blank" rel="noopener">מוקד שירות הלקוחות של בראבו</a>, המנהל את מערכת הכרטוס בפועל.</li>
<li><strong>להצעות לשיפור, תיקוני תוכן, שאלות כלליות או הצעות לשיתופי פעולה:</strong> נשמח תמיד לשמוע מכם בכתובת: <a href="mailto:contact@idir.co.il"><strong>contact@idir.co.il</strong></a>.</li>
</ul>`);

  // ----- מדיניות פרטיות -----
  staticPage('privacy',
    'מדיניות פרטיות | איידיר כרטיסים',
    'מדיניות הפרטיות של איידיר כרטיסים: איסוף מידע, שימוש בקובצי עוגיות, ומודעות Google AdSense.',
    'מדיניות פרטיות',
    `<p class="static-updated">עודכן לאחרונה: אוגוסט 2026</p>

<h2>כללי</h2>
<p>אנו באיידיר כרטיסים מכבדים את פרטיותכם. מדיניות זו מסבירה איזה מידע נאסף בעת השימוש באתר idir.co.il, כיצד נעשה בו שימוש, וכיצד מוצגות מודעות באתר.</p>

<h2>איזה מידע נאסף</h2>
<p>האתר הוא פורטל מידע ואינו דורש הרשמה. איננו אוספים פרטים אישיים מזהים ביוזמתנו. במהלך הגלישה נאסף מידע טכני אנונימי כגון סוג הדפדפן, המכשיר, כתובת IP וכתובות הדפים שנצפו, לצורכי תפעול, אבטחה ושיפור חוויית המשתמש.</p>

<h2>קובצי עוגיות (Cookies)</h2>
<p>האתר ושירותי צד שלישי הפועלים בו עושים שימוש בקובצי עוגיות. עוגיות הן קבצי טקסט קטנים הנשמרים בדפדפן ומסייעים בתפעול האתר, בשמירת העדפות (למשל הגדרות הנגישות) ובהצגת מודעות רלוונטיות. ניתן לחסום או למחוק עוגיות דרך הגדרות הדפדפן, אך הדבר עלול לפגוע בחלק מהתכונות.</p>

<h2>מודעות Google AdSense וספקי צד שלישי</h2>
<p>באתר מוצגות מודעות באמצעות שירות Google AdSense. גוגל וספקים חיצוניים משתמשים בקובצי עוגיות כדי להציג מודעות בהתאם לביקורים קודמים של המשתמש באתר זה ובאתרים אחרים. השימוש של גוגל בעוגיית הפרסום מאפשר לה ולשותפיה להציג מודעות מותאמות אישית.</p>
<p>ניתן לבטל את השימוש בעוגיות למודעות מותאמות אישית דרך <a href="https://www.google.com/settings/ads" target="_blank" rel="noopener">הגדרות המודעות של גוגל</a>. מידע נוסף על האופן שבו גוגל עושה שימוש בנתונים זמין ב<a href="https://policies.google.com/technologies/ads" target="_blank" rel="noopener">מדיניות הפרסום של גוגל</a>.</p>

<h2>קישורים לאתרים חיצוניים</h2>
<p>רכישת הכרטיסים מתבצעת באתר סליקה חיצוני ומאובטח. איננו אחראים למדיניות הפרטיות של אתרים חיצוניים, ומומלץ לעיין במדיניות הפרטיות שלהם בעת הרכישה.</p>

<h2>זכויות המשתמש</h2>
<p>באפשרותכם לנהל את העדפות העוגיות דרך הדפדפן, ולפנות אלינו בכל שאלה בנוגע לפרטיות בכתובת contact@idir.co.il.</p>

<h2>עדכונים למדיניות</h2>
<p>אנו רשאים לעדכן מדיניות זו מעת לעת. מומלץ לחזור ולעיין בעמוד זה. המשך השימוש באתר מהווה הסכמה למדיניות המעודכנת.</p>`);

  // ----- תנאי שימוש -----
  staticPage('terms',
    'תנאי שימוש | איידיר כרטיסים',
    'תנאי השימוש בפורטל איידיר כרטיסים, אחריות על מועדים ומחירים, וגילוי נאות לגבי קישורי רכישה.',
    'תנאי שימוש',
    `<p class="static-updated">עודכן לאחרונה: אוגוסט 2026</p>

<h2>כללי</h2>
<p>ברוכים הבאים לאיידיר כרטיסים. השימוש באתר idir.co.il כפוף לתנאים המפורטים להלן. עצם הגלישה והשימוש מהווים הסכמה לתנאים אלה.</p>

<h2>מהות השירות</h2>
<p>איידיר כרטיסים הוא פורטל מידע ולוח אירועים המרכז מופעים, הצגות וקונצרטים המתקיימים בישראל. האתר מציג מידע על אירועים, מועדים ומחירים, ומפנה את הגולש לרכישת כרטיסים באתר מכירות חיצוני ומאובטח.</p>

<h2>אחריות על מידע ומועדים</h2>
<p>נתוני המופעים, המועדים והמחירים מתקבלים מספק חיצוני ומתעדכנים באופן שוטף. ייתכנו שינויים, ביטולים או אי דיוקים במידע. איננו אחראים לשינויים במועדים, בהרכב האמנים או במחירים. באחריות המשתמש לוודא את הפרטים המלאים באתר המכירה בעת הרכישה.</p>

<h2>גילוי נאות וקישורי רכישה</h2>
<p>האתר כולל קישורים לרכישת כרטיסים אצל ספק חיצוני. הרכישה, התשלום, אספקת הכרטיסים והשירות ניתנים על ידי אתר המכירה, ותנאיו ומדיניותו הם החלים על העסקה. ייתכן שאיידיר כרטיסים מקבל תמורה בגין הפניות רכישה.</p>

<h2>קניין רוחני</h2>
<p>התכנים, העיצוב והמותג של האתר מוגנים בזכויות יוצרים. אין להעתיק, לשכפל או לעשות שימוש מסחרי בתכני האתר ללא אישור מראש ובכתב.</p>

<h2>שינויים בתנאים</h2>
<p>אנו רשאים לעדכן תנאים אלה מעת לעת. הנוסח המעודכן יפורסם בעמוד זה, והמשך השימוש מהווה הסכמה.</p>

<h2>יצירת קשר</h2>
<p>לשאלות בנוגע לתנאי השימוש ניתן לפנות אלינו בכתובת contact@idir.co.il.</p>`);

  // ----- אודות ויצירת קשר -----
  staticPage('contact',
    'יצירת קשר | איידיר כרטיסים',
    'דרכי יצירת קשר עם צוות איידיר כרטיסים לפניות, הצעות ובירורים.',
    'יצירת קשר',
    `<h2>אודות איידיר כרטיסים</h2>
<p>${escText(BRAND.identity)} מטרתנו להקל על הגולשים למצוא את האירוע המתאים, לצפות במועדים ובמחירים מעודכנים, ולעבור בקלות לרכישת כרטיסים באתר מכירות מאובטח.</p>
<p>הפורטל מתעדכן באופן שוטף עם מופעים חדשים ומועדים נוספים. <a href="/about">עוד עלינו ועל הדרך שבה אנחנו עובדים</a>.</p>

<h2>יצירת קשר</h2>
<p>נשמח לקבל פניות, הצעות ובירורים. ניתן ליצור עמנו קשר בדואר אלקטרוני:</p>
<p><a href="mailto:contact@idir.co.il">contact@idir.co.il</a></p>
<p>נעשה מאמץ לחזור לכל פנייה בהקדם.</p>`);
}

/* ------------------- עמודי נחיתה מבוססי עיתוי (Hub SEO) ---------------- */
const TLV = 'תל אביב-יפו';
const HUB_PAGES = [
  {
    slug: 'הופעות-היום', when: 'today',
    title: 'הופעות היום בישראל | כרטיסים להופעות והצגות היום - איידיר כרטיסים',
    desc: 'כל ההופעות, ההצגות והמופעים שמתקיימים היום בישראל במקום אחד. מועדים מעודכנים וכרטיסים לרכישה מאובטחת.',
    h1: `כרטיסים להופעות והצגות היום ${CUR_YEAR}`,
    intro: 'ריכזנו עבורכם את כל המופעים, ההצגות והקונצרטים שמתקיימים היום ברחבי הארץ. בחרו אירוע ורכשו כרטיסים בקלות.',
  },
  {
    slug: 'הופעות-בסוף-השבוע', when: 'weekend',
    title: 'הופעות בסוף השבוע הקרוב | כרטיסים לסופ"ש - איידיר כרטיסים',
    desc: 'מה עושים בסוף השבוע? כל ההופעות וההצגות לימי חמישי, שישי ושבת הקרובים, עם מועדים ומחירים מעודכנים.',
    h1: `כרטיסים להופעות והצגות בסוף השבוע ${CUR_YEAR}`,
    intro: 'כל המופעים והאירועים המתקיימים בסוף השבוע הקרוב, בימים חמישי, שישי ושבת. מצאו את הבילוי המושלם לסופ"ש.',
  },
  {
    slug: 'הופעות-השבוע', when: 'next-7',
    title: 'הופעות השבוע בישראל | לוח אירועים לשבוע הקרוב - איידיר כרטיסים',
    desc: 'לוח האירועים המלא לשבוע הקרוב: הופעות, הצגות וקונצרטים בשבעת הימים הבאים ברחבי ישראל.',
    h1: `כרטיסים להופעות והצגות השבוע ${CUR_YEAR}`,
    intro: 'כל המופעים המתקיימים בשבעת הימים הקרובים. תכננו מראש ורכשו כרטיסים לאירועים הקרובים ביותר.',
  },
  {
    slug: 'הופעות-החודש', when: 'this-month',
    title: 'הופעות החודש | כרטיסים למופעים בחודש הקרוב - איידיר כרטיסים',
    desc: 'כל ההופעות וההצגות המתקיימות בחודש הקרוב בישראל, עם מועדים מעודכנים וכרטיסים לרכישה מאובטחת.',
    h1: `כרטיסים להופעות והצגות החודש ${CUR_YEAR}`,
    intro: 'לוח המופעים המלא לשלושים הימים הקרובים. מגוון רחב של הופעות, הצגות וקונצרטים ברחבי הארץ.',
  },
  {
    slug: 'הופעות-2026', when: 'year-2026',
    title: 'הופעות 2026 בישראל | לוח מופעים, הצגות וקונצרטים 2026 - איידיר כרטיסים',
    desc: 'לוח המופעים המלא לשנת 2026: הופעות, הצגות, קונצרטים ואירועי תרבות ברחבי ישראל, מעודכן בזמן אמת.',
    h1: 'כרטיסים להופעות, הצגות וקונצרטים 2026',
    intro: 'כל המופעים, ההצגות והקונצרטים המתקיימים בשנת 2026 ברחבי ישראל. לוח אירועים מקיף שמתעדכן באופן שוטף.',
  },
  {
    slug: 'הופעות-2027', when: 'year-2027',
    title: 'הופעות 2027 בישראל | לוח מופעים, הצגות וקונצרטים 2027 - איידיר כרטיסים',
    desc: 'לוח המופעים המלא לשנת 2027: הופעות, הצגות, קונצרטים ואירועי תרבות ברחבי ישראל. הזמינו כרטיסים מראש.',
    h1: 'כרטיסים להופעות, הצגות וקונצרטים 2027',
    intro: 'כל המופעים, ההצגות והקונצרטים המתוכננים לשנת 2027 ברחבי ישראל. הקדימו והזמינו כרטיסים לאירועים הבולטים של השנה הבאה.',
  },
  {
    slug: 'הופעות-בתל-אביב-היום', when: 'today', city: TLV,
    title: 'הופעות בתל אביב היום | כרטיסים למופעים היום בתל אביב - איידיר כרטיסים',
    desc: 'כל ההופעות וההצגות שמתקיימות היום בתל אביב יפו. מועדים מעודכנים וכרטיסים לרכישה מאובטחת.',
    h1: 'הופעות ואירועים היום בתל אביב',
    intro: 'המופעים והאירועים שמתקיימים היום בתל אביב יפו. מצאו את הבילוי המושלם בעיר שלא נחה לרגע.',
  },
  {
    slug: 'הופעות-בתל-אביב-בסוף-השבוע', when: 'weekend', city: TLV,
    title: 'הופעות בתל אביב בסוף השבוע | כרטיסים לסופ"ש בתל אביב - איידיר כרטיסים',
    desc: 'כל ההופעות וההצגות בתל אביב לסוף השבוע הקרוב, לימי חמישי, שישי ושבת. מועדים וכרטיסים מעודכנים.',
    h1: 'הופעות והצגות בתל אביב בסוף השבוע',
    intro: 'כל המופעים המתקיימים בתל אביב יפו בסוף השבוע הקרוב. הבילוי המושלם לסופ"ש בעיר.',
  },
];

function breadcrumbSchema(items) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem', position: i + 1, name: it.name, item: it.url,
    })),
  };
  return `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
}

function hubEmpty() {
  return `<div class="hub-empty">
    <p>אין כרגע מופעים זמינים בקטגוריה זו. מומלץ לבדוק שוב בקרוב, או לעיין באפשרויות הבאות:</p>
    <ul class="hub-empty-links">
      <li><a href="/">כל המופעים</a></li>
      <li><a href="/הופעות-השבוע">הופעות השבוע</a></li>
      <li><a href="/הופעות-החודש">הופעות החודש</a></li>
      <li><a href="/הופעות-2027">כל מופעי 2027</a></li>
    </ul>
  </div>`;
}

function buildHubPages(shows) {
  const now = israelToday();
  const todayStr = ymdStr(now);
  const plus6 = ymdStr(addDays(now, 6));
  const plus29 = ymdStr(addDays(now, 29));
  const day = now.getDay(); // 0=ראשון .. 6=שבת
  const toThu = (day >= 4) ? -(day - 4) : (4 - day);
  const thu = addDays(now, toThu);
  const weekend = new Set([ymdStr(thu), ymdStr(addDays(thu, 1)), ymdStr(addDays(thu, 2))]);

  function matchWhen(dateStr, when) {
    switch (when) {
      case 'today': return dateStr === todayStr;
      case 'weekend': return weekend.has(dateStr);
      case 'next-7': return dateStr >= todayStr && dateStr <= plus6;
      case 'this-month': return dateStr >= todayStr && dateStr <= plus29;
      case 'year-2026': return dateStr.slice(0, 4) === '2026';
      case 'year-2027': return dateStr.slice(0, 4) === '2027';
      default: return false;
    }
  }

  const results = {};
  HUB_PAGES.forEach(cfg => {
    const matched = shows.filter(show =>
      (show.Seances || []).some(s =>
        (!cfg.city || s.city === cfg.city) && matchWhen(s.date, cfg.when)));

    const canonical = `${BRAND.domain}/${cfg.slug}`;
    const crumb = breadcrumbSchema([
      { name: 'בית', url: BRAND.domain + '/' },
      { name: cfg.h1, url: canonical },
    ]);
    const cards = matched.map(showCard).join('\n');
    // עמוד של שנה שעברה בלי מופעים: נשאר בלי 404, עם noindex וקישור לשנה הנוכחית
    const pastYear = /^year-\d{4}$/.test(cfg.when) && Number(cfg.when.slice(5)) < CUR_YEAR;
    // עמוד שנה: חלוקה לחודשים לפי המועד הראשון באותה שנה, סינון לפי סוג, "הצג עוד" בכל חודש
    const byMonth = cfg.when === 'year-2027' && matched.length ? yearMonthsBody(matched, '2027') : null;

    const body = `
<article class="hub">
  <div class="wrap">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <span class="current">${escText(cfg.h1)}</span></nav>
    <h1 class="hub-title">${escText(cfg.h1)}</h1>
    <p class="hub-intro">${escText(cfg.intro)}${byMonth ? ' הלוח מסודר לפי חודשים, מהמועד הקרוב ביותר.' : ''}</p>
    <div class="results-head">
      <span class="results-count">${matched.length} מופעים</span>
    </div>
    ${byMonth ? byMonth.html : matched.length ? `<div class="grid">\n${cards}\n</div>` : pastYear ? `<p class="hub-intro">שנת ${cfg.when.slice(5)} הסתיימה. <a href="/הופעות-${CUR_YEAR}">ללוח ההופעות של ${CUR_YEAR} ›</a></p>` : hubEmpty()}
  </div>
</article>${byMonth ? '\n' + YEAR_SCRIPT : ''}`;

    const html = page({ title: cfg.title, description: cfg.desc, canonical, head: crumb + (pastYear && !matched.length ? '\n<meta name="robots" content="noindex, follow">' : ''), body });
    fs.writeFileSync(path.join(BRAND.outDir, `${cfg.slug}.html`), html, 'utf8');
    results[cfg.slug] = matched.length;
  });
  return results;
}

/* ------------------- עמודי נחיתה סטטיים לפי עיר (City SEO) ------------- */
// עיר בפיד -> עמוד. כל התוכן מחושב מהפיד בכל בנייה (מספר אירועים, אולמות, ז'אנרים, המועד הקרוב),
// בלי טענות שאין להן מקור. name: שם לתצוגה (כתיב מלא), near: ערים סמוכות לקישוריות.
const CITY_DEFS = [
  { city: 'תל אביב-יפו', slug: 'הופעות-בתל-אביב', name: 'תל אביב יפו', near: ['רמת גן', 'גבעתיים', 'חולון', 'בת ים', 'הרצליה'] },
  { city: 'ירושלים', slug: 'הופעות-בירושלים', name: 'ירושלים', near: ['מודיעין'] },
  { city: 'חיפה', slug: 'הופעות-בחיפה', name: 'חיפה', near: ['קרית מוצקין', 'כרמיאל', 'עפולה', 'אור עקיבא'] },
  { city: 'באר שבע', slug: 'הופעות-בבאר-שבע', name: 'באר שבע', near: ['אשקלון', 'קרית גת', 'אשדוד'] },
  { city: 'הרצליה', slug: 'הופעות-בהרצליה', name: 'הרצליה', near: ['רעננה', 'רמת השרון', 'תל אביב-יפו', 'כפר סבא'] },
  { city: 'כפר סבא', slug: 'הופעות-בכפר-סבא', name: 'כפר סבא', near: ['רעננה', 'הרצליה', 'פתח תקווה', 'כפר יונה'] },
  { city: 'ראשון לציון', slug: 'הופעות-בראשון-לציון', name: 'ראשון לציון', near: ['חולון', 'נס ציונה', 'רחובות', 'בת ים'] },
  { city: 'פתח תקווה', slug: 'הופעות-בפתח-תקווה', name: 'פתח תקווה', near: ['גני תקווה', 'ראש העין', 'רמת גן', 'כפר סבא'] },
  { city: 'חולון', slug: 'הופעות-בחולון', name: 'חולון', near: ['בת ים', 'ראשון לציון', 'תל אביב-יפו'] },
  { city: 'אשדוד', slug: 'הופעות-באשדוד', name: 'אשדוד', near: ['אשקלון', 'יבנה', 'רחובות', 'קרית גת'] },
  { city: 'רחובות', slug: 'הופעות-ברחובות', name: 'רחובות', near: ['נס ציונה', 'ראשון לציון', 'יבנה', 'קיבוץ גבעת ברנר'] },
  { city: 'מודיעין', slug: 'הופעות-במודיעין', name: 'מודיעין', near: ['ירושלים', 'ראש העין'] },
  { city: 'נתניה', slug: 'הופעות-בנתניה', name: 'נתניה', near: ['כפר יונה', 'רעננה', 'הרצליה', 'אור עקיבא'] },
  { city: 'גני תקווה', slug: 'הופעות-בגני-תקווה', name: 'גני תקווה', near: ['פתח תקווה', 'רמת גן'] },
  { city: 'קרית מוצקין', slug: 'הופעות-בקריית-מוצקין', name: 'קריית מוצקין', near: ['חיפה', 'כרמיאל'] },
  { city: 'קיבוץ גבעת ברנר', slug: 'הופעות-בגבעת-ברנר', name: 'קיבוץ גבעת ברנר', near: ['רחובות', 'יבנה', 'נס ציונה'] },
  { city: 'נס ציונה', slug: 'הופעות-בנס-ציונה', name: 'נס ציונה', near: ['רחובות', 'ראשון לציון'] },
  { city: 'כרמיאל', slug: 'הופעות-בכרמיאל', name: 'כרמיאל', near: ['חיפה', 'קרית מוצקין', 'עפולה'] },
  { city: 'רעננה', slug: 'הופעות-ברעננה', name: 'רעננה', near: ['כפר סבא', 'הרצליה', 'נתניה'] },
  { city: 'אור עקיבא', slug: 'הופעות-באור-עקיבא', name: 'אור עקיבא', near: ['נתניה', 'חיפה'] },
  { city: 'רמת גן', slug: 'הופעות-ברמת-גן', name: 'רמת גן', near: ['גבעתיים', 'תל אביב-יפו', 'פתח תקווה'] },
  { city: 'יבנה', slug: 'הופעות-ביבנה', name: 'יבנה', near: ['אשדוד', 'רחובות'] },
  { city: 'גבעתיים', slug: 'הופעות-בגבעתיים', name: 'גבעתיים', near: ['רמת גן', 'תל אביב-יפו'] },
  { city: 'אשקלון', slug: 'הופעות-באשקלון', name: 'אשקלון', near: ['אשדוד', 'קרית גת', 'באר שבע'] },
  { city: 'ראש העין', slug: 'הופעות-בראש-העין', name: 'ראש העין', near: ['פתח תקווה', 'מודיעין'] },
  { city: 'קרית גת', slug: 'הופעות-בקריית-גת', name: 'קריית גת', near: ['אשקלון', 'באר שבע', 'אשדוד'] },
  { city: 'כפר יונה', slug: 'הופעות-בכפר-יונה', name: 'כפר יונה', near: ['נתניה', 'כפר סבא'] },
  { city: 'רמת השרון', slug: 'הופעות-ברמת-השרון', name: 'רמת השרון', near: ['הרצליה', 'רעננה'] },
  { city: 'עפולה', slug: 'הופעות-בעפולה', name: 'עפולה', near: ['חיפה', 'כרמיאל'] },
  { city: 'בת ים', slug: 'הופעות-בבת-ים', name: 'בת ים', near: ['חולון', 'תל אביב-יפו', 'ראשון לציון'] },
];
const CITY_MIN_SHOWS = 5;   // מתחת לסף: העמוד קיים (בלי 404), אבל noindex ומחוץ ל-sitemap
const CITY_FIRST = 5;       // כמה כרטיסים גלויים מיד; השאר נפתחים ב"הצג עוד"
const CITY_PAGES = CITY_DEFS.map(c => ({
  ...c,
  inForm: `ב${c.name}`,
  title: `הופעות והצגות ב${c.name} ${CUR_YEAR} | לוח אירועים וכרטיסים | ${BRAND.nameHe}`,
  h1: `הופעות, הצגות ואירועים ב${c.name}`,
}));
// מפת עיר -> עמוד עיר (לקישוריות פנימית מעמודי מופע)
const cityUrlByCity = {};
CITY_PAGES.forEach(c => { cityUrlByCity[c.city] = `/${c.slug}/`; });
const cityByName = Object.fromEntries(CITY_PAGES.map(c => [c.city, c]));
let CITY_INDEXED = new Set(); // עמודים מעל הסף (ל-sitemap)

// כפתור רכישה צף אחיד לעמודי ריכוז (מובייל בלבד) — גולל לרשת התוצאות
const HUB_STICKY = `<div class="mobile-cta"><a class="mobile-cta-btn" href="#results">לכל המופעים והכרטיסים ›</a></div>`;

// שם בלי מקף מפריד ("תיאטרון ירושלים - אולם שרובר" -> "תיאטרון ירושלים") ושם מופע במירכאות
const noDash = t => String(t || '').split(/\s+[-—–]\s+/)[0].trim();
const heProse = t => String(t).replace(/(^|\s)קרית(?=\s)/g, '$1קריית').replace(/תאטרון/g, 'תיאטרון').replace(/מוסיקה/g, 'מוזיקה').replace(/ראש-העין/g, 'ראש העין');
const SEC_PROSE = { 'סטנד אפ': 'סטנדאפ', 'הרצאות וכיתות האמן': 'הרצאות וכיתות אמן' };
const heTitle = t => { const n = heProse(noDash(t).replace(/&nbsp;/g, ' ')); return /^["״]/.test(n) ? n : `"${n}"`; };
// מספר + שם עצם: 1 -> "אולם אחד", אחרת "6 אולמות"
const heCount = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
// עם אות שימוש: heCountP('ב', 6, 'אולם אחד', 'אולמות') -> "ב-6 אולמות" / "באולם אחד"
const heCountP = (p, n, one, many) => (n === 1 ? p + one : `${p}-${n} ${many}`);
const todayIso = () => ymdStr(israelToday());

// עותק של מופע לעמוד של מקום אחד (אולם או עיר): רק המועדים העתידיים שם, עם התאריך, העיר והמחיר שלהם.
// בלי זה הכרטיס מציג את המועד הקרוב בארץ, גם כשהוא באולם אחר. מחזיר null כשאין שם מועד קרוב.
function showAt(show, seanceOk) {
  const t = todayIso();
  const win = (show.Seances || []).filter(x => x.date >= t && seanceOk(x))
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  if (!win.length) return null;
  const mins = win.map(x => Number(x.priceMin)).filter(n => n > 0);
  const maxs = win.map(x => Number(x.priceMax)).filter(n => n > 0);
  return { ...show, Seances: win, dateFrom: win[0].date,
    priceMin: mins.length ? Math.min(...mins) : show.priceMin,
    priceMax: maxs.length ? Math.max(...maxs) : show.priceMax };
}

// האירועים הקרובים בעיר: לפי המועד הקרוב באותה עיר
function cityShows(shows, city) {
  const t = todayIso();
  return shows
    .map(s => ({ s, next: (s.Seances || []).filter(x => x.city === city && x.date >= t).map(x => x.date).sort()[0] }))
    .filter(x => x.next && !showSoldOut(x.s))
    .sort((a, b) => a.next.localeCompare(b.next))
    .map(x => ({ show: x.s, next: x.next, at: showAt(x.s, z => z.city === city) }));
}

// אולמות: אולמות של אותו מבנה ("— אולם 1", "— אולם 2") מוצגים כשם אחד, הקישור לנפוץ שבהם
function hallSummary(list, seanceOk) {
  const halls = {};
  for (const { show } of list) for (const x of show.Seances || []) if (seanceOk(x)) halls[x.hall] = (halls[x.hall] || 0) + 1;
  const byPlace = {};
  for (const [h, k] of Object.entries(halls)) {
    const p = (byPlace[noDash(h)] = byPlace[noDash(h)] || { k: 0, top: h, topK: 0 });
    p.k += k;
    if (k > p.topK) { p.top = h; p.topK = k; }
  }
  const names = Object.keys(byPlace).sort((a, b) => byPlace[b].k - byPlace[a].k);
  const links = names.slice(0, 4).map(n => venueUrlByHall[byPlace[n].top] ? `<a href="${esc(venueUrlByHall[byPlace[n].top])}">${escText(heProse(n))}</a>` : escText(heProse(n)));
  return names.length ? ` ${heCountP('ב', names.length, 'אולם אחד', 'אולמות')}: ${links.join(', ')}${names.length > 4 ? ' ועוד' : ''}.` : '.';
}

// פסקת פתיחה מנתוני הפיד
function cityIntro(cfg, list) {
  const t = todayIso();
  const ok = x => x.city === cfg.city && x.date >= t;
  const secs = {};
  for (const { show } of list) secs[show.section] = (secs[show.section] || 0) + 1;
  const n = list.length;
  const parts = [`יש כרגע ${cfg.inForm} ${heCount(n, 'אירוע אחד', 'אירועים')}` + hallSummary(list, ok)];
  const top = Object.entries(secs).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (top.length) parts.push(`הז'אנרים בלוח: ${top.map(([sec, k]) => `<a href="/${encodeURI(categorySlug(sec))}/">${escText(SEC_PROSE[sec] || sec)}</a> (${k})`).join(', ')}.`);
  if (list[0]) parts.push(`האירוע הקרוב: <a href="${esc(list[0].show._url)}">${escText(heTitle(list[0].show.name))}</a>, ${formatDate(list[0].next)}.`);
  return parts.map(p => `<p class="hub-intro">${p}</p>`).join('\n');
}

function nearLinks(cfg) {
  const items = (cfg.near || []).map(c => cityByName[c]).filter(Boolean);
  if (!items.length) return '';
  return `<p class="landing-related">הופעות בסביבה: ${items.map(c => `<a href="/${c.slug}/">${escText(c.name)}</a>`).join(' · ')}</p>`;
}

// כל עמודי האולמות של העיר
function cityVenueLinks(cfg) {
  const items = VENUE_REGISTRY.filter(v => v.city === cfg.city).sort((a, b) => b.shows.length - a.shows.length);
  if (items.length < 2) return '';
  return `<p class="landing-related">אולמות ${escText(cfg.inForm)}: ${items.map(v => `<a href="${esc(v.url)}">${escText(dashToComma(heProse(v.label)))}</a>`).join(' · ')}</p>`;
}

// "הצג עוד": CITY_FIRST כרטיסים גלויים, השאר נפתחים ב-10
const MORE_BTN_SCRIPT = `<script>(function(){var b=document.getElementById('more-btn');if(!b)return;b.addEventListener('click',function(){var h=[].slice.call(document.querySelectorAll('#results .card.is-more'));h.slice(0,10).forEach(function(c){c.classList.remove('is-more')});var r=h.length-10;if(r<=0)b.parentNode.removeChild(b);else b.textContent='הצג עוד ('+r+')'})})();</script>`;

// עמוד שנה (הופעות 2027): קבוצות לפי חודש, שורת סוגים לסינון, ו"הצג עוד" שפותח את כל החודש
const YEAR_FIRST = 12;
const YEAR_SCRIPT = `<script>(function(){
var secs=[].slice.call(document.querySelectorAll('.y-secs .chip'));
[].forEach.call(document.querySelectorAll('.y-more'),function(b){b.addEventListener('click',function(){var g=document.getElementById(b.getAttribute('data-grid'));[].forEach.call(g.querySelectorAll('.card.is-more'),function(c){c.classList.remove('is-more')});b.parentNode.removeChild(b)})});
secs.forEach(function(ch){ch.addEventListener('click',function(){var v=ch.getAttribute('data-sec');secs.forEach(function(c){c.classList.toggle('is-active',c===ch)});
[].forEach.call(document.querySelectorAll('.y-more'),function(b){b.parentNode.removeChild(b)});
[].forEach.call(document.querySelectorAll('.y-grid'),function(g){var n=0;[].forEach.call(g.querySelectorAll('.card'),function(c){c.classList.remove('is-more');var ok=!v||c.getAttribute('data-section')===v;c.classList.toggle('hk-out',!ok);if(ok)n++});var s=g.closest('.hk-section');if(s)s.classList.toggle('hk-out',!n)});
[].forEach.call(document.querySelectorAll('.y-months a'),function(a){var s=document.querySelector(a.getAttribute('href'));a.classList.toggle('hk-out',!!(s&&s.classList.contains('hk-out')))})})});
})();</script>`;
function yearMonthsBody(matched, y) {
  const inYear = z => String(z.date).slice(0, 4) === y;
  const list = matched.map(s => {
    const win = (s.Seances || []).filter(inYear).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    return { show: s, win, next: win[0] && win[0].date };
  }).filter(x => x.next).sort((a, b) => a.next.localeCompare(b.next) || String(a.show.name).localeCompare(String(b.show.name), 'he'));
  const months = {};
  list.forEach(x => { const m = x.next.slice(5, 7); (months[m] = months[m] || []).push(x); });
  const keys = Object.keys(months).sort();
  const secCount = {};
  list.forEach(x => { if (x.show.section) secCount[x.show.section] = (secCount[x.show.section] || 0) + 1; });
  const secs = Object.keys(secCount).filter(s => secCount[s] >= 3).sort((a, b) => secCount[b] - secCount[a]);
  const mName = m => MONTHS[+m - 1];
  const nav = `<nav class="hk-days y-months" aria-label="קפיצה לחודש"><span class="hk-days-label">לפי חודש:</span>
      ${keys.map(m => `<a class="chip" href="#m-${m}">${mName(m)} (${months[m].length})</a>`).join('\n      ')}
    </nav>`;
  const secChips = secs.length > 1 ? `<div class="hk-days y-secs" role="group" aria-label="סינון לפי סוג"><span class="hk-days-label">לפי סוג:</span>
      <button type="button" class="chip is-active" data-sec="">הכל</button>
      ${secs.map(s => `<button type="button" class="chip" data-sec="${esc(s)}">${escText(s)} (${secCount[s]})</button>`).join('\n      ')}
    </div>` : '';
  const sections = keys.map(m => {
    const L = months[m], id = 'y-grid-' + m;
    // הכרטיס מציג את המועד הראשון בשנה הזו (לא מועד מוקדם יותר)
    const cardsHtml = L.map((x, i) => showCard({ ...x.show, Seances: x.win, dateFrom: x.next })
      .replace('<article class="card', `<article class="card${i < YEAR_FIRST ? '' : ' is-more'}`)).join('\n');
    const more = L.length > YEAR_FIRST
      ? `<p class="more-wrap"><button type="button" class="btn btn-primary more-btn y-more" data-grid="${id}">עוד ${L.length - YEAR_FIRST} מופעים ב${mName(m)}</button></p>` : '';
    return `<section class="hk-section y-month" id="m-${m}">
      <h2 class="section-title">${mName(m)} ${y} <span class="results-count">(${L.length})</span></h2>
      <div class="grid y-grid" id="${id}">\n${cardsHtml}\n</div>
      ${more}
    </section>`;
  }).join('\n    ');
  return { html: `${nav}\n    ${secChips}\n    ${sections}` };
}

// x.at = המופע עם המועדים של העמוד הזה בלבד (עיר, יום)
function cardsWithMore(list) {
  const cards = list.map((x, i) => {
    const c = showCard(x.at || x.show);
    return i < CITY_FIRST ? c : c.replace('<article class="card', '<article class="card is-more');
  }).join('\n');
  const more = list.length > CITY_FIRST
    ? `<p class="more-wrap"><button type="button" class="btn btn-primary more-btn" id="more-btn">הצג עוד (${list.length - CITY_FIRST})</button></p>` : '';
  return { html: `<div class="grid" id="results">\n${cards}\n</div>\n${more}`, more };
}

// שאלות נפוצות לעמודי ז'אנר ועיר: הכול מחושב מהפיד (מועדים עתידיים שלא אזלו)
// where: { inForm } לעיר, או { cat } לז'אנר. התשובות טקסט נקי, זהה לסכמה.
function hubFaq(shows, seanceOk, where) {
  const t = todayIso();
  let seances = 0, minP = Infinity; const halls = {}, dows = {}; let nShows = 0;
  for (const s of shows) {
    let any = false;
    for (const x of s.Seances || []) {
      if (x.date < t || !seanceOk(x)) continue;
      any = true;
      if (seanceSoldOut(x)) continue;
      seances++;
      const h = noDash(x.hall || ''); if (h) halls[h] = (halls[h] || 0) + 1;
      const d = ymdDow(x.date); dows[d] = (dows[d] || 0) + 1;
      if (Number(x.priceMin) > 0) minP = Math.min(minP, Number(x.priceMin));
    }
    if (any) nShows++;
  }
  if (!nShows) return [];
  const where_ = where.inForm ? where.inForm : `בקטגוריית ${where.cat}`;
  const faq = [];
  faq.push({ q: where.inForm ? `כמה הופעות והצגות יש ${where.inForm}?` : `כמה מופעים יש בקטגוריית ${where.cat}?`,
    a: `בלוח ההופעות יש כרגע ${where_} ${heCount(nShows, 'הפקה אחת', 'הפקות')} ${heCountP('ב', seances, 'מועד אחד', 'מועדים')} קרובים. הרשימה מתעדכנת אוטומטית מלוחות ההופעות הרשמיים.` });
  if (isFinite(minP)) faq.push({ q: where.inForm ? `כמה עולים כרטיסים להופעות ${where.inForm}?` : `כמה עולים כרטיסים בקטגוריית ${where.cat}?`,
    a: `לפי לוח ההופעות, המחירים ${where_} מתחילים ב-${minP} ₪. המחיר של כל מועד מופיע בעמוד המופע, והוא המחיר בקופת הכרטוס הרשמית.` });
  const hn = Object.keys(halls).sort((a, b) => halls[b] - halls[a]);
  if (hn.length) faq.push({ q: where.inForm ? `באילו אולמות מתקיימים המופעים ${where.inForm}?` : `באילו אולמות מתקיימים המופעים בקטגוריית ${where.cat}?`,
    a: hn.length === 1 ? `המופעים ${where_} מתקיימים ב${heProse(hn[0])}.`
      : `המופעים ${where_} מתקיימים ${heCountP('ב', hn.length, 'אולם אחד', 'אולמות')}. הכי הרבה מועדים יש ב${hn.slice(0, 4).map(heProse).join(', ')}${hn.length > 4 ? ' ועוד' : ''}.` });
  const bd = Object.entries(dows).sort((a, b) => b[1] - a[1])[0];
  if (bd && seances >= 3) faq.push({ q: where.inForm ? `באיזה יום בשבוע יש הכי הרבה הופעות ${where.inForm}?` : `באיזה יום בשבוע יש הכי הרבה מופעים בקטגוריית ${where.cat}?`,
    a: `ביום ${HE_DOW[bd[0]]}: ${heCount(bd[1], 'מועד אחד', 'מועדים')} מתוך ${seances} המועדים הקרובים ${where_}.` });
  faq.push({ q: 'איך מקבלים את הכרטיסים?', a: 'בוחרים מופע ומועד ולוחצים על כפתור ההזמנה, שמעביר לעמוד הרכישה המאובטח. המחירים הם המחירים בקופת הכרטוס הרשמית, והכרטיסים הדיגיטליים נשלחים למייל לאחר התשלום.' });
  return faq;
}
function buildCityPages(shows) {
  const results = {};
  CITY_INDEXED = new Set();
  CITY_PAGES.forEach(cfg => {
    const list = cityShows(shows, cfg.city);
    const indexed = list.length >= CITY_MIN_SHOWS;
    if (indexed) CITY_INDEXED.add(cfg.slug);
    // Cloudflare מגיש עמוד תיקייה עם סלאש בסוף (slug/ = 200), לכן ה-canonical עם סלאש
    const canonical = `${BRAND.domain}/${cfg.slug}/`;
    const crumb = breadcrumbSchema([
      { name: 'בית', url: BRAND.domain + '/' },
      { name: cfg.h1, url: canonical },
    ]);
    const { html: grid, more } = list.length ? cardsWithMore(list) : { html: '', more: '' };
    const desc = `הופעות והצגות ${cfg.inForm}: ${heCount(list.length, 'אירוע אחד', 'אירועים')} עם מועדים, אולמות ומחירים. כרטיסים אונליין.`;
    const kidsN = KIDS_CITY_COUNTS[kidsSlug(cfg)] || 0;
    const cf = hkFaqBlock(hubFaq(list.map(x => x.show), x => x.city === cfg.city, { inForm: cfg.inForm }), `שאלות נפוצות: הופעות ${cfg.inForm}`);

    const body = `
<article class="hub">
  <div class="wrap">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <span class="current">${escText(cfg.h1)}</span></nav>
    <h1 class="hub-title">${escText(cfg.h1)}</h1>
    ${list.length ? cityIntro(cfg, list) : ''}
    <div class="results-head">
      <span class="results-count">${heCount(list.length, 'מופע אחד', 'מופעים')}</span>
    </div>
    ${list.length ? grid : hubEmpty()}
    ${cityVenueLinks(cfg)}
    ${nearLinks(cfg)}
    ${kidsN >= KIDS_MIN_SHOWS ? `<p class="landing-related">לילדים ${escText(cfg.inForm)}: <a href="/${kidsSlug(cfg)}/">הצגות ילדים (${kidsN}) ›</a></p>` : ''}
    ${cf.html}
  </div>
</article>
${list.length ? HUB_STICKY : ''}
${more ? MORE_BTN_SCRIPT : ''}`;

    const head = crumb + cf.schema + (indexed ? '' : '\n<meta name="robots" content="noindex, follow">');
    const html = page({ title: cfg.title, description: desc, canonical, head, body });
    const dir = path.join(BRAND.outDir, cfg.slug);
    ensureDir(dir);
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
    results[cfg.slug] = list.length;
  });
  return results;
}

// בלוק בסוף עמוד מופע: עוד 5 אירועים באותה עיר + קישור לכל האירועים בעיר
function cityMoreSection(show) {
  const t = todayIso();
  const first = (show.Seances || []).filter(x => x.date >= t && cityByName[x.city]).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!first) return '';
  const cfg = cityByName[first.city];
  const list = cityShows(ALL_LIVE_SHOWS, cfg.city).filter(x => x.show !== show);
  if (!list.length) return '';
  return `<section class="wrap related city-more">
    <h2 class="section-title">עוד ${escText(cfg.inForm)}</h2>
    <div class="grid">
${list.slice(0, 5).map(x => showCard(x.at || x.show)).join('\n')}
    </div>
    ${list.length > 5 ? `<p class="hanukkah-hub-link"><a href="/${cfg.slug}/">לכל האירועים ${escText(cfg.inForm)} (${list.length}) ›</a></p>` : ''}
  </section>`;
}

/* ------------------- עמודי ילדים (Kids SEO) ------------------- */
// הצגות ילדים לפי עיר, להיום/מחר/שבת ולפעוטות. הכול מהפיד; גיל לא מנחשים (כמעט לא מופיע בפיד).
const KIDS_MIN_SHOWS = 5;
const isKidsShow = s => KIDS_SECTIONS.has(s.section);
// "לפעוטות": רק מילים מפורשות בשם או בתיאור בפיד
const TODDLER_NAME = /שעת סיפור|לקטנטנים|לפעוטות|לגיל הרך/;
const TODDLER_DESC = /לפעוטות|לקטנטנים|לגיל הרך|הגיל הרך|לתינוקות/;
const TODDLER_NEG = /לא יורש|לא תותר|אסור|אינה מתאימה|אינו מתאים|לא מתאים|לא מומלץ|כרטיס/;
const isToddlerShow = s => TODDLER_NAME.test(s.name) ||
  stripTags(s.description).split(/[.!?]+/).some(x => TODDLER_DESC.test(x) && !TODDLER_NEG.test(x));
const kidsSlug = c => c.slug.replace(/^הופעות-/, 'הצגות-ילדים-');
let KIDS_INDEXED = new Set();
let KIDS_CITY_COUNTS = {};
const ilIso = (offsetDays = 0) => { const d = israelToday(); d.setDate(d.getDate() + offsetDays); return ymdStr(d); };
const nextSaturdayIso = () => ilIso((6 - israelToday().getDay() + 7) % 7);

function kidsList(shows, seanceOk) {
  return shows.filter(s => isKidsShow(s) && !showSoldOut(s))
    .map(s => ({ show: s, next: (s.Seances || []).filter(seanceOk).map(x => x.date).sort()[0], at: showAt(s, seanceOk) }))
    .filter(x => x.next)
    .sort((a, b) => a.next.localeCompare(b.next));
}

// lead: "יש כרגע באשדוד" / "מחר יש"; noun: [יחיד, רבים]
function kidsIntro(list, lead, seanceOk, noun = ['הצגת ילדים אחת', 'הצגות ילדים'], oneDay = false) {
  let morning = 0, sat = 0, hk = 0;
  for (const { show } of list) {
    if (isHanukkahShow(show)) hk++;
    for (const x of show.Seances || []) {
      if (!seanceOk(x)) continue;
      if (String(x.time) < '13:00') morning++;
      if (new Date(x.date).getDay() === 6) sat++;
    }
  }
  const parts = [`${lead} ${heCount(list.length, noun[0], noun[1])}` + hallSummary(list, seanceOk)];
  const extra = [];
  if (morning) extra.push(`${heCount(morning, 'מועד אחד', 'מועדים')} בבוקר (עד 13:00)`);
  if (sat && !oneDay) extra.push(`${heCount(sat, 'מועד אחד', 'מועדים')} בשבת`);
  if (extra.length) parts.push(`בלוח ${extra.length === 2 ? `${extra[0]} ${heCountP('ו', sat, 'מועד אחד', 'מועדים')} בשבת` : extra[0]}.`);
  if (hk && hanukkahSeason()) parts.push(`${heCount(hk, 'הצגה אחת עולה', 'הצגות עולות')} בחנוכה, וכולן מרוכזות ב<a href="${HANUKKAH_HUB}">עמוד הצגות חנוכה ${HK.year}</a>.`);
  if (list[0]) parts.push(`ההצגה הקרובה: <a href="${esc(list[0].show._url)}">${escText(heTitle(list[0].show.name))}</a>, ${formatDate(list[0].next)}.`);
  return parts.map(p => `<p class="hub-intro">${p}</p>`).join('\n');
}

function kidsNavLinks(currentSlug) {
  const links = [
    ['הצגות-ילדים-היום', 'היום'],
    ['הצגות-ילדים-מחר', 'מחר'],
    ['הצגות-ילדים-בשבת', 'בשבת'],
    ['הצגות-לפעוטות', 'לפעוטות'],
  ].filter(([s]) => s !== currentSlug).map(([s, t]) => `<a href="/${s}/">${t}</a>`);
  const cities = CITY_PAGES.filter(c => KIDS_INDEXED.has(kidsSlug(c)) && kidsSlug(c) !== currentSlug)
    .map(c => `<a href="/${kidsSlug(c)}/">${escText(c.name)}</a>`);
  return `<p class="landing-related">הצגות ילדים: ${links.join(' · ')}</p>` +
    (cities.length ? `\n<p class="landing-related">לפי עיר: ${cities.join(' · ')}</p>` : '');
}

function writeKidsPage({ slug, title, h1, desc, intro, list, empty, indexed, extraLinks = '' }) {
  const canonical = `${BRAND.domain}/${slug}/`;
  const kidsHub = `/${encodeURI(categorySlug('הצגות ילדים'))}/`;
  const crumb = breadcrumbSchema([
    { name: 'בית', url: BRAND.domain + '/' },
    { name: 'הצגות ילדים', url: BRAND.domain + kidsHub },
    { name: h1, url: canonical },
  ]);
  const { html: grid, more } = list.length ? cardsWithMore(list) : { html: '', more: '' };
  const body = `
<article class="hub">
  <div class="wrap">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <a href="${kidsHub}">הצגות ילדים</a> <span>›</span> <span class="current">${escText(h1)}</span></nav>
    <h1 class="hub-title">${escText(h1)}</h1>
    ${intro}
    ${empty || ''}
    <div class="results-head"><span class="results-count">${heCount(list.length, 'הצגה אחת', 'הצגות')}</span></div>
    ${list.length ? grid : hubEmpty()}
    ${extraLinks}
    ${kidsNavLinks(slug)}
  </div>
</article>
${list.length ? HUB_STICKY : ''}
${more ? MORE_BTN_SCRIPT : ''}`;
  const head = crumb + (indexed ? '' : '\n<meta name="robots" content="noindex, follow">');
  const dir = path.join(BRAND.outDir, slug);
  ensureDir(dir);
  fs.writeFileSync(path.join(dir, 'index.html'), page({ title, description: desc, canonical, head, body }), 'utf8');
  if (indexed) KIDS_INDEXED.add(slug);
}

function buildKidsPages(shows) {
  KIDS_INDEXED = new Set();
  KIDS_CITY_COUNTS = {};
  const t = ilIso();
  const perCity = CITY_PAGES.map(cfg => ({ cfg, ok: x => x.city === cfg.city && x.date >= t }))
    .map(o => ({ ...o, list: kidsList(shows, o.ok) }));
  perCity.forEach(o => { KIDS_CITY_COUNTS[kidsSlug(o.cfg)] = o.list.length; if (o.list.length >= KIDS_MIN_SHOWS) KIDS_INDEXED.add(kidsSlug(o.cfg)); });

  perCity.filter(o => o.list.length).forEach(({ cfg, ok, list }) => {
    writeKidsPage({
      slug: kidsSlug(cfg),
      title: `הצגות ילדים ${cfg.inForm} ${CUR_YEAR} | כרטיסים | ${BRAND.nameHe}`,
      h1: `הצגות ילדים ומופעים לילדים ${cfg.inForm}`,
      desc: `הצגות ילדים ${cfg.inForm}: ${heCount(list.length, 'הצגה אחת', 'הצגות')} עם מועדים, אולמות ומחירים. כרטיסים אונליין.`,
      intro: kidsIntro(list, `יש כרגע ${cfg.inForm}`, ok),
      list,
      indexed: list.length >= KIDS_MIN_SHOWS,
      extraLinks: `<p class="landing-related"><a href="/${cfg.slug}/">כל ההופעות, ההצגות והאירועים ${escText(cfg.inForm)} ›</a></p>`,
    });
  });

  const upcoming = kidsList(shows, x => x.date >= t);
  const day = (slug, date, title, h1, label) => {
    const ok = x => x.date === date;
    const list = kidsList(shows, ok);
    const empty = list.length ? '' : `<p class="landing-empty">${label} אין הצגות ילדים בלוח. הנה ההצגות הקרובות.</p>`;
    writeKidsPage({
      slug, title, h1,
      desc: `${h1}: מועדים, אולמות ומחירים. כרטיסים אונליין.`,
      intro: list.length ? kidsIntro(list, `${label} יש`, ok, undefined, true) : '',
      empty,
      list: list.length ? list : upcoming.slice(0, 10),
      indexed: true,
    });
    return list.length;
  };
  const counts = {
    today: day('הצגות-ילדים-היום', t, `הצגות ילדים היום | ${BRAND.nameHe}`, 'הצגות ילדים היום', 'היום'),
    tomorrow: day('הצגות-ילדים-מחר', ilIso(1), `הצגות ילדים מחר | ${BRAND.nameHe}`, 'הצגות ילדים מחר', 'מחר'),
    saturday: day('הצגות-ילדים-בשבת', nextSaturdayIso(), `הצגות ילדים בשבת | ${BRAND.nameHe}`, 'הצגות ילדים בשבת', 'בשבת'),
  };

  const tOk = x => x.date >= t;
  const toddlers = kidsList(shows.filter(isToddlerShow), tOk);
  writeKidsPage({
    slug: 'הצגות-לפעוטות',
    title: `הצגות לפעוטות ולגיל הרך ${CUR_YEAR} | כרטיסים | ${BRAND.nameHe}`,
    h1: 'הצגות לפעוטות ולגיל הרך',
    desc: `הצגות לפעוטות ולגיל הרך: ${heCount(toddlers.length, 'הצגה אחת', 'הצגות')} עם מועדים, אולמות ומחירים.`,
    intro: toddlers.length ? kidsIntro(toddlers, 'יש כרגע', tOk, ['הצגה אחת לפעוטות', 'הצגות לפעוטות ולגיל הרך']) : '',
    list: toddlers,
    indexed: toddlers.length >= KIDS_MIN_SHOWS,
  });
  counts.toddlers = toddlers.length;
  counts.cities = perCity.filter(o => o.list.length >= KIDS_MIN_SHOWS).length;
  return counts;
}

function kidsHubLinks() {
  return kidsNavLinks('');
}

/* ------------------- עמודי חנוכה (מתעדכנים לבד כל שנה) ------------------- */
// כתובות קבועות בלי שנה (/הצגות-חנוכה/, /הצגות-חנוכה-ב<עיר>/), כדי שהדירוג יישאר לשנה הבאה.
// תאריכי החג מחושבים מהלוח העברי (כ"ה בכסלו), השנה בכותרת מתחלפת לבד אחרי היום השמיני.
// הרשימה: כל מופע שיש לו מועד בין ערב החג ליום השמיני, לפי הפיד בלבד.
const HK_SLUG = 'הצגות-חנוכה';
const HANUKKAH_HUB = `/${HK_SLUG}/`;
const HK_MIN_SHOWS = 5;
const hkCitySlug = c => c.slug.replace(/^הופעות-/, 'הצגות-חנוכה-');
const HE_DOW = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const HE_DOW_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const ymdAdd = (ymd, n) => { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ymdDow = ymd => new Date(ymd + 'T00:00:00Z').getUTCDay();
const ymdDM = ymd => `${Number(ymd.slice(8, 10))}.${Number(ymd.slice(5, 7))}`;
// "יום שישי, 4.12"
const hkDay = ymd => `יום ${HE_DOW[ymdDow(ymd)]}, ${ymdDM(ymd)}`;

// כ"ה בכסלו בשנה הלועזית y (חנוכה תמיד בין סוף נובמבר לסוף דצמבר)
function hanukkahFirstDay(y) {
  const f = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  for (let d = new Date(Date.UTC(y, 10, 15)); d < Date.UTC(y + 1, 0, 5); d.setUTCDate(d.getUTCDate() + 1)) {
    const p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value]));
    if (p.month === 'Kislev' && p.day === '25') return d.toISOString().slice(0, 10);
  }
  return null;
}
// החג הקרוב שעוד לא הסתיים: ערב החג (הנר הראשון) עד היום השמיני
function hanukkahInfo(today) {
  const y0 = Number(today.slice(0, 4));
  for (const y of [y0 - 1, y0, y0 + 1]) {
    const first = hanukkahFirstDay(y);
    if (!first) continue;
    const last = ymdAdd(first, 7);
    if (last >= today) return { year: y, eve: ymdAdd(first, -1), first, last };
  }
  return null;
}
let HK = null;            // מחושב בתחילת הבנייה (run)
const MAG_HANUKKAH_YEARS = new Set([2026]); // יש כתבת מגזין הצגות-חנוכה-<שנה>
let HK_INDEXED = new Set();
let HK_CITY_COUNTS = {};
// קישורים לחנוכה באתר: מ-75 יום לפני ערב החג ועד היום השמיני
const hanukkahSeason = () => !!HK && todayIso() >= ymdAdd(HK.eve, -75) && todayIso() <= HK.last;

function hanukkahList(shows, city) {
  const inWin = x => x.date >= HK.eve && x.date <= HK.last && (!city || x.city === city) && !seanceSoldOut(x);
  return shows.filter(s => !showSoldOut(s))
    .map(s => { const win = (s.Seances || []).filter(inWin); return { show: s, win, next: win.map(x => x.date).sort()[0] }; })
    .filter(x => x.win.length)
    // הפקות שבראבו תייג כמופעי חנוכה קודם, אחר כך לפי המועד הראשון בחג
    .sort((a, b) => (isHanukkahShow(b.show) - isHanukkahShow(a.show)) || a.next.localeCompare(b.next));
}

function hkStats(list) {
  const days = {}, cities = {};
  let seances = 0, morning = 0, minP = Infinity;
  for (const { win } of list) for (const x of win) {
    seances++;
    days[x.date] = (days[x.date] || 0) + 1;
    cities[x.city] = (cities[x.city] || 0) + 1;
    if (String(x.time) < '13:00') morning++;
    if (Number(x.priceMin) > 0) minP = Math.min(minP, Number(x.priceMin));
  }
  const kids = list.filter(x => isKidsShow(x.show));
  let kidsMin = Infinity;
  for (const { win } of kids) for (const x of win) if (Number(x.priceMin) > 0) kidsMin = Math.min(kidsMin, Number(x.priceMin));
  return { days, cities, seances, morning, minP: isFinite(minP) ? minP : 0, kids: kids.length, kidsMin: isFinite(kidsMin) ? kidsMin : 0 };
}

// כפתורי ימים: רק ימים שיש בהם מועדים
function hkDayChips(st) {
  const ds = Object.keys(st.days).sort();
  if (ds.length < 2) return '';
  const chip = d => `<button type="button" class="chip" data-day="${d}">${HE_DOW_SHORT[ymdDow(d)]} ${ymdDM(d)}${d === HK.eve ? ' ערב החג' : ''} (${st.days[d]})</button>`;
  return `<div class="hk-days" role="group" aria-label="סינון לפי יום">
      <span class="hk-days-label">לפי יום בחג:</span>
      <button type="button" class="chip is-active" data-day="">כל הימים</button>
      ${ds.map(chip).join('\n      ')}
    </div>`;
}

function hkGrid(list, id) {
  const cards = list.map((x, i) => {
    const days = [...new Set(x.win.map(z => z.date))].join(' ');
    // הכרטיס מציג את מועדי החג בלבד (לא מועד בנובמבר)
    return showCard({ ...x.show, Seances: x.win }).replace('<article class="card', `<article data-days="${days}" class="card${i < CITY_FIRST ? '' : ' is-more'}`);
  }).join('\n');
  const more = list.length > CITY_FIRST
    ? `<p class="more-wrap"><button type="button" class="btn btn-primary more-btn hk-more" data-grid="${id}">הצג עוד (${list.length - CITY_FIRST})</button></p>` : '';
  return `<div class="grid hk-grid" id="${id}">\n${cards}\n</div>\n${more}`;
}

// "הצג עוד" לכמה רשתות + סינון לפי יום (בסינון מוצגות כל ההתאמות)
const HK_SCRIPT = `<script>(function(){
var grids=[].slice.call(document.querySelectorAll('.hk-grid'));
[].slice.call(document.querySelectorAll('.hk-more')).forEach(function(b){b.addEventListener('click',function(){var g=document.getElementById(b.getAttribute('data-grid'));var h=[].slice.call(g.querySelectorAll('.card.is-more'));h.slice(0,10).forEach(function(c){c.classList.remove('is-more')});var r=h.length-10;if(r<=0)b.parentNode.removeChild(b);else b.textContent='הצג עוד ('+r+')'})});
var chips=[].slice.call(document.querySelectorAll('.hk-days .chip'));
chips.forEach(function(ch){ch.addEventListener('click',function(){var d=ch.getAttribute('data-day');chips.forEach(function(c){c.classList.toggle('is-active',c===ch)});
[].slice.call(document.querySelectorAll('.hk-more')).forEach(function(b){b.parentNode.removeChild(b)});
grids.forEach(function(g){var n=0;[].slice.call(g.querySelectorAll('.card')).forEach(function(c){c.classList.remove('is-more');var ok=!d||(' '+c.getAttribute('data-days')+' ').indexOf(' '+d+' ')>=0;c.classList.toggle('hk-out',!ok);if(ok)n++});var s=g.closest('.hk-section');if(s)s.classList.toggle('hk-out',!n)})})});
})();</script>`;

function hkFaqBlock(faq, title) {
  if (!faq.length) return { html: '', schema: '' };
  const html = `<section class="artist-faq hk-faq">
      <h2>${escText(title)}</h2>
      ${faq.map(f => `<details class="faq-item"><summary>${escText(f.q)}</summary><div class="faq-answer">${escText(f.a)}</div></details>`).join('\n      ')}
    </section>`;
  const schema = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  })}</script>`;
  return { html, schema };
}

function hkItemList(list, name) {
  if (!list.length) return '';
  return `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'ItemList', name,
    itemListElement: list.slice(0, 30).map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: BRAND.domain + encodeURI(x.show._url), name: noDash(x.show.name) })),
  })}</script>`;
}

const hkDatesSentence = () =>
  `חנוכה ${HK.year} מתחיל ב${hkDay(HK.eve)} בערב, עם הדלקת הנר הראשון, והיום השמיני של החג הוא ${hkDay(HK.last)}.`;

function hkWritePage({ slug, title, h1, desc, crumbs, bodyInner, head, indexed }) {
  const canonical = `${BRAND.domain}/${slug}/`;
  const crumb = breadcrumbSchema([{ name: 'בית', url: BRAND.domain + '/' }, ...crumbs, { name: h1, url: canonical }]);
  const nav = [`<a href="/">בית</a>`, ...crumbs.map(c => `<a href="${esc(c.url.replace(BRAND.domain, ''))}">${escText(c.name)}</a>`), `<span class="current">${escText(h1)}</span>`].join(' <span>›</span> ');
  const body = `
<article class="hub hk-page">
  <div class="wrap">
    <nav class="breadcrumb">${nav}</nav>
    <h1 class="hub-title">${escText(h1)}</h1>
${bodyInner}
  </div>
</article>
${HK_SCRIPT}`;
  const dir = path.join(BRAND.outDir, slug);
  ensureDir(dir);
  fs.writeFileSync(path.join(dir, 'index.html'), page({ title, description: desc, canonical, head: crumb + head + (indexed ? '' : '\n<meta name="robots" content="noindex, follow">'), body }), 'utf8');
  if (indexed) HK_INDEXED.add(slug);
}

function hkCityLinks(currentSlug) {
  const cities = CITY_PAGES.filter(c => HK_INDEXED.has(hkCitySlug(c)) && hkCitySlug(c) !== currentSlug)
    .map(c => `<a href="/${hkCitySlug(c)}/">${escText(c.name)} (${HK_CITY_COUNTS[hkCitySlug(c)]})</a>`);
  return cities.length ? `<p class="landing-related">הצגות חנוכה לפי עיר (מספר הפקות): ${cities.join(' · ')}</p>` : '';
}

// שמות האולמות בעיר בימי החג, לפי מספר המועדים (טקסט בלי קישורים, לשאלות הנפוצות)
function hkHallNames(list, ok) {
  const byPlace = {};
  for (const { show } of list) for (const x of show.Seances || []) if (ok(x)) { const p = noDash(x.hall); byPlace[p] = (byPlace[p] || 0) + 1; }
  return Object.keys(byPlace).sort((a, b) => byPlace[b] - byPlace[a]).map(heProse);
}

function buildHanukkahPages(shows) {
  HK_INDEXED = new Set();
  HK_CITY_COUNTS = {};
  if (!HK) return { all: 0, cities: 0 };
  const all = hanukkahList(shows);
  const st = hkStats(all);
  const kidsList_ = all.filter(x => isKidsShow(x.show));
  const restList = all.filter(x => !isKidsShow(x.show));
  const y = HK.year;
  const hkCrumb = { name: `הצגות חנוכה ${y}`, url: BRAND.domain + HANUKKAH_HUB };

  // מספרים לעמודי הערים קודם, כדי שהעמוד הראשי יקשר רק לערים מעל הסף
  const perCity = CITY_PAGES.map(cfg => ({ cfg, list: hanukkahList(shows, cfg.city) }));
  perCity.forEach(o => { HK_CITY_COUNTS[hkCitySlug(o.cfg)] = o.list.length; if (o.list.length >= HK_MIN_SHOWS) HK_INDEXED.add(hkCitySlug(o.cfg)); });

  const magUrl = `/magazine/הצגות-חנוכה-${y}/`;
  const hasMag = MAG_HANUKKAH_YEARS.has(y);
  const topCities = Object.entries(st.cities).sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([c, k]) => { const cfg = cityByName[c]; const s = cfg && hkCitySlug(cfg); return s && HK_INDEXED.has(s) ? `<a href="/${s}/">${escText(heProse(cfg.name))}</a> (${k})` : `${escText(heProse(c))} (${k})`; });

  // ---- העמוד הראשי ----
  let inner;
  const faq = [];
  if (all.length) {
    const intro = [
      hkDatesSentence(),
      `בימי החג יש בלוח ההופעות ${heCount(all.length, 'מופע אחד', 'הצגות ומופעים')} ${heCountP('ב', st.seances, 'מועד אחד', 'מועדים')}` +
        (st.kids ? `, מתוכם ${heCount(st.kids, 'הצגת ילדים אחת', 'הצגות ילדים')}.` : '.'),
      topCities.length ? `הערים עם הכי הרבה מועדים בחג (מספר מועדים): ${topCities.join(', ')}.` : '',
      st.morning ? `${heCount(st.morning, 'מועד אחד', 'מועדים')} מתחילים בבוקר, עד 13:00.` : '',
      hasMag ? `המלצות וטיפים לחג יש ב<a href="${magUrl}">מדריך הצגות חנוכה ${y}</a> במגזין.` : '',
    ].filter(Boolean);
    inner = `    ${intro.map(p => `<p class="hub-intro">${p}</p>`).join('\n    ')}
    ${hkDayChips(st)}
    ${kidsList_.length ? `<section class="hk-section">
      <h2 class="section-title">הצגות ילדים בחנוכה ${y} <span class="results-count">(${kidsList_.length})</span></h2>
      ${hkGrid(kidsList_, 'hk-kids')}
    </section>` : ''}
    ${restList.length ? `<section class="hk-section">
      <h2 class="section-title">עוד הצגות והופעות בחנוכה ${y} <span class="results-count">(${restList.length})</span></h2>
      ${hkGrid(restList, 'hk-rest')}
    </section>` : ''}
    ${hkCityLinks('')}`;
    faq.push({ q: `מתי חנוכה ${y}?`, a: hkDatesSentence() });
    faq.push({ q: `כמה הצגות ומופעים יש בחנוכה ${y}?`, a: `בלוח ההופעות יש ${heCount(all.length, 'מופע אחד', 'הצגות ומופעים')} בימי החג, ${heCountP('ב', st.seances, 'מועד אחד', 'מועדים')}${st.kids ? `. מתוכם ${heCount(st.kids, 'הצגת ילדים אחת', 'הצגות ילדים')}` : ''}. הרשימה מתעדכנת אוטומטית מלוח ההופעות.` });
    const topPlain = Object.entries(st.cities).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([c, k]) => `${heProse(cityByName[c] ? cityByName[c].name : c)} (${heCount(k, 'מועד אחד', 'מועדים')})`);
    if (topPlain.length) faq.push({ q: `באילו ערים יש הצגות חנוכה?`, a: `הערים עם הכי הרבה מועדים בחג: ${topPlain.join(', ')}. יש מופעים גם בערים נוספות.` });
    const busy = Object.entries(st.days).sort((a, b) => b[1] - a[1])[0];
    if (busy) faq.push({ q: `באיזה יום בחנוכה יש הכי הרבה הצגות?`, a: `${hkDay(busy[0])}, עם ${heCount(busy[1], 'מועד אחד', 'מועדים')}.` });
    if (st.kidsMin) faq.push({ q: `כמה עולים כרטיסים להצגות ילדים בחנוכה?`, a: `לפי לוח ההופעות, המחיר להצגות הילדים בחג מתחיל ב-${st.kidsMin} ₪. המחיר של כל מועד מופיע בעמוד ההצגה ובעמוד הרכישה.` });
    if (st.morning) faq.push({ q: `יש הצגות חנוכה בבוקר?`, a: `כן. ${heCount(st.morning, 'מועד אחד', 'מועדים')} בימי החג מתחילים עד 13:00.` });
    faq.push({ q: `איך מקבלים את הכרטיסים?`, a: `בוחרים הצגה ומועד ולוחצים על כפתור הרכישה. הרכישה מאובטחת, והכרטיסים הדיגיטליים נשלחים למייל.` });
  } else {
    // בין העונות: עדיין אין מועדים לחג הבא בלוח
    const upcoming = kidsList(shows, x => x.date >= todayIso()).slice(0, 10);
    inner = `    <p class="hub-intro">${hkDatesSentence()}</p>
    <p class="hub-intro">הצגות ומופעי החנוכה של ${y} יופיעו כאן ברגע שיעלו ללוח ההופעות. בינתיים, הצגות הילדים הקרובות:</p>
    ${upcoming.length ? `<div class="grid">\n${upcoming.map(x => showCard(x.show)).join('\n')}\n</div>` : hubEmpty()}
    <p class="landing-related"><a href="/${categorySlug('הצגות ילדים')}/">לכל הצגות הילדים ›</a></p>`;
    faq.push({ q: `מתי חנוכה ${y}?`, a: hkDatesSentence() });
  }
  const f = hkFaqBlock(faq, `שאלות נפוצות על חנוכה ${y}`);
  hkWritePage({
    slug: HK_SLUG,
    title: `הצגות חנוכה ${y} | הצגות ילדים ומופעים בחנוכה, כרטיסים | ${BRAND.nameHe}`,
    h1: `הצגות חנוכה ${y}: הצגות ילדים ומופעים לכל המשפחה`,
    desc: all.length
      ? `הצגות חנוכה ${y}: ${heCount(all.length, 'מופע אחד', 'הצגות ומופעים')} בימי החג, ${st.kids} הצגות ילדים, לפי יום ועיר. מועדים, אולמות ומחירים.`
      : `הצגות ומופעי חנוכה ${y}: תאריכי החג, ולוח ההצגות שמתעדכן כשהמופעים עולים.`,
    crumbs: [],
    bodyInner: inner + '\n    ' + f.html,
    head: '\n' + hkItemList(all, `הצגות חנוכה ${y}`) + f.schema,
    indexed: true,
  });

  // ---- עמודי ערים: נבנים לכל עיר (בלי 404 בשנה הבאה), באינדקס רק מעל הסף ----
  perCity.forEach(({ cfg, list }) => {
    const slug = hkCitySlug(cfg);
    const indexed = list.length >= HK_MIN_SHOWS;
    const cst = hkStats(list);
    const ok = x => x.city === cfg.city && x.date >= HK.eve && x.date <= HK.last;
    const kidsN = cst.kids;
    const cfaq = [];
    let cinner;
    if (list.length) {
      const intro = [
        hkDatesSentence(),
        `בימי החג יש ${cfg.inForm} ${heCount(list.length, 'מופע אחד', 'הצגות ומופעים')} ${heCountP('ב', cst.seances, 'מועד אחד', 'מועדים')}` +
          (kidsN ? `, מתוכם ${heCount(kidsN, 'הצגת ילדים אחת', 'הצגות ילדים')}.` : '.'),
        `המופעים מתקיימים` + hallSummary(list, ok),
        cst.morning ? `${heCount(cst.morning, 'מועד אחד', 'מועדים')} מתחילים בבוקר, עד 13:00.` : '',
      ].filter(Boolean);
      cinner = `    ${intro.map(p => `<p class="hub-intro">${p}</p>`).join('\n    ')}
    ${hkDayChips(cst)}
    <section class="hk-section">
      <div class="results-head"><span class="results-count">${heCount(list.length, 'מופע אחד', 'מופעים')}</span></div>
      ${hkGrid(list, 'hk-city')}
    </section>`;
      cfaq.push({ q: `אילו הצגות חנוכה יש ${cfg.inForm}?`, a: `בחנוכה ${y} יש ${cfg.inForm} ${heCount(list.length, 'מופע אחד', 'הצגות ומופעים')}. הקרובים: ${list.slice(0, 4).map(x => `${heTitle(x.show.name)} (${hkDay(x.next)})`).join(', ')}.` });
      if (cst.minP) cfaq.push({ q: `כמה עולים כרטיסים להצגות חנוכה ${cfg.inForm}?`, a: `לפי לוח ההופעות, המחיר בימי החג ${cfg.inForm} מתחיל ב-${cst.minP} ₪.` });
      const hn = hkHallNames(list, ok);
      if (hn.length) cfaq.push({ q: `באילו אולמות מתקיימות הצגות חנוכה ${cfg.inForm}?`, a: `בימי החג המופעים ${cfg.inForm} מתקיימים ${heCountP('ב', hn.length, 'אולם אחד', 'אולמות')}: ${hn.slice(0, 5).join(', ')}${hn.length > 5 ? ' ועוד' : ''}.` });
      if (cst.morning) cfaq.push({ q: `יש הצגות חנוכה בבוקר ${cfg.inForm}?`, a: `כן. ${heCount(cst.morning, 'מועד אחד', 'מועדים')} ${cfg.inForm} בימי החג מתחילים עד 13:00.` });
      else { const busy = Object.entries(cst.days).sort((a, b) => b[1] - a[1])[0]; if (busy) cfaq.push({ q: `באיזה יום בחנוכה יש הכי הרבה הצגות ${cfg.inForm}?`, a: `${hkDay(busy[0])}, עם ${heCount(busy[1], 'מועד אחד', 'מועדים')}.` }); }
    } else {
      cinner = `    <p class="hub-intro">${hkDatesSentence()}</p>
    <p class="landing-empty">עדיין אין בלוח הצגות חנוכה ${escText(cfg.inForm)}. הנה הצגות החנוכה בכל הארץ:</p>
    ${all.length ? `<div class="grid">\n${all.slice(0, 10).map(x => showCard(x.show)).join('\n')}\n</div>` : hubEmpty()}`;
    }
    const cf = hkFaqBlock(cfaq, `שאלות נפוצות: חנוכה ${cfg.inForm}`);
    const links = [
      `<p class="landing-related"><a href="${HANUKKAH_HUB}">כל הצגות חנוכה ${y} בארץ ›</a> · <a href="/${cfg.slug}/">כל האירועים ${escText(cfg.inForm)} ›</a>` +
        (KIDS_INDEXED.has(kidsSlug(cfg)) ? ` · <a href="/${kidsSlug(cfg)}/">הצגות ילדים ${escText(cfg.inForm)} ›</a>` : '') + `</p>`,
      hasMag ? `<p class="landing-related">המלצות וטיפים לחג: <a href="${magUrl}">מדריך הצגות חנוכה ${y} במגזין ›</a></p>` : '',
      (() => { const nb = (cfg.near || []).map(c => cityByName[c]).filter(c => c && HK_INDEXED.has(hkCitySlug(c)) && hkCitySlug(c) !== slug);
        return nb.length ? `<p class="landing-related">חנוכה בערים בסביבה: ${nb.map(c => `<a href="/${hkCitySlug(c)}/">${escText(c.name)}</a>`).join(' · ')}</p>` : ''; })(),
      hkCityLinks(slug),
    ].filter(Boolean).join('\n    ');
    hkWritePage({
      slug,
      title: `הצגות חנוכה ${cfg.inForm} ${y} | הצגות ילדים ומופעים | ${BRAND.nameHe}`,
      h1: `הצגות ומופעי חנוכה ${cfg.inForm}`,
      desc: list.length
        ? `הצגות חנוכה ${cfg.inForm} ${y}: ${heCount(list.length, 'מופע אחד', 'הצגות ומופעים')} בימי החג. מועדים, אולמות ומחירים.`
        : `הצגות ומופעי חנוכה ${cfg.inForm} ${y}: הלוח מתעדכן כשהמופעים עולים.`,
      crumbs: [hkCrumb],
      bodyInner: cinner + '\n    ' + links + '\n    ' + cf.html,
      head: '\n' + hkItemList(list, `הצגות חנוכה ${cfg.inForm}`) + cf.schema,
      indexed,
    });
  });
  return { all: all.length, kids: st.kids, seances: st.seances, cities: HK_INDEXED.size - 1 };
}

// ===================== עמודי ז'אנר (Genre Hubs) =====================
// עמוד ריכוז לכל סוגה תחת /[category]/index.html — קיבוץ דינמי מהפיד
/* ---- תוכן SEO ייחודי לכל עמוד ז'אנר (Direct-Response) ---- */
// מפתח: slug מתוך CATEGORY_SLUGS. כל ערך: כותרת H2, פסקת פתיחה, נקודות מודגשות, וקריאה לפעולה.
// אם אין ערך לז'אנר מסוים, לא מוצג כלום (fallback שקט, לא שובר בנייה).
const GENRE_SEO = {
  'shows': {
    h2: `הופעות חיות ואירועים חמים: הבמה של ישראל פתוחה לפניך`,
    lead: `אין תחליף לאנרגיה של קהל חי ולרגע הזה שבו האורות באולם נכבים. ריכזנו עבורכם את כל ההופעות השוות ביותר בישראל, ממופעי ענק בהיכלים ועד לבמות החיות האינטימיות ביותר.`,
    points: [
      [`מצאו הופעות לפי תאריך:`, `מצאו הופעות להיום, למחר, לסוף השבוע, לחודש הקרוב, או לכל שנת ${CUR_YEAR}${CUR_YEAR < 2027 ? ' ו-2027' : ''}, לפי ז'אנר, עיר או שם האולם.`],
      [`חוויה בלי מאמץ:`, `בחרו את האמן, סננו לפי העיר או האולם המועדף עליכם, והכרטיס הדיגיטלי מגיע למייל מיד אחרי התשלום.`],
    ],
  },
  'plays': {
    h2: `קסם התיאטרון הישראלי: מיטב ההצגות והשחקנים על במה אחת`,
    lead: `לצאת מהשגרה, לשקוע בעלילה מרתקת ולחוות את השחקנים הגדולים בישראל מקרוב. במקום לקפוץ בין אתרי קופות שונים, ריכזנו עבורכם את כל ההצגות החמות של עולם התיאטרון במקום אחד.`,
    points: [
      [`מהקלאסיקות ועד לקומדיות ודרמות בועטות:`, `רפרטואר עשיר המציג את מיטב הכישרונות באולמות ובבתי התיאטרון המובילים בישראל: התיאטרון הלאומי הבימה, הקאמרי, בית ליסין, תיאטרון אורנה פורת, תמונע וצוותא.`],
      [`רכישה ישירה:`, `בחירת מקומות במפת האולם, תשלום מאובטח וכרטיסים דיגיטליים שנשלחים למייל.`],
    ],
    cta: `גללו למטה, בחרו את ההצגה הבאה שלכם והזמינו כרטיסים.`,
  },
  'kids': {
    h2: `יוצרים זיכרונות עם הילדים: מיטב ההצגות ומופעי הילדים בישראל במקום אחד`,
    lead: `מחפשים את הבילוי המשפחתי המושלם לחופשה הקרובה או לשבת בבוקר? במקום לשבור את הראש בחיפושים, ריכזנו עבורכם את כל מה שהילדים (וגם אתם) באמת אוהבים לראות, קרוב לבית ובלי להתאמץ.`,
    points: [
      [`מגיבורי הילדים ועד לקלאסיקות העל-זמניות:`, `הפקות ענק לחגים כמו חנוכה וסוכות, וספרי הילדות שקמים לתחייה על הבמה: סינדרלה, פינוקיו, אליסה בארץ הפלאות, טרזן, רובינזון קרוזו, בן המלך והעני, הלב ובגדי המלך החדשים. כל זאת לצד ההצגות האהובות כמו "הבית של יעל" ומופעי כוכבים כמו מיקי ו"הקרנבל של יובל".`],
      [`רכישה ישירה:`, `בחירת מקומות במפת האולם, תשלום מאובטח וכרטיסים דיגיטליים שנשלחים למייל.`],
    ],
    cta: `גללו למטה, בחרו את ההצגה הבאה שלכם והזמינו כרטיסים לכל המשפחה.`,
  },
  'classical': {
    h2: `חוויה של צליל, רגש והרמוניה: מיטב הקונצרטים והמוזיקה הקלאסית בישראל`,
    lead: `לחובבי המוזיקה שמחפשים את השילוב המושלם בין וירטואוזיות לאקוסטיקה מופלאה. אנחנו מרכזים עבורכם את מיטב הקונצרטים, הרסיטלים והתזמורות, כדי שתוכלו ליהנות מהיצירות הגדולות ביותר מבלי להשקיע מאמץ בחיפוש כרטיסים.`,
    points: [
      [`מבאך, דרך מוצרט ועד בטהובן:`, `ביצועים חיים ליצירות המופת של כל הזמנים: תזמורות פילהרמוניות, הרכבים קאמריים, סולנים מהארץ ומחו"ל וקונצרטים קסומים באווירה מיוחדת.`],
      [`רכישה ישירה:`, `בחירת מקומות במפת האולם, תשלום מאובטח וכרטיסים דיגיטליים שנשלחים למייל.`],
    ],
    cta: `גללו למטה, בחרו את הקונצרט הבא שלכם והזמינו כרטיסים.`,
  },
  'jazz-blues': {
    h2: `מקצב, נשמה ובלו נוטס: מיטב מופעי הג'אז והבלוז בישראל`,
    lead: `לחובבי האלתור החופשי, הסווינג הלוהט וזעקת הבלוז החודרת. במקום לשבור את הראש בחיפושים אחרי הליין-אפ המושלם, ריכזנו עבורכם את כל הקסם, מהמועדונים האינטימיים והאפלוליים ועד לבמות הפסטיבלים הגדולות, כדי שתוכלו לתת לנפש שלכם את הגרוב המדויק.`,
    points: [
      [`ממועדוני ניו אורלינס ושיקגו ועד לשדרות בפריז:`, `רפרטואר עשיר שמחזיר לחיים את אגדות המוזיקה. ממחוות ענק לדיוות כמו אלה פיצג'רלד ונינה סימון, דרך מופעי ביג בנד וסווינג של שנות ה-30, ג'אז צועני וירטואוזי ועד לשיקגו בלוז שורשי מחוספס ומקצבים קובניים של הבואנה ויסטה.`],
      [`רכישה ישירה:`, `בחירת מקומות במפת האולם, תשלום מאובטח וכרטיסים דיגיטליים שנשלחים למייל.`],
    ],
    cta: `גללו למטה, בחרו את ההופעה הבאה שלכם והזמינו כרטיסים.`,
  },
  'standup': {
    h2: `ערב שישאיר אתכם עם כאב בטן מרוב צחוק: כל מופעי הסטנדאפ בישראל`,
    lead: `צריכים בריחה מהשגרה? ריכזנו את הקומיקאים הכי מצחיקים בארץ לערב אחד שכולו בידור, מסטנדאפ פוליטי ועד הומור אבסורדי וערבי אימפרוב. אתם באים לצחוק, אנחנו דואגים לכל השאר.`,
    points: [
      [`מצאו הופעה בשניות:`, `הופעות להיום, למחר, לסוף השבוע או לכל שנת ${CUR_YEAR}${CUR_YEAR < 2027 ? ' ו-2027' : ''}, לפי ז'אנר, עיר או אולם. הכל במקום אחד, בלי לרוץ בין אתרים.`],
      [`רכישה ישירה:`, `רכישה מאובטחת בעמוד ההזמנה הרשמי, עם בחירת מקומות במפת האולם.`],
      [`כדאי להזמין מוקדם:`, `אם יש לכם מועד מועדף, בהזמנה מוקדמת יש יותר מקומות לבחור מהם.`],
    ],
    cta: `גללו למטה, בחרו את המופע שלכם והזמינו כרטיסים.`,
  },
  'dance-ballet': {
    h2: 'עולם המחול והבלט: הופעות קסומות, כרטיסים רשמיים',
    lead: 'המחזה המרהיב הבא עולה על הבמה, ואתה חייב להיות שם. ב-iDir ריכזנו עבורך את מיטב הופעות המחול, הבלט הקלאסי, הפלמנקו והיצירות העכשוויות המובילות בישראל.',
    points: [['הפקות ענק מכל העולם:', 'מסינדרלה ואגם הברבורים ועד בכורות עולמיות ופסטיבלים בינלאומיים.'], ['רכישה ישירה:', 'בחירת מקומות במפת האולם, תשלום מאובטח וכרטיסים דיגיטליים שנשלחים למייל.']],
    cta: 'גללו למטה, בחרו את המופע שלכם והזמינו כרטיסים.',
  },
  'musical': {
    h2: `קסם הבמה והשואו הענק: מחזות הזמר הגדולים בישראל`,
    lead: `בין אם הלב שלכם פועם בקצב של ברודוויי או מתרגש מהפקות ענק של הווסט אנד בלונדון, כבר לא צריך לטוס רחוק. אספנו עבורכם את מיטב מחזות הזמר וההפקות המוזיקליות הנוצצות ביותר בארץ, כי כשהמסך עולה והתזמורת מתחילה לנגן, הקסם קורה כאן ועכשיו.`,
    points: [
      [`מיצירות מופת עולמיות ועד קלאסיקות ישראליות:`, `הפקות ענק עוצרות נשימה כמו "קברט", "סיפור הפרברים", "היומן" ו"כנר על הגג", לצד הלהיטים של התיאטרון המקומי, מ"קזבלן" ו"החבדניקים" ועד לסיפורי החיים המרגשים של שושנה דמארי ועופרה חזה.`],
      [`רכישה ישירה:`, `בחירת מקומות במפת האולם, תשלום מאובטח וכרטיסים דיגיטליים שנשלחים למייל.`],
    ],
    cta: `גללו למטה, בחרו את המחזמר הבא שלכם והזמינו כרטיסים.`,
  },
  'opera': {
    h2: `ערב של קלאסיקה ועוצמה קולית: מיטב מופעי האופרה בישראל במקום אחד`,
    lead: `אין תחליף לעוצמה של קול אנושי חי על הבמה, לתפאורה המושקעת ולרגש ששוטף את האולם. ריכזנו עבורכם את הפקות האופרה הגדולות, קונצרטים קוליים ורסיטלים של מיטב הסולנים והתזמורות מהארץ ומהעולם.`,
    points: [
      [`יצירות מופת והפקות ענק:`, `מ"לה טרוויאטה" ו"קוולריה רוסטיקנה", דרך אריות מפורסמות ועד נשפי אופרה חגיגיים לאור נרות.`],
      [`רכישה ישירה:`, `בחירת מקומות במפת האולם, תשלום מאובטח וכרטיסים דיגיטליים שנשלחים למייל.`],
    ],
    cta: `גללו למטה, בחרו את המופע שלכם והזמינו כרטיסים.`,
  },
  'rock': {
    h2: 'הופעות רוק: הווליום עולה, האנרגיה מתפוצצת',
    lead: 'גיטרות, בס שמרעיד את החזה, וקהל ששר כל מילה. מיטב הופעות הרוק בישראל, מקומיות ובינלאומיות.',
    points: [['מכל הגלים:', 'רוק ישראלי קלאסי, אינדי, מטאל וטריביוטים ללהקות אגדיות.'], ['קל ומאובטח:', 'בחר הופעה, בחר מקום, והזמנה מאובטחת בעמוד ההזמנה הרשמי.']],
    cta: 'ההופעות הגדולות אוזלות מהר. בחר את ההופעה ותפוס מקום.',
  },
  'lectures': {
    h2: 'הרצאות וכיתות אמן: ללמוד, להתרגש, להעשיר',
    lead: 'שעה במחיצת מי שבאמת יודע, עם תובנות שנשארות איתך הרבה אחרי. מיטב ההרצאות וכיתות האמן בישראל.',
    points: [['ממגוון תחומים:', 'תרבות, מדע, אמנות, היסטוריה ומפגשים עם יוצרים מובילים.'], ['קל ומהיר:', 'בחר מפגש, בחר מקום, והזמנה מאובטחת בעמוד ההזמנה הרשמי.']],
    cta: 'המפגשים האינטימיים מתמלאים מהר. בחר את ההרצאה ותפוס מקום.',
  },
  'exhibitions': {
    h2: 'תערוכות: אמנות וחוויה שמדברות אליך',
    lead: 'יצירות שגורמות לעצור, להסתכל, ולחשוב. ריכזנו את התערוכות והחוויות המובילות בישראל.',
    points: [['ממגוון עולמות:', 'אמנות עכשווית, תערוכות חווייתיות ומיצגים לכל המשפחה.'], ['קל ומאובטח:', 'בחר תאריך, הזמן כרטיסים, והזמנה מאובטחת בעמוד ההזמנה הרשמי.']],
    cta: 'לתערוכות המבוקשות כדאי להקדים. בחר את החוויה ותפוס מקום.',
  },
  'kids-concerts': {
    h2: 'קונצרטים לילדים: המפגש הראשון עם מוזיקה חיה',
    lead: 'עיניים נוצצות, אוזניים קשובות, וילדים שמגלים בפעם הראשונה את הקסם של תזמורת חיה. ריכזנו את מיטב הקונצרטים לילדים.',
    points: [['מותאם לגיל:', 'קונצרטים אינטראקטיביים, סיפור ומוזיקה, וחוויות לכל המשפחה.'], ['רכישה ישירה:', 'בחירת מקומות במפת האולם, תשלום מאובטח וכרטיסים דיגיטליים שנשלחים למייל.']],
    cta: 'בחרו את הקונצרט והזמינו כרטיסים לכל המשפחה.',
  },
  'story-time': {
    h2: 'שעת סיפור: רגע קסום לקטנטנים',
    lead: 'סיפור שמתעורר לחיים, דמויות אהובות, וקהל קטן עם עיניים גדולות. ריכזנו את מיטב מופעי שעת הסיפור לגיל הרך.',
    points: [['מותאם לקטנטנים:', 'מופעים אינטראקטיביים, שירים ותנועה בסביבה חמה ובטוחה.'], ['רכישה ישירה:', 'בחירת מקומות במפת האולם, תשלום מאובטח וכרטיסים דיגיטליים שנשלחים למייל.']],
    cta: 'המופעים הקטנים מתמלאים מהר. בחר את שעת הסיפור ותפוס מקום.',
  },
  'circus': {
    h2: 'קרקס: להטוטים, מעוף, וקהל שעוצר נשימה',
    lead: 'אקרובטים באוויר, צבע, ומופע שגורם לכל המשפחה לפעור פה. ריכזנו את מיטב מופעי הקרקס בישראל.',
    points: [['לכל המשפחה:', 'קרקס עכשווי, מופעי אוויר וחוויות ראווה מסביב לעולם.'], ['רכישה ישירה:', 'בחירת מקומות במפת האולם, תשלום מאובטח וכרטיסים דיגיטליים שנשלחים למייל.']],
    cta: 'בחרו את המופע והזמינו כרטיסים לכל המשפחה.',
  },
  'attractions': {
    h2: 'אטרקציות: חוויות שיוצאות מהשגרה',
    lead: 'יום שלם של כיף, חוויות שלא תשכח, ורגעים שמצטלמים מעצמם. ריכזנו את מיטב האטרקציות והחוויות בישראל.',
    points: [['לכל הגילים:', 'חוויות משפחתיות, אטרקציות עונתיות ואירועים ייחודיים.'], ['קל ומאובטח:', 'בחר תאריך, הזמן כרטיסים, והזמנה מאובטחת בעמוד ההזמנה הרשמי.']],
    cta: 'לאטרקציות המבוקשות כדאי להקדים. בחר את החוויה ותפוס מקום.',
  },
  'movies': {
    h2: 'סרטים ומופעי מסך: הקולנוע בגדול',
    lead: 'המסך הגדול, האווירה, והרגע שהאורות כבים. ריכזנו את ההקרנות והמופעים המיוחדים על המסך בישראל.',
    points: [['ממגוון סוגות:', 'הקרנות מיוחדות, בכורות ואירועי מסך ייחודיים.'], ['קל ומהיר:', 'בחר הקרנה, בחר מקום, והזמנה מאובטחת בעמוד ההזמנה הרשמי.']],
    cta: 'להקרנות המיוחדות כדאי להקדים. בחר את הסרט ותפוס מקום.',
  },
};

// כרגע מפעילים את בלוק ה-SEO רק בז'אנרים שברשימה. להוסיף slug כדי לפרסם עוד ז'אנר.
const GENRE_SEO_ENABLED = new Set(['dance-ballet', 'standup', 'shows', 'opera', 'classical', 'kids', 'plays', 'jazz-blues', 'musical']);
function genreSeoBlock(slug) {
  if (!GENRE_SEO_ENABLED.has(slug)) return ''; // ז'אנר שעדיין לא הופעל
  const c = GENRE_SEO[slug];
  if (!c) return ''; // fallback שקט: אין תוכן ייחודי -> לא מציגים כלום
  const points = (c.points || []).map(p =>
    `<p><strong>${escText(p[0])}</strong> ${escText(p[1])}</p>`).join('\n      ');
  const cta = c.cta ? `\n      <p class="genre-seo-cta">${escText(c.cta)}</p>` : '';
  return `<div class="genre-seo">
      <h2>${escText(c.h2)}</h2>
      <p>${escText(c.lead)}</p>
      ${points}${cta}
    </div>`;
}

let GENRE_PAGES = []; // { slug, url, section, count }
function buildGenrePages(shows) {
  const bySlug = {};
  shows.forEach(s => {
    if (!s.section) return;
    const slug = categorySlug(s.section);
    (bySlug[slug] = bySlug[slug] || { list: [], sections: {} });
    bySlug[slug].list.push(s);
    bySlug[slug].sections[s.section] = (bySlug[slug].sections[s.section] || 0) + 1;
  });
  GENRE_PAGES = [];
  const results = {};
  Object.keys(bySlug).forEach(slug => {
    const { list, sections } = bySlug[slug];
    if (!list.length) return;
    const section = Object.keys(sections).sort((a, b) => sections[b] - sections[a])[0];
    const url = `/${slug}/`;
    const canonical = BRAND.domain + url;
    const h1 = `${section}: כרטיסים ומופעים בישראל`;
    const title = `${section}: כרטיסים ומופעים ${CUR_YEAR} | איידיר כרטיסים`;
    const gf = hkFaqBlock(hubFaq(list, () => true, { cat: SEC_PROSE[section] || section }), `שאלות נפוצות: ${SEC_PROSE[section] || section}`);
    const desc = `כל המופעים מסוג ${section} המתקיימים בישראל במקום אחד. מועדים, אולמות, מחירים וכרטיסים לרכישה מאובטחת.`;
    const aiLede = `בעמוד זה מרוכזים ${list.length} מופעים מסוג ${section} המתקיימים בישראל, כולל מועדים, אולמות ומחירים. ניתן להזמין כרטיסים לכל המופעים ישירות מהעמוד.`;
    const cards = list.map(showCard).join('\n');
    const crumb = breadcrumbSchema([
      { name: 'בית', url: BRAND.domain + '/' },
      { name: section, url: canonical },
    ]);
    const collection = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: h1, url: canonical, description: desc };
    const body = `
<article class="hub">
  <div class="wrap">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <span class="current">${escText(section)}</span></nav>
    <h1 class="hub-title">${escText(h1)}</h1>
    ${genreSeoBlock(slug)}
    ${genreGuidesBlock(slug, list, sections)}
    <p class="show-lead">${escText(aiLede)}</p>
    <div class="results-head"><span class="results-count">${list.length} מופעים</span></div>
    <div class="grid" id="results">\n${cards}\n</div>
    ${slug === 'kids' ? kidsHubLinks() : ''}
    ${gf.html}
  </div>
</article>
${HUB_STICKY}`;
    const html = page({
      title, description: desc, canonical,
      head: crumb + `\n<script type="application/ld+json">${JSON.stringify(collection)}</script>` + gf.schema,
      body,
    });
    const dir = path.join(BRAND.outDir, slug);
    ensureDir(dir);
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
    results[slug] = list.length;
    GENRE_PAGES.push({ slug, url, section, count: list.length });
  });
  return GENRE_PAGES.length;
}

/* ---------------------- אינדקס אמנים (Artists Hub) -------------------- */
// מסננים רק שמות "נקיים" שנראים כמו אמן/הרכב, כדי למנוע עמודים דלים/רעש
const ARTIST_DESC_MARKERS = ['מארח', 'מארחת', 'עם ', 'רקוויאם', 'לאור הנרות', 'מציג',
  'מציגה', 'לכבוד', 'טריביוט', 'מחווה', 'הרצאה', 'סדנה', 'סדנת', 'פסטיבל', 'הצגת',
  'המופע', 'קונצרט', 'בישראל', 'תוכנית', 'ערב', 'סיפור', 'סדרת'];

function isCleanArtist(name) {
  const n = (name || '').trim();
  if (!n) return false;
  if (/[|\-–—:,]/.test(n)) return false;   // מפרידים / פיסוק
  if (/[A-Za-z]/.test(n)) return false;    // לועזית
  if (/[0-9]/.test(n)) return false;       // מספרים
  if (n.split(/\s+/).length > 4) return false;
  return !ARTIST_DESC_MARKERS.some(d => n.includes(d));
}

function buildArtistsIndex(shows) {
  const artistShows = shows
    .filter(s => isCleanArtist(s.name))
    .sort((a, b) => a.name.localeCompare(b.name, 'he'));

  const slug = 'רשימת-אמנים';
  const canonical = `${BRAND.domain}/${slug}/`;
  const crumb = breadcrumbSchema([
    { name: 'בית', url: BRAND.domain + '/' },
    { name: 'אינדקס אמנים ומופעים', url: canonical },
  ]);

  const cards = artistShows.map(showCard).join('\n');
  const quickList = artistShows.map(s =>
    `<li><a href="${esc(artistUrlByName[s.name] || s._url)}">${escText(s.name)} הופעות</a></li>`).join('');

  const body = `
<article class="hub">
  <div class="wrap">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <span class="current">אינדקס אמנים ומופעים</span></nav>
    <h1 class="hub-title">אינדקס אמנים ומופעים לשנת ${CUR_YEAR}</h1>
    <p class="hub-intro">ריכזנו עבורכם את האמנים והמופעים המובילים המתקיימים בישראל. בחרו אמן, צפו במועדים, בערים ובמחירים, ורכשו כרטיסים בקלות במקום אחד.</p>
    <div class="results-head"><span class="results-count">${artistShows.length} אמנים ומופעים</span></div>
    <div class="grid">
${cards}
</div>
    <section class="artist-list-section">
      <h2>רשימת האמנים לפי סדר אלפביתי</h2>
      <ul class="artist-list">${quickList}</ul>
    </section>
  </div>
</article>`;

  const html = page({
    title: 'רשימת אמנים ומופעים מובילים בישראל | איידיר כרטיסים',
    description: 'רשימת האמנים והמופעים המובילים בישראל. מצאו את האמן האהוב עליכם, צפו במועדים ובמחירים ורכשו כרטיסים בקלות.',
    canonical,
    head: crumb,
    body,
  });

  const dir = path.join(BRAND.outDir, slug);
  ensureDir(dir);
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
  return artistShows.length;
}

/* ============ Evergreen: עמודי אמנים ואולמות קבועים + קישוריות ============ */
let ARTIST_REGISTRY = [];   // { name, slug, url, shows }
let VENUE_REGISTRY = [];    // { hall, slug, url, shows, city, address }
const artistUrlByName = {}; // name -> /artist/slug/
const venueUrlByHall = {};  // hall -> /venues/slug/

// אולמות של אותו תיאטרון שמוצגים בעמוד אחד, בכתובת של האולם הראשי (main)
const VENUE_GROUPS = [
  { main: 'תיאטרון צוותא תל אביב - צוותא 2', halls: ['תיאטרון צוותא תל אביב - צוותא 2', 'תיאטרון צוותא תל אביב - אולם לולה - צוותא 1'],
    name: 'תיאטרון צוותא תל אביב', title: 'צוותא תל אביב: לוח הופעות והצגות, צוותא 1 וצוותא 2',
    intro: 'בעמוד הזה מופיעים המופעים בשני האולמות של צוותא: צוותא 1 (אולם לולה) וצוותא 2. בכל מופע כדאי לבדוק בטבלת המועדים באיזה אולם הוא מתקיים.' },
];

// מקצה מרשמי אמנים ואולמות (לפני buildShow, כדי לאפשר קישוריות פנימית)
function assignHubs(shows) {
  // אמנים: לפי שמות "נקיים"
  const byArtist = {};
  shows.forEach(s => { if (isCleanArtist(s.name)) (byArtist[s.name] = byArtist[s.name] || []).push(s); });
  const aUsed = new Set();
  ARTIST_REGISTRY = Object.keys(byArtist).sort((a, b) => a.localeCompare(b, 'he')).map(name => {
    let slug = capSlugBytes(slugify(name) || 'artist', 150);
    if (aUsed.has(slug)) slug += '-' + byArtist[name][0].id;
    aUsed.add(slug);
    const url = `/artist/${slug}/`;
    artistUrlByName[name] = url;
    return { name, slug, url, shows: byArtist[name] };
  });

  // אולמות: כל אולם עם 2+ מופעים (למניעת עמודים דלים)
  const byHall = {};
  shows.forEach(s => [...new Set((s.Seances || []).map(z => z.hall).filter(Boolean))]
    .forEach(h => (byHall[h] = byHall[h] || []).push(s)));
  VENUE_GROUPS.forEach(g => {
    const all = [...new Set(g.halls.flatMap(h => byHall[h] || []))];
    g.halls.forEach(h => delete byHall[h]);
    if (all.length) byHall[g.main] = all;
  });
  const vUsed = new Set();
  VENUE_REGISTRY = Object.keys(byHall).filter(h => byHall[h].length >= 2)
    .sort((a, b) => a.localeCompare(b, 'he')).map(hall => {
      let slug = capSlugBytes(slugify(hall) || 'venue', 150);
      if (vUsed.has(slug)) slug += '-' + byHall[hall][0].id;
      vUsed.add(slug);
      const url = `/venues/${slug}/`;
      const group = VENUE_GROUPS.find(g => g.main === hall) || null;
      const halls = group ? group.halls : [hall];
      halls.forEach(h => { venueUrlByHall[h] = url; });
      // כתובת/עיר מייצגת מתוך מועד באולם זה
      let city = '', address = '';
      for (const s of byHall[hall]) {
        const se = (s.Seances || []).find(z => halls.includes(z.hall));
        if (se) { city = se.city || city; address = se.address || address; if (city) break; }
      }
      return { hall, halls, group, label: group ? group.name : hall, slug, url, shows: byHall[hall], city, address };
    });
}

// "ל" + שם: "המאהבת" -> "למאהבת"
const toL = n => (/^ה\S/.test(n) ? "ל" + n.slice(1) : "ל" + n);
// פרטי עמוד אמן מתוך הפיד בלבד (תאריך, יום, שעה, אולם, עיר, מחיר) — בלי טקסט שאין לו מקור
function artistDetails(a) {
  const clean = a.name.replace(/\s+בהופעה$/, '').trim() || a.name;
  const todayIso = new Date().toISOString().slice(0, 10);
  const ses = [];
  a.shows.forEach(s => (s.Seances || []).forEach(z => {
    if (z && z.date && z.date >= todayIso) ses.push({ ...z, _show: s });
  }));
  ses.sort((x, y) => (x.date + (x.time || '')).localeCompare(y.date + (y.time || '')));
  const year = ses.length ? ses[0].date.slice(0, 4) : '';
  if (!ses.length) return { clean, year, lead: '', faqHtml: '', faqSchema: null };
  // בלי מקפים מפרידים (שמות אולמות בפיד: "מוזיאון ... - אולם רקאנטי"), ובלי עיר כפולה
  const noDash = t => String(t || '').replace(/\s+[-–—]\s+/g, ', ').replace(/[–—]/g, ' ').replace(/\s{2,}/g, ' ').trim();
  const where = z => {
    const hall = noDash(z.hall), city = noDash(z.city).replace(/האיזורית/g, 'האזורית'); // תיקון כתיב (Scribens)
    return [hall, city && !hall.includes(city) ? city : ''].filter(Boolean).join(', ');
  };
  const when = z => `ביום ${formatDate(z.date)}${z.time ? ` בשעה ${formatTime(z.time)}` : ''}`;
  const first = ses[0];
  const cities = [...new Set(ses.map(z => z.city).filter(Boolean))];
  const mins = ses.map(z => Number(z.priceMin)).filter(n => n > 0);
  const maxs = ses.map(z => Number(z.priceMax)).filter(n => n > 0);
  const pMin = mins.length ? Math.min(...mins) : 0;
  const pMax = maxs.length ? Math.max(...maxs) : 0;
  const priceTxt = pMin ? priceLabel(pMin, pMax) : '';

  const leadParts = [];
  const nextTxt = `${when(first)}${where(first) ? ` ב${where(first)}` : ''}`;
  leadParts.push(ses.length === 1
    ? `${clean}: ההופעה הקרובה היא ${nextTxt}.`
    : `${clean}: ${ses.length} הופעות קרובות${cities.length > 1 ? ` ב-${cities.length} ערים` : ''}. ההופעה הקרובה היא ${nextTxt}.`);
  if (priceTxt) leadParts.push(`מחיר כרטיס: ${priceTxt}.`);
  leadParts.push(`בעמוד הזה מרוכזות כל ההופעות, ומכל הופעה אפשר לעבור ישירות לרכישת כרטיסים.`);
  const lead = leadParts.join(' ');

  const faq = [];
  faq.push({ q: `מתי ההופעה הקרובה של ${clean}?`, a: `ההופעה הקרובה היא ${nextTxt}.` });
  if (ses.length > 1) {
    const list = ses.slice(0, 8).map(z => `${formatDate(z.date)}${where(z) ? `, ${where(z)}` : ''}`).join('; ');
    faq.push({ q: `אילו הופעות של ${clean} יש בקרוב?`, a: `${list}${ses.length > 8 ? '; ועוד הופעות ברשימה בעמוד' : ''}.` });
  } else if (where(first)) {
    faq.push({ q: `היכן מתקיימת ההופעה הקרובה של ${clean}?`, a: `ב${where(first)}.` });
  }
  if (priceTxt) faq.push({ q: `כמה עולה כרטיס ${toL(clean)}?`, a: `מחיר כרטיס: ${priceTxt}. המחיר הסופי והמקומות הפנויים מוצגים בעמוד הרכישה.` });
  faq.push({ q: `איך קונים כרטיסים ${toL(clean)}?`,
    a: `בוחרים הופעה ברשימה בעמוד הזה ולוחצים על כפתור הרכישה. הרכישה מאובטחת, והכרטיסים הדיגיטליים נשלחים למייל.` });

  const faqHtml = `<section class="artist-faq">
      <h2>שאלות נפוצות על ההופעות של ${escText(clean)}</h2>
      ${faq.map(f => `<details class="faq-item"><summary>${escText(f.q)}</summary><div class="faq-answer">${escText(f.a)}</div></details>`).join('\n      ')}
    </section>`;
  const faqSchema = {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
  return { clean, year, lead, faqHtml, faqSchema };
}

function buildArtistPages() {
  ARTIST_REGISTRY.forEach(a => {
    const canonical = `${BRAND.domain}${a.url}`;
    const det = artistDetails(a);
    const kw = `${det.clean} הופעות${det.year ? ' ' + det.year : ''}`;
    const image = (a.shows.find(s => s.image) || {}).image || '';
    const cards = a.shows.map(showCard).join('\n');
    const crumb = breadcrumbSchema([
      { name: 'בית', url: BRAND.domain + '/' },
      { name: 'אמנים', url: BRAND.domain + '/רשימת-אמנים/' },
      { name: a.name, url: canonical },
    ]);
    const profile = {
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      mainEntity: {
        '@type': 'MusicGroup',
        name: a.name,
        url: canonical,
        image: image || undefined,
      },
    };
    const empty = `<div class="hub-empty">
      <p>אין כרגע מופעים קרובים של ${escText(a.name)}. האמן צפוי לחזור בקרוב, כדאי לשוב ולבדוק.</p>
      <ul class="hub-empty-links"><li><a href="/">כל המופעים</a></li><li><a href="/רשימת-אמנים/">כל האמנים</a></li></ul>
    </div>`;
    const body = `
<article class="hub">
  <div class="wrap">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <a href="/רשימת-אמנים/">אמנים</a> <span>›</span> <span class="current">${escText(a.name)}</span></nav>
    <h1 class="hub-title">${escText(kw)}: כרטיסים ולוח הופעות</h1>
    ${det.lead ? `<p class="show-lead">${escText(det.lead)}</p>` : ''}
    <p class="hub-intro">כל ההופעות והמופעים הקרובים של ${escText(det.clean)} בישראל. תאריכים, ערים ומחירים מעודכנים, ורכישת כרטיסים מאובטחת במקום אחד.</p>
    <div class="results-head"><span class="results-count">${a.shows.length} מופעים</span></div>
    ${a.shows.length ? `<div class="grid">\n${cards}\n</div>` : empty}
    ${det.faqHtml}
  </div>
</article>`;
    const html = page({
      title: `${kw}: כרטיסים ולוח הופעות | איידיר כרטיסים`,
      description: det.lead ? clipDesc(det.lead) : `כל ההופעות של ${det.clean} בישראל. תאריכים, מחירים וכרטיסים לרכישה מאובטחת.`,
      canonical,
      head: crumb + `\n<script type="application/ld+json">${JSON.stringify(profile)}</script>` + (det.faqSchema ? `\n<script type="application/ld+json">${JSON.stringify(det.faqSchema)}</script>` : '') + (image ? `\n<meta property="og:image" content="${esc(image)}">` : ''),
      body,
    });
    const dir = path.join(BRAND.outDir, 'artist', a.slug);
    ensureDir(dir);
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
  });
  return ARTIST_REGISTRY.length;
}

function buildVenuePages() {
  VENUE_REGISTRY.forEach(v => {
    const canonical = `${BRAND.domain}${v.url}`;
    // רק המועדים באולם הזה, לפי סדר התאריכים כאן
    const list = v.shows.map(s => showAt(s, z => v.halls.includes(z.hall))).filter(Boolean)
      .sort((a, b) => a.dateFrom.localeCompare(b.dateFrom));
    const cards = list.map(showCard).join('\n');
    const nextUp = list.find(s => !showSoldOut(s));
    const crumb = breadcrumbSchema([
      { name: 'בית', url: BRAND.domain + '/' },
      { name: v.label, url: canonical },
    ]);
    const placeSchema = {
      '@context': 'https://schema.org',
      '@type': 'Place',
      name: v.label,
      url: canonical,
      address: {
        '@type': 'PostalAddress',
        streetAddress: v.address || v.label,
        addressLocality: v.city || undefined,
        addressCountry: 'IL',
      },
    };
    const loc = [v.address, v.city].filter(Boolean).join(', ');
    const aiLede = `${list.length === 1 ? 'בעמוד זה מופיע האירוע הקרוב' : list.length ? `בעמוד זה מרוכזים ${list.length} המופעים והאירועים הקרובים` : 'בעמוד זה יופיעו המופעים הקרובים'} ב${v.label}${v.city ? `, ${v.city}` : ''}, כולל מועדים, מחירים וכרטיסים. ניתן להזמין כרטיסים לכל האירועים ישירות מהעמוד.`;
    const body = `
<article class="hub">
  <div class="wrap">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <span>אולמות</span> <span>›</span> <span class="current">${escText(v.label)}</span></nav>
    <h1 class="hub-title">${escText(v.label)}</h1>
    <p class="show-lead">${escText(aiLede)}</p>
    <p class="genre-guides">לפני שבוחרים מקום: <a href="/magazine/מדריך-אולמות-הופעות-איפה-כדאי-לשבת/">מדריך האולמות, איפה כדאי לשבת ›</a></p>
    <p class="hub-intro">לוח המופעים והאירועים הקרובים ב${escText(v.label)}${loc ? ' · ' + escText(loc) : ''}. מועדים, מחירים וכרטיסים מעודכנים בזמן אמת.</p>
    ${v.group ? `<p class="hub-intro">${escText(v.group.intro)}</p>` : ''}
    ${nextUp ? `<p class="hub-intro">האירוע הקרוב: <a href="${esc(nextUp._url)}">${escText(heTitle(nextUp.name))}</a>, ${formatDate(nextUp.dateFrom)}.</p>` : ''}
    <div class="results-head"><span class="results-count">${heCount(list.length, 'מופע אחד', 'מופעים')}</span></div>
    ${list.length ? `<div class="grid" id="results">\n${cards}\n</div>` : hubEmpty()}
  </div>
</article>
${list.length ? HUB_STICKY : ''}`;
    const html = page({
      title: v.group ? `${v.group.title} | איידיר` : `${v.label} לוח מופעים וכרטיסים | איידיר כרטיסים`,
      description: clipDesc(list.length
        ? `${v.label}${v.city ? ', ' + v.city : ''}: ${list.length === 1 ? 'מופע אחד קרוב' : list.length + ' מופעים קרובים'}, ביניהם ${list.slice(0, 3).map(s => s.name).join(', ')}. מועדים, מחירים וכרטיסים.`
        : `לוח המופעים ב${v.label}${v.city ? ', ' + v.city : ''}: מועדים, מחירים וכרטיסים למופעים הקרובים.`),
      canonical,
      head: crumb + `\n<script type="application/ld+json">${JSON.stringify(placeSchema)}</script>`,
      body,
      alt: venueAlt(v),
      match: false,
    });
    const dir = path.join(BRAND.outDir, 'venues', v.slug);
    ensureDir(dir);
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
  });
  return VENUE_REGISTRY.length;
}

/* ==================================================================== */
/* ========= מגזין תרבות ובילויים — מערכת תוכן עצמאית ומבודדת ========= */
/* ==== שכבה חדשה לצד אתר הכרטיסים; אינה נוגעת בלוגיקה/עמודים קיימים ==== */
/* ==================================================================== */
let MAGAZINE_ARTICLES = [];
let NEWS_ARTICLES = [];
// העשרות תוכן מאושרות (content-agent) — שכבה אדיטיבית: id -> {paragraph, faq, sources}
let ENRICHMENTS = {};
function loadEnrichments() {
  try { ENRICHMENTS = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'enrichments', 'idir.json'), 'utf8')); }
  catch (e) { ENRICHMENTS = {}; }
}
// החלפת טקסט הפיד של בראבו בנוסח שלנו, כשהמקור משובש: about = פסקאות במקום description, announce = שורת הפתיחה
// תמונות שבראבו מחק אחרי סוף המופע (404). עותק שמור אצלנו ב-assets/
const IMAGE_OVERRIDES = { '87489': '/assets/celtic-throne-mystery-of-ireland.jpg' };
// כותרת לפי מה שמחפשים בגוגל, ותיאור עם המועד, האולם והמחיר מהפיד
const SHOW_SEO = {
  '87863': { title: y => `דני סנדרסון הופעות ${y}: מופע להקה, מועדים וכרטיסים`, linkText: 'דני סנדרסון, מופע להקה' },
};
// מופעים עם שירים של אותו יוצר: קישור לעמוד ההופעה שלו, כל עוד היא בפיד
const SHOW_CROSS_LINKS = { '87638': '87863', '88027': '87863' };
function crossLinkBlock(show) {
  const to = SHOW_CROSS_LINKS[String(show.id)];
  const s = to && ALL_LIVE_SHOWS.find(x => String(x.id) === to && !showSoldOut(x));
  return s ? `<p class="show-guide">גם בלוח: <a href="${esc(s._url)}">${escText(SHOW_SEO[to].linkText)} ›</a></p>` : '';
}
function applyFeedOverrides(shows) {
  shows.forEach(show => {
    if (IMAGE_OVERRIDES[String(show.id)]) show.image = BRAND.domain + IMAGE_OVERRIDES[String(show.id)];
    const e = ENRICHMENTS[String(show.id)];
    if (typeof show.announce === 'string') show.announce = show.announce.replace(/ בקופת בראבו/g, '');
    if (!e) return;
    if (Array.isArray(e.about) && e.about.length) show.description = e.about.map(p => `<p>${escText(p)}</p>`).join('\n');
    if (typeof e.announce === 'string' && e.announce.trim()) show.announce = e.announce.trim();
  });
  return shows;
}
// מקטע ההרחבה בעמוד המופע — מוצג רק אם קיים אישור לאותו id (אחרת מחזיר ריק)
function enrichmentSection(show) {
  const e = ENRICHMENTS[String(show.id)];
  if (!e || !e.paragraph) return '';
  const faq = (e.faq || []).filter(f => f && f.q && f.a);
  const faqHtml = faq.length ? faq.map(f =>
    `<details class="faq-item"><summary>${escText(f.q)}</summary><div class="faq-answer">${escText(f.a)}</div></details>`).join('\n') : '';
  const faqSchema = faq.length ? {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  } : null;
  return `
  <section class="wrap show-enrichment">
    <h2>עוד על ${escText(show.name)}</h2>
    <p class="show-enrichment-lead">${escText(e.paragraph)}</p>
    ${faqHtml}
    ${faqSchema ? `<script type="application/ld+json">${JSON.stringify(faqSchema)}</script>` : ''}
  </section>`;
}
let LANDING_PAGES = [];
let LANDING_REDIRECTS = [];
const MERGED_LANDING_REDIRECTS = [{ from: 'הופעות-זמרים-היום-הערב', to: 'הופעות-מוזיקה-היום' }];
let MAGAZINE_REDIRECTS = []; // { from: oldSlug, to: newSlug } — להפניית 301 מכתבות שהשם שלהן שונה

// פענוח frontmatter (--- key: value ---) מקובץ Markdown
function parseFrontmatter(raw) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
  if (!m) return { meta: {}, body: raw };
  const meta = {};
  m[1].split(/\r?\n/).forEach(line => {
    const i = line.indexOf(':');
    if (i > -1) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  });
  return { meta, body: m[2] };
}

// ממיר תת־קבוצה של Markdown ל-HTML (כותרות, פסקאות, רשימות, קישורים, תמונות, הדגשה)
function mdToHtml(md) {
  const e = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = s => e(s)
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" loading="lazy">')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return md.trim().split(/\r?\n\r?\n+/).map(b => {
    b = b.trim();
    if (/^### /.test(b)) return `<h3>${inline(b.slice(4))}</h3>`;
    if (/^## /.test(b)) return `<h2>${inline(b.slice(3))}</h2>`;
    if (/^# /.test(b)) return `<h2>${inline(b.slice(2))}</h2>`;
    if (/^> /.test(b)) return `<blockquote>${inline(b.replace(/^> ?/gm, ''))}</blockquote>`;
    if (/^([-*]) /.test(b)) return `<ul>${b.split(/\r?\n/).map(li => `<li>${inline(li.replace(/^[-*] /, ''))}</li>`).join('')}</ul>`;
    if (/^!\[[^\]]*\]\([^)]+\)$/.test(b)) return `<figure>${inline(b)}</figure>`;
    return `<p>${inline(b)}</p>`;
  }).join('\n');
}

// טעינת כתבות ידניות מ-content/magazine/*.md
// בלוק "בקרוב בלוח" לכתבות נצחיות: מתעדכן בכל בנייה מהפיד, כך שהכתבה לא מתיישנת.
// frontmatter: related: section=הופעות מחול ובלט,מחזמר; name=נרות|מחווה; desc=קומדיה; folder=purim
//              more: /dance-ballet/   (קישור לכל המופעים בנושא)
function parseRelated(str) {
  if (!str) return null;
  const r = {};
  str.split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) r[p.slice(0, i).trim()] = p.slice(i + 1).trim(); });
  r.secs = r.section ? r.section.split(',').map(x => x.trim()) : null;
  r.nameRe = r.name ? new RegExp(r.name) : null;
  r.descRe = r.desc ? new RegExp(r.desc) : null;
  return r;
}
// האם מופע שייך לנושא של כתבה (בלי בדיקת תאריכים)
function relatedMatch(r, s) {
  const inSec = r.secs && r.secs.includes(s.section), inName = r.nameRe && r.nameRe.test(s.name);
  if ((r.secs || r.nameRe) && !inSec && !inName) return false;
  if (r.descRe && !r.descRe.test(s.name + ' ' + stripTags(s.description || ''))) return false;
  if (r.folder && !(s.filters || []).some(f => f && f.folder === r.folder)) return false;
  return true;
}

/* מדריכי המגזין (content/magazine/*.md) לקישורים פנימיים: עמוד מופע, עמוד קטגוריה, "עוד במגזין".
   נטען לפני בניית עמודי המופעים. ids = המופעים בנושא, genres = ספירה לפי קטגוריה. */
let GUIDES = [];
function guideSlug(meta, f) { return meta.slug || slugify(meta.title || f.replace(/\.md$/, '')); }
function loadGuides(shows) {
  const dir = path.join(__dirname, 'content', 'magazine');
  if (!fs.existsSync(dir)) return 0;
  GUIDES = fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => {
    const { meta } = parseFrontmatter(fs.readFileSync(path.join(dir, f), 'utf8'));
    const slug = guideSlug(meta, f);
    const r = parseRelated(meta.related);
    const ids = new Set(), genres = {};
    if (r && (r.secs || r.nameRe || r.descRe || r.folder)) shows.forEach(s => { if (relatedMatch(r, s)) { ids.add(String(s.id)); const g = categorySlug(s.section); genres[g] = (genres[g] || 0) + 1; } });
    return { slug, url: '/magazine/' + slug + '/', title: meta.title || slug, date: meta.date || '', image: meta.image || '', r, ids, genres };
  }).filter(g => g.slug !== SERIES_HUB);
  return GUIDES.length;
}
// בעמוד מופע: עד 2 מדריכים שהמופע בנושא שלהם, הממוקד ביותר קודם
function showGuidesBlock(show) {
  const g = GUIDES.filter(x => x.ids.has(String(show.id))).sort((a, b) => a.ids.size - b.ids.size).slice(0, 2);
  return g.map(x => '<p class="show-guide">📖 מדריך המגזין: <a href="' + esc(x.url) + '">' + escText(x.title) + ' ›</a></p>').join('');
}
// בעמוד קטגוריה: מדריכים עם 2 מופעים לפחות מהקטגוריה (או שהקטגוריה מוגדרת בהם), עד 4
const GENRE_EXTRA_GUIDES = {
  kids: [{ url: '/magazine/הצגות-ילדים-המדריך-המלא/', title: 'הצגות ילדים: המדריך המלא' }],
};
function genreGuidesBlock(slug, list, sections) {
  const ids = new Set(list.map(s => String(s.id)));
  const g = GUIDES.map(x => ({ x, n: [...x.ids].filter(i => ids.has(i)).length, own: !!(x.r && x.r.secs && x.r.secs.some(sec => sections[sec])) }))
    .filter(o => o.own || (o.n >= 2 && o.n / o.x.ids.size >= 0.25)).sort((a, b) => (b.own - a.own) || (b.n - a.n)).slice(0, 4).map(o => o.x);
  const all = [...(GENRE_EXTRA_GUIDES[slug] || []), ...g];
  if (!all.length) return '';
  return '<p class="genre-guides">כדאי לקרוא לפני שבוחרים: ' + all.map(x => '<a href="' + esc(x.url) + '">' + escText(x.title) + '</a>').join(' · ') + '</p>';
}
// בסוף כתבה: 3 כתבות מאותו תחום (חפיפה בקטגוריות), ואם חסר, החדשות ביותר
function moreGuidesBlock(slug) {
  const me = GUIDES.find(x => x.slug === slug);
  if (!me) return '';
  const score = o => Object.keys(me.genres).reduce((n, k) => n + Math.min(me.genres[k], o.genres[k] || 0), 0);
  const first = GUIDES.filter(x => x.slug === BEGINNER_FOR[slug]);
  const rest = GUIDES.filter(x => x.slug !== slug && x.r && !first.includes(x) && !(isBeginner(slug) && isBeginner(x.slug))).map(x => ({ x, sc: score(x) }))
    .sort((a, b) => (b.sc - a.sc) || String(b.x.date).localeCompare(String(a.x.date))).map(o => o.x);
  const picks = [...first, ...rest].slice(0, 3);
  if (!picks.length) return '';
  return '<h2>עוד במגזין</h2><ul class="mag-more">' + picks.map(x => '<li><a href="' + esc(x.url) + '">' + escText(x.title) + '</a></li>').join('') + '</ul>';
}

// סדרת "עולם התרבות למתחילים": תיבה בסוף כל כתבה בסדרה, וקבוצה משלה בעמוד המגזין
const BEGINNER_SERIES = [
  { slug: 'גאז-למתחילים', name: "ג'אז למתחילים", text: 'ביג בנד, טריו, לטיני ובלוז: מה ההבדל ואיך בוחרים' },
  { slug: 'אופרה-למתחילים', name: 'אופרה למתחילים', text: 'מה ששואלים לפני הפעם הראשונה' },
  { slug: 'מוזיקה-קלאסית-למתחילים', name: 'מוזיקה קלאסית למתחילים', text: 'איך בוחרים את הקונצרט הראשון' },
  { slug: 'מחול-למתחילים', name: 'מחול למתחילים', text: 'בלט, טנגו, פלמנקו ומחול עכשווי' },
  { slug: 'תיאטרון-למתחילים', name: 'תיאטרון למתחילים', text: 'סוגי ההצגות ואיך בוחרים הצגה ראשונה' },
  { slug: 'איך-בוחרים-מחזמר', name: 'מחזות זמר', text: 'קלאסיקה מברודווי או מחזמר ישראלי: איך בוחרים' },
];
const SERIES_HUB = 'עולם-התרבות-למתחילים'; // העמוד המרכזי של הסדרה (content/magazine)
// כתבות אחרות באותו תחום: המדריך למתחילים מופיע ראשון ב"עוד במגזין"
const BEGINNER_FOR = {
  'מוזיקה-לטינית-וטנגו': 'גאז-למתחילים', 'מופעי-מחווה-איך-בוחרים': 'גאז-למתחילים', 'קונצרטים-לאור-נרות-מה-זה': 'גאז-למתחילים', 'סילבסטר-2027-איפה-חוגגים': 'גאז-למתחילים',
  'רסיטלים-ופסטיבלי-פסנתר': 'מוזיקה-קלאסית-למתחילים', 'מוזיקה-עתיקה-ובארוק': 'מוזיקה-קלאסית-למתחילים', 'גיל-שוחט-מארח': 'מוזיקה-קלאסית-למתחילים',
  'אופרה-אופרטה-או-מחזמר': 'אופרה-למתחילים', 'מוזיקה-איטלקית-וצרפתית': 'אופרה-למתחילים',
  'קומדיות-בתיאטרון': 'תיאטרון-למתחילים', 'דרמות-בתיאטרון': 'תיאטרון-למתחילים', 'תיאטרון-רפרטוארי-והפקה-עצמאית': 'תיאטרון-למתחילים', 'תיאטרון-הבימה-מדריך': 'תיאטרון-למתחילים', 'תיאטרון-הקאמרי-מדריך': 'תיאטרון-למתחילים',
  'בלט-לילדים': 'מחול-למתחילים', 'בלט-קלאסי-מודרני-ועכשווי': 'מחול-למתחילים',
};
const isBeginner = slug => BEGINNER_SERIES.some(b => b.slug === slug);
function beginnerSeriesBlock(slug) {
  if (!isBeginner(slug)) return '';
  const others = BEGINNER_SERIES.filter(b => b.slug !== slug && GUIDES.some(g => g.slug === b.slug));
  if (!others.length) return '';
  return '<aside class="mag-series"><h2>עולם התרבות למתחילים</h2><p>עוד מדריכים בסדרה:</p><div class="mag-series-row">'
    + others.map(b => '<a href="/magazine/' + esc(b.slug) + '/"><strong>' + escText(b.name) + '</strong><span>' + escText(b.text) + '</span></a>').join('') + '</div><p class="mag-series-all"><a href="/magazine/' + SERIES_HUB + '/">לעמוד הסדרה ›</a></p></aside>';
}
// בעמוד המרכזי ([[סדרת-מתחילים]]): כרטיס לכל מדריך, עם התמונה של הכתבה עצמה
function beginnerHubCards() {
  return '<div class="mag-grid mag-hub-grid">' + BEGINNER_SERIES.map(b => ({ b, g: GUIDES.find(g => g.slug === b.slug) })).filter(x => x.g).map(({ b, g }) => '<article class="mag-card"><a class="mag-card-media" href="' + esc(g.url) + '">' + (g.image ? '<img loading="lazy" src="' + esc(g.image) + '" alt="' + esc(b.name) + '">' : '') + '</a><div class="mag-card-body"><h3 class="mag-card-title"><a href="' + esc(g.url) + '">' + escText(b.name) + '</a></h3><p class="mag-card-desc">' + escText(b.text) + '</p><a class="mag-card-link" href="' + esc(g.url) + '">למדריך ›</a></div></article>').join('') + '</div>';
}

// תיבת בחירה בכתבת הג'אז ([[בחירת-ג'אז]] בקובץ ה-md). השיוך לסגנון נבדק ידנית מול תיאור המופע בפיד.
// מוצגים עד 2 מופעים קרובים לכל סגנון (בעוד 3 ימים ומעלה, עם כרטיסים). מופע שהסתיים יורד לבד.
const JAZZ_CHOOSER = [
  { want: 'אנרגיה גדולה והרבה נגנים על הבמה', style: 'ביג בנד', ids: ['87405', '88051', '87200'] },
  { want: 'ערב אינטימי שבו שומעים כל כלי', style: 'טריו', ids: ['86719'] },
  { want: 'קצב שמזיז את הגוף', style: "ג'אז לטיני", ids: ['88046', '86993'] },
  { want: 'קול שמעביר רגש', style: 'בלוז', ids: ['87933', '86692', '88202', '87576'] },
];
const PLAYS_CHOOSER = [
  { want: 'לצחוק בלי הפסקה', style: 'קומדיה ופארסה', ids: ['86325', '85946', '87853'] },
  { want: 'סיפור שיישאר איתכם', style: 'דרמה', ids: ['86309', '84896', '85642'] },
  { want: 'לצחוק וגם לחשוב', style: 'סאטירה', ids: ['87381', '86185', '88129'] },
  { want: 'להכיר מחזאי גדול', style: 'קלאסיקה של התיאטרון', ids: ['82307', '85404'] }, // טנסי ויליאמס, חנוך לוין
];
const jazzChooserBlock = shows => chooserBlock(shows, JAZZ_CHOOSER, "איזו הופעת ג'אז מתאימה לכם?", '<a href="/jazz-blues/">לכל הופעות הג\'אז והבלוז בלוח</a>');
const playsChooserBlock = shows => chooserBlock(shows, PLAYS_CHOOSER, 'איזו הצגה מתאימה לכם?', '<a href="/plays/">לכל ההצגות בלוח</a>');
function chooserBlock(shows, chooser, title, allLink) {
  const from = ymdStr(addDays(israelToday(), 10)); // מקדמים רק מועדים בעוד 10 ימים ומעלה
  const clean = x => String(x || '').replace(/(\d)\s*[—–]\s*(\d)/g, '$1/$2').replace(/(20\d\d)-(20\d\d)/g, '$1/$2').replace(/\s+[—–-]\s+|\s*[—–]\s*/g, ', ');
  const rows = chooser.map(c => {
    const hits = c.ids.map(id => shows.find(s => String(s.id) === id)).filter(s => s && s._url)
      .map(s => { const up = (s.Seances || []).filter(z => z.date >= from && !seanceSoldOut(z)).sort((a, b) => a.date.localeCompare(b.date)); return { s, z: up[0], n: up.length - 1 }; })
      .filter(x => x.z).sort((a, b) => a.z.date.localeCompare(b.z.date)).slice(0, 2);
    const list = hits.length
      ? hits.map(({ s, z, n }) => '<li><a href="' + esc(s._url) + '">' + escText(clean(s.name)) + '</a><span>' + formatDate(z.date) + (z.city ? ', ' + escText(z.city) : '') + (n === 1 ? ', ועוד מועד אחד' : n > 1 ? ', ועוד ' + n + ' מועדים' : '') + '</span></li>').join('')
      : '<li>' + allLink + '</li>';
    return '<div class="mag-choose-item"><p><span>רוצים ' + escText(c.want) + '?</span><strong>' + escText(c.style) + '</strong></p><ul>' + list + '</ul></div>';
  }).join('');
  return '<aside class="mag-choose"><h3>' + escText(title) + '</h3><div class="mag-choose-grid">' + rows + '</div></aside>';
}

function relatedBlock(meta, shows) {
  const r = parseRelated(meta.related);
  if (!r) return '';
  // min=N: רק מועדים בעוד N ימים ומעלה (להזמנה מוקדמת)
  const today = r.min ? ymdStr(addDays(israelToday(), +r.min)) : ymdStr(israelToday());
  const h2 = r.min ? 'כדאי להזמין כבר עכשיו' : 'בקרוב בלוח';
  const hits = (shows || []).filter(s => {
    if (!s._url) return false;
    if (!relatedMatch(r, s)) return false;
    return (s.Seances || []).some(z => z.date >= today && !seanceSoldOut(z) && (!r.city || z.city === r.city));
  }).map(s => ({ s, next: (s.Seances || []).filter(z => z.date >= today && !seanceSoldOut(z) && (!r.city || z.city === r.city)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)) }))
    .sort((a, b) => a.next[0].date.localeCompare(b.next[0].date))
    // ברשימת הזמנה מוקדמת: מופע אחד לכל תאריך ועד 2 לכל קטגוריה, כדי שהרשימה תהיה מגוונת
    .filter(function (x) { if (!r.min) return true; const d = x.next[0].date, c = x.s.section; if (this.d.has(d) || (this.c[c] || 0) >= 2) return false; this.c[c] = (this.c[c] || 0) + 1; this.d.add(d); return true; }, { d: new Set(), c: {} })
    .slice(0, 6);
  const more = meta.more ? `<p><a href="${esc(meta.more)}">לכל המופעים בנושא בלוח ההופעות ›</a></p>` : '';
  if (!hits.length) return `<h2>${h2}</h2><p>כרגע אין בלוח מופעים קרובים בנושא הזה. הלוח מתעדכן כל יום.</p>${more}`;
  // כרטיסים עם תמונה (בלי מקפים בשמות מהפיד)
  const dd = x => String(x || '').replace(/(\d)\s*[—–]\s*(\d)/g, '$1/$2').replace(/\s+[—–-]\s+|\s*[—–]\s*/g, ', ');
  const items = hits.map(({ s, next }) => {
    const z = next[0];
    const extra = next.length > 1 ? `<span>${next.length === 2 ? 'ועוד מועד אחד' : `ועוד ${next.length - 1} מועדים`}</span>` : '';
    const name = dd(s.name);
    return `<article class="card">
<a class="card-media" href="${esc(s._url)}" aria-label="${esc(name)}"><img loading="lazy" src="${esc(s.image)}" alt="${esc(name)}"><span class="card-badge">${escText(s.section)}</span></a>
<div class="card-body"><h3 class="card-title"><a href="${esc(s._url)}">${escText(name)}</a></h3>
<p class="card-meta"><span class="ico-cal">${formatDate(z.date)}</span>${z.city ? `<span class="ico-pin">${escText(z.city)}</span>` : ''}${extra}</p>
<div class="card-foot"><span class="card-price">${priceLabel(s.priceMin, s.priceMax)}</span><a class="btn btn-primary" href="${esc(s._url)}">לפרטים וכרטיסים</a></div></div>
</article>`;
  }).join('\n');
  return `<h2>${h2}</h2><p>${r.min ? `מופעים שמתקיימים בעוד ${r.min} ימים ומעלה, לפי התאריך הקרוב. הרשימה מתעדכנת כל יום.` : 'המופעים הקרובים בנושא, לפי התאריך הקרוב. הרשימה מתעדכנת כל יום.'}</p><div class="grid mag-cards">${items}</div>${more}`;
}

// תאריך עדכון אמיתי למדריכי המגזין: נשמר hash של רשימת "בקרוב בלוח" לכל כתבה.
// כשהרשימה משתנה, dateModified הוא היום. הקובץ נכתב רק עם MAG_STATE_WRITE=1 (ב-Action של סנכרון הפיד).
const MAG_STATE_FILE = path.join(__dirname, 'content', 'magazine-modified.json');
let MAG_STATE = null, MAG_STATE_DIRTY = false;
function magModified(slug, published, block, baseline) {
  if (!MAG_STATE) { try { MAG_STATE = JSON.parse(fs.readFileSync(MAG_STATE_FILE, 'utf8')); } catch (e) { MAG_STATE = {}; } }
  const h = require('crypto').createHash('md5').update(block).digest('hex').slice(0, 12);
  const prev = MAG_STATE[slug];
  let d;
  if (prev && prev.h === h) d = prev.d;
  else { d = prev ? ymdStr(israelToday()) : (baseline || published); MAG_STATE[slug] = { h, d }; MAG_STATE_DIRTY = true; }
  return d > published ? d : published;
}
function saveMagState() {
  if (!process.env.MAG_STATE_WRITE || !MAG_STATE_DIRTY) return;
  const sorted = {}; Object.keys(MAG_STATE).sort().forEach(k => { sorted[k] = MAG_STATE[k]; });
  fs.writeFileSync(MAG_STATE_FILE, JSON.stringify(sorted, null, 1) + '\n', 'utf8');
}

function loadMdArticles(shows) {
  const dir = path.join(__dirname, 'content', 'magazine');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => {
    const { meta, body } = parseFrontmatter(fs.readFileSync(path.join(dir, f), 'utf8'));
    const slug0 = guideSlug(meta, f);
    const rel = relatedBlock(meta, shows);
    const bodyHtml = mdToHtml(body).replace("<p>[[בחירת-ג'אז]]</p>", () => jazzChooserBlock(shows)).replace('<p>[[בחירת-תיאטרון]]</p>', () => playsChooserBlock(shows)).replace('<p>[[סדרת-מתחילים]]</p>', () => beginnerHubCards()) + rel + beginnerSeriesBlock(slug0) + moreGuidesBlock(slug0);
    const date = meta.date || new Date().toISOString().slice(0, 10);
    return {
      slug: slug0,
      title: meta.title || 'ללא כותרת',
      description: meta.description || stripTags(bodyHtml).slice(0, 155),
      date,
      modified: rel ? magModified(slug0, date, rel) : date,
      schemaType: 'Article',
      author: meta.author || BRAND.nameHe,
      image: meta.image || '',
      bodyHtml,
    };
  });
}

// מחולל כתבת סוף שבוע אוטומטי (חמישי–שבת) מתוך הפיד
function weekendArticle(shows) {
  const now = israelToday();
  const day = now.getDay();
  const toThu = (day >= 4) ? -(day - 4) : (4 - day);
  const thu = addDays(now, toThu);
  const wk = [ymdStr(thu), ymdStr(addDays(thu, 1)), ymdStr(addDays(thu, 2))];
  const wkSet = new Set(wk);
  const picks = shows.filter(s => (s.Seances || []).some(z => wkSet.has(z.date))).slice(0, 12);
  if (!picks.length) return null;
  const range = `${formatDate(wk[0])} עד ${formatDate(wk[2])}`;
  const items = picks.map(s => {
    const se = (s.Seances || []).find(z => wkSet.has(z.date)) || {};
    const buy = seanceSoldOut(se) ? ' <span class="soldout">אזלו הכרטיסים</span>'
      : ` <a class="mag-buy" href="${esc(affiliateUrl(se.link))}" data-start="${esc(seanceStart(se))}" target="_blank" rel="noopener sponsored">להזמנת כרטיסים ›</a>`;
    return `<li><a href="${esc(s._url)}"><strong>${escText(s.name)}</strong></a> · ${formatDate(se.date)}${se.city ? ', ' + escText(se.city) : ''}${se.hall ? ' · ' + escText(se.hall) : ''}.${buy}</li>`;
  }).join('\n');
  return {
    slug: 'מה-לעשות-בסוף-השבוע',
    title: `לאן לצאת בסוף השבוע? מדריך הבילויים ל${range}`,
    description: `המופעים, ההצגות והקונצרטים המומלצים לסוף השבוע הקרוב בישראל (${range}). כרטיסים ומועדים מעודכנים.`,
    date: ymdStr(now),
    author: BRAND.nameHe,
    image: (picks.find(s => s.image) || {}).image || '',
    bodyHtml: `<p>סוף השבוע כבר כאן, וריכזנו עבורכם את המופעים, ההצגות והקונצרטים המומלצים ביותר שמתקיימים בין ${range}. בחרו את הבילוי המושלם ורכשו כרטיסים בקלות.</p>
<h2>המומלצים לסוף השבוע</h2>
<ul class="mag-picks">${items}</ul>
<p>לרשימה המלאה של כל אירועי סוף השבוע, בקרו ב<a href="/הופעות-בסוף-השבוע">עמוד הופעות סוף השבוע</a> שלנו.</p>`,
  };
}

// מחולל מדריך ילדים ומשפחה לסוף השבוע (אוטומטי, מחולק לפי ערים)
const KIDS_SECTIONS = new Set(['הצגות ילדים', 'קונצרטים לילדים', 'שעת סיפור', 'קרקס', 'אטרקציות']);
function familyWeekendArticle(shows) {
  const now = israelToday();
  const day = now.getDay();
  const toThu = (day >= 4) ? -(day - 4) : (4 - day);
  const thu = addDays(now, toThu);
  const wk = [ymdStr(thu), ymdStr(addDays(thu, 1)), ymdStr(addDays(thu, 2))];
  const wkSet = new Set(wk);
  const picks = shows.filter(s => KIDS_SECTIONS.has(s.section) && (s.Seances || []).some(z => wkSet.has(z.date)));
  if (!picks.length) return null;
  const byCity = {};
  picks.forEach(s => {
    const se = (s.Seances || []).find(z => wkSet.has(z.date)) || {};
    const city = se.city || 'שונות';
    (byCity[city] = byCity[city] || []).push({ s, se });
  });
  const range = `${formatDate(wk[0])} עד ${formatDate(wk[2])}`;
  const sections = Object.keys(byCity).sort((a, b) => a.localeCompare(b, 'he')).map(city => {
    const items = byCity[city].map(({ s, se }) => {
      const buy = seanceSoldOut(se) ? ' <span class="soldout">אזלו הכרטיסים</span>'
        : ` <a class="mag-buy" href="${esc(affiliateUrl(se.link))}" data-start="${esc(seanceStart(se))}" target="_blank" rel="noopener sponsored">להזמנת כרטיסים ›</a>`;
      const when = `${formatDate(se.date)}${se.time ? ` בשעה ${formatTime(se.time)}` : ''}`;
      return `<li><a href="${esc(s._url)}"><strong>${escText(s.name)}</strong></a> · <span class="mag-sect">${escText(s.section)}</span> · ${when}${se.hall ? ' · ' + escText(se.hall) : ''}.${buy}</li>`;
    }).join('\n');
    return `<h2>${escText(city)}</h2>\n<ul class="mag-picks">${items}</ul>`;
  }).join('\n');
  return {
    slug: 'הצגות-ילדים-ומופעים-לסוף-השבוע',
    redirectFrom: 'family-events-weekend',
    title: `הצגות ילדים ומופעים לסוף השבוע: ${range}`,
    description: `כל הצגות הילדים, מופעי המשפחה והאטרקציות לסוף השבוע הקרוב בישראל (${range}), מחולקים לפי ערים עם שעות וכרטיסים.`,
    date: ymdStr(now),
    author: BRAND.nameHe,
    image: (picks.find(s => s.image) || {}).image || '',
    bodyHtml: `<p>סוף השבוע הוא הזמן המושלם לבילוי משפחתי, ואין דבר שמאיר את עיני הילדים כמו מופע חי. בין אם אתם מחפשים הצגת ילדים קלאסית, קרקס צבעוני, שעת סיפור מכושפת או אטרקציה מרהיבה, ריכזנו עבורכם את כל האירועים המתאימים לכל המשפחה המתקיימים בין ${range}. סידרנו הכול לפי עיר, כדי שתמצאו במהירות את הבילוי המושלם קרוב לבית, ותוכלו להזמין כרטיסים בלחיצה אחת ולצאת להרפתקה משפחתית בלתי נשכחת.</p>\n${sections}\n<p>לרשימה המלאה של כל אירועי סוף השבוע לכל הגילאים, בקרו ב<a href="/הופעות-בסוף-השבוע">עמוד הופעות סוף השבוע</a>. מחפשים בילוי בעיר מסוימת? עברו ל<a href="/">עמוד הבית</a> וסננו לפי קטגוריית "הצגות ילדים" והעיר שלכם.</p>`,
  };
}

// מדריך נצחי: הצגות ילדים. כל מספר ועובדה מחושבים מהפיד בכל בנייה (בלי טענות שלא מופיעות בנתונים)
function kidsShowsGuide(shows) {
  const today = ymdStr(israelToday());
  const plain = t => String(t || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
  const kids = shows.filter(x => KIDS_SECTIONS.has(x.section) && x.section !== 'אטרקציות')
    .map(x => ({ s: x, next: (x.Seances || []).filter(z => z.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)) }))
    .filter(x => x.next.length);
  if (kids.length < 10) return null;
  const nm = x => plain(x.s.name);
  const groups = [
    { h: 'מיני אופרות לילדים', p: 'אופרות מוכרות בגרסה קצרה ומותאמת לילדים, עם זמרים סולנים ופסנתר. דרך טובה להכיר לילדים מוזיקה קלאסית.', test: x => /מיני אופרה|אופרה לילדים/.test(nm(x)) },
    { h: 'מחזות זמר והפקות גדולות', p: 'הפקות מוזיקליות עם שירים, ריקודים ותפאורה, שמתאימות לבילוי של כל המשפחה.', test: x => /מחזמר/.test(nm(x)) },
    { h: 'תיאטרון מחול, בלט ומופעים על הקרח', p: 'סיפורים שמסופרים בעיקר דרך תנועה ומחול, כך שגם ילדים צעירים יכולים ליהנות בלי לעקוב אחרי הרבה טקסט.', test: x => /מחול|בלט|על הקרח|פלמנקו/.test(nm(x)) },
    { h: 'שעת סיפור', p: 'מפגשים קצרים ואינטימיים יותר, שמתאימים בדרך כלל לגיל הרך.', test: x => x.s.section === 'שעת סיפור' },
    { h: 'קונצרטים לילדים', p: 'מופעי מוזיקה שבנויים במיוחד לקהל צעיר.', test: x => x.s.section === 'קונצרטים לילדים' },
    { h: 'קרקס', p: 'מופעים חזותיים עם אקרובטיקה ולהטוטים.', test: x => x.s.section === 'קרקס' },
  ];
  const used = new Set();
  const item = x => {
    const se = x.next[0];
    const more = x.next.length === 2 ? ' · ועוד מועד אחד' : x.next.length > 2 ? ` · ועוד ${x.next.length - 1} מועדים` : '';
    const price = x.s.priceMin ? ` · החל מ-${x.s.priceMin} ש"ח` : '';
    return `<li><a href="${esc(x.s._url)}"><strong>${escText(x.s.name)}</strong></a><br><span class="mag-sect">${formatDate(se.date)}${se.time ? ' בשעה ' + formatTime(se.time) : ''}${se.city ? ' · ' + escText(se.city) : ''}${more}${price}</span></li>`;
  };
  const byDate = (a, b) => (a.next[0].date + a.next[0].time).localeCompare(b.next[0].date + b.next[0].time);
  const groupHtml = groups.map(g => {
    const list = kids.filter(x => !used.has(x) && g.test(x)).sort(byDate);
    if (!list.length) return '';
    list.forEach(x => used.add(x));
    return `<h2>${g.h} (${list.length})</h2>\n<p>${g.p}</p>\n<ul class="mag-picks">${list.slice(0, 12).map(item).join('\n')}</ul>`;
  }).join('\n');
  // תיאטרון אורנה פורת: ההפקה הגדולה בלוח
  const op = kids.filter(x => !used.has(x) && /אורנה פורת/.test(nm(x))).sort(byDate);
  const opAll = kids.filter(x => /אורנה פורת/.test(nm(x)));
  const opHalls = [...new Set(opAll.flatMap(x => x.next.map(z => z.hall)).filter(Boolean))];
  op.forEach(x => used.add(x));
  const opHtml = opAll.length >= 5 ? `<h2>תיאטרון אורנה פורת לילדים ולנוער (${opAll.length} הצגות)</h2>
<p>התיאטרון עם הכי הרבה הצגות ילדים בלוח כרגע: ${opAll.length} הפקות שונות, שעולות ב-${opHalls.length} אולמות. ההצגות הקרובות:</p>
<ul class="mag-picks">${op.slice(0, 12).map(item).join('\n')}</ul>` : '';
  const rest = kids.filter(x => !used.has(x)).sort(byDate);
  const soon = rest.filter(x => x.next[0].date <= ymdStr(addDays(israelToday(), 21)));
  const restHtml = soon.length ? `<h2>עוד הצגות ילדים בשבועות הקרובים (${soon.length})</h2>
<p>הצגות תיאטרון לילדים שיש להן מועד בשלושת השבועות הקרובים, לפי סדר התאריכים${soon.length > 15 ? '. הנה 15 הראשונות:' : '.'}</p>
<ul class="mag-picks">${soon.slice(0, 15).map(item).join('\n')}</ul>` : '';
  // ערים
  const cityCount = {};
  kids.forEach(x => new Set(x.next.map(z => z.city).filter(Boolean)).forEach(c => { cityCount[c] = (cityCount[c] || 0) + 1; }));
  const cities = Object.entries(cityCount).sort((a, b) => b[1] - a[1]);
  const cityLink = c => { const cp = CITY_PAGES.find(p => p.city === c); return cp ? `<a href="/${encodeURI(cp.slug)}">${escText(c)}</a>` : escText(c); };
  const cityHtml = `<h2>איפה יש הכי הרבה הצגות ילדים</h2>
<ul class="mag-picks">${cities.slice(0, 8).map(([c, n]) => `<li>${cityLink(c)}: ${n} הצגות</li>`).join('\n')}</ul>
<p>בסך הכול יש הצגות ילדים ב-${cities.length} ערים ויישובים.</p>`;
  // טיפים מתוך נוסחי ההפקות
  const txt = kids.map(x => plain(x.s.description));
  const nAge = txt.filter(t => /מתחת לגיל/.test(t)).length;
  const nTicket = txt.filter(t => /חייב בכרטיס/.test(t)).length;
  const nLate = txt.filter(t => /מאחרים|לאחר תחילת/.test(t)).length;
  const prices = kids.map(x => Number(x.s.priceMin)).filter(n => n > 0).sort((a, b) => a - b);
  const median = prices.length ? prices[Math.floor(prices.length / 2)] : 0;
  const tips = `<h2>כדאי לדעת לפני שמזמינים</h2>
<ul class="mag-picks">
<li><strong>מגבלת גיל:</strong> ב-${nAge} מתוך ${kids.length} ההפקות כתוב במפורש שילדים מתחת לגיל מסוים לא יורשו להיכנס. בדקו את הגיל בעמוד ההצגה לפני ההזמנה.</li>
${nTicket ? `<li><strong>כרטיס לכל ילד:</strong> ב-${nTicket} הפקות מצוין שכל צופה חייב בכרטיס, גם ילד שיושב על הברכיים.</li>` : ''}
${nLate ? `<li><strong>הגיעו בזמן:</strong> בחלק מההפקות אין כניסה אחרי תחילת ההצגה.</li>` : ''}
${median ? `<li><strong>מחירים:</strong> מחיר הכרטיס הזול ביותר בהצגות הילדים בלוח נע בין ${prices[0]} ל-${prices[prices.length - 1]} ש"ח, ובחצי מההצגות הוא ${median} ש"ח או פחות.</li>` : ''}
<li><strong>יותר ממועד אחד:</strong> להרבה הצגות יש כמה מועדים ובכמה ערים, ובעמוד ההצגה אפשר לראות את כולם ולבחור את הנוח לכם.</li>
</ul>`;
  const hk = shows.filter(x => (x.filters || []).some(f => f && f.folder === 'hanukkah')).length;
  const intro = `<p class="mag-lead">בלוח יש כרגע ${kids.length} הצגות ומופעים לילדים ב-${cities.length} ערים ויישובים ברחבי הארץ. ריכזנו אותם לפי סוג המופע, כדי שיהיה קל למצוא את מה שמתאים לילדים שלכם: הצגות תיאטרון, מיני אופרות, מחזות זמר, מחול, שעת סיפור ועוד.</p>
<p>הנתונים בעמוד מתעדכנים אוטומטית מלוח ההופעות, כך שהמועדים והמחירים תמיד עדכניים.${hk ? ` מחפשים משהו לחג? יש לנו <a href="${HANUKKAH_HUB}">עמוד נפרד להצגות חנוכה</a>.` : ''}</p>`;
  const outro = `<p>לכל הצגות הילדים בלוח, כולל סינון לפי עיר ותאריך, היכנסו ל<a href="/kids/">עמוד הצגות הילדים</a>. לבילוי הקרוב, ראו גם את <a href="/magazine/${encodeURI('הצגות-ילדים-ומופעים-לסוף-השבוע')}/">הצגות הילדים לסוף השבוע</a>.</p>`;
  return {
    slug: 'הצגות-ילדים-המדריך-המלא',
    schemaType: 'Article',
    title: 'הצגות ילדים: המדריך המלא לכל ההצגות והמופעים לילדים בישראל',
    description: `${kids.length} הצגות ומופעים לילדים ב-${cities.length} ערים: הצגות תיאטרון, מיני אופרות, מחזות זמר, מחול ושעת סיפור, עם מועדים ומחירים מעודכנים.`,
    date: '2026-10-17',
    author: BRAND.nameHe,
    image: (opAll.find(x => x.s.image) || kids.find(x => x.s.image) || { s: {} }).s.image || '',
    bodyHtml: [intro, groupHtml, opHtml, restHtml, cityHtml, tips, outro].join('\n'),
  };
}

// מדריכי 2027 לפי תחום. כל מספר, תאריך, עיר ומחיר מחושבים מהפיד בכל בנייה; תיאורי המופעים לקוחים מהתוכן הייחודי שכבר נבדק עובדתית.
const GUIDES_2027 = [
  { slug: 'קונצרטים-קלאסיים-2027', title: 'קונצרטים קלאסיים 2027: המדריך המלא לעונה', sections: ['הופעות מוזיקה קלאסית', 'אופרה'],
    noun: 'קונצרטים', lead: 'מוזיקה קלאסית, בארוק, אופרה ומוזיקה קאמרית', tipTitle: 'טיפים למנויים ולחובבי קלאסיקה',
    tips: ['תזמורות והרכבים רבים מופיעים באותה תוכנית בכמה ערים בתוך ימים ספורים, כך שאפשר לבחור את האולם הקרוב אליכם.', 'בקונצרטים עם סולנים אורחים, התוכנית ושמות המבצעים מתעדכנים לפעמים לקראת המועד. כדאי לבדוק את עמוד הקונצרט לפני ההגעה.'] },
  { slug: 'הצגות-ילדים-2027', title: 'הצגות ילדים 2027: כל ההצגות לפי חודשים', sections: ['הצגות ילדים', 'קונצרטים לילדים', 'שעת סיפור'],
    noun: 'הצגות', lead: 'הצגות ילדים, מחזות זמר לכל המשפחה ושעות סיפור', tipTitle: 'כדאי לדעת לפני שמזמינים הצגת ילדים',
    tips: ['בהרבה הפקות מצוין שילדים מתחת לגיל מסוים לא יורשו להיכנס, ושכל צופה חייב בכרטיס. את הפרטים תמצאו בעמוד של כל הצגה.', 'להצגות רבות יש כמה מועדים בכמה ערים. אם התאריך לא מתאים, בדקו מועד אחר באותו עמוד.'] },
  { slug: 'הופעות-זמרים-ולהקות-2027', title: 'הופעות 2027: זמרים, להקות וג\'אז לפי חודשים', sections: ['הופעות', 'הופעות רוק', "הופעות ג'אז ובלוז"],
    noun: 'הופעות', lead: 'הופעות של זמרים ולהקות, ערבי מחווה, רוק וג\'אז', tipTitle: 'טיפים להזמנת כרטיסים להופעות',
    tips: ['בחלק מהמועדונים המקומות אינם מסומנים וההושבה היא סביב שולחנות. הפרטים מופיעים בעמוד של כל הופעה.', 'כדאי לבדוק אם יש לאותה הופעה מועד נוסף בעיר אחרת, לפעמים במחיר שונה.'] },
  { slug: 'תיאטרון-מחזות-זמר-ומחול-2027', title: 'תיאטרון, מחזות זמר ומחול 2027: מה עולה השנה', sections: ['הצגות', 'מחזמר', 'הופעות מחול ובלט'],
    noun: 'מופעים', lead: 'הצגות תיאטרון, מחזות זמר ומופעי מחול ובלט', tipTitle: 'כדאי לדעת לפני ההצגה',
    tips: ['בהרבה הצגות לא תותר כניסת מאחרים, ולכן כדאי להגיע מוקדם.', 'בחלק מההפקות השחקנים מתחלפים בין המועדים. הליהוק המלא מופיע בעמוד של כל הצגה.'] },
];
const HE_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
function guide2027Article(shows, g) {
  const secs = new Set(g.sections);
  const items = shows.filter(s => secs.has(s.section))
    .map(s => ({ s, d: (s.Seances || []).filter(z => z.date >= '2027-01-01' && z.date <= '2027-12-31').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)) }))
    .filter(x => x.d.length);
  if (items.length < 6) return null;
  const firstSentence = t => { const m = String(t || '').replace(/s+/g, ' ').match(/^[^.!?]{20,260}[.!?]/); return m ? m[0] : ''; };
  const cities = [...new Set(items.flatMap(x => x.d.map(z => z.city)).filter(Boolean))];
  const months = {};
  items.forEach(x => { const m = +x.d[0].date.slice(5, 7) - 1; (months[m] = months[m] || []).push(x); });
  const monthKeys = Object.keys(months).map(Number).sort((a, b) => a - b);
  const prices = items.map(x => Math.min(...x.d.map(z => Number(z.priceMin) || Infinity))).filter(isFinite).sort((a, b) => a - b);
  const line = x => {
    const se = x.d[0];
    const more = x.d.length === 2 ? ' · ועוד מועד אחד ב-2027' : x.d.length > 2 ? ` · ועוד ${x.d.length - 1} מועדים ב-2027` : '';
    const p = Math.min(...x.d.map(z => Number(z.priceMin) || Infinity));
    return `<li><a href="${esc(x.s._url)}"><strong>${escText(x.s.name)}</strong></a><br><span class="mag-sect">${formatDate(se.date)}${se.time ? ' בשעה ' + formatTime(se.time) : ''}${se.city ? ' · ' + escText(se.city) : ''}${more}${isFinite(p) ? ` · החל מ-${p} ש"ח` : ''}</span></li>`;
  };
  // מומלצים: מופעים עם תוכן ייחודי שנבדק, לפי מספר המועדים ב-2027
  const featured = items.filter(x => ENRICHMENTS[String(x.s.id)] && ENRICHMENTS[String(x.s.id)].paragraph)
    .sort((a, b) => b.d.length - a.d.length).slice(0, 6)
    .map(x => ({ x, t: firstSentence(ENRICHMENTS[String(x.s.id)].paragraph) })).filter(f => f.t);
  const featuredHtml = featured.length ? `<h2>בולטים בלוח 2027</h2>
<p>המופעים עם הכי הרבה מועדים ב-2027 מתוך התחום:</p>
${featured.map(f => `<h3><a href="${esc(f.x.s._url)}">${escText(f.x.s.name)}</a></h3>
<p>${escText(f.t)} <span class="mag-sect">${f.x.d.length} מועדים ב-2027. המועד הראשון: ${formatDate(f.x.d[0].date)}${f.x.d[0].city ? ', ' + escText(f.x.d[0].city) : ''}.</span></p>`).join('\n')}` : '';
  const monthsHtml = monthKeys.map(m => `<h2>${HE_MONTHS[m]} 2027 (${months[m].length})</h2>
<ul class="mag-picks">${months[m].sort((p, q) => (p.d[0].date + p.d[0].time).localeCompare(q.d[0].date + q.d[0].time)).map(line).join('\n')}</ul>`).join('\n');
  const cityCount = {};
  items.forEach(x => new Set(x.d.map(z => z.city).filter(Boolean)).forEach(c => { cityCount[c] = (cityCount[c] || 0) + 1; }));
  const topCities = Object.entries(cityCount).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const cityLink = c => { const cp = CITY_PAGES.find(p => p.city === c); return cp ? `<a href="/${encodeURI(cp.slug)}">${escText(c)}</a>` : escText(c); };
  const totalDates = items.reduce((n, x) => n + x.d.length, 0);
  const intro = `<p class="mag-lead">בלוח של 2027 כבר יש ${items.length} ${g.noun} בתחום של ${g.lead}, עם ${totalDates} מועדים ב-${cities.length} ערים ויישובים. ריכזנו אותם כאן לפי החודש של המועד הראשון בכל מופע, כדי שיהיה קל לתכנן מראש.</p>
<p>הרשימה מתעדכנת אוטומטית מלוח ההופעות, כך שמופעים חדשים שנפתחים למכירה מצטרפים אליה מעצמם.${prices.length ? ` מחירי הכרטיסים הזולים ביותר נעים בין ${prices[0]} ל-${prices[prices.length - 1]} ש"ח.` : ''}</p>`;
  const citiesHtml = `<h2>איפה יש הכי הרבה ${g.noun} ב-2027</h2>
<ul class="mag-picks">${topCities.map(([c, n]) => `<li>${cityLink(c)}: ${n} ${g.noun}</li>`).join('\n')}</ul>`;
  const tipsHtml = `<h2>${g.tipTitle}</h2>
<ul class="mag-picks">${g.tips.map(t => `<li>${t}</li>`).join('\n')}
<li>המועדים והמחירים בעמוד הזה מגיעים ישירות מלוח ההופעות. לפני ההזמנה כדאי לוודא את הפרטים בעמוד המופע.</li></ul>`;
  const outro = `<p>עוד באתר: <a href="/${encodeURI('הופעות-2027')}">כל ההופעות של 2027</a> · <a href="/magazine/${encodeURI('הופעות-החובה-והאירועים-הגדולים-של-2027')}/">הופעות החובה של 2027</a> · <a href="/magazine/${encodeURI('הפסטיבלים-והאירועים-הגדולים-של-שנת-2027')}/">הפסטיבלים של 2027</a></p>`;
  const img = (featured[0] && featured[0].x.s.image) || (items.find(x => x.s.image) || { s: {} }).s.image || '';
  return {
    slug: g.slug,
    schemaType: 'Article',
    title: g.title,
    description: `${items.length} ${g.noun} ב-2027 (${g.lead}) לפי חודשים, עם מועדים, ערים ומחירים מעודכנים.`,
    date: '2026-10-18',
    author: BRAND.nameHe,
    image: img,
    bodyHtml: [intro, featuredHtml, monthsHtml, citiesHtml, tipsHtml, outro].join('\n'),
  };
}

// מדריך אולמות נצחי (Evergreen) — מקשר לעמודי האולמות הייעודיים
function venuesSeatingGuide() {
  const ranked = [...VENUE_REGISTRY].sort((a, b) => b.shows.length - a.shows.length);
  const top = [...ranked.slice(0, 12), ...ranked.slice(12).filter(v => v.group)];
  const venueLinks = top.map(v =>
    `<li><a href="${esc(v.url)}"><strong>${escText(v.label)}</strong></a>${v.city ? ', ' + escText(v.city) : ''} · ${v.shows.length} מופעים קרובים</li>`).join('\n');
  const image = (top[0] && (top[0].shows.find(s => s.image) || {}).image) || '';
  // קישור לעמוד אולם לפי מילת מפתח (אם קיים בנתונים), אחרת טקסט רגיל
  const linkVenue = (kw, label) => {
    const v = VENUE_REGISTRY.find(x => x.hall.includes(kw));
    return v ? `<a href="${esc(v.url)}">${escText(label)}</a>` : `<strong>${escText(label)}</strong>`;
  };
  // בדיקת זמינות דינמית: אם יש מופעים פעילים באולם — קישור קריאה לפעולה; אחרת הערה נצחית נקייה (ללא קישור שבור או רשימה ריקה)
  const venueCTA = (kw, name) => {
    const v = VENUE_REGISTRY.find(x => x.hall.includes(kw) && x.shows.length > 0);
    return v
      ? ` <a class="mag-buy" href="${esc(v.url)}">צפו בכל המופעים הקרובים ב${escText(name)} (${v.shows.length}) ›</a>`
      : ` <span class="mag-note">כרגע אין מופעים פעילים באולם זה, אך מומלץ להתעדכן לקראת האירועים הבאים או לבדוק את המופעים באולמות המרכזיים האחרים.</span>`;
  };
  const bodyHtml = `<p>בחירת מקום הישיבה הנכון יכולה לשנות לחלוטין את חוויית ההופעה או ההצגה. אותו מופע בדיוק יכול להרגיש שונה לגמרי משורה ראשונה, ממרכז האולם או מהיציע העליון, וההבדל טמון באקוסטיקה, בזווית הצפייה ובמרחק מהבמה. ריכזנו עבורכם מדריך מקצועי ומעמיק שיעזור לכם לבחור נכון באולמות ובהיכלי התרבות המובילים בישראל, כדי שתפיקו את המרב מכל אירוע.</p>

<h2>${linkVenue('היכל התרבות תל אביב', 'היכל התרבות תל אביב')}</h2>
<p>אחד ההיכלים המרכזיים בישראל, המארח קונצרטים קלאסיים, מופעי מוזיקה ומחזות זמר גדולים. האולם בנוי בשתי שכבות עיקריות: <strong>הפרטר (השכבה הראשונה)</strong> ו<strong>היציע</strong>. בפרטר, השורות הקרובות לבמה נותנות חוויה אינטימית, ומרכז הפרטר נותן בדרך כלל איזון טוב בין קרבה לבמה לבין מבט על כל הבמה. <strong>היציע</strong>, לעומת זאת, מציע ראייה פנורמית מצוינת ואקוסטיקה פתוחה ואווררית, במחיר נוח יותר, ומומלץ במיוחד למחזות זמר ולמופעים חזותיים.${venueCTA('היכל התרבות תל אביב', 'היכל התרבות תל אביב')}</p>

<h2>${linkVenue('קיסריה', 'אמפי קיסריה')}</h2>
<p>אמפיתיאטרון פתוח ומרהיב על שפת הים, עם אווירה קסומה בשקיעה. חוויית הצפייה משתנה מאוד לפי המיקום. <strong>שורות ה-VIP</strong> הקרובות לבמה מעניקות קרבה מקסימלית לאמן ואנרגיה בלתי אמצעית, אך לעיתים על חשבון מבט כולל. <strong>גוש האמצע</strong> הוא לרוב הבחירה האידיאלית: מרחק נעים, זווית צפייה נהדרת וסאונד מאוזן שמגיע ישירות ממערכת ההגברה. <strong>היציעים העליונים</strong> מציעים מבט עוצר נשימה על הבמה ועל הים ברקע, אך שם משב רוח הים חזק יותר ולעיתים הצליל מעט פחות ממוקד. טיפ חשוב: הגיעו מוקדם, הצטיידו בשכבת לבוש חמה לשעות הערב, וקחו בחשבון שהמושבים עשויים אבן ולכן כרית ישיבה יכולה לשפר את הנוחות.${venueCTA('קיסריה', 'אמפי קיסריה')}</p>

<h2>${linkVenue('זאפ', 'מועדוני זאפה (תל אביב, הרצליה וירושלים)')}</h2>
<p>רשת מועדוני מופעים עם אווירה אינטימית וקרובה. ברוב הסניפים הישיבה היא <strong>סביב שולחנות</strong>, ולכן כדאי לבדוק בעמוד ההזמנה איך מוקצים המקומות במופע שבחרתם. השורות והשולחנות הקרובים לבמה מעניקים חוויה אישית וקרובה מאוד לאמן, בעוד <strong>אזור הבר</strong> והשולחנות האחוריים נוחים יותר למי שאוהב אווירה חברתית וקצת יותר מרחק. שווה לבדוק מראש אם מדובר במופע ישיבה או עמידה, שכן חלק מההופעות הן במתכונת עמידה בלבד.${venueCTA('זאפ', 'מועדוני זאפה')}</p>

<h2>עקרונות כלליים לבחירת מקום</h2>
<ul class="mag-picks">
  <li><strong>קרוב לבמה:</strong> חוויה אינטימית, מצוין לסולו, סטנד אפ ומחול. פחות אידיאלי בקונצרטים גדולים.</li>
  <li><strong>מרכז האולם:</strong> האיזון הטוב ביותר בין קרבה לאקוסטיקה, הבחירה המומלצת למרבית המופעים.</li>
  <li><strong>יציע ומקומות אחוריים:</strong> מבט כולל במחיר נוח, מצוין למחזות זמר, אופרה ומופעים חזותיים.</li>
</ul>

<h2>האולמות המובילים אצלנו</h2>
<p>לחצו על כל אולם כדי לראות את לוח המופעים המלא והקרוב שלו, ולהזמין כרטיסים:</p>
<ul class="mag-picks">${venueLinks}</ul>
<p>מחפשים מופע ספציפי? בקרו ב<a href="/">עמוד הבית</a> וסננו לפי אולם, עיר או תאריך, או עברו ל<a href="/רשימת-אמנים/">רשימת האמנים</a>. יש לכם שאלות על ביטולים, מחירים או קבלת הכרטיסים? כל התשובות ב<a href="/magazine/שאלות-נפוצות-רכישת-כרטיסים/">מדריך השאלות הנפוצות</a>.</p>`;
  return {
    slug: 'מדריך-אולמות-הופעות-איפה-כדאי-לשבת',
    redirectFrom: 'venues-seating-guide',
    schemaType: 'Article',
    title: 'מדריך האולמות: איפה כדאי לשבת באולמות ההופעות המובילים בישראל',
    description: 'מדריך מקצועי ומעמיק לבחירת מקומות ישיבה בהיכל התרבות תל אביב, אמפי קיסריה, מועדוני זאפה ועוד, עם טיפים וקישורים ללוחות המופעים.',
    date: '2026-08-15',
    author: BRAND.nameHe,
    image,
    bodyHtml,
  };
}

function magArticlePage(a) {
  const canonical = `${BRAND.domain}${a.url}`;
  const crumb = breadcrumbSchema([
    { name: 'בית', url: BRAND.domain + '/' },
    { name: 'מגזין', url: BRAND.domain + '/magazine/' },
    { name: a.title, url: canonical },
  ]);
  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': a.schemaType || 'NewsArticle',
    headline: a.title,
    description: a.description,
    datePublished: a.date,
    dateModified: a.modified || a.date,
    image: a.image || undefined,
    author: { '@type': 'Organization', name: BRAND.nameHe, url: BRAND.domain },
    publisher: { '@type': 'Organization', name: BRAND.nameHe, url: BRAND.domain, logo: { '@type': 'ImageObject', url: BRAND.domain + '/assets/logo.svg' } },
    mainEntityOfPage: canonical,
  };
  // סכמת FAQPage לעמודי שאלות ותשובות (Rich Snippets)
  const faqSchema = (a.faq && a.faq.length) ? {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: a.faq.map(f => ({
      '@type': 'Question', name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.aText || String(f.a || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() },
    })),
  } : null;
  const body = `
<article class="mag-article">
  <div class="wrap mag-wrap">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <a href="/magazine/">מגזין</a> <span>›</span> <span class="current">${escText(a.title)}</span></nav>
    <h1 class="mag-title">${escText(a.title)}</h1>
    <p class="mag-byline">מאת ${escText(a.author)} · ${formatDate(a.date)}${a.modified && a.modified > a.date ? ` · רשימת המופעים עודכנה ב${formatDate(a.modified)}` : ''}</p>
    ${a.image ? `<figure class="mag-hero"><img src="${esc(a.image)}" alt="${esc(a.title)}"></figure>` : ''}
    <div class="mag-body rte">${a.bodyHtml}</div>
    <p class="mag-back"><a href="/magazine/">‹ חזרה למגזין</a></p>
  </div>
</article>`;
  const html = page({
    title: `${a.title} | מגזין איידיר כרטיסים`,
    description: a.description,
    canonical,
    head: crumb + `\n<script type="application/ld+json">${JSON.stringify(articleSchema)}</script>` + (faqSchema ? `\n<script type="application/ld+json">${JSON.stringify(faqSchema)}</script>` : '') + (a.image ? `\n<meta property="og:image" content="${esc(a.image)}">` : ''),
    body,
  });
  const dir = path.join(BRAND.outDir, 'magazine', a.slug);
  ensureDir(dir);
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
}

// כתבת עומק נצחית: הפסטיבלים והאירועים הגדולים של 2027 (First-mover SEO)
function festivals2027Article(shows) {
  // CRO: מלאי מופעי 2027 עם כפתור רכישה ישיר לקופה (אפס חיכוך, לא הפניה לעמוד המופע)
  const is2027 = s => String(s.date).slice(0, 4) === '2027';
  const first2027 = sh => (sh.Seances || []).filter(is2027).map(s => s.date).sort()[0] || '';
  const s2027 = (shows || []).filter(sh => (sh.Seances || []).some(is2027))
    .sort((a, b) => first2027(a).localeCompare(first2027(b)));
  const buyCard = (show) => {
    const ses = (show.Seances || []).filter(is2027);
    const se = ses.filter(s => s.link).sort((a, b) => String(a.date).localeCompare(b.date))[0] || ses[0] || {};
    const buyUrl = se.link ? affiliateUrl(se.link) : show._url;
    const cities = [...new Set(ses.map(s => s.city).filter(Boolean))];
    const cityText = cities.slice(0, 2).join(' · ') + (cities.length > 2 ? ' ועוד' : '');
    return `<article class="card">
    <a class="card-media" href="${esc(buyUrl)}" data-start="${esc(seanceStart(se))}" target="_blank" rel="noopener sponsored" aria-label="${esc(show.name)}">
      <img loading="lazy" src="${esc(show.image)}" alt="${esc(show.name)}">
      <span class="card-badge">${escText(show.section)}</span>
    </a>
    <div class="card-body">
      <h3 class="card-title"><a href="${esc(buyUrl)}" data-start="${esc(seanceStart(se))}" target="_blank" rel="noopener sponsored">${escText(show.name)}</a></h3>
      <p class="card-meta"><span class="ico-cal">${formatDate(se.date)}</span>${cityText ? `<span class="ico-pin">${escText(cityText)}</span>` : ''}</p>
      <div class="card-foot">
        <span class="card-price">${priceLabel(show.priceMin, show.priceMax)}</span>
        <a class="btn btn-primary" href="${esc(buyUrl)}" data-start="${esc(seanceStart(se))}" target="_blank" rel="noopener sponsored">הזמן עכשיו</a>
      </div>
    </div>
  </article>`;
  };
  const grid2027 = s2027.length
    ? `<h2>כל מופעי 2027, להזמנה מיידית</h2>\n<p>${s2027.length} אירועים כבר פתוחים להזמנה. בחרו את המופע ולחצו "הזמן עכשיו" כדי לעבור ישירות לרכישה מאובטחת.</p>\n<div class="grid">\n${s2027.map(buyCard).join('\n')}\n</div>`
    : '';
  const image = (s2027.find(s => s.image) || VENUE_REGISTRY.flatMap(v => v.shows).find(s => s.image) || {}).image || '';
  // הכול מחושב מהפיד: פסטיבלים וסדרות לפי שם המופע, חודשים לפי מועדים. בלי טענות שאין להן מקור.
  const ses27 = sh => (sh.Seances || []).filter(is2027).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const monthCount = {};
  s2027.forEach(sh => ses27(sh).forEach(z => { const m = +String(z.date).slice(5, 7); monthCount[m] = (monthCount[m] || 0) + 1; }));
  const topMonths = Object.keys(monthCount).sort((a, b) => monthCount[b] - monthCount[a]).slice(0, 2).sort((a, b) => a - b);
  const totalSes = Object.values(monthCount).reduce((a, b) => a + b, 0);
  const SERIES_RE = /פסטיבל|(^|\s)מ?סדרת\s|ג'אז חם/;
  const majority = topMonths.reduce((a, m) => a + monthCount[m], 0) * 2 > totalSes;
  const groups = {};
  s2027.forEach(sh => {
    const parts = String(sh.name).split(/\s+[-—–]\s+/);
    const label = parts.slice(1).find(p => SERIES_RE.test(p)) || (SERIES_RE.test(parts[0]) && !/חנוכה/.test(sh.name) ? parts[0] : '');
    if (!label || /חנוכה/.test(label)) return;
    const key = label.replace(/(\d{4})\s*[-—–]\s*(\d{4})/g, '$1/$2').replace(/^מסדרת\s/, 'סדרת ').trim();
    (groups[key] = groups[key] || []).push(sh);
  });
  const cityName = c => heProse(cityByName[c] ? cityByName[c].name : c);
  const seriesLi = sh => {
    const ss = ses27(sh); const cities = [...new Set(ss.map(z => z.city).filter(Boolean))].map(cityName);
    const more = ss.length > 1 ? ` (${ss.length} מועדים${cities.length > 1 ? `, ב${cities.slice(0, 4).join(', ')}` : ''})` : '';
    return `<li><a href="${esc(sh._url)}">${escText(noDash(sh.name))}</a>: ${formatDate(ss[0].date)}${cities.length === 1 ? `, ${escText(cities[0])}` : ''}${escText(more)}</li>`;
  };
  const gKeys = Object.keys(groups).sort((a, b) => ses27(groups[a][0])[0].date.localeCompare(ses27(groups[b][0])[0].date));
  const seriesHtml = gKeys.length
    ? `<h2>פסטיבלים וסדרות עם מועדים בשנת 2027</h2>\n<p>אלה הפסטיבלים וסדרות ההופעות שכבר יש להם מועדים בלוח. הרשימה נבנית מהלוח הרשמי ומתעדכנת בכל יום.</p>\n` +
      gKeys.map(k => `<h3>${escText(k)}</h3>\n<ul>\n${groups[k].sort((a, b) => ses27(a)[0].date.localeCompare(ses27(b)[0].date)).map(seriesLi).join('\n')}\n</ul>`).join('\n')
    : '';
  const y27 = encodeURI('הופעות-2027');
  const monthLinks = Object.keys(monthCount).sort((a, b) => a - b)
    .map(m => `<a href="/${y27}#m-${String(m).padStart(2, '0')}">${MONTHS[m - 1]}</a>`).join(' · ');
  const multiCity = s2027.filter(sh => new Set(ses27(sh).map(z => z.city)).size > 1).length;
  const bodyHtml = `<p>בלוח שלנו יש כבר ${s2027.length} מופעים, הצגות וקונצרטים עם ${totalSes} מועדים בשנת 2027. ${majority ? 'רוב המועדים' : 'הכי הרבה מועדים'} ${topMonths.length === 2 ? `ב${MONTHS[topMonths[0] - 1]} (${monthCount[topMonths[0]]}) וב${MONTHS[topMonths[1] - 1]} (${monthCount[topMonths[1]]})` : `ב${MONTHS[topMonths[0] - 1]}`}, כך שחלק גדול מהם קרובים יותר ממה שנדמה. בהמשך תמצאו את הפסטיבלים והסדרות שכבר פורסמו, ואת כל המופעים עם כפתור הזמנה.</p>
<p>הלוח המלא לפי חודשים: ${monthLinks}.</p>

${seriesHtml}

${grid2027}

<h2>איך להזמין מוקדם</h2>
<ul class="mag-picks">
  <li><strong>מזמינים מוקדם:</strong> במופעים מבוקשים, ככל שמזמינים מוקדם יותר נשארים יותר מקומות לבחור מהם.</li>
  <li><strong>משווים בין ערים ומועדים:</strong> ${multiCity} מהמופעים בלוח של 2027 עולים ביותר מעיר אחת. כדאי לבדוק איזה מועד ואיזה אולם נוחים לכם.</li>
  <li><strong>בודקים את האולם:</strong> לפני שבוחרים מקום, שווה לקרוא את <a href="/magazine/${encodeURI('מדריך-אולמות-הופעות-איפה-כדאי-לשבת')}/">מדריך האולמות</a>.</li>
</ul>

<p>שאלות על ביטולים, כרטיסים דיגיטליים ותשלום? הכול מרוכז ב<a href="/magazine/${encodeURI('שאלות-נפוצות-רכישת-כרטיסים')}/">שאלות הנפוצות על רכישת כרטיסים</a>.</p>`;
  return {
    slug: 'הפסטיבלים-והאירועים-הגדולים-של-שנת-2027',
    schemaType: 'Article',
    title: 'הפסטיבלים והאירועים הגדולים של שנת 2027: לוח תאריכים, כרטיסים וכל מה שצריך לדעת',
    description: 'הפסטיבלים, הסדרות וכל המופעים שכבר פתוחים להזמנה לשנת 2027 בישראל, לפי חודשים, עם כפתור הזמנה לכל מופע. מתעדכן מהלוח הרשמי.',
    date: '2026-08-31',
    author: BRAND.nameHe,
    image,
    bodyHtml,
  };
}

// כתבת עומק עורכת מבוססת נתונים: הופעות החובה של 2027 מתוך הלוח הקיים
function mustSee2027Article(shows) {
  const itemLi = (s) => {
    const se = [...(s.Seances || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)))[0] || {};
    const buy = seanceSoldOut(se) ? ' <span class="soldout">אזלו הכרטיסים</span>'
      : (se.link ? ` <a class="mag-buy" href="${esc(affiliateUrl(se.link))}" data-start="${esc(seanceStart(se))}" target="_blank" rel="noopener sponsored">להזמנת כרטיסים ›</a>` : '');
    const when = se.date ? ` · ${formatDate(se.date)}` : '';
    return `<li><a href="${esc(s._url)}"><strong>${escText(s.name)}</strong></a>${se.hall ? ' · ' + escText(se.hall) : ''}${when}.${buy}</li>`;
  };
  const byName = (kws) => {
    const seen = new Set(); const out = [];
    for (const s of shows) {
      const n = (s.name || '');
      if (kws.some(k => n.includes(k)) && !seen.has(s._url)) { seen.add(s._url); out.push(s); }
    }
    return out;
  };
  const bySection = (kws, limit) => {
    const out = shows.filter(s => kws.some(k => (s.section || '').includes(k)));
    out.sort((a, b) => String((a.Seances && a.Seances[0] && a.Seances[0].date) || '').localeCompare(String((b.Seances && b.Seances[0] && b.Seances[0].date) || '')));
    return out.slice(0, limit);
  };
  const list = (arr) => arr.length
    ? `<ul class="mag-picks">${arr.map(itemLi).join('\n')}</ul>`
    : `<p>הרשימה המלאה מתעדכנת כל העת. עברו ללוח <a href="/הופעות-2027">הופעות 2027</a> לצפייה בכל המופעים בקטגוריה זו.</p>`;

  const giants = byName(['אייפמן', 'ג׳יזל', "ג'יזל", 'גיזל', 'Malevo', 'מלבו', 'מאלבו', 'Beatles', 'ביטלס', 'בלט']);
  const theater = bySection(['תיאטרון', 'זמר', 'קומדיה', 'סטנד', 'בידור', 'מחזה'], 8);
  const music = byName(['סרנגה', 'ג׳אז', "ג'אז", 'גאז', 'בואנה ויסטה', 'סווינג', 'ברלין', 'בארוק', 'תזמורת', 'קלאסי', 'סימפונ', 'מחווה']);

  const bodyHtml = `<p>שנת 2027 הולכת להיות שנה חסרת תקדים בעולם התרבות בישראל. אמני ענק חוזרים לבמות המקומיות, פסטיבלים בינלאומיים נוחתים אצלנו, והפקות מקור מרהיבות עולות לצד קלאסיקות אהובות. ריכזנו עבורכם, בעריכה מוקפדת, את מבחר המופעים והאירועים הבולטים ביותר מתוך לוח 2027 שכבר פתוח להזמנות במערכת שלנו, מחולקים לפי קטגוריות, כדי שתוכלו לתכנן את השנה התרבותית שלכם ולתפוס כרטיסים בזמן.</p>

<h2>מופעי הענק והבכורות הבינלאומיות</h2>
<p>אלה האירועים שמייצרים את הבאזז הגדול ביותר של השנה. בראש הרשימה, מופעי הבלט המרהיבים של בוריס אייפמן, כולל בכורת "ג'יזל האדומה" הצפויה בספטמבר 2027, לצד סנסציית המחול הארגנטינאית "Malevo" שמשלבת קצב, אש ואנרגיה סוחפת, וקונצרטי המחווה הגדולים של "The Beatles legend". אלה הפקות ברמה בינלאומית.</p>
${list(giants)}

<h2>סצנת התיאטרון, המחזמר והבידור</h2>
<p>עונת 2027 מביאה איתה את הפקות הדגל הגדולות של התיאטרון הישראלי, קומדיות שלאגר שחוזרות לבמה לאחר הצלחה מסחררת, ומחזות זמר סוחפים שמלווים אותנו לאורך כל השנה. בין אם אתם חובבי דרמה, קומדיה או מחזמר קלאסי, יש כאן שפע של חוויות במה איכותיות.</p>
${list(theater)}

<h2>מוזיקה חיה, ג'אז וקלאסיקות מיוחדות</h2>
<p>עבור אוהבי המוזיקה החיה, 2027 עשירה במיוחד. שלומי סרנגה עולה למופע ענק, סדרות "ג'אז חם" ממשיכות לסחוף עם ערבי מחווה מרגשים כמו מחווה ל"בואנה ויסטה סושיאל קלאב" ולסווינג מברלין, ולצדם קונצרטי בארוק ותזמורות מהמובילות בישראל. זהו מגוון שמשלב אנרגיה, נוסטלגיה ואיכות נדירה.</p>
${list(music)}

<h2>למה כדאי להזמין כרטיסים כבר עכשיו</h2>
<p>עונת 2027 כבר פתוחה להזמנות, וההיערכות המוקדמת משתלמת. ככל שמזמינים מוקדם יותר, יש יותר מקומות לבחור מהם. הזמנה מוקדמת מבטיחה לכם לא רק כרטיס, אלא את המקום הנכון: מרכז האולם לאיזון הסאונד הטוב ביותר, או השורות הקדמיות לחוויה אינטימית. לפני הרכישה, שווה לעיין ב<a href="/magazine/${encodeURI('מדריך-אולמות-הופעות-איפה-כדאי-לשבת')}/">מדריך האולמות שלנו</a> כדי לבחור בדיוק איפה לשבת.</p>
<p>לרשימה המלאה והמתעדכנת של כל האירועים, בקרו בלוח <a href="/הופעות-2027">הופעות 2027</a>, או עברו ל<a href="/">עמוד הבית</a> וסננו לפי אמן, אולם, עיר ותאריך. לפני הרכישה, כדאי לעיין ב<a href="/magazine/שאלות-נפוצות-רכישת-כרטיסים/">שאלות הנפוצות על רכישת כרטיסים</a>.</p>`;

  return {
    slug: 'הופעות-החובה-והאירועים-הגדולים-של-2027',
    schemaType: 'Article',
    title: 'הופעות החובה והאירועים הגדולים של 2027: המדריך המלא לעונת התרבות',
    description: 'סקירה עורכת של מופעי החובה של 2027 בישראל: בכורות בלט בינלאומיות, מחזות זמר, ג\'אז וקונצרטים גדולים, עם קישורים ישירים לכרטיסים.',
    date: '2026-08-31',
    author: BRAND.nameHe,
    image: (giants.concat(music, theater).find(s => s.image) || {}).image || '',
    bodyHtml,
  };
}

// עמוד שאלות ותשובות נצחי (FAQ) — מבוסס על הנהלים הרשמיים של מערכת ההזמנות
function faqArticle(shows) {
  const faq = [
    { q: 'מתי ואיך מקבלים את הכרטיסים לאחר ההזמנה?', a: `רוב הכרטיסים במערכת הם כרטיסים דיגיטליים עם ברקוד. מיד לאחר התשלום נשלח לכתובת המייל שהזנתם אישור הזמנה הכולל כפתור לצפייה בכרטיסים, כאשר הברקודים עצמם נפתחים ביום המופע. בנוסף, יום לפני המועד או ביום המופע נשלחת הודעת SMS עם הכרטיסים האלקטרוניים למספר הנייד שהוזן בהזמנה. בכל שלב אפשר לפתוח את הכרטיסים גם דרך אזור "ההזמנות שלי" באתר ההזמנות. אין צורך באיסוף פיזי מקופה.` },
    { q: 'איך מזמינים ומשלמים, והאם אפשר לפרוס לתשלומים?', a: `בעמוד המופע לוחצים על הכפתור "רכישת כרטיסים". קיימים שני סוגי כרטיסים: מקומות מסומנים, שבהם בוחרים את המושב במפת האולם, או כרטיסי כניסה חופשית ללא מקום שמור, שבהם בוחרים את כמות הכרטיסים. התשלום מתבצע בכרטיס אשראי בלבד, דרך עמוד תשלום מאובטח ומוצפן המועבר ישירות לחברת האשראי, כך שפרטי הכרטיס אינם נשמרים במערכת. ניתן לפרוס את הסכום למספר תשלומים ללא ריבית.` },
    { q: 'מהי מדיניות הביטולים וההחזר הכספי?', a: `ניתן לבטל הזמנה ביוזמת הרוכש לא יאוחר מ־<strong>8 ימים קלנדריים</strong> לפני מועד האירוע. לדוגמה, לאירוע שמתקיים ב־9 בחודש, היום האחרון לביטול הוא ה־1 בחודש. בעת ביטול מנוכים דמי ביטול בשיעור <strong>5% מסכום ההזמנה, אך לא יותר מ־100 ₪</strong>. שינוי מועד, כמות כרטיסים או מקומות ישיבה מתבצע באמצעות ביטול ההזמנה הקיימת וביצוע הזמנה חדשה.` },
    { q: 'מה קורה לכרטיסים שלי אם המופע בוטל או נדחה?', a: `הקופה תיצור עמכם קשר באמצעות הפרטים שמסרתם בהזמנה. באזור "ההזמנות שלי" תוכלו לאשר את השינוי או לבטל את ההזמנה. כאשר מופע מבוטל או משתנה ביוזמת המפיק, <strong>מלוא סכום ההזמנה מוחזר</strong>.` },
    { q: 'לא הצלחתי להגיע לאירוע, האם מגיע לי החזר?', a: `אם האירוע התקיים כמתוכנן ולא הגעתם אליו מיוזמתכם, לא יינתן החזר בגין כרטיסים שלא נוצלו.` },
    { q: 'האם יש הנחות לחיילים, סטודנטים או אזרחים ותיקים?', a: `כל סוגי הכרטיסים והמחירים, לרבות קטגוריות מוזלות כשהן מוצעות למופע מסוים, מוצגים ישירות בעמוד רכישת הכרטיסים של אותו מופע. המידע באתר אחיד לכל הרוכשים, ולכן מומלץ לבדוק את עמוד המופע הרלוונטי ב<a href="/">לוח ההופעות</a>, שם יופיעו כל אפשרויות הכרטיסים והמחירים המעודכנים.` },
    { q: 'הזמנתי ולא קיבלתי אישור במייל, מה עליי לעשות?', a: `האישור נשלח באופן אוטומטי מיד לאחר התשלום. אם אינכם רואים אותו בתיבת הדואר הנכנס, בדקו בתיקיית דואר הזבל (SPAM). ייתכן גם שהוזנה כתובת מייל שגויה, ובמקרה כזה היכנסו לאזור "ההזמנות שלי" ושלחו את השובר למייל שלכם בשנית.` },
    { q: 'האם אפשר לשנות פרטים בהזמנה?', a: `ניתן לשנות את פרטי מקבל הכרטיסים עד <strong>24 שעות</strong> לפני תחילת המופע, דרך אזור "ההזמנות שלי", או להעביר את אישור ההזמנה לאדם אחר. שינוי מקומות ישיבה בהזמנה ששולמה כרוך בביטול ההזמנה הקיימת וביצוע הזמנה חדשה.` },
    { q: 'מתי כדאי להתקשר לשירות הלקוחות?', a: `כל המידע על המופעים והכרטיסים מופיע באתר בזמן אמת, כולל תאריכים, מיקום, מחירים וזמינות. שירות הלקוחות אינו מוקד בירורים, והטלפון מיועד בעיקר לתשלום עבור הזמנה שכבר בוצעה או לביטול הזמנה. לפני פנייה מומלץ לעיין בעמוד המופע, ב<a href="/רשימת-אמנים/">רשימת האמנים</a> או ב<a href="/">לוח ההופעות המלא</a>.` },
  ];
  const bodyHtml = `<p>ריכזנו עבורכם את התשובות לשאלות הנפוצות ביותר על רכישת כרטיסים, קבלתם, ביטולים והחזרים, בהתבסס על הנהלים הרשמיים של מערכת ההזמנות. כך תוכלו להזמין בביטחון ולדעת בדיוק למה לצפות בכל שלב.</p>
${faq.map(f => `<details class="faq-item"><summary>${escText(f.q)}</summary><div class="faq-answer">${f.a}</div></details>`).join('\n')}
<p class="faq-foot">לא מצאתם תשובה לשאלה שלכם? כל המידע המעודכן על כל מופע, כולל מחירים, מועדים וזמינות, מופיע בעמוד המופע עצמו ב<a href="/">לוח ההופעות</a>.</p>`;
  return {
    slug: 'שאלות-נפוצות-רכישת-כרטיסים',
    schemaType: 'Article',
    faq,
    title: 'שאלות נפוצות על רכישת כרטיסים להופעות',
    description: 'כל מה שצריך לדעת על רכישת כרטיסים, קבלתם, מדיניות ביטולים והחזרים, הנחות ויצירת קשר, לפי הנהלים הרשמיים של מערכת ההזמנות.',
    date: '2026-08-20',
    author: BRAND.nameHe,
    image: '',
    bodyHtml: bodyHtml + relatedBlock({ related: 'min=30' }, shows),
  };
}

/* ===================== עמודי נחיתה SEO בתוך המגזין =====================
   8 עמודי מפתח לשאילתות מדויקות בעברית, עם סינון אוטומטי מהפיד. */
const TLV_RE = /תל אביב/;
function landingContext() {
  const t = israelToday();
  const day = t.getDay();
  const untilSat = (6 - day + 7) % 7;
  return {
    today: ymdStr(t), tomorrow: ymdStr(addDays(t, 1)),
    saturday: ymdStr(addDays(t, untilSat)), weekEnd: ymdStr(addDays(t, 7)),
  };
}
function landingMatch(shows, { sectionRe, cityRe, dateTest }, ctx) {
  const out = [];
  for (const s of shows) {
    if (sectionRe && !sectionRe.test(s.section || '')) continue;
    let nd = null;
    for (const z of (s.Seances || [])) {
      if (cityRe && !cityRe.test(z.city || '')) continue;
      if (!dateTest(String(z.date || ''), ctx)) continue;
      if (nd === null || String(z.date) < nd) nd = String(z.date);
    }
    if (nd !== null) out.push({ s, nd });
  }
  out.sort((a, b) => a.nd.localeCompare(b.nd));
  return out.map(x => x.s);
}
function buildLandingPages(shows) {
  const ctx = landingContext();
  const MUSIC = /הופעות|מחזמר|מוזיקה|ג'אז|אופרה|מחול|קונצרט/;
  const defs = [
    // 19/10/2026: אוחד עם "הופעות-זמרים-היום-הערב" (אותו סינון בדיוק = תוכן כפול). הפניית 301 ב-MERGED_LANDING_REDIRECTS.
    { slug: 'הופעות-מוזיקה-היום', h1: 'הופעות זמרים ומוזיקה היום והערב',
      title: 'הופעות זמרים ומוזיקה היום והערב: לוח וכרטיסים', desc: 'כל הופעות הזמרים והמוזיקה שמתקיימות היום והערב בישראל: מועדים, אולמות, מחירים וכרטיסים. הלוח מתעדכן אוטומטית מדי יום.',
      intro: 'כל הופעות הזמרים והמוזיקה שמתקיימות היום והערב ברחבי הארץ. בחרו מופע, בדקו מחיר ומיקום, והזמינו כרטיסים בלחיצה.',
      f: { sectionRe: MUSIC, dateTest: (d, c) => d === c.today } },
    { slug: 'הופעות-היום-בערב-בתל-אביב', h1: 'הופעות היום בערב בתל אביב',
      title: 'הופעות היום בערב בתל אביב: מה קורה הערב', desc: 'כל ההופעות והאירועים שמתקיימים היום בערב בתל אביב: הצגות, קונצרטים ומופעים, עם כרטיסים בהזמנה מיידית.',
      intro: 'כל ההופעות והאירועים שמתקיימים היום בערב בתל אביב, במקום אחד. מצאו מה לעשות הערב בעיר.',
      f: { cityRe: TLV_RE, dateTest: (d, c) => d === c.today } },
    { slug: 'הופעות-מוזיקה-לפי-תאריך', h1: 'הופעות מוזיקה לפי תאריך',
      title: 'הופעות מוזיקה לפי תאריך: לוח מלא', desc: 'לוח הופעות המוזיקה הקרובות בישראל, מסודר לפי תאריך: קונצרטים, ג\'אז, קלאסי ומחזות זמר. מועדים וכרטיסים.',
      intro: 'לוח הופעות המוזיקה הקרובות בישראל, מסודר לפי תאריך. מצאו את המופע המתאים למועד שנוח לכם.',
      f: { sectionRe: MUSIC, dateTest: (d, c) => d >= c.today } },
    { slug: 'הופעות-זמרים-2026', h1: 'הופעות זמרים 2026',
      title: 'הופעות זמרים 2026: לוח מלא וכרטיסים', desc: 'כל הופעות הזמרים ואמני המוזיקה של 2026 בישראל: מועדים, אולמות ומחירים. הזמנת כרטיסים מוקדמת במקום אחד.',
      intro: 'כל הופעות הזמרים ואמני המוזיקה שיתקיימו בישראל במהלך 2026. תכננו מראש ותפסו מקום.',
      f: { sectionRe: MUSIC, dateTest: d => d.startsWith('2026') } },
    { slug: 'לוח-הופעות-תל-אביב', h1: 'לוח הופעות תל אביב',
      title: 'לוח הופעות תל אביב: הצגות, קונצרטים ואירועים', desc: 'לוח ההופעות המלא של תל אביב: קונצרטים, הצגות, מופעי ילדים ואירועים. מועדים קרובים, אולמות וכרטיסים.',
      intro: 'לוח ההופעות המלא של תל אביב לזמן הקרוב: קונצרטים, הצגות, מופעי ילדים ואירועי תרבות בעיר.',
      f: { cityRe: TLV_RE, dateTest: (d, c) => d >= c.today } },
    { slug: 'הופעות-סטאנדאפ-היום-הערב-השבוע', h1: 'הופעות סטנד אפ היום, הערב והשבוע',
      title: 'הופעות סטנד אפ היום, הערב והשבוע: כרטיסים', desc: 'כל הופעות הסטנד אפ הקרובות בישראל, מהיום ולאורך השבוע: מועדים, אולמות וכרטיסים. מתעדכן אוטומטית.',
      intro: 'כל הופעות הסטנד אפ הקרובות בישראל, מהערב ולאורך השבוע הקרוב. כרטיסים בלחיצה.',
      f: { sectionRe: /סטנד/, dateTest: (d, c) => d >= c.today && d <= c.weekEnd } },
    { slug: 'הופעות-לפי-תאריך-2027', h1: 'הופעות לפי תאריך 2027',
      title: 'הופעות לפי תאריך 2027: לוח מוקדם וכרטיסים', desc: 'לוח ההופעות והאירועים של 2027 בישראל, מסודר לפי תאריך: קונצרטים, הצגות ופסטיבלים. הזמנה מוקדמת.',
      intro: 'לוח ההופעות והאירועים של 2027 בישראל, מסודר לפי תאריך. היערכות מוקדמת לעונת התרבות הבאה.',
      f: { dateTest: d => d.startsWith('2027') } },
  ];

  const results = [];
  for (const def of defs) {
    let matched = landingMatch(shows, def.f, ctx).slice(0, 60);
    let fallbackNote = '';
    if (!matched.length) {
      const fb = landingMatch(shows, { cityRe: def.f.cityRe || null, dateTest: (d, c) => d >= c.today }, ctx);
      matched = fb.slice(0, 12);
      fallbackNote = `<p class="landing-empty">לא נמצאו אירועים למועד המבוקש כרגע. בהמשך מוצגים האירועים הקרובים שכדאי לא לפספס.</p>`;
    }
    const url = `/magazine/${def.slug}/`;
    const canonical = BRAND.domain + url;
    const heroImage = (matched.find(s => s.image) || {}).image || '';
    const cards = matched.map(showCard).join('\n');
    const itemList = {
      '@context': 'https://schema.org', '@type': 'ItemList',
      itemListElement: matched.slice(0, 15).map((s, i) => ({
        '@type': 'ListItem', position: i + 1, url: BRAND.domain + s._url, name: s.name,
      })),
    };
    const crumb = breadcrumbSchema([
      { name: 'בית', url: BRAND.domain + '/' },
      { name: 'מגזין', url: BRAND.domain + '/magazine/' },
      { name: def.h1, url: canonical },
    ]);
    const body = `
<article class="hub landing-page">
  <div class="wrap">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <a href="/magazine/">מגזין</a> <span>›</span> <span class="current">${escText(def.h1)}</span></nav>
    <h1 class="hub-title">${escText(def.h1)}</h1>
    <p class="hub-intro">${escText(def.intro)}</p>
    <p class="landing-count">נמצאו אירועים: <strong>${matched.length}</strong></p>
    ${fallbackNote}
    <div class="grid card-grid">${cards || '<p>בקרוב יופיעו כאן אירועים. חזרו בקרוב.</p>'}</div>
    <p class="landing-related">כדאי גם: <a href="/">לוח ההופעות המלא</a> · <a href="/הופעות-2027">הופעות 2027</a> · <a href="/magazine/">מגזין</a> · <a href="/magazine/שאלות-נפוצות-רכישת-כרטיסים/">שאלות נפוצות</a></p>
  </div>
</article>`;
    const html = page({
      title: def.title + ' | איידיר כרטיסים',
      description: def.desc,
      canonical,
      head: crumb + `\n<script type="application/ld+json">${JSON.stringify(itemList)}</script>` + (matched.length ? '' : '\n<meta name="robots" content="noindex, follow">'),
      body,
    });
    const dir = path.join(BRAND.outDir, 'magazine', def.slug);
    ensureDir(dir);
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
    results.push({ slug: def.slug, url, title: def.h1, description: def.desc, image: heroImage, count: matched.length });
  }
  LANDING_PAGES = results;
  return results.length;
}

// עמוד נחיתה ממוקד המרות: מופעי חנוכה 2026 (מזוהים לפי "חנוכה" בשם המופע)
function hanukkah2026Article(shows) {
  // מזוהים לפי התיוג הרשמי של בראבו (folder="hanukkah"), לא לפי השם — תופס את כל 40+ ההצגות
  const picks = shows.filter(s => (s.filters || []).some(f => f && f.folder === 'hanukkah'))
    .sort((a, b) => String(a.dateFrom || '').localeCompare(String(b.dateFrom || '')));
  if (!picks.length) return null;
  // CTA ייעודי לעמוד הנחיתה: "להזמנת כרטיסים" (רק כאן, לא משנה את showCard הגלובלי)
  const grid = `<div class="grid">\n${picks.map(showCard).join('\n').replace(/לפרטים וכרטיסים/g, 'להזמנת כרטיסים')}\n</div>`;
  const bodyHtml = `<p class="hanukkah-hub-link"><a href="${HANUKKAH_HUB}">כל הצגות חנוכה 2026 לפי יום ועיר, בעמוד אחד ›</a></p>
${(() => { const cities = new Set(picks.flatMap(x => (x.Seances || []).map(z => z.city)).filter(Boolean)).size; const minP = Math.min(...picks.map(x => Number(x.priceMin)).filter(n => n > 0)); return `<p class="mag-lead">ריכזנו כאן את כל ההצגות והמופעים שמסומנים בלוח ההופעות כמופעי חנוכה 2026: ${picks.length} הפקות, עם מועדים, אולמות ומחירים שמתעדכנים אוטומטית מלוח ההופעות.${isFinite(minP) ? ` מחירי הכרטיסים מתחילים ב-${minP} ש"ח.` : ''}</p>`; })()}
<p>להרבה הפקות יש כמה מועדים ובכמה ערים, ובעמוד של כל הצגה אפשר לראות את כולם ולבחור את הנוח לכם. ההזמנה עצמה מתבצעת בעמוד ההזמנה המאובטח.</p>
<p><strong>טיפ:</strong> אם יש לכם תאריך ושעה מועדפים, כדאי להזמין מוקדם: כך יש יותר מקומות לבחור מהם. לפני ההזמנה בדקו בעמוד ההצגה אם יש מגבלת גיל. עוד הצגות לכל השנה תמצאו ב<a href="/magazine/${encodeURI('הצגות-ילדים-המדריך-המלא')}/">מדריך הצגות הילדים המלא</a>.</p>
${grid}`;
  return {
    slug: 'הצגות-חנוכה-2026',
    title: 'מופעי חנוכה 2026: המדריך המלא להצגות ומופעי הילדים',
    description: 'המדריך המלא להצגות ומופעי חנוכה 2026 לילדים בישראל: הפקות ענק, מחזות זמר והצגות ילדים לפי תאריכים, ערים ואולמות, עם רכישה מאובטחת והזמנת כרטיסים במקום אחד.',
    date: ymdStr(israelToday()),
    author: BRAND.nameHe,
    image: (picks.find(s => s.image) || {}).image || '',
    bodyHtml,
  };
}

// עמוד נחיתה ממוקד המרות: מופעי סוכות 2026 (מזוהים לפי folder="sukkot")
function sukkot2026Article(shows) {
  const picks = shows.filter(s => (s.filters || []).some(f => f && f.folder === 'sukkot'))
    .sort((a, b) => String(a.dateFrom || '').localeCompare(String(b.dateFrom || '')));
  if (!picks.length) return null;
  const grid = `<div class="grid">\n${picks.map(showCard).join('\n').replace(/לפרטים וכרטיסים/g, 'להזמנת כרטיסים')}\n</div>`;
  const bodyHtml = `${(() => { const cities = new Set(picks.flatMap(x => (x.Seances || []).map(z => z.city)).filter(Boolean)).size; const minP = Math.min(...picks.map(x => Number(x.priceMin)).filter(n => n > 0)); return `<p class="mag-lead">ריכזנו כאן את כל ההצגות והמופעים שמסומנים בלוח ההופעות כמופעי סוכות 2026: ${picks.length} הפקות, עם מועדים, אולמות ומחירים שמתעדכנים אוטומטית מלוח ההופעות.${isFinite(minP) ? ` מחירי הכרטיסים מתחילים ב-${minP} ש"ח.` : ''}</p>`; })()}
<p>להרבה הפקות יש כמה מועדים ובכמה ערים, ובעמוד של כל הצגה אפשר לראות את כולם ולבחור את הנוח לכם. ההזמנה עצמה מתבצעת בעמוד ההזמנה המאובטח.</p>
<p><strong>טיפ:</strong> אם יש לכם תאריך ושעה מועדפים, כדאי להזמין מוקדם: כך יש יותר מקומות לבחור מהם. לפני ההזמנה בדקו בעמוד ההצגה אם יש מגבלת גיל. עוד הצגות לכל השנה תמצאו ב<a href="/magazine/${encodeURI('הצגות-ילדים-המדריך-המלא')}/">מדריך הצגות הילדים המלא</a>.</p>
${grid}`;
  return {
    slug: 'הצגות-סוכות-2026',
    title: 'מופעי סוכות 2026: המדריך המלא להצגות ומופעי הילדים',
    description: 'המדריך המלא להצגות ומופעי סוכות 2026 לילדים בישראל: הפקות ענק, מחזות זמר והצגות ילדים לחול המועד לפי תאריכים, ערים ואולמות, עם רכישה מאובטחת במקום אחד.',
    date: ymdStr(israelToday()),
    author: BRAND.nameHe,
    image: (picks.find(s => s.image) || {}).image || '',
    bodyHtml,
  };
}

// עמוד נחיתה: הופעות פורים 2027 (מזוהים לפי folder="purim" של בראבו)
// י"ד באדר (באדר ב' בשנה מעוברת) בשנה הלועזית y
function purimDay(y) {
  const f = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  for (let d = new Date(Date.UTC(y, 1, 15)); d < Date.UTC(y, 2, 31); d.setUTCDate(d.getUTCDate() + 1)) {
    const p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value]));
    if ((p.month === 'Adar' || p.month === 'Adar II') && p.day === '14') return d.toISOString().slice(0, 10);
  }
  return null;
}
function purim2027Article(shows) {
  const picks = shows.filter(s => (s.filters || []).some(f => f && f.folder === 'purim'))
    .sort((a, b) => String(a.dateFrom || '').localeCompare(String(b.dateFrom || '')));
  if (!picks.length) return null;
  const purim = purimDay(2027), shushan = ymdAdd(purim, 1);
  const dayBlock = (ymd, label) => {
    const rows = [];
    for (const s of picks) for (const x of (s.Seances || [])) if (x.date === ymd && !seanceSoldOut(x)) rows.push({ s, x });
    if (!rows.length) return '';
    rows.sort((a, b) => String(a.x.time).localeCompare(String(b.x.time)));
    return `<h2>${label}: ${hkDay(ymd)}</h2>
<ul>
${rows.map(({ s, x }) => `<li><a href="${esc(s._url)}">${escText(noDash(s.name))}</a>, ${escText(String(x.time || '').slice(0, 5))}, ${escText(String(x.hall || '').replace(/\s+[-–—]\s+/g, ', '))}${x.city ? ', ' + escText(x.city) : ''}</li>`).join('\n')}
</ul>`;
  };
  const days = dayBlock(purim, 'ביום פורים') + dayBlock(shushan, 'בשושן פורים');
  const allKids = picks.every(s => /ילדים/.test(s.section || ''));
  const minP = Math.min(...picks.map(x => Number(x.priceMin)).filter(n => n > 0));
  const grid = `<div class="grid">\n${picks.map(showCard).join('\n').replace(/לפרטים וכרטיסים/g, 'להזמנת כרטיסים')}\n</div>`;
  const bodyHtml = `<p class="mag-lead">פורים 2027 חל ב${hkDay(purim)}, ושושן פורים למחרת, ב${hkDay(shushan)}. ריכזנו כאן את ${allKids ? 'ההצגות שמסומנות' : 'ההצגות והמופעים שמסומנים'} בלוח ההופעות כמופעי פורים 2027: ${picks.length} הפקות${allKids ? ' לילדים' : ''}, עם מועדים, אולמות ומחירים שמתעדכנים אוטומטית מלוח ההופעות.${isFinite(minP) ? ` מחירי הכרטיסים מתחילים ב-${minP} ש"ח.` : ''}</p>
<p>הרשימה תתעדכן כשיתווספו הפקות נוספות לפורים. בעמוד של כל הצגה אפשר לראות את כל המועדים שלה, גם מחוץ לימי החג, ולבחור את הנוח לכם.</p>
${days}
<h2>כל הופעות פורים 2027</h2>
<p><strong>טיפ:</strong> אם יש לכם תאריך ושעה מועדפים, כדאי להזמין מוקדם: כך יש יותר מקומות לבחור מהם. לפני ההזמנה בדקו בעמוד ההצגה אם יש מגבלת גיל. עוד הצגות לכל השנה תמצאו ב<a href="/magazine/${encodeURI('הצגות-ילדים-המדריך-המלא')}/">מדריך הצגות הילדים המלא</a>.</p>
${grid}`;
  return {
    slug: 'הופעות-פורים-2027',
    title: 'הופעות פורים 2027: הצגות הילדים לחג לפי יום ועיר',
    description: 'כל הופעות והצגות פורים 2027 במקום אחד: מה עולה ביום פורים ובשושן פורים, באילו ערים ואולמות, עם מחירים ומועדים שמתעדכנים מלוח ההופעות והזמנת כרטיסים מאובטחת.',
    date: ymdStr(israelToday()),
    author: BRAND.nameHe,
    image: (picks.find(s => s.image) || {}).image || '',
    bodyHtml,
  };
}

// עמוד נחיתה: הופעות פסח 2027 (מזוהים לפי folder="passover" של בראבו)
// ט"ו בניסן בשנה הלועזית y
function pesachDay(y) {
  const f = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  for (let d = new Date(Date.UTC(y, 2, 15)); d < Date.UTC(y, 4, 1); d.setUTCDate(d.getUTCDate() + 1)) {
    const p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value]));
    if (p.month === 'Nisan' && p.day === '15') return d.toISOString().slice(0, 10);
  }
  return null;
}
function passover2027Article(shows) {
  const picks = shows.filter(s => (s.filters || []).some(f => f && f.folder === 'passover'))
    .sort((a, b) => String(a.dateFrom || '').localeCompare(String(b.dateFrom || '')));
  if (!picks.length) return null;
  const first = pesachDay(2027), eve = ymdAdd(first, -1), seventh = ymdAdd(first, 6);
  const dayBlock = ymd => {
    const rows = [];
    for (const s of picks) for (const x of (s.Seances || [])) if (x.date === ymd && !seanceSoldOut(x)) rows.push({ s, x });
    if (!rows.length) return '';
    rows.sort((a, b) => String(a.x.time).localeCompare(String(b.x.time)));
    return `<h2>${hkDay(ymd)}</h2>
<ul>
${rows.map(({ s, x }) => `<li><a href="${esc(s._url)}">${escText(noDash(s.name))}</a>, ${escText(String(x.time || '').slice(0, 5))}, ${escText(String(x.hall || '').replace(/\s+[-–—]\s+/g, ', '))}${x.city ? ', ' + escText(x.city) : ''}</li>`).join('\n')}
</ul>`;
  };
  let days = '';
  for (let d = eve; d <= seventh; d = ymdAdd(d, 1)) days += dayBlock(d);
  const allKids = picks.every(s => /ילדים/.test(s.section || ''));
  const minP = Math.min(...picks.map(x => Number(x.priceMin)).filter(n => n > 0));
  const grid = `<div class="grid">\n${picks.map(showCard).join('\n').replace(/לפרטים וכרטיסים/g, 'להזמנת כרטיסים')}\n</div>`;
  const bodyHtml = `<p class="mag-lead">ליל הסדר של פסח 2027 חל ב${hkDay(eve)}, וחג ראשון למחרת, ב${hkDay(first)}. חול המועד נמשך בין ${ymdDM(ymdAdd(first, 1))} ל ${ymdDM(ymdAdd(first, 5))}, ושביעי של פסח חל ב${hkDay(seventh)}. ריכזנו כאן את ${allKids ? 'ההצגות שמסומנות' : 'ההצגות והמופעים שמסומנים'} בלוח ההופעות כמופעי פסח 2027: ${picks.length} הפקות${allKids ? ' לילדים' : ''}, עם מועדים, אולמות ומחירים שמתעדכנים אוטומטית מלוח ההופעות.${isFinite(minP) ? ` מחירי הכרטיסים מתחילים ב-${minP} ש"ח.` : ''}</p>
<p>הרשימה תתעדכן כשיתווספו הפקות נוספות לפסח. בעמוד של כל הצגה אפשר לראות את כל המועדים שלה, גם מחוץ לימי החג, ולבחור את הנוח לכם.</p>
${days ? `<h2>מה עולה בימי החג</h2>\n${days}` : ''}
<h2>כל הופעות פסח 2027</h2>
<p><strong>טיפ:</strong> אם יש לכם תאריך ושעה מועדפים, כדאי להזמין מוקדם: כך יש יותר מקומות לבחור מהם. לפני ההזמנה בדקו בעמוד ההצגה אם יש מגבלת גיל. עוד הצגות לכל השנה תמצאו ב<a href="/magazine/${encodeURI('הצגות-ילדים-המדריך-המלא')}/">מדריך הצגות הילדים המלא</a>.</p>
${grid}`;
  return {
    slug: 'הופעות-פסח-2027',
    title: 'הופעות פסח 2027: הצגות ומופעים לחול המועד לפי יום ועיר',
    description: 'כל הופעות והצגות פסח 2027 במקום אחד: מה עולה בחול המועד, באילו ערים ואולמות, עם מחירים ומועדים שמתעדכנים מלוח ההופעות והזמנת כרטיסים מאובטחת.',
    date: ymdStr(israelToday()),
    author: BRAND.nameHe,
    image: (picks.find(s => s.image) || {}).image || '',
    bodyHtml,
  };
}

function buildMagazine(shows) {
  const mdArticles = loadMdArticles(shows);
  const generated = [hanukkah2026Article(shows), sukkot2026Article(shows), purim2027Article(shows), passover2027Article(shows), weekendArticle(shows), familyWeekendArticle(shows), kidsShowsGuide(shows), ...GUIDES_2027.map(g => guide2027Article(shows, g)), venuesSeatingGuide(), festivals2027Article(shows), mustSee2027Article(shows), faqArticle(shows)].filter(Boolean);
  // מדריכים שנבנים מהפיד: תאריך עדכון לפי שינוי ברשימת הקישורים שבהם (אותו מנגנון כמו בכתבות md)
  generated.forEach(a => {
    if (a.schemaType !== 'Article' || a.modified) return;
    const links = [...new Set((a.bodyHtml.match(/href="[^"]+"/g) || []))].sort().join('|');
    a.modified = magModified(a.slug, a.date, links, ymdStr(israelToday())); // בלי היסטוריה: הרשימה בטוח השתנתה מאז הפרסום
  });
  saveMagState();
  const genSlugs = new Set(generated.map(a => a.slug));
  let articles = [...generated, ...mdArticles.filter(a => !genSlugs.has(a.slug))];
  const lastDate = a => (a.modified && a.modified > a.date ? a.modified : a.date) || '';
  articles.sort((a, b) => String(lastDate(b)).localeCompare(String(lastDate(a))));

  const used = new Set();
  articles.forEach(a => {
    let s = a.slug || 'article';
    if (used.has(s)) s += '-2';
    used.add(s);
    a.slug = s;
    a.url = `/magazine/${s}/`;
  });

  articles.forEach(magArticlePage);

  const magCard = a => `
    <article class="mag-card">
      <a class="mag-card-media" href="${esc(a.url)}">${a.image ? `<img loading="lazy" src="${esc(a.image)}" alt="${esc(a.title)}">` : ''}</a>
      <div class="mag-card-body">
        <span class="mag-card-date">${a.modified && a.modified > a.date ? 'עודכן ' + formatDate(a.modified) : formatDate(a.date)}</span>
        <h3 class="mag-card-title"><a href="${esc(a.url)}">${escText(a.title)}</a></h3>
        <p class="mag-card-desc">${escText(a.description)}</p>
        <a class="mag-card-link" href="${esc(a.url)}">קראו עוד ›</a>
      </div>
    </article>`;
  // חלוקת עמוד המגזין: מדריכים, ילדים ומשפחה, ומה קורה בקרוב (כתבות עם תאריך או לוח)
  const magGroupOf = a => a.slug === SERIES_HUB ? 'hub' : isBeginner(a.slug) ? 'beginners' : /ילד|פעוט|אורנה-פורת|קרקס/.test(a.slug) ? 'kids' : /202\d|סוף-השבוע/.test(a.slug) ? 'soon' : 'guides';
  const magGroups = [['beginners', 'עולם התרבות למתחילים'], ['guides', 'כתבות ומדריכים'], ['kids', 'ילדים ומשפחה'], ['soon', 'מה קורה בקרוב']]
    .map(([id, name]) => ({ id, name, list: articles.filter(a => magGroupOf(a) === id) })).filter(g => g.list.length);
  articles.forEach(a => { a.evergreen = !['soon', 'hub'].includes(magGroupOf(a)) && a.schemaType === 'Article' && !/שאלות-נפוצות/.test(a.slug); });
  const idxBody = `
<article class="hub mag-index">
  <div class="wrap">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <span class="current">מגזין</span></nav>
    <h1 class="hub-title">מגזין תרבות ובילויים</h1>
    <p class="hub-intro">מדריכי בילוי, המלצות לסוף השבוע וכתבות תרבות של איידיר כרטיסים. כל מה שכדאי לדעת על עולם ההופעות, ההצגות והתרבות בישראל.</p>
    <nav class="mag-jump">${magGroups.map(g => `<a href="#${g.id}">${g.name}</a>`).join('')}<a href="/magazine/news/">חדשות ועדכונים</a></nav>
    ${magGroups.map(g => `<h2 class="mag-section-title" id="${g.id}">${g.name}</h2>${g.id === 'beginners' && articles.some(a => a.slug === SERIES_HUB) ? `
    <p class="mag-series-all"><a href="/magazine/${SERIES_HUB}/">לעמוד הסדרה ›</a></p>` : ''}
    <div class="mag-grid">${g.list.map(magCard).join('\n')}</div>`).join('\n')}
    ${LANDING_PAGES.length ? `<h2 class="mag-section-title">חיפושים מובילים</h2>
    <div class="mag-grid">${LANDING_PAGES.map(p => `
      <article class="mag-card">
        <a class="mag-card-media" href="${esc(p.url)}">${p.image ? `<img loading="lazy" src="${esc(p.image)}" alt="${esc(p.title)}">` : ''}</a>
        <div class="mag-card-body">
          <span class="mag-card-date">${formatDate(ymdStr(israelToday()))}</span>
          <h3 class="mag-card-title"><a href="${esc(p.url)}">${escText(p.title)}</a></h3>
          <p class="mag-card-desc">${escText(p.description)}</p>
          <a class="mag-card-link" href="${esc(p.url)}">קראו עוד ›</a>
        </div>
      </article>`).join('\n')}</div>` : ''}
  </div>
</article>`;
  const idxHtml = page({
    title: 'מגזין תרבות ובילויים | איידיר כרטיסים',
    description: 'מדריכי בילוי, המלצות לסוף השבוע וכתבות תרבות. המגזין של איידיר כרטיסים.',
    canonical: BRAND.domain + '/magazine/',
    head: breadcrumbSchema([{ name: 'בית', url: BRAND.domain + '/' }, { name: 'מגזין', url: BRAND.domain + '/magazine/' }]),
    body: idxBody,
  });
  const md = path.join(BRAND.outDir, 'magazine');
  ensureDir(md);
  fs.writeFileSync(path.join(md, 'index.html'), idxHtml, 'utf8');

  MAGAZINE_ARTICLES = articles;
  MAGAZINE_REDIRECTS = articles.filter(a => a.redirectFrom).map(a => ({ from: a.redirectFrom, to: a.slug }));
  return articles.length;
}

/* ===================== מנוע חדשות ועדכונים (News Engine) ===================
   שכבה עצמאית: כתבות אייטם עיתונאיות קצרות על סצנת התרבות והבידור, מעוגנות
   בנתוני הפיד כדי שהקישורים יהיו חיים והמידע אמיתי. לא רשימת מופעים גולמית. */

// המרת pubDate ("2026-08-31 14:58:45") ליום; חלון "טרי" יחסית ליום העדכני בפיד
function newsPubDay(s) { return String(s.pubDate || '').slice(0, 10); }
function firstSentence(txt) {
  const t = String(txt || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const m = t.match(/^(.{30,190}?[.!?…])(\s|$)/);
  return m ? m[1].trim() : (t.length > 170 ? t.slice(0, 167).trim() + '…' : t);
}
function newsKicker(section) {
  const s = section || '';
  if (/ילד|קרקס|סיפור|משפח/.test(s)) return 'חדשות ילדים ומשפחה';
  if (/סטנד|בידור|קומ/.test(s)) return 'חדשות בידור';
  if (/מחול|בלט/.test(s)) return 'חדשות מחול';
  if (/קלאסי|תזמור|אופרה|בארוק/.test(s)) return 'חדשות מוזיקה קלאסית';
  if (/מחזמר|תיאטרון|הצג|מחזה/.test(s)) return 'חדשות תיאטרון';
  return 'חדשות מוזיקה';
}
function firstUpcomingSeance(s) {
  const today = ymdStr(israelToday());
  const list = [...(s.Seances || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return list.find(z => String(z.date) >= today && z.link) || list.find(z => z.link) || list[0] || {};
}

// יצירת פריטי חדשות עריכתיים מתוך הפיד (הכרזות טריות + כותרות מגמה)
function newsItems(shows) {
  const items = [];
  const withPub = shows.filter(s => s.pubDate && s.image && (s.Seances || []).length);
  if (!withPub.length) return items;
  const maxPub = withPub.reduce((m, s) => newsPubDay(s) > m ? newsPubDay(s) : m, '0000-00-00');
  const thr = new Date(maxPub + 'T00:00:00'); thr.setDate(thr.getDate() - 21);
  const thrStr = ymdStr(thr);
  const fresh = withPub
    .filter(s => newsPubDay(s) >= thrStr)
    .sort((a, b) => String(b.pubDate).localeCompare(String(a.pubDate)))
    .slice(0, 12);

  // כתבות אייטם: הכרזה על מופע שנחשף/נפתח למכירה
  for (const s of fresh) {
    const se = firstUpcomingSeance(s);
    const kicker = newsKicker(s.section);
    const city = se.city ? ` ב${se.city}` : '';
    const tpls = [
      `${s.name} עולה לבמה${city}: הכרטיסים נפתחו למכירה`,
      `הוכרז: ${s.name} מגיע לבמה${city}`,
      `${s.name} יוצא לדרך${city}: פתיחת מכירת כרטיסים`,
    ];
    const title = tpls[Number(s.id || 0) % tpls.length];
    const lede = firstSentence(s.announce || s.description) || `${s.name} מצטרף ללוח ההופעות המתעדכן שלנו.`;
    const when = se.date ? `${formatDate(se.date)}${se.time ? ` בשעה ${formatTime(se.time)}` : ''}` : '';
    const venue = se.hall ? escText(se.hall + (se.city ? `, ${se.city}` : '')) : (se.city ? escText(se.city) : '');
    const v = VENUE_REGISTRY.find(x => se.hall && x.halls.includes(se.hall) && x.shows.length > 0);
    const venueHtml = v ? `<a href="${esc(v.url)}">${venue}</a>` : venue;
    const buy = seanceSoldOut(se) ? '<span class="soldout">אזלו הכרטיסים</span>'
      : (se.link ? `<a class="news-cta" href="${esc(affiliateUrl(se.link))}" data-start="${esc(seanceStart(se))}" target="_blank" rel="noopener sponsored">להזמנת כרטיסים ›</a>` : '');
    const bodyHtml = `<p class="news-lede">${escText(lede)}</p>
<p>${venueHtml ? `המופע צפוי לעלות ב${venueHtml}` : 'המופע'}${when ? ` ב־${escText(when)}` : ''}, והכרטיסים כבר פתוחים להזמנה. לכל המועדים, המחירים והזמנת מקומות אפשר לעבור לעמוד המופע המלא: <a href="${esc(s._url)}"><strong>${escText(s.name)}</strong></a>.</p>
<p>${buy}</p>
<p class="news-related">עוד בקטגוריה: <a href="/">לוח ההופעות המלא</a> · <a href="/magazine/">כל כתבות המגזין</a></p>`;
    items.push({
      slug: capSlugBytes(slugify(s.name), 150),
      kicker,
      title,
      date: newsPubDay(s),
      description: `${kicker}: ${lede}`.slice(0, 155),
      image: s.image,
      bodyHtml,
    });
  }

  // כותרת מגמה: עונת 2027 מתמלאת
  const c2027 = shows.filter(s => (s.Seances || []).some(z => String(z.date).startsWith('2027'))).length;
  if (c2027 >= 3) {
    items.unshift({
      slug: 'לוח-2027-נפתח-למכירה',
      kicker: 'כותרת חמה',
      title: `לוח 2027 ממריא: ${c2027} מופעים כבר פתוחים להזמנה`,
      date: maxPub,
      description: `עונת התרבות של 2027 כבר כאן: ${c2027} מופעים ואירועים נפתחו להזמנה מוקדמת.`,
      image: (shows.find(s => (s.Seances || []).some(z => String(z.date).startsWith('2027')) && s.image) || {}).image || '',
      bodyHtml: `<p class="news-lede">עונת התרבות של 2027 כבר מתחילה להתמלא, ומעריצים שאוהבים לתכנן מראש כבר יכולים לתפוס מקום. ${c2027} מופעים ואירועים נפתחו להזמנה מוקדמת במערכת שלנו.</p>
<p>מבכורות בלט בינלאומיות ועד קונצרטי ענק, פסטיבלים והפקות מקור, ההיצע לשנה הבאה הולך וגדל מדי שבוע. ההיערכות המוקדמת משתלמת: המקומות הטובים והמחירים האטרקטיביים נתפסים ראשונים.</p>
<p>לסקירה המלאה קראו את <a href="/magazine/${encodeURI('הופעות-החובה-והאירועים-הגדולים-של-2027')}/">הופעות החובה של 2027</a> ואת <a href="/magazine/${encodeURI('הפסטיבלים-והאירועים-הגדולים-של-שנת-2027')}/">מדריך הפסטיבלים</a>, או עברו ישירות ללוח <a href="/הופעות-2027"><strong>הופעות 2027</strong></a>.</p>
<p class="news-related"><a href="/magazine/">כל כתבות המגזין</a></p>`,
    });
  }
  return items;
}

// תבנית עמוד חדשות ייעודית (News Layout) + סכמת NewsArticle
function newsArticlePage(a) {
  const canonical = `${BRAND.domain}${a.url}`;
  const crumb = breadcrumbSchema([
    { name: 'בית', url: BRAND.domain + '/' },
    { name: 'מגזין', url: BRAND.domain + '/magazine/' },
    { name: 'חדשות', url: BRAND.domain + '/magazine/news/' },
    { name: a.title, url: canonical },
  ]);
  const schema = {
    '@context': 'https://schema.org', '@type': 'NewsArticle',
    headline: a.title, description: a.description,
    datePublished: a.date, dateModified: a.date,
    image: a.image || undefined,
    author: { '@type': 'Organization', name: BRAND.nameHe, url: BRAND.domain },
    publisher: { '@type': 'Organization', name: BRAND.nameHe, url: BRAND.domain, logo: { '@type': 'ImageObject', url: BRAND.domain + '/assets/logo.svg' } },
    mainEntityOfPage: canonical,
  };
  const body = `
<article class="news-article">
  <div class="wrap news-wrap">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <a href="/magazine/">מגזין</a> <span>›</span> <a href="/magazine/news/">חדשות</a> <span>›</span> <span class="current">${escText(a.title)}</span></nav>
    <span class="news-kicker">${escText(a.kicker || 'חדשות')}</span>
    <h1 class="news-headline">${escText(a.title)}</h1>
    <p class="news-dateline">עודכן ${formatDate(a.date)} · ${escText(BRAND.nameHe)}</p>
    ${a.image ? `<figure class="news-hero"><img src="${esc(a.image)}" alt="${esc(a.title)}"></figure>` : ''}
    <div class="news-body rte">${a.bodyHtml}</div>
    <p class="news-back"><a href="/magazine/news/">‹ לכל החדשות</a></p>
  </div>
</article>`;
  const html = page({
    title: `${a.title} | חדשות איידיר כרטיסים`,
    description: a.description,
    canonical,
    head: crumb + `\n<script type="application/ld+json">${JSON.stringify(schema)}</script>` + (a.image ? `\n<meta property="og:image" content="${esc(a.image)}">` : ''),
    body,
  });
  const dir = path.join(BRAND.outDir, 'magazine', 'news', a.slug);
  ensureDir(dir);
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
}

function buildNews(shows) {
  const items = newsItems(shows);
  const used = new Set();
  items.forEach(a => {
    let s = a.slug || 'news';
    if (used.has(s)) s += '-' + (used.size);
    used.add(s);
    a.slug = s;
    a.url = `/magazine/news/${s}/`;
  });
  items.forEach(newsArticlePage);

  const cardsHtml = items.map(a => `
    <article class="news-card">
      <a class="news-card-media" href="${esc(a.url)}">${a.image ? `<img loading="lazy" src="${esc(a.image)}" alt="${esc(a.title)}">` : ''}</a>
      <div class="news-card-body">
        <span class="news-card-kicker">${escText(a.kicker || 'חדשות')}</span>
        <h3 class="news-card-title"><a href="${esc(a.url)}">${escText(a.title)}</a></h3>
        <span class="news-card-date">${formatDate(a.date)}</span>
      </div>
    </article>`).join('\n');
  const idxBody = `
<article class="hub news-hub">
  <div class="wrap">
    <nav class="breadcrumb"><a href="/">בית</a> <span>›</span> <a href="/magazine/">מגזין</a> <span>›</span> <span class="current">חדשות</span></nav>
    <h1 class="hub-title">חדשות ועדכונים</h1>
    <p class="hub-intro">כל החדשות החמות מעולם ההופעות, ההצגות והתרבות בישראל: הכרזות על מופעים חדשים, פתיחת מכירות כרטיסים ועדכוני לוח. מתעדכן באופן שוטף.</p>
    <div class="news-grid">${cardsHtml || '<p>אין כרגע עדכונים חדשים. חזרו בקרוב.</p>'}</div>
  </div>
</article>`;
  const idxHtml = page({
    title: 'חדשות ועדכונים | איידיר כרטיסים',
    description: 'חדשות ועדכונים שוטפים מעולם ההופעות והתרבות בישראל: הכרזות מופעים, פתיחת מכירות כרטיסים ועדכוני לוח.',
    canonical: BRAND.domain + '/magazine/news/',
    head: breadcrumbSchema([{ name: 'בית', url: BRAND.domain + '/' }, { name: 'מגזין', url: BRAND.domain + '/magazine/' }, { name: 'חדשות', url: BRAND.domain + '/magazine/news/' }]),
    body: idxBody,
  });
  const nd = path.join(BRAND.outDir, 'magazine', 'news');
  ensureDir(nd);
  fs.writeFileSync(path.join(nd, 'index.html'), idxHtml, 'utf8');

  NEWS_ARTICLES = items;
  return items.length;
}

/* ------------------------------ דף הבית -------------------------------- */
// אזור "מהמגזין" בדף הבית: שלושה מדריכים שמתחלפים מדי יום. המגזין נבנה אחרי דף הבית, לכן ממלאים את המקום השמור אחריו
const HOME_MAG_SLOT = '<!--home-mag-->';
function fillHomeMagazine() {
  const f = path.join(BRAND.outDir, 'index.html');
  const pool = MAGAZINE_ARTICLES.filter(a => a.evergreen && a.image).sort((a, b) => a.slug.localeCompare(b.slug));
  const day = Math.floor(Date.parse(ymdStr(israelToday())) / 864e5);
  const picks = pool.length <= 3 ? pool : [0, 1, 2].map(i => pool[(day * 3 + i) % pool.length]);
  const block = picks.length ? `<section class="home-mag" id="home-mag">
      <div class="home-mag-head"><h2 class="section-title">מהמגזין</h2><a href="/magazine/">לכל הכתבות ›</a></div>
      <div class="home-mag-row">${picks.map(a => `
        <a class="home-mag-card" href="${esc(a.url)}"><img loading="lazy" src="${esc(a.image)}" alt=""><strong>${escText(a.title)}</strong><span>${escText(a.description)}</span></a>`).join('')}
      </div>
    </section>` : '';
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(HOME_MAG_SLOT, () => block), 'utf8');
}

function buildIndex(shows) {
  // שאלות ותשובות בעמוד הבית (FAQPage), לפי הנהלים הרשמיים של מערכת ההזמנות
  const homeFaq = hkFaqBlock([
    { q: 'איפה קונים כרטיסים למופעים, הצגות וקונצרטים בישראל?', a: 'באיידיר כרטיסים מרוכזים מופעים, הצגות, קונצרטים והופעות סטנדאפ מכל הארץ, עם מועדים, אולמות ומחירים מעודכנים. בוחרים מופע, לוחצים על "רכישת כרטיסים" ומשלימים את ההזמנה בקופת הכרטוס הרשמית, בעמוד תשלום מאובטח.' },
    { q: 'איך מוצאים הופעות לפי עיר, תאריך או אולם?', a: 'בעמוד הבית אפשר לחפש לפי שם אמן או מופע, ולסנן לפי סוג המופע, העיר, האולם והתאריך, כולל הופעות של השבוע והחודש הקרוב.' },
    { q: 'איך מקבלים את הכרטיסים אחרי ההזמנה?', a: 'הכרטיסים דיגיטליים עם ברקוד. מיד אחרי התשלום נשלח אישור למייל, ויום לפני המופע או ביום המופע נשלחת הודעת SMS עם הכרטיסים. אפשר לפתוח אותם גם באזור "ההזמנות שלי", ואין צורך באיסוף מקופה.' },
    { q: 'אפשר לבטל הזמנה?', a: 'אפשר לבטל עד 8 ימים קלנדריים לפני מועד האירוע. דמי הביטול הם 5% מסכום ההזמנה, ולא יותר מ 100 ₪. אם המפיק מבטל או משנה את המופע, מלוא הסכום מוחזר.' },
    { q: 'האם התשלום מאובטח ואפשר לשלם בתשלומים?', a: 'התשלום בכרטיס אשראי, בעמוד מאובטח ומוצפן שלא שומר את פרטי הכרטיס, ואפשר לפרוס את הסכום לתשלומים ללא ריבית.' },
  ], 'שאלות נפוצות על רכישת כרטיסים');
  const sections = [...new Set(shows.map(s => s.section).filter(Boolean))];
  const cities = [...new Set(shows.flatMap(s => (s.Seances || []).map(z => z.city)).filter(Boolean))];

  const cardList = shows.map(showCard);
  const cards = [...cardList.slice(0, 3), HOME_MAG_SLOT, ...cardList.slice(3)].join('\n');

  const sectionChips = sections.map(s =>
    `<button class="chip" data-filter="section" data-value="${esc(s)}">${escText(s)}</button>`).join('');

  // ערים: כפתורים רק לערים המובילות (שקיימות בנתונים) + תפריט נפתח לכל השאר
  const TOP_CITIES = ['תל אביב-יפו', 'ירושלים', 'חיפה', 'באר שבע', 'ראשון לציון', 'הרצליה', 'אשדוד'];
  const citySet = new Set(cities);
  const topCities = TOP_CITIES.filter(c => citySet.has(c));
  const citiesSorted = [...cities].sort((a, b) => a.localeCompare(b, 'he'));
  const topCityChips = topCities.map(c =>
    `<button class="chip" data-filter="city" data-value="${esc(c)}">${escText(c)}</button>`).join('');
  const cityOptions = citiesSorted.map(c =>
    `<option value="${esc(c)}">${escText(c)}</option>`).join('');

  // אולמות: 8 האולמות הנפוצים ביותר (נגזר דינמית מהנתונים), עם תווית מקוצרת
  const hallCount = {};
  shows.forEach(s => [...new Set((s.Seances || []).map(z => z.hall).filter(Boolean))]
    .forEach(h => { hallCount[h] = (hallCount[h] || 0) + 1; }));
  const topVenues = Object.entries(hallCount).sort((a, b) => b[1] - a[1]).slice(0, 8).map(e => e[0]);
  const venueLabel = h => h.split(/\s[-–—]\s|,/)[0].trim();
  const venueChips = topVenues.map(h =>
    `<button class="chip" data-filter="venue" data-value="${esc(h)}" title="${esc(h)}">${escText(venueLabel(h))}</button>`).join('');
  // רשימת כל האולמות (ייחודית, ממוינת) לתפריט נפתח
  const allVenues = Object.keys(hallCount).sort((a, b) => a.localeCompare(b, 'he'));
  const venueOptions = allVenues.map(h =>
    `<option value="${esc(h)}">${escText(h)}</option>`).join('');

  const body = `
<section class="hero">
  <div class="wrap hero-inner">
    <p class="hero-eyebrow">iDir · מדריך התרבות והבילוי</p>
    <h1 class="hero-title">${escText(BRAND.tagline)} <small>הופעות, הצגות וקונצרטים בישראל לפי תאריך, עיר ואולם</small></h1>
    <p class="hero-sub">
      ${escText(BRAND.identity)}
    </p>
    <p class="hero-sub"><a href="/magazine/"><strong>למגזין התרבות: כתבות ומדריכים ›</strong></a></p>
    ${todayIso() <= '2027-01-01' ? `<p class="hero-sub"><a href="/magazine/${encodeURI('סילבסטר-2027-איפה-חוגגים')}/"><strong>סילבסטר 2027: איפה חוגגים את השנה החדשה ›</strong></a></p>` : ''}
    <div class="search-box">
      <input id="q" type="search" placeholder="חפש אמן, מופע, אולם או עיר… (למשל: הבימה, תל אביב, שלום חנוך)" autocomplete="off" aria-label="חיפוש מופע">
    </div>
    <div class="date-quick" role="group" aria-label="סינון מהיר לפי תאריך">
      <button type="button" class="chip" data-filter="date" data-value="today" aria-pressed="false">היום</button>
      <button type="button" class="chip" data-filter="date" data-value="tomorrow" aria-pressed="false">מחר</button>
      <button type="button" class="chip" data-filter="date" data-value="weekend" aria-pressed="false" title="חמישי עד שבת">סוף השבוע</button>
      <button type="button" class="chip" data-filter="date" data-value="this-month" aria-pressed="false">החודש הקרוב</button>
    </div>
    <script>(function(){var d=document.querySelector('.date-quick');d.addEventListener('click',function(e){var b=e.target.closest('.chip');if(!b||window.__appReady)return;var p=window.__dq;if(p)p.classList.remove('is-active');window.__dq=p===b?null:b;if(window.__dq)b.classList.add('is-active');});})();</script>
  </div>
</section>

<main class="wrap main">
  <button type="button" id="filters-toggle" class="filters-toggle" aria-expanded="false" aria-controls="filters-panel"><span>סינון: קטגוריה, עיר, תאריך ואולם</span><span id="filters-count" class="filters-count" aria-label="מספר מסננים פעילים" hidden></span></button>
  <div class="filters" id="filters-panel">
    <div class="filter-row">
      <span class="filter-label">קטגוריות</span>
      <div class="chips">
        <button class="chip is-active" data-filter="section" data-value="">הכל</button>
        ${sectionChips}
      </div>
    </div>
    <div class="filter-row">
      <span class="filter-label">ערים</span>
      <div class="chips city-chips">
        <button class="chip is-active" data-filter="city" data-value="">הכל</button>
        ${topCityChips}
        <select id="city-select" class="city-select" aria-label="בחירת עיר מתוך כל הערים">
          <option value="">כל שאר הערים…</option>
          ${cityOptions}
        </select>
      </div>
    </div>
    <div class="filter-row">
      <span class="filter-label">מתי?</span>
      <div class="chips" id="date-chips">
        <button class="chip is-active" data-filter="date" data-value="all">הכל</button>
        <button class="chip" data-filter="date" data-value="today">היום</button>
        <button class="chip" data-filter="date" data-value="tomorrow">מחר</button>
        <button class="chip" data-filter="date" data-value="weekend">סוף השבוע הקרוב (חמישי עד שבת)</button>
        <button class="chip" data-filter="date" data-value="next-7">7 הימים הקרובים</button>
        <button class="chip" data-filter="date" data-value="this-month">החודש הקרוב</button>
      </div>
    </div>
    <div class="filter-row">
      <span class="filter-label">אולמות ותיאטרונים</span>
      <div class="chips venue-chips">
        <button class="chip is-active" data-filter="venue" data-value="">הכל</button>
        ${venueChips}
        <select id="venue-select" class="city-select venue-select" aria-label="בחירת אולם מתוך כל האולמות">
          <option value="">כל שאר האולמות…</option>
          ${venueOptions}
        </select>
      </div>
    </div>
    <button type="button" id="filters-done" class="btn btn-primary filters-done">הצג תוצאות</button>
  </div>

  <div class="results-head">
    <h2 class="section-title">מופעים קרובים</h2>
    <span id="count" class="results-count">${shows.length} מופעים</span>
  </div>

  <div id="grid" class="grid">
    ${cards}
  </div>
  <p id="empty" class="empty" hidden>לא נמצאו מופעים שתואמים לחיפוש.</p>
  <div id="load-more-wrap" class="load-more-wrap">
    <button id="load-more" class="btn btn-primary load-more-btn" type="button">טען מופעים נוספים</button>
  </div>
  ${homeFaq.html}
</main>

<script src="${assetUrl('app.js')}" defer></script>`;

  const siteSchema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': BRAND.domain + '/#website',
        url: BRAND.domain + '/',
        name: BRAND.nameHe,
        description: BRAND.identity,
        inLanguage: 'he',
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: BRAND.domain + '/?q={search_term_string}',
          },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'Organization',
        '@id': BRAND.domain + '/#organization',
        name: BRAND.nameHe,
        url: BRAND.domain + '/',
        description: BRAND.identity,
        logo: BRAND.domain + '/assets/logo.svg',
        email: 'contact@idir.co.il',
        contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: 'contact@idir.co.il', url: BRAND.domain + '/contact', availableLanguage: ['he', 'ru'] },
        sameAs: ['https://www.facebook.com/411583902229120', 'https://t.me/idir_israel'],
      },
    ],
  };

  const html = page({
    title: `${BRAND.nameHe} | הופעות, הצגות ותרבות בישראל`,
    description: 'מדריך התרבות והבילוי של ישראל: הופעות, הצגות, מוזיקה ומחול. מצאו את המופע הבא שלכם לפי תאריך, עיר ואולם, וקראו מדריכי תרבות במגזין.',
    canonical: BRAND.domain + '/',
    head: `<script type="application/ld+json">${JSON.stringify(siteSchema)}</script>${homeFaq.schema}`,
    body,
    alt: BRAND.altSite + '/',
  });

  fs.writeFileSync(path.join(BRAND.outDir, 'index.html'), html, 'utf8');
  build404(body.replace(HOME_MAG_SLOT, ''));
  buildThankYou(body.replace(HOME_MAG_SLOT, ''));
}

// עמוד תודה אחרי רכישה (/ok): בראבו מחזיר לכתובת הזו אחרי תשלום. בלעדיו הגולש קיבל 404
function buildThankYou(indexBody) {
  const faq = `/magazine/שאלות-נפוצות-רכישת-כרטיסים/`;
  const body = indexBody.replace(/<p class="hero-eyebrow">[\s\S]*?(?=<div class="search-box">)/,
    `<p class="hero-eyebrow">iDir · תודה על ההזמנה</p>
    <h1 class="hero-title">תודה! ההזמנה שלכם התקבלה</h1>
    <p class="hero-sub">הכרטיסים דיגיטליים ונשלחים אליכם במייל מיד אחרי התשלום, ויום לפני האירוע תגיע גם תזכורת ב-SMS. לא קיבלתם מייל? בדקו בתיבת הספאם. שאלות על ביטולים או קבלת כרטיסים? הכול ב<a href="${faq}">מדריך השאלות הנפוצות</a>. את ההזמנה אפשר לראות ולנהל ב<a href="https://idir.kartisim.co.il/bravo_heb/client/" rel="nofollow">אזור ההזמנות שלי</a>.</p>
    <p class="hero-sub">ובינתיים, אולי תמצאו כאן את הבילוי הבא:</p>
    `) + `\n<script>window.gtag&&gtag('event','thank_you_view',{page_location:location.href});</script>`;
  const html = page({
    title: `תודה על ההזמנה | ${BRAND.nameHe}`,
    description: 'ההזמנה התקבלה. הכרטיסים נשלחים במייל מיד אחרי התשלום.',
    canonical: BRAND.domain + '/ok',
    head: '<meta name="robots" content="noindex, follow">',
    body,
  });
  fs.writeFileSync(path.join(BRAND.outDir, 'ok.html'), html, 'utf8');
}

// עמוד 404: אותו חיפוש וסינון של דף הבית + "מופעים דומים" לפי הכתובת הישנה (קטגוריה + מילים מהסלאג).
// Cloudflare Pages מגיש dist/404.html עם סטטוס 404 לכל כתובת שלא קיימת (בלעדיו: דף הבית עם 200, soft 404).
function build404(indexBody) {
  const T = {
    "eyebrow": "iDir · העמוד לא נמצא",
    "h1": "המופע שחיפשת כבר הסתיים או שהעמוד הוסר",
    "sub": "אבל יש עוד הרבה מה לראות. חפשו אמן, מופע או עיר, או בחרו מתוך המופעים הדומים למטה.",
    "related": "מופעים דומים שאולי יעניינו אותך",
    "title": "העמוד לא נמצא",
    "desc": "העמוד שחיפשת לא נמצא. חפשו מופעים, הצגות וקונצרטים בכל הארץ."
  };
  const slugToSection = Object.fromEntries(Object.entries(CATEGORY_SLUGS).map(([sec, slug]) => [slug, sec]));
  const stop = ["כרטיסים","ולוח","הופעות"];
  let body = indexBody.replace(/<p class="hero-eyebrow">[\s\S]*?(?=<div class="search-box">)/,
    `<p class="hero-eyebrow">${escText(T.eyebrow)}</p>
    <h1 class="hero-title">${escText(T.h1)}</h1>
    <p class="hero-sub">${escText(T.sub)}</p>
    `);
  body = body.replace('<main class="wrap main">', `<main class="wrap main">
  <section id="related" class="related" hidden>
    <h2 class="section-title">${escText(T.related)}</h2>
    <div id="related-grid" class="grid"></div>
  </section>`);
  // רץ לפני app.js (defer): ממלא "מופעים דומים" וקובע #section כך ש-applyHash יסנן לאותה קטגוריה
  const script = `<script>(function(){
  var MAP=${JSON.stringify(slugToSection)}, STOP=${JSON.stringify(stop)};
  var parts=location.pathname.split('/').filter(Boolean).map(function(p){try{return decodeURIComponent(p)}catch(e){return p}});
  var section=MAP[parts[0]]||'';
  var words=(parts[1]||parts[0]||'').toLowerCase().split('-').filter(function(w){return w.length>2&&STOP.indexOf(w)<0});
  var cards=[].slice.call(document.querySelectorAll('#grid .card')).filter(function(c){return !c.classList.contains('is-soldout')});
  var scored=cards.map(function(c,i){
    var n=(c.getAttribute('data-name')||'').toLowerCase(), sc=0;
    words.forEach(function(w){if(n.indexOf(w)>-1)sc+=2;});
    if(section&&c.getAttribute('data-section')===section)sc+=1;
    return {c:c,s:sc,i:i};
  }).filter(function(x){return x.s>0;});
  scored.sort(function(a,b){return b.s-a.s||a.i-b.i;});
  var pick=scored.slice(0,6).map(function(x){return x.c;});
  if(!pick.length) pick=cards.slice(0,6);
  var rg=document.getElementById('related-grid');
  pick.forEach(function(c){rg.appendChild(c.cloneNode(true));});
  if(pick.length) document.getElementById('related').hidden=false;
  if(section&&!location.hash) history.replaceState(null,'',location.pathname+'#section='+encodeURIComponent(section));
})();</script>`;
  const appTag = `<script src="${assetUrl('app.js')}" defer></script>`;
  body = body.replace(appTag, script + '\n' + appTag);
  const html = page({
    title: `${T.title} | ${BRAND.nameHe}`,
    description: T.desc,
    canonical: BRAND.domain + '/',
    head: '<meta name="robots" content="noindex, follow">',
    body,
  });
  fs.writeFileSync(path.join(BRAND.outDir, '404.html'), html, 'utf8');
}

/* ----------------------------- דף מופע בודד ---------------------------- */
function seanceRow(show, s) {
  return `<tr data-start="${esc(seanceStart(s))}">
    <td data-th="תאריך">${formatDate(s.date)}</td>
    <td data-th="שעה">${formatTime(s.time)}</td>
    <td data-th="עיר">${escText(s.city)}</td>
    <td data-th="אולם">${venueUrlByHall[s.hall] ? `<a href="${esc(venueUrlByHall[s.hall])}">${escText(s.hall)}</a>` : escText(s.hall)}</td>
    <td data-th="מחיר">${priceLabel(s.priceMin, s.priceMax)}</td>
    <td data-th="הזמנה">${seanceSoldOut(s) ? `<span class="soldout">אזלו הכרטיסים</span>` : `<a class="btn btn-primary btn-sm" href="${esc(affiliateUrl(s.link))}" target="_blank" rel="noopener sponsored">להזמנת כרטיסים</a>`}</td>
  </tr>`;
}

// תת־טיפוס Schema.org מדויק לפי קטגוריה
const EVENT_TYPES = {
  'הופעות': 'MusicEvent',
  'הופעות ג\'אז ובלוז': 'MusicEvent',
  'הופעות מוזיקה קלאסית': 'MusicEvent',
  'הופעות רוק': 'MusicEvent',
  'אופרה': 'MusicEvent',
  'קונצרטים לילדים': 'MusicEvent',
  'הצגות': 'TheaterEvent',
  'הצגות ילדים': 'TheaterEvent',
  'מחזמר': 'TheaterEvent',
  'סטנד אפ': 'ComedyEvent',
  'הופעות מחול ובלט': 'DanceEvent',
};
function eventType(section) { return EVENT_TYPES[section] || 'Event'; }

// אזור זמן ישראל לתאריך מסוים (חסין DST: חורף +02:00 / קיץ +03:00)
function israelOffset(dateStr) {
  try {
    const utc = new Date(`${dateStr}T12:00:00Z`);
    const s = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', timeZoneName: 'longOffset' }).format(utc);
    const m = s.match(/GMT([+-]\d{1,2})(?::?(\d{2}))?/);
    if (!m) return '+02:00';
    const sign = m[1][0];
    const hh = String(Math.abs(parseInt(m[1], 10))).padStart(2, '0');
    const mm = m[2] || '00';
    return `${sign}${hh}:${mm}`;
  } catch (e) { return '+02:00'; }
}

// שעת סיום משוערת: 3 שעות אחרי ההתחלה, בפורמט ISO 8601 עם אזור זמן
function endDateTime(dateStr, timeStr) {
  const [y, mo, d] = String(dateStr).split('-').map(Number);
  const [hh, mm, ss] = String(timeStr || '20:00:00').split(':').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d, hh, mm, ss || 0));
  dt.setUTCHours(dt.getUTCHours() + 3);
  const p = n => String(n).padStart(2, '0');
  const eyd = `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
  return `${eyd}T${p(dt.getUTCHours())}:${p(dt.getUTCMinutes())}:${p(dt.getUTCSeconds())}${israelOffset(eyd)}`;
}

function eventSchema(show) {
  const type = eventType(show.section);
  const events = (show.Seances || []).map(s => ({
    '@context': 'https://schema.org',
    '@type': type,
    name: show.name,
    url: `${BRAND.domain}${show._url}`,
    description: stripTags(show.description).slice(0, 300),
    image: show.image,
    startDate: `${s.date}T${(s.time || '20:00:00')}${israelOffset(s.date)}`,
    endDate: endDateTime(s.date, s.time),
    performer: { '@type': 'PerformingGroup', name: show.name },
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: s.hall,
      address: {
        '@type': 'PostalAddress',
        streetAddress: s.address || s.hall,
        addressLocality: s.city,
        addressCountry: 'IL',
      },
    },
    offers: {
      '@type': 'Offer',
      url: affiliateUrl(s.link),
      price: s.priceMin,
      priceCurrency: 'ILS',
      availability: seanceSoldOut(s) ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
      validFrom: show.pubDate ? show.pubDate.replace(' ', 'T') : undefined,
    },
    organizer: { '@type': 'Organization', name: BRAND.nameHe, url: BRAND.domain },
  }));
  if (!events.length) return ''; // מופע ללא מועדים: אין Event תקין (חסר startDate)
  const payload = events.length === 1 ? events[0] : events;
  return `<script type="application/ld+json">${JSON.stringify(payload)}</script>`;
}

// קישורים פנימיים בעונת חנוכה: כל עמוד של הצגת חנוכה מקשר למדריך ולהצגות חנוכה נוספות
let HANUKKAH_SHOWS = [];
const isHanukkahShow = s => (s.filters || []).some(f => f && f.folder === 'hanukkah');
function hanukkahLinksSection(show) {
  if (!hanukkahSeason() || !isHanukkahShow(show)) return '';
  const myCities = new Set((show.Seances || []).map(x => x.city));
  const others = HANUKKAH_SHOWS.filter(s => s !== show && !showSoldOut(s))
    .map(s => ({ s, sc: (s.Seances || []).some(x => myCities.has(x.city)) ? 1 : 0 }))
    .sort((a, b) => b.sc - a.sc || String(a.s.dateFrom || '').localeCompare(String(b.s.dateFrom || '')))
    .slice(0, 6).map(x => x.s);
  if (!others.length) return '';
  return `<section class="wrap related hanukkah-more">
    <h2 class="section-title">עוד הצגות ומופעים לחנוכה ${HK.year}</h2>
    <div class="grid">
${others.map(showCard).join('\n')}
    </div>
    <p class="hanukkah-hub-link"><a href="${HANUKKAH_HUB}">כל הצגות חנוכה ${HK.year} לפי יום ועיר ›</a></p>
  </section>`;
}

// קישורים פנימיים: מופעים דומים בכל עמוד מופע (קטגוריה, אולם, עיר, תאריך)
let ALL_LIVE_SHOWS = [];
function relatedShowsSection(show) {
  const set = k => new Set((show.Seances || []).map(x => x[k]).filter(Boolean));
  const cities = set('city'), halls = set('hall');
  const myDate = String(show.dateFrom || '');
  const words = String(show.name).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3);
  const scored = ALL_LIVE_SHOWS.filter(s => s !== show && !showSoldOut(s)).map(s => {
    let sc = 0;
    if (s.section === show.section) sc += 3;
    if ((s.Seances || []).some(x => halls.has(x.hall))) sc += 2;
    if ((s.Seances || []).some(x => cities.has(x.city))) sc += 2;
    const n = String(s.name).toLowerCase();
    if (words.some(w => n.includes(w))) sc += 2;
    const dd = Math.abs(new Date(s.dateFrom || 0) - new Date(myDate || 0)) / 864e5;
    if (dd < 30) sc += 1;
    return { s, sc };
  }).filter(x => x.sc >= 3).sort((a, b) => b.sc - a.sc || String(a.s.dateFrom || '').localeCompare(String(b.s.dateFrom || '')));
  // גיוון: עד 2 כרטיסים מאותו אולם ראשי
  const perHall = {}, picks = [];
  for (const x of scored) {
    const h = (((x.s.Seances || [])[0] || {}).hall || '').split(/ [-—–] /)[0].replace(/ ?(Зал|זאל|אולם) .*/u, '').trim();
    if ((perHall[h] = (perHall[h] || 0) + 1) > 2) continue;
    picks.push(x.s); if (picks.length === 6) break;
  }
  if (!picks.length) return '';
  return `<section class="wrap related related-shows">
    <h2 class="section-title">עוד מופעים שאולי יעניינו אותך</h2>
    <div class="grid">
${picks.map(showCard).join('\n')}
    </div>
    <p class="hanukkah-hub-link"><a href="/${encodeURI(categorySlug(show.section))}/">לכל המופעים בקטגוריה ›</a></p>
  </section>`;
}

// מופעים עם תוכן ייחודי שיצאו מהפיד: העמוד נשאר (לא 404) עם התוכן ומופעים מאותה קטגוריה. 90 יום אחרי שנראו לאחרונה
const ENDED_KEEP_DAYS = 90;
function loadEndedShows(liveShows) {
  let arc = {};
  try { arc = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'archive', 'shows-archive.json'), 'utf8')); } catch (e) { return []; }
  const live = new Set(liveShows.map(x => String(x.id)));
  const today = new Date();
  const raw = Object.entries(arc)
    .filter(([id, a]) => !live.has(id) && ENRICHMENTS[id] && ENRICHMENTS[id].paragraph && (today - new Date(a.lastSeen)) / 864e5 <= ENDED_KEEP_DAYS)
    .map(([, a]) => a.show);
  const ended = applyFeedOverrides(normalizeShows(raw));
  assignShowUrls(ended);
  // מופע חי עם אותו שם ואותה כתובת (מזהה חדש בפיד): העמוד החי נשאר, "הסתיים" לא דורס אותו
  const liveUrls = new Set(liveShows.map(x => x._url));
  return ended.filter(s => !liveUrls.has(s._url));
}
// מופע שהסתיים בלי תוכן ייחודי, כשאותה הפקה עדיין בלוח במועדים אחרים (למשל אותה הצגה בתיאטרון אחר):
// עמוד "הסתיים" שמפנה להפקות החיות, ל-90 יום. כל השאר מקבלים הפניה לקטגוריה.
const showBaseName = n => String(n || '').split(/ - | – | — |:/)[0].trim();
// תחילית כללית (שנה, חג, פסטיבל) היא לא אותה הפקה: "חנוכה 2026: סינדרלה" ו"חנוכה 2026: מיני מאוס"
const GENERIC_BASE = /\d{4}|חנוכה|סוכות|פסח|פסטיבל|Ханука|Суккот|Песах|Фестивал/i;
function loadSiblingEnded(liveShows) {
  let past = {};
  try { past = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'archive', 'past-shows.json'), 'utf8')); } catch (e) { return []; }
  const live = new Set(liveShows.map(x => String(x.id)));
  const liveUrls = new Set(liveShows.map(x => x._url));
  const byBase = {};
  for (const s of liveShows) { const b = showBaseName(s.name); if (b.split(' ').filter(Boolean).length >= 2 && !GENERIC_BASE.test(b) && !showSoldOut(s)) (byBase[b] = byBase[b] || []).push(s); }
  const today = new Date();
  const out = Object.entries(past)
    .filter(([id, p]) => !live.has(id) && !ENDED_KEPT_IDS.has(id) && p.name && byBase[showBaseName(p.name)] && (today - new Date(p.lastSeen)) / 864e5 <= ENDED_KEEP_DAYS)
    .map(([id, p]) => ({ id, name: p.name, section: p.section, Seances: [] }));
  normalizeShows(out);
  assignShowUrls(out);
  return out.filter(s => !liveUrls.has(s._url)).map(s => Object.assign(s, { _siblings: byBase[showBaseName(s.name)] }));
}
function buildSiblingEnded(list) {
  for (const show of list) {
    const base = showBaseName(show.name);
    const sibs = show._siblings.slice().sort((a, b) => String(a.dateFrom || '').localeCompare(String(b.dateFrom || ''))).slice(0, 6);
    const nm = dashToComma(show.name);
    const body = `
<nav class="breadcrumb wrap">
  <a href="/">בית</a> <span>›</span> <a href="/${categorySlug(show.section)}/">${escText(show.section)}</a> <span>›</span> <span class="current">${escText(nm)}</span>
</nav>
<article class="show-page show-ended">
  <section class="wrap show-hero">
    <div class="show-hero-body">
      <h1>${escText(nm)}</h1>
      <div class="ended-notice"><strong>המועדים של ההפקה הזו הסתיימו</strong><p>בלוח ההופעות יש עוד מועדים קרובים של ${escText(base)}:</p></div>
    </div>
  </section>
  <section class="wrap related related-shows">
    <h2 class="section-title">${escText(base)}: מועדים שאפשר להזמין עכשיו</h2>
    <div class="grid">
${sibs.map(showCard).join('\n')}
    </div>
    <p class="hanukkah-hub-link"><a href="/${encodeURI(categorySlug(show.section))}/">לכל המופעים בקטגוריה ›</a></p>
  </section>
</article>`;
    const html = page({ title: `${nm} | ההופעות הסתיימו`, description: `המועדים של ${nm} הסתיימו. בלוח ההופעות יש עוד מועדים קרובים של ${base}, עם קישור להזמנה.`.slice(0, 160), canonical: `${BRAND.domain}${show._url}`, body });
    const dir = path.join(BRAND.outDir, ...show._dir.split('/'));
    ensureDir(dir);
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
  }
}
function buildEndedShows(ended) {
  for (const show of ended) {
    const e = ENRICHMENTS[String(show.id)];
    const canonical = `${BRAND.domain}${show._url}`;
    const related = relatedShowsSection(show).replace(/<h2 class="section-title">[^<]*<\/h2>/, '<h2 class="section-title">מופעים שאפשר להזמין עכשיו</h2>');
    const body = `
<nav class="breadcrumb wrap">
  <a href="/">בית</a> <span>›</span> <a href="/${categorySlug(show.section)}/">${escText(show.section)}</a> <span>›</span> <span class="current">${escText(show.name)}</span>
</nav>
<article class="show-page show-ended">
  <section class="wrap show-hero">
    <div class="show-hero-body">
      <h1>${escText(show.name)}</h1>
      <div class="ended-notice"><strong>ההופעות של המופע הזה הסתיימו כרגע</strong><p>כשיתפרסמו תאריכים חדשים הם יופיעו כאן. בינתיים, הנה מופעים דומים שאפשר להזמין אליהם כרטיסים:</p></div>
    </div>
  </section>
  ${related}
  <section class="wrap show-enrichment">
    <h2>על ${escText(show.name)}</h2>
    <p class="show-enrichment-lead">${escText(e.paragraph)}</p>
    <p class="hanukkah-hub-link"><a href="/${encodeURI(categorySlug(show.section))}/">לכל המופעים בקטגוריה ›</a></p>
  </section>
</article>`;
    const html = page({ title: `${show.name} | ההופעות הסתיימו`, description: stripTags(e.paragraph).slice(0, 155), canonical, head: show.image ? `<meta property="og:image" content="${esc(show.image)}">` : '', body, match: false });
    const dir = path.join(BRAND.outDir, ...show._dir.split('/'));
    ensureDir(dir);
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
  }
}

function buildShow(show) {
  const cities = [...new Set((show.Seances || []).map(s => s.city).filter(Boolean))];
  const rows = (show.Seances || []).map(s => seanceRow(show, s)).join('\n');
  const canonical = `${BRAND.domain}${show._url}`;
  const sold = showSoldOut(show);

  // פסקה פותחת עובדתית מותאמת AI Overviews (נשאבת דינמית מהפיד)
  const se0 = firstUpcomingSeance(show);
  const leadDate = (se0.date || show.dateFrom) ? formatDate(se0.date || show.dateFrom) : '';
  const leadTime = se0.time ? formatTime(se0.time) : '';
  const leadVenue = se0.hall ? escText(se0.hall) : '';
  const leadCity = se0.city ? escText(se0.city) : (cities[0] ? escText(cities[0]) : '');
  const leadPrice = Number(show.priceMin) ? `${Number(show.priceMin)} ₪` : '';
  const aiLede = sold
    ? `המופע ${escText(show.name)}${leadVenue ? ` מתקיים ב${leadVenue}` : ''}${leadCity ? `, ${leadCity}` : ''}. הכרטיסים למופע אזלו כרגע.`
    : `המופע ${escText(show.name)} יתקיים${leadDate ? ` בתאריך ${leadDate}` : ''}${leadTime ? ` בשעה ${leadTime}` : ''}${leadVenue ? ` ב${leadVenue}` : ''}${leadCity ? `, ${leadCity}` : ''}. כרטיסים זמינים להזמנה באתר${leadPrice ? ` החל ממחיר של ${leadPrice}` : ''}.`;
  const seo = SHOW_SEO[String(show.id)];
  const metaDesc = seo ? clipDesc(unent(stripTags(aiLede))) : showMetaDesc(show, aiLede);


  // סיכום לוח ההופעות (מחושב מהפיד, תמיד עדכני): מספר הופעות, ערים וטווח תאריכים
  const sesSorted = (show.Seances || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const sumCities = [...new Set(sesSorted.map(z => z.city).filter(Boolean))];
  const dm = d => new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(String(d).slice(0, 10) + 'T00:00:00Z'));
  const scheduleSummary = (!sold && sesSorted.length > 1)
    ? ` בסך הכול ${sesSorted.length} הופעות${sumCities.length > 1 ? ` ב-${sumCities.length} ערים (${sumCities.slice(0, 6).join(', ')}${sumCities.length > 6 ? ' ועוד' : ''})` : ''}, בין ${dm(sesSorted[0].date)} ל-${dm(sesSorted[sesSorted.length - 1].date)}.`
    : '';

  const body = `
<nav class="breadcrumb wrap">
  <a href="/">בית</a> <span>›</span> <a href="/${categorySlug(show.section)}/">${escText(show.section)}</a> <span>›</span> <span class="current">${escText(show.name)}</span>
</nav>

<article class="show">
  <div class="show-hero">
    <div class="wrap show-hero-inner">
      <div class="show-cover">
        <img src="${esc(show.image)}" alt="${esc(show.name)}">
      </div>
      <div class="show-head">
        <span class="pill">${escText(show.section)}</span>
        <h1 class="show-title">${escText(dashToComma(show.name))}</h1>
        <p class="show-announce">${escText(show.announce || '')}</p>
        ${artistUrlByName[show.name] ? `<p class="show-artist-link"><a href="${esc(artistUrlByName[show.name])}">כל ההופעות של ${escText(show.name)} ›</a></p>` : ''}
        <div class="show-facts">
          <div class="fact"><span class="fact-k">מועדים</span><span class="fact-v">${formatDate(show.dateFrom)}</span></div>
          <div class="fact"><span class="fact-k">מיקום</span><span class="fact-v">${cities.length ? cities.map(c => cityUrlByCity[c] ? `<a href="${cityUrlByCity[c]}">${escText(c)}</a>` : escText(c)).join(' · ') : 'יפורסם'}</span></div>
          <div class="fact"><span class="fact-k">מחיר</span><span class="fact-v">${priceLabel(show.priceMin, show.priceMax)}</span></div>
        </div>
        ${sold ? `<span class="btn btn-soldout btn-lg">אזלו הכרטיסים</span>` : `<a class="btn btn-primary btn-lg" href="#seances">להזמנת כרטיסים</a>`}
      </div>
    </div>
  </div>

  <div class="wrap show-grid">
    <section class="show-desc">
      <p class="show-lead">${aiLede}${escText(scheduleSummary)}</p>
      <h2>על המופע</h2>
      <div class="rte">${safeHtml(show.description)}</div>
      ${showGuidesBlock(show)}
      ${crossLinkBlock(show)}
    </section>

    <aside class="show-aside">
      <div class="aside-card">
        <span class="aside-price-k">מחיר כרטיס</span>
        <span class="aside-price-v${sold ? ' soldout' : ''}">${sold ? 'אזלו הכרטיסים' : priceLabel(show.priceMin, show.priceMax)}</span>
        ${sold ? `<span class="btn btn-soldout btn-block">אזלו הכרטיסים</span>` : `<a class="btn btn-primary btn-block" href="#seances">בחירת מועד</a>`}
        <p class="aside-note">${sold ? 'המופע אזל' : 'רכישת כרטיסים'}</p>
        <p class="faq-hint">שאלות על ביטולים או קבלת כרטיסים? <a href="/magazine/שאלות-נפוצות-רכישת-כרטיסים/">מדריך השאלות הנפוצות ›</a></p>
      </div>
    </aside>
  </div>
${enrichmentSection(show)}
  <section id="seances" class="wrap seances">
    <h2>מועדים וכרטיסים</h2>
    <div class="table-wrap">
      <table class="seance-table">
        <thead>
          <tr><th>תאריך</th><th>שעה</th><th>עיר</th><th>אולם</th><th>מחיר</th><th></th></tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    </div>
    <p class="faq-hint faq-hint-center">שאלות על ביטולים או קבלת כרטיסים? <a href="/magazine/שאלות-נפוצות-רכישת-כרטיסים/">קראו במדריך השאלות הנפוצות ›</a></p>
  </section>
${hanukkahLinksSection(show) || relatedShowsSection(show)}
${cityMoreSection(show)}
  ${sold ? '' : `<div class="mobile-cta"><a class="mobile-cta-btn" href="#seances">הזמן כרטיסים עכשיו ›</a></div>`}
</article>`;

  const html = page({
    title: seo ? seo.title(String(se0.date || show.dateFrom || CUR_YEAR).slice(0, 4)) : `${show.name} | כרטיסים להופעות ${CUR_YEAR}`,
    description: metaDesc,
    canonical,
    head: eventSchema(show) +
      `\n<meta property="og:image" content="${esc(show.image)}">`,
    body,
    alt: altUrlOf(show),
    match: false,
  });

  const dir = path.join(BRAND.outDir, ...show._dir.split('/'));
  ensureDir(dir);
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
}

/* --------------------------- אינדקס חיפוש ------------------------------ */
function buildSearchIndex(shows) {
  const index = shows.map(s => {
    const cities = [...new Set((s.Seances || []).map(z => z.city).filter(Boolean))];
    return {
      id: s.id,
      name: s.name,
      section: s.section,
      image: s.image,
      priceMin: s.priceMin,
      priceMax: s.priceMax,
      dateFrom: s.dateFrom,
      dateTo: s.dateTo,
      dates: [...new Set((s.Seances || []).map(z => z.date).filter(Boolean))],
      cities,
      url: s._url,
      announce: stripTags(s.announce || s.description).slice(0, 120),
    };
  });
  ensureDir(path.join(BRAND.outDir, 'data'));
  fs.writeFileSync(path.join(BRAND.outDir, 'data', 'search-index.json'),
    JSON.stringify(index, null, 2), 'utf8');
}

/* --------------------------- מפת אתר ורובוטס --------------------------- */
function buildSitemap(shows) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: BRAND.domain + '/', pri: '1.0' },
    ...HUB_PAGES.map(p => ({ loc: `${BRAND.domain}/${p.slug}`, pri: '0.9' })),
    ...CITY_PAGES.filter(p => CITY_INDEXED.has(p.slug)).map(p => ({ loc: `${BRAND.domain}/${p.slug}/`, pri: '0.9' })),
    ...[...KIDS_INDEXED].map(slug => ({ loc: `${BRAND.domain}/${slug}/`, pri: '0.8' })),
    ...[...HK_INDEXED].map(slug => ({ loc: `${BRAND.domain}/${slug}/`, pri: slug === HK_SLUG ? '0.9' : '0.8' })),
    ...GENRE_PAGES.map(p => ({ loc: `${BRAND.domain}${p.url}`, pri: '0.8' })),
    { loc: `${BRAND.domain}/רשימת-אמנים/`, pri: '0.7' },
    ...ARTIST_REGISTRY.map(a => ({ loc: `${BRAND.domain}${encodeURI(a.url)}`, pri: '0.7' })),
    ...VENUE_REGISTRY.map(v => ({ loc: `${BRAND.domain}${encodeURI(v.url)}`, pri: '0.7' })),
    { loc: `${BRAND.domain}/magazine/`, pri: '0.7' },
    ...MAGAZINE_ARTICLES.map(a => ({ loc: `${BRAND.domain}${encodeURI(a.url)}`, pri: '0.6' })),
    ...LANDING_PAGES.map(a => ({ loc: `${BRAND.domain}${encodeURI(a.url)}`, pri: '0.8' })),
    { loc: `${BRAND.domain}/magazine/news/`, pri: '0.7' },
    ...NEWS_ARTICLES.map(a => ({ loc: `${BRAND.domain}${encodeURI(a.url)}`, pri: '0.6' })),
    ...shows.map(s => ({ loc: `${BRAND.domain}${encodeURI(s._url)}`, pri: '0.8' })),
    ...STATIC_SLUGS.map(slug => ({ loc: `${BRAND.domain}/${slug}`, pri: '0.4' })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>${u.pri}</priority>
  </url>`).join('\n')}
</urlset>`;
  fs.writeFileSync(path.join(BRAND.outDir, 'sitemap.xml'), xml, 'utf8');

  const robots = `User-agent: *
Allow: /

Sitemap: ${BRAND.domain}/sitemap.xml
`;
  fs.writeFileSync(path.join(BRAND.outDir, 'robots.txt'), robots, 'utf8');
}

/* ------------------------------ ads.txt (AdSense) --------------------- */
function buildAdsTxt() {
  fs.writeFileSync(path.join(BRAND.outDir, 'ads.txt'), BRAND.adsTxt + '\n', 'utf8');
}

/* ------------------------------ אימות Bing Webmaster ------------------- */
function buildBingAuth() {
  const xml = `<?xml version="1.0"?>
<users>
	<user>84919E5223369CB1E1E5CB1A50CED563</user>
</users>
`;
  fs.writeFileSync(path.join(BRAND.outDir, 'BingSiteAuth.xml'), xml, 'utf8');
  // מפתח IndexNow (Bing / Yandex): הקובץ מוכיח שהאתר שלנו. הפינג עצמו נשלח מ-indexnow.js ב-GitHub Actions
  const key = fs.readFileSync(path.join(__dirname, 'indexnow-key.txt'), 'utf8').trim();
  fs.writeFileSync(path.join(BRAND.outDir, key + '.txt'), key, 'utf8');
}

/* ------------------------------ llms.txt (מפה לכלי AI) ---------------- */
// רק נתונים מהפיד ומהגדרות העמודים, בלי מקפים (חוק ברזל 2)
function buildLlmsTxt(shows) {
  const clean = t => unent(stripTags(String(t || '').replace(/&nbsp;/g, ' '))).replace(/\s+[—–-]+\s+/g, ', ').replace(/[—–]/g, ' ').replace(/\s+/g, ' ').trim();
  const head = t => clean(String(t).split(' | ')[0]);
  const today = ymdStr(israelToday());
  const sections = {};
  shows.forEach(s => { sections[s.section] = (sections[s.section] || 0) + 1; });
  const upcoming = shows
    .map(s => ({ s, z: (s.Seances || []).filter(z => String(z.date) >= today).sort((a, b) => String(a.date).localeCompare(String(b.date)))[0] }))
    .filter(x => x.z && ENRICHMENTS[String(x.s.id)] && ENRICHMENTS[String(x.s.id)].paragraph)
    .sort((a, b) => String(a.z.date).localeCompare(String(b.z.date)))
    .slice(0, 40);
  const ddmm = d => { const [y, m, dd] = String(d).split('-'); return `${+dd}.${+m}.${y}`; };
  const txt = `# ${BRAND.nameHe} (idir.co.il)

> ${BRAND.identity} בלוח: מוזיקה, תיאטרון, הצגות ילדים, מחול, קלאסי, סטנדאפ ותערוכות (${shows.length} מופעים בלוח). המועדים, האולמות והמחירים מתעדכנים מהקופה הרשמית פעמיים ביום. הזמנת הכרטיסים נעשית בקופה הרשמית, דרך הקישור בעמוד של כל מופע. גרסה ברוסית: ${BRAND.altSite}

## עמודים מרכזיים
- [דף הבית](${BRAND.domain}/): כל הלוח עם סינון לפי תאריך, עיר וסוג מופע
${HUB_PAGES.map(p => `- [${head(p.title)}](${BRAND.domain}/${p.slug}): ${clean(p.desc)}`).join('\n')}

## קטגוריות
${Object.entries(sections).sort((a, b) => b[1] - a[1]).map(([sec, n]) => `- [${clean(sec)}](${BRAND.domain}/${categorySlug(sec)}/): ${n}`).join('\n')}

## ערים
${CITY_PAGES.map(c => `- [${clean(c.h1)}](${BRAND.domain}/${c.slug}/)`).join('\n')}

## מופעים קרובים
${upcoming.map(({ s, z }) => `- [${clean(s.name)}](${BRAND.domain}${s._url}): ${ddmm(z.date)}${z.city ? ', ' + clean(z.city) : ''}`).join('\n')}

## מידע
- [אודות](${BRAND.domain}/about)
- [יצירת קשר](${BRAND.domain}/contact)
- [תנאי שימוש](${BRAND.domain}/terms)
`;
  fs.writeFileSync(path.join(BRAND.outDir, 'llms.txt'), txt, 'utf8');
}

/* --- הפניות 301 מהמבנה הישן למבנה ההיררכי החדש ---
   Cloudflare מסיר .html ב-308 לפני _redirects, לכן המקור הוא הצורה הנקייה /shows/[id]. --- */
// מופעים שיצאו מהפיד ואין להם עמוד "הסתיים" (בלי תוכן ייחודי): הפניית 301 לקטגוריה שלהם במקום 404,
// כדי לא לאבד את החשיפות בגוגל. נשמר שנה מהפעם האחרונה שהמופע נראה בפיד.
let ENDED_KEPT_IDS = new Set();
function endedRedirectLines(liveShows, maxLines) {
  let past = {};
  try { past = JSON.parse(fs.readFileSync(path.join(__dirname, 'content', 'archive', 'past-shows.json'), 'utf8')); } catch (e) { return []; }
  const live = new Set(liveShows.map(x => String(x.id)));
  const liveUrls = new Set(liveShows.map(x => x._url));
  const today = new Date();
  const gone = Object.entries(past)
    .filter(([id, p]) => !live.has(id) && !ENDED_KEPT_IDS.has(id) && p.name && (today - new Date(p.lastSeen)) / 864e5 <= 365)
    .sort((x, y) => String(y[1].lastSeen).localeCompare(String(x[1].lastSeen)))
    .map(([id, p]) => ({ id, name: p.name, section: p.section, Seances: [] }));
  normalizeShows(gone);
  assignShowUrls(gone);
  const lines = [];
  for (const s of gone) {
    if (liveUrls.has(s._url)) continue;
    const dest = '/' + encodeURI(categorySlug(s.section)) + '/';
    if (lines.length >= maxLines) break;
    lines.push(`${encodeURI(s._url)} ${dest} 301`);
  }
  // הצורה הישנה /shows/ID רק אם נשאר מקום (הכתובות היפות קודמות)
  for (const s of gone) {
    if (liveUrls.has(s._url)) continue;
    if (lines.length >= maxLines) break;
    lines.push(`/shows/${s.id} /${encodeURI(categorySlug(s.section))}/ 301`);
  }
  return lines;
}
function buildRedirects(shows) {
  const lines = [];
  for (const s of shows) {
    const dest = encodeURI(s._url);
    lines.push(`/shows/${s.id} ${dest} 301`);        // הצורה הנקייה (שורות ה-.html הוסרו 16.11 לבקשת יוסי, כדי לפנות מקום למופעים שהסתיימו)
  }
  // הפניות 301 מכתבות מגזין שהסלאג שלהן שונה (מאנגלית לעברית)
  for (const m of MAGAZINE_REDIRECTS) {
    const dest = `/magazine/${encodeURI(m.to)}/`;
    lines.push(`/magazine/${m.from} ${dest} 301`);
    lines.push(`/magazine/${m.from}/ ${dest} 301`);
  }
  // עמודי נחיתה במגזין שאוחדו (301 מהעמוד שבוטל לעמוד שנשאר)
  for (const m of MERGED_LANDING_REDIRECTS) {
    const dest = `/magazine/${encodeURI(m.to)}/`;
    lines.push(`/magazine/${encodeURI(m.from)} ${dest} 301`);
    lines.push(`/magazine/${encodeURI(m.from)}/ ${dest} 301`);
  }
  // כתובות קצרות לסרטונים (302, עונתי): idir.co.il/חנוכה
  for (const k of ["חנוכה","hanukkah"]) {
    const dest = '/magazine/' + encodeURI('הצגות-חנוכה-2026') + '/?utm_source=video&utm_medium=short_link&utm_campaign=hanukkah2026';
    lines.push(`/${encodeURI(k)} ${dest} 302`);
    lines.push(`/${encodeURI(k)}/ ${dest} 302`);
  }
  // כתובות קצרות לפורים ולפסח 2027 (302, עונתי): idir.co.il/purim, idir.co.il/pesach
  for (const [keys, slug] of [[["purim","פורים"], 'הופעות-פורים-2027'], [["pesach","passover","פסח"], 'הופעות-פסח-2027']]) for (const k of keys) {
    const dest = '/magazine/' + encodeURI(slug) + '/';
    lines.push(`/${encodeURI(k)} ${dest} 302`);
    lines.push(`/${encodeURI(k)}/ ${dest} 302`);
  }
  // אתר המאמרים הישן של idir (2007 עד 2014): עשרות אלפי כתובות /articles/... עם קישורים חיצוניים. 301 לדף הבית במקום 404
  lines.push('/articles/* / 301');
  lines.push('/articlerss* / 301');
  const fixed = lines.slice();
  lines.push(...endedRedirectLines(shows, 1950 - lines.length));
  fs.writeFileSync(path.join(BRAND.outDir, '_redirects'), lines.join('\n') + '\n', 'utf8');
  // אותן הפניות, בלי מגבלת 2000, לרשת הביטחון ב-functions/_middleware.js (נקראת רק כשיש 404)
  const map = {};
  for (const l of [...fixed, ...endedRedirectLines(shows, Infinity)]) {
    const [from, to, code] = l.split(' ');
    if (!from || from.includes('*')) continue;
    let k; try { k = decodeURI(from); } catch (e) { continue; }
    if (!map[k]) map[k] = [to, Number(code) || 301];
  }
  ensureDir(path.join(BRAND.outDir, 'data'));
  fs.writeFileSync(path.join(BRAND.outDir, 'data', 'redirects-map.json'), JSON.stringify(map), 'utf8');
  // הפונקציה רצה רק על עמודים, לא על קבצי עיצוב, תמונות ונתונים
  fs.writeFileSync(path.join(BRAND.outDir, '_routes.json'), JSON.stringify({ version: 1, include: ['/*'], exclude: ['/assets/*', '/data/*', '/_redirects', '/robots.txt', '/sitemap.xml', '/ads.txt', '/llms.txt'] }), 'utf8');
  console.log(`· מפת הפניות לרשת הביטחון: ${Object.keys(map).length}`);
}

/* ------------------------------ נכסים (CSS/JS) ------------------------- */
function buildAssets() {
  const outAssets = path.join(BRAND.outDir, 'assets');
  ensureDir(outAssets);
  fs.writeFileSync(path.join(outAssets, 'styles.css'), STYLES, 'utf8');
  fs.writeFileSync(path.join(outAssets, 'app.js'), APP_JS, 'utf8');
  fs.writeFileSync(path.join(outAssets, 'accessibility.js'), A11Y_JS, 'utf8');
  fs.writeFileSync(path.join(outAssets, 'live.js'), LIVE_JS, 'utf8');
  // העתקת קבצים סטטיים מתיקיית המקור assets/ (לוגו וכו')
  const srcAssets = path.join(__dirname, 'assets');
  if (fs.existsSync(srcAssets)) {
    for (const f of fs.readdirSync(srcAssets)) {
      fs.copyFileSync(path.join(srcAssets, f), path.join(outAssets, f));
    }
  }
}

const STYLES = `:root{
  --bg:#f7f4f0; --card:#ffffff; --ink:#181320; --muted:#7a7385;
  --line:#ece7e1; --plum:#6d1f4b; --plum-d:#57173b; --gold:#bf9b48; --gold-d:#a07f2e;
  --accent:linear-gradient(135deg,#6d1f4b 0%,#a63a63 55%,#bf9b48 130%);
  --shadow:0 10px 30px rgba(24,19,32,.08); --shadow-sm:0 4px 14px rgba(24,19,32,.06);
  --radius:18px; --wrap:1160px;
}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);
  font-family:'Heebo','Assistant',system-ui,'Segoe UI',Arial,sans-serif;
  font-size:16px;line-height:1.6;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
img{max-width:100%;display:block}
.wrap{max-width:var(--wrap);margin-inline:auto;padding-inline:20px;width:100%}

/* header */
.site-header{position:sticky;top:0;z-index:50;background:rgba(247,244,240,.85);
  backdrop-filter:saturate(140%) blur(10px);border-bottom:1px solid var(--line)}
.header-inner{display:flex;align-items:center;justify-content:space-between;height:68px}
.brand{display:flex;align-items:center;gap:10px}
.site-logo{height:40px;width:auto;max-width:100%;display:block}
@media(max-width:560px){.site-logo{height:34px}}
.top-nav{display:flex;gap:20px;align-items:center}
.top-nav a{color:var(--muted);font-weight:600}
.top-nav a:hover{color:var(--plum)}
.top-nav .lang-switch{border:1px solid var(--line);border-radius:999px;padding:5px 12px;font-size:13px;color:var(--plum)}
.top-nav .lang-switch:hover{background:var(--plum);color:#fff;border-color:var(--plum)}

/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;
  border:0;cursor:pointer;font-family:inherit;font-weight:700;border-radius:12px;
  padding:12px 20px;font-size:15px;transition:transform .12s ease,box-shadow .2s ease;white-space:nowrap}
.btn-primary{background:var(--accent);color:#fff;box-shadow:0 8px 20px rgba(109,31,75,.28)}
.btn-primary:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(109,31,75,.35)}
.btn-sm{padding:9px 14px;font-size:14px;border-radius:10px}
.btn-lg{padding:15px 30px;font-size:17px}
.btn-block{width:100%}

/* hero */
.hero{background:
  radial-gradient(1200px 400px at 90% -10%,rgba(191,155,72,.16),transparent 60%),
  radial-gradient(900px 380px at 0% 0%,rgba(109,31,75,.14),transparent 55%);
  border-bottom:1px solid var(--line)}
.hero-inner{padding:64px 20px 54px;text-align:center}
.hero-eyebrow{color:var(--gold-d);font-weight:700;letter-spacing:.5px;margin:0 0 10px;text-transform:uppercase;font-size:13px}
.hero-title{font-size:clamp(28px,5vw,46px);line-height:1.15;margin:0 0 14px;font-weight:800}
.hero-sub{color:var(--muted);max-width:640px;margin:0 auto 26px;font-size:17px;text-align:start;line-height:1.7}
.hero-sub strong{color:var(--ink);font-weight:700}
.search-box{max-width:560px;margin-inline:auto}
.search-box input{width:100%;padding:16px 20px;border-radius:16px;border:1px solid var(--line);
  background:var(--card);font-family:inherit;font-size:17px;box-shadow:var(--shadow-sm);outline:none}
.date-quick{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:14px}
.date-quick .chip{padding:9px 16px}
@media(max-width:480px){.date-quick{gap:6px}.date-quick .chip{padding:9px 12px;font-size:13.5px}}
.search-box input:focus{border-color:var(--plum);box-shadow:0 0 0 4px rgba(109,31,75,.12)}

/* filters */
.main{padding-block:34px 60px}
.filters{display:flex;flex-direction:column;gap:14px;margin-bottom:26px}
.filter-row{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.filter-label{font-weight:700;color:var(--muted);min-width:70px;font-size:14px}
.chips{display:flex;gap:9px;flex-wrap:wrap}
.chip{border:1px solid var(--line);background:var(--card);color:var(--ink);
  padding:8px 15px;border-radius:999px;cursor:pointer;font-family:inherit;font-weight:600;
  font-size:14px;transition:all .15s ease}
.chip:hover{border-color:var(--plum);color:var(--plum)}
.chip.is-active{background:var(--plum);border-color:var(--plum);color:#fff}
.venue-chips .chip{max-width:210px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

.hanukkah-more{margin-top:34px}
.ended-notice{margin-top:14px;padding:16px 18px;border-radius:12px;background:rgba(255,200,61,.12);border:1px solid rgba(255,200,61,.45)}
.ended-notice p{margin:6px 0 0}
.hanukkah-hub-link{margin-top:16px;font-weight:700;text-align:center}
.related{margin-bottom:34px;padding-bottom:30px;border-bottom:1px solid var(--line)}
.card.is-more{display:none}
.hk-days{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:18px 0 6px}
.hk-days-label{font-weight:700;margin-inline-end:4px}
.card.hk-out,.hk-section.hk-out{display:none!important}
.hk-section{margin-top:26px}
.y-month{scroll-margin-top:80px}
.y-months a.chip{text-decoration:none;display:inline-block}
.y-months a.chip.hk-out{display:none}
@media (max-width:640px){.y-months,.y-secs{flex-wrap:nowrap;overflow-x:auto;padding-bottom:6px;margin-inline:-16px;padding-inline:16px;scrollbar-width:none}.y-months .chip,.y-secs .chip,.y-months .hk-days-label,.y-secs .hk-days-label{flex:0 0 auto;white-space:nowrap}}
.hk-section .section-title .results-count{font-size:.8em;font-weight:400}
.hk-faq{margin-top:34px}
.more-wrap{text-align:center;margin:22px 0 8px}
.related .section-title{margin-bottom:16px}
.filters-toggle,.filters-done{display:none}
@media(max-width:767px){
  .filters-toggle{display:flex;align-items:center;gap:10px;width:100%;padding:13px 16px;margin-bottom:16px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);font:inherit;font-weight:700;font-size:15px;cursor:pointer;box-shadow:var(--shadow-sm)}
  .filters-toggle>span:first-child{flex:1;text-align:start}
  .filters-toggle::after{content:'';width:8px;height:8px;border-right:2px solid var(--plum);border-bottom:2px solid var(--plum);transform:rotate(45deg);margin-top:-4px;transition:transform .2s}
  .filters-toggle[aria-expanded="true"]::after{transform:rotate(-135deg);margin-top:4px}
  .filters-toggle:focus-visible{outline:2px solid var(--plum);outline-offset:2px}
  .filters-count{background:var(--plum);color:#fff;border-radius:999px;min-width:22px;height:22px;padding:0 7px;font-size:13px;display:inline-flex;align-items:center;justify-content:center}
  .filters-count[hidden]{display:none}
  #filters-panel{display:none}
  #filters-panel.is-open{display:flex}
  .filters-done{display:block;width:100%}
  .results-head{scroll-margin-top:76px}
}
.results-head{scroll-margin-top:84px;display:flex;align-items:baseline;justify-content:space-between;margin-bottom:18px;gap:12px;flex-wrap:wrap}
.section-title{font-size:24px;margin:0;font-weight:800}
.hero-title small{display:block;font-size:.5em;font-weight:700;line-height:1.35;margin-top:12px;color:var(--plum)}
#grid{grid-auto-flow:dense}
.home-mag{grid-column:1/-1;min-width:0;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:20px}
.home-mag[hidden]{display:none}
.home-mag-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:14px}
.home-mag-head a{color:var(--plum);font-weight:700;font-size:15px;white-space:nowrap}
.home-mag-row{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}
.home-mag-card{display:flex;flex-direction:column;gap:6px;color:inherit;text-decoration:none;min-width:0}
.home-mag-card img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;background:#efe9e2}
.home-mag-card strong{font-size:17px;line-height:1.35}
.home-mag-card:hover strong{color:var(--plum)}
.home-mag-card span{color:var(--muted);font-size:14px;line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
@media(max-width:720px){.home-mag{padding:16px}.home-mag-row{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:78%;overflow-x:auto;scroll-snap-type:x mandatory;gap:14px;padding-bottom:6px}.home-mag-card{scroll-snap-align:start}}
.mag-jump{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 22px}
.mag-jump a{border:1px solid var(--line);background:var(--card);border-radius:999px;padding:8px 16px;font-weight:700;font-size:15px;color:var(--plum);text-decoration:none}
.mag-index .mag-section-title{scroll-margin-top:84px}
.results-count{color:var(--muted);font-weight:600}

/* grid + cards */
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:24px}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);
  overflow:hidden;display:flex;flex-direction:column;box-shadow:var(--shadow-sm);
  transition:transform .15s ease,box-shadow .2s ease}
.card:hover{transform:translateY(-4px);box-shadow:var(--shadow)}
.card-media{position:relative;aspect-ratio:16/10;overflow:hidden;background:#efe9e2}
.card-media img{width:100%;height:100%;object-fit:cover;transition:transform .4s ease}
.card:hover .card-media img{transform:scale(1.05)}
.card-badge{position:absolute;top:12px;inset-inline-start:12px;background:rgba(24,19,32,.72);
  color:#fff;padding:5px 12px;border-radius:999px;font-size:12px;font-weight:600;backdrop-filter:blur(4px)}
.card-body{padding:16px 18px 18px;display:flex;flex-direction:column;gap:9px;flex:1}
.card-title{font-size:18px;margin:0;line-height:1.3;font-weight:700}
.card-title a:hover{color:var(--plum)}
.card-meta{display:flex;flex-wrap:wrap;gap:6px 14px;color:var(--muted);font-size:13.5px;margin:0}
.card-meta .ico-cal::before{content:"📅 "}
.card-meta .ico-pin::before{content:"📍 "}
.card-announce{color:var(--muted);font-size:14px;margin:0;
  display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.card-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:auto;padding-top:4px}
.card-price{font-weight:800;color:var(--plum);font-size:16px}
.soldout{color:#c0392b;font-weight:800}
.btn-soldout{background:#ece5dd;color:#8a7f72;box-shadow:none}
.btn-soldout:hover{transform:none;box-shadow:none}
span.btn-soldout{cursor:default}
.aside-price-v.soldout{color:#c0392b}
.empty{text-align:center;color:var(--muted);padding:40px;font-size:18px}

/* city select + load more */
.city-select{border:1px solid var(--line);background:var(--card);color:var(--ink);
  padding:8px 15px;border-radius:999px;cursor:pointer;font-family:inherit;font-weight:600;
  font-size:14px;transition:all .15s ease;max-width:210px;
  appearance:none;-webkit-appearance:none;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236d1f4b' stroke-width='3'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
  background-repeat:no-repeat;background-position:left 12px center;padding-inline-start:30px}
.city-select:hover{border-color:var(--plum);color:var(--plum)}
.city-select:focus-visible{outline:2px solid var(--plum);outline-offset:1px}
.load-more-wrap{display:flex;justify-content:center;margin-top:34px}
.load-more-wrap[hidden]{display:none}
.load-more-btn{padding:14px 40px;font-size:16px}

/* breadcrumb */
.breadcrumb{padding-block:18px 4px;color:var(--muted);font-size:14px;display:flex;gap:8px;flex-wrap:wrap}
.breadcrumb a:hover{color:var(--plum)}
.breadcrumb .current{color:var(--ink);font-weight:600}

/* show page */
.show-hero{padding-block:20px 28px}
.show-hero-inner{display:grid;grid-template-columns:minmax(0,420px) 1fr;gap:34px;align-items:start}
.show-cover{border-radius:var(--radius);overflow:hidden;box-shadow:var(--shadow);background:#efe9e2;aspect-ratio:16/10}
.show-cover img{width:100%;height:100%;object-fit:cover}
.pill{display:inline-block;background:rgba(109,31,75,.1);color:var(--plum);font-weight:700;
  padding:6px 14px;border-radius:999px;font-size:13px;margin-bottom:12px}
.show-title{font-size:clamp(24px,4vw,36px);margin:0 0 10px;line-height:1.2;font-weight:800}
.show-lead{font-size:17px;line-height:1.7;font-weight:600;color:var(--ink);background:var(--bg);border-radius:10px;padding:14px 16px;margin:0 0 18px;border-inline-start:3px solid var(--plum)}
/* Mobile sticky CTA — יחידה מבודדת, ניתנת להסרה בקלות (מחק את הבלוק ואת רכיב .mobile-cta בתבנית) */
.mobile-cta{display:none}
@media(max-width:767px){
  .mobile-cta{display:block;position:fixed;inset-inline:0;bottom:0;z-index:80;background:#fff;box-shadow:0 -2px 16px rgba(0,0,0,.14);padding:10px 14px calc(10px + env(safe-area-inset-bottom))}
  .mobile-cta-btn{display:block;text-align:center;background:#16a34a;color:#fff;font-weight:800;font-size:17px;padding:15px;border-radius:12px;text-decoration:none;box-shadow:0 2px 8px rgba(22,163,74,.35)}
  .mobile-cta-btn:active{background:#12833c}
  body:has(.mobile-cta){padding-bottom:84px}
}
.show-announce{color:var(--muted);font-size:18px;margin:0 0 12px}
.show-artist-link{margin:0 0 18px}
.show-artist-link a{color:var(--plum);font-weight:700;font-size:15px}
.show-artist-link a:hover{text-decoration:underline}
.show-facts{display:flex;gap:26px;flex-wrap:wrap;margin-bottom:22px}
.fact{display:flex;flex-direction:column;gap:2px}
.fact-k{color:var(--muted);font-size:13px;font-weight:600}
.fact-v{font-weight:700;font-size:15px}

.show-grid{display:grid;grid-template-columns:1fr 320px;gap:34px;padding-block:20px 10px;align-items:start}
.show-desc h2,.seances h2{font-size:22px;font-weight:800;margin:0 0 14px}
.show-enrichment{padding-block:8px 8px;max-width:820px}
.show-enrichment h2{font-size:22px;font-weight:800;margin:0 0 14px}
.show-enrichment-lead{font-size:17px;line-height:1.8;color:var(--ink);margin:0 0 18px}
.rte{color:#312a3a;font-size:16.5px;line-height:1.85}
.rte strong{color:var(--ink)}
.show-aside{position:sticky;top:88px}
.aside-card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);
  padding:22px;box-shadow:var(--shadow-sm);display:flex;flex-direction:column;gap:10px;text-align:center}
.aside-price-k{color:var(--muted);font-size:13px;font-weight:600}
.aside-price-v{font-size:26px;font-weight:800;color:var(--plum)}
.aside-note{color:var(--muted);font-size:12.5px;margin:4px 0 0}

/* seance table */
.seances{padding-block:26px 60px}
.table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:var(--radius);background:var(--card);box-shadow:var(--shadow-sm)}
.seance-table{width:100%;border-collapse:collapse;min-width:640px}
.seance-table th,.seance-table td{padding:15px 16px;text-align:start;border-bottom:1px solid var(--line);font-size:15px}
.seance-table thead th{background:#faf7f3;font-weight:700;color:var(--muted);font-size:13.5px}
.seance-table tbody tr:last-child td{border-bottom:0}
.seance-table tbody tr:hover{background:#fbf8f4}

/* footer */
.site-footer{background:#211a2b;color:#cfc7d6;padding-block:50px 22px;margin-top:24px}
.footer-grid{display:grid;grid-template-columns:1.7fr 1fr 1fr 1fr;gap:36px}
.footer-col{min-width:0}
.foot-brand{font-weight:800;color:#fff;font-size:19px;margin-bottom:12px}
.foot-desc{max-width:360px;margin:0;font-size:14px;line-height:1.85;color:#a99fb4}
.foot-desc strong{color:#e7dfee;font-weight:700}
.foot-cta{color:#60a5fa;font-weight:700}
.footer-title{color:#fff;font-size:15px;font-weight:700;margin:0 0 15px;padding-bottom:9px;
  border-bottom:1px solid rgba(255,255,255,.12)}
.footer-links{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.footer-links a,.footer-links span{color:#b4aabf;font-size:14px;transition:color .15s ease}
.footer-links a:hover{color:var(--gold)}
.footer-links span{cursor:default}
.footer-bottom{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;
  margin-top:36px;padding-top:20px;border-top:1px solid rgba(255,255,255,.1)}
.foot-copy,.foot-disclaimer{font-size:13px;color:#8b8199}
.footer-legal-links{font-size:13px;color:#8b8199;display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:center}
.footer-legal-links a{color:#cfc7d6;font-weight:600}
.footer-legal-links a:hover{color:var(--gold)}

/* footer timing links row */
.footer-timing{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;
  margin-top:30px;padding-top:20px;border-top:1px solid rgba(255,255,255,.1)}
.footer-timing-label{color:#8b8199;font-weight:700;font-size:13px}
.footer-timing a{color:#cfc7d6;font-size:14px;font-weight:600}
.footer-timing a:hover{color:var(--gold)}

/* hub (timing) landing pages */
.hub{padding-block:6px 50px}
.hub .breadcrumb{padding-block:18px 2px}
.hub-title{font-size:clamp(26px,4vw,38px);font-weight:800;margin:8px 0 10px;line-height:1.2}
.hub-intro{color:var(--muted);font-size:17px;max-width:760px;margin:0 0 22px;line-height:1.7}
.genre-seo{max-width:760px;margin:0 0 22px;line-height:1.7}
.genre-seo h2{font-size:clamp(20px,3vw,24px);font-weight:800;color:var(--ink);margin:0 0 12px}
.genre-seo p{color:var(--muted);font-size:16px;margin:0 0 10px}
.genre-seo strong{color:var(--ink);font-weight:700}
.genre-seo p.genre-seo-cta{color:#2563eb;font-weight:700}
.hub .results-head{margin-bottom:18px}
.hub-empty{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);
  padding:28px;box-shadow:var(--shadow-sm);text-align:center;color:var(--muted)}
.hub-empty p{margin:0 0 16px;font-size:17px}
.hub-empty-links{list-style:none;margin:0;padding:0;display:flex;gap:10px 18px;flex-wrap:wrap;justify-content:center}
.hub-empty-links a{color:var(--plum);font-weight:700;text-decoration:underline}
.artist-faq{margin-top:36px;border-top:1px solid var(--line);padding-top:24px}
.artist-faq h2{font-size:20px;font-weight:800;margin:0 0 14px}
.artist-list-section{margin-top:40px;border-top:1px solid var(--line);padding-top:26px}
.artist-list-section h2{font-size:20px;font-weight:800;margin:0 0 16px}
.artist-list{list-style:none;margin:0;padding:0;columns:3;column-gap:28px}
.artist-list li{margin:0 0 9px;break-inside:avoid}
.artist-list a{color:var(--ink);font-size:14.5px}
.artist-list a:hover{color:var(--plum);text-decoration:underline}
@media(max-width:780px){.artist-list{columns:2}}
@media(max-width:480px){.artist-list{columns:1}}

/* static / legal pages */
.static{padding-block:6px 46px}
.static-inner{max-width:820px}
.static .breadcrumb{padding-block:18px 2px}
.static-title{font-size:clamp(26px,4vw,38px);font-weight:800;margin:8px 0 16px;line-height:1.2}
.static-updated{color:var(--muted);font-size:14px;margin:0 0 22px}
.static-body h2{font-size:20px;font-weight:800;margin:26px 0 10px}
.static-body p{margin:0 0 14px}
.static-body a{color:var(--plum);text-decoration:underline}

/* ===== magazine (editorial layout) ===== */
.mag-index{padding-block:6px 50px}
.mag-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:26px;margin-top:8px}
.mag-card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden;
  display:flex;flex-direction:column;box-shadow:var(--shadow-sm);transition:transform .15s ease,box-shadow .2s ease}
.mag-card:hover{transform:translateY(-4px);box-shadow:var(--shadow)}
.mag-card-media{display:block;aspect-ratio:16/9;overflow:hidden;background:#efe9e2}
.mag-card-media img{width:100%;height:100%;object-fit:cover}
.mag-card-body{padding:16px 18px 18px;display:flex;flex-direction:column;gap:8px;flex:1}
.mag-card-date{color:var(--gold-d);font-size:12.5px;font-weight:700;text-transform:uppercase;letter-spacing:.4px}
.mag-card-title{font-size:19px;margin:0;line-height:1.3;font-weight:800}
.mag-card-title a:hover{color:var(--plum)}
.mag-card-desc{color:var(--muted);font-size:14px;margin:0;flex:1;
  display:-webkit-box;-webkit-line-clamp:3;line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.mag-card-link{color:var(--plum);font-weight:700;font-size:14px;margin-top:2px}
.mag-subnav{margin:-6px 0 22px}
.mag-subnav-link{display:inline-block;background:var(--plum);color:#fff;font-weight:700;font-size:15px;padding:9px 18px;border-radius:999px;text-decoration:none;box-shadow:var(--shadow-sm)}
.mag-subnav-link:hover{background:var(--plum-d)}
.mag-section-title{font-size:22px;font-weight:800;margin:26px 0 16px}
.mag-index .mag-section-title:first-of-type{margin-top:8px}
.landing-page{padding-block:6px 50px}
.landing-count{color:var(--muted);font-size:15px;margin:4px 0 18px}
.landing-empty{background:var(--bg);border-right:3px solid var(--gold);border-radius:6px;padding:10px 14px;color:var(--muted);font-style:italic;font-size:14px;margin:0 0 18px}
.landing-related{margin-top:26px;padding-top:16px;border-top:1px solid var(--line);color:var(--muted);font-size:14px}

/* News Layout — מדור חדשות */
.news-hub{padding-block:6px 50px}
.news-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:22px;margin-top:10px}
.news-card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden;display:flex;flex-direction:column;box-shadow:var(--shadow-sm);transition:transform .15s ease,box-shadow .2s ease}
.news-card:hover{transform:translateY(-4px);box-shadow:var(--shadow)}
.news-card-media{display:block;aspect-ratio:16/9;overflow:hidden;background:#efe9e2}
.news-card-media img{width:100%;height:100%;object-fit:cover}
.news-card-body{padding:14px 16px 16px;display:flex;flex-direction:column;gap:7px;flex:1}
.news-card-kicker{color:var(--gold-d);font-size:11.5px;font-weight:800;letter-spacing:.5px}
.news-card-title{font-size:17px;line-height:1.35;margin:0;flex:1}
.news-card-title a{color:var(--ink);text-decoration:none}
.news-card-title a:hover{color:var(--plum)}
.news-card-date{color:var(--muted);font-size:12.5px;font-weight:600}
.news-article{padding-block:6px 56px}
.news-wrap{max-width:720px}
.news-article .breadcrumb{padding-block:18px 2px}
.news-kicker{display:inline-block;background:var(--gold);color:#fff;font-size:12.5px;font-weight:800;letter-spacing:.5px;padding:4px 12px;border-radius:999px;margin-bottom:8px}
.news-headline{font-size:clamp(26px,4.5vw,38px);font-weight:800;line-height:1.22;margin:6px 0 8px}
.news-dateline{color:var(--muted);font-size:14px;font-weight:600;margin:0 0 18px}
.news-hero{margin:0 0 22px;border-radius:var(--radius);overflow:hidden}
.news-hero img{width:100%;height:auto;display:block}
.news-lede{font-size:19px;line-height:1.6;font-weight:600;color:var(--ink)}
.news-body.rte p{margin:0 0 14px;line-height:1.75}
.news-cta{display:inline-block;background:var(--plum);color:#fff;font-weight:800;padding:11px 22px;border-radius:999px;text-decoration:none;box-shadow:var(--shadow-sm)}
.news-cta:hover{background:var(--plum-d)}
.news-related{font-size:14px;color:var(--muted);border-top:1px solid var(--line);padding-top:14px;margin-top:20px}
.news-back{margin-top:22px}
.news-back a{color:var(--plum);font-weight:700;text-decoration:none}

.mag-article{padding-block:6px 56px}
.mag-wrap{max-width:760px}
.mag-article .breadcrumb{padding-block:18px 2px}
.mag-title{font-size:clamp(28px,5vw,42px);font-weight:800;line-height:1.2;margin:8px 0 10px}
.mag-byline{color:var(--muted);font-size:14.5px;margin:0 0 22px}
.mag-hero{margin:0 0 26px;border-radius:var(--radius);overflow:hidden;box-shadow:var(--shadow)}
.mag-hero img{width:100%;height:auto;display:block}
.mag-body{font-size:18px;line-height:1.9;color:#2c2536}
.mag-body h2{font-size:24px;font-weight:800;margin:32px 0 12px;color:var(--ink);line-height:1.25}
.mag-body h3{font-size:20px;font-weight:700;margin:24px 0 10px}
.mag-body p{margin:0 0 18px}
.mag-body a{color:var(--plum);text-decoration:underline}
.mag-body ul{margin:0 0 18px;padding-inline-start:22px;display:flex;flex-direction:column;gap:10px}
.mag-body blockquote{margin:0 0 18px;padding:12px 18px;border-inline-start:4px solid var(--gold);
  background:#faf7f3;border-radius:0 10px 10px 0;color:#4a4356}
.mag-body figure{margin:0 0 22px}
.mag-body figure img{width:100%;border-radius:var(--radius)}
.mag-picks li{line-height:1.7;margin-bottom:4px}
.mag-sect{color:var(--gold-d);font-weight:700;font-size:13px}
.mag-buy{white-space:nowrap;font-weight:700}
.faq-item{border:1px solid var(--line);border-radius:12px;background:var(--card);margin:0 0 12px;overflow:hidden;box-shadow:var(--shadow-sm)}
.faq-item summary{cursor:pointer;list-style:none;padding:16px 20px;font-weight:700;font-size:17px;color:var(--ink);position:relative;padding-inline-start:46px}
.faq-item summary::-webkit-details-marker{display:none}
.faq-item summary::before{content:"+";position:absolute;inset-inline-start:18px;top:50%;transform:translateY(-50%);width:22px;height:22px;line-height:22px;text-align:center;background:var(--plum);color:#fff;border-radius:50%;font-weight:800;font-size:16px}
.faq-item[open] summary::before{content:"–"}
.faq-item[open] summary{color:var(--plum)}
.faq-answer{padding:0 20px 18px 20px;line-height:1.75;color:var(--ink)}
.faq-answer a{color:var(--plum);font-weight:700}
.faq-foot{margin-top:22px;padding-top:16px;border-top:1px solid var(--line);color:var(--muted);font-size:15px}
.faq-hint{font-size:13px;color:var(--muted);margin:10px 0 0;line-height:1.5;opacity:.85}
.faq-hint a{color:var(--muted);text-decoration:underline;font-weight:600}
.faq-hint a:hover{color:var(--plum);opacity:1}
.faq-hint-center{text-align:center;margin-top:18px}
.mag-note{display:block;margin-top:10px;padding:10px 14px;background:var(--bg);border-right:3px solid var(--gold);border-radius:6px;color:var(--muted);font-style:italic;font-size:14px}
.show-guide{margin:16px 0 0;padding:10px 14px;background:rgba(109,31,75,.06);border-radius:10px;font-weight:600}
.show-guide a,.genre-guides a,.mag-more a{color:var(--plum);font-weight:700}
.genre-guides{margin:0 0 16px;line-height:1.9}
.mag-more{padding-inline-start:20px;line-height:2}
.mag-series,.mag-choose{margin:28px 0;padding:20px;background:var(--bg);border:1px solid var(--line);border-radius:var(--radius)}
.mag-body .mag-series h2,.mag-body .mag-choose h3{margin:0 0 10px;font-size:20px}
.mag-body .mag-series p{margin:0 0 12px}
.mag-series-row{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.mag-body .mag-series-row a{display:flex;flex-direction:column;gap:4px;padding:14px;background:var(--card);border:1px solid var(--line);border-radius:12px;text-decoration:none;color:inherit;line-height:1.4}
.mag-series-row strong{color:var(--plum);font-size:17px}
.mag-series-row span{color:var(--muted);font-size:14px}
.mag-body .mag-series .mag-series-all{margin:16px 0 0}
.mag-index .mag-series-all{margin:-8px 0 16px}
.mag-series-all a{color:var(--plum);font-weight:700}
.mag-body .mag-hub-grid{margin:0 0 26px;line-height:1.5}
.mag-body .mag-hub-grid a{text-decoration:none}
.mag-body .mag-hub-grid h3,.mag-body .mag-hub-grid p{margin:0}
.mag-choose-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.mag-choose-item{padding:14px;background:var(--card);border:1px solid var(--line);border-radius:12px;line-height:1.45}
.mag-body .mag-choose-item p{margin:0 0 8px;display:flex;flex-direction:column}
.mag-choose-item p span{color:var(--muted);font-size:15px}
.mag-choose-item p strong{font-size:19px}
.mag-body .mag-choose-item ul{margin:0;padding:0;list-style:none}
.mag-choose-item li{padding:7px 0;border-top:1px solid var(--line);font-size:15px}
.mag-choose-item li a{color:var(--plum);font-weight:700;display:block}
.mag-choose-item li span{color:var(--muted);font-size:14px}
@media(max-width:640px){.mag-series,.mag-choose{padding:16px}.mag-series-row,.mag-choose-grid{grid-template-columns:1fr}}
.mag-body .mag-cards{grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px;margin:0 0 18px;line-height:1.5}
.mag-body .mag-cards a{text-decoration:none;color:inherit}
.mag-body .mag-cards .btn-primary{color:#fff;font-size:14px;padding:8px 14px}
.mag-body .mag-cards .card-title{font-size:17px;margin:0}
.mag-body .mag-cards p{margin:0}
.mag-back{margin-top:30px;padding-top:20px;border-top:1px solid var(--line)}
.mag-back a{color:var(--plum);font-weight:700}
@media(max-width:860px){
  .footer-grid{grid-template-columns:1fr 1fr;gap:30px}
  .foot-desc{max-width:none}
}
@media(max-width:560px){
  .footer-grid{grid-template-columns:1fr;gap:26px}
  .footer-bottom{flex-direction:column;align-items:flex-start;gap:8px}
}

/* responsive */
@media(max-width:860px){
  .show-hero-inner{grid-template-columns:1fr}
  .show-grid{grid-template-columns:1fr}
  .show-aside{position:static}
  .seance-table{min-width:0}
  .seance-table thead{display:none}
  .seance-table,.seance-table tbody,.seance-table tr,.seance-table td{display:block;width:100%}
  .seance-table tr{border-bottom:1px solid var(--line);padding:8px 0}
  .seance-table td{border:0;padding:7px 16px;display:flex;justify-content:space-between;gap:12px;align-items:center}
  .seance-table td::before{content:attr(data-th);color:var(--muted);font-weight:700;font-size:13px}
  .seance-table td:last-child{justify-content:flex-start}
  .seance-table td:last-child .btn{width:100%}
}
@media(max-width:560px){
  .hero-inner{padding:44px 20px 38px}
  .grid{grid-template-columns:1fr;gap:18px}
  .header-inner{height:60px}
}

/* ===== accessibility widget ===== */
.a11y-widget{position:fixed;bottom:20px;left:20px;z-index:1000;font-family:'Heebo','Assistant',Arial,sans-serif}
.a11y-btn{width:54px;height:54px;border-radius:50%;border:0;cursor:pointer;background:var(--plum);color:#fff;
  display:flex;align-items:center;justify-content:center;box-shadow:0 6px 20px rgba(0,0,0,.28);transition:transform .15s ease}
.a11y-btn:hover{transform:scale(1.07)}
.a11y-btn:focus-visible{outline:3px solid var(--gold);outline-offset:2px}
.a11y-menu{position:absolute;bottom:66px;left:0;width:280px;max-width:calc(100vw - 40px);background:#fff;color:#181320;
  border-radius:16px;box-shadow:0 18px 44px rgba(0,0,0,.3);border:1px solid #e5e0da;overflow:hidden}
.a11y-menu[hidden]{display:none}
.a11y-header{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:var(--plum);color:#fff}
.a11y-header h3{margin:0;font-size:16px;font-weight:700}
.a11y-close-btn{background:transparent;border:0;color:#fff;font-size:26px;line-height:1;cursor:pointer;padding:0 4px}
.a11y-close-btn:focus-visible{outline:2px solid var(--gold);outline-offset:2px;border-radius:4px}
.a11y-tools{padding:12px;display:flex;flex-direction:column;gap:8px}
.a11y-tool{text-align:start;padding:11px 14px;border:1px solid #e5e0da;background:#faf7f3;border-radius:10px;
  font-family:inherit;font-size:14.5px;font-weight:600;color:#181320;cursor:pointer;transition:all .12s ease}
.a11y-tool:hover{border-color:var(--plum);background:#fff}
.a11y-tool:focus-visible{outline:2px solid var(--plum);outline-offset:1px}
.a11y-tool[aria-pressed="true"]{background:var(--plum);border-color:var(--plum);color:#fff}
.a11y-reset{background:#fff;border-color:#d9b3c2;color:var(--plum)}
.a11y-reset:hover{background:#fbf1f5;border-color:var(--plum)}
.a11y-footer{padding:10px 16px 14px;border-top:1px solid #eee;color:#7a7385;text-align:center;font-size:12px}

/* ===== accessibility states (applied on <html>) ===== */
html.a11y-underline a{text-decoration:underline !important}
html.a11y-readable, html.a11y-readable body, html.a11y-readable :not(.a11y-btn):not(.a11y-btn *){
  font-family:'Assistant',Arial,sans-serif !important}
html.a11y-readable p,html.a11y-readable li,html.a11y-readable .rte{line-height:1.95 !important;letter-spacing:.02em}
html.a11y-invert{filter:invert(1) hue-rotate(180deg)}
html.a11y-invert img{filter:invert(1) hue-rotate(180deg)}
html.a11y-contrast-high,html.a11y-contrast-high body{background:#000 !important}
html.a11y-contrast-high .card,html.a11y-contrast-high .aside-card,html.a11y-contrast-high .table-wrap,
html.a11y-contrast-high .search-box input,html.a11y-contrast-high .chip,html.a11y-contrast-high .seance-table thead th{
  background:#000 !important;border-color:#fff !important}
html.a11y-contrast-high h1,html.a11y-contrast-high h2,html.a11y-contrast-high h3,html.a11y-contrast-high p,
html.a11y-contrast-high span,html.a11y-contrast-high li,html.a11y-contrast-high td,html.a11y-contrast-high th,
html.a11y-contrast-high .card-title,html.a11y-contrast-high .hero-title,html.a11y-contrast-high label{color:#fff !important}
html.a11y-contrast-high a,html.a11y-contrast-high .card-price,html.a11y-contrast-high .aside-price-v{color:#ffe14d !important}
html.a11y-contrast-high .btn,html.a11y-contrast-high .btn-primary{background:#ffe14d !important;color:#000 !important;box-shadow:none !important}
html.a11y-contrast-high .card-badge,html.a11y-contrast-high .pill{background:#ffe14d !important;color:#000 !important}
@media(max-width:560px){
  .a11y-widget{bottom:14px;left:14px}
}
/* ===== skip link, mobile nav, reduced motion ===== */
.skip-link{position:absolute;top:-80px;right:12px;z-index:1100;background:var(--plum);color:#fff;padding:10px 18px;border-radius:0 0 12px 12px;font-weight:700;transition:top .15s}
.skip-link:focus{top:0;outline:3px solid var(--gold);outline-offset:2px}
#content{outline:none}
.top-nav a{white-space:nowrap}
.brand{flex-shrink:0}
.top-nav{min-width:0}
@media(max-width:560px){
  .top-nav{gap:12px}
  .top-nav a{font-size:14px}
}
@media(max-width:480px){.top-nav .nav-home{display:none}}
@media(max-width:400px){
  .site-logo{height:30px}
  .top-nav{gap:10px}
  .top-nav a{font-size:13px}
}
@media(prefers-reduced-motion:reduce){
  *,*::before,*::after{animation-duration:.01ms !important;animation-iteration-count:1 !important;transition-duration:.01ms !important;scroll-behavior:auto !important}
}`;

// עמודים סטטיים נבנים פעם ביום: מועד שכבר התחיל מסומן "אזלו הכרטיסים" בלי כפתור הזמנה פעיל (נטען בכל עמוד, לפני app.js)
const LIVE_JS = `(function(){
  try{
    // ההזמנה נסגרת שעה לפני תחילת ההופעה (שעון ישראל)
    var nowIL=new Date(Date.now()+3600000).toLocaleString('sv-SE',{timeZone:'Asia/Jerusalem'}).replace(' ','T').slice(0,16);
    var SOLD='<span class="soldout">אזלו הכרטיסים</span>';
    // שורת מועד בעמוד מופע
    [].forEach.call(document.querySelectorAll('tr[data-start]'),function(tr){
      var st=tr.getAttribute('data-start');
      if(st && st<nowIL){
        var td=tr.querySelector('td[data-th="הזמנה"]');
        if(td) td.innerHTML=SOLD;
      }
    });
    // קישור ישיר לקופה (מגזין, חדשות, כרטיסי 2027): כפתור הופך ל"אזלו הכרטיסים", קישור בתמונה או בכותרת מפסיק להוביל לקופה
    [].forEach.call(document.querySelectorAll('a[data-start]'),function(a){
      var st=a.getAttribute('data-start');
      if(!st || st>=nowIL) return;
      if(a.className.indexOf('card-media')>-1 || (a.parentNode && a.parentNode.className==='card-title')){ a.removeAttribute('href'); a.removeAttribute('target'); return; }
      var s=document.createElement('span');
      s.className=a.className.indexOf('btn')>-1 ? 'btn btn-soldout' : 'soldout';
      s.textContent='אזלו הכרטיסים';
      a.parentNode.replaceChild(s,a);
    });
    // כרטיס מופע: בעמודי "היום" נבדקים רק המועדים של היום, ובשאר העמודים כל המועדים
    var pth=''; try{pth=decodeURIComponent(location.pathname);}catch(e){}
    var todayOnly=pth.indexOf('היום')>-1 && pth.indexOf('השבוע')<0, todayIL=new Date().toLocaleString('sv-SE',{timeZone:'Asia/Jerusalem'}).slice(0,10);
    [].forEach.call(document.querySelectorAll('.card[data-starts]'),function(c){
      var st=(c.getAttribute('data-starts')||'').split(',').filter(Boolean);
      if(todayOnly) st=st.filter(function(x){return x.slice(0,10)===todayIL;});
      if(st.length && st.every(function(x){return x<nowIL;})){
        c.className+=' is-soldout';
        var pr=c.querySelector('.card-price'); if(pr) pr.innerHTML=SOLD;
        var b=c.querySelector('.card-foot .btn');
        if(b){ var s=document.createElement('span'); s.className='btn btn-soldout'; s.setAttribute('aria-disabled','true'); s.textContent='אזלו הכרטיסים'; b.parentNode.replaceChild(s,b); }
      }
    });
  }catch(e){}
})();
`;

const APP_JS = `(function(){
  var grid=document.getElementById('grid');
  if(!grid) return;
  var cards=[].slice.call(grid.querySelectorAll('.card'));
  var q=document.getElementById('q');
  var countEl=document.getElementById('count');
  var emptyEl=document.getElementById('empty');
  var citySelect=document.getElementById('city-select');
  var venueSelect=document.getElementById('venue-select');
  var loadMoreWrap=document.getElementById('load-more-wrap');
  var loadMoreBtn=document.getElementById('load-more');
  var state={text:'',section:'',city:'',venue:'',date:'all'};
  var PAGE=24, shownLimit=PAGE;

  function pad(n){return (n<10?'0':'')+n;}
  function ymd(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
  function addDays(base,n){var d=new Date(base);d.setDate(d.getDate()+n);return d;}

  // התאמת מופע לפי טווח תאריכים ביחס להיום
  function matchDate(datesStr,mode){
    if(!mode||mode==='all') return true;
    var dates=(datesStr||'').split(',').filter(Boolean);
    if(!dates.length) return false;
    var now=new Date(); now.setHours(0,0,0,0);
    var today=ymd(now);
    if(mode==='today') return dates.indexOf(today)>-1;
    if(mode==='tomorrow') return dates.indexOf(ymd(addDays(now,1)))>-1;
    if(mode==='next-7'||mode==='this-month'){
      var end=ymd(addDays(now, mode==='next-7'?6:29));
      return dates.some(function(d){return d>=today && d<=end;});
    }
    if(mode==='weekend'){
      var day=now.getDay(); // 0=ראשון .. 6=שבת
      var toThu=(day>=4)? -(day-4) : (4-day); // חמישי הקרוב (או הנוכחי)
      var thu=addDays(now,toThu);
      var wk=[ymd(thu),ymd(addDays(thu,1)),ymd(addDays(thu,2))];
      return dates.some(function(d){return wk.indexOf(d)>-1;});
    }
    return true;
  }

  // ציור התוצאות עם טעינה מדורגת (מציג עד shownLimit מבין התואמים)
  function render(){
    var t=state.text.trim().toLowerCase();
    var matched=0, rendered=0;
    cards.forEach(function(card){
      var name=(card.getAttribute('data-name')||'').toLowerCase();
      var section=card.getAttribute('data-section')||'';
      var cities=(card.getAttribute('data-city')||'').split('|');
      var okText=!t || name.indexOf(t)>-1 || section.toLowerCase().indexOf(t)>-1 || cities.join(' ').toLowerCase().indexOf(t)>-1;
      var okSection=!state.section || section===state.section;
      var okCity=!state.city || cities.indexOf(state.city)>-1;
      var venues=(card.getAttribute('data-venue')||'').split('|');
      var okVenue=!state.venue || venues.indexOf(state.venue)>-1;
      var okDate=matchDate(card.getAttribute('data-dates'), state.date);
      if(okText&&okSection&&okCity&&okVenue&&okDate){
        matched++;
        if(rendered<shownLimit){ card.style.display=''; rendered++; }
        else { card.style.display='none'; }
      } else {
        card.style.display='none';
      }
    });
    if(countEl) countEl.textContent=matched+' מופעים';
    if(emptyEl) emptyEl.hidden=matched>0;
    [].forEach.call(document.querySelectorAll('.date-quick .chip'),function(c){
      c.setAttribute('aria-pressed', c.getAttribute('data-value')===state.date?'true':'false');
    });
    var hm=document.getElementById('home-mag');
    if(hm) hm.hidden=!!(t||state.section||state.city||state.venue||(state.date&&state.date!=='all'));
    if(loadMoreWrap){
      var more=matched-rendered;
      loadMoreWrap.hidden=!(more>0);
      if(loadMoreBtn && more>0) loadMoreBtn.textContent='טען מופעים נוספים ('+more+' נותרו)';
    }
  }

  // כל שינוי בפילטר מאפס לעמוד הראשון
  function apply(){ shownLimit=PAGE; render(); }
  function loadMore(){ shownLimit+=PAGE; render(); }

  // סנכרון בין כפתורי הערים המובילות לתפריט הנפתח
  function syncCityUI(v){
    var chipMatch=false;
    [].forEach.call(document.querySelectorAll('.chip[data-filter="city"]'),function(c){
      var on=c.getAttribute('data-value')===v;
      if(on && v) chipMatch=true;
      c.classList.toggle('is-active', on);
    });
    // עיר שמיוצגת בכפתור מוביל (או "הכל") -> התפריט חוזר ל-placeholder; אחרת מציג את העיר שנבחרה
    if(citySelect) citySelect.value = chipMatch ? '' : (v || '');
  }

  // סנכרון בין כפתורי האולמות המובילים לתפריט הנפתח
  function syncVenueUI(v){
    var chipMatch=false;
    [].forEach.call(document.querySelectorAll('.chip[data-filter="venue"]'),function(c){
      var on=c.getAttribute('data-value')===v;
      if(on && v) chipMatch=true;
      c.classList.toggle('is-active', on);
    });
    if(venueSelect) venueSelect.value = chipMatch ? '' : (v || '');
  }

  if(q) q.addEventListener('input',function(){state.text=q.value;apply();});

  // כיבוד פרמטר ?q= מתוך SearchAction / קישור חיצוני
  try{
    var initial=new URLSearchParams(location.search).get('q');
    if(initial && q){q.value=initial;state.text=initial;}
  }catch(e){}

  [].slice.call(document.querySelectorAll('.chip')).forEach(function(chip){
    chip.addEventListener('click',function(){
      var f=chip.getAttribute('data-filter');
      var v=chip.getAttribute('data-value');
      var quick=!!chip.closest('.date-quick');
      if(quick && state.date===v) v='all'; // לחיצה חוזרת על כפתור מהיר מבטלת את הסינון
      state[f]=v;
      if(f==='city'){
        syncCityUI(v);
      } else if(f==='venue'){
        syncVenueUI(v);
      } else {
        [].slice.call(document.querySelectorAll('.chip[data-filter="'+f+'"]')).forEach(function(c){
          c.classList.toggle('is-active', c.getAttribute('data-value')===v);
        });
      }
      apply();
      if(quick && v!=='all'){
        var head=document.querySelector('.results-head');
        if(head) head.scrollIntoView({block:'start'});
      }
    });
  });

  // תפריט "כל שאר הערים"
  if(citySelect) citySelect.addEventListener('change',function(){
    state.city=citySelect.value;
    syncCityUI(citySelect.value);
    apply();
  });

  // תפריט "כל שאר האולמות"
  if(venueSelect) venueSelect.addEventListener('change',function(){
    state.venue=venueSelect.value;
    syncVenueUI(venueSelect.value);
    apply();
  });

  // כפתור טעינה מדורגת
  if(loadMoreBtn) loadMoreBtn.addEventListener('click', loadMore);

  // כיבוד קישורי hash בסגנון /#section=... /#city=... /#venue=... /#date=...
  // כולל ערכים "ידידותיים" שלא תואמים בדיוק לשם ה-chip (למשל "קלאסי" -> "הופעות מוזיקה קלאסית", "סטנדאפ" -> "סטנד אפ").
  function normVal(s){ return (s||'').replace(/['’\\s]/g,'').toLowerCase(); }
  var SECTION_ALIASES={ 'תיאטרון':'הצגות', 'הצגות תיאטרון':'הצגות' };
  // אוסף הערכים החוקיים לכל סוג פילטר: section/date מה-chips; city/venue מהערכים האמיתיים של הכרטיסים
  // (ערים כמו "לטרון" קיימות רק בכרטיסים/בתפריט, לא כ-chip).
  function validValues(key){
    if(key==='section' || key==='date'){
      return [].slice.call(document.querySelectorAll('.chip[data-filter="'+key+'"]'))
        .map(function(c){return c.getAttribute('data-value');}).filter(Boolean);
    }
    var attr = key==='city' ? 'data-city' : 'data-venue';
    var set={};
    [].forEach.call(document.querySelectorAll('['+attr+']'),function(c){
      (c.getAttribute(attr)||'').split('|').forEach(function(x){ if(x) set[x]=1; });
    });
    return Object.keys(set);
  }
  function resolveValue(key, v){
    var vals=validValues(key);
    // 1) התאמה מדויקת
    if(vals.indexOf(v)>-1) return v;
    // 2) alias ידני (section)
    if(key==='section' && SECTION_ALIASES[v] && vals.indexOf(SECTION_ALIASES[v])>-1) return SECTION_ALIASES[v];
    // 3) התאמה גמישה: הכלה אחרי נרמול (התעלמות מרווחים/גרשים/רישיות)
    var nv=normVal(v);
    if(nv){
      for(var i=0;i<vals.length;i++){
        var ncv=normVal(vals[i]);
        if(ncv===nv || ncv.indexOf(nv)>-1 || nv.indexOf(ncv)>-1) return vals[i];
      }
    }
    return null; // אין התאמה -> נשארים ב"הכל" ולא מרוקנים את המסך
  }
  function applyHash(){
    var h=(location.hash||'').replace(/^#/,'');
    if(!h) return;
    var changed=false;
    try{
      var params=new URLSearchParams(h);
      params.forEach(function(rawVal, key){
        if(['section','city','venue','date'].indexOf(key)===-1) return;
        var real=resolveValue(key, rawVal);
        if(real===null) return;
        state[key]=real;
        if(key==='city') syncCityUI(real);
        else if(key==='venue') syncVenueUI(real);
        else {
          [].forEach.call(document.querySelectorAll('.chip[data-filter="'+key+'"]'),function(c){
            c.classList.toggle('is-active', c.getAttribute('data-value')===real);
          });
        }
        changed=true;
      });
    }catch(e){}
    if(changed) apply();
  }
  window.addEventListener('hashchange',applyHash);
  applyHash();

  apply();

  // לחיצה על כפתור תאריך מהיר שקדמה לטעינת הקובץ הזה
  window.__appReady=true;
  if(window.__dq){
    if(window.__dq.getAttribute('data-value')===state.date) state.date='all';
    window.__dq.click();
  }
})();
(function(){
  var btn=document.getElementById('filters-toggle'),panel=document.getElementById('filters-panel');
  if(!btn||!panel) return;
  var badge=document.getElementById('filters-count'),done=document.getElementById('filters-done'),countEl=document.getElementById('count');
  function activeCount(){
    var n=0;
    [].forEach.call(panel.querySelectorAll('.chip.is-active'),function(c){var v=c.getAttribute('data-value');if(v&&v!=='all')n++;});
    [].forEach.call(panel.querySelectorAll('select'),function(el){if(el.value)n++;});
    return n;
  }
  function sync(){
    var n=activeCount();
    badge.textContent=n?String(n):'';
    badge.hidden=!n;
    if(done&&countEl) done.textContent='הצג '+countEl.textContent;
  }
  function setOpen(open){panel.classList.toggle('is-open',open);btn.setAttribute('aria-expanded',open?'true':'false');}
  btn.addEventListener('click',function(){setOpen(!panel.classList.contains('is-open'));sync();});
  if(done) done.addEventListener('click',function(){
    setOpen(false);
    var head=document.querySelector('.results-head');
    if(head) head.scrollIntoView({block:'start'});
    btn.focus({preventScroll:true});
  });
  panel.addEventListener('click',function(){setTimeout(sync,0);});
  panel.addEventListener('change',function(){setTimeout(sync,0);});
  var quickRow=document.querySelector('.date-quick');
  if(quickRow) quickRow.addEventListener('click',function(){setTimeout(sync,0);});
  sync();
})();`;

const A11Y_JS = `(function(){
  var KEY='idir-a11y';
  var root=document.documentElement;
  var widget=document.getElementById('a11y-widget');
  if(!widget) return;
  var trigger=document.getElementById('a11y-trigger');
  var modal=document.getElementById('a11y-modal');
  var closeBtn=document.getElementById('a11y-close');
  var tools=[].slice.call(widget.querySelectorAll('.a11y-tool'));

  function load(){ try{ return JSON.parse(localStorage.getItem(KEY))||{}; }catch(e){ return {}; } }
  function save(){ try{ localStorage.setItem(KEY, JSON.stringify(state)); }catch(e){} }
  function clampFont(v){ return Math.max(-2, Math.min(6, v||0)); }

  var state=load();

  function apply(){
    var step=clampFont(state.font);
    root.style.zoom = step ? (1 + step*0.1).toFixed(2) : '';
    root.classList.toggle('a11y-contrast-high', state.contrast==='high');
    root.classList.toggle('a11y-invert', state.contrast==='inverted');
    root.classList.toggle('a11y-underline', !!state.underline);
    root.classList.toggle('a11y-readable', !!state.readable);
    tools.forEach(function(b){
      var a=b.getAttribute('data-action'), on=false;
      if(a==='contrast-high') on=state.contrast==='high';
      else if(a==='contrast-inverted') on=state.contrast==='inverted';
      else if(a==='underline-links') on=!!state.underline;
      else if(a==='readable-font') on=!!state.readable;
      else return;
      b.setAttribute('aria-pressed', on?'true':'false');
    });
  }

  function doAction(a){
    switch(a){
      case 'font-plus': state.font=clampFont((state.font||0)+1); break;
      case 'font-minus': state.font=clampFont((state.font||0)-1); break;
      case 'contrast-high': state.contrast=(state.contrast==='high')?null:'high'; break;
      case 'contrast-inverted': state.contrast=(state.contrast==='inverted')?null:'inverted'; break;
      case 'underline-links': state.underline=!state.underline; break;
      case 'readable-font': state.readable=!state.readable; break;
      case 'reset': state={}; break;
    }
    save(); apply();
  }

  function openMenu(){ modal.hidden=false; trigger.setAttribute('aria-expanded','true'); }
  function closeMenu(){ modal.hidden=true; trigger.setAttribute('aria-expanded','false'); }

  trigger.addEventListener('click', function(){ modal.hidden?openMenu():closeMenu(); });
  closeBtn.addEventListener('click', function(){ closeMenu(); trigger.focus(); });
  tools.forEach(function(b){ b.addEventListener('click', function(){ doAction(b.getAttribute('data-action')); }); });
  document.addEventListener('keydown', function(e){ if(e.key==='Escape' && !modal.hidden){ closeMenu(); trigger.focus(); } });
  document.addEventListener('click', function(e){ if(!modal.hidden && !widget.contains(e.target)) closeMenu(); });

  apply();
})();`;

/* -------------------------------- הרצה --------------------------------- */
function run() {
  const t0 = Date.now();
  console.log('· טוען shows.json…');
  const shows = loadShows();
  HK = hanukkahInfo(todayIso()); // תאריכי החנוכה הקרוב (משמש בכל העמודים)
  const scope = BRAND.limit > 0 ? `${shows.length} מופעים (מגבלת פיילוט)` : `${shows.length} מופעים (מלא)`;
  console.log(`· לעיבוד: ${scope}`);
  assignShowUrls(shows);
  assignHubs(shows);
  loadEnrichments();
  computeBoilerplate(shows);
  applyFeedOverrides(shows);

  if (fs.existsSync(BRAND.outDir)) {
    fs.rmSync(BRAND.outDir, { recursive: true, force: true });
  }
  ensureDir(BRAND.outDir);

  buildAssets();
  buildSearchIndex(shows);
  HANUKKAH_SHOWS = shows.filter(isHanukkahShow);
  ALL_LIVE_SHOWS = shows;
  console.log(`· קישורים לאתר ברוסית: ${loadAltUrls()} (${Object.keys(ALT_BY_ID).length} מופעים)`);
  console.log(`· מדריכי מגזין לקישורים פנימיים: ${loadGuides(shows)}`);
  shows.forEach(buildShow);
  const endedShows = loadEndedShows(shows);
  ENDED_KEPT_IDS = new Set(endedShows.map(x => String(x.id)));
  buildEndedShows(endedShows);
  console.log(`· עמודי "הסתיים" עם תוכן ייחודי: ${endedShows.length}`);
  const siblingEnded = loadSiblingEnded(shows);
  siblingEnded.forEach(x => ENDED_KEPT_IDS.add(String(x.id)));
  buildSiblingEnded(siblingEnded);
  console.log(`· עמודי "הסתיים" של הפקות שממשיכות: ${siblingEnded.length}`);
  buildIndex(shows);
  buildStaticPages(shows);
  const hubCounts = buildHubPages(shows);
  const kidsCounts = buildKidsPages(shows); // לפני הערים: עמוד עיר מקשר לעמוד הילדים שלה
  const hkCounts = buildHanukkahPages(shows); // אחרי הילדים (מקשר לעמודי הילדים), לפני הערים
  console.log(`· עמודי חנוכה ${HK ? HK.year : ''}: ${hkCounts.all} מופעים, ${hkCounts.kids} לילדים, ${hkCounts.seances} מועדים, ${hkCounts.cities} ערים באינדקס`);
  const cityCounts = buildCityPages(shows);
  console.log(`· עמודי ילדים: ערים ${kidsCounts.cities}, היום ${kidsCounts.today}, מחר ${kidsCounts.tomorrow}, שבת ${kidsCounts.saturday}, פעוטות ${kidsCounts.toddlers}`);
  const genreCount = buildGenrePages(shows);
  const artistCount = buildArtistsIndex(shows);
  const artistPageCount = buildArtistPages();
  const venuePageCount = buildVenuePages();
  const landingCount = buildLandingPages(shows);
  const magazineCount = buildMagazine(shows);
  fillHomeMagazine();
  const newsCount = buildNews(shows);
  buildSitemap([...shows, ...endedShows]); // עמודי "הסתיים" נשארים במפת האתר
  buildAdsTxt();
  buildBingAuth();
  buildLlmsTxt(shows);
  buildRedirects(shows);
  writeIdsMap(shows);

  const totalSeances = shows.reduce((n, s) => n + ((s.Seances || []).length), 0);
  const secs = ((Date.now() - t0) / 1000).toFixed(2);

  console.log('· נוצרו הקבצים:');
  console.log('  - dist/index.html  (דף בית)');
  console.log(`  - dist/[category]/[show-slug]-כרטיסים-ולוח-הופעות/index.html  (${shows.length} דפי מופע)`);
  console.log('  - dist/_redirects  (301 מהמבנה הישן)');
  console.log(`  - dist/data/search-index.json  (${shows.length} רשומות)`);
  console.log('  - dist/privacy.html, terms.html, contact.html  (עמודי תשתית)');
  console.log(`  - dist/[עמודי עיתוי SEO]  (${HUB_PAGES.length}):`);
  HUB_PAGES.forEach(p => console.log(`      ${p.slug}  (${hubCounts[p.slug]} מופעים)`));
  console.log(`  - dist/[עמודי ערים SEO]  (${CITY_PAGES.length}):`);
  CITY_PAGES.forEach(p => console.log(`      ${p.slug}/  (${cityCounts[p.slug]} מופעים)`));
  console.log(`  - dist/רשימת-אמנים/index.html  (${artistCount} אמנים)`);
  console.log(`  - dist/artist/[slug]/  (${artistPageCount} עמודי אמנים קבועים)`);
  console.log(`  - dist/venues/[slug]/  (${venuePageCount} עמודי אולמות קבועים)`);
  console.log(`  - dist/sitemap.xml  (${shows.length + 2 + STATIC_SLUGS.length + HUB_PAGES.length + CITY_PAGES.length + artistPageCount + venuePageCount} כתובות)`);
  console.log('  - dist/robots.txt, dist/ads.txt');
  console.log('  - dist/assets/styles.css, app.js, accessibility.js');
  console.log('────────────────────────────────────────');
  console.log(`  מופעים:   ${shows.length}`);
  console.log(`  מועדים:   ${totalSeances}`);
  console.log(`  סה"כ דפי HTML: ${shows.length + 2 + STATIC_SLUGS.length + HUB_PAGES.length + CITY_PAGES.length + artistPageCount + venuePageCount}`);
  console.log(`  זמן ריצה: ${secs} שניות`);
  console.log('✓ הבנייה המלאה הושלמה.');
}

run();
