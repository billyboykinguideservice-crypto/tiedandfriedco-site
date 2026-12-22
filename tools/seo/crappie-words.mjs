// crappie-words.mjs: say "crappie jigs", not just "jigs" (Billy, Dec 22 2026).
// Runs on finished HTML. A block of text that already says "crappie" is left alone, so nothing gets doubled up.
// On the fishing guide pages the how-to steps keep plain "jig" so they still read like a person talking:
// there it covers titles, headings, questions, links, buttons, captions and the opening line.
const BARE = /(?<![\w./#\-$&;])((?:hair |marabou )?)([Jj]igs?)(?![\w\-]|\s+(?:heads?|poles?|hooks?)\b)/g;
const SKIP_BEFORE = /(?:crappie |\$[\d.]+ an? |jig to |lead |lead-head )$/i;
export function words(text){
  if (/crappie/i.test(text)) return text;
  let done = false;
  return text.replace(BARE, (all, kind, jig, at) => {
    if (done || SKIP_BEFORE.test(text.slice(0, at)) || /^\s+to\s+jig\b/.test(text.slice(at + all.length))) return all;
    done = true;
    const cap = /^[A-Z]/.test(all);
    return (cap ? "Crappie " : "crappie ") + all.charAt(0).toLowerCase() + all.slice(1);
  });
}
const BLOCK = /^(?:p|li|h[1-6]|td|th|figcaption|summary|label|title|div|section|main|aside|article|option|button|header|footer|nav|ul|ol|dl|dt|dd|details|figure|br|tr|table|tbody|thead|form|body|head|html|fieldset|legend|small|picture|img)$/;
const plain = s => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
export function crappieWords(html, rel){
  const guide = /^crappie/.test(rel), swaps = new Map();
  const tok = html.split(/(<!--[\s\S]*?-->|<(script|style|svg|blockquote|q)\b[\s\S]*?<\/\2>|<[^>]+>)/i).filter((x, i) => i % 3 !== 2);
  let block = [], tag = "", inP = false, inA = false, paras = 0;
  const flush = () => {
    const src = block.map(i => tok[i]).join("");
    if (src.trim()){
      const first = tag === "p" && src.trim().length > 60 && paras++ === 0;
      const ok = !guide || /^(h[1-4]|summary|button|title|figcaption|b)$/.test(tag) || (tag === "dt" && /\?\s*$/.test(plain(src))) || inA || first || /\b(?:our|we tie|we'll|custom|Dennis|hand-tied|cart)\b/i.test(src);
      if (ok && !/crappie/i.test(src)){
        for (const i of block){ const n = words(tok[i]); if (n !== tok[i]){ tok[i] = n; swaps.set(plain(src), plain(block.map(k => tok[k]).join(""))); break; } }
      }
    }
    block = [];
  };
  for (let i = 0; i < tok.length; i++){
    const t = tok[i];
    if (t[0] !== "<"){ block.push(i); continue; }
    const m = /^<(\/?)([a-z0-9]+)/i.exec(t); if (!m) continue;
    const n = m[2].toLowerCase(), close = !!m[1];
    if (/^(script|style|svg|blockquote|q)$/.test(n)) { flush(); continue; }
    if (n === "p") { flush(); inP = !close; tag = close ? "" : "p"; continue; }
    if (n === "a"){ if (!inP){ flush(); inA = !close; } continue; }
    if (BLOCK.test(n)){ flush(); tag = close ? "" : n; continue; }
    if (guide && n === "b" && inA){ flush(); }
  }
  flush();
  let out = tok.join("");
  // descriptions, share text, picture descriptions and button labels
  out = out.replace(/<meta\b[^>]*\b(?:name="description"|property="og:(?:title|description|image:alt)"|name="twitter:(?:title|description)")[^>]*>/g, t => t.replace(/content="([^"]*)"/, (a, c) => `content="${words(c)}"`));
  out = out.replace(/<(?!meta|link|script)[a-z][^>]*>/g, t => t.replace(/\b(alt|aria-label|title|placeholder)="([^"]*)"/g, (a, k, v) => `${k}="${words(v)}"`));
  // the data Google reads has to match what's on the page
  out = out.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g, (a, o, js, c) => {
    let d; try { d = JSON.parse(js); } catch (e){ return a; }
    let hit = false;
    const walk = v => { if (typeof v === "string"){ const k = swaps.get(plain(v)); if (k && !/^https?:/.test(v)){ hit = true; return k; } return v; }
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === "object"){ for (const k in v) if (!/^(?:@|url|reviewBody|author)/.test(k)) v[k] = k === "description" && typeof v[k] === "string" ? (n => { if (n !== v[k]) hit = true; return n; })(words(v[k])) : walk(v[k]); }
      return v; };
    d = walk(d); return hit ? o + JSON.stringify(d) + c : a; });
  return out;
}
