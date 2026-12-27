// tied & fried co. SEO build (Dec 2026)
// Reads the live recipes, prices and FAQ straight out of index.html (by loading it in headless Chrome),
// then writes:
//   jigs/index.html            all recipes, one crawlable page
//   jigs/<slug>/index.html     one page per recipe (Product + Breadcrumb schema)
//   img/jigs/<slug>.webp       jig picture for the page (same render the site draws)
//   img/jigs/<slug>-share.jpg  1200x630 share picture (Facebook, Google, texts)
//   sitemap.xml                every indexable page in the repo, found on its own
//   robots.txt
//   crappie-jig-basics/index.html, feeds/chatgpt-products.jsonl, feeds/google-products.xml, llms.txt (Dec 12 2026)
// Then checks every page (titles, descriptions, canonical, JSON-LD, alt text) and fails loud if something is off.
// Usage: node tools/seo/build.mjs [siteRoot]   (needs puppeteer-core + Chrome; CHROME env var or /usr/bin/google-chrome)
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";
import { handBuilt } from "./handbuilt.mjs";
import { polish } from "./polish.mjs";
import { crappieWords } from "./crappie-words.mjs";

const ROOT = path.resolve(process.argv[2] || ".");
const SITE = "https://tiedandfriedco.com";
const CHROME = process.env.CHROME || "/usr/bin/google-chrome";
const BRAND = "tied & fried co.";
const SOCIAL = [
  "https://www.facebook.com/profile.php?id=61597254127661",
  "https://www.instagram.com/tiedandfriedco/",
  "https://www.youtube.com/@tiedandfriedco",
  "https://www.tiktok.com/@tiedandfriedco"
];
// pages that must never be in the sitemap (private tools, redirects)
const SKIP_DIRS = ["lake", "review", "tools", "node_modules", ".git", ".github", "img"];

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slug = n => n.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const money = c => "$" + (c / 100).toFixed(2);
const write = (rel, data) => { const f = path.join(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };

/* ---------- 1. read the shop out of index.html ---------- */
const INDEX = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const HOOK_AT = "var RSEL = {};";
if (INDEX.split(HOOK_AT).length !== 2) throw new Error("build.mjs: can't find '" + HOOK_AT + "' once in index.html; update HOOK_AT");
const HOOKED = INDEX.replace(HOOK_AT, "window.__seo={get P(){return PRESETS},get F(){return FAQ},get S(){return SHOP},jc:jigCanvas,pa:parts};\n" + HOOK_AT);

const TYPES = { ".html": "text/html", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp" };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  if (u === "/" || u === "/index.html") { res.writeHead(200, { "content-type": "text/html" }); return res.end(HOOKED); }
  const f = path.join(ROOT, u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
}).listen(0);
const PORT = server.address().port;

const browser = await puppeteer.launch({ executablePath: CHROME, args: ["--no-sandbox", "--headless=new"] });
const page = await browser.newPage();
await page.setRequestInterception(true);
page.on("request", r => (r.url().startsWith("http://127.0.0.1:" + PORT) || r.url().startsWith("data:")) ? r.continue() : r.abort());
await page.goto("http://127.0.0.1:" + PORT + "/", { waitUntil: "domcontentloaded" });
await page.waitForFunction("window.__seo && window.__seo.P", { timeout: 30000 });
const shop = await page.evaluate(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const pic = async r => { let c; for (let k = 0; k < 60; k++){ c = __seo.jc(r, true); if (c && c.width) break; await wait(200); } return c; };
  const out = [];
  for (const ps of __seo.P){
    const c = await pic(ps.r), q = __seo.pa(ps.r);
    // page picture: 720 wide webp
    const w = 720, h = Math.round(c.height * w / c.width), a = document.createElement("canvas"); a.width = w; a.height = h;
    a.getContext("2d").drawImage(c, 0, 0, w, h);
    // share picture: 1200x630, top of the render (the jig), no stretching
    const s = document.createElement("canvas"); s.width = 1200; s.height = 630;
    const sh = c.width * 630 / 1200; s.getContext("2d").drawImage(c, 0, 0, c.width, sh, 0, 0, 1200, 630);
    // feed picture (Billy, Dec 13 2026): 1000x1000 square, whole jig + logo, photo edges faded into the stone color
    const f = document.createElement("canvas"); f.width = f.height = 1000; const g = f.getContext("2d"), BG = "rgb(229,224,220)";
    g.fillStyle = BG; g.fillRect(0, 0, 1000, 1000);
    const cw = c.width * 0.97, dh = Math.round(c.height * 1000 / cw), y0 = Math.round((1000 - dh) / 2);
    g.drawImage(c, 0, 0, cw, c.height, 0, y0, 1000, dh);
    for (const [ya, yb] of [[y0, y0 + 70], [y0 + dh, y0 + dh - 70]]){ const gr = g.createLinearGradient(0, ya, 0, yb); gr.addColorStop(0, BG); gr.addColorStop(1, "rgba(229,224,220,0)"); g.fillStyle = gr; g.fillRect(0, Math.min(ya, yb), 1000, 70); }
    const pick = o => o && { name: o.name, brand: o.brand, plain: o.plain, mat: o.mat, fin: o.fin, label: o.label, hook: o.hook };
    out.push({ name: ps.name, note: ps.note || "", r: ps.r, p: { w: pick(q.w), head: pick(q.head), eye: pick(q.eye), body: pick(q.body), top: pick(q.top), bottom: pick(q.bottom) },
      webp: a.toDataURL("image/webp", 0.82), share: s.toDataURL("image/jpeg", 0.82), feed: f.toDataURL("image/jpeg", 0.86), iw: w, ih: h });
  }
  return { recipes: out, faq: __seo.F, shop: JSON.parse(JSON.stringify(__seo.S)) };
});
await browser.close(); server.close();
if (!shop.recipes.length) throw new Error("no recipes found");

/* ---------- 2. plain-English words for Google (the fun names stay on the page too) ---------- */
const plain = n => String(n || "").replace(/^Fl\. /, "fluorescent ").replace(/^Glow /, "glow ").replace(/\bRobins\b/, "robin's").toLowerCase();
// "Pearl" color in pearl chenille reads "white pearl chenille", not "pearl pearl chenille"
const bodyWords = (n, m) => n === m.split(" ")[0] ? (n === "pearl" ? "white " : "") + m : n + " " + m;
const MAT = { pearl: "pearl chenille", fuzzy: "chenille", tinsel: "tinsel chenille", marabou: "marabou", kip: "kip tail" };
function words(p){
  const two = p.top.name !== p.bottom.name;
  const tailMat = MAT[p.bottom.mat] || p.bottom.mat || "marabou";
  return {
    head: plain(p.head.name) + (p.head.fin === "candy" ? " candy" : "") ,
    eye: p.eye && p.eye.name ? plain(p.eye.name) + " 3-D eye" : "no eye",
    body: bodyWords(plain(p.body.name), MAT[p.body.mat] || "chenille"),
    tail: (two ? plain(p.top.name) + " over " + plain(p.bottom.name) : plain(p.top.name)) + " " + tailMat,
    tailShort: two ? plain(p.top.name) + " and " + plain(p.bottom.name) : plain(p.top.name)
  };
}
const S = shop.shop;
const tiers = S.priceTiers.slice().sort((a, b) => a.min - b.min);         // 1, 12, 24
const low = Math.min(...tiers.map(t => t.cents)), high = Math.max(...tiers.map(t => t.cents));
const priceLine = tiers.map((t, i) => i === 0 ? money(t.cents) + " a jig" : money(t.cents) + " at " + t.min + "+").join(", ");
const PACK_N = Math.max(S.minOrder, S.minPerDesign);   // smallest order you can check out (3 jigs, Dec 13 2026)
const SIZES = "1/32, 1/16 or 1/8 oz";
const today = new Date().toISOString().slice(0, 10);
/* Dec 11 2026 (owner): every visible color word is our brand name + the material, never plain or Barlow's color words */
const FIN = { flake: "flake", candy: "candy", glow: "glow", metal: "metallic", pearl: "pearl", matte: "matte" };
function bwords(p){
  const two = p.top.brand !== p.bottom.brand, tm = MAT[p.bottom.mat] || p.bottom.mat || "marabou";
  return { head: p.head.brand + (FIN[p.head.fin] ? " " + FIN[p.head.fin] : ""),
    eye: p.eye && p.eye.name ? (p.eye.brand || "") + " 3-D eye" : "No eye",
    body: p.body.brand + " " + (MAT[p.body.mat] || "chenille"),
    tail: (two ? p.top.brand + " over " + p.bottom.brand : p.top.brand) + " " + tm };
}
const recipes = shop.recipes.map(x => ({ ...x, slug: slug(x.name), w: words(x.p), b: bwords(x.p) }));
/* Dec 11 2026 (owner): visible color lines use our brand names; plain words stay in alt text and meta for Google */
/* Billy Dec 20 2026: articles (color guide, answers, guide pages) use plain color names for Google; builder + jig pages keep our brand names */
const pn = o => (o && (o.plain || o.brand)) || "";
const plainLine = x => { const p = x.p, two = p.top && p.bottom && p.top.brand !== p.bottom.brand;
  return `${pn(p.head)}${FIN[p.head.fin] ? " " + FIN[p.head.fin] : ""} head, ${pn(p.body)} body, ${two ? pn(p.top) + " over " + pn(p.bottom) : pn(p.bottom)} tail`; };
const brandLine = x => { const p = x.p, two = p.top && p.bottom && p.top.brand !== p.bottom.brand;
  return `${p.head.brand} head, ${p.body.brand} body, ${two ? p.top.brand + " over " + p.bottom.brand : p.bottom.brand} tail`; };

