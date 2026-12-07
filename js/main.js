/* Urban Transit and Extreme Weather · Group 7
   All charts are drawn with D3 (selections bound to data → SVG elements).
   Data files (in /data) are processed outputs of Group7_Step2.ipynb. */

const HAZARDS = ["Extreme heat", "Extreme cold", "Snow ≥2 in", "Heavy rain ≥1 in"];
const SYSTEMS = ["NYC subway", "Chicago rail", "Chicago bus"];
const PERIODS = ["2017–19", "2022–25"];
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const SYS_COLOR = { "NYC subway": css("--nyc"), "Chicago rail": css("--rail"), "Chicago bus": css("--bus") };
const SYS_LABEL = { "NYC subway": "NYC subway", "Chicago rail": "Chicago 'L' (rail)", "Chicago bus": "Chicago bus" };
const PER_COLOR = { "2017–19": css("--pre"), "2022–25": css("--post") };
const HAZ_SHORT = { "Extreme heat": "Extreme heat", "Extreme cold": "Extreme cold", "Snow ≥2 in": "Snow (2+ in)", "Heavy rain ≥1 in": "Heavy rain (1+ in)" };
const NYC_AREAS = ["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Is."];
const CHI_AREAS = ["Central (Loop)", "North Side", "West Side", "South Side"];
const MIN_DAYS = 5;

const MEASURES = {
  median:        { label: "% change on a typical extreme-weather day", axis: "% change vs. a normal weekday", kind: "pct",
                   sub: "Typical extreme-weather day vs. a normal weekday" },
  lost_per_year: { label: "riders lost per year",          axis: "Riders lost per year (fewer riders than normal weekdays)", kind: "riders",
                   sub: "Riders lost to each weather type in an average year" },
  pct_of_annual: { label: "share of the year's riders lost", axis: "% of annual ridership lost", kind: "share",
                   sub: "Riders lost in an average year, as a share of the year's riders (%)" },
};

const state = { preset: null, system: "NYC subway", measure: "median", hazard: "Snow ≥2 in", areaMeasure: "median_pct", leaveOut: [] };
const PRESETS = {
  nyc: { system: "NYC subway",   measure: "lost_per_year", hazard: "Snow ≥2 in",   areaMeasure: "lost_per_day" },
  chi: { system: "Chicago rail", measure: "median",        hazard: "Extreme cold", areaMeasure: "median_pct" },
};

/* ---------- formatting ---------- */
const MINUS = "−";
function fmtPct(v, digits = 1) {
  if (v == null || isNaN(v)) return "n/a";
  const s = Math.abs(v).toFixed(digits);
  if (+s === 0) return "0" + (digits ? "." + "0".repeat(digits) : "") + "%";
  return (v > 0 ? "+" : MINUS) + s + "%";
}
function fmtPts(v) { return v == null || isNaN(v) ? "n/a" : (v > 0 ? "+" : v < 0 ? MINUS : "") + Math.abs(v).toFixed(1) + " pts"; }
function fmtRiders(v) {
  if (v == null || isNaN(v)) return "n/a";
  const a = Math.abs(v), sign = v < 0 ? MINUS : "";
  if (a >= 1e6) return sign + (a / 1e6).toFixed(1) + "M";
  if (a >= 1e3) return sign + Math.round(a / 1e3) + "K";
  return sign + Math.round(a);
}
function fmtShare(v) { return v == null || isNaN(v) ? "n/a" : (v < 0 ? MINUS : "") + Math.abs(v).toFixed(2) + "%"; }
const fmtBy = kind => kind === "riders" ? fmtRiders : kind === "share" ? fmtShare : fmtPct;
const tickFmt = kind => kind === "riders" ? (v => fmtRiders(v)) : kind === "share" ? (v => (v < 0 ? MINUS : "") + Math.abs(v).toFixed(2) + "%") : (v => (v < 0 ? MINUS : "") + Math.abs(v) + "%");

/* ---------- tooltip ---------- */
const tip = d3.select("#tooltip");
function showTip(event, html) {
  tip.html(html).style("opacity", 1);
  const pad = 14, w = tip.node().offsetWidth, h = tip.node().offsetHeight;
  let x = event.clientX + pad, y = event.clientY + pad;
  if (x + w > window.innerWidth - 8) x = event.clientX - w - pad;
  if (y + h > window.innerHeight - 8) y = event.clientY - h - pad;
  tip.style("left", x + "px").style("top", y + "px");
}
const hideTip = () => tip.style("opacity", 0);

/* ---------- small helpers ---------- */
function svgFor(id) {
  const el = document.getElementById(id);
  const W = el.clientWidth, H = el.clientHeight;
  const svg = d3.select(el).selectAll("svg").data([null]).join("svg").attr("viewBox", `0 0 ${W} ${H}`);
  svg.selectAll("*").remove();
  return { svg, W, H };
}
function legend(id, items) {
  d3.select("#" + id).selectAll(".key").data(items).join("span").attr("class", "key")
    .html(d => `<span class="sw ${d.cls || ""}" style="background:${d.color}; ${d.cls === "hollow" ? "border-color:" + d.color : ""}"></span>${d.label}`);
}
function hatch(svg, id, color) {
  const p = svg.append("defs").append("pattern").attr("id", id).attr("patternUnits", "userSpaceOnUse")
    .attr("width", 6).attr("height", 6).attr("patternTransform", "rotate(45)");
  p.append("rect").attr("width", 6).attr("height", 6).attr("fill", color).attr("fill-opacity", 0.25);
  p.append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 6).attr("stroke", color).attr("stroke-width", 3);
}

/* ---------- data ---------- */
let DATA = {};
const num = ["n_days", "n_episodes", "median_pct", "mean_pct", "low", "high", "n_calendar", "n_no_cal", "median_no_cal", "mean_no_cal",
  "days_per_year", "lost_per_day", "lost_per_year", "worst_year", "pct_of_annual", "pct_change", "index_2019", "median_diff", "mean_diff",
  "ridership", "baseline"];
function typed(d) { num.forEach(k => { if (k in d) d[k] = d[k] === "" ? null : +d[k]; }); return d; }

Promise.all([
  d3.csv("data/hazard_results.csv", typed),
  d3.csv("data/area_results.csv", typed),
  d3.csv("data/extreme_days.csv", typed),
  d3.csv("data/trend_monthly.csv", typed),
  d3.csv("data/bus_minus_rail.csv", typed),
]).then(([hazard, area, days, trend, br]) => {
  DATA = { hazard, area, days, trend, br };
  initControls();
  route();
  let t; window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(renderAll, 150); });
}).catch(err => {
  document.querySelectorAll(".chart").forEach(el => el.innerHTML = `<p class="empty">Could not load the data files (${err}). If you opened index.html directly from disk, view the site through GitHub Pages or a local web server instead.</p>`);
});

function renderAll() {
  if (!document.getElementById("story").classList.contains("active")) return;   // charts live on the Story page
  // redrawing (e.g. on resize) replaces every SVG element; remember a focused row or dot and focus it again after
  const f = document.activeElement, was = f && f.getAttribute && f.getAttribute("aria-label");
  const where = f && f.closest && f.closest(".chart") ? f.closest(".chart").id : null;
  drawTrend(); drawScale(); drawDayDots();
  renderExplore();
  drawCommute(); drawBusRail();
  if (where && was) {
    const again = [...document.querySelectorAll(`#${where} [tabindex]`)].find(e => e.getAttribute("aria-label") === was);
    if (again) again.focus({ preventScroll: true });
  }
}

