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
  median:        { label: "typical day (median % change)", axis: "% change vs. a normal weekday", kind: "pct" },
  mean:          { label: "average day (mean % change)",   axis: "% change vs. a normal weekday", kind: "pct" },
  lost_per_year: { label: "riders lost per year",          axis: "Riders lost per year (fewer riders than normal weekdays)", kind: "riders" },
  pct_of_annual: { label: "share of annual ridership lost", axis: "% of annual ridership lost", kind: "share" },
};

const state = { preset: "nyc", system: "NYC subway", measure: "lost_per_year", hazard: "Snow ≥2 in", noCal: false, areaMeasure: "lost_per_day" };
const PRESETS = {
  nyc: { system: "NYC subway",   measure: "lost_per_year", hazard: "Snow ≥2 in",   areaMeasure: "lost_per_day" },
  chi: { system: "Chicago rail", measure: "median",        hazard: "Extreme cold", areaMeasure: "mean_pct" },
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
  "days_per_year", "lost_per_day", "lost_per_year", "worst_year", "pct_of_annual", "pct_change", "index_2019", "median_diff", "mean_diff"];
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
  drawTrend(); drawScale(); drawDayDots();
  renderExplore();
  drawCommute(); drawBusRail();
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
function renderExplore() { syncControls(); drawOverview(); drawArea(); drawDays(); }

const H = (sys, ev, per) => DATA.hazard.find(d => d.system === sys && d.event === ev && d.period === per);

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

  // shaded bands: excluded years and CTA restatement
  const bands = [
    { a: parse("2020-03"), b: parse("2021-12"), label: "2020–21: left out of comparisons" },
    { a: parse("2025-01"), b: parse("2025-12"), label: "2025: CTA counts restated" },
  ];
  svg.append("g").selectAll("rect").data(bands).join("rect")
    .attr("x", d => x(d.a)).attr("width", d => x(d.b) - x(d.a)).attr("y", m.t).attr("height", Ht - m.b - m.t)
    .attr("fill", "#6f6981").attr("fill-opacity", 0.09);
  svg.append("g").selectAll("text").data(bands).join("text").attr("class", "annot")
    .attr("x", d => x(d.a) + 6).attr("y", m.t + 14).text(d => d.label)
    .style("font-size", W < 600 ? "10px" : "11.5px");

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
        series.map(s => `<div class="tt-row"><span style="color:${SYS_COLOR[s.system]}">●</span> ${SYS_LABEL[s.system]}: <b>${s.values[i].v}</b></div>`).join("") +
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

  svg.append("g").attr("class", "grid").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(6).tickSize(-(Ht - m.b - m.t)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(W < 600 ? 3 : 6).tickFormat(v => v + "%"));
  svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 6).attr("text-anchor", "middle").text("% of annual weekday ridership");
  svg.append("line").attr("x1", m.l - 150).attr("x2", W - m.r).attr("y1", y(rows[4].label) - y.step() * y.padding() / 1.2).attr("y2", y(rows[4].label) - y.step() * y.padding() / 1.2).attr("stroke", css("--border")).attr("stroke-dasharray", "3 3");

  svg.append("g").selectAll("text").data(rows).join("text").attr("class", "row-label")
    .attr("x", m.l - 10).attr("y", d => y(d.label) + y.bandwidth() / 2 + 4).attr("text-anchor", "end").text(d => d.label);
  svg.append("g").selectAll("rect").data(rows).join("rect")
    .attr("x", x(0)).attr("y", d => y(d.label)).attr("height", y.bandwidth())
    .attr("width", d => Math.max(2, x(d.v) - x(0))).attr("rx", 3)
    .attr("fill", d => d.kind === "gap" ? css("--coral") : SYS_COLOR["NYC subway"])
    .on("mousemove", (ev, d) => showTip(ev, d.kind === "gap"
      ? `<div class="tt-title">Riders still missing vs. 2019</div><div class="tt-row">NYC subway averaged ${(100 - d.v).toFixed(0)}% of its 2019 weekday level in 2025, so about <b>${d.v.toFixed(0)}%</b> of riders are still missing.</div>`
      : `<div class="tt-title">${d.label}, NYC subway, 2022–25</div><div class="tt-row">Riders lost in a typical year: <b>${fmtShare(d.v)}</b> of annual ridership</div><div class="tt-row">Based on ${d.n} extreme weekdays</div>`))
    .on("mouseleave", hideTip);
  svg.append("g").selectAll("text.v").data(rows).join("text").attr("class", "val")
    .attr("x", d => x(d.v) + 8).attr("y", d => y(d.label) + y.bandwidth() / 2 + 4)
    .text(d => d.kind === "gap" ? d.v.toFixed(0) + "%" : fmtShare(d.v));

  legend("scaleLegend", [{ label: "Lost to weather in a typical year (2022–25)", color: SYS_COLOR["NYC subway"], cls: "box" }, { label: "Gap to 2019 ridership (2025)", color: css("--coral"), cls: "box" }]);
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
  svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 6).attr("text-anchor", "middle").text("Median % change vs. a normal weekday (fewer riders ←)");
  svg.append("g").selectAll("text").data(HAZARDS).join("text").attr("class", "row-label")
    .attr("x", m.l - 12).attr("y", d => y0(d) + y0.bandwidth() / 2 + 4).attr("text-anchor", "end").text(d => HAZ_SHORT[d]);

  const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", d => `translate(0,${y0(d.h) + y1(d.s) + y1.bandwidth() / 2})`);
  g.append("line").attr("x1", x(0)).attr("x2", d => x(d.v)).attr("stroke", d => SYS_COLOR[d.s]).attr("stroke-opacity", 0.45).attr("stroke-width", 2);
  g.append("circle").attr("cx", d => x(d.v)).attr("r", 6)
    .attr("fill", d => d.n < MIN_DAYS ? css("--card") : SYS_COLOR[d.s]).attr("stroke", d => SYS_COLOR[d.s]).attr("stroke-width", 2)
    .on("mousemove", (ev, d) => showTip(ev, `<div class="tt-title">${HAZ_SHORT[d.h]} · ${SYS_LABEL[d.s]}</div><div class="tt-row">Typical day, 2022–25: <b>${fmtPct(d.v)}</b> vs. a normal weekday</div><div class="tt-row">${d.n} days · about ${d.dpy.toFixed(1)} a year</div>${d.n < MIN_DAYS ? '<div class="tt-warn">Too few days to say</div>' : ""}`))
    .on("mouseleave", hideTip);
  g.append("text").attr("class", "val").style("font-size", "11px")
    .attr("x", d => d.v < -3 ? x(d.v) - 10 : x(Math.max(d.v, 0)) + 10).attr("y", 4).attr("text-anchor", d => d.v < -3 ? "end" : "start")
    .text(d => fmtPct(d.v) + (d.n < MIN_DAYS ? ` (${d.n} days)` : ""));

  legend("dayLegend", SYSTEMS.map(s => ({ label: SYS_LABEL[s], color: SYS_COLOR[s] })).concat([{ label: "Fewer than 5 days: too few to say", color: "#4a4458", cls: "hollow" }]));
}