/* ---------- 3. page shell: same brand look, tiny and fast (no app JS) ---------- */
// header + footer: taken from the Jigs of the Month page (the static-page version of the site header), so every
// static page matches it; falls back to a plain header if that page or its marker comment goes away.
const ROTM = fs.existsSync(path.join(ROOT, "jigs-of-the-month/index.html")) ? fs.readFileSync(path.join(ROOT, "jigs-of-the-month/index.html"), "utf8") : "";
const rotmCSS = (ROTM.match(/<style[^>]*>([\s\S]*?)<\/style>/) || ["", ""])[1];
const cut = rotmCSS.indexOf("/* site header + footer");
const SITECSS = cut > -1 ? rotmCSS.slice(cut) : "";
const unCurrent = s => s.replace(/ aria-current="page"/g, "");
let HEADER = SITECSS ? unCurrent((ROTM.match(/<header class="top">[\s\S]*?<\/header>/) || [""])[0]) : "";
let FOOTER = SITECSS ? unCurrent((ROTM.match(/<footer class="foot">[\s\S]*?<\/footer>/) || [""])[0]) : "";
if (!HEADER || !FOOTER){
  const logo = (INDEX.match(/<a class="brand"[^>]*>([\s\S]*?)<\/a>/) || [])[1] || "";
  const footNav = ((INDEX.match(/<nav class="fnav"[\s\S]*?<\/nav>/) || [""])[0]).replace(/href="#/g, 'href="/#');
  HEADER = `<header class="top"><div class="top-in"><a class="brand" href="/" aria-label="tied &amp; fried co. home">${logo}</a><nav class="nav" aria-label="Main"><a href="/#build">Build your own</a><a href="/jigs/">Our crappie jigs</a><a href="/#box">Build a crappie jig box</a><a href="/jigs-of-the-month/">Crappie Jigs of the Month club</a><a href="/#checkout">Cart</a></nav></div></header>`;
  FOOTER = `<footer class="foot"><div class="foot-in"><div><b>${esc(BRAND)}</b><br><small>Hand-tied crappie jigs</small></div>${footNav}</div></footer>`;
}
const beacon = (INDEX.match(/<!-- Cloudflare Web Analytics -->[\s\S]*?<\/script>/) || [""])[0];
const CSS = `:root{--chart:#B6E51E;--lake:#34505F;--hand:"Caveat",cursive;--paper:#FCFBF8;--card:#fff;--ink:#1A1A1A;--quiet:#55534D;--line:#DEDAD0;--yellow:#B6E51E;--focus:#34505F;--display:"Bricolage Grotesque","Helvetica Neue",Arial,sans-serif;--body:"Barlow","Helvetica Neue",Arial,sans-serif}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.5 var(--body)}a{color:inherit}:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.wrap{max-width:1100px;margin:0 auto;padding:10px 20px}
.top{border-bottom:2px solid var(--ink)}.top-in,.foot-in{max-width:1100px;margin:0 auto;padding:10px 20px}.top-in{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:8px;text-decoration:none}.brand svg{width:56px;height:auto;display:block}.brand .bt{font:700 30px/1 "Caveat",cursive}
.nav{display:flex;gap:6px 16px;flex-wrap:wrap;font-weight:600}.nav a{text-decoration:none;padding:6px 2px}.nav a:hover{text-decoration:underline}@media(max-width:600px){.top-in{padding:8px 14px;row-gap:2px}.brand svg{width:44px}.brand .bt{font-size:26px}.nav{width:100%;justify-content:space-between;gap:4px 8px;font-size:14px}}
.crumbs{font-size:14px;color:var(--quiet);margin:18px 0 6px}.crumbs a{color:var(--quiet)}
h1,h2,h3{font-family:var(--display);font-weight:800;line-height:1.08;letter-spacing:-.01em;margin:.2em 0 .35em}h1{font-size:clamp(34px,6vw,56px)}h2{font-size:clamp(24px,3.4vw,32px);margin-top:1.6em}h3{font-size:22px;margin-top:1.2em}
.jp-hero{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:32px;align-items:start}@media(max-width:760px){.jp-hero{grid-template-columns:1fr;gap:16px}}
.pic{background:#C4C4C4;border:2px solid var(--ink);border-radius:18px;box-shadow:5px 5px 0 var(--ink);overflow:hidden}.pic img{display:block;width:100%;height:auto}
.lead{font-size:19px;margin:0 0 14px}.price{font-size:20px;font-weight:700;margin:0 0 4px}.small{color:var(--quiet);font-size:15px;margin:0 0 18px}
.bigbtn{display:inline-flex;align-items:center;justify-content:center;min-height:56px;padding:0 26px;background:var(--yellow);color:var(--ink);border:2px solid var(--ink);border-radius:14px;font-weight:700;font-size:19px;text-decoration:none;box-shadow:4px 4px 0 var(--ink)}.bigbtn:active{transform:translate(2px,2px);box-shadow:2px 2px 0 var(--ink)}
.btns{display:flex;gap:12px 20px;align-items:center;flex-wrap:wrap;margin:6px 0 18px}.link{font-weight:700}
dl.spec{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:0;padding:16px 18px;background:var(--card);border:1.5px solid var(--line);border-radius:14px}dl.spec dt{font-weight:700}dl.spec dd{margin:0}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:18px;padding:0;list-style:none}.card{display:block;text-decoration:none;background:var(--card);border:2px solid var(--ink);border-radius:16px;overflow:hidden;box-shadow:4px 4px 0 var(--ink)}
.card img{display:block;width:100%;height:auto;aspect-ratio:720/403;object-fit:contain;background:#C4C4C4}.card b{display:block;font:800 20px/1.15 var(--display);padding:10px 12px 0}.card span{display:block;padding:2px 12px 12px;color:var(--quiet);font-size:14.5px}
@media(max-width:600px){body{font-size:17px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.card b{font-size:17px;padding:8px 10px 0}.card span{font-size:15px;padding:2px 10px 10px;line-height:1.3}.crumbs{font-size:15px}.small{font-size:16px}.grid>li{display:flex}.grid .card{flex:1}}
.faq dt{font-weight:700;margin-top:12px}.faq dd{margin:2px 0 0}
.crumbs a{display:inline-block;padding:12px 0}.crumbs{margin:6px 0 0}.btns .link{display:inline-flex;align-items:center;min-height:44px}.faq dt{margin-top:18px}.faq dd{margin:4px 0 0}
.foot{background:var(--ink);color:var(--paper);margin-top:56px}.foot-in{padding:28px 20px;display:flex;flex-wrap:wrap;gap:10px 18px;justify-content:space-between;font-size:14.5px}.fnav{display:flex;flex-wrap:wrap;gap:8px 18px}.foot a{color:var(--paper)}`;
const CSS_ALL = SITECSS ? CSS.split("\n").filter(l => !/^\.(top|brand|nav|foot)\b|^\.foot\{|^\.top\{/.test(l)).join("\n") + "\n" + SITECSS : CSS;
const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,800&family=Caveat:wght@700&family=Barlow:wght@400;600;700&display=swap" rel="stylesheet">';
const ADDR = { "@type": "PostalAddress", streetAddress: "164 Westline Dr", addressLocality: "Madison", addressRegion: "MS", postalCode: "39110", addressCountry: "US" };
const ORG = { "@type": "Organization", "@id": SITE + "/#org", name: BRAND, legalName: "Billy Boykin Guide Service, LLC", url: SITE + "/", logo: SITE + "/favicon.png", email: S.contactEmail, telephone: "+1-601-228-5447", address: ADDR, sameAs: SOCIAL };
// Dec 19 2026: Billy is the named author on guide, tip and answer pages (E-E-A-T for Google and AI answers)
const BILLY = { "@type": "Person", "@id": SITE + "/#billy", name: "Billy Boykin", jobTitle: "Crappie fishing guide", url: SITE + "/about/",
  address: { "@type": "PostalAddress", addressLocality: "Vicksburg", addressRegion: "MS", addressCountry: "US" }, worksFor: { "@id": SITE + "/#org" },
  sameAs: ["https://www.linkedin.com/in/billy-boykin-7a431a456/"] };

function shell({ url, title, desc, image, ld, body, type = "website" }){
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<link rel="icon" type="image/png" href="/favicon.png">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(BRAND)}">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary_large_image">
${FONTS}
<style>${CSS_ALL}</style>
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": ld }).replace(/</g, "\\u" + "003c")}</script>
${beacon}
</head>
<body>
${HEADER}
<main class="wrap">
${body}
</main>
${FOOTER}
</body>
</html>
`;
}
const crumbsLD = items => ({ "@type": "BreadcrumbList", itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it[0], item: it[1] })) });
const card = x => `<li><a class="card" href="/jigs/${x.slug}/"><img src="/img/jigs/${x.slug}.webp" width="${x.iw}" height="${x.ih}" loading="lazy" decoding="async" alt="${esc(x.name)} crappie jig: ${esc(x.w.head)} head, ${esc(x.w.tailShort)} tail"><b>${esc(x.name)}</b><span>${esc(brandLine(x))}</span><span class="pl">${esc(plainShort(x))}</span></a></li>`;
function cap(s){ return s.charAt(0).toUpperCase() + s.slice(1); }
const plainShort = x => cap(`${x.w.head} head, ${x.w.body.replace(/ chenille$/, "").split(" ").filter((w, i, a) => a.indexOf(w) === i).join(" ")} body, ${x.w.tailShort} tail.`.replace(/\bfluorescent /gi, ''));   // Dec 21 2026: plain colors beside our names
const faqHTML = '<h2>Good to know</h2><dl class="faq">' + shop.faq.map(f => `<dt>${esc(f[0])}</dt><dd>${esc(f[1])}</dd>`).join("") + "</dl>";

/* ---------- 3b. when to fish each recipe (color guide). Names not listed just skip the line. ---------- */
const BEST_FOR = {
  "Silver Queen": "Sunny days and clear water, and the week after a cold front.",
  "Buttermilk": "Clear to lightly stained water, fall and winter. Buttermilk with a Pickle Juice kick.",
  "Blue Plate Special": "Clear water and the week after a cold front.",
  "Moonshine": "Clear water and shad-eating fish.",
  "Ketchup and Fries": "Clear water, any season.",
  "Cotton Candy": "Clear water on bright days.",
  "Sweet Potato Pie": "Spring, stained water and a rising lake. Sweet Potato and Cornbread.",
  "Hot Tamale": "Muddy water and warming weeks. Red Beans and Cornmeal.",
  "Pepper Jelly": "Summer and stained water. Sweet Potato and Pickle Juice.",
  "Pink Lemonade": "Clear to lightly stained water, any season.",
  "Ambrosia": "Stained water on bright days.",
  "Blueberry Cobbler": "Stained water. Blue Plate and Pickle Juice.",
  "Black-Eyed Peas": "Cloudy days and stained water. Plain black and chartreuse, no glitter, a year-round standby.",
  "Muscadine": "Cloudy days and dingy water. Muscadine and Pickle Juice.",
  "Blackberry Jam": "Dark, cloudy days. Cast Iron body with a Pink Lemonade tail.",
  "D's Sweet Tea": "Stained water and cloudy days.",
  "JD4020": "Stained water. Lime Sherbet and Turnip Greens.",
  "Pickled Pigs' Feet": "Calm, clear days. Pink Lemonade and Grits.",
  "Strawberry Shortcake": "Early, late and low light. Glow head.",
  "Boudin": "Warming weeks and stained water. Pecan Pie and Pickle Juice.",
  "Grits": "Clear water, winter and cold fronts. Pearl with black pepper flake and a blue kick.",
  "White Gravy": "Any water, any season. Plain white, the old standby.",
  "Haint Blue": "Clear water, shad-eating fish and the week after a cold front.",
  "Lightning Bug": "Night fishing, dock lights and dark water. Glow head.",
  "Banana Pudding": "Stained water and sunny days. Our giveaway winner, built by Matt Townsend. The silver tail's the spoon."
};
const CONDS = fs.existsSync(path.join(ROOT, "tools/seo/tips.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "tools/seo/tips.json"), "utf8")) : [];
const GUIDE = fs.existsSync(path.join(ROOT, "tools/seo/guide.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "tools/seo/guide.json"), "utf8")) : [];
// Q&A articles from Billy's interviews (Dec 15 2026). Rows with "live": false only build when PREVIEW_ANSWERS=1 is set.
const ANSWERS = (fs.existsSync(path.join(ROOT, "tools/seo/answers.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "tools/seo/answers.json"), "utf8")) : []).filter(a => a.live || process.env.PREVIEW_ANSWERS);
const GTITLE = Object.fromEntries([...CONDS, ...GUIDE, ...ANSWERS].map(x => [x.slug, x.title]));
// Dec 16 2026: "Updated" date shown on guide and condition pages, only for rows that carry an "updated" field (set it when the content really changes)
const fmtD = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const UPD = x => `<p class="small" style="margin:-6px 0 14px">By <a href="/about/">Billy Boykin</a>, crappie guide${x.updated ? ` &middot; Updated ${fmtD(x.updated)}` : ""}</p>`;
const PAGE_LD = (x, url) => [BILLY, { "@type": "WebPage", "@id": url + "#page", url, name: x.title, ...(x.updated ? { dateModified: x.updated } : {}), author: { "@id": SITE + "/#billy" }, publisher: { "@id": SITE + "/#org" } }];
const ASK = (where) => `<h2>What are you seeing ${where}?</h2><p>Tell us what's biting, how deep and what color. We read every one: <a href="mailto:${esc(S.contactEmail)}">${esc(S.contactEmail)}</a></p>`;
/* ---------- 4. write the pages ---------- */
fs.rmSync(path.join(ROOT, "jigs"), { recursive: true, force: true });
for (const x of recipes){
  write(`img/jigs/${x.slug}.webp`, Buffer.from(x.webp.split(",")[1], "base64"));
  write(`img/jigs/${x.slug}-share.jpg`, Buffer.from(x.share.split(",")[1], "base64"));
  write(`img/jigs/${x.slug}-square.jpg`, Buffer.from(x.feed.split(",")[1], "base64"));
  const url = `${SITE}/jigs/${x.slug}/`, img = `${SITE}/img/jigs/${x.slug}-share.jpg`;
  const title = `${x.name} Crappie Jig | ${BRAND}`;
  const desc = `${x.name} crappie jig: ${x.w.head} head, ${x.w.tailShort} tail. Hand-tied in ${SIZES}. From ${money(low)} a jig.`;
  const others = recipes.filter(o => o !== x);
  const ld = [ORG,
    { "@type": "Product", "@id": url + "#product", name: `${x.name} crappie jig`, url, image: [img, `${SITE}/img/jigs/${x.slug}.webp`],
      description: `Hand-tied crappie hair jig. ${cap(x.w.head)} head, ${x.w.eye}, ${x.w.body} body, ${x.w.tail} tail. Comes in ${SIZES}.`,
      sku: "TF-" + x.slug, brand: { "@type": "Brand", name: BRAND }, category: "Fishing Lures > Jigs",
      offers: { "@type": "Offer", url, priceCurrency: "USD", price: (PACK_N * high / 100).toFixed(2), eligibleQuantity: { "@type": "QuantitativeValue", value: PACK_N, unitCode: "C62" }, availability: "https://schema.org/InStock", itemCondition: "https://schema.org/NewCondition", seller: { "@id": SITE + "/#org" },
        // Dec 19 2026: return policy in the offer (Search Console "missing hasMerchantReturnPolicy"); matches /shipping-returns/: damaged or wrong jigs, 14 days, free, no change-of-mind returns
        hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", applicableCountry: "US", returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow", merchantReturnDays: 14, returnMethod: "https://schema.org/ReturnByMail", itemDefectReturnFees: "https://schema.org/FreeReturn", refundType: "https://schema.org/FullRefund", merchantReturnLink: SITE + "/shipping-returns/" },
        shippingDetails: { "@type": "OfferShippingDetails", shippingRate: { "@type": "MonetaryAmount", value: (S.shippingCents / 100).toFixed(2), currency: "USD" }, shippingDestination: { "@type": "DefinedRegion", addressCountry: "US" },
          deliveryTime: { "@type": "ShippingDeliveryTime", handlingTime: { "@type": "QuantitativeValue", minValue: 3, maxValue: 7, unitCode: "DAY" }, transitTime: { "@type": "QuantitativeValue", minValue: 2, maxValue: 5, unitCode: "DAY" } } } } },
    crumbsLD([["Home", SITE + "/"], ["Crappie jigs", SITE + "/jigs/"], [x.name, url]])];
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/jigs/">Crappie jigs</a> › ${esc(x.name)}</nav>
<div class="jp-hero">
<div class="pic"><img src="/img/jigs/${x.slug}.webp" width="${x.iw}" height="${x.ih}" fetchpriority="high" alt="${esc(x.name)} crappie jig: ${esc(x.w.head)} head, ${esc(x.w.body)} body, ${esc(x.w.tail)} tail"></div>
<div>
<h1>${esc(x.name)}</h1>
<p class="lead">${esc(x.b.head)} head, ${esc(x.b.body)} body and a ${esc(x.b.tail)} tail. Tied by hand.</p>
${BEST_FOR[x.name] ? `<p class="small"><b>Best for:</b> ${esc(BEST_FOR[x.name])} <a href="/crappie/#colors">How we pick colors</a></p>` : ""}
<p class="plainc">In plain colors: ${esc(plainShort(x))}</p>
<p class="price">${PACK_N} jigs for ${money(PACK_N * high)} <span class="shipadd">+ ${money(S.shippingCents)} shipping</span></p>
<p class="small">${cap(priceLine)}. ${SHOP_LINE()}</p>
<form class="jbuy" action="/" method="get"><input type="hidden" name="add" value="${x.slug}">
<fieldset class="jsz"><legend>Size <small>(ounces)</small></legend>${[["1-32", "1/32"], ["1-16", "1/16"], ["1-8", "1/8"]].map(([v, l]) => `<label><input type="radio" name="w" value="${v}"${l === (x.r && x.r.weight || "1/16") ? " checked" : ""}><span>${l}</span></label>`).join("")}</fieldset>
<div class="jq"><span class="jql">How many? <small>(${PACK_N} minimum)</small></span><span class="jst"><button type="button" data-d="-1" aria-label="One fewer">&minus;</button><input type="number" name="q" value="${PACK_N}" min="${PACK_N}" max="144" inputmode="numeric" aria-label="How many"><button type="button" data-d="1" aria-label="One more">+</button></span></div>
<button type="submit" class="bigbtn jadd">Add <b class="jn">${PACK_N}</b> to cart <span class="jp">${money(PACK_N * high)}</span></button>
</form>
<div class="btns"><a class="link" href="/#build">Change the colors</a></div>
<script>(function(){var f=document.querySelector(".jbuy");if(!f)return;var T=${JSON.stringify(tiers.map(t => [t.min, t.cents]))},q=f.q,M=${PACK_N};
function each(n){var c=T[0][1];T.forEach(function(t){if(n>=t[0])c=t[1];});return c;}
function up(){var n=Math.max(M,Math.min(144,parseInt(q.value,10)||M));f.querySelector(".jn").textContent=n;f.querySelector(".jp").textContent="$"+(n*each(n)/100).toFixed(2);f.querySelector('[data-d="-1"]').disabled=n<=M;}
f.addEventListener("click",function(e){var b=e.target.closest("[data-d]");if(!b)return;q.value=Math.max(M,Math.min(144,(parseInt(q.value,10)||M)+ +b.dataset.d));up();});
q.addEventListener("input",up);f.addEventListener("submit",function(){q.value=Math.max(M,Math.min(144,parseInt(q.value,10)||M));});up();})();</script>
<dl class="spec">
<dt>Head</dt><dd>${esc(x.b.head)}</dd>
<dt>Eye</dt><dd>${esc(x.b.eye)}</dd>
<dt>Body</dt><dd>${esc(x.b.body)}</dd>
<dt>Tail</dt><dd>${esc(x.b.tail)}</dd>
<dt>Sizes</dt><dd>1/32 oz (#6 hook), 1/16 oz (#4 hook), 1/8 oz (#2 hook)</dd>
</dl>
</div>
</div>
<p class="small">Not sure which color? <a href="/crappie/#colors">Here's how we pick</a>.</p>
${(() => { const pg = [...CONDS, ...GUIDE, ...ANSWERS].filter(p => p.jig === x.name); return pg.length ? `<h2>Where ${esc(x.name)} shines</h2><ul class="shine">${pg.map(p => `<li><a href="/crappie/${p.slug}/">${esc(p.title)}</a></li>`).join("")}</ul><style>.shine{display:flex;flex-wrap:wrap;gap:10px;padding:0;list-style:none}.shine a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border:1.5px solid var(--ink);border-radius:999px;text-decoration:none;font-weight:600;background:var(--card)}</style>` : `<p class="small"><a href="/crappie/">Crappie fishing guide</a>: rigs, weather and what to throw.</p>`; })()}
<h2>More of our crappie jigs</h2>
<ul class="grid">${others.slice(0, 6).map(card).join("")}</ul>
<p class="allr"><a class="link" href="/jigs/">See all ${recipes.length} of our crappie jigs</a></p>
<style>/* Dec 21 2026 shopper walk-through: buy right here, plain colors, shipping up front */
.plainc{color:var(--quiet);font-size:17px;margin:0 0 12px}.shipadd{font-size:17px;font-weight:600;color:var(--quiet)}
.jbuy{margin:6px 0 10px}.jsz{border:0;padding:0;margin:0 0 12px}.jsz legend{font-weight:800;font-size:18px;margin-bottom:6px}.jsz legend small{font-weight:600;color:var(--quiet);font-size:16px}
.jsz{display:flex;gap:8px;flex-wrap:wrap}.jsz label{flex:1;min-width:84px}.jsz input{position:absolute;opacity:0;pointer-events:none}
.jsz span{display:flex;align-items:center;justify-content:center;min-height:52px;border:2px solid var(--ink);border-radius:14px;font-weight:800;font-size:18px;background:#fff;cursor:pointer}
.jsz input:checked+span{background:var(--ink);color:#fff}.jsz input:focus-visible+span{outline:3px solid var(--focus);outline-offset:2px}
.jq{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 14px;flex-wrap:wrap}.jql{font-weight:800;font-size:18px}.jql small{font-weight:600;color:var(--quiet);font-size:16px}
.jst{display:inline-flex;align-items:center;border:2px solid var(--ink);border-radius:14px;background:#fff;overflow:hidden}
.jst button{width:52px;height:52px;border:0;background:none;font-size:24px;font-weight:800;cursor:pointer;color:var(--ink)}.jst button:disabled{opacity:.3}
.jst input{width:56px;height:52px;border:0;text-align:center;font-weight:800;font-size:20px;font-family:inherit;-moz-appearance:textfield}.jst input::-webkit-inner-spin-button{-webkit-appearance:none}
.jadd{width:100%;font-size:20px;gap:8px;cursor:pointer}.jadd .jp{font-weight:600}
.card span.pl{padding-top:0;font-size:15px}
</style>
<style>/* design review Dec 17 2026: spec card looks like the menu board, big order button on phones */
.jp-hero dl.spec{background:#F4EFE4;border:3px solid #1A1A1A;border-radius:16px;box-shadow:6px 6px 0 #1A1A1A;padding:16px 18px}
.jp-hero dl.spec dt{font-weight:800}
.jp-hero dl.spec{margin-bottom:22px}.jp-hero p.small a{white-space:nowrap;display:inline-block}
.allr{margin:18px 0 0}.allr a{display:inline-flex;align-items:center;min-height:48px;font-weight:700;font-size:19px}
@media(max-width:600px){.jp-hero .btns{flex-direction:column;align-items:stretch}.jp-hero .btns .bigbtn{width:100%;justify-content:center;text-align:center}.jp-hero .btns .link{align-self:flex-start}}</style>
${faqHTML}`;
  write(`jigs/${x.slug}/index.html`, shell({ url, title, desc, image: img, ld, body, type: "product" }));
}
function SHOP_LINE(){ return `${S.minOrder > S.minPerDesign ? `Pick ${S.minPerDesign} or more of one jig, ${S.minOrder} jigs per order.` : `Orders start at ${S.minPerDesign} of one jig.`} Ships in ${S.shipPromise}. ${money(S.shippingCents)} shipping, free over ${money(S.freeShipCents)}.`; }

{ // all recipes
  const url = `${SITE}/jigs/`;
  const ld = [ORG, { "@type": "CollectionPage", "@id": url, name: "Our crappie jigs", url,
    mainEntity: { "@type": "ItemList", itemListElement: recipes.map((x, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}/jigs/${x.slug}/`, name: x.name })) } },
    crumbsLD([["Home", SITE + "/"], ["Crappie jigs", url]])];
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › Crappie jigs</nav>
<h1>Our crappie jigs</h1>
<p class="lead">Hand-tied hair jigs, named like Sunday supper. Every one comes in ${SIZES}. ${priceLine}.</p>
<div class="btns"><a class="bigbtn" href="/#recipes">Order crappie jigs</a><a class="link" href="/#build">Or build your own</a></div>
<ul class="grid">${recipes.map(card).join("")}</ul>
<p class="small">Not sure which color? <a href="/crappie/#colors">Here's how we pick</a>.</p>
${faqHTML}`;
  write("jigs/index.html", shell({ url, title: `Crappie Jigs, Hand-Tied | ${BRAND}`, desc: `Hand-tied crappie hair jigs in ${recipes.length} colors, from Pink Lemonade to Moonshine. ${SIZES}. From ${money(low)} a jig.`, image: `${SITE}/og.png`, ld, body }));
}

// retired pages forward here (Billy Dec 15 2026). GitHub Pages has no server redirects: noindex + canonical + instant refresh keeps old links and search traffic.
const redirect = (rel, to) => write(rel + "index.html", `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Moved | ${esc(BRAND)}</title><meta name="robots" content="noindex,follow"><link rel="canonical" href="${SITE}${to}"><meta http-equiv="refresh" content="0; url=${to}"><script>location.replace(${JSON.stringify(to)})</script></head><body><p>This page moved. <a href="${to}">Go there now</a>.</p></body></html>\n`);
const COLOR = {};   // color picker, now a section of the /crappie/ hub (Billy Dec 15 2026: "compress all of the jig color picker onto the page of the crappie fishing guide")
{ // color guide: interactive "what color should I throw?" picker + cheat sheet + seasons
  const url = `${SITE}/crappie/`;
  const by = n => recipes.find(x => x.name.toLowerCase() === n.toLowerCase());
  const M = { sunny: { clear: "Silver Queen", stained: "Sweet Potato Pie", muddy: "Hot Tamale" },
              cloudy: { clear: "Moonshine", stained: "Black-Eyed Peas", muddy: "Pepper Jelly" } };
  const T = {"sunny|clear|normal|day": "Silver Queen", "sunny|clear|normal|low": "Moonshine", "sunny|clear|front|day": "Blue Plate Special", "sunny|clear|front|low": "Silver Queen", "sunny|clear|warm|day": "Buttermilk", "sunny|clear|warm|low": "Blue Plate Special", "sunny|clear|rise|day": "Ketchup and Fries", "sunny|clear|rise|low": "Strawberry Shortcake", "sunny|stained|normal|day": "Sweet Potato Pie", "sunny|stained|normal|low": "Strawberry Shortcake", "sunny|stained|front|day": "Silver Queen", "sunny|stained|front|low": "Blue Plate Special", "sunny|stained|warm|day": "Pepper Jelly", "sunny|stained|warm|low": "Black-Eyed Peas", "sunny|stained|rise|day": "Hot Tamale", "sunny|stained|rise|low": "Pepper Jelly", "sunny|muddy|normal|day": "Hot Tamale", "sunny|muddy|normal|low": "Pink Lemonade", "sunny|muddy|front|day": "Blueberry Cobbler", "sunny|muddy|front|low": "Strawberry Shortcake", "sunny|muddy|warm|day": "Pink Lemonade", "sunny|muddy|warm|low": "Pepper Jelly", "sunny|muddy|rise|day": "Pepper Jelly", "sunny|muddy|rise|low": "Hot Tamale", "cloudy|clear|normal|day": "Moonshine", "cloudy|clear|normal|low": "Blackberry Jam", "cloudy|clear|front|day": "Blueberry Cobbler", "cloudy|clear|front|low": "Strawberry Shortcake", "cloudy|clear|warm|day": "Black-Eyed Peas", "cloudy|clear|warm|low": "Muscadine", "cloudy|clear|rise|day": "D's Sweet Tea", "cloudy|clear|rise|low": "Black-Eyed Peas", "cloudy|stained|normal|day": "Black-Eyed Peas", "cloudy|stained|normal|low": "Muscadine", "cloudy|stained|front|day": "Muscadine", "cloudy|stained|front|low": "Black-Eyed Peas", "cloudy|stained|warm|day": "JD4020", "cloudy|stained|warm|low": "Pepper Jelly", "cloudy|stained|rise|day": "Pepper Jelly", "cloudy|stained|rise|low": "Hot Tamale", "cloudy|muddy|normal|day": "Pepper Jelly", "cloudy|muddy|normal|low": "Hot Tamale", "cloudy|muddy|front|day": "Black-Eyed Peas", "cloudy|muddy|front|low": "Muscadine", "cloudy|muddy|warm|day": "Muscadine", "cloudy|muddy|warm|low": "Black-Eyed Peas", "cloudy|muddy|rise|day": "Hot Tamale", "cloudy|muddy|rise|low": "Pepper Jelly"};
  const EXTRA = [...new Set(Object.values(T))];
  const names = [...new Set([...Object.values(M.sunny), ...Object.values(M.cloudy), ...EXTRA])];
  const J = {}; names.forEach(n => { const x = by(n); if (x) J[n] = { s: x.slug, w: x.iw, h: x.ih, d: plainLine(x) }; });
  const im = (n, cls = "") => { const x = J[n]; return x ? `<img${cls ? ` class="${cls}"` : ""} src="/img/jigs/${x.s}.webp" width="${x.w}" height="${x.h}" decoding="async" alt="${esc(n)} crappie jig">` : ""; };
  const chips = (q, label, opts) => `<fieldset class="cg-q"><legend>${label}</legend><div class="cg-chips">${opts.map(([v, t], i) =>
    `<label><input type="radio" name="${q}" value="${v}"${i ? "" : " checked"}><span>${t}</span></label>`).join("")}</div></fieldset>`;
  const SEASON = [
    ["Winter", "Pickle Juice, Sweet Potato and Grits. Go easy on the glitter.", ["#B6E51E", "#F26A1B", "#EDEBE4"]],
    ["Spring", "Sweet Potato and Cornbread. Cast Iron and Pickle Juice when it clouds up.", ["#F26A1B", "#D9A520", "#1A1A1A"]],
    ["Summer", "Sweet Potato and Pickle Juice. Tinfoil on bright days.", ["#F26A1B", "#B6E51E", "#C3C7CB"]],
    ["Fall", "Buttermilk and Tinfoil, with Cast Iron and Pickle Juice.", ["#FFFFFF", "#C3C7CB", "#1A1A1A"]]
  ];
  const FAQS = [
    ["What color jig is best for crappie?", "There's no one color. Natural and shiny when it's bright and clear, darker when it's cloudy, Sweet Potato or Pickle Juice when the water's stained or muddy. Try Silver Queen, Moonshine or Hot Tamale."],
    ["What color crappie jig for muddy water?", "Loud colors with no glitter. Sweet Potato and Pickle Juice stand out best, like Hot Tamale or Pepper Jelly."],
    ["What color crappie jig on a cloudy day?", "Darker colors with little or no glitter, like Cast Iron and Pickle Juice. Try Black-Eyed Peas."],
    ["What color crappie jig after a cold front?", "Blue Plate, Tinfoil and shad colors, fished slow. Try Blue Plate Special."]
  ];
  const css = `<style>
.cg-kick{display:inline-block;background:var(--chart);border:2px solid var(--ink);border-radius:999px;padding:4px 14px;font-weight:700;font-size:15px;box-shadow:3px 3px 0 var(--ink);margin:6px 0 10px}
.cg-tool{background:var(--card);border:2px solid var(--ink);border-radius:20px;box-shadow:6px 6px 0 var(--ink);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);overflow:hidden;margin:18px 0 8px}
.cg-ask{padding:20px 22px;border-right:2px solid var(--ink)}.cg-ask h2,.cg-res h2{font:700 30px/1 var(--hand);margin:0 0 10px;letter-spacing:0}
.cg-q{border:0;padding:0;margin:0 0 14px}.cg-q legend{font-weight:700;font-size:17px;padding:0;margin-bottom:6px}
.cg-chips{display:flex;flex-wrap:wrap;gap:8px}.cg-chips input{position:absolute;opacity:0;pointer-events:none}
.cg-chips span{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:2px solid var(--ink);border-radius:999px;font-weight:600;font-size:16px;cursor:pointer;background:var(--paper)}
.cg-chips input:checked+span{background:var(--ink);color:#fff}.cg-chips input:focus-visible+span{outline:3px solid var(--focus);outline-offset:2px}
.cg-res{padding:20px 22px;background:#F3F7E6;display:flex;flex-direction:column}
.cg-res .pic{margin:4px 0 12px;max-width:420px}.cg-name{font:800 30px/1.05 var(--display);margin:0}.cg-d{color:var(--quiet);font-size:16px;margin:2px 0 10px}
.cg-why{list-style:none;padding:0;margin:0 0 14px;display:grid;gap:6px}.cg-why li{font-size:17px;padding-left:22px;position:relative}.cg-why li:before{content:"";position:absolute;left:2px;top:.45em;width:11px;height:11px;border-radius:50%;background:var(--chart);border:2px solid var(--ink)}
.cg-res .bigbtn{align-self:flex-start}
.cg-more{margin:14px 0 0;border:2px solid var(--ink);border-radius:14px;background:var(--card);padding:0 16px}.cg-more>summary{min-height:54px;display:flex;align-items:center;font-weight:700;font-size:18px;cursor:pointer}.cg-more[open]{padding-bottom:14px}.cg-sec .cg-h3{margin:14px 0 8px;font-size:21px}.cg-row h3{margin:14px 0 6px;font-size:19px}.cg-sec .cg-tool{margin-top:10px}.cg-cells{max-width:760px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.cg-cells a{display:block;text-decoration:none;background:var(--card);border:2px solid var(--ink);border-radius:14px;overflow:hidden;box-shadow:3px 3px 0 var(--ink)}
.cg-cells i{display:block;font-style:normal;font-weight:700;font-size:15px;padding:6px 10px;background:var(--ink);color:#fff}.cg-cells img{display:block;width:100%;height:auto;background:#C4C4C4}.cg-cells b{display:block;padding:8px 10px 10px;font:800 18px/1.1 var(--display);overflow-wrap:anywhere}
.cg-seas{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;padding:0;list-style:none}
.cg-seas li{background:var(--card);border:2px solid var(--ink);border-radius:16px;padding:14px 16px;box-shadow:3px 3px 0 var(--ink)}.cg-seas b{display:block;font:800 22px/1 var(--display);margin-bottom:8px}.cg-seas p{margin:8px 0 0;font-size:16px}
.cg-dots{display:flex;gap:6px}.cg-dots i{width:26px;height:26px;border-radius:50%;border:2px solid var(--ink)}
.cg-faq details{border-bottom:1.5px solid var(--line)}.cg-faq summary{font-weight:700;font-size:17px;min-height:48px;display:flex;align-items:center;cursor:pointer}.cg-faq p{margin:0 0 14px;font-size:17px}
@media(max-width:760px){.cg-tool{grid-template-columns:1fr}.cg-ask{border-right:0;border-bottom:2px solid var(--ink)}.cg-seas{grid-template-columns:repeat(2,minmax(0,1fr))}
.cg-cells{gap:8px}.cg-cells i{padding:5px 7px}.cg-cells b{font-size:15px;padding:6px 7px 8px}}
</style>`;
  const WL = { clear: "Clear", stained: "Stained", muddy: "Muddy" };
  const sheet = `<div class="cg-sheet">${["sunny", "cloudy"].map(s =>
    `<div class="cg-row"><h3>${s === "sunny" ? "Sunny day" : "Cloudy day"}</h3><div class="cg-cells">${["clear", "stained", "muddy"].map(w => { const n = M[s][w]; return `<a href="/jigs/${J[n].s}/"><i>${WL[w]} water</i>${im(n)}<b>${esc(n)}</b></a>`; }).join("")}</div></div>`).join("")}</div>`;
  const body = `${css}<section class="hub-w cg-sec" id="colors"><div class="chap"><b>01</b><h2>What color should I throw?</h2></div>
<p>Tell us what it's like on the water and we'll hand you a jig.</p>
<form class="cg-tool" id="cg" onsubmit="return false">
<div class="cg-ask"><h2>What's it like out there?</h2>
${chips("sky", "Sky", [["sunny", "Sunny"], ["cloudy", "Cloudy"]])}
${chips("water", "Water", [["clear", "Clear"], ["stained", "Stained"], ["muddy", "Muddy"]])}
${chips("week", "This week", [["normal", "Normal"], ["front", "Cold front"], ["warm", "Warming up"], ["rise", "Lake rising"]])}
${chips("time", "Time of day", [["day", "Daytime"], ["low", "Early, late or night"]])}
</div>
<div class="cg-res" aria-live="polite"><h2>Throw this</h2>
<div class="pic" id="cg-pic">${im("Silver Queen")}</div>
<p class="cg-name" id="cg-name">Silver Queen</p><p class="cg-d" id="cg-d">${esc(J["Silver Queen"].d)}</p>
<ul class="cg-why" id="cg-why"><li>Sunny: natural with some flash.</li><li>Clear water: keep it natural.</li></ul>
<a class="bigbtn" id="cg-go" href="/jigs/${J["Silver Queen"].s}/">Get this jig</a></div>
</form>
<details class="cg-more"><summary>Cheat sheet, colors by season and questions</summary>
<h3 class="cg-h3">The cheat sheet</h3>
${sheet}
<h3 class="cg-h3">By season</h3>
<ul class="cg-seas">${SEASON.map(([n, t, c]) => `<li><b>${n}</b><div class="cg-dots">${c.map(x => `<i style="background:${x}"></i>`).join("")}</div><p>${esc(t)}</p></li>`).join("")}</ul>
<h3 class="cg-h3">Color questions</h3>
<div class="cg-faq">${FAQS.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div>
</details>
<script>(function(){var J=${JSON.stringify(J)},T=${JSON.stringify(T)},f=document.getElementById("cg");
var W={sunny:"Sunny: natural with some flash.",cloudy:"Cloudy: darker, no glitter.",clear:"Clear water: keep it natural.",stained:"Stained water: Sweet Potato and Cornbread stand out.",muddy:"Muddy water: loud colors they can find.",front:"Cold front: Blue Plate and Tinfoil, and slow down.",warm:"Warming up: Pickle Juice gets hot.",rise:"Lake rising: Sweet Potato is the call.",low:"Low light: a darker shape or a glow head shows up best."};
function v(n){return f.querySelector('input[name="'+n+'"]:checked').value}
function go(){var s=v("sky"),w=v("water"),k=v("week"),t=v("time"),n=T[[s,w,k,t].join("|")],why=[W[s],W[w]];if(W[k])why.push(W[k]);if(W[t])why.push(W[t]);
var j=J[n];if(!j)return;var p=document.getElementById("cg-pic"),i=p.querySelector("img");
i.src="/img/jigs/"+j.s+".webp";i.alt=n+" crappie jig";
document.getElementById("cg-name").textContent=n;document.getElementById("cg-d").textContent=j.d;
var u=document.getElementById("cg-why");u.innerHTML="";why.forEach(function(x){var l=document.createElement("li");l.textContent=x;u.appendChild(l)});
document.getElementById("cg-go").href="/jigs/"+j.s+"/"}
f.addEventListener("change",go)})();</script></section>`;
  COLOR.html = body; COLOR.faqs = FAQS;
  redirect("crappie-jig-colors/", "/crappie/#colors");
}

/* ---------- 4c. crappie jig basics: retired Dec 15 2026 (Billy: "redundant information"), forwards to the guide ---------- */
redirect("crappie-jig-basics/", "/crappie/");

/* ---------- 4d. product feeds for ChatGPT (Business Hub) and Google Merchant Center, plus llms.txt (Dec 12 2026) ---------- */
{
  const one = (PACK_N * high / 100).toFixed(2);   // Billy, Dec 13 2026: list a 3-pack at $12, the smallest order you can check out
  const best = n => BEST_FOR[n] ? BEST_FOR[n].split(/(?<=\.) /)[0] : "";   // first sentence only (rest uses our color names)
  const hd = s => s.replace(/^candy (.*) candy$/, "$1 candy");
  const items = recipes.map(x => ({
    id: "TF-" + x.slug, title: `${x.name} hand-tied crappie jigs, ${PACK_N}-pack`, url: `${SITE}/jigs/${x.slug}/`, img: `${SITE}/img/jigs/${x.slug}-square.jpg`,
    desc: `Hand-tied crappie hair jig. ${cap(x.w.head)} head, ${x.w.eye}, ${x.w.body} body, ${x.w.tail} tail. Comes in ${SIZES}.` +
      (best(x.name) ? ` Best for: ${best(x.name)}` : "") + ` Pack of ${PACK_N} jigs, same color, pick your size.`
  }));
  // ChatGPT: JSONL, OpenAI product feed schema (stable), discovery fields only
  write("feeds/chatgpt-products.jsonl", items.map(i => JSON.stringify({ item_id: i.id, title: i.title, description: i.desc, url: i.url,
    brand: BRAND, seller_name: BRAND, image_url: i.img, availability: "in_stock", price: one + " USD",
    target_countries: ["US"], store_country: "US" })).join("\n") + "\n");
  // Google Merchant Center: RSS 2.0 with g: fields (scheduled fetch of this URL)
  write("feeds/google-products.xml", `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>${esc(BRAND)}</title>
<link>${SITE}/</link>
<description>Hand-tied crappie jigs</description>
${items.map(i => `<item>
<g:id>${esc(i.id)}</g:id>
<g:title>${esc(i.title)}</g:title>
<g:description>${esc(i.desc)}</g:description>
<g:link>${esc(i.url)}</g:link>
<g:image_link>${esc(i.img)}</g:image_link>
<g:availability>in_stock</g:availability>
<g:price>${one} USD</g:price>
<g:multipack>${PACK_N}</g:multipack>
<g:brand>${esc(BRAND)}</g:brand>
<g:condition>new</g:condition>
<g:identifier_exists>no</g:identifier_exists>
<g:google_product_category>Sporting Goods &gt; Outdoor Recreation &gt; Fishing &gt; Fishing Tackle &gt; Fishing Baits &amp; Lures</g:google_product_category>
<g:product_type>Fishing Lures &gt; Jigs &gt; Crappie Jigs</g:product_type>
<g:shipping><g:country>US</g:country><g:price>${(S.shippingCents / 100).toFixed(2)} USD</g:price></g:shipping>
</item>`).join("\n")}
</channel>
</rss>
`);
  // llms.txt: a plain map of the shop for AI assistants
  const lc = s => s.charAt(0).toLowerCase() + s.slice(1);
  write("llms.txt", `# ${BRAND}

> Hand-tied crappie hair jigs. ${recipes.length} jigs named like Sunday supper, or build your own colors. Every jig comes in ${SIZES}. ${cap(priceLine)}. Orders start at ${Math.max(S.minOrder, S.minPerDesign)} jigs. Flat $${(S.shippingCents / 100).toFixed(2)} tracked shipping in the US.

Dennis, a retired crappie fisherman from Eagle Lake, ties every jig by hand. Billy, a crappie fishing guide, runs the shop.

## Shop
- [All our crappie jigs](${SITE}/jigs/): every jig with colors, sizes and price
- [Build your own jig](${SITE}/#build): pick head, eye, body and tail colors
- [Crappie Jigs of the Month club, a jig subscription](${SITE}/jigs-of-the-month/): our crappie jig subscription, 6 hand-tied jigs and a crappie recipe every month, $24.99 shipped, or prepaid as a gift

## Help picking
- [What color crappie jig should I throw?](${SITE}/crappie/#colors): pick by sky, water and weather
${CONDS.map(c => `- [${c.title}](${SITE}/crappie/${c.slug}/): ${c.q}`).join("\n")}

## Crappie fishing guide
- [Crappie fishing guide](${SITE}/crappie/): every page in one place
${GUIDE.map(g => `- [${g.title}](${SITE}/crappie/${g.slug}/): ${g.q}`).join("\n")}
- [Crappie lake levels and weather](${SITE}/crappie/lake-levels/): live lake level, wind, pressure and forecast for top crappie lakes

${ANSWERS.length ? `## Straight answers from a crappie guide
${ANSWERS.map(a => `- [${a.title}](${SITE}/crappie/${a.slug}/): ${a.short.split(". ")[0]}.`).join("\n")}

` : ""}## Recipes
${recipes.map(x => `- [${x.name}](${SITE}/jigs/${x.slug}/): ${hd(x.w.head)} head, ${x.w.tailShort} tail${best(x.name) ? ". Best for " + lc(best(x.name)) : ""}`).join("\n")}

## Contact
- Email: ${S.contactEmail}
- Phone: (601) 228-5447 (228-JIGS), call or text
`);
}

/* lake outlines for the wind maps: crappie/lake-levels/<slug>/shape.json. Fetched once from OpenStreetMap (section 4g)
   and kept from build to build, because the crappie folder gets wiped and rebuilt below. */
const LAKE_SHAPES = {};
try { for (const d of fs.readdirSync(path.join(ROOT, "crappie/lake-levels"))){ const f = path.join(ROOT, "crappie/lake-levels", d, "shape.json"); if (fs.existsSync(f)) LAKE_SHAPES[d] = fs.readFileSync(f, "utf8"); } } catch (e) {}

/* shared bits for /crappie/ pages: boat + bank tips, FAQs, rig links */
const LIST = (h, a, cls = "") => a && a.length ? `<h2>${h}</h2><ul class="cd-steps${cls}">${a.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
const GSECT = c => [LIST("From a boat", c.boat), LIST("From the bank", c.bank),
  c.rigs && c.rigs.length ? `<h2>Rigs for this</h2><ul class="cd-more">${c.rigs.filter(r => GTITLE[r]).map(r => `<li><a href="/crappie/${r}/">${esc(GTITLE[r])}</a></li>`).join("")}</ul>` : "",
  c.faq && c.faq.length ? `<h2>Questions folks ask</h2><dl class="faq">${c.faq.map(f => `<dt>${esc(f.q)}</dt><dd>${esc(f.a)}</dd>`).join("")}</dl>` : ""].join("\n");
/* ---------- 4e. crappie by condition: jig-first pages that answer one fishing question each (Dec 12 2026) ----------
   Content lives in tools/seo/tips.json (q, short, steps, data, jig). Add a row there and the page builds itself. */
{
  const byName = Object.fromEntries(recipes.map(x => [x.name, x]));
  fs.rmSync(path.join(ROOT, "crappie"), { recursive: true, force: true });
  const COND_CSS = `<style>.cd-throw{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:24px;align-items:center;background:var(--card);border:2px solid var(--ink);border-radius:18px;box-shadow:5px 5px 0 var(--ink);padding:18px;margin:10px 0 22px}
.cd-throw img{display:block;width:100%;height:auto;background:#C4C4C4;border-radius:12px}.cd-k{font:700 26px/1 var(--hand);margin:0}.cd-n{font:800 clamp(30px,5vw,44px)/1.05 var(--display);margin:2px 0 8px}
.cd-steps{padding-left:1.2em;font-size:18px}.cd-steps li{margin:6px 0}.cd-data{border-left:5px solid var(--chart);padding:6px 0 6px 14px;font-size:17px;color:var(--quiet)}
.cd-more{display:flex;flex-wrap:wrap;gap:10px;padding:0;list-style:none}.cd-more a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border:1.5px solid var(--ink);border-radius:999px;text-decoration:none;font-weight:600;background:var(--card)}
@media(max-width:760px){.cd-throw{grid-template-columns:1fr;gap:12px}}</style>`;
  const more = cur => `<h2>Other days on the water</h2><ul class="cd-more">${CONDS.filter(c => c !== cur).map(c => `<li><a href="/crappie/${c.slug}/">${esc(c.title)}</a></li>`).join("")}</ul>`;
  for (const c of CONDS){
    const j = byName[c.jig]; if (!j) throw new Error("tips.json: no recipe named " + c.jig);
    const url = `${SITE}/crappie/${c.slug}/`;
    const ld = [ORG,
      ...PAGE_LD(c, url),
      { "@type": "FAQPage", "@id": url + "#faq", mainEntity: [{ "@type": "Question", name: c.q, acceptedAnswer: { "@type": "Answer", text: c.short + " Our pick: the " + j.name + " crappie jig." } }, ...(c.faq || []).map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } }))] },
      crumbsLD([["Home", SITE + "/"], ["Crappie guide", SITE + "/crappie/"], [c.title, url]])];
    const body = `${COND_CSS}<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/crappie/">Crappie guide</a> › ${esc(c.title)}</nav>
<h1>${esc(c.title)}</h1>
${UPD(c)}<div class="cd-throw"><a href="/jigs/${j.slug}/"><img src="/img/jigs/${j.slug}.webp" width="${j.iw}" height="${j.ih}" fetchpriority="high" alt="${esc(j.name)} crappie jig: ${esc(j.w.head)} head, ${esc(j.w.tailShort)} tail"></a>
<div><p class="cd-k">Throw this</p><p class="cd-n">${esc(j.name)}</p><p class="small">${esc(plainLine(j))}. Tied by hand in ${SIZES}.</p>
<div class="btns"><a class="bigbtn" href="/jigs/${j.slug}/">Get ${esc(j.name)}</a></div></div></div>
<h2>${esc(c.q)}</h2>
<p class="lead">${esc(c.short)}</p>
<ol class="cd-steps">${c.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol>
${c.data ? `<p class="cd-data">${esc(c.data)}</p>` : ""}
${GSECT(c)}
${c.topics && c.topics.length ? `<h2>Know-how for days like this</h2><ul class="cd-more">${c.topics.filter(r => GTITLE[r]).map(r => `<li><a href="/crappie/${r}/">${esc(GTITLE[r])}</a></li>`).join("")}</ul>` : ""}
<p class="cd-data"><b>This week on your lake:</b> check the level, wind, pressure and 3-day forecast on our <a href="/crappie/lake-levels/">lake levels and weather</a> pages.</p>
${ASK("on your lake")}
<p class="small">Not sure what you're looking at on the water? <a href="/crappie/#colors">Use our color picker</a>.</p>
${more(c)}`;
    write(`crappie/${c.slug}/index.html`, shell({ url, title: `${c.title}: Best Jig and How to Fish It | ${BRAND}`.replace(/: Best Jig and How to Fish It \| /, (m) => (c.title.length > 26 ? ": What to Throw | " : m)),
      desc: c.desc || ((c.short.length > 120 ? c.short.split(". ")[0] + "." : c.short) + ` Throw ${j.name}.`), image: `${SITE}/img/jigs/${j.slug}-share.jpg`, ld, body, type: "article" }));
  }
}

/* ---------- 4f. crappie fishing guide: rigs (boat + bank) and know-how pages from tools/seo/guide.json, plus the /crappie/ hub (Dec 12 2026)
   Each row: slug, kind (rig|topic), who, title, q, desc, short, gear [[k,v]], steps, ways [{h, lead, gear, steps, tips}] (optional), chart {h, note, cols, rows, tips} or a list of them (optional), widget {h, file (html snippet in tools/seo, replaces the chart tables, which move into a collapsed details)} (optional), fig {svg (file in tools/seo), file (/crappie/img/... copy; only crappie/ gets committed by the bot), cap} (optional), boat, bank, when, mistakes, faq [[q,a]], data, jig, jig_why. */
{
  const byName = Object.fromEntries(recipes.map(x => [x.name, x]));
  const G_CSS = `<style>.cd-throw{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:24px;align-items:center;background:var(--card);border:2px solid var(--ink);border-radius:18px;box-shadow:5px 5px 0 var(--ink);padding:18px;margin:10px 0 22px}
.cd-throw img{display:block;width:100%;height:auto;background:#C4C4C4;border-radius:12px}.cd-k{font:700 26px/1 var(--hand);margin:0}.cd-n{font:800 clamp(30px,5vw,44px)/1.05 var(--display);margin:2px 0 8px}
.cd-steps{padding-left:1.2em;font-size:18px}.cd-steps li{margin:6px 0}.cd-data{border-left:5px solid var(--chart);padding:6px 0 6px 14px;font-size:17px;color:var(--quiet)}
.cd-more{display:flex;flex-wrap:wrap;gap:10px;padding:0;list-style:none}.cd-more a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border:1.5px solid var(--ink);border-radius:999px;text-decoration:none;font-weight:600;background:var(--card)}
.gear{display:grid;grid-template-columns:max-content 1fr;gap:8px 16px;font-size:18px;background:var(--card);border:1.5px solid var(--ink);border-radius:14px;padding:14px 16px;margin:8px 0 18px}.gear dt{font-weight:700}.gear dd{margin:0}
.ldc{overflow-x:auto;margin:8px 0 6px}.ldc table{width:100%;border-collapse:collapse;font-size:18px;background:var(--card);border:2px solid var(--ink);border-radius:14px;overflow:hidden}.ldc th,.ldc td{padding:10px 8px;border-bottom:1px solid #0002;text-align:left}.ldc thead th{background:var(--chart);font-weight:800}.ldc tbody th{font-weight:700;white-space:nowrap}
.cd-fig{margin:14px 0 22px}.cd-fig a{display:block;background:#fff;border:2px solid var(--ink);border-radius:14px;overflow:hidden}.cd-fig svg{display:block;width:100%;height:auto}.cd-fig figcaption{margin-top:6px}
.way{border-top:3px solid var(--ink);margin-top:26px;padding-top:4px}.way h3{font-size:20px;margin:16px 0 4px}
.who{display:inline-block;font-weight:700;font-size:15px;border:1.5px solid var(--ink);border-radius:999px;padding:4px 12px;margin:0 6px 8px 0;background:var(--card)}
@media(max-width:760px){.cd-throw{grid-template-columns:1fr;gap:12px}.gear{grid-template-columns:1fr;gap:2px 0}.gear dd{margin-bottom:8px}}</style>`;
  const WHO = { boat: ["Boat"], bank: ["Bank"], both: ["Boat", "Bank"] };
  const RIGS = GUIDE.filter(g => g.kind === "rig"), TOPICS = GUIDE.filter(g => g.kind !== "rig");
  const pills = (arr, cur) => `<ul class="cd-more">${arr.filter(x => x !== cur).map(x => `<li><a href="/crappie/${x.slug}/">${esc(x.title)}</a></li>`).join("")}</ul>`;
  for (const g of GUIDE) if (g.fig) write(g.fig.file.slice(1), fs.readFileSync(path.join(ROOT, "tools/seo", g.fig.svg)));
  for (const g of GUIDE){
    const j = byName[g.jig]; if (!j) throw new Error("guide.json: no recipe named " + g.jig);
    const url = `${SITE}/crappie/${g.slug}/`;
    const faqs = [[g.q, g.short], ...(g.faq || [])];
    const ld = [ORG,
      ...PAGE_LD(g, url),
      { "@type": "FAQPage", "@id": url + "#faq", mainEntity: faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
      ...(g.kind === "rig" ? [{ "@type": "HowTo", "@id": url + "#howto", name: g.title, description: g.short,
        supply: (g.gear || []).map(([k, v]) => ({ "@type": "HowToSupply", name: k + ": " + v })),
        step: g.steps.map((t, i) => ({ "@type": "HowToStep", position: i + 1, text: t })) }] : []),
      crumbsLD([["Home", SITE + "/"], ["Crappie guide", SITE + "/crappie/"], [g.title, url]])];
    const body = `${G_CSS}<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/crappie/">Crappie guide</a> › ${esc(g.title)}</nav>
<h1>${esc(g.title)}</h1>
${UPD(g)}<p>${WHO[g.who || "both"].map(w => `<span class="who">${w}</span>`).join("")}</p>
<h2>${esc(g.q)}</h2>
<p class="lead">${esc(g.short)}</p>
${g.gear && g.gear.length ? `<h2>What you need</h2><dl class="gear">${g.gear.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}
<h2>How to do it</h2><ol class="cd-steps">${g.steps.map(t => `<li>${esc(t)}</li>`).join("")}</ol>
${g.fig ? `<figure class="cd-fig"><a href="${g.fig.file}" aria-label="Open the picture full size">${fs.readFileSync(path.join(ROOT, "tools/seo", g.fig.svg), "utf8").trim()}</a><figcaption class="small">${esc(g.fig.cap)}</figcaption></figure>` : ""}
${g.widget ? `<h2>${esc(g.widget.h)}</h2>${fs.readFileSync(path.join(ROOT, "tools/seo", g.widget.file), "utf8").trim()}<details class="dw-tbl"><summary>See the numbers as a table</summary>${[].concat(g.chart || []).map(ch => `<h3>${esc(ch.h)}</h3><div class="ldc"><table><thead><tr>${ch.cols.map(c => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead><tbody>${ch.rows.map(r => `<tr><th scope="row">${esc(r[0])}</th>${r.slice(1).map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div><p class="small">${esc(ch.note)}</p>`).join("\n")}</details>${LIST("Reading the chart", [].concat(g.chart || []).flatMap(ch => ch.tips || []))}` : [].concat(g.chart || []).map(ch => `<h2>${esc(ch.h)}</h2><div class="ldc"><table><thead><tr>${ch.cols.map(c => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead><tbody>${ch.rows.map(r => `<tr><th scope="row">${esc(r[0])}</th>${r.slice(1).map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div><p class="small">${esc(ch.note)}</p>${LIST("Reading the chart", ch.tips)}`).join("\n")}
${(g.ways || []).map(w => `<section class="way"><h2>${esc(w.h)}</h2><p>${esc(w.lead)}</p>
${w.gear && w.gear.length ? `<dl class="gear">${w.gear.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}
<h3>Step by step</h3><ol class="cd-steps">${w.steps.map(t => `<li>${esc(t)}</li>`).join("")}</ol>
${w.tips && w.tips.length ? `<h3>Tips</h3><ul class="cd-steps">${w.tips.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}</section>`).join("\n")}
${LIST(g.who === "boat" ? "More tips" : "From a boat", g.boat)}
${LIST("From the bank", g.bank)}
${LIST("When it works best", g.when)}
${LIST("Mistakes to skip", g.mistakes)}
${g.data ? `<p class="cd-data">${esc(g.data)}</p>` : ""}
<div class="cd-throw"><a href="/jigs/${j.slug}/"><img src="/img/jigs/${j.slug}.webp" width="${j.iw}" height="${j.ih}" loading="lazy" alt="${esc(j.name)} crappie jig: ${esc(j.w.head)} head, ${esc(j.w.tailShort)} tail"></a>
<div><p class="cd-k">Tie this on</p><p class="cd-n">${esc(j.name)}</p><p>${esc(g.jig_why || "")}</p><p class="small">${esc(plainLine(j))}. Tied by hand in ${SIZES}.</p>
<div class="btns"><a class="bigbtn" href="/jigs/${j.slug}/">Get ${esc(j.name)}</a></div></div></div>
${g.faq && g.faq.length ? `<h2>Questions folks ask</h2><dl class="faq">${g.faq.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join("")}</dl>` : ""}
${(() => { const days = CONDS.filter(c => (c.rigs || []).includes(g.slug) || (c.topics || []).includes(g.slug)); return days.length ? `<h2>${g.kind === "rig" ? "Good days for this rig" : "Days this matters"}</h2><ul class="cd-more">${days.map(c => `<li><a href="/crappie/${c.slug}/">${esc(c.title)}</a></li>`).join("")}</ul>` : ""; })()}
<p class="small"><b>This week on your lake:</b> <a href="/crappie/lake-levels/">lake levels, wind and weather</a></p>
<h2>More rigs</h2>${pills(RIGS, g)}
<h2>More crappie know-how</h2>${pills(TOPICS, g)}
<p class="small"><a href="/crappie/">The whole crappie guide</a> · <a href="/crappie/#colors">Color picker</a></p>`;
    write(`crappie/${g.slug}/index.html`, shell({ url, title: `${g.title} | ${BRAND}`, desc: g.desc, image: `${SITE}/img/jigs/${j.slug}-share.jpg`, ld, body, type: "article" }));
  }
  /* 4g. answers from a guide: Billy's interview answers, cleaned up in his words (tools/seo/answers.json, Dec 15 2026)
     Each row: slug, live, title, q, desc, short, date, sections [{h, steps [..] (numbered, shown first), video {file, poster, cap, name, duration} (files in tools/seo/media, copied to /crappie/img/), p [..], list [..], links [[text, href]]}], faq [[q,a]], related [slugs], jig, jig_why */
  const A_CSS = `<style>.by{font-size:16px;color:var(--quiet);margin:0 0 16px}.by b{color:var(--ink)}
.qa-short{background:var(--card);border:2px solid var(--ink);border-radius:16px;box-shadow:4px 4px 0 var(--ink);padding:16px 18px;margin:8px 0 18px}.qa-short p{margin:0;font-size:19px}.qa-short .cd-k{margin-bottom:4px}
.qa p{font-size:18px}.gg{display:flex;flex-wrap:wrap;gap:16px;background:var(--card);border:2px solid var(--ink);border-radius:16px;box-shadow:4px 4px 0 var(--ink);padding:16px 18px;margin:22px 0}.gg p{font-size:18px;margin:0 0 6px}.gg img{border-radius:12px;object-fit:cover}.gg .cd-more{margin:10px 0 0}</style>`;
  /* guest guides (Billy Dec 22 2026): a row with "by" is credited to that guide from tools/seo/guest-guides.json {name, service, byline, bio, photo, links [[text, url]]} */
  const GUESTS = fs.existsSync(path.join(ROOT, "tools/seo/guest-guides.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "tools/seo/guest-guides.json"), "utf8")) : {};
  const guestOf = a => { if (!a.by) return null; if (!GUESTS[a.by]) throw new Error("guest-guides.json: no guide named " + a.by); return GUESTS[a.by]; };
  const guestLD = (id, w) => ({ "@type": "Person", "@id": `${SITE}/#guide-${id}`, name: w.name, jobTitle: "Crappie fishing guide", worksFor: { "@type": "Organization", name: w.service }, sameAs: w.links.map(x => x[1]) });
  const guestBox = w => `<div class="gg">${w.photo ? `<img src="${esc(w.photo)}" width="120" height="120" loading="lazy" alt="${esc(w.name)}">` : ""}<div><p class="cd-k">Meet the guide</p><p class="cd-n">${esc(w.name)}</p><p><b>${esc(w.service)}</b></p><p>${esc(w.bio)}</p><ul class="cd-more">${w.links.map(([t, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join("")}</ul></div></div>`;
  for (const a of ANSWERS){
    const guest = guestOf(a);
    const j = byName[a.jig]; if (!j) throw new Error("answers.json: no recipe named " + a.jig);
    const url = `${SITE}/crappie/${a.slug}/`;
    const faqs = [[a.q, a.short], ...(a.faq || [])];
    const ld = [ORG, guest ? guestLD(a.by, guest) : BILLY,
      { "@type": "Article", "@id": url + "#article", headline: a.title, description: a.desc, datePublished: a.date, dateModified: a.dateModified || a.date,
        author: { "@id": guest ? `${SITE}/#guide-${a.by}` : SITE + "/#billy" }, publisher: { "@id": SITE + "/#org" }, mainEntityOfPage: url, image: `${SITE}/img/jigs/${j.slug}-share.jpg` },
      { "@type": "FAQPage", "@id": url + "#faq", mainEntity: faqs.map(([q, x]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: x } })) },
      crumbsLD([["Home", SITE + "/"], ["Crappie guide", SITE + "/crappie/"], [a.title, url]])];
    for (const x of a.sections) if (x.video){ for (const f of [x.video.file, x.video.poster]) write("crappie/img/" + f, fs.readFileSync(path.join(ROOT, "tools/seo/media", f)));
      ld.push({ "@type": "VideoObject", name: x.video.name || x.h, description: x.video.cap, thumbnailUrl: `${SITE}/crappie/img/${x.video.poster}`, contentUrl: `${SITE}/crappie/img/${x.video.file}`, uploadDate: a.date, duration: x.video.duration || undefined }); }
    const rel = (a.related || []).filter(r => GTITLE[r]);
    const d = new Date(a.date + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
    const body = `${G_CSS}${A_CSS}<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/crappie/">Crappie guide</a> › ${esc(a.title)}</nav>
<article class="qa">
<h1>${esc(a.title)}</h1>
<p class="by">${esc(a.byline || "Answered by")} ${guest ? `<b>${esc(guest.name)}</b>, ${esc(guest.byline)}` : "<b>Billy Boykin</b>, crappie guide in Vicksburg, Mississippi"} · ${d}</p>
<div class="qa-short"><p class="cd-k">Short answer</p><p>${esc(a.short)}</p></div>
${a.sections.map(x => `<h2 id="${slug(x.h)}">${esc(x.h)}</h2>${x.steps && x.steps.length ? `<ol class="cd-steps">${x.steps.map(t => `<li>${esc(t)}</li>`).join("")}</ol>` : ""}${x.video ? `<figure class="cd-fig"><video src="/crappie/img/${x.video.file}" poster="/crappie/img/${x.video.poster}" width="720" height="900" controls muted loop playsinline preload="none" style="display:block;width:100%;max-width:480px;height:auto;border:2px solid var(--ink);border-radius:14px;background:#000"></video><figcaption class="small">${esc(x.video.cap)}</figcaption></figure>` : ""}${(x.p || []).map(t => `<p>${esc(t)}</p>`).join("")}${x.list && x.list.length ? `<ul class="cd-steps">${x.list.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}${x.links && x.links.length ? `<ul class="cd-more">${x.links.map(([t, u]) => `<li><a href="${u}">${esc(t)}</a></li>`).join("")}</ul>` : ""}`).join("\n")}
</article>
${guest ? guestBox(guest) : ""}
<div class="cd-throw"><a href="/jigs/${j.slug}/"><img src="/img/jigs/${j.slug}.webp" width="${j.iw}" height="${j.ih}" loading="lazy" alt="${esc(j.name)} crappie jig: ${esc(j.w.head)} head, ${esc(j.w.tailShort)} tail"></a>
<div><p class="cd-k">Tie this on</p><p class="cd-n">${esc(j.name)}</p><p>${esc(a.jig_why || "")}</p><p class="small">${esc(plainLine(j))}. Tied by hand in ${SIZES}.</p>
<div class="btns"><a class="bigbtn" href="/jigs/${j.slug}/">Get ${esc(j.name)}</a></div></div></div>
${a.faq && a.faq.length ? `<h2>Questions folks ask</h2><dl class="faq">${a.faq.map(([q, x]) => `<dt>${esc(q)}</dt><dd>${esc(x)}</dd>`).join("")}</dl>` : ""}
${rel.length ? `<h2>Read next</h2><ul class="cd-more">${rel.map(r => `<li><a href="/crappie/${r}/">${esc(GTITLE[r])}</a></li>`).join("")}</ul>` : ""}
<h2>More answers from a guide</h2>${pills(ANSWERS, a)}
<p class="small"><a href="/crappie/">The whole crappie guide</a> · <a href="/crappie/#colors">Color picker</a></p>`;
    write(`crappie/${a.slug}/index.html`, shell({ url, title: `${a.title} | ${BRAND}`, desc: a.desc, image: `${SITE}/img/jigs/${j.slug}-share.jpg`, ld, body, type: "article" }));
  }
  // hub
  const url = `${SITE}/crappie/`;
  const all = [...CONDS, ...GUIDE, ...ANSWERS];
  const ld = [ORG, { "@type": "CollectionPage", "@id": url, name: "Crappie fishing guide", url,
      hasPart: all.map(x => ({ "@type": "WebPage", name: x.title, url: `${SITE}/crappie/${x.slug}/` })) },
    { "@type": "FAQPage", "@id": url + "#faq", mainEntity: COLOR.faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
    crumbsLD([["Home", SITE + "/"], ["Crappie guide", url]])];
  // hub order (Billy Dec 12 2026): rod and reel rigs first, trolling rigs last
  const TROLL = ["spider-rigging-for-crappie", "long-line-trolling-for-crappie", "pulling-crankbaits-for-crappie"];
  const HUB_RIGS = [...RIGS.filter(x => !TROLL.includes(x.slug)), ...RIGS.filter(x => TROLL.includes(x.slug))];
  const HUB = Object.fromEntries([...CONDS.map(x => [`/crappie/${x.slug}/`, { short: esc(x.short || ""), who: [] }]),
    ...GUIDE.map(x => [`/crappie/${x.slug}/`, { short: esc(x.short || ""), who: WHO[x.who || "both"] }]),
    ...ANSWERS.map(x => [`/crappie/${x.slug}/`, { short: esc(x.short || ""), who: [] }])]);
  const HUB_PHOTO = { src: "/img/home/hero-dennis.jpg", w: 2160, h: 1660, alt: "Dennis holding a big crappie on the boat", cap: "Dennis with a good one" };
  // hub as steps (Billy Dec 16 2026: "make them steps... leads people logically through building their strategy"; no red 01/02 numbers)
  // Billy Dec 17 2026: our real features up front (lake levels, color picker, rig guides); the Q&A answer pages are articles in their own section, not mixed into the steps
  const BY = Object.fromEntries([...CONDS, ...GUIDE].map(x => [x.slug, x]));
  const used = new Set();
  const pick = slugs => slugs.map(x => BY[x]).filter(Boolean).filter(x => (used.add(x.slug), true));
  const row = (href, t, d) => `<li><a href="${href}"><b>${esc(t)}</b>${d ? `<span>${esc(d)}</span>` : ""}</a></li>`;
  // first few links show; the rest fold under "See all" so the page stays short (links stay in the HTML for search)
  const list = (arr, extra = [], show = 4) => { const rows = [...extra.map(e => row(...e)), ...arr.map(x => row(`/crappie/${x.slug}/`, x.title, x.short || ""))];
    return `<ul class="st-l">${rows.slice(0, show).join("")}</ul>` + (rows.length > show ? `<details class="st-more"><summary>See all ${rows.length}</summary><ul class="st-l">${rows.slice(show).join("")}</ul></details>` : ""); };
  const NLAKES = fs.existsSync(path.join(ROOT, "tools/seo/lakes.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "tools/seo/lakes.json"), "utf8")).length : 0;
  const ST_CSS = `<style>
.st-jump{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0;margin:14px 0 4px}.st-jump a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border:1.5px solid var(--ink);border-radius:999px;background:#fff;color:var(--ink);font-weight:700;font-size:16px;text-decoration:none}
.st-tools{list-style:none;padding:0;margin:22px 0 0;display:grid;grid-template-columns:1fr;gap:14px}
.st-tools a{display:block;height:100%;box-sizing:border-box;background:var(--card,#FFFBF0);border:2px solid var(--ink);border-radius:16px;box-shadow:4px 4px 0 var(--ink);padding:16px 44px 16px 18px;color:var(--ink);text-decoration:none;position:relative}
.st-tools a:after{content:"";position:absolute;right:20px;top:50%;width:12px;height:12px;border-right:3px solid var(--ink);border-top:3px solid var(--ink);transform:translateY(-50%) rotate(45deg)}
.st-tools .tg{display:inline-block;background:#B6E51E;border:1.5px solid var(--ink);border-radius:999px;padding:2px 10px;font-weight:800;font-size:14px;letter-spacing:.04em;text-transform:uppercase;margin-bottom:6px}
.st-tools b{display:block;font-size:22px;line-height:1.2}.st-tools span{display:block;font-size:17px;line-height:1.35;color:var(--quiet);margin-top:4px}
@media(min-width:760px){.st-tools{grid-template-columns:repeat(3,1fr)}}
.st{margin:46px 0 0;padding-top:4px;border-top:2px solid var(--ink)}.st-k{margin:14px 0 2px;font-weight:800;font-size:15px;letter-spacing:.08em;text-transform:uppercase;color:var(--quiet)}
.st h2{margin:0 0 6px}.st>p{margin:0 0 12px;font-size:18px}
.st-l{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:1fr;border-top:1px solid #DEDAD0}.st-l li{border-bottom:1px solid #DEDAD0}
.st-l a{display:flex;flex-direction:column;justify-content:center;min-height:56px;padding:10px 34px 10px 2px;color:var(--ink);text-decoration:none;position:relative}
.st-l a:after{content:"";position:absolute;right:8px;top:50%;width:10px;height:10px;border-right:3px solid #7FA80A;border-top:3px solid #7FA80A;transform:translateY(-50%) rotate(45deg)}
.st-l b{font-size:18px;line-height:1.25}.st-l span{display:none;color:var(--quiet);font-size:16px;line-height:1.35;margin-top:2px}
@media(min-width:760px){.st-l{grid-template-columns:1fr 1fr;column-gap:28px}.st-l span{display:block}}
.st-more>summary{display:flex;align-items:center;min-height:52px;font-weight:700;font-size:17px;color:var(--ink);cursor:pointer;list-style:none}.st-more>summary::-webkit-details-marker{display:none}.st-more>summary:after{content:"+";margin-left:8px;font-size:22px;line-height:1}.st-more[open]>summary:after{content:"\\2212"}.st-more[open]>summary{display:none}.st-more>.st-l{border-top:0}.st-h3{margin:22px 0 6px;font-size:22px}.st .cg-sec{margin:6px 0 18px}
.st-feat{display:block;background:var(--ink);color:#fff;border-radius:16px;padding:16px 46px 16px 18px;margin:0 0 14px;text-decoration:none;position:relative}
.st-feat:after{content:"";position:absolute;right:20px;top:50%;width:12px;height:12px;border-right:3px solid #B6E51E;border-top:3px solid #B6E51E;transform:translateY(-50%) rotate(45deg)}
.st-feat b{display:block;font-size:21px;color:#B6E51E}.st-feat span{display:block;font-size:17px;margin-top:3px;color:#fff}
.ar-l{list-style:none;padding:0;margin:8px 0 0;display:grid;grid-template-columns:1fr;gap:14px}
.ar-l a{display:grid;grid-template-columns:96px 1fr;gap:14px;align-items:start;background:#fff;border:1.5px solid var(--ink);border-radius:14px;padding:12px;color:var(--ink);text-decoration:none;height:100%;box-sizing:border-box}
.ar-l img{width:96px;height:96px;object-fit:cover;background:#F4F1E8;border-radius:10px}
.ar-l b{display:block;font-size:19px;line-height:1.25}.ar-l p{margin:6px 0 0;font-size:16px;line-height:1.4;color:var(--ink)}.ar-l small{display:block;margin-top:8px;font-size:15px;color:var(--quiet)}
@media(min-width:760px){.ar-l{grid-template-columns:1fr 1fr}}.st-more>.ar-l{margin-top:14px}
</style>`;
  const S1 = pick(["crappie-when-the-lake-is-rising", "crappie-when-the-lake-is-falling", "crappie-fishing-in-wind", "crappie-and-barometric-pressure", "crappie-after-a-cold-front"]);
  const S2 = pick(["winter-crappie", "spring-crappie", "summer-crappie", "fall-crappie", "crappie-water-temperature-guide", "crappie-in-muddy-water", "crappie-in-clear-water", "crappie-sunny-vs-cloudy-days", "crappie-early-late-and-at-night"]);
  const S3 = pick([...HUB_RIGS.map(x => x.slug), "finding-crappie-without-livescope", "crappie-fishing-from-the-bank"]);
  const S4 = pick(["what-size-jig-for-crappie", "crappie-minnows-vs-jigs", "best-line-for-crappie"]);
  const MORE = [...CONDS, ...GUIDE].filter(x => !used.has(x.slug));   // new guide pages land here until they get a step
  // articles: Billy's answers, newest first, beginners on top
  const ARTS = [...ANSWERS].sort((x, y) => (x.slug === "how-to-catch-crappie-for-beginners" ? -1 : y.slug === "how-to-catch-crappie-for-beginners" ? 1 : String(y.date).localeCompare(String(x.date))));
  const artCard = a => { const j = byName[a.jig]; const d = new Date(a.date + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    return `<li><a href="/crappie/${a.slug}/">${j ? `<img src="/img/jigs/${j.slug}-square.jpg" width="96" height="96" loading="lazy" alt="">` : "<span></span>"}<div><b>${esc(a.title)}</b><p>${esc(a.desc)}</p><small>${esc((guestOf(a) || { name: "Billy Boykin" }).name)} · ${d}</small></div></a></li>`; };
  const picker = COLOR.html.replace(/^([\s\S]*?)<section class="hub-w cg-sec" id="colors"><div class="chap"><b>\d+<\/b><h2>([^<]*)<\/h2><\/div>/, '$1<div class="cg-sec" id="colors"><h3 class="st-h3">$2</h3>').replace(/<\/section>\s*$/, "</div>");
  const step = (n, id, h, p, inner) => `<section class="st" id="${id}"><p class="st-k">Step ${n}</p><h2>${h}</h2><p>${p}</p>${inner}</section>`;
  const tool = (href, tg, t, d) => `<li><a href="${href}"><span class="tg">${tg}</span><b>${t}</b><span>${d}</span></a></li>`;
  const body = `${G_CSS}${ST_CSS}<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › Crappie guide</nav>
<h1>Crappie fishing guide</h1>
<p class="lead">Build your plan in five steps: check the lake, know the season, pick a rig, tie on the right jig, then fry 'em up.</p>
<ul class="st-tools">
${tool("/crappie/lake-levels/", "Live", "Lake levels and wind", `Level, wind map and fishable water for ${NLAKES} lakes.`)}
${tool("#colors", "Tool", "Jig color picker", "Pick your water and sky. It tells you what to throw.")}
${tool("#rigs", "How-to", "Rig guides", `${RIGS.length} ways to fish, step by step, boat or bank.`)}
</ul>
<ul class="st-jump"><li><a href="#lake">The lake</a></li><li><a href="#season">Season</a></li><li><a href="#rigs">Rigs</a></li><li><a href="#jig">Jig and color</a></li><li><a href="#cook">Cook</a></li><li><a href="#articles">Articles</a></li></ul>
${step(1, "lake", "Check your lake", "Is the water rising or falling, and what's the wind and weather doing?", `<a class="st-feat" href="/crappie/lake-levels/"><b>Lake levels and weather</b><span>Live level, wind map and the week ahead for ${NLAKES} lakes</span></a>` + list(S1))}
${step(2, "season", "Know the season and the water", "Time of year, water temperature and water color tell you where they'll be.", list(S2))}
${step(3, "rigs", "Pick your rig", "How to set up and fish each one, from a boat or the bank.", list(S3, [], 12))}
${step(4, "jig", "Tie on the right crappie jig", "Pick a color for today's conditions, then get the size and setup right.", picker + list(S4))}
${step(5, "cook", "Cook 'em", "The best part.", `<a class="st-feat" href="/crappie/how-to-cook-crappie/"><b>How to cook crappie</b><span>Our recipes, newest first</span></a>`)}
${MORE.length ? `<section class="st" id="more"><h2>More from the guide</h2>${list(MORE)}</section>` : ""}
${ARTS.length ? `<section class="st" id="articles"><p class="st-k">Articles</p><h2>Straight answers from a guide</h2><p>Billy answers the questions folks ask most.</p><ul class="ar-l">${ARTS.slice(0, 4).map(artCard).join("")}</ul>${ARTS.length > 4 ? `<details class="st-more"><summary>See all ${ARTS.length} articles</summary><ul class="ar-l">${ARTS.slice(4).map(artCard).join("")}</ul></details>` : ""}</section>` : ""}
<div class="btns" style="margin-top:28px"><a class="bigbtn" href="/jigs/">Shop our crappie jigs</a><a class="link" href="/#build">Build your own</a></div>`;
  // hand-built look (Billy OK'd the hub only, Dec 12 2026): tools/seo/handbuilt.mjs
  write("crappie/index.html", handBuilt(shell({ url, title: `Crappie Fishing Guide and Jig Color Chart | ${BRAND}`,
    desc: "How to catch crappie from a boat or the bank, and what color jig to throw: spider rigging, slip corks, dock shooting, wind, pressure and water temperature.",
    image: `${SITE}/og.png`, ld, body, type: "website" }), "/crappie/", { hub: HUB, photo: HUB_PHOTO }));
}

/* ---------- 4g. crappie lake levels + weather: /crappie/lake-levels/ hub + one page per lake (Dec 15 2026)
   Lakes live in tools/seo/lakes.json (slug, name, short, state, st, town, lat, lon, tz, grid (NWS office/x,y), obs (NWS station), level {src cwms|usgs|nwps, ...} or null).
   The numbers load live in the visitor's browser from tools/seo/lake-live.js (Corps of Engineers, USGS, National Weather Service). */
{
  const LAKES = fs.existsSync(path.join(ROOT, "tools/seo/lakes.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "tools/seo/lakes.json"), "utf8")) : [];
  /* local guide per lake (launches, bait, bank spots, rules): tools/seo/lake-local.json keyed by slug (Dec 17 2026) */
  const LOCAL = fs.existsSync(path.join(ROOT, "tools/seo/lake-local.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "tools/seo/lake-local.json"), "utf8")) : {};
  const gmap = (q, pid) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q) + (pid ? "&query_place_id=" + pid : "");
  const telHref = p => "tel:+1" + p.replace(/\D/g, "");
  const localHTML = (L) => { const G = LOCAL[L.slug]; if (!G) return "";
    const ramps = (G.ramps || []).map(r => `<li class="lg-r"${r.lo != null ? ` data-lo="${r.lo}"${r.hi != null ? ` data-hi="${r.hi}"` : ""}` : ""}><div class="lg-h"><b>${esc(r.name)}</b><span class="lg-st">${r.tag ? esc(r.tag) : r.river ? "River ramp" : r.lower ? "Lower Lake" : r.hi == null ? `Works above ${r.lo} ft` : `Works ${r.lo}&ndash;${r.hi} ft`}</span></div>${r.note ? `<p>${esc(r.note)}</p>` : ""}<a class="lg-map" data-q="${esc(r.name + " boat ramp, " + L.name + ", " + L.st)}" href="${gmap(r.name + " boat ramp, " + L.name + ", " + L.st)}" target="_blank" rel="noopener">Map</a></li>`).join("");
    const card = x => `<li class="lg-s"><b>${esc(x.name)}</b><p>${esc(x.what)}</p><p class="lg-a">${esc(x.addr)}</p><div class="lg-btns"><a href="${telHref(x.phone)}">Call ${esc(x.phone)}</a><a data-q="${esc(x.name + ", " + x.addr)}" href="${gmap(x.name + ", " + x.addr, x.pid)}" target="_blank" rel="noopener">Directions</a>${x.web ? `<a href="${esc(x.web)}" target="_blank" rel="noopener">Website</a>` : ""}</div></li>`;
    const shops = (G.shops || []).map(card).join(""), stay = (G.stay || []).map(card).join("");
    const R = G.rules;
    return `<div class="lg" id="local"><p class="lk7-sub">Checked ${esc(G.checked)}. Ramp status updates with the live lake level.</p>
${R ? `<h3>Rules on ${esc(L.short || L.name)}</h3><dl class="lg-rules">${R.lines.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl><p class="lk-src">From the ${esc(R.by)}. Rules change, so check before you go. <a href="${esc(R.url)}" target="_blank" rel="noopener">Official ${esc(L.short || L.name)} rules</a> · <a href="${esc(R.license)}" target="_blank" rel="noopener">Buy a fishing license</a></p>` : ""}
${ramps ? `<h3>Boat ramps</h3><p class="lg-now" id="lg-now" hidden></p><ul class="lg-list">${ramps}</ul><p class="lk-src">${esc(G.ramps_note)} ${G.ramps_src ? `<a href="${esc(G.ramps_src)}" target="_blank" rel="noopener">Corps ramp list</a>` : ""}</p>` : ""}
${shops ? `<h3>Bait, gas and supplies</h3><ul class="lg-list lg-shops">${shops}</ul>${G.shops_note ? `<p class="lk-src">${esc(G.shops_note)}</p>` : ""}` : ""}
${G.bank && G.bank.length ? `<h3>No boat? Fish from the bank</h3><ul class="lk7-why lg-bank">${G.bank.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
${G.office ? `<p class="lg-off"><b>${esc(G.office.name)}</b> <a href="${telHref(G.office.phone)}">${esc(G.office.phone)}</a><br>${esc(G.office.note)}</p>` : ""}
<p class="lk-src">Run a shop or marina on ${esc(L.name)} and want to be listed? Email <a href="mailto:${esc(S.contactEmail)}">${esc(S.contactEmail)}</a>.</p></div>`; };
  const localParts = (G, cap) => { const p = [G.rules && "rules", G.ramps && G.ramps.length && "boat ramps", G.shops && G.shops.length && "bait shops"].filter(Boolean);
    const t = p.length > 1 ? p.slice(0, -1).join(", ") + " and " + p[p.length - 1] : p[0] || "local guide"; return cap ? t.replace(/\b\w/g, c => c.toUpperCase()).replace(/ (And|To) /g, m => m.toLowerCase()) : t; };
  /* local businesses near each lake (bottom of the lake page, Dec 17 2026): tools/seo/lake-biz.json from Google Maps places within ~20 km; lake-local.json shops/stay show first */
  const BIZ = fs.existsSync(path.join(ROOT, "tools/seo/lake-biz.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "tools/seo/lake-biz.json"), "utf8")) : {};
  const bizHTML = (L) => { const B = BIZ[L.slug]; if (!B) return ""; const G = LOCAL[L.slug] || {};
    const key = n => n.toLowerCase().replace(/[^a-z0-9]/g, "");
    const feat = { bait: (G.shops || []), stay: (G.stay || []) }, fk = new Set([...feat.bait, ...feat.stay].map(x => key(x.name)));
    const row = x => `<li><b>${esc(x.n)}</b>${x.e0 ? `<span class="lb-e0">Non-ethanol gas</span>` : ""}${x.what ? `<p>${esc(x.what)}</p>` : ""}<p class="lb-t">${esc(x.t)}${x.p ? ` · <a href="${telHref(x.p)}">${esc(x.p)}</a>` : ""}</p><div class="lb-l">${x.a ? `<a data-q="${esc(x.n + ", " + x.a)}" href="${gmap(x.n + ", " + x.a, x.pid)}" target="_blank" rel="noopener">Map</a>` : ""}${x.fb ? `<a href="${esc(x.fb)}" target="_blank" rel="noopener">Facebook</a>` : ""}${x.w ? `<a href="${esc(x.w)}" target="_blank" rel="noopener nofollow">Website</a>` : ""}</div></li>`;
    const town = a => { const p = (a || "").split(",").map(t => t.trim()); return p.length >= 3 ? p[p.length - 2] : p[0] || ""; };
    const cats = [["bait", "Bait, tackle and gas"], ["guide", "Charters and guides"], ["stay", "Places to stay and camp"]];
    let total = 0;
    const parts = cats.map(([c, t]) => { const list = [...(feat[c] || []).map(x => ({ n: x.name, what: x.what, t: town(x.addr), a: x.addr, p: x.phone, w: x.web, pid: x.pid, e0: x.e0 })), ...(B[c] || []).filter(x => !fk.has(key(x.n)))];
      if (!list.length) return ""; total += list.length;
      return `<details class="lb-d"${c == "guide" ? " open" : ""}><summary>${t} <span>${list.length}</span></summary><ul class="lb-list">${list.map(row).join("")}</ul>${c == "bait" ? `<p class="lk-src lb-note">Non-ethanol gas is marked when the store or its regulars say so. More stations: <a href="https://www.pure-gas.org/" target="_blank" rel="noopener">pure-gas.org</a>.</p>` : ""}</details>`; }).join("");
    return `<section class="lk-card lk7-sec lb" id="businesses"><h2>Local businesses near ${esc(L.short || L.name)}</h2><p class="lk7-sub">${total == 1 ? "1 place" : total + " places"} close to the lake. Tap a group to open it.</p>${parts}<p class="lk-src">Checked against map listings and local reviews, but call ahead before you drive. Own one of these or see a mistake? Email <a href="mailto:${esc(S.contactEmail)}">${esc(S.contactEmail)}</a>.</p></section>`; };
  /* short teaser on the lake page; the full list lives on /crappie/lake-levels/<slug>/local/ */
  const localTeaser = (L) => { const G = LOCAL[L.slug]; if (!G) return ""; const R = G.rules, nr = (G.ramps || []).length, ns = (G.shops || []).length;
    return `<section class="lk-card lk7-sec lg-t"><h2>Know before you go</h2><p class="lg-now" id="lg-now">${(q => q.slice(0, -1).join(", ") + (q.length > 1 ? " and " : "") + q[q.length - 1])([R && "The lake rules", nr && nr + " boat ramps", ns && ns + (ns == 1 ? " spot" : " spots") + " for bait and gas"].filter(Boolean))}.</p>${R && R.short ? `<p>${esc(R.short)}</p>` : ""}<div class="lg-btns"><a href="/crappie/lake-levels/${L.slug}/local/">${(t => t[0].toUpperCase() + t.slice(1))(localParts(G))}</a></div></section>`; };
  if (LAKES.length){
    write("crappie/lake-levels/live.js", fs.readFileSync(path.join(ROOT, "tools/seo/lake-live.js")));
    const V = fs.statSync(path.join(ROOT, "tools/seo/lake-live.js")).size.toString(36);
    const LK_CSS = `<style>.cd-more{display:flex;flex-wrap:wrap;gap:10px;padding:0;list-style:none}.cd-more a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border:1.5px solid var(--ink);border-radius:999px;text-decoration:none;font-weight:600;background:var(--card)}
.lk-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:18px 0 10px}.lk-card{background:var(--card);border:2px solid var(--ink);border-radius:18px;box-shadow:5px 5px 0 var(--ink);padding:16px 18px;min-width:0}.lk-wide{grid-column:1/-1}
.lk-card h2{font-size:24px;margin:0 0 6px}.lk-card h3{font-size:19px;margin:16px 0 8px}.lk-big{font:800 clamp(40px,7vw,56px)/1 var(--display);margin:6px 0 8px}.lk-big small{font-size:.45em}.lk-na{font-size:32px}
.lk-tag{display:inline-block;font-weight:700;font-size:18px;border:1.5px solid var(--ink);border-radius:999px;padding:4px 12px;margin:0 0 8px;background:#F4EFE4}.lk-rising{background:#B6E51E}.lk-falling{background:#E9B949}
.lk-sub{font-size:18px;margin:4px 0}.lk-src{font-size:16px;color:var(--quiet);margin:10px 0 0}.lk-err,.lk-load{font-size:18px;color:var(--quiet)}
.lk-svg{display:block;width:100%;height:auto;margin:14px 0 4px;background:#FCFBF8;border:1.5px solid #DEDAD0;border-radius:12px}.lk-axis{display:flex;justify-content:space-between;gap:8px;font-size:16px;color:var(--quiet)}
.lk-key{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:16px;margin:8px 0 0}.lk-key i{display:inline-block;width:22px;height:0;border-top:4px solid #34505F;vertical-align:middle;margin-right:6px}.lk-key i.k2{border-top-style:dotted}.lk-key i.k3{border-top:3px dashed #C8321F}
.lk-arr{width:22px;height:22px;display:inline-block;vertical-align:middle;color:var(--lake)}
.lk-hours{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;padding:0;margin:0;list-style:none}.lk-hours li{text-align:center;border:1.5px solid #DEDAD0;border-radius:12px;padding:8px 4px;font-size:17px;display:flex;flex-direction:column;align-items:center;gap:2px}.lk-hours b{font-size:16px}.lk-hours i{font-style:normal;color:var(--quiet);font-size:16px}
.lk-days{list-style:none;padding:0;margin:0}.lk-days li{display:grid;grid-template-columns:150px 110px 1fr 170px 90px;gap:10px;align-items:center;padding:12px 0;border-bottom:1px solid #DEDAD0;font-size:18px}.lk-days li:last-child{border-bottom:0}.lk-t{font-weight:800;font-size:20px}.lk-t em{font-style:normal;color:var(--quiet);font-weight:600}
.lk-tips{list-style:none;padding:0;margin:0;font-size:18px}.lk-tips li{padding:10px 0 10px 30px;border-bottom:1px solid #DEDAD0;position:relative}.lk-tips li:last-child{border-bottom:0}.lk-tips li:before{content:"";position:absolute;left:4px;top:17px;width:12px;height:12px;background:var(--chart);border:2px solid var(--ink);transform:rotate(45deg)}.lk-tips a{font-weight:700}
.lh-group h2{margin-top:1.2em}.lh-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px;padding:0;margin:0;list-style:none}.lh{display:flex;flex-direction:column;gap:6px;height:100%;text-decoration:none;background:var(--card);border:2px solid var(--ink);border-radius:16px;box-shadow:4px 4px 0 var(--ink);padding:14px 16px;font-size:18px}
.lh-shut{display:inline-block;align-self:flex-start;background:#B4441E;color:#fff;font-weight:800;font-size:15px;border-radius:999px;padding:3px 10px;margin:4px 0}.lh>b{font:800 23px/1.1 var(--display)}.lh-town{color:var(--quiet);font-size:16px}.lh-lv,.lh-w{min-height:30px}.lh .lk-tag{font-size:16px;padding:2px 10px;margin:0 0 0 4px}.lh-go{margin-top:auto;font-weight:700;text-decoration:underline}
#lk-live [hidden]{display:none!important}.lk7-sec{margin:20px 0}
.lk7-dp{position:sticky;top:0;z-index:20;background:var(--paper,#FCFBF8);border-bottom:1.5px solid var(--ink);margin:14px -16px 18px;padding:10px 16px 8px}
.lk7-dpl{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:6px}.lk7-dpl b{font-size:21px}.lk7-dpl span{font-size:16px;font-weight:700;border-radius:999px;padding:2px 12px}
.lk7-past{background:#E3E7E9}.lk7-fut{background:#EAF6C2}.lk7-tod{background:var(--ink);color:#B6E51E}
.lk7-days{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.lk7-days button{border:1.5px solid var(--ink);border-radius:10px;background:var(--card);color:var(--ink);padding:6px 0 4px;min-height:60px;cursor:pointer;font:inherit;line-height:1.15;min-width:0}
.lk7-days small{display:block;font-size:14px;color:var(--quiet)}.lk7-days b{display:block;font-size:18px}.lk7-days button.fc{border-style:dashed}.lk7-days button.td{box-shadow:inset 0 -4px 0 #9CC70F}
.lk7-days button.on{background:var(--ink);color:#fff}.lk7-days button.on small{color:#ddd}
.lk7-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.lk7-c{background:var(--card);border:1.5px solid var(--ink);border-radius:14px;padding:12px 14px;min-width:0}
.lk7-c h3{margin:0;font-size:17px;color:var(--quiet);font-weight:700}.lk7-c .lk7-big{font:800 30px/1.1 var(--display);margin:4px 0 2px}.lk7-c .lk7-big small{font-size:.55em}.lk7-c p{margin:0;font-size:17px}
.lk7-sub{color:var(--quiet);margin:0 0 10px;font-size:18px}.lk7-now{margin:2px 0 10px}.lk7-r1{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:36px}.lk7-now b{font:800 28px/1 var(--display);white-space:nowrap}.lk7-q{color:var(--quiet);font-size:18px;line-height:24px;margin:4px 0 0;min-height:48px}
.lk7-tag{display:inline-block;font-weight:700;border-radius:999px;padding:3px 12px;font-size:17px;border:1.5px solid var(--ink);white-space:nowrap}
.lk7-mb{position:relative;border:1.5px solid var(--ink);border-radius:12px;overflow:hidden;background:#EFE8D8}.lk7-mb canvas{display:block;width:100%}.lk7-vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}.lk7-ov{position:absolute;left:0;right:0;top:0;z-index:3;display:grid;grid-template-columns:auto 1fr auto;column-gap:10px;align-items:center;height:68px;box-sizing:border-box;padding:6px 10px;background:rgba(252,251,248,.94);border-bottom:1.5px solid var(--ink)}.lk7-ov #lk-arw{grid-row:1/3}.lk7-ot{display:contents}.lk7-ot b{grid-column:2;grid-row:1;font:800 24px/1.1 var(--display)}.lk7-ot span{grid-column:2/4;grid-row:2;font-size:16px;line-height:1.2;color:var(--quiet);white-space:nowrap}.lk7-ov .lk7-tag{grid-column:3;grid-row:1}.lk7-scr{padding-top:68px;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-x pan-y}.lk7-in{position:relative;margin:0 auto}.lk7-zm{position:absolute;right:8px;bottom:8px;z-index:3;display:flex;flex-direction:column;gap:6px}.lk7-zm button{width:48px;height:48px;border:1.5px solid var(--ink);border-radius:10px;background:#fff;font:800 26px/1 var(--body);color:var(--ink);cursor:pointer}.lk7-zm button:disabled{opacity:.4;cursor:default}.lk7-sc{z-index:3}
.lk-pin{position:absolute;transform:translate(-50%,-100%);pointer-events:none}.lk-pin span{display:block;background:var(--ink);color:#B6E51E;font-weight:800;font-size:15px;padding:3px 8px;border-radius:8px;white-space:nowrap}.lk-pin i{display:block;width:0;height:0;margin:0 auto;border:7px solid transparent;border-top-color:var(--ink)}
.lk7-wb{position:absolute;right:8px;top:8px;background:rgba(255,255,255,.92);border:1.5px solid var(--ink);border-radius:12px;padding:4px 8px;display:flex;align-items:center;gap:6px;font-weight:800;font-size:16px}
.lk7-sc{position:absolute;left:8px;bottom:8px;background:rgba(255,255,255,.9);border-radius:8px;padding:3px 8px;font-size:15px;font-weight:600}.lk7-sc div{height:6px;border:2px solid var(--ink);border-top:0;margin-top:2px}
.lk7-ctrl{display:flex;align-items:center;gap:10px;margin:12px 0 0}.lk7-ctrl button{width:56px;height:52px;flex:none;border:1.5px solid var(--ink);border-radius:12px;background:#B6E51E;color:var(--ink);cursor:pointer;padding:0;display:grid;place-items:center}.lk7-ctrl button:disabled{background:#EEEBE3;color:#9a978f;cursor:default}.lk7-t{flex:1;text-align:center;line-height:1.1}.lk7-t b{display:block;font:800 24px/1.1 var(--display)}.lk7-t small{display:block;font-size:15px;color:var(--quiet);min-height:18px}.lk7-hs{display:block;width:100%;accent-color:#34505F;height:44px;margin:6px 0 0}
.lk7-bars{display:flex;align-items:flex-end;gap:2px;height:90px;margin:8px 0 2px;cursor:pointer}.lk7-bars div{flex:1;border-radius:3px 3px 0 0;background:#C9D6DC;min-height:3px}.lk7-bars div.c5{background:#9CC70F}.lk7-bars div.fcb{opacity:.75;background-image:repeating-linear-gradient(45deg,transparent 0 3px,rgba(255,255,255,.55) 3px 5px)}.lk7-bars div.nil{background:#E6E2D8}.lk7-bars div.on{outline:2px solid var(--ink);outline-offset:1px}
.lk7-barx{display:flex;justify-content:space-between;color:var(--quiet);font-size:15px}.lk7-legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin:12px 0 0;font-size:17px}.lk7-legend span{display:inline-flex;align-items:center;gap:8px}.lk7-legend i{width:24px;height:15px;border-radius:4px;border:1px solid rgba(0,0,0,.25)}
.lk7-tr{display:grid;grid-template-columns:1fr 1fr;gap:14px}.lk7-tr .lk7-c h3{color:var(--ink);font-size:19px}.lk7-tr .lk7-c p{color:var(--quiet);font-size:17px;margin:2px 0 6px}.lk7-tr svg{width:100%;height:auto;display:block}
.lk7-why{padding-left:22px;margin:8px 0 0;font-size:18px}.lk7-why li{margin:0 0 14px}.lk7-why b{display:block;font-size:19px}.lk7-why a{font-weight:700}
@media(max-width:760px){.lk7-grid{grid-template-columns:1fr 1fr}.lk7-tr{grid-template-columns:1fr}.lk7-c .lk7-big{font-size:26px}}
.lg h3{font-size:22px;margin:22px 0 8px}.lg-list{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:10px}.lg-list li{border:1.5px solid #DEDAD0;border-radius:12px;padding:10px 12px;position:relative;font-size:17px}.lg-list p{margin:4px 0 0}
.lg-h{display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding-right:56px}.lg-h b,.lg-s>b{font-size:19px}.lg-st{font-size:15px;font-weight:700;border-radius:999px;padding:2px 10px;background:#F4EFE4}
.lg-r.ok .lg-st{background:#B6E51E}.lg-r.lo .lg-st{background:#F4D9D4}.lg-r.mid .lg-st{background:#E9EEC9}.lg-r.lo{opacity:.75}
.lg-map{position:absolute;right:10px;top:10px;font-weight:700;font-size:16px}.lg-a{color:var(--quiet);font-size:16px}.lg-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.lg-btns a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border:1.5px solid var(--ink);border-radius:999px;text-decoration:none;font-weight:700;background:var(--card);font-size:16px}
.lg-now{font-size:18px;font-weight:700;margin:0 0 10px}.lg-rules{margin:0;display:grid;gap:8px}.lg-rules div{display:grid;grid-template-columns:190px 1fr;gap:10px;border-bottom:1px solid #DEDAD0;padding:8px 0;font-size:18px}.lg-rules dt{font-weight:800}.lg-rules dd{margin:0}.lg-off{font-size:18px;margin:18px 0 6px}.lg-off a{font-weight:700}
@media(max-width:760px){.lg-list{grid-template-columns:1fr}.lg-rules div{grid-template-columns:1fr;gap:2px}}
.lb-d{border:1.5px solid #DEDAD0;border-radius:12px;margin:10px 0;background:var(--card)}.lb-d summary{cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;min-height:56px;padding:0 16px;font-size:19px;font-weight:800}.lb-d summary::-webkit-details-marker{display:none}.lb-d summary span{font-size:15px;background:#F4EFE4;border-radius:999px;padding:2px 10px;margin-left:auto;margin-right:10px}.lb-d summary::after{content:"+";font-size:24px;line-height:1}.lb-d[open] summary::after{content:"\\2212"}
.lb-e0{display:inline-block;margin-left:8px;font-size:14px;font-weight:800;background:#B6E51E;border-radius:999px;padding:2px 10px;vertical-align:2px}.lb-note{padding:0 16px 12px;margin:0}.lb-list{list-style:none;margin:0;padding:0 16px 8px}.lb-list li{border-top:1px solid #DEDAD0;padding:12px 0;font-size:17px}.lb-list b{font-size:18px}.lb-list p{margin:3px 0 0}.lb-t{color:var(--quiet)}.lb-t a{font-weight:700;color:var(--ink)}.lb-l{display:flex;gap:8px;margin-top:8px}.lb-l a{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:1.5px solid var(--ink);border-radius:999px;text-decoration:none;font-weight:700;font-size:16px}
@media(max-width:760px){.lk-grid{grid-template-columns:1fr;gap:16px}.lk-days li{grid-template-columns:1fr auto;gap:2px 10px}.lk-days li>span:nth-child(n+3){grid-column:1/-1;font-size:17px}.lh-list{grid-template-columns:1fr}.lk-hours{grid-template-columns:repeat(4,1fr)}}.lk-sp .lk-sp-big{font-size:1.4em;font-weight:800;margin:4px 0 6px}</style>`;
    /* lake outline from OpenStreetMap (Nominatim, 1 request a second, only for lakes we don't have yet) */
    const OSM_UA = { "User-Agent": "tiedandfriedco-site-build/1.0 (+https://tiedandfriedco.com)", "Accept-Language": "en" };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const kmX = (lat) => 111.32 * Math.cos(lat * Math.PI / 180);
    function clipRing(ring, [w, s, e, n]){   // Sutherland-Hodgman against the box
      let out = ring;
      const edges = [[p => p[0] >= w, (a, b) => { const t = (w - a[0]) / (b[0] - a[0]); return [w, a[1] + t * (b[1] - a[1])]; }],
        [p => p[0] <= e, (a, b) => { const t = (e - a[0]) / (b[0] - a[0]); return [e, a[1] + t * (b[1] - a[1])]; }],
        [p => p[1] >= s, (a, b) => { const t = (s - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), s]; }],
        [p => p[1] <= n, (a, b) => { const t = (n - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), n]; }]];
      for (const [inside, cut] of edges){
        const inp = out; out = [];
        for (let i = 0; i < inp.length; i++){ const cur = inp[i], prev = inp[(i + inp.length - 1) % inp.length];
          if (inside(cur)){ if (!inside(prev)) out.push(cut(prev, cur)); out.push(cur); } else if (inside(prev)) out.push(cut(prev, cur)); }
        if (!out.length) break;
      }
      return out;
    }
    async function lakeShape(L){
      const names = [].concat(L.osm || L.name.replace(/\s*\(.*?\)\s*/g, " ").trim());
      let best = null, failed = false;
      for (const q of names){
        const u = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q, format: "jsonv2", polygon_geojson: "1", polygon_threshold: "0.0002", limit: "10",
          viewbox: [L.lon - 0.5, L.lat + 0.5, L.lon + 0.5, L.lat - 0.5].join(","), bounded: "0" });
        let a;
        try { const r = await fetch(u, { headers: OSM_UA, signal: AbortSignal.timeout(30000) }); await sleep(1100); if (!r.ok) throw new Error(r.status); a = await r.json(); }
        catch (e){ console.log("  lake outline: couldn't reach OpenStreetMap for " + L.slug + " (" + e.message + ")"); failed = true; continue; }
        for (const x of a){
          const g = x.geojson; if (!g || !/Polygon$/.test(g.type)) continue;
          const rings = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).flat();
          let d = 1e9; for (const r of rings) for (const p of r){ const dd = Math.hypot((p[0] - L.lon) * kmX(L.lat), (p[1] - L.lat) * 110.57); if (dd < d) d = dd; }
          const water = /water|reservoir|lake/.test((x.category || "") + " " + (x.type || "") + " " + (x.addresstype || "")) ? 0 : 1;
          if (d < 15 && (!best || water < best.water || (water === best.water && d < best.d))) best = { rings, d, water };
        }
        if (best && !best.water) break;
      }
      if (!best) return failed ? null : { none: true, v: 2 };
      let rings = best.rings, box = [1e9, 1e9, -1e9, -1e9], cut = false;
      for (const p of rings.flat()){ box = [Math.min(box[0], p[0]), Math.min(box[1], p[1]), Math.max(box[2], p[0]), Math.max(box[3], p[1])]; }
      const la0 = (box[1] + box[3]) / 2;
      /* whole lake, every time (Billy Dec 18: the map must show the entire lake; zoom handles the detail) */
      // keep the map between half as tall and one and a half times as tall as wide
      const wk = (box[2] - box[0]) * kmX(la0), hk = (box[3] - box[1]) * 110.57;
      if (hk / wk > 1.5){ const add = (hk / 1.5 - wk) / 2 / kmX(la0); box[0] -= add; box[2] += add; }
      else if (hk / wk < 0.5){ const add = (wk * 0.5 - hk) / 2 / 110.57; box[1] -= add; box[3] += add; }
      const r4 = v => Math.round(v * 1e4) / 1e4;
      const flat = rings.map(r => { const o = []; let lx = null, ly = null; for (const p of r){ const x = r4(p[0]), y = r4(p[1]); if (x !== lx || y !== ly){ o.push(x, y); lx = x; ly = y; } } return o; }).filter(r => r.length > 4);
      return { b: box.map(r4), r: flat, cut, v: 2 };
    }
    let shapeNew = 0;
    for (const L of LAKES){
      /* v2 = whole lake. Redo old cut-down windows and old misses once (Billy Dec 18 2026) */
      if (LAKE_SHAPES[L.slug] && !/"cut":true|"none":true/.test(LAKE_SHAPES[L.slug]) || /"v":2/.test(LAKE_SHAPES[L.slug] || "")){ write(`crappie/lake-levels/${L.slug}/shape.json`, LAKE_SHAPES[L.slug]); continue; }
      if (shapeNew >= 60) continue;
      shapeNew++;
      const sh = await lakeShape(L);
      if (!sh && LAKE_SHAPES[L.slug]){ write(`crappie/lake-levels/${L.slug}/shape.json`, LAKE_SHAPES[L.slug]); continue; }   // OpenStreetMap down: keep the old outline for now
      if (sh){ LAKE_SHAPES[L.slug] = JSON.stringify(sh); write(`crappie/lake-levels/${L.slug}/shape.json`, LAKE_SHAPES[L.slug]); console.log("  lake outline: " + L.slug + (sh.none ? " not found" : " " + sh.r.reduce((a, r) => a + r.length / 2, 0) + " points" + (sh.cut ? " (window)" : ""))); }
    }
    const GROUPS = [["Mississippi", ["MS"]], ["Alabama and Georgia", ["AL", "GA"]], ["Arkansas", ["AR"]], ["Louisiana and Texas", ["LA", "TX"]], ["Kentucky and Tennessee", ["KY", "TN"]], ["Missouri and Oklahoma", ["MO", "OK"]], ["The Carolinas, Virginia and Florida", ["SC", "VA", "NC", "FL"]]];
    const nm = L => L.short || L.name;
    const pub = L => ({ slug: L.slug, name: L.name, tz: L.tz, grid: L.grid, obs: L.obs, level: L.level, tva: L.tva || undefined, ramps: LOCAL[L.slug] ? (LOCAL[L.slug].ramps || []).filter(r => r.lo != null).map(r => [r.lo, r.hi == null ? 9999 : r.hi]) : undefined });
    const js = o => JSON.stringify(o).replace(/</g, "\\u" + "003c");
    const SRC = { cwms: "U.S. Army Corps of Engineers", usgs: "U.S. Geological Survey", nwps: "National Weather Service" };
    const hubURL = `${SITE}/crappie/lake-levels/`;
    for (const L of LAKES){
      const url = `${SITE}/crappie/lake-levels/${L.slug}/`;
      const ld = [ORG, { "@type": "WebPage", "@id": url, name: `${L.name} level, wind and weather`, url,
          about: { "@type": "LakeBodyOfWater", name: L.name, geo: { "@type": "GeoCoordinates", latitude: L.lat, longitude: L.lon } } },
        crumbsLD([["Home", SITE + "/"], ["Crappie guide", SITE + "/crappie/"], ["Lake levels", hubURL], [L.name, url]])];
      const dist = x => Math.hypot(x.lat - L.lat, (x.lon - L.lon) * Math.cos(L.lat * Math.PI / 180)), others = LAKES.filter(x => x !== L && !x.closed).sort((a, c) => dist(a) - dist(c)).slice(0, 8);
      const body = `${LK_CSS}<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/crappie/">Crappie guide</a> › <a href="/crappie/lake-levels/">Lake levels</a> › ${esc(L.name)}</nav>
<h1>${esc(L.name)} level, wind and weather</h1>
${L.closed ? `<section class="lk-shut" role="note"><h2>${esc(L.closed.head)}</h2><p>${esc(L.closed.say)}</p><p>Check with the <a href="${esc(L.closed.url)}" target="_blank" rel="noopener">Corps of Engineers</a> or call the lake office at <a href="tel:${L.closed.phone.replace(/\D/g, "")}">${esc(L.closed.phone)}</a> before you go.</p></section><style>.lk-shut{background:#FFF1E6;border:2px solid #B4441E;border-radius:14px;padding:16px 18px;margin:14px 0 18px}.lk-shut h2{margin:0 0 6px;color:#8A2E10;font-size:24px}.lk-shut p{font-size:18px;margin:6px 0}.lk-shut a{font-weight:800}.lk7-sec:has(#lk-why){display:none}</style>
<p class="lead">Live lake level and weather for ${esc(L.name)} near ${esc(L.town)}, so you can watch the water while the dam gets fixed.</p>` : `<p class="lead">Live lake level, wind and weather for ${esc(L.name)} near ${esc(L.town)}. Today and the next 3 days, plus what the lake is coming off of this past week.</p>`}
<div id="lk-live">
<div class="lk7-dp"><div class="lk7-days" id="lk-dz"></div></div>
<div class="lk7-grid" id="lk-glance"><p class="lk-load">Loading the week...</p></div>
<div id="lk-week" hidden>
<section class="lk-card lk7-sec"><h2 class="lk7-vh">Wind on the water</h2>
<div class="lk7-mb" id="lk-mb"><div class="lk7-ov" aria-live="polite"><svg width="30" height="30" viewBox="-13 -13 26 26" id="lk-arw" aria-hidden="true"><path d="M0-11 L6 7 L0 3 L-6 7Z" fill="#1A1A1A"/></svg><div class="lk7-ot"><b id="lk-spd"></b><span id="lk-dir"></span></div><span class="lk7-tag" id="lk-wtag"></span></div>
<div class="lk7-scr" id="lk-scr"><div class="lk7-in" id="lk-in"><canvas id="lk-cv"></canvas></div></div><div class="lk7-sc" id="lk-sc"></div>
<div class="lk7-zm"><button type="button" id="lk-zi" aria-label="Zoom in">+</button><button type="button" id="lk-zo" aria-label="Zoom out">&minus;</button></div></div>
<div class="lk7-ctrl"><button type="button" id="lk-prev" aria-label="One hour earlier"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M15 4l-8 8 8 8" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="lk7-t" aria-live="polite"><b id="lk-when"></b><small id="lk-src"></small></div><button type="button" id="lk-next" aria-label="One hour later"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M9 4l8 8-8 8" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>
<input class="lk7-hs" type="range" id="lk-hs" min="0" max="23" value="0" aria-label="Pick the hour">
<div class="lk7-bars" id="lk-bars"></div><div class="lk7-barx"><span>12 AM</span><span>6 AM</span><span>Noon</span><span>6 PM</span><span>11 PM</span></div>
<div class="lk7-legend" id="lk-legend"><span><i style="background:#B6E51E"></i>Calm, protected</span><span><i style="background:#A9CBD8"></i>Some chop</span><span><i style="background:#34505F"></i>Rough</span></div>
<p class="lk-src" id="lk-mnote">Calm water is figured from how far the wind runs across open water before it hits a spot. It knows the shoreline and islands, not tree lines or bluffs. Bars at 5 mph or less are green. Striped bars are forecast.</p>
</section>
<section class="lk-card lk7-sec"><h2>What we're coming off of</h2><p class="lk7-sub">The past week on the left, the next 3 days on the right. Solid is what happened, dashed is the forecast.</p><div class="lk7-tr" id="lk-trends"></div></section>
<section class="lk-card lk7-sec"><h2>What's changing</h2><div id="lk-why"></div></section>
</div>
<section class="lk-card lk7-sec"><h2>${L.level && L.level.river ? "River level" : "Lake level"}</h2><div id="lk-level"><p class="lk-load">Checking the lake...</p></div></section>
</div>
<noscript><p class="lead">Turn on JavaScript to see the live numbers.</p></noscript>
${L.species && !L.closed ? `<section class="lk-card lk7-sec lk-sp"><h2>Most common crappie here</h2><p class="lk-sp-big">${esc(L.species.label)}</p><p>${esc(L.species.note)} <a href="${esc(L.species.url)}" target="_blank" rel="noopener">Source: ${esc(L.species.by)}</a></p><p class="small">How to tell them apart: white crappie have 5 or 6 spines on the top fin and dark bars down the side. Black crappie have 7 or 8 spines and scattered speckles.</p></section>` : ""}
${L.closed ? "" : localTeaser(L)}
${L.closed ? "" : bizHTML(L)}
<p class="small">${L.level ? `${L.level.river ? "River" : "Lake"} level from ${L.level.by.startsWith("Alabama Power") ? "Alabama Power through the U.S. Army Corps of Engineers" : "the " + SRC[L.level.src]}. ` : ""}Past wind, temperature and pressure from the nearest airport weather station. Forecast from the National Weather Service. Shoreline from OpenStreetMap. Numbers can lag or have gaps, so use your own eyes on the water.</p>
${ASK("on " + esc(L.name))}
<h2>Reading the conditions</h2><ul class="cd-more"><li><a href="/crappie/crappie-when-the-lake-is-rising/">Rising lake</a></li><li><a href="/crappie/crappie-when-the-lake-is-falling/">Falling lake</a></li><li><a href="/crappie/crappie-after-a-cold-front/">After a cold front</a></li><li><a href="/crappie/crappie-and-barometric-pressure/">Pressure</a></li><li><a href="/crappie/crappie-fishing-in-wind/">Wind</a></li><li><a href="/crappie/crappie-in-muddy-water/">Muddy water</a></li><li><a href="/crappie/crappie-water-temperature-guide/">Water temperature</a></li></ul>
<h2>More lakes nearby</h2><ul class="cd-more">${others.map(x => `<li><a href="/crappie/lake-levels/${x.slug}/">${esc(nm(x))}</a></li>`).join("")}<li><a href="/crappie/lake-levels/">All lakes</a></li></ul>
<div class="btns" style="margin-top:22px"><a class="bigbtn" href="/jigs/">Shop our crappie jigs</a><a class="link" href="/crappie/">Crappie fishing guide</a></div>
<script>window.LAKE=${js(pub(L))}</script><script src="/crappie/lake-levels/live.js?v=${V}" defer></script>`;
      write(`crappie/lake-levels/${L.slug}/index.html`, shell({ url, title: L.closed ? `${nm(L)}: Closed, Level and Weather | ${BRAND}` : `${nm(L)} Level, Wind and Weather | ${BRAND}`,
        desc: L.closed ? `${L.name} is closed to the public right now while the dam is repaired. Live lake level and weather near ${L.town}.` : `Live ${L.name} level, wind, barometric pressure and 3-day forecast near ${L.town}. Crappie fishing conditions in one spot.`,
        image: `${SITE}/og.png`, ld, body, type: "website" }));
      if (LOCAL[L.slug]){
        const lurl = `${SITE}/crappie/lake-levels/${L.slug}/local/`, G = LOCAL[L.slug];
        const lld = [ORG, { "@type": "WebPage", "@id": lurl, name: `${L.name} boat ramps, bait shops and fishing rules`, url: lurl,
            about: { "@type": "LakeBodyOfWater", name: L.name, geo: { "@type": "GeoCoordinates", latitude: L.lat, longitude: L.lon } } },
          crumbsLD([["Home", SITE + "/"], ["Crappie guide", SITE + "/crappie/"], ["Lake levels", hubURL], [L.name, url], ["Ramps, bait and rules", lurl]])];
        const lbody = `${LK_CSS}<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/crappie/">Crappie guide</a> › <a href="/crappie/lake-levels/">Lake levels</a> › <a href="/crappie/lake-levels/${L.slug}/">${esc(L.name)}</a> › Ramps, bait and rules</nav>
<h1>${esc(nm(L))} ${localParts(G)}</h1>
<p class="lead">${(q => q.slice(0, -1).join(", ") + (q.length > 2 ? ", and " : q.length > 1 ? " and " : "") + q[q.length - 1])([G.rules && "The fishing rules", G.ramps && G.ramps.length && "where to launch", G.shops && G.shops.length && "where to get bait and gas"].filter(Boolean)).replace(/^w/, "W")} on ${esc(L.name)} near ${esc(L.town)}.</p>
${localHTML(L)}
<div class="btns" style="margin-top:22px"><a class="bigbtn" href="/crappie/lake-levels/${L.slug}/">${esc(nm(L))} level, wind and weather</a><a class="link" href="/jigs/">Shop our crappie jigs</a></div>
<script>window.LAKE_LOCAL=${js(pub(L))}</script><script src="/crappie/lake-levels/live.js?v=${V}" defer></script>`;
        write(`crappie/lake-levels/${L.slug}/local/index.html`, shell({ url: lurl, title: `${nm(L)} ${localParts(G, true)} | ${BRAND}`,
          desc: `${L.name} boat ramps that work at today's lake level, bait shops and the marina, bank fishing spots and crappie limits near ${L.town}.`,
          image: `${SITE}/og.png`, ld: lld, body: lbody, type: "website" }));
      }
    }
    const ld = [ORG, { "@type": "CollectionPage", "@id": hubURL, name: "Crappie lake levels and weather", url: hubURL,
        hasPart: LAKES.map(L => ({ "@type": "WebPage", name: `${L.name} level, wind and weather`, url: `${SITE}/crappie/lake-levels/${L.slug}/` })) },
      crumbsLD([["Home", SITE + "/"], ["Crappie guide", SITE + "/crappie/"], ["Lake levels", hubURL]])];
    const body = `${LK_CSS}<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/crappie/">Crappie guide</a> › Lake levels</nav>
<h1>Crappie lake levels and weather</h1>
<p class="lead">Lake levels, wind and weather for the big crappie lakes, all in one spot. Tap a lake for pressure, the 3-day forecast and a wind map.</p>
<ul class="cd-more">${GROUPS.filter(([h, sts]) => LAKES.some(L => sts.includes(L.st))).map(([h, sts], i) => `<li><a href="#lh-g${i}">${sts.filter(s => LAKES.some(L => L.st === s)).join(", ").replace(/, ([^,]+)$/, " & $1")}</a></li>`).join("")}</ul>
${GROUPS.filter(([h, sts]) => LAKES.some(L => sts.includes(L.st))).map(([h, sts], i) => { const ls = LAKES.filter(L => sts.includes(L.st)); return ls.length ? `<section class="lh-group" id="lh-g${i}"><h2>${esc(h)}</h2><ul class="lh-list">${ls.map(L => `<li><a class="lh" id="lh-${L.slug}" href="/crappie/lake-levels/${L.slug}/"><b>${esc(L.name)}</b>${L.closed ? `<span class="lh-shut">Closed to the public</span>` : ""}<span class="lh-town">${esc(L.town)}</span><span class="lh-lv">${L.level ? "Checking the level..." : L.tva ? "Level on TVA's site" : "No level gauge"}</span><span class="lh-w">Checking the wind...</span><span class="lh-go">See the full forecast</span></a></li>`).join("")}</ul></section>` : ""; }).join("\n")}
<p class="small" style="margin-top:22px">Lake levels from the U.S. Army Corps of Engineers, U.S. Geological Survey and National Weather Service. Wind and weather from the National Weather Service. Don't see your lake? Email us at <a href="mailto:${esc(S.contactEmail)}">${esc(S.contactEmail)}</a> and we'll add it.</p>
<h2>Reading the conditions</h2><ul class="cd-more"><li><a href="/crappie/crappie-when-the-lake-is-rising/">Fishing a rising lake</a></li><li><a href="/crappie/crappie-when-the-lake-is-falling/">Fishing a falling lake</a></li><li><a href="/crappie/crappie-fishing-in-wind/">Fishing in wind</a></li></ul>
<script>window.LAKES=${js(LAKES.map(pub))}</script><script src="/crappie/lake-levels/live.js?v=${V}" defer></script>`;
    write("crappie/lake-levels/index.html", shell({ url: hubURL, title: `Crappie Lake Levels, Wind and Weather | ${BRAND}`,
      desc: `Live lake levels, wind and weather for ${LAKES.length} top crappie lakes: Grenada, Sardis, Ross Barnett, Kentucky Lake, Weiss, Logan Martin, Lake Fork and more. All in one spot.`,
      image: `${SITE}/og.png`, ld, body, type: "website" }));
  }
}

/* ---------- 4h. how to cook crappie: our cooking recipes, newest first, then the archive (tools/seo/cook.json, Dec 15 2026)
   Each row: title, when (e.g. "January 2027 club recipe", optional), desc, url. Newest first. */
{
  const COOK = fs.existsSync(path.join(ROOT, "tools/seo/cook.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "tools/seo/cook.json"), "utf8")) : [];
  if (COOK.length){
    const url = `${SITE}/crappie/how-to-cook-crappie/`;
    const ld = [ORG, { "@type": "CollectionPage", "@id": url, name: "How to cook crappie", url,
        hasPart: COOK.map(r => ({ "@type": "WebPage", name: r.title, url: SITE + r.url })) },
      crumbsLD([["Home", SITE + "/"], ["Crappie guide", SITE + "/crappie/"], ["How to cook crappie", url]])];
    const body = `<style>.ck{list-style:none;padding:0;margin:14px 0 24px;display:grid;gap:16px}.ck a{display:block;text-decoration:none;background:var(--card);border:2px solid var(--ink);border-radius:16px;box-shadow:4px 4px 0 var(--ink);padding:16px 18px}.ck small{display:block;font:700 22px/1 var(--hand);color:var(--lake);margin-bottom:4px}.ck b{display:block;font:800 clamp(22px,4vw,28px)/1.1 var(--display)}.ck span{display:block;margin-top:6px;font-size:18px;color:var(--quiet)}</style>
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/crappie/">Crappie guide</a> › How to cook crappie</nav>
<h1>How to cook crappie</h1>
<p class="lead">We tie 'em, you fry 'em. Here's how we cook ours. A new recipe comes out every month, and every one gets saved right here.</p>
<ul class="ck">${COOK.map(r => `<li><a href="${r.url}">${r.when ? `<small>${esc(r.when)}</small>` : ""}<b>${esc(r.title)}</b><span>${esc(r.desc)}</span></a></li>`).join("")}</ul>
<p class="small"><a href="/crappie/how-to-clean-crappie/">How to clean crappie</a> · <a href="/crappie/">Crappie fishing guide</a> · <a href="/jigs/">Our crappie jigs</a></p>`;
    write("crappie/how-to-cook-crappie/index.html", shell({ url, title: `How to Cook Crappie: Our Recipes | ${BRAND}`,
      desc: "How to cook crappie: this month's recipe and every crappie recipe we've shared, from a simple hot sauce fry to crispy crappie etouffee.",
      image: `${SITE}/og.png`, ld, body, type: "website" }));
  }
}

/* ---------- 4i. store policy + contact pages (Dec 17 2026, for Google Merchant Center): plain pages built from the POLICY text in index.html ---------- */
{
  const src = (INDEX.match(/var POLICY = (\{[\s\S]*?\n\});/) || [])[1];
  if (!src) throw new Error("index.html: POLICY block not found");
  const POLICY = new Function("return " + src)();
  const PAGES = [["shipping", "shipping-returns", "Shipping and returns: tracked USPS, $6.95 flat or free at $100, ships in 3-7 days. Damaged or wrong jigs re-tied or refunded within 14 days."],
    ["privacy", "privacy", "What tied & fried co. collects when you order, how we use it and who we share it with. We don't sell your information."],
    ["terms", "terms", "Terms of sale for tied & fried co. hand-tied crappie jigs: prices, colors, stock, lead warning and Mississippi law."]];
  for (const [k, sl, desc] of PAGES){
    const p = POLICY[k], url = `${SITE}/${sl}/`;
    const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › ${esc(p.title)}</nav>
<h1>${esc(p.title)}</h1>
${p.body.map(([h, t]) => `<h2>${esc(h)}</h2><p>${esc(t)}</p>`).join("\n")}
<p class="small" style="margin-top:28px">Last updated December 2026. Questions: <a href="mailto:${esc(S.contactEmail)}">${esc(S.contactEmail)}</a> · <a href="tel:+16012285447">(601) 228-JIGS</a> · <a href="/contact/">Contact us</a></p>`;
    write(`${sl}/index.html`, shell({ url, title: `${p.title} | ${BRAND}`, desc, image: `${SITE}/og.png`, ld: [ORG, { "@type": "WebPage", "@id": url, name: p.title, url }, crumbsLD([["Home", SITE + "/"], [p.title, url]])], body }));
  }
  const url = `${SITE}/contact/`;
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › Contact</nav>
<h1>Contact us</h1>
<p class="lead">Questions about an order, a color or a custom jig? Call, text or email. A real person gets back to you.</p>
<dl class="spec" style="max-width:560px">
<dt>Phone</dt><dd><a href="tel:+16012285447">(601) 228-JIGS</a> (601-228-5447), call or text</dd>
<dt>Email</dt><dd><a href="mailto:${esc(S.contactEmail)}">${esc(S.contactEmail)}</a></dd>
<dt>Mail</dt><dd>tied &amp; fried co.<br>164 Westline Dr<br>Madison, MS 39110</dd>
<dt>Business</dt><dd>Billy Boykin Guide Service, LLC, a Mississippi company</dd>
</dl>
<h2>Already ordered?</h2><p><a href="/#status">Check your order</a> with the email you ordered with. Every order gets a tracking number by email when it ships.</p>
<h2>Store policies</h2><ul class="cd-more" style="display:flex;flex-wrap:wrap;gap:10px;padding:0;list-style:none"><li><a href="/shipping-returns/">Shipping and returns</a></li><li><a href="/privacy/">Privacy</a></li><li><a href="/terms/">Terms of sale</a></li><li><a href="/about/">About us</a></li></ul>`;
  write("contact/index.html", shell({ url, title: `Contact Us | ${BRAND}`, desc: "Call, text or email tied & fried co. about an order, a color or a custom crappie jig. Mailing address in Madison, Mississippi.", image: `${SITE}/og.png`,
    ld: [ORG, { "@type": "ContactPage", "@id": url, name: "Contact tied & fried co.", url, about: { "@id": SITE + "/#org" } }, crumbsLD([["Home", SITE + "/"], ["Contact", url]])], body }));
}

/* ---------- 5. sitemap + robots: every indexable page, found on its own ---------- */
function htmlFiles(dir, rel = ""){
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })){
    if (e.isDirectory()){ if (!SKIP_DIRS.includes(e.name) || rel) out = out.concat(htmlFiles(path.join(dir, e.name), rel + e.name + "/")); }
    else if (e.name === "index.html") out.push(rel);
  }
  return out;
}
const lastmod = rel => { try { const d = execSync(`git -C "${ROOT}" log -1 --format=%cs -- "${rel}index.html"`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); return d || today; } catch (e){ return today; } };
/* ---------- 5b. polish pass (Dec 15 2026): even headlines, clean link lists, simple rows on the hubs ---------- */
for (const rel of htmlFiles(ROOT).filter(r => r.startsWith("crappie/"))){ const f = path.join(ROOT, rel, "index.html"); fs.writeFileSync(f, polish(fs.readFileSync(f, "utf8"))); }
/* ---------- 5c. "crappie jigs", not just "jigs" (Billy, Dec 22 2026) ---------- */
for (const rel of htmlFiles(ROOT)) if (rel){ const f = path.join(ROOT, rel, "index.html"), h0 = fs.readFileSync(f, "utf8"), h1 = crappieWords(h0, rel); if (h1 !== h0) fs.writeFileSync(f, h1); }
const pages = htmlFiles(ROOT).filter(rel => !/<meta[^>]+name="robots"[^>]+noindex/i.test(fs.readFileSync(path.join(ROOT, rel, "index.html"), "utf8")));
pages.sort((a, b) => a.length - b.length || a.localeCompare(b));
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  pages.map(rel => `  <url><loc>${SITE}/${rel}</loc><lastmod>${lastmod(rel)}</lastmod></url>`).join("\n") + "\n</urlset>\n");
write("robots.txt", `User-agent: *\nDisallow: /lake/\n\nSitemap: ${SITE}/sitemap.xml\n`);

/* ---------- 6. checks: fail the build instead of shipping a bad page ---------- */
const problems = [], titles = {};
for (const rel of pages){
  const raw = fs.readFileSync(path.join(ROOT, rel, "index.html"), "utf8"), where = "/" + rel;
  const h = raw.replace(/<script(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/g, "");   // check the HTML Google sees first, not JS strings
  const t = (h.match(/<title>([^<]*)<\/title>/) || [])[1], d = (h.match(/<meta name="description" content="([^"]*)"/) || [])[1];
  if (!t) problems.push(where + ": no title"); else { if (titles[t]) problems.push(where + ": same title as " + titles[t]); titles[t] = where; const tl = t.replace(/&[a-z#0-9]+;/gi, "x").length; if (tl > 70) problems.push(where + ": title over 70 characters (" + tl + ")"); }
  if (!d) problems.push(where + ": no meta description"); else if (d.replace(/&[a-z#0-9]+;/gi, "x").length > 170) problems.push(where + ": description over 170 characters (" + d.length + ")");
  const can = (h.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];
  if (!can) problems.push(where + ": no canonical link"); else if (can !== SITE + "/" + rel) problems.push(where + ": canonical points to " + can);
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) problems.push(where + ": needs exactly one h1 in the HTML");
  for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)){ try { JSON.parse(m[1]); } catch (e){ problems.push(where + ": broken JSON-LD"); } }
  for (const m of h.matchAll(/<img\b[^>]*>/g)) if (!/\balt="/.test(m[0])) problems.push(where + ": picture with no alt text");   // alt="" is fine for decoration
  for (const m of h.matchAll(/(?:src|href)="(\/[^"#?]*)"/g)){ const f = path.join(ROOT, m[1]); if (!fs.existsSync(f.endsWith("/") ? path.join(f, "index.html") : f)) problems.push(where + ": broken link " + m[1]); }
}
console.log(`SEO build: ${recipes.length} recipe pages, ${pages.length} pages in sitemap.`);
pages.forEach(p => console.log("  /" + p));
if (problems.length){ console.error("SEO check found problems:\n  " + problems.join("\n  ")); process.exit(1); }
console.log("SEO check passed.");