/* ---------- menu: three pages (Story, Data, Analysis) ---------- */
const PAGES = ["story", "data", "analysis"];
function route() {
  const h = decodeURIComponent(location.hash.slice(1)) || "story";
  const el = document.getElementById(h);
  const page = PAGES.includes(h) ? h : (el && el.closest(".page") ? el.closest(".page").id : "story");
  document.querySelectorAll(".page").forEach(p => p.classList.toggle("active", p.id === page));
  document.querySelectorAll(".tab").forEach(t => { t.classList.toggle("active", t.dataset.tab === page); t.setAttribute("aria-selected", t.dataset.tab === page); });
  document.title = { story: "Story", data: "Data", analysis: "Analysis" }[page] + " · Urban Transit and Extreme Weather · Group 7";
  hideTip();
  if (page === "story" && DATA.hazard) renderAll();
  if (PAGES.includes(h)) window.scrollTo({ top: 0, behavior: "instant" });
  else if (el) requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" }));
}
window.addEventListener("hashchange", route);
route();
// story chart 3 → explorer: select that system and weather type, show % change, and scroll down to it
function openInExplorer(sys, h, byKeyboard) {
  Object.assign(state, { system: sys, hazard: h, preset: null, measure: "median" });
  renderExplore();
  if (byKeyboard) focusRow(h);   // focusing the row also scrolls it into view
  else document.getElementById("explore").scrollIntoView({ behavior: "smooth", block: "start" });
}

// the overview redraws on every selection; put keyboard focus back on the row that was chosen
function focusRow(h) {
  const el = [...document.querySelectorAll("#overviewChart .row-hit")].find(e => e.dataset.h === h);
  if (el) el.focus();
}
function renderExplore() { syncControls(); drawOverview(); drawSure(); drawArea(); drawDays(); drawNotices(); }

/* =====================================================================
   EXPLORE · "What to notice" notes, written from the data for the current selection
   ===================================================================== */
const SPELLS = { "Extreme heat": "heat waves", "Extreme cold": "cold spells", "Snow ≥2 in": "snowstorms", "Heavy rain ≥1 in": "rainstorms" };
const HAZ_LOWER = { "Extreme heat": "extreme heat", "Extreme cold": "extreme cold", "Snow ≥2 in": "snow (2+ in)", "Heavy rain ≥1 in": "heavy rain (1+ in)" };
const HAZ_DAY = { "Extreme heat": "extreme-heat day", "Extreme cold": "extreme-cold day", "Snow ≥2 in": "snow day (2+ in)", "Heavy rain ≥1 in": "heavy-rain day (1+ in)" };
const HAZ_NAME = { "Extreme heat": "extreme heat", "Extreme cold": "extreme cold", "Snow ≥2 in": "snow", "Heavy rain ≥1 in": "heavy rain" };
const SYS_THE = { "NYC subway": "the NYC subway", "Chicago rail": "the Chicago 'L'", "Chicago bus": "Chicago buses" };
const AREA_TEXT = { "Staten Is.": "Staten Island", "Central (Loop)": "the Loop", "North Side": "the North Side", "West Side": "the West Side", "South Side": "the South Side" };
const areaText = a => AREA_TEXT[a] || a;
const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + "s")}`;
const perYear = v => v < 1.5 ? "about 1 weekday a year" : `about ${Math.round(v)} weekdays a year`;
const capFirst = s => s[0].toUpperCase() + s.slice(1);
// riders lost, said in words ("about 812K riders" / "about 20K more riders than normal")
const lostWords = v => v >= 0 ? `about ${fmtRiders(v)} riders` : `about ${fmtRiders(-v)} more riders than normal`;

function noticeOverview() {
  const sys = state.system, h = state.hazard, M = state.measure;
  const [a, b] = PERIODS.map(p => H(sys, h, p));
  const v = verdict(sys, h);
  let first;
  if (M === "lost_per_year")
    first = `${capFirst(HAZ_LOWER[h])} cost ${SYS_THE[sys]} ${lostWords(b.lost_per_year)} a year in 2022–25 (2017–19: ${lostWords(a.lost_per_year)}).`;
  else if (M === "pct_of_annual")
    first = `${capFirst(HAZ_LOWER[h])} cost ${SYS_THE[sys]} ${fmtShare(b.pct_of_annual)} of the year's riders in 2022–25 (2017–19: ${fmtShare(a.pct_of_annual)}).`;
  else
    first = `On a typical ${HAZ_DAY[h]}, ridership was ${fmtPct(a.median_pct)} in 2017–19 and ${fmtPct(b.median_pct)} in 2022–25 vs. a normal weekday, with ${perYear(b.days_per_year)} now.`;
  const why = {
    few: `Too few days in ${a.n_days < MIN_DAYS && b.n_days < MIN_DAYS ? "both periods" : a.n_days < MIN_DAYS ? "2017–19" : "2022–25"} (${plural(Math.min(a.n_days, b.n_days), "day")}) to say whether it changed.`,
    unsure: `Can't tell whether it changed: fewer than 8 separate ${SPELLS[h]} in ${a.n_episodes < MIN_EPISODES && b.n_episodes < MIN_EPISODES ? "either period" : a.n_episodes < MIN_EPISODES ? "2017–19" : "2022–25"}.`,
    same: "No clear change since COVID: the two periods' ranges overlap.",
    changed: `${v.label}: the two periods' ranges don't overlap.`,
  }[v.cls];
  // the biggest effect for this system now, in the measure on screen (typical-day drop for % change)
  const key = M === "median" ? "median_pct" : M, now = HAZARDS.map(x => H(sys, x, "2022–25")).filter(r => r.n_days >= MIN_DAYS);
  const big = M === "median" ? d3.least(now, r => r[key]) : d3.greatest(now, r => r[key]);
  const what = M === "median" ? "typical drop" : "yearly loss";
  const amount = r => M === "median" ? fmtPct(r.median_pct) : M === "pct_of_annual" ? fmtShare(r.pct_of_annual) : lostWords(r.lost_per_year);
  const enough = now.length < HAZARDS.length ? "Among weather types with at least 5 days, the" : "The";
  let third = "";
  if (b.n_days < MIN_DAYS) third = "";          // a too-few-days result shouldn't be ranked against the others
  else if (big && big.event === h) third = ` ${enough} biggest ${what} for ${SYS_THE[sys]} in 2022–25 is this one.`;
  else if (big) third = ` ${enough} biggest ${what} for ${SYS_THE[sys]} in 2022–25 is ${HAZ_NAME[big.event]}, at ${amount(big)}.`;
  return `${first} ${why}${third}`;
}

function noticeArea() {
  const isNYC = state.system === "NYC subway", h = state.hazard;
  const areas = isNYC ? NYC_AREAS : CHI_AREAS, word = isNYC ? "boroughs" : "sides of Chicago";
  // describe 2022–25 unless it has too few days, then 2017–19
  const rows = p => areas.map(a => DATA.area.find(d => d.area === a && d.event === h && d.period === p)).filter(Boolean);
  let p = "2022–25", r = rows(p);
  if (!r.length || d3.min(r, d => d.n_days) < MIN_DAYS) { p = "2017–19"; r = rows(p); }
  const lo = d3.least(r, d => d.median_pct), hi = d3.greatest(r, d => d.median_pct);
  const spread = Math.max(1, Math.round(hi.median_pct - lo.median_pct));
  let s = `${capFirst(HAZ_LOWER[h])} in ${p}, on a typical day: the ${word} were within ${plural(spread, "point")} of each other, ` +
    `from ${areaText(lo.area)} at ${fmtPct(lo.median_pct, 0)} to ${areaText(hi.area)} at ${fmtPct(hi.median_pct, 0)}.`;
  if (p === "2017–19") s += " 2022–25 has too few days to compare.";
  const lost = r.map(d => d.lost_per_day);
  if (lost.every(v => v > 0)) {
    const top = d3.greatest(r, d => d.lost_per_day);
    s += ` ${capFirst(areaText(top.area))} accounts for ${Math.round(100 * top.lost_per_day / d3.sum(lost))}% of the riders lost.`;
  }
  // (the one-weather-station caveat is in the hint right below the chart)
  return (state.system === "Chicago bus" ? "The bus has no area data, so this shows the 'L'. " : "") + s;
}

