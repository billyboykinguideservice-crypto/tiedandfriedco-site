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
  return cached("hr2:" + L.slug, function(){
    return getJSON("https://api.weather.gov/gridpoints/" + L.grid + "/forecast/hourly").then(function(a){
      return a.properties.periods.slice(0, 110).map(function(p){ return { t: p.startTime, temp: p.temperature, w: p.windSpeed, d: p.windDirection, s: p.shortForecast, pop: (p.probabilityOfPrecipitation || {}).value || 0 }; });
    });
  });
}
/* exact forecast wind heading in degrees (the hourly forecast only gives 16 compass points) */
function rawWind(L){
  return cached("gw1:" + L.slug, function(){
    return getJSON("https://api.weather.gov/gridpoints/" + L.grid).then(function(a){
      var sp = function(k){ return ((a.properties[k] || {}).values || []).map(function(v){ var q = v.validTime.split("/"), t0 = Date.parse(q[0]), m = /P(?:(\d+)D)?T?(?:(\d+)H)?/.exec(q[1] || "") || []; return [t0, t0 + ((+m[1] || 0) * 24 + (+m[2] || 1)) * 3600e3, v.value]; }); };
      return { d: sp("windDirection"), g: sp("windGust") };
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

/* ---------- past weather from the airport station: [[ms, mph, dirDeg, gustMph, tempF, inHg, text]] ---------- */
function obsHist(L, start){
  return cached("ob8:" + L.slug, function(){
    /* busy airports log more than 500 readings a week, so follow the next-page links back to the start of the week */
    var all = [];
    function page(url, n){ return getJSON(url).then(function(a){ all = all.concat(a.features || []); var f = a.features || [], old = f.length ? Date.parse(f[f.length - 1].properties.timestamp) : 0;
      return n < 4 && f.length >= 500 && old > start && a.pagination && a.pagination.next ? page(a.pagination.next, n + 1) : null; }); }
    return page("https://api.weather.gov/stations/" + L.obs + "/observations?start=" + new Date(start).toISOString().replace(/\.\d+Z$/, "Z") + "&limit=500", 0).then(function(){ var a = { features: all };
      var v = function(q, k){ return q && q.value != null ? q.value * k : null; };
      return a.features.map(function(f){ var p = f.properties, pr = p.barometricPressure && p.barometricPressure.value ? p.barometricPressure : p.seaLevelPressure;
        return [Date.parse(p.timestamp), v(p.windSpeed, 0.621371), p.windDirection ? p.windDirection.value : null, v(p.windGust, 0.621371), p.temperature && p.temperature.value != null ? p.temperature.value * 1.8 + 32 : null, v(pr, 1 / 3386.389), p.textDescription || ""]; })
        .sort(function(x, y){ return x[0] - y[0]; }).filter(function(x, i, arr){ return !i || x[0] !== arr[i - 1][0]; });
    });
  });
}
function shape(L){
  return cached("sh:" + L.slug, function(){ return getJSON("/crappie/lake-levels/" + L.slug + "/shape.json"); });
}
/* local midnight in the lake's time zone */
function tzOff(tz, t){
  var p = {}; new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(new Date(t)).forEach(function(x){ p[x.type] = +x.value; });
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - Math.floor(t / 60000) * 60000;
}
function midnight(tz, t){
  var p = {}; new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(t)).forEach(function(x){ p[x.type] = +x.value; });
  var u = Date.UTC(p.year, p.month - 1, p.day); return u - tzOff(tz, u + 12 * 3600e3);
}
var D16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
var NORTH = /^(N|NNE|NNW|NW|WNW|NE)$/;
function rnd(n){ return n == null ? null : Math.round(n); }

/* ---------- one lake page: pick a day (3 back, today, 3 ahead), wind map, trends ---------- */
function lakePage(L){
  if (!$("#lk-live")) return;
  var NOW = Date.now(), T0 = midnight(L.tz, NOW) - 7 * DAY, TODAY = 7;
  var safe = function(p){ return p.then(function(v){ return v; }, function(){ return null; }); };
  var lvP = L.level ? safe(level(L)) : Promise.resolve(null);
  levelCard(L, lvP);
  forecastList(L);
  rampStatus(L, lvP);
  Promise.all([safe(hourly(L)), safe(obsHist(L, T0 - 3600e3)), lvP, safe(shape(L)), safe(rawWind(L))]).then(function(r){ week(L, T0, NOW, TODAY, r[0], r[1], r[2], r[3], r[4]); });
}

/* boat ramps: how many work at today's level (Corps launch ranges in L.ramps); marks each ramp on the local page */
function rampStatus(L, lvP){
  if (!L.ramps || !L.ramps.length || (L.level && L.level.river)) return;
  lvP.then(function(lv){
    var tr = trend(lv); if (!tr) return;
    var ft = tr.ft, ok = L.ramps.filter(function(r){ return ft >= r[0] && ft <= r[1]; }).length;
    [].forEach.call(document.querySelectorAll(".lg-r[data-lo]"), function(r){
      var lo = +r.dataset.lo, hi = +r.dataset.hi, st = r.querySelector(".lg-st"), c, t;
      if (ft < lo){ c = "lo"; t = "Too low now"; } else if (ft > hi){ c = "lo"; t = "Under water now"; } else if (ft < lo + 1){ c = "mid"; t = "Shallow, use care"; } else { c = "ok"; t = "Should launch"; }
      r.classList.add(c); st.textContent = t; st.title = "Works " + lo + " to " + hi + " ft";
    });
    var now = $("#lg-now"); if (now){ now.hidden = false; now.textContent = "Lake is at " + fmt(ft) + " ft. " + ok + " of " + L.ramps.length + " lake ramps should work at that level."; }
  });
}

function levelCard(L, lvP){
  var lvEl = $("#lk-level"); if (!lvEl) return;
  if (!L.level){ lvEl.innerHTML = L.tva ? '<p class="lk-big lk-na">Check TVA</p><p>TVA posts the level for ' + esc(L.name) + ' on its <a href="https://www.tva.com/environment/lake-levels">lake levels page</a> and app, but we can\'t pull it in live here. The wind and weather above are live.</p>' : '<p class="lk-big lk-na">No live gauge</p><p>' + esc(L.name) + " doesn't have a public lake level gauge, so we can't show a live level here. The wind and weather above are live.</p>"; return; }
  lvP.then(function(lv){
    var tr = trend(lv);
    if (!tr){ lvEl.innerHTML = '<p class="lk-err">The lake level isn\'t coming through right now. Check back in a bit.</p>'; return; }
    var guide = lv.guide != null ? '<p class="lk-sub">Corps target for today: <b>' + fmt(lv.guide) + " ft</b> (" + (Math.abs(tr.ft - lv.guide) < 0.05 ? "right on it" : Math.abs(tr.ft - lv.guide).toFixed(2) + " ft " + (tr.ft > lv.guide ? "above" : "below")) + ")</p>" : "";
    var fcl = lv.fc && lv.fc.length ? lv.fc[lv.fc.length - 1] : null;
    var fct = fcl ? '<p class="lk-sub">Forecast: <b>' + fmt(fcl[1]) + " ft</b> by " + when(L, fcl[0], { weekday: "long" }) + "</p>" : "";
    lvEl.innerHTML = '<p class="lk-big">' + fmt(tr.ft) + ' <small>ft</small></p><p class="lk-tag lk-' + (tr.word || "x").split(" ")[0].toLowerCase() + '">' + (tr.word || "Level") + (/slowly/.test(tr.word) ? ", " + sign(tr.ch7) + " this week" : tr.ch != null && tr.word !== "Holding steady" ? ", " + sign(tr.ch) + " in 24 hours" : tr.ch != null ? " the last 24 hours" : "") + "</p>" +
      (tr.ch7 != null && !/slowly/.test(tr.word) ? '<p class="lk-sub">This week: ' + (Math.abs(tr.ch7) < 0.05 ? "about the same" : sign(tr.ch7)) + "</p>" : "") + guide + fct +
      '<p class="lk-src">' + (L.level.river ? "River stage in feet on the " + esc(L.level.river) + " gauge. This lake rises and falls with the river. " : "Feet above sea level. ") + esc(L.level.by) + ", updated " + ago(tr.t) + ".</p>";
  });
}

function forecastList(L){
  var dEl = $("#lk-days"); if (!dEl) return;
  daily(L).then(function(dy){
    var days = [], i = 0;
    while (i < dy.length && days.length < 7){
      var a = dy[i], b = dy[i + 1];
      if (a.day){ days.push({ n: a.n, hi: a.temp, lo: b && !b.day ? b.temp : null, w: a.w, d: a.d, s: a.s, pop: Math.max(a.pop, b && !b.day ? b.pop : 0) }); i += 2; }
      else { days.push({ n: a.n, hi: null, lo: a.temp, w: a.w, d: a.d, s: a.s, pop: a.pop }); i += 1; }
    }
    dEl.innerHTML = '<ul class="lk-days">' + days.map(function(d){ return "<li><b>" + esc(d.n) + "</b><span class=\"lk-t\">" + (d.hi != null ? d.hi + "°" : "") + (d.lo != null ? ' <em>' + d.lo + "°</em>" : "") + "</span><span>" + esc(d.s) + "</span><span>" + (calm(d.w) ? "Calm" : arrow(d.d) + " " + esc(d.w)) + "</span>" + (d.pop ? "<span>" + d.pop + "% rain</span>" : "") + "</li>"; }).join("") + "</ul>";
  }, function(){ dEl.innerHTML = '<p class="lk-err">The forecast isn\'t coming through right now. Check back in a bit.</p>'; });
}

function week(L, T0, NOW, TODAY, hr, ob, lv, sh, gw){
  var at = function(arr, t){ if (!gw || !arr) return null; for (var q = 0; q < arr.length; q++) if (t >= arr[q][0] && t < arr[q][1]) return arr[q][2]; return null; };
  var glance = $("#lk-glance");
  if (!hr && !ob){ glance.innerHTML = '<p class="lk-err">The weather isn\'t coming through right now. Check back in a bit.</p>'; $(".lk7-dp").hidden = true; return; }
  var F = function(t, o){ return when(L, t, o); };
  /* hourly slots: last 7 days of station readings, then today + 3 days (forecast after now) */
  var SPAN = TODAY + 4, H = [], fcI = 0, obI = 0, lastDir = "N";
  hr = hr || []; ob = ob || [];
  for (var i = 0; i < SPAN * 24; i++){
    var t = T0 + i * 3600e3, x = null;
    if (t + 3600e3 <= NOW || (t <= NOW && !hr.length)){
      var best = null, bd = 40 * 60e3;
      for (var k = Math.max(0, obI - 3); k < ob.length; k++){ var d = Math.abs(ob[k][0] - t); if (d <= bd){ bd = d; best = ob[k]; obI = k; } if (ob[k][0] > t + bd) break; }
      if (best && best[1] != null){
        var dir = best[2] != null ? D16[Math.round(best[2] / 22.5) % 16] : lastDir;
        x = { mph: Math.round(best[1]), dir: dir, deg: best[2] != null ? Math.round(best[2]) : null, gust: rnd(best[3]), f: rnd(best[4]), inhg: best[5], sky: best[6], pop: 0, src: "obs" };
      }
    } else {
      for (; fcI < hr.length; fcI++){ var ft = Date.parse(hr[fcI].t); if (ft >= t - 1800e3) break; }
      var h = hr[fcI];
      if (h && Math.abs(Date.parse(h.t) - t) < 1800e3) { var gd = at(gw && gw.d, t), gg = at(gw && gw.g, t); x = { mph: mph(h.w), dir: gd != null ? D16[Math.round(gd / 22.5) % 16] : h.d || lastDir, deg: gd != null ? Math.round(gd) : null, gust: gg != null ? Math.round(gg * 0.621371) : null, f: h.temp, inhg: null, sky: h.s, pop: h.pop, src: "fc" }; }
    }
    if (x){ if (!DIRS.hasOwnProperty(x.dir)) x.dir = lastDir; lastDir = x.dir; if (x.deg == null) x.deg = DIRS[x.dir]; x.deg = ((x.deg % 360) + 360) % 360; }
    H.push(x);
  }
  var HT = H.map(function(x, j){ return T0 + j * 3600e3; });
  var LV = lv && lv.pts ? lv.pts.concat(lv.fc || []) : [];
  var GUIDE = lv && lv.guide != null ? lv.guide : null;
  var ok = function(a){ return a.filter(function(x){ return x != null; }); };
  var max = function(a){ a = ok(a); return a.length ? Math.max.apply(null, a) : null; }, min = function(a){ a = ok(a); return a.length ? Math.min.apply(null, a) : null; };
  /* ---------- daily numbers ---------- */
  var ST = H.slice(0, SPAN).map(function(_, i){
    var h = H.slice(i * 24, i * 24 + 24), hs = ok(h), t = T0 + i * DAY;
    var dc = {}; hs.forEach(function(x){ if (x.mph > 3) dc[x.dir] = (dc[x.dir] || 0) + x.mph; });
    var sky = {}; h.slice(8, 18).forEach(function(x){ if (x && x.sky) sky[x.sky] = (sky[x.sky] || 0) + 1; });
    var p = ok(hs.map(function(x){ return x.inhg; }));
    var lvd = LV.filter(function(x){ return x[0] >= t && x[0] < t + DAY; });
    var m = hs.map(function(x){ return x.mph; });
    return { t: t, n: hs.length, hi: max(hs.map(function(x){ return x.f; })), lo: min(hs.map(function(x){ return x.f; })),
      avg: m.length ? Math.round(m.reduce(function(a, b){ return a + b; }, 0) / m.length) : null, max: max(m), gust: max(hs.map(function(x){ return x.gust; })),
      dir: Object.keys(dc).sort(function(a, b){ return dc[b] - dc[a]; })[0] || null, p0: p.length ? p[0] : null, p1: p.length ? p[p.length - 1] : null,
      sky: Object.keys(sky).sort(function(a, b){ return sky[b] - sky[a]; })[0] || "", pop: max(hs.map(function(x){ return x.pop; })) || 0,
      north: hs.filter(function(x){ return x.mph > 3 && NORTH.test(x.dir); }).length,
      good: h.slice(6, 18).filter(function(x){ return x && x.mph <= 8; }).length,
      lv0: lvd.length ? lvd[0][1] : null, lv1: lvd.length ? lvd[lvd.length - 1][1] : null, lvfc: lvd.length && lvd[lvd.length - 1][0] > NOW };
  });
  var dayName = function(i){ return i === TODAY ? "today" : i === TODAY + 1 ? "tomorrow" : i === TODAY - 1 ? "yesterday" : i < TODAY - 6 ? "last " + F(ST[i].t + 12 * 3600e3, { weekday: "long" }) : F(ST[i].t + 12 * 3600e3, { weekday: "long" }); };
  var Day = function(i){ var s = dayName(i); return s.charAt(0).toUpperCase() + s.slice(1); };
  var wk = function(i){ return F(ST[i].t + 12 * 3600e3, { weekday: "long" }); };

  /* ---------- shoreline raster + wind fetch ---------- */
  var map = null;
  if (sh && sh.b && sh.r && sh.r.length){
    var b = sh.b, la0 = (b[1] + b[3]) / 2, cos = Math.cos(la0 * Math.PI / 180), pd = sh.cut ? 0 : 0.03;
    var lo1 = b[0] - (b[2] - b[0]) * pd, lo2 = b[2] + (b[2] - b[0]) * pd, la1 = b[1] - (b[3] - b[1]) * pd, la2 = b[3] + (b[3] - b[1]) * pd;
    var KMX = (lo2 - lo1) * 111.32 * cos, KMY = (la2 - la1) * 110.57, CELL = Math.max(0.07, Math.max(KMX, KMY) / 560);
    var GW = Math.max(10, Math.round(KMX / CELL)), GH = Math.max(10, Math.round(KMY / CELL));
    var path = function(ctx, w, h){ ctx.beginPath(); sh.r.forEach(function(r){ for (var j = 0; j < r.length; j += 2){ var px = (r[j] - lo1) / (lo2 - lo1) * w, py = (la2 - r[j + 1]) / (la2 - la1) * h; if (j) ctx.lineTo(px, py); else ctx.moveTo(px, py); } ctx.closePath(); }); };
    var oc = document.createElement("canvas"); oc.width = GW; oc.height = GH; var ox = oc.getContext("2d"); ox.fillStyle = "#000"; path(ox, GW, GH); ox.fill("evenodd");
    var md = ox.getImageData(0, 0, GW, GH).data, W = new Uint8Array(GW * GH), nw = 0;
    for (var q = 0; q < GW * GH; q++){ W[q] = md[q * 4 + 3] > 127 ? 1 : 0; nw += W[q]; }
    if (nw > 30) map = { GW: GW, GH: GH, W: W, CELL: CELL, KMX: KMX, KMY: KMY, path: path, cut: sh.cut, FC: {}, MC: {} };
  }
  function fetchGrid(dg){
    var d = Math.round(dg / 5) * 5 % 360; if (map.FC[d]) return map.FC[d];
    var a = d * Math.PI / 180, ux = Math.sin(a), uy = -Math.cos(a), GW = map.GW, GH = map.GH, W = map.W, Fg = new Float32Array(GW * GH);
    for (var y = 0; y < GH; y++) for (var x = 0; x < GW; x++){
      var k = y * GW + x; if (!W[k]) continue;
      var s = 0, px = x + 0.5, py = y + 0.5, off = false;
      for (;;){ px += ux; py += uy; s++; var ix = px | 0, iy = py | 0; if (px < 0 || py < 0 || ix >= GW || iy >= GH){ off = true; break; } if (!W[iy * GW + ix]) break; }
      Fg[k] = s * map.CELL + (off && map.cut ? 5 : 0);
    }
    return map.FC[d] = Fg;
  }
  /* wave height from wind speed and fetch (fetch-limited JONSWAP, Hs = 0.0016 U sqrt(F/g)), in feet.
     Billy's scale: up to 5 mph is light, 5-10 is fishable with more spots blowing out near 10, 10+ blows out most open water.
     Calm under 0.2 ft, blown out at 0.45 ft and up. Gusts add a third of their extra speed. Fetch comes from the real shoreline in km, so big lakes build and small ones don't. */
  var wave = function(m, f){ return m <= 3 ? 0 : 0.0016 * m * 0.44704 * Math.sqrt(f * 1000 / 9.81) * 3.281; };
  var CALM_FT = 0.2, ROUGH_FT = 0.45;
  var eff = function(x){ return x.gust && x.gust > x.mph ? x.mph + (x.gust - x.mph) / 3 : x.mph; };
  var cls = function(m, f){ var h = wave(m, f); return h < CALM_FT ? 0 : h < ROUGH_FT ? 1 : 2; };
  var COL = [[182, 229, 30], [174, 207, 222], [62, 108, 136]];
  function ramp(h){ var mix = function(a, b, t){ t = Math.max(0, Math.min(1, t)); t = t * t * (3 - 2 * t); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
    return h < 0.26 ? mix(COL[0], COL[1], (h - 0.15) / 0.1) : mix(COL[1], COL[2], (h - 0.36) / 0.13); }
  function layer(x){
    var key = Math.round(eff(x)) + "|" + Math.round(x.deg / 5) * 5; if (map.MC[key]) return map.MC[key];
    var GW = map.GW, GH = map.GH, Fg = fetchGrid(x.deg), img = new ImageData(GW, GH), C = new Uint8Array(GW * GH), tot = 0, cm = 0;
    /* smooth color ramp by chop (calm lime -> light chop blue -> rough blue), then soften the cell edges */
    var R = new Float32Array(GW * GH), G = new Float32Array(GW * GH), B = new Float32Array(GW * GH);
    for (var q = 0; q < GW * GH; q++){ if (!map.W[q]) continue; var c = cls(eff(x), Fg[q]); C[q] = c + 1; tot++; if (c < 2) cm++;
      var col = ramp(wave(eff(x), Fg[q])); R[q] = col[0]; G[q] = col[1]; B[q] = col[2]; }
    for (var pass = 0; pass < 2; pass++){ var R2 = R.slice(), G2 = G.slice(), B2 = B.slice();
      for (var yy = 0; yy < GH; yy++) for (var xx = 0; xx < GW; xx++){ var k = yy * GW + xx; if (!map.W[k]) continue; var sr = 0, sg = 0, sb = 0, nn = 0;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++){ var X2 = xx + dx, Y2 = yy + dy; if (X2 < 0 || Y2 < 0 || X2 >= GW || Y2 >= GH) continue; var k2 = Y2 * GW + X2; if (!map.W[k2]) continue; sr += R[k2]; sg += G[k2]; sb += B[k2]; nn++; }
        R2[k] = sr / nn; G2[k] = sg / nn; B2[k] = sb / nn; }
      R = R2; G = G2; B = B2; }
    for (q = 0; q < GW * GH; q++){ if (!map.W[q]) continue; img.data[q * 4] = R[q]; img.data[q * 4 + 1] = G[q]; img.data[q * 4 + 2] = B[q]; img.data[q * 4 + 3] = 255; }
    var lc = document.createElement("canvas"); lc.width = GW; lc.height = GH; lc.getContext("2d").putImageData(img, 0, 0);
    var seen = new Uint8Array(GW * GH), comps = [];
    if (x.mph > 3) for (var s = 0; s < GW * GH; s++){
      if (C[s] !== 1 || seen[s]) continue;
      var st = [s], n = 0, sx = 0, sy = 0, cells = []; seen[s] = 1;
      while (st.length){ var o = st.pop(), qx = o % GW, qy = (o / GW) | 0; n++; sx += qx; sy += qy; cells.push(o);
        if (qx > 0) chk(o - 1); if (qx < GW - 1) chk(o + 1); if (qy > 0) chk(o - GW); if (qy < GH - 1) chk(o + GW); }
      if (n > Math.max(10, tot * 0.004)){ var mx = sx / n, my = sy / n, bk = cells[0], bd = 1e18; cells.forEach(function(c){ var dx = c % GW - mx, dy = ((c / GW) | 0) - my, dd = dx * dx + dy * dy; if (dd < bd){ bd = dd; bk = c; } }); comps.push({ n: n, x: bk % GW + 0.5, y: ((bk / GW) | 0) + 0.5 }); }
    }
    function chk(nk){ if (C[nk] === 1 && !seen[nk]){ seen[nk] = 1; st.push(nk); } }
    comps.sort(function(a, c){ return c.n - a.n; });
    var pk = []; comps.forEach(function(c){ var fx = c.x / GW, fy = c.y / GH; if (fy < 0.16 || (fx > 0.62 && fy < 0.3) || (fx < 0.34 && fy > 0.78)) return; /* keep clear of the wind box and the scale */
      if (pk.length < 2 && pk.every(function(p){ return Math.hypot((p.x - c.x) / GW, (p.y - c.y) / GH) > 0.3; })) pk.push(c); });
    return map.MC[key] = { lc: lc, pins: pk, calm: tot ? cm / tot : 1 };
  }

  /* ---------- page parts ---------- */
  var day = TODAY, hrSel = Math.min(23, Math.floor((NOW - T0 - TODAY * DAY) / 3600e3));
  var cv = $("#lk-cv"), mb = $("#lk-mb"), cx = cv.getContext("2d"), DW = 0, DH = 0, DPR0 = Math.min(2, window.devicePixelRatio || 1), DPR = DPR0, ZOOM = 1, ZMAX = 4, VX = 0, VY = 0, VW = 0, VH = 0, scr = $("#lk-scr"), inr = $("#lk-in") || mb, PT = [], BASE = {}, still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var LEG = ["Calm, under 2 in. waves", "Fishable chop", "Blown out, 5 in. waves and up"];
  [].forEach.call(document.querySelectorAll("#lk-legend span"), function(sp, j){ var e = sp.querySelector("i"); if (!e || !COL[j]) return; e.style.background = "rgb(" + COL[j].join(",") + ")"; sp.lastChild.textContent = LEG[j]; });
  /* which wind headings are hard on this lake: share of open water blown out at 12 mph, from the real shoreline */
  function toughWinds(){
    if (!map) return "";
    var GW = map.GW, GH = map.GH, st = Math.max(1, Math.round(Math.sqrt(GW * GH / 2500))), res = [];
    for (var dg = 0; dg < 360; dg += 22.5){ var a = dg * Math.PI / 180, ux = Math.sin(a), uy = -Math.cos(a), n = 0, bad = 0;
      for (var y = 0; y < GH; y += st) for (var x = 0; x < GW; x += st){ if (!map.W[y * GW + x]) continue; n++;
        var k = 0, px = x + 0.5, py = y + 0.5, off = false; for (;;){ px += ux; py += uy; k++; var ix = px | 0, iy = py | 0; if (px < 0 || py < 0 || ix >= GW || iy >= GH){ off = true; break; } if (!map.W[iy * GW + ix]) break; }
        if (wave(12, k * map.CELL + (off && map.cut ? 5 : 0)) >= ROUGH_FT) bad++; }
      res.push([D16[Math.round(dg / 22.5) % 16], n ? bad / n : 0]); }
    var srt = res.slice().sort(function(p, q){ return q[1] - p[1]; });
    if (srt[0][1] - srt[srt.length - 1][1] < 0.08) return "At 12 mph, no wind direction is much worse than another here.";
    var bad2 = srt.filter(function(r){ return r[1] >= srt[0][1] - 0.05; }).slice(0, 3).map(function(r){ return DNAME[r[0]]; });
    var good = srt.slice().reverse().filter(function(r){ return r[1] <= srt[srt.length - 1][1] + 0.05; }).slice(0, 3).map(function(r){ return DNAME[r[0]]; });
    var lst = function(a){ return a.length > 1 ? a.slice(0, -1).join(", ") + " or " + a[a.length - 1] : a[0]; };
    return "Toughest winds on this lake: out of the " + lst(bad2) + ", where it runs the long way and builds. Easiest: out of the " + lst(good) + ".";
  }
  if (map) setTimeout(function(){ var tw = toughWinds(), mn = $("#lk-mnote"); if (tw && mn) mn.textContent = tw + " Double-tap a spot or use + to zoom in. Fishable water is figured from wind speed and how far it runs across open water to each spot, using the real shoreline. It doesn't know tree lines or bluffs."; }, 50);
  if (!map){ mb.hidden = true; $("#lk-legend").hidden = true; $("#lk-mnote").textContent = "Bars at 5 mph or less are green. Striped bars are forecast. We don't have a map of this shoreline yet."; }
  function size(){
    if (!map) return;
    mb.style.maxWidth = Math.round(560 * map.KMX / map.KMY) + "px"; mb.style.margin = "0 auto"; var W0 = mb.clientWidth; if (!W0) return;
    ZMAX = Math.max(4, Math.min(40, Math.round(Math.max(map.KMX, map.KMY) / 5)));   /* big lakes zoom further: at the top zoom the view is about 5 km across */
    DW = Math.round(W0 * ZOOM); DH = Math.round(DW * map.KMY / map.KMX);
    if (inr){ inr.style.width = DW + "px"; inr.style.height = DH + "px"; }
    if (scr){ scr.style.maxHeight = Math.round(W0 * map.KMY / map.KMX + (parseFloat(getComputedStyle(scr).paddingTop) || 0)) + "px"; }
    view(true);
    var mi = [0.25, 0.5, 1, 2, 5, 10].filter(function(m){ return m * 1.609 / map.KMX * DW <= W0 * 0.3; }).pop() || 0.25;
    $("#lk-sc").innerHTML = (mi === 0.25 ? "¼" : mi === 0.5 ? "½" : mi) + " mile" + (mi > 1 ? "s" : "") + '<div style="width:' + Math.min(W0 * 0.3, mi * 1.609 / map.KMX * DW) + 'px"></div>';
    if ($("#lk-zi")){ $("#lk-zi").disabled = ZOOM >= ZMAX; $("#lk-zo").disabled = ZOOM <= 1; }
  }
  /* the canvas only covers the part of the map you can see, so a big lake can zoom way in without a giant canvas */
  function view(force){
    var pt = scr ? (parseFloat(getComputedStyle(scr).paddingTop) || 0) : 0;
    var x0 = scr ? Math.max(0, Math.min(DW, scr.scrollLeft)) : 0, y0 = scr ? Math.max(0, Math.min(DH, scr.scrollTop - pt)) : 0;
    var w = scr && scr.clientWidth ? Math.min(DW - x0, scr.clientWidth) : DW, h = scr && scr.clientHeight ? Math.min(DH - y0, scr.clientHeight - Math.max(0, pt - scr.scrollTop)) : DH;
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); x0 = Math.round(x0); y0 = Math.round(y0);
    if (!force && x0 === VX && y0 === VY && w === VW && h === VH) return false;
    VX = x0; VY = y0; VW = w; VH = h; DPR = DPR0;
    cv.width = Math.round(VW * DPR); cv.height = Math.round(VH * DPR); cv.style.width = VW + "px"; cv.style.height = VH + "px";
    cv.style.position = "absolute"; cv.style.left = VX + "px"; cv.style.top = VY + "px"; BASE = {};
    PT = []; for (var i = 0; i < Math.min(700, Math.round(VW * VH / 2400)); i++) PT.push({ x: VX + Math.random() * VW, y: VY + Math.random() * VH, a: Math.random() * 80 | 0 });
    return true;
  }
  function base(x){
    var key = Math.round(eff(x)) + "|" + Math.round(x.deg / 5) * 5; if (BASE[key]) return BASE[key];
    var c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; var g = c.getContext("2d"); g.setTransform(DPR, 0, 0, DPR, -VX * DPR, -VY * DPR);
    g.fillStyle = "#EFE8D8"; g.fillRect(VX, VY, VW, VH); map.path(g, DW, DH); g.lineWidth = 3; g.strokeStyle = "#1A1A1A"; g.lineJoin = "round"; g.stroke();
    g.save(); map.path(g, DW, DH); g.clip("evenodd"); g.imageSmoothingEnabled = true; g.drawImage(layer(x).lc, 0, 0, DW, DH); g.restore();
    return BASE[key] = c;
  }
  var vis = true, raf = 0;
  function cur(){ return H[day * 24 + hrSel]; }
  function draw(){
    raf = 0; if (!map || !DW) return;
    var x = cur(); cx.setTransform(1, 0, 0, 1, 0, 0);
    if (!x){ cx.fillStyle = "#EFE8D8"; cx.fillRect(0, 0, cv.width, cv.height); cx.setTransform(DPR, 0, 0, DPR, -VX * DPR, -VY * DPR); map.path(cx, DW, DH); cx.lineWidth = 3; cx.strokeStyle = "#1A1A1A"; cx.stroke(); cx.fillStyle = "#DDE3E6"; cx.fill("evenodd"); return; }
    cx.drawImage(base(x), 0, 0); cx.setTransform(DPR, 0, 0, DPR, -VX * DPR, -VY * DPR);
    if (x.mph > 3 && !still){
      var a = x.deg * Math.PI / 180, ux = -Math.sin(a), uy = Math.cos(a), wm = Math.min(x.mph, 15) / 15, sp = 0.25 + wm * 1.25, len = 8 + wm * 22; /* 15 mph and up = top speed */ cx.lineCap = "round"; cx.save(); map.path(cx, DW, DH); cx.clip("evenodd");
      PT.forEach(function(p){ p.x += ux * sp; p.y += uy * sp; p.a++;
        if (p.a > 90 || p.x < VX - 20 || p.y < VY - 20 || p.x > VX + VW + 20 || p.y > VY + VH + 20){ p.x = VX + Math.random() * VW; p.y = VY + Math.random() * VH; p.a = 0; }
        var al = Math.min(1, p.a / 15) * Math.min(1, (90 - p.a) / 15);
        cx.strokeStyle = "rgba(255,255,255," + (0.85 * al) + ")"; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(p.x - ux * len, p.y - uy * len); cx.stroke();
        cx.strokeStyle = "rgba(26,26,26," + (0.25 * al) + ")"; cx.lineWidth = 0.8; cx.beginPath(); cx.moveTo(p.x + 1, p.y + 1); cx.lineTo(p.x + 1 - ux * len, p.y + 1 - uy * len); cx.stroke(); }); cx.restore();
      if (vis && !document.hidden) raf = requestAnimationFrame(draw);
    }
  }
  function kick(){ if (!raf) raf = requestAnimationFrame(draw); }
  if (map && "IntersectionObserver" in window) new IntersectionObserver(function(es){ vis = es[0].isIntersecting; if (vis) kick(); }).observe(mb);
  document.addEventListener("visibilitychange", function(){ if (!document.hidden) kick(); });

  function showHour(h){
    hrSel = h; var x = cur(), i = day * 24 + h; $("#lk-hs").value = h;
    $("#lk-when").textContent = F(HT[i], { weekday: "short", hour: "numeric" });
    $("#lk-src").textContent = !x ? "" : x.src === "fc" ? "Forecast" : "Measured";
    $("#lk-prev").disabled = day === TODAY && h === 0; $("#lk-next").disabled = day === SPAN - 1 && h === 23;
    var tg = $("#lk-wtag");
    if (!x){ $("#lk-spd").textContent = "No reading"; $("#lk-dir").textContent = "The weather station missed this hour."; tg.textContent = ""; tg.style.visibility = "hidden"; }
    else {
      $("#lk-spd").textContent = x.mph <= 3 ? "Calm" : x.mph + " mph";
      $("#lk-dir").textContent = x.mph <= 3 ? "Hardly any wind" : (scr ? x.dir + " " + x.deg + "°" : "Out of the " + DNAME[x.dir] + " (" + x.deg + "°)") + (x.gust && x.gust > x.mph + 4 ? ", gusts " + x.gust : "");
      tg.style.visibility = "";
      if (map){ var Ly = layer(x), pc = Math.round(Ly.calm * 100);
        if (x.mph <= 3){ tg.textContent = "Slick calm"; tg.style.background = "#B6E51E"; }
        else { tg.textContent = pc + "% fishable"; tg.style.background = pc > 60 ? "#B6E51E" : pc > 30 ? "#E9EEC9" : "#F4D9D4"; }
      } else { tg.textContent = x.mph <= 5 ? "Light wind" : x.mph <= 12 ? "Some chop" : "Rough"; tg.style.background = x.mph <= 5 ? "#B6E51E" : x.mph <= 12 ? "#E9EEC9" : "#F4D9D4"; }
    }
    if (map){
      $("#lk-arw").style.transform = x ? "rotate(" + (x.deg + 180) + "deg)" : ""; $("#lk-arw").style.visibility = x && x.mph > 3 ? "visible" : "hidden";
      if ($("#lk-wb")) $("#lk-wb").textContent = !x ? "--" : x.mph <= 3 ? "Calm" : x.mph + " " + x.dir;
      [].forEach.call(inr.querySelectorAll(".lk-pin"), function(e){ e.remove(); });
      if (x) layer(x).pins.forEach(function(p, j){ var e = document.createElement("div"); e.className = "lk-pin"; var lx = p.x / map.GW * 100; e.style.left = lx + "%"; if (lx < 14) e.style.transform = "translate(-14px,-100%)"; if (lx > 86) e.style.transform = "translate(calc(-100% + 14px),-100%)"; e.style.top = (p.y / map.GH * 100) + "%"; e.innerHTML = "<span>" + (j ? "Calm" : "Calmest") + "</span><i></i>"; inr.appendChild(e); });
      kick();
    }
    [].forEach.call(document.querySelectorAll("#lk-bars div"), function(e, j){ e.classList.toggle("on", j === h); });
  }
  var sg = function(v, u){ return (v > 0 ? "up " : v < 0 ? "down " : "") + Math.abs(v).toFixed(2) + " " + u; };
  var card = function(h3, big, p){ return '<div class="lk7-c"><h3>' + h3 + '</h3><p class="lk7-big">' + big + "</p><p>" + p + "</p></div>"; };
  function showDay(i){
    day = i; var s = ST[i], pv = i ? ST[i - 1] : null;
    [].forEach.call(document.querySelectorAll("#lk-dz button"), function(e, j){ e.classList.toggle("on", j + TODAY === i); e.setAttribute("aria-pressed", j + TODAY === i); });
    var wind = s.max == null ? card("Wind", "--", "No readings for this day") : card("Wind", s.avg + "<small> mph avg</small>", (s.max <= 3 ? "Calm all day" : "Top " + s.max + " mph" + (s.gust && s.gust > s.max + 4 ? ", gusts " + s.gust : "")) + (s.dir ? ", mostly " + DNAME[s.dir] : ""));
    var temp = s.hi == null ? card("Temperature", "--", "No readings for this day") : card("Temperature", s.hi + "° <small>/ " + s.lo + "°</small>", (pv && pv.hi != null ? (s.hi === pv.hi ? "Same high as the day before" : "High " + Math.abs(s.hi - pv.hi) + "° " + (s.hi > pv.hi ? "warmer" : "cooler") + " than the day before") : "High and low") + (s.sky ? ", " + s.sky.toLowerCase() : "") + (i >= TODAY && s.pop >= 30 ? ", " + s.pop + "% chance of rain" : ""));
    var pres = s.p0 != null ? card("Pressure", s.p1.toFixed(2) + " <small>inHg</small>", (Math.abs(s.p1 - s.p0) < 0.03 ? "Steady" : s.p1 > s.p0 ? "Rising, " + sg(s.p1 - s.p0, "in") : "Falling, " + sg(s.p1 - s.p0, "in")) + (i === TODAY ? " so far today" : " over the day")) : card("Pressure", "<small>Not forecast</small>", pv && pv.hi != null && s.hi != null && pv.hi - s.hi >= 10 ? "Big cool-down, so a front is likely" : "The weather service doesn't forecast pressure");
    var lvl, lw = L.level && L.level.river ? "River level" : "Lake level";
    if (!L.level) lvl = card(lw, "<small>" + (L.tva ? "On TVA's site" : "No gauge") + "</small>", L.tva ? "See the level card below" : "No public gauge on this lake");
    else if (s.lv1 != null) lvl = card(lw, s.lv1.toFixed(2) + " <small>ft</small>", s.lvfc ? "Forecast for end of day" : (s.lv0 != null && i !== TODAY ? (Math.abs(s.lv1 - s.lv0) < 0.02 ? "Steady that day" : sg(s.lv1 - s.lv0, "ft") + " that day") : i === TODAY && lv ? (trend(lv) || {}).word || "Latest reading" : "") + (GUIDE != null ? ". Corps target " + GUIDE.toFixed(1) : ""));
    else if (GUIDE != null && i > TODAY) lvl = card(lw, "<small>Target</small> " + GUIDE.toFixed(1), "The Corps target. No forecast for this day");
    else lvl = card(lw, "--", i > TODAY ? "No forecast for this day" : "No readings for this day");
    $("#lk-glance").innerHTML = wind + temp + pres + lvl;
    if ($("#lk-wsub")) $("#lk-wsub").textContent = "Hour by hour " + (i === TODAY ? "today" : i === TODAY + 1 ? "tomorrow" : "on " + wk(i)) + ". Pick a time with the slider or arrows." + (map ? " Green water is out of the wind." : "");
    var bars = $("#lk-bars"); bars.innerHTML = "";
    H.slice(i * 24, i * 24 + 24).forEach(function(x, j){ var e = document.createElement("div"); e.style.height = x ? (6 + Math.min(x.mph, 25) / 25 * 80) + "px" : "3px"; e.className = (x && x.mph <= 5 ? "c5" : "") + (x && x.src === "fc" ? " fcb" : "") + (x ? "" : " nil"); e.title = F(HT[i * 24 + j], { hour: "numeric" }) + ": " + (x ? x.mph + " mph " + x.dir : "no reading"); e.onclick = function(){ showHour(j); }; bars.appendChild(e); });
    drawTrends();
    showHour(i === TODAY ? Math.min(23, Math.max(0, Math.floor((NOW - s.t) / 3600e3))) : 8);
  }

  /* ---------- trends ---------- */
  function spark(ser, o){
    var w = Math.max(240, Math.round(CW || 300)), h = w > 600 ? 220 : 170, l = 42, r = 6, t = 16, bt = 28, vals = ok(ser.map(function(p){ return p[1]; })).concat(o.extra || []);
    if (!vals.length) return "";
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals); if (mx - mn < o.min){ var c = (mx + mn) / 2; mn = c - o.min / 2; mx = c + o.min / 2; } var pd = (mx - mn) * 0.1; mn -= pd; mx += pd;
    var TT = T0 + TODAY * DAY, PW = (w - l - r) * 0.34, X = o.pastOnly ? function(v){ return l + (Math.min(v, NOW) - T0) / (NOW - T0) * (w - l - r); } : function(v){ return v < TT ? l + (v - T0) / (TODAY * DAY) * PW : l + PW + (v - TT) / ((SPAN - TODAY) * DAY) * (w - l - r - PW); }, Y = function(v){ return t + (1 - (v - mn) / (mx - mn)) * (h - t - bt); };
    var s = '<svg viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + o.name + (o.pastOnly ? ', past week up to now">' : ', past week and next 3 days">');
    if (o.pastOnly){
      for (var q = 1; q <= TODAY; q++){ var qx = X(T0 + q * DAY); s += '<line x1="' + qx + '" x2="' + qx + '" y1="' + t + '" y2="' + (h - bt) + '" stroke="#e2ddd2"/>'; }
      for (var q2 = TODAY - 1; q2 >= 0; q2 -= 2) s += '<text x="' + (X(T0 + q2 * DAY) + X(T0 + (q2 + 1) * DAY)) / 2 + '" y="' + (h - 8) + '" font-size="17" text-anchor="middle" fill="#55534D">' + F(T0 + q2 * DAY + 12 * 3600e3, { weekday: "short" }) + "</text>";
    } else {
    s += '<rect x="' + X(ST[day].t) + '" y="' + t + '" width="' + (X(ST[day].t + DAY) - X(ST[day].t)) + '" height="' + (h - t - bt) + '" fill="#1A1A1A" opacity=".08"/>';
    s += '<rect x="' + l + '" y="' + t + '" width="' + PW + '" height="' + (h - t - bt) + '" fill="#F4EFE4"/><text x="' + (l + PW / 2) + '" y="' + (h - 8) + '" font-size="17" text-anchor="middle" fill="#55534D">Last week</text>';
    for (var k = TODAY; k <= SPAN; k++){ var xx = X(T0 + k * DAY); s += '<line x1="' + xx + '" x2="' + xx + '" y1="' + t + '" y2="' + (h - bt) + '" stroke="#e2ddd2"/>'; if (k < SPAN) s += '<text x="' + (xx + (X(T0 + (k + 1) * DAY) - xx) / 2) + '" y="' + (h - 8) + '" font-size="17" text-anchor="middle" fill="' + (k === day ? "#1A1A1A" : "#55534D") + '" font-weight="' + (k === day ? 800 : 400) + '">' + F(T0 + k * DAY + 12 * 3600e3, { weekday: "short" }) + "</text>"; } }
    [mn + pd, mx - pd].forEach(function(v){ s += '<text x="' + (l - 6) + '" y="' + (Y(v) + 4) + '" font-size="16" text-anchor="end" fill="#55534D">' + v.toFixed(o.dp) + "</text>"; });
    if (o.target != null) s += '<line x1="' + l + '" x2="' + (w - r) + '" y1="' + Y(o.target) + '" y2="' + Y(o.target) + '" stroke="#C8321F" stroke-dasharray="6 4" stroke-width="1.5"/><text x="' + (w - r) + '" y="' + (Y(o.target) - 5) + '" font-size="16" text-anchor="end" fill="#C8321F">Corps target</text>';
    var past = "", fut = "", pen = false, fpen = false;
    ser.forEach(function(p){ if (p[1] == null){ pen = false; fpen = false; return; } if (p[0] < T0 || p[0] > (o.pastOnly ? NOW : T0 + SPAN * DAY)) return; var seg = X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1);
      if (p[0] <= NOW){ past += (pen ? "L" : "M") + seg; pen = true; } if (!o.pastOnly && p[0] >= NOW - 3600e3){ fut += (fpen ? "L" : "M") + seg; fpen = true; } });
    s += '<path d="' + past + '" fill="none" stroke="' + o.color + '" stroke-width="2.5" stroke-linejoin="round"/>'; if (fut) s += '<path d="' + fut + '" fill="none" stroke="' + o.color + '" stroke-width="2.5" stroke-dasharray="7 5"/>';
    s += '<line x1="' + X(NOW) + '" x2="' + X(NOW) + '" y1="' + t + '" y2="' + (h - bt) + '" stroke="#9CC70F" stroke-width="2"/><text x="' + (o.pastOnly ? X(NOW) - 4 : X(NOW) + 4) + '" y="' + (t + 12) + '" font-size="16" font-weight="700" fill="#4F6B00"' + (o.pastOnly ? ' text-anchor="end"' : "") + '>Now</text>';
    return s + "</svg>";
  }
  var TR = null, CW = 0;
  function drawTrends(){
    if (!TR){
      TR = [];
      var lvp = LV.filter(function(p){ return p[0] >= T0; });
      if (lvp.length && lv.pts && lv.pts.length){
        var a = near(lvp, T0) != null ? near(lvp, T0) : lvp[0][1], z = trend(lv).ft, ch = z - a, wd = L.level.river ? "The river is" : "The lake is";
        TR.push(["level", L.level.river ? "River level" : "Lake level", (Math.abs(ch) < 0.1 ? wd + " about where it was a week ago." : (ch < 0 ? "Down " : "Up ") + Math.abs(ch).toFixed(2) + " ft over the past week.") + (GUIDE != null ? " " + (Math.abs(z - GUIDE) < 0.1 ? "Right at the Corps target." : Math.abs(z - GUIDE).toFixed(1) + " ft " + (z > GUIDE ? "above" : "below") + " the Corps target.") : ""),
          { s: LV, name: "Lake level", color: "#34505F", dp: 1, min: 0.6, target: GUIDE, extra: GUIDE != null ? [GUIDE] : [], pastOnly: true }]);
      }
      var pastD = ST.slice(0, TODAY), lows = pastD.map(function(s){ return s.lo; }), cold = lows.indexOf(min(lows)), his = ok(pastD.map(function(s){ return s.hi; }));
      if (his.length) TR.push(["temp", "Air temperature", "Last week's highs ran " + Math.min.apply(null, his) + "° to " + Math.max.apply(null, his) + "°" + (cold >= 0 && lows[cold] != null ? ", coldest night " + lows[cold] + "° on " + wk(cold) : "") + "." + (ST[TODAY + 3].hi != null ? " Highs of " + ok([TODAY, TODAY + 1, TODAY + 2, TODAY + 3].map(function(i){ return ST[i].hi; })).join("°, ") + "° the next few days." : ""), { s: H.map(function(x, j){ return [HT[j], x ? x.f : null]; }), name: "Air temperature", color: "#C8321F", dp: 0, min: 10 }]);
      var ahead = [TODAY, TODAY + 1, TODAY + 2, TODAY + 3].filter(function(i){ return ST[i].max != null; });
      if (ahead.length){
        var cm = ahead.reduce(function(a, i){ return ST[i].good > ST[a].good || (ST[i].good === ST[a].good && ST[i].avg < ST[a].avg) ? i : a; }, ahead[0]), wy = ahead.reduce(function(a, i){ return ST[i].max > ST[a].max ? i : a; }, ahead[0]);
        var pw = ok(ST.slice(0, TODAY).map(function(s){ return s.max; }));
        TR.push(["wind", "Wind", (pw.length ? "Topped out at " + Math.max.apply(null, pw) + " mph this past week. " : "") + "Calmest day ahead: " + dayName(cm) + ". Windiest: " + dayName(wy) + ", up to " + ST[wy].max + " mph.", { s: H.map(function(x, j){ return [HT[j], x ? x.mph : null]; }), name: "Wind", color: "#1A1A1A", dp: 0, min: 10, extra: [0] }]);
      }
      var pr = H.map(function(x, j){ return [HT[j], x ? x.inhg : null]; }), prv = pr.filter(function(p){ return p[1] != null; });
      if (prv.length > 6){
        var pt = prTrend(prv), lowP = prv.reduce(function(a, p){ return p[1] < a[1] ? p : a; });
        TR.push(["pr", "Barometric pressure", (pt.word === "Steady" ? "Steady" : pt.word) + " the last 3 hours. Low point this past week: " + lowP[1].toFixed(2) + " on " + F(lowP[0], { weekday: "long" }) + ". The weather service doesn't forecast pressure, so this shows the past week.", { s: pr, name: "Pressure", color: "#6B4FA0", dp: 2, min: 0.2, pastOnly: true }]);
      }
    }
    var ORD = ["level", "pr", "temp", "wind"]; TR.sort(function(a, b){ return ORD.indexOf(a[0]) - ORD.indexOf(b[0]); });
    var tz = $("#lk-trends"); tz.style.gridTemplateColumns = "1fr"; if (tz.previousElementSibling) tz.previousElementSibling.textContent = "Solid is the past week. Dashed is the forecast for the next 3 days.";
    tz.innerHTML = TR.map(function(x){ return '<div class="lk7-c"><h3>' + x[1] + "</h3><p>" + esc(x[2]) + "</p>" + spark(x[3].s, x[3]) + "</div>"; }).join("");
    /* the level trend card is the one level chart, so the old level section at the bottom goes away (Billy Dec 15 2026) */
    if (TR.some(function(x){ return x[0] === "level"; })){ var le = $("#lk-level"), ls = le && le.closest("section"); if (ls) ls.style.display = "none"; }
    var sv = tz.querySelector("svg"), cw = sv ? Math.round(sv.getBoundingClientRect().width) : 0;
    if (cw && Math.abs(cw - CW) > 2){ CW = cw; drawTrends(); }
  }

  /* ---------- what's changing: plain words from the numbers ---------- */
  function why(){
    var out = [];
    var lvp = LV.filter(function(p){ return p[0] >= T0 && p[0] <= NOW; });
    if (lvp.length > 2){
      var a = near(lvp, T0) != null ? near(lvp, T0) : lvp[0][1], z = lvp[lvp.length - 1][1], ch = z - a, wd = L.level.river ? "river" : "lake";
      var fcl = lv.fc && lv.fc.length ? lv.fc.filter(function(p){ return p[0] <= T0 + SPAN * DAY; }).pop() : null;
      var fct = fcl ? " Forecast to hit " + fcl[1].toFixed(1) + " ft by " + F(fcl[0], { weekday: "long" }) + "." : "";
      var gt = GUIDE != null && Math.abs(z - GUIDE) >= 0.3 ? " It's " + Math.abs(z - GUIDE).toFixed(1) + " ft " + (z > GUIDE ? "above" : "below") + " the Corps target, so expect it to keep " + (z > GUIDE ? "dropping." : "coming up.") : "";
      if (ch <= -0.2) out.push(["The " + wd + " is falling", "Down " + Math.abs(ch).toFixed(2) + " ft over the past week." + gt + fct + " Fish slide off the bank toward deeper brush and channel edges.", "/crappie/crappie-when-the-lake-is-falling/", "How to fish a falling lake"]);
      else if (ch >= 0.2) out.push(["The " + wd + " is coming up", "Up " + ch.toFixed(2) + " ft over the past week." + gt + fct + " Rising water pushes fish shallow into fresh cover.", "/crappie/crappie-when-the-lake-is-rising/", "How to fish a rising lake"]);
      else out.push(["The " + wd + " is holding steady", "Within " + Math.max(0.01, Math.abs(ch)).toFixed(2) + " ft of where it was a week ago." + gt + fct, "", ""]);
    }
    // cold front: a high 10+ degrees under the day before, with a north wind
    var fr = null;
    for (var i = TODAY - 5; i < SPAN; i++){ var s = ST[i], p = ST[i - 1]; if (s.hi != null && p.hi != null && p.hi - s.hi >= 10 && s.north + p.north >= 6){ if (i <= TODAY + 1 || !fr || fr <= TODAY - 2) fr = i; } }
    if (fr != null){
      var past = fr <= TODAY;
      out.push([past ? "A cold front came through " + dayName(fr) : "A cold front looks to roll in " + dayName(fr),
        "Highs " + (past ? "dropped" : "drop") + " from " + ST[fr - 1].hi + "° to " + ST[fr].hi + "° with a north wind. The day or two after a front is often a slow bite. Downsize and slow down.",
        "/crappie/crappie-after-a-cold-front/", "What to do after a cold front"]);
    }
    // pressure
    var prv = H.slice(0, TODAY * 24 + 24).map(function(x, j){ return [HT[j], x ? x.inhg : null]; }).filter(function(p){ return p[1] != null; });
    if (prv.length > 6){
      var lowP = prv.reduce(function(a, p){ return p[1] < a[1] ? p : a; }), last = prv[prv.length - 1], pt = prTrend(prv);
      if (last[1] - lowP[1] >= 0.1 && last[0] - lowP[0] >= 6 * 3600e3) out.push(["Pressure is climbing back", "It bottomed out " + F(lowP[0], { weekday: "long" }) + " at " + lowP[1].toFixed(2) + " and is up to " + last[1].toFixed(2) + " now. High, steady pressure behind a front often means bright skies and pickier fish.", "/crappie/crappie-and-barometric-pressure/", "Pressure and crappie"]);
      else if (pt && pt.word !== "Steady") out.push(["Pressure is " + pt.word.toLowerCase(), (pt.ch > 0 ? "Up " : "Down ") + Math.abs(pt.ch).toFixed(2) + " in the last 3 hours, now " + last[1].toFixed(2) + "." + (pt.ch < 0 ? " Falling pressure ahead of weather can turn fish on for a bit." : ""), "/crappie/crappie-and-barometric-pressure/", "Pressure and crappie"]);
    }
    // warming or cooling ahead, frost
    var t0 = ST[TODAY].hi, fut = [TODAY + 1, TODAY + 2, TODAY + 3].filter(function(i){ return ST[i].hi != null; });
    var mo = new Date(NOW).getMonth(), season = mo < 2 || mo === 11 ? ["winter", "Winter crappie tips"] : mo < 5 ? ["spring", "Spring crappie tips"] : mo < 8 ? ["summer", "Summer crappie tips"] : ["fall", "Fall crappie tips"];
    if (t0 != null && fut.length){
      var hot = fut.reduce(function(a, i){ return ST[i].hi > ST[a].hi ? i : a; }, fut[0]), cool = fut.reduce(function(a, i){ return ST[i].hi < ST[a].hi ? i : a; }, fut[0]);
      var frost = fut.filter(function(i){ return ST[i].lo != null && ST[i].lo <= 32; });
      var fx = frost.length ? " Frost likely " + dayName(frost[0]) + " morning, low of " + ST[frost[0]].lo + "°." : "";
      if (ST[hot].hi - t0 >= 8) out.push(["Warming up", "Highs climb to " + ST[hot].hi + "° by " + dayName(hot) + "." + fx + " A couple of stable, warmer days usually turns the bite back on.", "/crappie/" + season[0] + "-crappie/", season[1]]);
      else if (t0 - ST[cool].hi >= 8 && (fr == null || fr <= TODAY)) out.push(["Cooling off", "Highs fall to " + ST[cool].hi + "° by " + dayName(cool) + "." + fx + " Fish tend to slow down and hold tighter to cover.", "/crappie/" + season[0] + "-crappie/", season[1]]);
      else if (fx) out.push(["Frosty mornings", fx.trim() + " Give the sun a few hours to warm the shallows.", "/crappie/" + season[0] + "-crappie/", season[1]]);
    }
    // best and windiest day ahead
    var ahead = [TODAY, TODAY + 1, TODAY + 2, TODAY + 3].filter(function(i){ return ST[i].max != null; });
    if (ahead.length > 1){
      var bd = ahead.reduce(function(a, i){ return ST[i].good > ST[a].good || (ST[i].good === ST[a].good && ST[i].avg < ST[a].avg) ? i : a; }, ahead[0]);
      var wy = ahead.reduce(function(a, i){ return ST[i].max > ST[a].max ? i : a; }, ahead[0]);
      out.push(["Best day to be on the water", Day(bd) + " looks best, with " + ST[bd].good + " daylight hours at 8 mph or less." + (ST[wy].max >= 15 && wy !== bd ? " " + Day(wy) + " blows up to " + ST[wy].max + " mph out of the " + DNAME[ST[wy].dir || "N"] + ", so tuck into the green pockets on the map." : ""), "/crappie/crappie-fishing-in-wind/", "Fishing crappie in the wind"]);
    }
    // rain
    var wet = [TODAY, TODAY + 1, TODAY + 2, TODAY + 3].filter(function(i){ return ST[i].pop >= 60; });
    if (wet.length) out.push(["Rain on the way", "Good chance of rain " + wet.map(dayName).join(" and ") + ". Watch for muddy water where creeks dump in.", "/crappie/crappie-in-muddy-water/", "Crappie in muddy water"]);
    out.push(["Not sure what color to throw?", "Tell us the water and the sky and we'll point you to a crappie jig.", "/crappie-jig-colors/", "Use our color picker"]);
    $("#lk-why").innerHTML = '<ul class="lk7-why">' + out.map(function(x){ return "<li><b>" + esc(x[0]) + "</b>" + esc(x[1]) + (x[2] ? ' <a href="' + x[2] + '">' + esc(x[3]) + "</a>" : "") + "</li>"; }).join("") + "</ul>";
  }

  /* ---------- wire it up ---------- */
  var dz = $("#lk-dz"); dz.innerHTML = "";
  ST.forEach(function(s, i){
    if (i < TODAY) return;
    var bt = document.createElement("button"); bt.type = "button"; bt.className = (i > TODAY ? "fc" : "") + (i === TODAY ? " td" : "");
    bt.innerHTML = "<small>" + (i === TODAY ? "Today" : F(s.t + 12 * 3600e3, { weekday: "short" })) + "</small><b>" + (s.hi != null ? s.hi + "°" : "--") + "</b><small>" + (s.max == null ? "--" : s.max <= 3 ? "calm" : s.max + " mph") + "</small>";
    bt.setAttribute("aria-label", F(s.t + 12 * 3600e3, { weekday: "long" }) + (s.hi != null ? ", high " + s.hi : "") + (s.max != null ? ", wind up to " + s.max + " mph" : ""));
    bt.onclick = function(){ showDay(i); }; dz.appendChild(bt);
  });
  $("#lk-hs").oninput = function(){ showHour(+this.value); };
  /* arrows step one hour and roll into the next or previous day */
  function step(d){ var h = hrSel + d; if (h < 0 && day > TODAY){ showDay(day - 1); showHour(23); } else if (h > 23 && day < SPAN - 1){ showDay(day + 1); showHour(0); } else if (h >= 0 && h <= 23) showHour(h); }
  $("#lk-prev").onclick = function(){ step(-1); }; $("#lk-next").onclick = function(){ step(1); };
  $("#lk-week").hidden = false;
  size(); why(); showDay(TODAY);
  /* zoom: + and - buttons keep the middle of the view in place; drag with a mouse to move around (fingers scroll natively) */
  function zoomTo(z){ if (!scr || !map) return; z = Math.max(1, Math.min(ZMAX, z)); if (z === ZOOM) return;
    var cxr = (scr.scrollLeft + scr.clientWidth / 2) / (DW || 1), cyr = (scr.scrollTop + scr.clientHeight / 2) / (DH || 1);
    ZOOM = z; size(); showHour(hrSel); scr.scrollLeft = cxr * DW - scr.clientWidth / 2; scr.scrollTop = cyr * DH - scr.clientHeight / 2; if (view()) kick(); }
  if (scr && map){
    $("#lk-zi").onclick = function(){ zoomTo(ZOOM * 1.6 > ZMAX * 0.85 ? ZMAX : ZOOM * 1.6); }; $("#lk-zo").onclick = function(){ zoomTo(ZOOM <= 1.6 ? 1 : ZOOM / 1.6); };
    scr.addEventListener("scroll", function(){ if (view()) kick(); }, { passive: true });
    /* double-click or double-tap a spot to zoom in on it */
    scr.addEventListener("dblclick", function(e){ if (ZOOM >= ZMAX) return; var r = inr.getBoundingClientRect(), fx = (e.clientX - r.left) / (DW || 1), fy = (e.clientY - r.top) / (DH || 1), pt = parseFloat(getComputedStyle(scr).paddingTop) || 0;
      ZOOM = Math.min(ZMAX, ZOOM * 2); size(); showHour(hrSel); scr.scrollLeft = fx * DW - scr.clientWidth / 2; scr.scrollTop = fy * DH + pt - (scr.clientHeight + pt) / 2; if (view()) kick(); e.preventDefault(); });
    var drag = null; scr.addEventListener("pointerdown", function(e){ if (e.pointerType !== "mouse" || ZOOM === 1) return; drag = [e.clientX, e.clientY, scr.scrollLeft, scr.scrollTop]; scr.style.cursor = "grabbing"; e.preventDefault(); });
    window.addEventListener("pointermove", function(e){ if (!drag) return; scr.scrollLeft = drag[2] - (e.clientX - drag[0]); scr.scrollTop = drag[3] - (e.clientY - drag[1]); });
    window.addEventListener("pointerup", function(){ if (drag){ drag = null; scr.style.cursor = ""; } });
  } else if ($(".lk7-zm")) $(".lk7-zm").hidden = true;
  var rw = 0; window.addEventListener("resize", function(){ if (map && mb.clientWidth !== rw){ rw = mb.clientWidth; size(); showHour(hrSel); } drawTrends(); });
  window.__lk = { showDay: showDay, showHour: showHour };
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
if (window.LAKE_LOCAL) rampStatus(window.LAKE_LOCAL, window.LAKE_LOCAL.level ? level(window.LAKE_LOCAL).then(null, function(){ return null; }) : Promise.resolve(null));
if (window.LAKES) hub(window.LAKES);
})();

// Map links: Apple Maps on iPhone/iPad/Mac, Google Maps everywhere else
(function(){var ua=navigator.userAgent||"";if(!/iPhone|iPad|iPod|Macintosh/.test(ua))return;document.querySelectorAll("a[data-q]").forEach(function(a){a.href="https://maps.apple.com/?q="+encodeURIComponent(a.getAttribute("data-q"));});})();
