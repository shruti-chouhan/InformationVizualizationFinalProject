// Reads data/result_pct_change_by_system.csv (made by the notebook) and draws an interactive bar chart.
// Columns: event, group, period, n_days, mean_pct, reliable

const PERIODS = { pre_covid: "2017–19", post_covid: "2022–25" };
const COLORS = { pre_covid: "#9ec5f4", post_covid: "#2a78d6" };
const SYSTEMS = ["NYC subway", "Chicago rail", "Chicago bus"];
const AREAS = ["Manhattan","Brooklyn","Queens","Bronx","Staten Is.",
               "North Side","Central (Loop)","West Side","South Side"];
const EVENT_COLORS = {
  "Extreme heat": ["#f2aeae","#e34948"], "Extreme cold": ["#9ec2ec","#2a78d6"],
  "Snow ≥2 in": ["#b9b0ec","#6250d6"], "Heavy rain ≥1 in": ["#f7d58b","#eda100"]
};

function parseCSV(text) {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const cols = header.split(",");
  return lines.map(line => {
    const vals = line.split(",");
    const row = {};
    cols.forEach((c, i) => (row[c] = vals[i]));
    return row;
  });
}

function drawSystemChart(rows, event) {
  const traces = Object.keys(PERIODS).map(p => {
    const sel = SYSTEMS.map(s => rows.find(r => r.event === event && r.group === s && r.period === p) || {});
    return {
      type: "bar",
      name: PERIODS[p],
      x: SYSTEMS,
      y: sel.map(r => (r.mean_pct ? +r.mean_pct : null)),
      text: sel.map(r => `n=${r.n_days || 0}`),
      textposition: "outside",
      marker: {
        color: COLORS[p],
        opacity: sel.map(r => (+r.n_days >= 5 ? 1 : 0.35)),   // faded = fewer than 5 days
      },
      hovertemplate: "%{x}<br>%{y:.1f}% (%{text})<extra>" + PERIODS[p] + "</extra>",
    };
  });
  const layout = {
    barmode: "group",
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(0,0,0,0)",
    font: { color: "#c9c3d9", family: "Inter, Arial" },
    yaxis: { title: "Change vs. normal weekday (%)", zeroline: true, zerolinecolor: "#888", gridcolor: "#3a3150" },
    legend: { orientation: "h", y: 1.12 },
    margin: { t: 40, r: 10, b: 50, l: 60 },
  };
  Plotly.react("systemChart", traces, layout, { displayModeBar: false, responsive: true });
}

function drawAreaChart(rows) {
  const event = document.getElementById("areaEvent").value;
  const traces = Object.keys(PERIODS).map((p, i) => {
    const d = AREAS.map(a => rows.find(r => r.event === event && r.area === a && r.period === p) || {});
    return {
      type: "bar", name: PERIODS[p], x: AREAS,
      y: d.map(r => r.mean_pct ? +r.mean_pct : null),
      customdata: d.map(r => r.n_days),
      marker: { color: EVENT_COLORS[event][i],
                pattern: { shape: d.map(r => +r.n_days < 5 ? "/" : "") } },
      hovertemplate: "%{x}<br>%{y:.1f}% (n=%{customdata})<extra>" + PERIODS[p] + "</extra>"
    };
  });
  Plotly.react("areaChart", traces, {
    barmode: "group", paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)",
    font: { color: "#c9c3d9" }, legend: { orientation: "h", y: 1.12 },
    yaxis: { title: "Change vs. normal weekday (%)", range: [-40, 5], gridcolor: "#3a3150" },
    shapes: [{ type: "line", x0: 4.5, x1: 4.5, yref: "paper", y0: 0, y1: 1,
               line: { dash: "dash", color: "#888" } }]
  }, { displayModeBar: false, responsive: true });
}

fetch("data/result_pct_change_by_system.csv")
  .then(r => r.text())
  .then(text => {
    const rows = parseCSV(text);
    const select = document.getElementById("event");
    drawSystemChart(rows, select.value);
    select.addEventListener("change", () => drawSystemChart(rows, select.value));
  })
  .catch(err => {
    document.getElementById("systemChart").innerHTML =
      "<p class='caveat'>Could not load data/result_pct_change_by_system.csv: " + err + "</p>";
  });

  fetch("data/result_pct_change_by_area.csv").then(r => r.text()).then(t => {
    const rows = parseCSV(t);
    document.getElementById("areaEvent").addEventListener("change", () => drawAreaChart(rows));
    drawAreaChart(rows);
  });
