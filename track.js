/* tied & fried co. visitor tracking (Dec 29 2026). Sends plain "what got tapped" events to Google Analytics.
   Loaded by the loader in <head>, so it never runs for our own phones/computers (/me/) or for robots.
   Never sends names, emails, addresses or anything typed in a box. Changes nothing on the page.
   Details go in content_id / content_type / link_text / link_url because Google Analytics reports those with no setup.
   Event list + what each one means: project file site-tracking/README.md */
(function(){
"use strict";
if (window.tfTracking || !window.gtag) return; window.tfTracking = 1;
var once = {}, path = location.pathname;
function tk(n, p){ try { gtag("event", n, p || {}); } catch (e){} }
function tk1(key, n, p){ if (once[key]) return; once[key] = 1; tk(n, p); }
function txt(el){ if (el.closest("#view-account,#view-status")) return ""; return (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60); }
function area(el){ return el.closest("#tfm,details.tfm") ? "menu" : el.closest("header") ? "header" : el.closest("footer") ? "footer" : "page"; }

/* a jig's own page */
var jm = path.match(/^\/jigs\/([a-z0-9-]+)\/$/);
if (jm){ var go = function(){ var h = document.querySelector("h1"); tk1("vi", "view_item", { currency: "USD", items: [{ item_id: jm[1], item_name: h ? h.textContent.trim() : jm[1] }] }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go(); }

document.addEventListener("click", function(e){ try {
  var t = e.target; if (!t || !t.closest) return;
  var a = t.closest("a[href]");
  if (a){ var h = a.getAttribute("href") || "";
    if (/^(tel|sms):/.test(h)) tk("phone_tap", { content_type: area(a) });
    else if (/^mailto:/.test(h)) tk("email_tap", { content_type: area(a) });
    else if (a.host === location.host) tk("link_tap", { link_text: txt(a), link_url: (a.pathname + a.hash).slice(0, 90), content_type: area(a) }); }
  /* jig builder: first touch, then each part once */
  var k = t.closest("[data-k]");
  if (k){ tk1("bs", "builder_start"); tk1("bp" + k.getAttribute("data-k"), "builder_pick", { content_id: k.getAttribute("data-k") }); }
  var act = t.closest("[data-act]"), v = act ? act.getAttribute("data-act").split(":")[0] : "";
  if (v === "rand") tk1("br", "builder_pick", { content_id: "random" });
  if (v === "share") tk("share_jig");
  if (v === "mine-save") tk("save_jig");
  /* jig box */
  var bx = t.closest("[data-boxsize],[data-box],[data-lm]");
  if (bx){ tk1("xs", "box_start"); var bn = bx.hasAttribute("data-boxsize") ? "size" : (bx.getAttribute("data-box") || bx.getAttribute("data-lm")).split(":")[0];
    tk1("xb" + bn, "box_pick", { content_id: bn }); }
  /* same spot tapped over and over = something looks broken (plus/minus buttons don't count) */
  if (!t.closest('[data-act^="qty"],[data-act^="cq"],[data-act^="rq"],[data-act="undo"],[data-act="redo"],[data-act="rand"],[data-d],[data-box="shuffle"],input,select')){
    var n = Date.now(); if (rage.x !== null && n - rage.t < 700 && Math.abs(e.clientX - rage.x) < 25 && Math.abs(e.clientY - rage.y) < 25) rage.n++; else rage.n = 1;
    rage.x = e.clientX; rage.y = e.clientY; rage.t = n;
    if (rage.n === 4) tk("angry_taps", { link_text: txt(t.closest("a,button") || t), content_id: scr() }); }
} catch (err){} }, true);
var rage = { x: null, y: 0, t: 0, n: 0 };
function scr(){ return path === "/" ? (location.hash.replace("#", "") || "home").slice(0, 20) : path.slice(0, 90); }

/* pickers: only the lake names and "is it a state we can't ship to", never what someone typed */
document.addEventListener("change", function(e){ try {
  var s = e.target; if (!s || s.tagName !== "SELECT") return;
  if (s.id === "co-state" || s.id === "shipState") tk("state_picked", { content_id: /^(ME|MA|NH)$/.test(s.value) ? "cannot ship" : "ok" });
  else if (/lake/i.test(s.id + s.name)) tk("lake_picked", { content_id: String(s.options[s.selectedIndex] ? s.options[s.selectedIndex].text : s.value).slice(0, 60) });
} catch (err){} }, true);

/* how far down people read (long pages only; the shop screens change under the same address, so skip the home page) */
if (path !== "/"){ var tick = false; window.addEventListener("scroll", function(){ if (tick) return; tick = true; setTimeout(function(){ tick = false;
  var d = document.documentElement, all = d.scrollHeight - innerHeight; if (all < 600) return; var p = (window.pageYOffset || d.scrollTop) / all * 100;
  [25, 50, 75].forEach(function(m){ if (p >= m) tk1("rd" + m, "read_depth", { content_id: String(m) }); }); }, 300); }, { passive: true }); }

document.addEventListener("play", function(e){ var v = e.target; if (v && v.tagName === "VIDEO" && !v.autoplay) tk1("vp" + v.currentSrc, "video_play", { link_text: (v.currentSrc || "").split("/").pop().slice(0, 60) }); }, true);

/* something broke on the page */
var errs = 0;
window.addEventListener("error", function(e){ if (!e.message || e.message === "Script error." || (e.filename && e.filename.indexOf(location.host) < 0) || ++errs > 3) return; tk("site_error", { content_id: String(e.message).slice(0, 90), content_type: scr() }); });
})();
