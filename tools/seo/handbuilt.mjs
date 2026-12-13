// "Hand-built" look for the crappie guide pages (/crappie/, /crappie/<slug>/,
// /crappie-jig-basics/, /crappie-jig-colors/). Pure post-processing on the
// generated HTML: no words change, only layout + styling. Same function can be
// called from tools/seo/build.mjs right before each page is written.
//
//   import { handBuilt } from './handbuilt.mjs'
//   html = handBuilt(html, '/crappie/spider-rigging-for-crappie/', { hub })
//   hub (optional) = { '/crappie/<slug>/': { short: '...', who: ['Boat','Bank'] } }

export const HB_CSS = String.raw`
/* HAND-BUILT v1 (guide pages) */
html,body{overflow-x:clip}
.fg{--cream:#F4EFE4;--red:#C8321F;--gold:#E9B949;max-width:none;padding:0}
.fgb{max-width:760px;margin:0 auto;padding:6px 20px 40px;box-sizing:border-box}
.fgb.wide{max-width:1100px}
.fgb>:first-child{margin-top:28px}
/* title band */
.hb{background:var(--ink);color:#fff;position:relative}
.hb-in{max-width:760px;margin:0 auto;padding:8px 20px 30px;box-sizing:border-box}
.hb .crumbs,.hb .crumbs a{color:var(--cream)}
.hb-k{display:inline-block;font:700 30px/1 var(--hand);color:var(--chart);transform:rotate(-2.5deg);margin:14px 0 6px}
.hb h1{color:#fff;font-size:clamp(38px,8vw,60px);line-height:1.02;margin:0 0 12px;max-width:15ch}
.hb h2{color:var(--chart);font:700 26px/1.15 var(--hand);margin:18px 0 6px;letter-spacing:0;background:none;padding:0}
.hb .lead{color:#fff;font-size:20px;line-height:1.5;margin:0;max-width:40ch}
.hb .who{background:var(--chart);color:var(--ink);border:2px solid var(--chart);border-radius:6px;font-size:16px;padding:3px 12px;transform:rotate(-1.5deg);margin:0 8px 0 0}
.hb .who+.who{transform:rotate(1.5deg)}
.hb p:has(.who){margin:2px 0 4px}
.hb-ph{display:block;width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;object-position:50% 20%;border:3px solid #fff;border-radius:6px;transform:rotate(1.2deg);box-shadow:6px 6px 0 var(--chart);margin:20px 0 6px}
.hb-cap{font:700 22px/1.2 var(--hand);color:var(--cream);margin:10px 0 0}
.ck{height:16px;background:repeating-linear-gradient(90deg,var(--red) 0 16px,#fff 16px 32px);border-bottom:2px solid var(--ink)}
/* section headings: hand underline */
.fg h2{font-size:clamp(28px,4vw,34px);margin-top:1.7em;padding-bottom:10px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='10' viewBox='0 0 120 10'%3E%3Cpath d='M2 6 C 20 2, 35 9, 55 5 S 95 2, 118 6' fill='none' stroke='%23B6E51E' stroke-width='5' stroke-linecap='round'/%3E%3C/svg%3E") 0 100%/120px 10px no-repeat}
.fg .hb h2{background:none;padding-bottom:0;margin-top:18px}
/* packing list */
.fg .gear{display:block;margin:10px 0 24px;background:var(--cream);border:2px solid var(--ink);border-radius:4px;padding:6px 20px 10px;box-shadow:5px 5px 0 var(--ink);font-size:18px}
.fg .gear dt{font:800 20px/1.2 var(--display);padding:14px 0 2px 34px;position:relative;border-top:2px dashed #1A1A1A40}
.fg .gear dt:first-child{border-top:0}
.fg .gear dt::before{content:"";position:absolute;left:0;top:15px;width:18px;height:18px;border:2.5px solid var(--ink);border-radius:3px;background:#fff}
.fg .gear dt::after{content:"";position:absolute;left:5px;top:12px;width:8px;height:15px;border:solid var(--ink);border-width:0 4px 4px 0;transform:rotate(40deg)}
.fg .gear dd{margin:0 0 10px 34px;line-height:1.55}
/* numbered steps */
.fg ol.cd-steps{list-style:none;padding:0;counter-reset:s;margin:10px 0 24px}
.fg ol.cd-steps li{counter-increment:s;position:relative;padding:4px 0 18px 64px;margin:0;font-size:19px;line-height:1.55}
.fg ol.cd-steps li::before{content:counter(s);position:absolute;left:0;top:0;width:44px;height:44px;border:2.5px solid var(--ink);border-radius:50%;background:var(--chart);font:800 22px/39px var(--display);text-align:center;box-shadow:3px 3px 0 var(--ink)}
.fg ol.cd-steps li::after{content:"";position:absolute;left:22px;top:50px;bottom:4px;border-left:3px dotted #1A1A1A55}
.fg ol.cd-steps li:last-child::after{display:none}
/* tip lists */
.fg ul.cd-steps{list-style:none;padding:0;margin:8px 0 22px}
.fg ul.cd-steps li{position:relative;padding:0 0 0 34px;margin:0 0 14px;font-size:19px;line-height:1.55}
.fg ul.cd-steps li::before{content:"";position:absolute;left:4px;top:.45em;width:13px;height:13px;background:var(--chart);border:2px solid var(--ink);transform:rotate(45deg)}
.fg ul.cd-x li::before{content:"\2715";background:none;border:0;transform:none;color:var(--red);font:900 22px/1 var(--body);top:.12em;left:2px;width:auto;height:auto}
.fg ul.cd-ok li::before{content:"\2713";background:none;border:0;transform:none;color:var(--ink);font:900 22px/1 var(--body);top:.12em;left:2px;width:auto;height:auto}
/* boat + bank side by side */
.fg .split{display:grid;grid-template-columns:1fr;gap:18px;margin-top:1.6em}
.fg .split>section{background:#fff;border:2px solid var(--ink);border-radius:4px;padding:4px 20px 6px}
.fg .split h2{margin-top:.5em;background:none;padding:0;font-size:26px}
.fg .split h2 small{display:block;font:700 22px/1 var(--hand);color:var(--lake);margin-bottom:4px}
/* sticky note */
.fg .cd-data{position:relative;background:var(--gold);color:var(--ink);font:700 26px/1.25 var(--hand);border:0;padding:24px 22px 18px;margin:26px auto 30px;max-width:520px;transform:rotate(-1.2deg);box-shadow:4px 6px 0 #1A1A1A30}
.fg .cd-data::before{content:"";position:absolute;top:-12px;left:50%;width:90px;height:24px;margin-left:-45px;background:#F4EFE4D9;transform:rotate(3deg);border:1px solid #1A1A1A20}
/* drawings: taped print */
.fg .cd-fig a{border:0;border-radius:2px;box-shadow:0 0 0 10px #fff,0 0 0 12px var(--ink),8px 8px 0 12px var(--ink);margin:12px;transform:rotate(-.6deg);position:relative}
.fg .cd-fig figcaption{font:700 22px/1.25 var(--hand);color:var(--quiet);margin:22px 12px 0}
/* jig card */
.fg .cd-throw{border-radius:6px;border-width:2.5px;box-shadow:7px 7px 0 var(--ink);position:relative;padding-top:30px;overflow:hidden}
.fg .cd-throw::before{content:"";position:absolute;left:0;right:0;top:0;height:12px;background:repeating-linear-gradient(90deg,var(--red) 0 12px,#fff 12px 24px);border-bottom:2px solid var(--ink)}
/* FAQ */
.fg details.qa{border-top:2px solid var(--ink)}
.fg details.qa:last-of-type{border-bottom:2px solid var(--ink)}
.fg details.qa summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:16px;min-height:56px;padding:12px 0;font:700 20px/1.35 var(--body)}
.fg details.qa summary::-webkit-details-marker{display:none}
.fg details.qa summary::after{content:"+";flex:none;width:36px;height:36px;border:2px solid var(--ink);border-radius:50%;font:800 26px/31px var(--display);text-align:center;background:var(--chart)}
.fg details.qa[open] summary::after{content:"\2212"}
.fg details.qa p{margin:0 0 18px;font-size:19px;line-height:1.55}
/* quick answers (basics) */
.fg .qa-open{counter-reset:q;margin:16px 0 26px}
.fg .qa-open dt{counter-increment:q;font:800 22px/1.25 var(--display);margin:0;padding:22px 0 6px 52px;position:relative;border-top:2px dashed #1A1A1A40}
.fg .qa-open dt:first-child{border-top:0}
.fg .qa-open dt::before{content:counter(q);position:absolute;left:0;top:16px;font:700 40px/1 var(--hand);color:var(--red)}
.fg .qa-open dd{margin:0 0 6px 52px;font-size:19px;line-height:1.55}
.fg .qa-open dd a{display:inline-flex;align-items:center;min-height:44px;font-weight:700}
.fg .qa-open dd a::after{content:" \2192";white-space:pre}
/* more links: menu board rows */
.fg ul.cd-more{display:grid;grid-template-columns:1fr;gap:0;list-style:none;padding:0;margin:6px 0 24px;border-top:2px solid var(--ink)}
.fg ul.cd-more li{border-bottom:2px dashed #1A1A1A40}
.fg ul.cd-more a{display:flex;align-items:center;gap:12px;min-height:56px;padding:8px 2px;border:0;border-radius:0;background:none;font:700 19px/1.3 var(--body);text-decoration:none;color:var(--ink)}
.fg ul.cd-more a::after{content:"\2192";margin-left:auto;font:800 22px/1 var(--display);transition:transform .15s}
.fg ul.cd-more a:hover::after{transform:translateX(4px)}
/* hub cards */
.fg .chap{display:flex;align-items:baseline;gap:14px;margin-top:1.8em}
.fg .chap b{font:700 44px/1 var(--hand);color:var(--red)}
.fg .chap h2{margin:0}
.fg ul.cards{list-style:none;padding:0;margin:14px 0 26px;display:grid;grid-template-columns:1fr;gap:16px}
.fg ul.cards a{display:block;height:100%;box-sizing:border-box;background:#fff;border:2px solid var(--ink);border-radius:6px;padding:16px 18px 14px;box-shadow:4px 4px 0 var(--ink);text-decoration:none;color:var(--ink);transition:transform .12s,box-shadow .12s}
.fg ul.cards a:hover{transform:translate(-2px,-2px);box-shadow:6px 6px 0 var(--ink)}
.fg ul.cards b{display:block;font:800 21px/1.2 var(--display);margin:0 0 6px}
.fg ul.cards span.d{display:block;font-size:17px;line-height:1.5;color:var(--quiet);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.fg ul.cards i{display:inline-block;font:700 16px/1 var(--body);font-style:normal;background:var(--cream);border:1.5px solid var(--ink);border-radius:4px;padding:4px 8px;margin:10px 6px 0 0}
.fg .btns{margin-top:30px}
@media(min-width:700px){
 .fg .split{grid-template-columns:1fr 1fr}
 .fg ul.cards{grid-template-columns:1fr 1fr}
 .fg ul.cd-more{grid-template-columns:1fr 1fr;column-gap:32px}
 .fg .gear{display:grid;grid-template-columns:max-content 1fr;column-gap:24px}
 .fg .gear dt{padding:14px 0 10px 34px}
 .fg .gear dd{margin:0;padding:14px 0 10px;border-top:2px dashed #1A1A1A40}
 .fg .gear dt:first-child+dd{border-top:0}
 .hb.has-ph .hb-in{display:grid;grid-template-columns:1.1fr .9fr;gap:40px;align-items:center;max-width:1100px;padding-bottom:40px}
}
@media(min-width:1000px){.fgb.wide ul.cards{grid-template-columns:1fr 1fr 1fr}}
`;