function noticeDays() {
  const sys = state.system, h = state.hazard;
  const all = dayRows(), rows = all.filter(d => !isLeftOut(d));
  if (!rows.length) return "Every day here is left out; untick a box above to see them.";
  const removed = all.length - rows.length;
  const w = d3.least(rows, d => d.pct_change);
  let s = removed ? `The worst day shown was ${fmtWorst(w)}.`
                  : `The worst day was ${fmtWorst(w)}; a typical ${HAZ_DAY[h]} in ${w.period} was ${fmtPct(typicalShown(w.period))}.`;
  if (removed) {
    PERIODS.forEach(p => {
      const out = all.filter(d => d.period === p && isLeftOut(d)).length, left = rows.filter(d => d.period === p).length;
      if (!out) return;
      const before = fmtPct(H(sys, h, p).median_pct), after = fmtPct(typicalShown(p));
      s += left ? ` Leaving out ${plural(out, "flagged day")}, the typical ${p} day is ${after === before ? "still " + after : after + " instead of " + before}` +
                  ` (${plural(left, "day")} left${left < MIN_DAYS ? ", too few to say" : ""}).`
                : ` All ${plural(out, "day")} in ${p} are left out.`;
    });
    s += ` The "Changed since COVID?" verdict above uses all days.`;
  } else {
    // where a few extreme days pull the average 5+ points below the typical day, say so
    const gap = PERIODS.map(p => H(sys, h, p)).filter(r => r.n_days >= MIN_DAYS && r.median_pct - r.mean_pct >= 5);
    if (gap.length) {
      const g = d3.greatest(gap, r => r.median_pct - r.mean_pct);
      s += ` In ${g.period}, a few very bad days pull the average (${fmtPct(g.mean_pct)}) well below the typical day (${fmtPct(g.median_pct)}).`;
    }
  }
  const kinds = FLAG_KINDS.map(k => [k.label, rows.filter(k.test).length]).filter(([, n]) => n);
  if (kinds.length) s += ` Lighter bars: ${kinds.map(([l, n]) => `${n} ${l}`).join(", ")}.`;
  return s;
}

function drawNotices() {
  d3.select("#ovNotice").html(`<span>What to notice</span> ${noticeOverview()}`);
  d3.select("#areaNotice").html(`<span>What to notice</span> ${noticeArea()}`);
  d3.select("#daysNotice").html(`<span>What to notice</span> ${noticeDays()}`);
}

/* "How sure are we?" panel: every number behind the overview for the selected system (HTML table bound with D3) */
function drawSure() {
  d3.select("#sureSystem").text(SYS_LABEL[state.system]);
  const rows = HAZARDS.flatMap(h => PERIODS.map((p, i) => ({ h, p, first: i === 0, r: H(state.system, h, p), v: verdict(state.system, h) })));
  const cols = [
    { head: "Weather", f: d => d.first ? HAZ_SHORT[d.h] : "" },
    { head: "Period", f: d => d.p },
    { head: "Days", num: true, f: d => d.r.n_days },
    { head: "Episodes", num: true, f: d => d.r.n_episodes },
    { head: "Typical (median)", num: true, f: d => fmtPct(d.r.median_pct) },
    { head: "Average (mean)", num: true, f: d => fmtPct(d.r.mean_pct) },
    { head: "Worst day", num: true, f: d => fmtWorst(worstDay(state.system, d.h, d.p), false) },
    { head: "Range of the average", num: true, f: d => d.r.low != null ? `${fmtPct(d.r.low)} to ${fmtPct(d.r.high)}` : "none (under 8 episodes)" },
    { head: "Typical without calendar days", num: true, f: d => d.r.n_calendar ? `${fmtPct(d.r.median_no_cal)} (${d.r.n_no_cal} days)` : "same (none)" },
    { head: "Changed since COVID?", f: d => d.first ? d.v.label : "" },
  ];
  const table = d3.select("#sureTable").selectAll("table").data([null]).join("table");
  table.selectAll("thead").data([null]).join("thead").selectAll("tr").data([null]).join("tr")
    .selectAll("th").data(cols).join("th").attr("class", c => c.num ? "num" : null).text(c => c.head);
  table.selectAll("tbody").data([null]).join("tbody").selectAll("tr").data(rows).join("tr")
    .classed("group-start", d => d.first).classed("selected", d => d.h === state.hazard)
    .selectAll("td").data(d => cols.map(c => ({ c, d }))).join("td")
    .attr("class", ({ c, d }) => (c.num ? "num" : "") + (c.head.startsWith("Changed") && d.first ? " verdict " + d.v.cls : ""))
    .text(({ c, d }) => c.f(d));
}

const H = (sys, ev, per) => DATA.hazard.find(d => d.system === sys && d.event === ev && d.period === per);

/* Has this hazard's effect changed between 2017–19 and 2022–25?
   Ranges are the notebook's episode-based 95% ranges for the average day, kept only with 8+ episodes (Round 3). */
const MIN_EPISODES = 8;

/* Worst extreme day behind a result (from the day lists), e.g. "−81.4% (Mar 14, 2017; 7.6 in of snow)" */
const worstDay = (sys, h, p) => d3.least(DATA.days.filter(d => d.system === sys && d.event === h && d.period === p), d => d.pct_change);
/* Heavy-rain days that were really snowstorms (NOAA's rain total includes melted snow): warn in tooltips */
function snowstormNote(sys, h, p) {
  const n = DATA.days.filter(d => d.system === sys && d.event === h && d.period === p && d.flag && d.flag.startsWith("Snowstorm")).length;
  return n ? `<div class="tt-warn">${n} of these days were snowstorms: rain totals include melted snow</div>` : "";
}
function fmtWorst(w, withWeather = true) {
  if (!w) return "n/a";
  const parts = [d3.timeFormat("%b %-d, %Y")(new Date(w.date + "T12:00"))];
  if (withWeather) parts.push(w.weather.replace(/^(High|Low)/, s => s.toLowerCase()));
  if (withWeather && w.flag) parts.push(w.flag.split(";")[0].split(":")[0].replace(/ \(schools[^)]*\)/, "")
    .replace(/^(Day|Federal|Polar|Snowstorm)/, s => s.toLowerCase()));
  return `${fmtPct(w.pct_change)} (${parts.join("; ")})`;
}
function verdict(sys, h) {
  const a = H(sys, h, PERIODS[0]), b = H(sys, h, PERIODS[1]);
  if (Math.min(a.n_days, b.n_days) < MIN_DAYS) return { label: "Too few days", short: "Too few", cls: "few" };
  if (Math.min(a.n_episodes, b.n_episodes) < MIN_EPISODES || a.low == null || b.low == null)
    return { label: "Can't tell", short: "Can't tell", cls: "unsure" };
  if (a.low <= b.high && b.low <= a.high) return { label: "No clear change", short: "No change", cls: "same" };
  return b.high < a.low ? { label: "Lower after COVID", short: "Lower", cls: "changed" } : { label: "Higher after COVID", short: "Higher", cls: "changed" };
}

/* =====================================================================
   STORY 1 · Trend relative to 2019 (line chart)
   ===================================================================== */
