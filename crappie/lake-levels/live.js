/* tied & fried co. lake levels + weather (Dec 2026). Live data, fetched in the visitor's browser:
   lake levels from the Corps of Engineers (CWMS), USGS and the National Weather Service (NWPS),
   wind and weather from the National Weather Service. Pages set window.LAKE (one lake) or window.LAKES (hub). */
(function(){
"use strict";
var CACHE = 15 * 60 * 1000, DAY = 864e5;
function $(s, r){ return (r || document).querySelector(s); }
function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function getJSON(url, opt){
  return fetch(url, opt).then(function(r){ if (!r.ok) throw new Error(r.status); return r.json(); });
}
function cached(key, fn){
  try { var c = JSON.parse(localStorage.getItem("tfl:" + key) || "null"); if (c && Date.now() - c.t < CACHE) return Promise.resolve(c.v); } catch (e) {}
  return fn().then(function(v){ try { localStorage.setItem("tfl:" + key, JSON.stringify({ t: Date.now(), v: v })); } catch (e) {} return v; });
}
/* ---------- lake level: {pts:[[ms,ft]], fc:[[ms,ft]], guide:ft} ---------- */
function level(L){
  var s = L.level; if (!s) return Promise.resolve(null);
  return cached("lv:" + L.slug, function(){
    var since = Date.now() - 8 * DAY;
    if (s.src === "cwms"){
      var h = { headers: { Accept: "application/json;version=2" } };
      var u = function(n){ return "https://cwms-data.usace.army.mil/cwms-data/timeseries?office=" + s.office + "&name=" + encodeURIComponent(n) + "&begin=" + new Date(since).toISOString() + "&unit=EN&page-size=5000"; };
      return getJSON(u(s.ts), h).then(function(a){
        var pts = (a.values || []).filter(function(v){ return v[1] != null; }).map(function(v){ return [v[0], v[1]]; });
        if (!s.guide) return { pts: pts };
        return getJSON(u(s.guide), h).then(function(g){
          var gv = (g.values || []).filter(function(v){ return v[1] != null; });
          return { pts: pts, guide: gv.length ? gv[gv.length - 1][1] : null };
        }, function(){ return { pts: pts }; });
      });
    }
    if (s.src === "usgs"){
      return getJSON("https://api.waterdata.usgs.gov/ogcapi/v0/collections/continuous/items?f=json&monitoring_location_id=" + s.id + "&parameter_code=" + s.p + "&time=P8D&limit=5000&properties=time,value&skipGeometry=true").then(function(a){
        var pts = (a.features || []).map(function(f){ return [Date.parse(f.properties.time), parseFloat(f.properties.value)]; })
          .filter(function(p){ return isFinite(p[1]); }).sort(function(x, y){ return x[0] - y[0]; });
        return { pts: pts };
      });
    }
    if (s.src === "nwps"){
      return getJSON("https://api.water.noaa.gov/nwps/v1/gauges/" + s.lid + "/stageflow").then(function(a){
        var m = function(d){ return ((d && d.data) || []).filter(function(x){ return x.primary > -900; }).map(function(x){ return [Date.parse(x.validTime), x.primary]; }); };
        var now = Date.now();
        return { pts: m(a.observed).filter(function(p){ return p[0] > since; }), fc: m(a.forecast).filter(function(p){ return p[0] > now; }) };
      });
    }
    return Promise.resolve(null);
  });
}
function near(pts, t){ // value closest to time t (within 3 hours)
  var best = null, bd = 3 * 3600e3;
  for (var i = 0; i < pts.length; i++){ var d = Math.abs(pts[i][0] - t); if (d <= bd){ bd = d; best = pts[i][1]; } }
  return best;
}
function trend(lv){
  if (!lv || !lv.pts || !lv.pts.length) return null;
  var last = lv.pts[lv.pts.length - 1], now = last[0];
  var d1 = near(lv.pts, now - DAY), d7 = near(lv.pts, now - 7 * DAY);
  var ch = d1 == null ? null : last[1] - d1, ch7 = d7 == null ? null : last[1] - d7;
  var word = ch == null ? "" : ch >= 0.2 ? "Rising" : ch <= -0.2 ? "Falling" : "Holding steady";
  if (word === "Holding steady" && ch7 != null && Math.abs(ch7) >= 0.75) word = ch7 > 0 ? "Rising slowly" : "Falling slowly";
  return { ft: last[1], t: now, ch: ch, ch7: ch7, word: word };
}
/* ---------- weather (National Weather Service) ---------- */
function hourly(L){
  return cached("hr:" + L.slug, function(){
    return getJSON("https://api.weather.gov/gridpoints/" + L.grid + "/forecast/hourly").then(function(a){
      return a.properties.periods.slice(0, 36).map(function(p){ return { t: p.startTime, temp: p.temperature, w: p.windSpeed, d: p.windDirection, s: p.shortForecast, pop: (p.probabilityOfPrecipitation || {}).value || 0 }; });
    });
  });
}
function daily(L){
  return cached("dy:" + L.slug, function(){
    return getJSON("https://api.weather.gov/gridpoints/" + L.grid + "/forecast").then(function(a){
      return a.properties.periods.slice(0, 14).map(function(p){ return { n: p.name, day: p.isDaytime, temp: p.temperature, w: p.windSpeed, d: p.windDirection, s: p.shortForecast, pop: (p.probabilityOfPrecipitation || {}).value || 0 }; });
    });
  });
}
function pressure(L){
  return cached("pr:" + L.slug, function(){
    return getJSON("https://api.weather.gov/stations/" + L.obs + "/observations?limit=60").then(function(a){
      return a.features.map(function(f){ return f.properties; })
        .filter(function(p){ return p.barometricPressure && p.barometricPressure.value; })
        .map(function(p){ return [Date.parse(p.timestamp), p.barometricPressure.value / 3386.389]; })
        .sort(function(x, y){ return x[0] - y[0]; });
    });
  });
}
function prTrend(pts){
  if (!pts || !pts.length) return null;
  var last = pts[pts.length - 1], p3 = near(pts, last[0] - 3 * 3600e3);
  var ch = p3 == null ? null : last[1] - p3;
  return { inhg: last[1], ch: ch, word: ch == null ? "" : ch >= 0.03 ? "Rising" : ch <= -0.03 ? "Falling" : "Steady" };
}
var calm = function(w){ return mph(w) === 0; };
var windTxt = function(w){ return calm(w) ? "Calm" : String(w).replace(" to ", "-"); };
var mph = function(s){ var n = String(s || "").match(/\d+/g); return n ? Math.max.apply(null, n.map(Number)) : 0; };
var DIRS = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };
var DNAME = { N: "north", NNE: "north-northeast", NE: "northeast", ENE: "east-northeast", E: "east", ESE: "east-southeast", SE: "southeast", SSE: "south-southeast", S: "south", SSW: "south-southwest", SW: "southwest", WSW: "west-southwest", W: "west", WNW: "west-northwest", NW: "northwest", NNW: "north-northwest" };
// arrow points the way the wind is blowing (from the direction named, toward the opposite side)
function arrow(d){ var a = DIRS[d]; if (a == null) return ""; return '<svg class="lk-arr" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(' + (a + 180) + 'deg)"><path d="M12 3l6 9h-4v9h-4v-9H6z" fill="currentColor"/></svg>'; }
function fmt(n, d){ return n == null ? "" : n.toFixed(d == null ? 2 : d); }
function sign(n){ return (n > 0 ? "up " : "down ") + Math.abs(n).toFixed(2) + " ft"; }
function when(L, t, o){ return new Intl.DateTimeFormat("en-US", Object.assign({ timeZone: L.tz }, o)).format(new Date(t)); }
function ago(t){ var m = Math.round((Date.now() - t) / 60000); return m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " hr ago" : Math.round(m / 1440) + " days ago"; }

/* ---------- level chart (SVG) ---------- */
function chart(L, lv){
  var pts = lv.pts.filter(function(p, i, a){ return i === a.length - 1 || i % Math.max(1, Math.floor(a.length / 200)) === 0; });
  var fc = (lv.fc || []).slice(0, 60);
  var all = pts.concat(fc), W = 900, H = 220, P = 8, LB = 0;
  var t0 = all[0][0], t1 = all[all.length - 1][0];
  var vs = all.map(function(p){ return p[1]; }); if (lv.guide != null) vs.push(lv.guide);
  var lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs); if (hi - lo < 0.5){ var m = (hi + lo) / 2; lo = m - 0.25; hi = m + 0.25; }
  var pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  var X = function(t){ return LB + P + (t - t0) / (t1 - t0 || 1) * (W - LB - 2 * P); }, Y = function(v){ return P + (hi - v) / (hi - lo) * (H - 2 * P); };
  var line = function(a){ return a.map(function(p){ return X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1); }).join(" "); };
  var last = pts[pts.length - 1];
  var s = '<svg viewBox="0 0 ' + W + " " + H + '" class="lk-svg" role="img" aria-label="' + esc(L.name) + ' level over the last 7 days">';
  s += '<polygon points="' + X(pts[0][0]) + "," + H + " " + line(pts) + " " + X(last[0]) + "," + H + '" fill="#34505F" opacity=".14"/>';
  if (lv.guide != null) s += '<line x1="0" x2="' + W + '" y1="' + Y(lv.guide) + '" y2="' + Y(lv.guide) + '" stroke="#C8321F" stroke-width="2" stroke-dasharray="6 6"/>';
  s += '<polyline points="' + line(pts) + '" fill="none" stroke="#34505F" stroke-width="4" stroke-linejoin="round"/>';
  if (fc.length) s += '<polyline points="' + line([last].concat(fc)) + '" fill="none" stroke="#34505F" stroke-width="3" stroke-dasharray="3 7" stroke-linecap="round"/>';
  s += '<circle cx="' + X(last[0]) + '" cy="' + Y(last[1]) + '" r="7" fill="#B6E51E" stroke="#1A1A1A" stroke-width="2.5"/></svg>';
  var key = '<p class="lk-key"><span><i class="k1"></i>Last 7 days</span>' + (fc.length ? '<span><i class="k2"></i>Forecast</span>' : "") + (lv.guide != null ? '<span><i class="k3"></i>Corps target</span>' : "") + "</p>";
  return s + '<div class="lk-axis"><span>' + when(L, t0, { weekday: "short" }) + '</span><span>High ' + fmt(Math.max.apply(null, pts.map(function(p){ return p[1]; }))) + ' · Low ' + fmt(Math.min.apply(null, pts.map(function(p){ return p[1]; }))) + '</span><span>' + (fc.length ? when(L, t1, { weekday: "short" }) : "Now") + "</span></div>" + key;
}

