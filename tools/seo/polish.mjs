// polish.mjs: "less slop" cleanup for the crappie guide, answers, cook and lake pages (Dec 15 2026).
// Billy: simpler, no lone words at line ends, one card style, tight groups, nothing cut off with "...".
// Runs on finished HTML. Words, links, schema and sitemap are left alone.
export const POLISH_CSS = `<style id="polish">
/* menu drawer always above sticky page bars */
.top:has(details[open]){z-index:1001}
h1,h2,h3,.fg ul.cards b,.lh b{text-wrap:balance}
p,li,dd,summary,.lead{text-wrap:pretty}
main h2{margin-top:44px}main h2+p,main h2+ul,main h2+ol,main h2+dl{margin-top:8px}
.crumbs{font-size:15px}
main p.small a{white-space:nowrap}
/* related links: one clean list instead of a wall of pills */
ul.cd-more:not(.jump){display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:0 28px;padding:0;margin:10px 0 0;list-style:none}
ul.cd-more:not(.jump) li{margin:0}
ul.cd-more:not(.jump) a{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:50px;padding:8px 2px;border:0;border-bottom:1px solid var(--line,#DEDAD0);border-radius:0;background:none;box-shadow:none;font-size:18px;font-weight:600;color:var(--ink,#1A1A1A);text-decoration:none}
ul.cd-more:not(.jump) a::after{content:"";flex:none;width:9px;height:9px;border-top:3px solid #9CC70F;border-right:3px solid #9CC70F;transform:rotate(45deg);margin-right:4px}
ul.cd-more:not(.jump) a:hover{color:#34505F}
details.cd-fold>summary{list-style:none;cursor:pointer;display:inline-flex;align-items:center;gap:8px;min-height:48px;font-weight:700;font-size:18px;color:#1A1A1A}
details.cd-fold>summary::-webkit-details-marker{display:none}
details.cd-fold>summary::after{content:"+";font-size:22px;line-height:1}
details.cd-fold[open]>summary{display:none}
details.cd-fold>ul.cd-more{margin-top:0}
details.st-more{margin-top:12px}
/* one card style: thin line boxes for info, the hard shadow stays only on buttons and the jig card */
.qa-short,.gear,.cd-data{box-shadow:none!important;border:1.5px solid var(--ink,#1A1A1A)!important;border-radius:14px!important;background:#F4EFE4!important}
/* crappie guide hub: full blurbs (no "..."), simple rows on phones */
.fg ul.cards span.d{display:block;-webkit-line-clamp:unset;overflow:visible}
@media(max-width:760px){
.fg ul.cards{gap:0;margin:8px 0 18px}
.fg ul.cards a{border:0;border-bottom:1px solid var(--line,#DEDAD0);border-radius:0;box-shadow:none;background:none;padding:14px 30px 14px 0;position:relative}
.fg ul.cards a:hover{transform:none;box-shadow:none}
.fg ul.cards a::after{content:"";position:absolute;right:6px;top:50%;width:10px;height:10px;border-top:3px solid #9CC70F;border-right:3px solid #9CC70F;transform:translateY(-50%) rotate(45deg)}
.fg ul.cards b{font-size:20px;margin:0}
.fg ul.cards span.d{display:none}
.fg ul.cards i{font-size:15px;padding:3px 7px;margin:8px 6px 0 0}
}
/* lake hub: one row per lake, tap the row */
.lh-list{gap:0!important;grid-template-columns:repeat(auto-fill,minmax(340px,1fr))!important;column-gap:28px!important}
.lh{display:grid!important;grid-template-columns:1fr auto;grid-template-areas:"n lv" "t w";gap:2px 12px!important;align-items:center;height:auto!important;border:0!important;border-bottom:1px solid var(--line,#DEDAD0)!important;border-radius:0!important;box-shadow:none!important;background:none!important;padding:14px 2px!important;color:var(--ink,#1A1A1A)}
.lh b{grid-area:n;font-size:19px}.lh-town{grid-area:t}.lh-lv{grid-area:lv;text-align:right;font-size:17px}.lh-w{grid-area:w;text-align:right;min-height:0!important;font-size:16px;color:var(--quiet,#55534D)}
.lh-lv .lk-tag{display:none}
.lh-go{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.lh:hover b{color:#34505F;text-decoration:underline}
.lh-group h2{margin-top:36px}
</style>`;

export function polish(html){
  if (html.includes('id="polish"')) return html;
  let h = html.replace(/<\/body>(?![\s\S]*<\/body>)/, POLISH_CSS + '</body>');
  // breadcrumbs: drop the long page title at the end, keep the trail (the schema keeps the full trail)
  h = h.replace(/(<nav class="crumbs"[^>]*>)([\s\S]*?)<\/nav>/, (all, open, inner) =>
    (inner.match(/<a /g) || []).length >= 2 ? open + inner.replace(/\s*›\s*[^<›]+\s*$/, '') + '</nav>' : all);
  // lake hub state chips stay chips
  h = h.replace(/<ul class="cd-more">(\s*<li><a href="#lh-g)/, '<ul class="cd-more jump">$1');
  // shorter loading text on the lake hub rows
  h = h.replace(/Checking the level\.\.\./g, 'Level…').replace(/Checking the wind\.\.\./g, 'Wind…');
  // long related-link lists: first 5 show, the rest open with "See all" (links stay in the page for Google). Design review Dec 17 2026.
  h = h.replace(/<ul class="cd-more">([\s\S]*?)<\/ul>/g, (all, inner) => {
    const li = inner.match(/<li>[\s\S]*?<\/li>/g) || [];
    if (li.length <= 6) return all;
    return '<ul class="cd-more">' + li.slice(0, 5).join('') + '</ul><details class="cd-fold"><summary>See ' + (li.length - 5) + ' more</summary><ul class="cd-more">' + li.slice(5).join('') + '</ul></details>';
  });
  return h;
}