/* =====================================================================
   EXPLORE · controls
   ===================================================================== */
function initControls() {
  d3.selectAll("#presetSeg button").on("click", function () {
    const p = this.dataset.preset; Object.assign(state, PRESETS[p], { preset: p }); renderExplore();
  });
  d3.selectAll("#systemSeg button").on("click", function () { state.system = this.dataset.system; state.preset = null; renderExplore(); });
  d3.select("#measureSel").on("change", function () { state.measure = this.value; state.preset = null; renderExplore(); });
  d3.select("#noCal").on("change", function () { state.noCal = this.checked; state.preset = null; renderExplore(); });
  d3.selectAll("#areaSeg button").on("click", function () { state.areaMeasure = this.dataset.am; drawArea(); syncControls(); });
}
function syncControls() {
  d3.selectAll("#presetSeg button").classed("active", function () { return this.dataset.preset === state.preset; });
  d3.selectAll("#systemSeg button").classed("active", function () { return this.dataset.system === state.system; });
  d3.selectAll("#areaSeg button").classed("active", function () { return this.dataset.am === state.areaMeasure; });
  d3.select("#measureSel").property("value", state.measure);
  d3.select("#noCal").property("checked", state.noCal);
  const M = MEASURES[state.measure];
  const calNote = M.kind === "pct" ? (state.noCal ? "days next to holidays <b>left out</b>" : "all extreme weekdays") : "all extreme weekdays (the holiday option applies to % measures only)";
  d3.select("#status").html(`You are looking at <b>${SYS_LABEL[state.system]}</b> · <b>${M.label}</b> · 2017–19 vs. 2022–25 · ${calNote} · selected hazard: <b>${HAZ_SHORT[state.hazard]}</b>`);
}