/* ---------- one lake page ---------- */
function lakePage(L){
  var box = $("#lk-live"); if (!box) return;
  var lvEl = $("#lk-level"), wEl = $("#lk-wind"), dEl = $("#lk-days"), pEl = $("#lk-pr"), tEl = $("#lk-tips");
  var got = { lv: undefined, hr: undefined, pr: undefined, dy: undefined };
  var fail = function(el, msg){ el.innerHTML = '<p class="lk-err">' + msg + "</p>"; };
  // level
  if (!L.level){ lvEl.innerHTML = L.tva ? '<p class="lk-big lk-na">Check TVA</p><p>TVA posts the level for ' + esc(L.name) + ' on its <a href="https://www.tva.com/environment/lake-levels">lake levels page</a> and app, but we can\'t pull it in live here. The wind and weather below are live.</p>' : '<p class="lk-big lk-na">No live gauge</p><p>' + esc(L.name) + " doesn't have a public lake level gauge, so we can't show a live level here. The wind and weather below are live.</p>"; got.lv = null; }
  else level(L).then(function(lv){
    got.lv = lv; var tr = trend(lv);
    if (!tr){ fail(lvEl, "The lake level isn't coming through right now. Check back in a bit."); return; }
    var guide = lv.guide != null ? '<p class="lk-sub">Corps target for today: <b>' + fmt(lv.guide) + " ft</b> (" + (Math.abs(tr.ft - lv.guide) < 0.05 ? "right on it" : Math.abs(tr.ft - lv.guide).toFixed(2) + " ft " + (tr.ft > lv.guide ? "above" : "below")) + ")</p>" : "";
    var fcl = lv.fc && lv.fc.length ? lv.fc[lv.fc.length - 1] : null;
    var fct = fcl ? '<p class="lk-sub">Forecast: <b>' + fmt(fcl[1]) + " ft</b> by " + when(L, fcl[0], { weekday: "long" }) + "</p>" : "";
    lvEl.innerHTML = '<p class="lk-big">' + fmt(tr.ft) + ' <small>ft</small></p><p class="lk-tag lk-' + (tr.word || "x").split(" ")[0].toLowerCase() + '">' + (tr.word || "Level") + (/slowly/.test(tr.word) ? ", " + sign(tr.ch7) + " this week" : tr.ch != null && tr.word !== "Holding steady" ? ", " + sign(tr.ch) + " in 24 hours" : tr.ch != null ? " the last 24 hours" : "") + "</p>" +
      (tr.ch7 != null && !/slowly/.test(tr.word) ? '<p class="lk-sub">This week: ' + (Math.abs(tr.ch7) < 0.05 ? "about the same" : sign(tr.ch7)) + "</p>" : "") + guide + fct +
      chart(L, lv) + '<p class="lk-src">' + (L.level.river ? "River stage in feet on the " + esc(L.level.river) + " gauge. This lake rises and falls with the river. " : "Feet above sea level. ") + esc(L.level.by) + ", updated " + ago(tr.t) + ".</p>";
    tips();
  }, function(){ got.lv = null; fail(lvEl, "The lake level isn't coming through right now. Check back in a bit."); tips(); });
  // wind, next 12 hours
  hourly(L).then(function(hr){
    got.hr = hr; var n = hr[0];
    var tiles = hr.slice(0, 12).map(function(h){ return '<li><b>' + when(L, h.t, { hour: "numeric" }) + "</b>" + (calm(h.w) ? '<span class="lk-arr"></span>' : arrow(h.d)) + "<span>" + (calm(h.w) ? "Calm" : mph(h.w) + " mph") + "</span><i>" + (calm(h.w) ? "&nbsp;" : esc(h.d)) + "</i></li>"; }).join("");
    wEl.innerHTML = '<p class="lk-big">' + esc(windTxt(n.w)) + "</p>" + (calm(n.w) ? "" : '<p class="lk-tag">Out of the ' + esc(DNAME[n.d] || n.d) + "</p>") +
      '<p class="lk-sub">' + n.temp + "°F, " + esc(n.s.toLowerCase()) + (n.pop ? ", " + n.pop + "% chance of rain" : "") + '</p><h3>Next 12 hours</h3><ul class="lk-hours">' + tiles + "</ul>";
    tips();
  }, function(){ got.hr = null; fail(wEl, "The wind forecast isn't coming through right now. Check back in a bit."); tips(); });
  // pressure
  pressure(L).then(function(pr){
    got.pr = pr; var t = prTrend(pr);
    if (!t){ fail(pEl, "No pressure reading right now."); tips(); return; }
    pEl.innerHTML = '<p class="lk-big">' + fmt(t.inhg) + ' <small>inHg</small></p><p class="lk-tag">' + (t.word || "Now") + (t.ch != null && t.word !== "Steady" ? ", " + (t.ch > 0 ? "up " : "down ") + Math.abs(t.ch).toFixed(2) + " in 3 hours" : t.ch != null ? " the last 3 hours" : "") + '</p><p class="lk-src">From the nearest airport weather station.</p>';
    tips();
  }, function(){ got.pr = null; fail(pEl, "No pressure reading right now."); tips(); });
  // 7 days
  daily(L).then(function(dy){
    got.dy = dy;
    var days = [], i = 0;
    while (i < dy.length && days.length < 7){
      var a = dy[i], b = dy[i + 1];
      if (a.day){ days.push({ n: a.n, hi: a.temp, lo: b && !b.day ? b.temp : null, w: a.w, d: a.d, s: a.s, pop: Math.max(a.pop, b && !b.day ? b.pop : 0) }); i += 2; }
      else { days.push({ n: a.n, hi: null, lo: a.temp, w: a.w, d: a.d, s: a.s, pop: a.pop }); i += 1; }
    }
    dEl.innerHTML = '<ul class="lk-days">' + days.map(function(d){ return "<li><b>" + esc(d.n) + "</b><span class=\"lk-t\">" + (d.hi != null ? d.hi + "°" : "") + (d.lo != null ? ' <em>' + d.lo + "°</em>" : "") + "</span><span>" + esc(d.s) + "</span><span>" + (calm(d.w) ? "Calm" : arrow(d.d) + " " + esc(d.w)) + "</span>" + (d.pop ? "<span>" + d.pop + "% rain</span>" : "") + "</li>"; }).join("") + "</ul>";
    tips();
  }, function(){ got.dy = null; fail(dEl, "The forecast isn't coming through right now. Check back in a bit."); tips(); });

  // what it means for crappie: only from live numbers, each one links to the full how-to
  function tips(){
    if (got.lv === undefined || got.hr === undefined || got.pr === undefined || got.dy === undefined) return;
    var out = [], tr = trend(got.lv), pt = prTrend(got.pr), hr = got.hr || [];
    if (tr && /^Rising/.test(tr.word)) out.push(['The lake is coming up.', "/crappie/crappie-when-the-lake-is-rising/", "How to fish a rising lake"]);
    if (tr && /^Falling/.test(tr.word)) out.push(["The lake is dropping.", "/crappie/crappie-when-the-lake-is-falling/", "How to fish a falling lake"]);
    var wmax = Math.max.apply(null, [0].concat(hr.slice(0, 12).map(function(h){ return mph(h.w); })));
    if (wmax >= 20) out.push(["Big wind coming, up to " + wmax + " mph. Be careful out there.", "/crappie/crappie-fishing-in-wind/", "Fishing crappie in the wind"]);
    else if (wmax >= 12) out.push(["Wind up to " + wmax + " mph the next 12 hours.", "/crappie/crappie-fishing-in-wind/", "Fishing crappie in the wind"]);
    // cold front: tomorrow's high at least 10 degrees under today's, with a north wind most of the next day
    var highs = (got.dy || []).filter(function(d){ return d.day; }).map(function(d){ return d.temp; });
    var north = hr.slice(0, 24).filter(function(h){ return /^(N|NW|NNW|NNE|WNW)$/.test(h.d); }).length >= 8;
    if (highs.length > 1 && highs[0] - highs[1] >= 10 && north) out.push(["Looks like a cold front blowing in.", "/crappie/crappie-after-a-cold-front/", "What to do after a cold front"]);
    if (pt && pt.word && pt.word !== "Steady") out.push(["Pressure is " + pt.word.toLowerCase() + ".", "/crappie/crappie-and-barometric-pressure/", "Does pressure matter for crappie?"]);
    var sky = hr.slice(0, 8).map(function(h){ return h.s; }).join(" ");
    var color = /sunny|clear/i.test(sky) ? ["Bright skies today.", "/crappie/crappie-sunny-vs-cloudy-days/", "Sunny vs cloudy days"] : /cloud|overcast|rain|fog/i.test(sky) ? ["Gray skies today.", "/crappie/crappie-sunny-vs-cloudy-days/", "Sunny vs cloudy days"] : null;
    if (color) out.push(color);
    out.push(["Not sure what color to throw?", "/crappie-jig-colors/", "Use our color picker"]);
    tEl.innerHTML = '<ul class="lk-tips">' + out.map(function(o){ return "<li>" + esc(o[0]) + ' <a href="' + o[1] + '">' + esc(o[2]) + "</a></li>"; }).join("") + "</ul>";
  }
}