function drawTrend() {
  const { svg, W, H: Ht } = svgFor("trendChart");
  const m = { t: 14, r: 104, b: 44, l: 52 };
  const parse = d3.timeParse("%Y-%m");
  const series = SYSTEMS.map(s => ({ system: s, values: DATA.trend.filter(d => d.system === s).map(d => ({ date: parse(d.month), v: d.index_2019 })) }));
  const x = d3.scaleTime().domain([parse("2017-01"), parse("2025-12")]).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, 120]).range([Ht - m.b, m.t]);

  // shaded bands: whole calendar years (first of the start month to the first of the month after the end),
  // clipped to the plotted range. 2020–21 belong to neither comparison period; CTA restated its 2025 counts.
  const end = x.domain()[1];
  const bands = [
    { a: parse("2020-01"), b: parse("2022-01"), label: "2020–21: not in either comparison period" },
    { a: parse("2025-01"), b: end, label: "2025: CTA counts restated" },
  ].map(d => ({ ...d, b: d.b > end ? end : d.b }));
  svg.append("g").selectAll("rect").data(bands).join("rect")
    .attr("x", d => x(d.a)).attr("width", d => x(d.b) - x(d.a)).attr("y", m.t).attr("height", Ht - m.b - m.t)
    .attr("fill", "#6f6981").attr("fill-opacity", 0.09);
  // two-line labels ("2020–21:" / "not in either comparison period") so they stay near their band
  svg.append("g").selectAll("text").data(bands).join("text").attr("class", "annot")
    .attr("y", m.t + 14).style("font-size", W < 600 ? "10px" : "11.5px")
    // narrow screens: years only
    .selectAll("tspan").data(d => (W < 600 ? [d.label.split(": ")[0]] : d.label.split(": ")).map((t, i, a) => ({ t: i < a.length - 1 ? t + ":" : t, x: x(d.a) + 6, i })))
    .join("tspan").attr("x", d => d.x).attr("dy", d => d.i ? "1.25em" : 0).text(d => d.t);

  svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(6).tickSize(-(W - m.l - m.r)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(d3.timeYear.every(W < 600 ? 2 : 1)).tickFormat(d3.timeFormat("%Y")));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6));
  svg.append("text").attr("class", "axis-title").attr("transform", "rotate(-90)").attr("x", -(m.t + (Ht - m.b)) / 2).attr("y", 14).attr("text-anchor", "middle").text("Index (2019 average = 100)");
  svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 6).attr("text-anchor", "middle").text("Month");
  svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(100)).attr("y2", y(100)).attr("stroke", "#6f6981").attr("stroke-dasharray", "4 4");

  const line = d3.line().x(d => x(d.date)).y(d => y(d.v)).curve(d3.curveMonotoneX);
  svg.append("g").selectAll("path").data(series).join("path")
    .attr("fill", "none").attr("stroke", d => SYS_COLOR[d.system]).attr("stroke-width", 2).attr("d", d => line(d.values));

  // direct end labels, nudged apart
  const ends = series.map(s => ({ system: s.system, v: s.values[s.values.length - 1].v, y: y(s.values[s.values.length - 1].v) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
  const endG = svg.append("g").selectAll("g").data(ends).join("g").attr("transform", d => `translate(${W - m.r + 8},${d.y})`);
  endG.append("circle").attr("r", 4).attr("fill", d => SYS_COLOR[d.system]);
  endG.append("text").attr("class", "val").attr("x", 8).attr("y", 4).text(d => SYS_LABEL[d.system].replace(" (rail)", ""));

  // hover crosshair
  const focus = svg.append("g").style("display", "none");
  focus.append("line").attr("y1", m.t).attr("y2", Ht - m.b).attr("stroke", "#6f6981").attr("stroke-opacity", 0.6);
  const dots = focus.selectAll("circle").data(series).join("circle").attr("r", 4).attr("fill", d => SYS_COLOR[d.system]).attr("stroke", css("--card")).attr("stroke-width", 2);
  const bis = d3.bisector(d => d.date).center;
  svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", W - m.l - m.r).attr("height", Ht - m.t - m.b).attr("fill", "transparent")
    .on("mousemove", ev => {
      const i = bis(series[0].values, x.invert(d3.pointer(ev)[0]));
      const dt = series[0].values[i].date;
      focus.style("display", null).select("line").attr("x1", x(dt)).attr("x2", x(dt));
      dots.attr("cx", x(dt)).attr("cy", d => y(d.values[i].v));
      showTip(ev, `<div class="tt-title">${d3.timeFormat("%B %Y")(dt)}</div>` +
        series.map(s => `<div class="tt-row"><span style="color:${SYS_COLOR[s.system]}">●</span> ${SYS_LABEL[s.system]}: <b>${Math.round(s.values[i].v)}</b></div>`).join("") +
        (dt.getFullYear() === 2025 ? `<div class="tt-warn">CTA counts restated in 2025: not comparable</div>` : ""));
    })
    .on("mouseleave", () => { focus.style("display", "none"); hideTip(); });

  legend("trendLegend", SYSTEMS.map(s => ({ label: SYS_LABEL[s], color: SYS_COLOR[s], cls: "line" })).concat([{ label: "2019 level (100)", color: "#6f6981", cls: "line" }]));
}

/* =====================================================================
   STORY 2 · Yearly weather toll vs. the gap to 2019 (horizontal bars)
   ===================================================================== */
function drawScale() {
  const { svg, W, H: Ht } = svgFor("scaleChart");
  const nyc25 = DATA.trend.filter(d => d.system === "NYC subway" && d.month.startsWith("2025"));
  const gap = 100 - d3.mean(nyc25, d => d.index_2019);
  const rows = HAZARDS.map(h => ({ label: HAZ_SHORT[h], v: H("NYC subway", h, "2022–25").pct_of_annual, kind: "weather", n: H("NYC subway", h, "2022–25").n_days }))
    .concat([{ label: "Still missing vs. 2019", v: gap, kind: "gap" }]);
  const m = { t: 8, r: 70, b: 44, l: W < 520 ? 130 : 160 };
  const y = d3.scaleBand().domain(rows.map(d => d.label)).range([m.t, Ht - m.b]).padding(0.32);
  const x = d3.scaleLinear().domain([0, 30]).range([m.l, W - m.r]);
  const barW = d => Math.max(4, x(d.v) - x(0));   // weather bars are tiny on this scale: keep them visible

  svg.append("g").attr("class", "grid").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(6).tickSize(-(Ht - m.b - m.t)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(W < 600 ? 3 : 6).tickFormat(v => v + "%"));
  svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 6).attr("text-anchor", "middle").text("% of annual weekday ridership");
  svg.append("line").attr("x1", m.l - 150).attr("x2", W - m.r).attr("y1", y(rows[4].label) - y.step() * y.padding() / 1.2).attr("y2", y(rows[4].label) - y.step() * y.padding() / 1.2).attr("stroke", css("--border")).attr("stroke-dasharray", "3 3");

  svg.append("g").selectAll("text").data(rows).join("text").attr("class", "row-label")
    .attr("x", m.l - 10).attr("y", d => y(d.label) + y.bandwidth() / 2 + 4).attr("text-anchor", "end").text(d => d.label);
  svg.append("g").selectAll("rect").data(rows).join("rect")
    .attr("x", x(0)).attr("y", d => y(d.label)).attr("height", y.bandwidth())
    .attr("width", d => barW(d)).attr("rx", 3)
    .attr("fill", d => d.kind === "gap" ? css("--coral") : SYS_COLOR["NYC subway"])
    .on("mousemove", (ev, d) => showTip(ev, d.kind === "gap"
      ? `<div class="tt-title">Riders still missing vs. 2019</div><div class="tt-row">NYC subway averaged ${(100 - d.v).toFixed(0)}% of its 2019 weekday level in 2025, so about <b>${d.v.toFixed(0)}%</b> of riders are still missing.</div>`
      : `<div class="tt-title">${d.label}, NYC subway, 2022–25</div><div class="tt-row">Riders lost in an average year: <b>${fmtShare(d.v)}</b> of annual ridership</div><div class="tt-row">Based on ${d.n} extreme weekdays</div>`))
    .on("mouseleave", hideTip);
  svg.append("g").selectAll("text.v").data(rows).join("text").attr("class", "val")
    .attr("x", d => x(0) + barW(d) + 8).attr("y", d => y(d.label) + y.bandwidth() / 2 + 4)
    .text(d => d.kind === "gap" ? d.v.toFixed(0) + "%" : fmtShare(d.v));

  // the point of the chart in one number: how many times the largest weather share fits in the gap
  const maxWeather = d3.max(rows.filter(d => d.kind === "weather"), d => d.v);
  const times = Math.round(gap / maxWeather / 10) * 10;
  const g = rows.find(d => d.kind === "gap");
  svg.append("text").attr("class", "ratio").attr("x", x(g.v) - 10).attr("y", y(g.label) + y.bandwidth() / 2 + 4)
    .attr("text-anchor", "end").text(W < 600 ? `≈ ${times}×` : `about ${times}× the largest weather share`);

  legend("scaleLegend", [{ label: "Lost to weather in an average year (2022–25)", color: SYS_COLOR["NYC subway"], cls: "box" }, { label: "Gap to 2019 ridership (2025)", color: css("--coral"), cls: "box" }]);
}

/* =====================================================================
   STORY 3 · Typical extreme day, by hazard and system (dot plot)
   ===================================================================== */
function drawDayDots() {
  const { svg, W, H: Ht } = svgFor("dayChart");
  const m = { t: 10, r: 24, b: 44, l: W < 520 ? 120 : 150 };
  const rows = [];
  HAZARDS.forEach(h => SYSTEMS.forEach(s => { const r = H(s, h, "2022–25"); rows.push({ h, s, v: r.median_pct, n: r.n_days, dpy: r.days_per_year }); }));
  const y0 = d3.scaleBand().domain(HAZARDS).range([m.t, Ht - m.b]).paddingInner(0.18);
  const y1 = d3.scaleBand().domain(SYSTEMS).range([0, y0.bandwidth()]).padding(0.2);
  const x = d3.scaleLinear().domain([-35, 5]).range([m.l, W - m.r]);

  svg.append("g").selectAll("rect").data(HAZARDS).join("rect").attr("x", m.l).attr("width", W - m.l - m.r)
    .attr("y", d => y0(d)).attr("height", y0.bandwidth()).attr("fill", (d, i) => i % 2 ? "transparent" : "#f8f7fb");
  svg.append("g").attr("class", "grid").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(W < 600 ? 4 : 8).tickSize(-(Ht - m.b - m.t)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(W < 600 ? 4 : 8).tickFormat(tickFmt("pct")));
  svg.append("line").attr("class", "zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t).attr("y2", Ht - m.b);
  svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 6).attr("text-anchor", "middle").text(W < 600 ? "Median % change (fewer riders ←)" : "Median % change vs. a normal weekday (fewer riders ←)");
  svg.append("g").selectAll("text").data(HAZARDS).join("text").attr("class", "row-label")
    .attr("x", m.l - 12).attr("y", d => y0(d) + y0.bandwidth() / 2 + 4).attr("text-anchor", "end").text(d => HAZ_SHORT[d]);

  const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", d => `translate(0,${y0(d.h) + y1(d.s) + y1.bandwidth() / 2})`);
  g.append("line").attr("x1", x(0)).attr("x2", d => x(d.v)).attr("stroke", d => SYS_COLOR[d.s]).attr("stroke-opacity", 0.45).attr("stroke-width", 2);
  // each dot opens the explorer below on that system and weather type (click, or Tab + Enter)
  g.append("circle").attr("class", "story-dot").attr("cx", d => x(d.v)).attr("r", 6)
    .attr("fill", d => d.n < MIN_DAYS ? css("--card") : SYS_COLOR[d.s]).attr("stroke", d => SYS_COLOR[d.s]).attr("stroke-width", 2)
    .attr("tabindex", 0).attr("role", "button")
    .attr("aria-label", d => `${SYS_LABEL[d.s]}, ${HAZ_LOWER[d.h]}: typical day ${fmtPct(d.v)} in 2022–25${d.n < MIN_DAYS ? ", too few days to say" : ""}. Open in the explorer.`)
    .on("mousemove", (ev, d) => showTip(ev, `<div class="tt-title">${HAZ_SHORT[d.h]} · ${SYS_LABEL[d.s]}</div><div class="tt-row">Typical day, 2022–25: <b>${fmtPct(d.v)}</b> vs. a normal weekday</div><div class="tt-row">${d.n} days · about ${d.dpy.toFixed(1)} a year</div>${d.n < MIN_DAYS ? '<div class="tt-warn">Too few days to say</div>' : ""}<div class="tt-row tt-action">Click to explore this below</div>`))
    .on("mouseleave", hideTip)
    .on("click", (ev, d) => { hideTip(); openInExplorer(d.s, d.h, false); })
    .on("keydown", (ev, d) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openInExplorer(d.s, d.h, true); } });
  g.append("text").attr("class", "val").style("font-size", "11px")
    .attr("x", d => d.v < -3 ? x(d.v) - 10 : x(Math.max(d.v, 0)) + 10).attr("y", 4).attr("text-anchor", d => d.v < -3 ? "end" : "start")
    .text(d => fmtPct(d.v) + (d.n < MIN_DAYS ? ` (${d.n} days)` : ""));

  legend("dayLegend", SYSTEMS.map(s => ({ label: SYS_LABEL[s], color: SYS_COLOR[s] })).concat([{ label: "Fewer than 5 days: too few to say", color: "#4a4458", cls: "hollow" }]));
}