/* value accessor for the overview, given measure + holiday toggle */
function overviewValue(r) {
  const M = state.measure;
  if (M === "median") return { v: state.noCal ? r.median_no_cal : r.median_pct, n: state.noCal ? r.n_no_cal : r.n_days, lo: null, hi: null };
  if (M === "mean") return { v: state.noCal ? r.mean_no_cal : r.mean_pct, n: state.noCal ? r.n_no_cal : r.n_days, lo: state.noCal ? null : r.low, hi: state.noCal ? null : r.high };
  return { v: r[M], n: r.n_days, lo: null, hi: null };
}

/* =====================================================================
   EXPLORE · hazard overview (dumbbell)
   ===================================================================== */
function drawOverview() {
  const { svg, W, H: Ht } = svgFor("overviewChart");
  const M = MEASURES[state.measure], f = fmtBy(M.kind);
  d3.select("#overviewTitle").text(`Hazard overview: ${SYS_LABEL[state.system]}`);
  d3.select("#overviewSub").text(M.kind === "pct" ? `${M.label[0].toUpperCase() + M.label.slice(1)} on extreme-weather weekdays vs. a normal weekday`
    : M.kind === "riders" ? "Riders lost in a typical year to each hazard (days per year × riders lost per day)" : "Riders lost in a typical year as a share of the year's ridership");

  const rows = HAZARDS.map(h => {
    const pts = PERIODS.map(p => { const r = H(state.system, h, p); return Object.assign({ h, p, r }, overviewValue(r)); });
    return { h, pts };
  });
  const all = rows.flatMap(r => r.pts.flatMap(p => [p.v, p.lo, p.hi])).filter(v => v != null);
  let lo = Math.min(0, d3.min(all)), hi = Math.max(0, d3.max(all));
  const padv = (hi - lo) * 0.08 || 1; lo -= padv; hi += padv;
  const m = { t: 8, r: W < 520 ? 70 : 110, b: 46, l: W < 520 ? 104 : 130 };
  const y = d3.scaleBand().domain(HAZARDS).range([m.t, Ht - m.b]).padding(0.12);
  const x = d3.scaleLinear().domain([lo, hi]).nice().range([m.l, W - m.r]);

  svg.append("g").selectAll("rect").data(HAZARDS).join("rect").attr("class", d => "row-hit" + (d === state.hazard ? " selected" : ""))
    .attr("x", 4).attr("width", W - 8).attr("y", d => y(d)).attr("height", y.bandwidth()).attr("rx", 8)
    .on("click", (ev, d) => { state.hazard = d; renderExplore(); });
  svg.append("g").attr("class", "grid").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(W < 520 ? 4 : 6).tickSize(-(Ht - m.b - m.t)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(W < 520 ? 4 : 6).tickFormat(tickFmt(M.kind)));
  svg.append("line").attr("class", "zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t).attr("y2", Ht - m.b);
  svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 6).attr("text-anchor", "middle").text(M.axis);

  const row = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", d => `translate(0,${y(d.h)})`).style("pointer-events", "none");
  row.append("text").attr("class", "row-label").attr("x", m.l - 12).attr("y", y.bandwidth() / 2 - 2).attr("text-anchor", "end").text(d => HAZ_SHORT[d.h]);
  row.append("text").attr("class", "row-sub").attr("x", m.l - 12).attr("y", y.bandwidth() / 2 + 14).attr("text-anchor", "end")
    .text(d => `n = ${d.pts[0].n} → ${d.pts[1].n} days`);
  row.append("text").attr("class", "row-sub").attr("x", W - m.r + 10).attr("y", y.bandwidth() / 2 + 4)
    .text(d => `${d.pts[0].r.days_per_year.toFixed(1)} → ${d.pts[1].r.days_per_year.toFixed(1)} /yr`);
  const yy = { "2017–19": y.bandwidth() * 0.36, "2022–25": y.bandwidth() * 0.64 };
  row.append("line").attr("x1", d => x(d.pts[0].v)).attr("x2", d => x(d.pts[1].v)).attr("y1", yy["2017–19"]).attr("y2", yy["2022–25"]).attr("stroke", "#9a94a8").attr("stroke-width", 1.5).attr("stroke-dasharray", "2 3");

  const pt = svg.append("g").selectAll("g").data(rows.flatMap(r => r.pts)).join("g").attr("transform", d => `translate(0,${y(d.h) + yy[d.p]})`);
  pt.filter(d => d.lo != null).append("line").attr("x1", d => x(d.lo)).attr("x2", d => x(d.hi)).attr("stroke", d => PER_COLOR[d.p]).attr("stroke-width", 2).attr("stroke-opacity", 0.75);
  pt.filter(d => d.lo != null).selectAll("line.cap").data(d => [d.lo, d.hi].map(v => ({ v, p: d.p }))).join("line").attr("class", "cap")
    .attr("x1", d => x(d.v)).attr("x2", d => x(d.v)).attr("y1", -5).attr("y2", 5).attr("stroke", d => PER_COLOR[d.p]).attr("stroke-width", 2);
  pt.append("circle").attr("cx", d => x(d.v)).attr("r", 7)
    .attr("fill", d => d.n < MIN_DAYS ? css("--card") : PER_COLOR[d.p]).attr("stroke", d => PER_COLOR[d.p]).attr("stroke-width", 2.5).style("cursor", "pointer")
    .on("click", (ev, d) => { state.hazard = d.h; renderExplore(); })
    .on("mousemove", (ev, d) => showTip(ev,
      `<div class="tt-title">${HAZ_SHORT[d.h]} · ${SYS_LABEL[state.system]} · ${d.p}</div>` +
      `<div class="tt-row">${M.label[0].toUpperCase() + M.label.slice(1)}: <b>${f(d.v)}</b></div>` +
      (d.lo != null ? `<div class="tt-row">Range: ${fmtPct(d.lo)} to ${fmtPct(d.hi)} (${d.r.n_episodes} episodes)</div>` : "") +
      `<div class="tt-row">${d.n} extreme weekdays · ${d.r.n_episodes} separate episodes · ${d.r.days_per_year.toFixed(1)} a year</div>` +
      (M.kind !== "pct" ? `<div class="tt-row">Riders lost per extreme day: ${fmtRiders(d.r.lost_per_day)}</div>` : "") +
      (d.n < MIN_DAYS ? `<div class="tt-warn">Fewer than 5 days: too few days to say</div>` : "") +
      (state.measure === "mean" && d.lo == null && !state.noCal ? `<div class="tt-warn">No range: fewer than 8 separate episodes</div>` : "")))
    .on("mouseleave", hideTip);
  pt.append("text").attr("class", "val").style("font-size", "11px").style("pointer-events", "none")
    .attr("x", d => { const left = d.p === "2017–19" && x(d.v) - 58 > m.l; return x(d.v) + (left ? -11 : 11); })
    .attr("y", d => d.p === "2017–19" && x(d.v) - 58 <= m.l ? -9 : 4)
    .attr("text-anchor", d => d.p === "2017–19" && x(d.v) - 58 > m.l ? "end" : "start")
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
  const am = state.areaMeasure, kind = am === "mean_pct" ? "pct" : "riders", f = fmtBy(kind);
  d3.select("#areaTitle").text(`${HAZ_SHORT[state.hazard]} by ${isNYC ? "NYC borough" : "Chicago side ('L' stations)"}`);
  d3.select("#areaSub").text(am === "mean_pct" ? "Average % change vs. a normal weekday" : "Riders lost on an average extreme weekday");
  d3.select("#areaNote").html((state.system === "Chicago bus" ? "<b>Area data exists for 'L' stations only</b>, so this shows the 'L' by side. " : "") +
    "Heat, cold and snow are measured at one weather station per city, so some similarity between areas is built in. Manhattan and Loop entries include riders who live elsewhere. Hatched bars = fewer than 5 days.");

  const data = areas.flatMap(a => PERIODS.map(p => {
    const r = DATA.area.find(d => d.area === a && d.event === state.hazard && d.period === p);
    return { a, p, v: r ? r[am] : null, n: r ? r.n_days : 0, pct: r ? r.mean_pct : null, lost: r ? r.lost_per_day : null };
  }));
  const vals = data.map(d => d.v).filter(v => v != null);
  const m = { t: 6, r: 62, b: 46, l: 104 };
  const y0 = d3.scaleBand().domain(areas).range([m.t, Ht - m.b]).paddingInner(0.25);
  const y1 = d3.scaleBand().domain(PERIODS).range([0, y0.bandwidth()]).padding(0.08);
  const ext = kind === "pct" ? [Math.min(0, d3.min(vals)), Math.max(0, d3.max(vals))] : [Math.min(0, d3.min(vals)), Math.max(0, d3.max(vals))];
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
    .on("mousemove", (ev, d) => showTip(ev, `<div class="tt-title">${d.a} · ${HAZ_SHORT[state.hazard]} · ${d.p}</div><div class="tt-row">Average change: <b>${fmtPct(d.pct)}</b></div><div class="tt-row">Riders lost per extreme weekday: <b>${fmtRiders(d.lost)}</b></div><div class="tt-row">${d.n} extreme weekdays</div>${d.n < MIN_DAYS ? '<div class="tt-warn">Fewer than 5 days: too few to say</div>' : ""}`))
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
function drawDays() {
  const sysKey = state.system === "Chicago bus" ? "Chicago rail" : state.system;
  const rows = DATA.days.filter(d => d.system === sysKey && d.event === state.hazard);
  const chartEl = d3.select("#daysChart"), tableEl = d3.select("#daysTable");
  d3.select("#daysTitle").text(`Day by day: ${HAZ_SHORT[state.hazard]}, ${SYS_LABEL[sysKey]}`);
  if (!rows.length) {
    chartEl.style("display", "none"); d3.select("#daysLegend").html("");
    d3.select("#daysSub").text("Each extreme weekday behind the result");
    tableEl.html(`<div class="empty">The site hosts day-by-day lists for the two results our stakeholders challenged:
      NYC subway snow and Chicago 'L' extreme cold. Day lists for other hazards are in the
      <a href="https://github.com/shruti-chouhan/InformationVizualizationFinalProject/blob/main/Group7_Step2.ipynb">notebook</a>.<br>
      <button data-go="snow">Show NYC subway snow days</button><button data-go="cold">Show Chicago 'L' cold days</button></div>`);
    tableEl.selectAll("button").on("click", function () {
      Object.assign(state, this.dataset.go === "snow" ? { system: "NYC subway", hazard: "Snow ≥2 in" } : { system: "Chicago rail", hazard: "Extreme cold" }, { preset: null });
      renderExplore();
    });
    return;
  }
  chartEl.style("display", null);
  d3.select("#daysSub").text(`Each extreme weekday, % change vs. a normal weekday · ${rows.length} days` + (state.system === "Chicago bus" ? " · 'L' data shown (bus day list not published)" : ""));
  const { svg, W, H: Ht } = svgFor("daysChart");
  const m = { t: 22, r: 16, b: 58, l: 64 };
  const x = d3.scaleBand().domain(rows.map(d => d.date)).range([m.l, W - m.r]).padding(0.25);
  const y = d3.scaleLinear().domain([Math.min(-90, d3.min(rows, d => d.pct_change)), 5]).range([Ht - m.b, m.t]);
  svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(tickFmt("pct")));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${y(0)})`).call(d3.axisBottom(x).tickFormat("").tickSize(0));
  svg.append("g").selectAll("text").data(rows.filter((d, i) => x.bandwidth() > 18 || i % 2 === 0)).join("text").attr("class", "annot").style("font-size", "10.5px")
    .attr("transform", d => `translate(${x(d.date) + x.bandwidth() / 2},${Ht - m.b + 12}) rotate(-35)`).attr("text-anchor", "end")
    .text(d => d3.timeFormat("%b %-d, %Y")(new Date(d.date + "T12:00")));
  svg.append("text").attr("class", "axis-title").attr("transform", "rotate(-90)").attr("x", -(m.t + Ht - m.b) / 2).attr("y", 14).attr("text-anchor", "middle").text("% change vs. normal weekday");
  svg.append("g").selectAll("rect").data(rows).join("rect")
    .attr("x", d => x(d.date)).attr("width", x.bandwidth()).attr("rx", 2)
    .attr("y", d => y(Math.max(0, d.pct_change))).attr("height", d => Math.max(1, Math.abs(y(d.pct_change) - y(0))))
    .attr("fill", d => PER_COLOR[d.period]).attr("fill-opacity", d => d.note && !d.note.includes("snow") ? 0.55 : 1)
    .attr("stroke", d => d.note && !d.note.includes("snow") ? PER_COLOR[d.period] : "none")
    .on("mousemove", (ev, d) => showTip(ev, `<div class="tt-title">${d3.timeFormat("%A, %B %-d, %Y")(new Date(d.date + "T12:00"))}</div><div class="tt-row">${fmtPct(d.pct_change)} vs. a normal weekday</div>${d.note ? `<div class="tt-row">${d.note}</div>` : ""}`))
    .on("mouseleave", hideTip);
  if (x.bandwidth() > 26) svg.append("g").selectAll("text.v").data(rows).join("text").attr("class", "val").style("font-size", "10.5px")
    .attr("x", d => x(d.date) + x.bandwidth() / 2).attr("text-anchor", "middle")
    .attr("y", d => d.pct_change < 0 ? y(d.pct_change) + 13 : y(d.pct_change) - 4)
    .text(d => (d.pct_change < 0 ? MINUS : "+") + Math.abs(d.pct_change).toFixed(Math.abs(d.pct_change) < 1 ? 1 : 0));

  legend("daysLegend", [{ label: "2017–19", color: PER_COLOR["2017–19"], cls: "box" }, { label: "2022–25", color: PER_COLOR["2022–25"], cls: "box" }]
    .concat(rows.some(d => d.note && !d.note.includes("snow")) ? [{ label: "Calendar or closure day (lighter)", color: "#8f87a6", cls: "box" }] : []));

  const per = PERIODS.map(p => { const r = rows.filter(d => d.period === p); return { p, n: r.length, med: d3.median(r, d => d.pct_change), worst: d3.min(r, d => d.pct_change) }; });
  tableEl.html(`<table><thead><tr><th>Period</th><th class="num">Days</th><th class="num">Typical day (median)</th><th class="num">Worst day</th><th>Note</th></tr></thead><tbody>${per.map(r =>
    `<tr><td>${r.p}</td><td class="num">${r.n}</td><td class="num">${fmtPct(r.med)}</td><td class="num">${fmtPct(r.worst)}</td><td>${r.n < MIN_DAYS ? "Too few days to say" : ""}</td></tr>`).join("")}</tbody></table>`);
}

/* =====================================================================
   CHICAGO COMMUTE · plain-language cards (HTML bound with D3) + rule
   ===================================================================== */
function drawCommute() {
  const DEF = { "Extreme heat": "Daily high 93°F or hotter", "Extreme cold": "Daily low −1°F or colder", "Snow ≥2 in": "2 inches of snow or more", "Heavy rain ≥1 in": "1 inch of rain or more" };
  const cards = HAZARDS.map(h => {
    const r = H("Chicago rail", h, "2022–25");
    const worst = d3.min(DATA.days.filter(d => d.system === "Chicago rail" && d.event === h && d.period === "2022–25"), d => d.pct_change);
    return { h, v: r.median_pct, dpy: r.days_per_year, n: r.n_days, worst };
  });
  const biggest = d3.least(cards, d => d.v).h;
  const words = v => Math.abs(v) < 0.5 ? "About the same as a normal weekday" : `about ${Math.abs(v).toFixed(0)}% ${v < 0 ? "fewer" : "more"} riders than a normal weekday`;
  d3.select("#hazardCards").selectAll(".hcard").data(cards).join("div").attr("class", d => "hcard" + (d.h === biggest ? " big" : ""))
    .html(d => `<p class="h-name">${HAZ_SHORT[d.h]}</p><p class="h-def">${DEF[d.h]}</p>
      <p class="h-num">${Math.abs(d.v) < 0.5 ? "≈ 0%" : fmtPct(d.v, 0)}</p>
      <p class="h-text">On a typical day: ${words(d.v)}${d.worst != null ? `. Worst day: ${fmtPct(d.worst, 0)}` : ""}.</p>
      <p class="h-freq">Happens about <b>${d.dpy < 2.5 ? Math.round(d.dpy) : d.dpy.toFixed(0)}</b> weekdays a year</p>`);
  const c = cards.find(d => d.h === biggest);
  d3.select("#ruleText").html(`When the forecast daily low is around −1°F or colder (about ${Math.round(c.dpy)} weekdays a year), have a backup plan ready. Otherwise, ride: heat, snow and rain change 'L' ridership by only a few percent.`);
}

/* =====================================================================
   CHICAGO COMMUTE · bus minus rail (diverging bars)
   ===================================================================== */
function drawBusRail() {
  const { svg, W, H: Ht } = svgFor("brChart");
  const m = { t: 6, r: 50, b: 46, l: W < 520 ? 110 : 130 };
  const y0 = d3.scaleBand().domain(HAZARDS).range([m.t, Ht - m.b]).paddingInner(0.25);
  const y1 = d3.scaleBand().domain(PERIODS).range([0, y0.bandwidth()]).padding(0.1);
  const x = d3.scaleLinear().domain([-9, 6]).range([m.l, W - m.r]);
  svg.append("g").attr("class", "grid").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(6).tickSize(-(Ht - m.b - m.t)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(W < 600 ? 4 : 6).tickFormat(v => (v < 0 ? MINUS : v > 0 ? "+" : "") + Math.abs(v)));
  svg.append("line").attr("class", "zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t).attr("y2", Ht - m.b);
  svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 6).attr("text-anchor", "middle").text("← bus dropped more   ·   percentage points   ·   'L' dropped more →");
  svg.append("g").selectAll("text").data(HAZARDS).join("text").attr("class", "row-label").attr("x", m.l - 10).attr("y", d => y0(d) + y0.bandwidth() / 2 + 4).attr("text-anchor", "end").text(d => HAZ_SHORT[d]);
  const g = svg.append("g").selectAll("g").data(DATA.br).join("g").attr("transform", d => `translate(0,${y0(d.event) + y1(d.period)})`);
  g.append("rect").attr("x", d => x(Math.min(0, d.mean_diff))).attr("width", d => Math.abs(x(d.mean_diff) - x(0))).attr("height", y1.bandwidth()).attr("rx", 2)
    .attr("fill", d => PER_COLOR[d.period]).attr("fill-opacity", d => d.low == null ? 0.35 : 1).attr("stroke", d => PER_COLOR[d.period])
    .on("mousemove", (ev, d) => showTip(ev, `<div class="tt-title">${HAZ_SHORT[d.event]} · ${d.period}</div><div class="tt-row">Bus minus 'L', average: <b>${fmtPts(d.mean_diff)}</b></div><div class="tt-row">Typical day (median): ${fmtPts(d.median_diff)}</div><div class="tt-row">${d.n_days} shared days · ${d.n_episodes} episodes</div>${d.low != null ? `<div class="tt-row">Range: ${fmtPts(d.low)} to ${fmtPts(d.high)}</div>` : '<div class="tt-warn">No range: fewer than 8 separate episodes</div>'}`))
    .on("mouseleave", hideTip);
  g.filter(d => d.low != null).append("line").attr("x1", d => x(d.low)).attr("x2", d => x(d.high)).attr("y1", y1.bandwidth() / 2).attr("y2", y1.bandwidth() / 2).attr("stroke", "#1c1827").attr("stroke-width", 1.6);
  g.append("text").attr("class", "val").style("font-size", "10.5px").attr("y", y1.bandwidth() / 2 + 4)
    .attr("x", d => d.mean_diff < 0 ? x(Math.min(d.mean_diff, d.low ?? 0)) - 5 : x(Math.max(d.mean_diff, d.high ?? 0)) + 5)
    .attr("text-anchor", d => d.mean_diff < 0 ? "end" : "start").text(d => (d.mean_diff < 0 ? MINUS : "+") + Math.abs(d.mean_diff).toFixed(1));
  legend("brLegend", [{ label: "2017–19", color: PER_COLOR["2017–19"], cls: "box" }, { label: "2022–25", color: PER_COLOR["2022–25"], cls: "box" },
    { label: "Dark line: range (8+ episodes)", color: "#1c1827", cls: "line" }, { label: "Faded: no range", color: "#8f87a6", cls: "box" }]);
}