/* ---------- hub: every lake, level + wind, loaded a few at a time as you scroll ---------- */
function hub(Ls){
  var queue = [], running = 0;
  function pump(){ while (running < 3 && queue.length){ running++; queue.shift()().then(done, done); } }
  function done(){ running--; pump(); }
  function fill(L, card){
    var lvS = card.querySelector(".lh-lv"), wS = card.querySelector(".lh-w");
    var a = L.level ? level(L).then(function(lv){
      var tr = trend(lv); if (!tr){ lvS.textContent = "Level not reporting"; return; }
      lvS.innerHTML = (L.level.river ? "River " : "") + "<b>" + fmt(tr.ft) + " ft</b> " + '<span class="lk-tag lk-' + (tr.word || "x").split(" ")[0].toLowerCase() + '">' + (tr.word === "Holding steady" ? "Steady" : tr.word) + (/^(Rising|Falling)$/.test(tr.word) ? " " + Math.abs(tr.ch).toFixed(1) + " ft today" : "") + "</span>";
    }, function(){ lvS.textContent = "Level not reporting"; }) : Promise.resolve(lvS.textContent = L.tva ? "Level on TVA's site" : "No level gauge");
    var b = hourly(L).then(function(hr){ var n = hr[0]; wS.innerHTML = (calm(n.w) ? "<b>Calm</b>" : arrow(n.d) + " <b>" + esc(n.w) + "</b> " + esc(n.d)) + " · " + n.temp + "°F"; }, function(){ wS.textContent = "Wind not reporting"; });
    return Promise.all([a, b]);
  }
  var cards = Ls.map(function(L){ return [L, document.getElementById("lh-" + L.slug)]; }).filter(function(x){ return x[1]; });
  var go = function(L, el){ queue.push(function(){ return fill(L, el); }); pump(); };
  if ("IntersectionObserver" in window){
    var io = new IntersectionObserver(function(es){ es.forEach(function(e){ if (e.isIntersecting){ io.unobserve(e.target); var x = cards.filter(function(c){ return c[1] === e.target; })[0]; if (x) go(x[0], x[1]); } }); }, { rootMargin: "300px" });
    cards.forEach(function(c){ io.observe(c[1]); });
  } else cards.forEach(function(c){ go(c[0], c[1]); });
}
if (window.LAKE) lakePage(window.LAKE);
if (window.LAKES) hub(window.LAKES);
})();