/* =====================================================================
   EXPLORE · controls
   ===================================================================== */
function initControls() {
  d3.selectAll("#presetSeg button").on("click", function () { const p = this.dataset.preset; Object.assign(state, PRESETS[p], { preset: p }); renderExplore(); });
  d3.selectAll("#systemSeg button").on("click", function () { state.system = this.dataset.system; state.preset = null; renderExplore(); });
  d3.selectAll("#measureSeg button").on("click", function () { state.measure = this.dataset.m; state.preset = null; renderExplore(); });
  d3.selectAll("#areaSeg button").on("click", function () { state.areaMeasure = this.dataset.am; drawArea(); syncControls(); });
}
function syncControls() {
  d3.selectAll("#presetSeg button").classed("active", function () { return this.dataset.preset === state.preset; });
  d3.selectAll("#systemSeg button").classed("active", function () { return this.dataset.system === state.system; });
  d3.selectAll("#measureSeg button").classed("active", function () { return this.dataset.m === state.measure; });
  d3.selectAll("#areaSeg button").classed("active", function () { return this.dataset.am === state.areaMeasure; });
}

/* value plotted in the overview for the selected measure (typical day, riders lost per year, or share of the year) */
function overviewValue(r) {
  return { v: state.measure === "median" ? r.median_pct : r[state.measure], n: r.n_days };
}

/* =====================================================================
   EXPLORE · hazard overview (dumbbell)
   ===================================================================== */