const KICK = (p) => p === '/crappie/' ? 'The crappie guide'
  : p === '/crappie-jig-basics/' ? 'Short answers'
  : p === '/crappie-jig-colors/' ? 'Color guide' : null;

const strip = (s) => s.replace(/<[^>]+>/g, '').trim();

export function handBuilt(html, path, opt = {}) {
  const a = html.indexOf('<main class="wrap"'), b = html.indexOf('</main>', a);
  if (a < 0 || b < 0) return html;
  const openEnd = html.indexOf('>', a) + 1;
  let m = html.slice(openEnd, b);

  // page kind
  const hasGear = /<dl class="gear">/.test(m);
  const kick = KICK(path)
    || (/<h2>More crappie know-how<\/h2>/.test(m) ? 'Rig notes' : /<h2>Other days on the water<\/h2>/.test(m) ? 'Day on the water' : 'Know-how');

  // condition pages: jig card sits between h1 and the question; lift the question + lead above it
  m = m.replace(/(<\/h1>\s*)(<div class="cd-throw">[\s\S]*?<\/div><\/div><\/div>\s*)(<h2>[^<]*\?<\/h2>\s*<p class="lead">[\s\S]*?<\/p>)/, '$1$3\n$2');

  // 1) title band: crumbs + kicker span + h1 + who + (question h2 + lead) [+ hub photo]
  const leadEnd = (() => {
    const h1 = m.indexOf('</h1>');
    if (h1 < 0) return -1;
    // take who-line, then a question h2 + lead if they come right after
    const re = /^\s*(<p><span class="who">[\s\S]*?<\/p>\s*)?(<h2>[^<]*\?<\/h2>\s*)?(<p class="lead">[\s\S]*?<\/p>)?/;
    const r = re.exec(m.slice(h1 + 5));
    return h1 + 5 + (r ? r[0].length : 0);
  })();
  const startHero = m.search(/<nav class="crumbs"/);
  if (startHero >= 0 && leadEnd > 0) {
    let hero = m.slice(startHero, leadEnd).replace(/<span class="cg-kick">[^<]*<\/span>\s*/, '');
    hero = hero.replace(/(<\/nav>)/, `$1\n<span class="hb-k">${kick}</span>`);
    const ph = opt.photo ? `<div><img class="hb-ph" src="${opt.photo.src}" width="${opt.photo.w}" height="${opt.photo.h}" alt="${opt.photo.alt}" fetchpriority="high"><p class="hb-cap">${opt.photo.cap || ''}</p></div>` : '';
    const band = `<header class="hb${ph ? ' has-ph' : ''}"><div class="hb-in"><div>${hero}</div>${ph}</div></header><div class="ck" aria-hidden="true"></div>`;
    m = m.slice(0, startHero) + band + m.slice(leadEnd);
  }

  // 2) list flavors by heading
  m = m.replace(/(<h2>Mistakes to skip<\/h2>\s*<ul class="cd-steps)"/g, '$1 cd-x"');
  m = m.replace(/(<h2>When it works best<\/h2>\s*<ul class="cd-steps)"/g, '$1 cd-ok"');

  // 3) boat / bank side by side
  m = m.replace(/<h2>From a boat<\/h2>\s*(<ul class="cd-steps">[\s\S]*?<\/ul>)\s*<h2>From the bank<\/h2>\s*(<ul class="cd-steps">[\s\S]*?<\/ul>)/,
    (_, u1, u2) => `<div class="split"><section><h2><small>If you've got a boat</small>From a boat</h2>${u1}</section><section><h2><small>No boat? No problem</small>From the bank</h2>${u2}</section></div>`);

  // 4) FAQ -> tap-to-open (basics keeps answers open, numbered)
  const toDetails = (dl) => dl.replace(/<dl class="faq">([\s\S]*?)<\/dl>/, (_, inner) =>
    inner.replace(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g, '<details class="qa"><summary>$1</summary><p>$2</p></details>'));
  if (path === '/crappie-jig-basics/') m = m.replace('<dl class="faq">', '<dl class="faq qa-open">');
  else m = m.replace(/<dl class="faq">[\s\S]*?<\/dl>/, toDetails);

  // 5) hub: chapter numbers + cards
  if (path === '/crappie/' && opt.hub) {
    let n = 0;
    m = m.replace(/<h2>([^<]+)<\/h2>\s*<p>([^<]*)<\/p>\s*<ul class="cd-more">([\s\S]*?)<\/ul>/g, (_, h, sub, lis) => {
      n++;
      const cards = lis.replace(/<li><a href="([^"]+)">([^<]+)<\/a><\/li>/g, (_, href, t) => {
        const d = opt.hub[href] || {};
        const tags = (d.who || []).map(w => `<i>${w}</i>`).join('');
        return `<li><a href="${href}"><b>${t}</b>${d.short ? `<span class="d">${d.short}</span>` : ''}${tags}</a></li>`;
      });
      return `<section class="hub-w"><div class="chap"><b>${String(n).padStart(2, '0')}</b><h2>${h}</h2></div><p>${sub}</p><ul class="cards">${cards}</ul></section>`;
    });
  }

  // 6) body column (everything after the checkered strip)
  const ck = '<div class="ck" aria-hidden="true"></div>';
  const ci = m.indexOf(ck);
  if (ci >= 0) { const at = ci + ck.length; m = m.slice(0, at) + `<div class="fgb${path === '/crappie/' ? ' wide' : ''}">` + m.slice(at) + '</div>'; }

  // 7) css + class on main
  const css = `<style id="hand-built">${HB_CSS}</style>`;
  const open = html.slice(a, openEnd).replace('class="wrap"', 'class="wrap fg"');
  return html.slice(0, a) + open + css + m + html.slice(b);
}

// pull {short, who} for the hub cards out of built pages
export function hubInfo(pageHtml) {
  const lead = /<p class="lead">([\s\S]*?)<\/p>/.exec(pageHtml);
  const who = [...pageHtml.matchAll(/<span class="who">([^<]+)<\/span>/g)].map(x => x[1]);
  return { short: lead ? strip(lead[1]) : '', who };
}