function drawOverview() {
  const { svg, W, H: Ht } = svgFor("overviewChart");
  const M = MEASURES[state.measure], f = fmtBy(M.kind);
  d3.select("#overviewTitle").text(`Each weather type, 2017–19 vs. 2022–25: ${SYS_LABEL[state.system]}`);
  d3.select("#overviewSub").text(M.sub);
  d3.select("#shareNote").text(state.measure === "pct_of_annual" ? " Share is comparable across systems; rider counts are not (the NYC subway is far larger)." : "");

  const rows = HAZARDS.map(h => {
    const pts = PERIODS.map(p => { const r = H(state.system, h, p); return Object.assign({ h, p, r }, overviewValue(r)); });
    return { h, pts };
  });
  const all = rows.flatMap(r => r.pts.map(p => p.v)).filter(v => v != null);
  let lo = Math.min(0, d3.min(all)), hi = Math.max(0, d3.max(all));
  const padv = (hi - lo) * 0.08 || 1; lo -= padv; hi += padv;
  const narrow = W < 520;
  const m = { t: 24, r: narrow ? 84 : 128, b: 46, l: narrow ? 104 : 130 };
  const y = d3.scaleBand().domain(HAZARDS).range([m.t, Ht - m.b]).padding(0.12);
  const x = d3.scaleLinear().domain([lo, hi]).nice().range([m.l, W - m.r]);

  // each row is a button: click it, or Tab to it and press Enter or Space
  const pick = (d, keepFocus) => { state.hazard = d; renderExplore(); if (keepFocus) focusRow(d); };
  const rowName = h => {
    const [a, b] = PERIODS.map(p => H(state.system, h, p));
    return `${HAZ_SHORT[h]}: typical day ${fmtPct(a.median_pct)} in 2017–19 and ${fmtPct(b.median_pct)} in 2022–25 vs. a normal weekday; ` +
      `changed since COVID: ${verdict(state.system, h).label}. Select to see it by area and day by day.`;
  };
  svg.append("g").selectAll("rect").data(HAZARDS).join("rect").attr("class", d => "row-hit" + (d === state.hazard ? " selected" : ""))
    .attr("x", 4).attr("width", W - 8).attr("y", d => y(d)).attr("height", y.bandwidth()).attr("rx", 8)
    .attr("data-h", d => d).attr("tabindex", 0).attr("role", "button")
    .attr("aria-pressed", d => d === state.hazard).attr("aria-label", rowName)
    .on("click", (ev, d) => pick(d, false))
    .on("keydown", (ev, d) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); pick(d, true); } });
  svg.append("g").attr("class", "grid").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 2 : 6).tickSize(-(Ht - m.b - m.t)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 2 : 6).tickFormat(tickFmt(M.kind)));
  svg.append("line").attr("class", "zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t).attr("y2", Ht - m.b);
  svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 6).attr("text-anchor", "middle").text(M.axis);

  const row = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", d => `translate(0,${y(d.h)})`).style("pointer-events", "none");
  row.append("text").attr("class", "row-label").attr("x", m.l - 12).attr("y", y.bandwidth() / 2 - 2).attr("text-anchor", "end").text(d => HAZ_SHORT[d.h]);
  row.append("text").attr("class", "row-sub").attr("x", m.l - 12).attr("y", y.bandwidth() / 2 + 14).attr("text-anchor", "end")
    .text(d => `n = ${d.pts[0].n} → ${d.pts[1].n} days`);
  row.append("text").attr("class", "row-sub").attr("x", W - m.r + 12).attr("y", y.bandwidth() / 2 - 2)
    .text(d => `${d.pts[0].r.days_per_year.toFixed(1)} → ${d.pts[1].r.days_per_year.toFixed(1)} /yr`);
  // right-hand column: has the typical day changed since COVID? (see verdict())
  svg.append("text").attr("class", "row-sub col-head").attr("x", W - m.r + 12).attr("y", m.t - 8).text(narrow ? "Changed?" : "Changed since COVID?");
  row.append("text").attr("class", d => "row-verdict " + verdict(state.system, d.h).cls).attr("x", W - m.r + 12).attr("y", y.bandwidth() / 2 + 14)
    .text(d => narrow ? verdict(state.system, d.h).short : verdict(state.system, d.h).label);
  const yy = { "2017–19": y.bandwidth() * 0.36, "2022–25": y.bandwidth() * 0.64 };
  row.append("line").attr("x1", d => x(d.pts[0].v)).attr("x2", d => x(d.pts[1].v)).attr("y1", yy["2017–19"]).attr("y2", yy["2022–25"]).attr("stroke", "#9a94a8").attr("stroke-width", 1.5).attr("stroke-dasharray", "2 3");

  const pt = svg.append("g").selectAll("g").data(rows.flatMap(r => r.pts)).join("g").attr("transform", d => `translate(0,${y(d.h) + yy[d.p]})`);
  pt.append("circle").attr("cx", d => x(d.v)).attr("r", 7)
    .attr("fill", d => d.n < MIN_DAYS ? css("--card") : PER_COLOR[d.p]).attr("stroke", d => PER_COLOR[d.p]).attr("stroke-width", 2.5).style("cursor", "pointer")
    .on("click", (ev, d) => { state.hazard = d.h; renderExplore(); })
    .on("mousemove", (ev, d) => showTip(ev,
      `<div class="tt-title">${HAZ_SHORT[d.h]} · ${SYS_LABEL[state.system]} · ${d.p}</div>` +
      `<div class="tt-row">${M.label[0].toUpperCase() + M.label.slice(1)}: <b>${f(d.v)}</b></div>` +
      (M.kind === "pct" ? "" : `<div class="tt-row">Typical day: ${fmtPct(d.r.median_pct)} vs. a normal weekday</div>`) +
      `<div class="tt-row">Average day: ${fmtPct(d.r.mean_pct)}` +
        (d.r.low != null ? `; range ${fmtPct(d.r.low)} to ${fmtPct(d.r.high)}</div>` : "</div>") +
      `<div class="tt-row">Worst day: ${fmtWorst(worstDay(state.system, d.h, d.p))}</div>` +
      snowstormNote(state.system, d.h, d.p) +
      `<div class="tt-row">${d.n} extreme weekdays · ${d.r.n_episodes} separate episodes · ${d.r.days_per_year.toFixed(1)} a year</div>` +
      (d.r.n_calendar ? `<div class="tt-row">Without the ${d.r.n_calendar} calendar day${d.r.n_calendar > 1 ? "s" : ""}: typical ${fmtPct(d.r.median_no_cal)}</div>` : "") +
      (M.kind === "share" ? `<div class="tt-row">≈ ${fmtRiders(d.r.lost_per_year)} riders lost per year</div>` : "") +
      (M.kind !== "pct" ? `<div class="tt-row">Riders lost on an average extreme day: ${fmtRiders(d.r.lost_per_day)}</div>` : "") +
      (d.n < MIN_DAYS ? `<div class="tt-warn">Fewer than 5 days: too few days to say</div>`
        : d.r.low == null ? `<div class="tt-warn">No range: fewer than 8 separate episodes</div>` : "")))
    .on("mouseleave", hideTip);
  // value labels: 2017–19 to the left of its dot, 2022–25 to the right, unless that would run into the
  // row labels (then above the dot) or into the right-hand column (then to the left of the dot)
  const LABEL_W = 52;
  const placeLeft = d => d.p === "2017–19" ? x(d.v) - LABEL_W > m.l : x(d.v) + LABEL_W > W - m.r;
  const placeAbove = d => d.p === "2017–19" && !placeLeft(d);
  pt.append("text").attr("class", "val").style("font-size", "11px").style("pointer-events", "none")
    .attr("x", d => x(d.v) + (placeLeft(d) ? -11 : 11))
    .attr("y", d => placeAbove(d) ? -9 : 4)
    .attr("text-anchor", d => placeLeft(d) ? "end" : "start")
    .text(d => f(d.v));

  legend("overviewLegend", [
    { label: "2017–19", color: PER_COLOR["2017–19"] }, { label: "2022–25", color: PER_COLOR["2022–25"] },
    { label: "Fewer than 5 days", color: "#4a4458", cls: "hollow" }]);
}

/* =====================================================================
   EXPLORE · by area (grouped horizontal bars)
   ===================================================================== */
function drawArea() {
  const { svg, W, H: Ht } = svgFor("areaChart");
  const isNYC = state.system === "NYC subway";
  const areas = isNYC ? NYC_AREAS : CHI_AREAS;
  const am = state.areaMeasure, kind = am === "median_pct" ? "pct" : "riders", f = fmtBy(kind);
  d3.select("#areaTitle").text(`${HAZ_SHORT[state.hazard]} by ${isNYC ? "NYC borough" : "Chicago side ('L' stations)"}`);
  d3.select("#areaSub").text(am === "median_pct" ? "Typical (median) % change vs. a normal weekday" : "Riders lost on an average extreme weekday");
  d3.select("#areaNote").html((state.system === "Chicago bus" ? "Bus has no area data, so this shows the 'L'. " : "") + "Hatched = fewer than 5 days. One weather station per city for heat, cold and snow, so areas look alike partly by design. " +
    "Heavy rain is judged per area, from its stations' nearest weather stations, so its day counts can differ from the whole system's.");

  const data = areas.flatMap(a => PERIODS.map(p => {
    const r = DATA.area.find(d => d.area === a && d.event === state.hazard && d.period === p);
    return { a, p, v: r ? r[am] : null, n: r ? r.n_days : 0, pct: r ? r.median_pct : null, avg: r ? r.mean_pct : null, lost: r ? r.lost_per_day : null };
  }));
  const vals = data.map(d => d.v).filter(v => v != null);
  const m = { t: 6, r: 62, b: 46, l: 104 };
  const y0 = d3.scaleBand().domain(areas).range([m.t, Ht - m.b]).paddingInner(0.25);
  const y1 = d3.scaleBand().domain(PERIODS).range([0, y0.bandwidth()]).padding(0.08);
  const ext0 = [Math.min(0, d3.min(vals)), Math.max(0, d3.max(vals))], room = (ext0[1] - ext0[0]) * 0.16;
  const ext = [ext0[0] < 0 ? ext0[0] - room : 0, ext0[1] > 0 ? ext0[1] + room : 0];   // space for value labels at both ends
  const x = d3.scaleLinear().domain(ext).nice().range([m.l, W - m.r]);
  PERIODS.forEach((p, i) => hatch(svg, "hatch" + i, PER_COLOR[p]));

  svg.append("g").attr("class", "grid").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(W < 600 ? 3 : 5).tickSize(-(Ht - m.b - m.t)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(W < 600 ? 3 : 5).tickFormat(tickFmt(kind)));
  svg.append("line").attr("class", "zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t).attr("y2", Ht - m.b);
  svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 6).attr("text-anchor", "middle")
    .text(kind === "pct" ? "% change vs. a normal weekday" : "Riders lost per extreme weekday (negative = more riders than normal)");
  svg.append("g").selectAll("text").data(areas).join("text").attr("class", "row-label")
    .attr("x", m.l - 10).attr("y", d => y0(d) + y0.bandwidth() / 2 + 4).attr("text-anchor", "end").text(d => d);

  const bars = svg.append("g").selectAll("rect").data(data.filter(d => d.v != null)).join("rect")
    .attr("y", d => y0(d.a) + y1(d.p)).attr("height", y1.bandwidth())
    .attr("x", d => x(Math.min(0, d.v))).attr("rx", 2)
    .attr("fill", d => d.n < MIN_DAYS ? `url(#hatch${PERIODS.indexOf(d.p)})` : PER_COLOR[d.p])
    .attr("stroke", d => d.n < MIN_DAYS ? PER_COLOR[d.p] : "none")
    .on("mousemove", (ev, d) => showTip(ev, `<div class="tt-title">${d.a} · ${HAZ_SHORT[state.hazard]} · ${d.p}</div><div class="tt-row">Typical day: <b>${fmtPct(d.pct)}</b> · average day: ${fmtPct(d.avg)}</div><div class="tt-row">Riders lost on an average extreme weekday: <b>${fmtRiders(d.lost)}</b></div><div class="tt-row">${d.n} extreme weekdays</div>${d.n < MIN_DAYS ? '<div class="tt-warn">Fewer than 5 days: too few to say</div>' : ""}`))
    .on("mouseleave", hideTip);
  bars.attr("width", d => Math.max(1, Math.abs(x(d.v) - x(0))));
  svg.append("g").selectAll("text.v").data(data.filter(d => d.v != null)).join("text").attr("class", "val").style("font-size", "10.5px")
    .attr("y", d => y0(d.a) + y1(d.p) + y1.bandwidth() / 2 + 4)
    .attr("x", d => d.v < 0 ? x(d.v) - 5 : x(d.v) + 5).attr("text-anchor", d => d.v < 0 ? "end" : "start")
    .text(d => f(d.v));

  legend("areaLegend", [{ label: "2017–19", color: PER_COLOR["2017–19"], cls: "box" }, { label: "2022–25", color: PER_COLOR["2022–25"], cls: "box" }]);
}

/* =====================================================================
   EXPLORE · day by day (bars + table)
   ===================================================================== */
/* flagged days the reader can leave out of the day-by-day view (robustness check, task T11) */
const FLAG_KINDS = [
  { key: "cal", label: "next to a holiday or school break", box: "days next to a holiday or school break",
    test: d => !!d.flag && d.flag.split("; ").some(f => /^(Day |Federal|NYC public)/.test(f)) },
  { key: "closure", label: "closure days", box: "closure days", test: d => !!d.flag && d.flag.startsWith("Polar") },
  { key: "storm", label: "snowstorms counted as rain", box: "snowstorms counted as rain", test: d => !!d.flag && d.flag.startsWith("Snowstorm") },
];
const dayRows = () => DATA.days.filter(d => d.system === state.system && d.event === state.hazard);
// typical day for a period from the days shown: the notebook's own value when nothing, or only calendar days, is left out
function typicalShown(p) {
  const all = dayRows().filter(d => d.period === p), shown = all.filter(d => !isLeftOut(d)), r = H(state.system, state.hazard, p);
  if (shown.length === all.length) return r.median_pct;
  const onlyCal = all.filter(d => isLeftOut(d)).every(d => FLAG_KINDS[0].test(d)) && state.leaveOut.length === 1 && state.leaveOut[0] === "cal";
  return onlyCal ? r.median_no_cal : d3.median(shown, d => d.pct_change);
}
const isLeftOut = d => FLAG_KINDS.some(k => state.leaveOut.includes(k.key) && k.test(d));

function drawLeaveOut() {
  const all = dayRows();
  const kinds = FLAG_KINDS.map(k => ({ ...k, n: all.filter(k.test).length })).filter(k => k.n);
  const box = d3.select("#leaveOut").style("display", kinds.length ? null : "none");
  box.selectAll("span.lo-title").data([null]).join("span").attr("class", "lo-title").text("Leave out:");
  const lab = box.selectAll("label").data(kinds, k => k.key).join(enter => {
    const l = enter.append("label");
    l.append("input").attr("type", "checkbox").on("change", function (ev, k) {
      state.leaveOut = this.checked ? [...state.leaveOut, k.key] : state.leaveOut.filter(x => x !== k.key);
      drawDays(); drawNotices();
    });
    l.append("span");
    return l;
  });
  lab.select("input").property("checked", k => state.leaveOut.includes(k.key));
  lab.select("span").text(k => `${k.box} (${k.n})`);
}

function drawDays() {
  drawLeaveOut();
  const all = dayRows(), rows = all.filter(d => !isLeftOut(d));
  const tableEl = d3.select("#daysTable");
  d3.select("#daysTitle").text(`Day by day: ${HAZ_SHORT[state.hazard]}, ${SYS_LABEL[state.system]}`);
  d3.select("#daysSub").text(`Each extreme weekday behind the result, % change vs. a normal weekday · ` +
    (rows.length < all.length ? `showing ${rows.length} of ${all.length} days` : `${all.length} days`));
  const { svg, W, H: Ht } = svgFor("daysChart");
  if (!rows.length) {
    svg.append("text").attr("class", "annot").attr("x", W / 2).attr("y", Ht / 2).attr("text-anchor", "middle").text("Every day here is left out. Untick a box above.");
    tableEl.html(""); return;
  }
  const m = { t: 22, r: 16, b: 74, l: 64 };
  const x = d3.scaleBand().domain(rows.map(d => d.date)).range([m.l, W - m.r]).padding(0.25);
  const lo = Math.min(0, d3.min(rows, d => d.pct_change)), hi = Math.max(0, d3.max(rows, d => d.pct_change));
  const y = d3.scaleLinear().domain([lo - (hi - lo) * 0.06, hi + (hi - lo) * 0.06]).nice().range([Ht - m.b, m.t]);
  const fmtDate = d3.timeFormat("%b %-d, %Y"), asDate = s => new Date(s + "T12:00");
  svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(tickFmt("pct")));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${y(0)})`).call(d3.axisBottom(x).tickFormat("").tickSize(0));
  // date labels: thin them out so they never overlap (about one per 30 px)
  const step = Math.max(1, Math.ceil(rows.length / Math.max(1, Math.floor((W - m.l - m.r) / 30))));
  svg.append("g").selectAll("text").data(rows.filter((d, i) => i % step === 0)).join("text").attr("class", "annot").style("font-size", "10.5px")
    .attr("transform", d => `translate(${x(d.date) + x.bandwidth() / 2},${Ht - m.b + 12}) rotate(-35)`).attr("text-anchor", "end")
    .text(d => fmtDate(asDate(d.date)));
  svg.append("text").attr("class", "axis-title").attr("transform", "rotate(-90)").attr("x", -(m.t + Ht - m.b) / 2).attr("y", 14).attr("text-anchor", "middle").text("% change vs. normal weekday");
  svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 4).attr("text-anchor", "middle").text("Date (extreme weekday)");
  svg.append("g").selectAll("rect").data(rows).join("rect")
    .attr("x", d => x(d.date)).attr("width", x.bandwidth()).attr("rx", 2)
    .attr("y", d => y(Math.max(0, d.pct_change))).attr("height", d => Math.max(1, Math.abs(y(d.pct_change) - y(0))))
    .attr("fill", d => PER_COLOR[d.period]).attr("fill-opacity", d => d.flag ? 0.45 : 1)
    .attr("stroke", d => d.flag ? PER_COLOR[d.period] : "none")
    .on("mousemove", (ev, d) => showTip(ev, `<div class="tt-title">${d3.timeFormat("%A, %B %-d, %Y")(asDate(d.date))}</div>` +
      `<div class="tt-row"><b>${fmtPct(d.pct_change)}</b> vs. a normal weekday</div>` +
      `<div class="tt-row">${d3.format(",")(d.ridership)} riders; a normal weekday had ${d3.format(",")(d.baseline)}</div>` +
      `<div class="tt-row">${d.weather}</div>` + (d.flag ? `<div class="tt-warn">${d.flag}</div>` : "")))
    .on("mouseleave", hideTip);
  if (x.bandwidth() > 26) svg.append("g").selectAll("text.v").data(rows).join("text").attr("class", "val").style("font-size", "10.5px")
    .attr("x", d => x(d.date) + x.bandwidth() / 2).attr("text-anchor", "middle")
    .attr("y", d => d.pct_change < 0 ? y(d.pct_change) + 13 : y(d.pct_change) - 4)
    .text(d => (d.pct_change < 0 ? MINUS : "+") + Math.abs(d.pct_change).toFixed(Math.abs(d.pct_change) < 1 ? 1 : 0));

  legend("daysLegend", [{ label: "2017–19", color: PER_COLOR["2017–19"], cls: "box" }, { label: "2022–25", color: PER_COLOR["2022–25"], cls: "box" }]
    .concat(rows.some(d => d.flag) ? [{ label: "Flagged day: calendar, closure or snowstorm (lighter; hover for why)", color: "#8f87a6", cls: "box" }] : []));

  // summary per period, from the days shown (the notebook's typical day when nothing is left out)
  const per = PERIODS.map(p => {
    const r = rows.filter(d => d.period === p), out = all.filter(d => d.period === p).length - r.length;
    return { p, n: r.length, out, med: typicalShown(p), worst: d3.min(r, d => d.pct_change) };
  });
  const note = r => [r.out ? `${r.out} left out` : "", r.n && r.n < MIN_DAYS ? "Too few days to say" : ""].filter(Boolean).join("; ");
  tableEl.html(`<table><thead><tr><th>Period</th><th class="num">Days</th><th class="num">Typical day (median)</th><th class="num">Worst day</th><th>Note</th></tr></thead><tbody>${per.map(r =>
    `<tr><td>${r.p}</td><td class="num">${r.n}</td><td class="num">${r.n ? fmtPct(r.med) : "–"}</td><td class="num">${r.n ? fmtPct(r.worst) : "–"}</td><td>${note(r)}</td></tr>`).join("")}</tbody></table>`);
}

/* =====================================================================
   CHICAGO COMMUTE · plain-language cards (HTML bound with D3) + rule
   ===================================================================== */
function drawCommute() {
  const DEF = { "Extreme heat": "Daily high 93°F or hotter", "Extreme cold": "Daily low −1°F or colder", "Snow ≥2 in": "2 inches of snow or more", "Heavy rain ≥1 in": "1 inch of rain or more" };
  const cards = HAZARDS.map(h => {
    const r = H("Chicago rail", h, "2022–25");
    const worst = d3.least(DATA.days.filter(d => d.system === "Chicago rail" && d.event === h && d.period === "2022–25"), d => d.pct_change);
    return { h, v: r.median_pct, dpy: r.days_per_year, n: r.n_days, worst };
  });
  // "Worst: −19% (Jul 5, 2022, day after July 4)": date always, reason when it's a calendar or closure day
  const worstText = w => `Worst: ${fmtPct(w.pct_change, 0)} (${d3.timeFormat("%b %-d, %Y")(new Date(w.date + "T12:00"))}` +
    (w.flag ? `, ${w.flag.split(";")[0].split(" (")[0].replace(/^(Day|Federal|Polar)/, s => s.toLowerCase())}` : "") + ")";
  const biggest = d3.least(cards, d => d.v).h;
  const words = v => Math.abs(v) < 0.5 ? "about the same as normal" : `${Math.abs(v).toFixed(0)}% ${v < 0 ? "fewer" : "more"} riders than normal`;
  d3.select("#hazardCards").selectAll(".hcard").data(cards).join("div").attr("class", d => "hcard" + (d.h === biggest ? " big" : ""))
    .html(d => `<p class="h-name">${HAZ_SHORT[d.h]}</p><p class="h-def">${DEF[d.h]}</p>
      <p class="h-num">${Math.abs(d.v) < 0.5 ? "≈ 0%" : fmtPct(d.v, 0)}</p>
      <p class="h-text">Typical day: ${words(d.v)}.${d.worst ? `<br>${worstText(d.worst)}.` : ""}</p>
      <p class="h-freq">About <b>${d.dpy < 2.5 ? Math.round(d.dpy) : d.dpy.toFixed(0)}</b> weekdays a year</p>`);
  const c = cards.find(d => d.h === biggest);
  d3.select("#ruleText").html(`Forecast low of −1°F or colder (about ${Math.round(c.dpy)} weekdays a year)? Have a backup plan. Otherwise, ride.`);
}

/* =====================================================================
   CHICAGO COMMUTE · bus minus rail (diverging bars)
   ===================================================================== */
function drawBusRail() {
  const { svg, W, H: Ht } = svgFor("brChart");
  const m = { t: 22, r: 66, b: 46, l: W < 520 ? 110 : 130 };
  const y0 = d3.scaleBand().domain(HAZARDS).range([m.t, Ht - m.b]).paddingInner(0.25);
  const y1 = d3.scaleBand().domain(PERIODS).range([0, y0.bandwidth()]).padding(0.1);
  const x = d3.scaleLinear().domain([-9, 6]).range([m.l, W - m.r]);
  svg.append("g").attr("class", "grid").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(6).tickSize(-(Ht - m.b - m.t)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(W < 600 ? 4 : 6).tickFormat(v => (v < 0 ? MINUS : v > 0 ? "+" : "") + Math.abs(v)));
  svg.append("line").attr("class", "zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t).attr("y2", Ht - m.b);
  svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 6).attr("text-anchor", "middle").text(W < 600 ? "← bus fell more · points · 'L' fell more →" : "← bus dropped more   ·   percentage points   ·   'L' dropped more →");
  svg.append("g").selectAll("text").data(HAZARDS).join("text").attr("class", "row-label").attr("x", m.l - 10).attr("y", d => y0(d) + y0.bandwidth() / 2 + 4).attr("text-anchor", "end").text(d => HAZ_SHORT[d]);
  const g = svg.append("g").selectAll("g").data(DATA.br).join("g").attr("transform", d => `translate(0,${y0(d.event) + y1(d.period)})`);
  g.append("rect").attr("x", d => x(Math.min(0, d.mean_diff))).attr("width", d => Math.abs(x(d.mean_diff) - x(0))).attr("height", y1.bandwidth()).attr("rx", 2)
    .attr("fill", d => PER_COLOR[d.period]).attr("fill-opacity", d => d.low == null ? 0.35 : 1).attr("stroke", d => PER_COLOR[d.period])
    .on("mousemove", (ev, d) => showTip(ev, `<div class="tt-title">${HAZ_SHORT[d.event]} · ${d.period}</div><div class="tt-row">Bus minus 'L', average: <b>${fmtPts(d.mean_diff)}</b></div><div class="tt-row">Typical day (median): ${fmtPts(d.median_diff)}</div><div class="tt-row">${d.n_days} shared days · ${d.n_episodes} episodes</div>${d.low != null ? `<div class="tt-row">Range: ${fmtPts(d.low)} to ${fmtPts(d.high)}</div>` : '<div class="tt-warn">No range: fewer than 8 separate episodes</div>'}`))
    .on("mouseleave", hideTip);
  g.filter(d => d.low != null).append("line").attr("x1", d => x(d.low)).attr("x2", d => x(d.high)).attr("y1", y1.bandwidth() / 2).attr("y2", y1.bandwidth() / 2).attr("stroke", "#1c1827").attr("stroke-width", 1.6);
  // values in their own column at the right, so they never sit on a bar or a range line
  svg.append("text").attr("class", "row-sub col-head").attr("x", W - m.r + 14).attr("y", m.t - 8).text("Average");
  g.append("text").attr("class", "val").style("font-size", "11px").attr("y", y1.bandwidth() / 2 + 4)
    .attr("x", W - m.r + 14).attr("fill", d => PER_COLOR[d.period]).style("fill", d => PER_COLOR[d.period])
    .text(d => (d.mean_diff < 0 ? MINUS : "+") + Math.abs(d.mean_diff).toFixed(1));
  legend("brLegend", [{ label: "2017–19", color: PER_COLOR["2017–19"], cls: "box" }, { label: "2022–25", color: PER_COLOR["2022–25"], cls: "box" },
    { label: "Dark line: range (8+ episodes)", color: "#1c1827", cls: "line" }, { label: "Faded: no range", color: "#8f87a6", cls: "box" }]);
}
