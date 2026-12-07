"""Export the small tables the website loads (data/*.csv) from the notebook's cleaned output.

Run from the project folder after Group7_Step2.ipynb has written data/clean/:

    python scripts/export_site_data.py

Each export uses the same method as the notebook cell named in its docstring, and
stops with "CHECK FAILED: ..." if a result disagrees with the numbers the notebook
printed.
"""
from pathlib import Path

import numpy as np
import pandas as pd
from pandas.tseries.holiday import USFederalHolidayCalendar

ROOT = Path(__file__).resolve().parent.parent
CLEAN = ROOT / "data" / "clean"
OUT = ROOT / "data"


def check(cond, msg):
    if not cond:
        raise SystemExit(f"CHECK FAILED: {msg}")
    print(f"  ok: {msg}")


def load_mode_day():
    df = pd.read_csv(CLEAN / "joined_mode_day.csv", parse_dates=["date"])
    check(set(df["mode"]) == {"NYC subway", "Chicago rail", "Chicago bus"}, "joined_mode_day has the three systems")
    return df


def export_trend(mode_day):
    """Monthly weekday ridership relative to 2019 (= 100).

    Same method as the notebook's P2 cell (Part 7): valid weekdays only, mean per
    system and month, divided by the mean of that system's 2019 monthly means.
    """
    print("trend_monthly.csv")
    w = mode_day[(mode_day["day_type"] == "W") & mode_day["valid"]].copy()
    w["month"] = w["date"].dt.to_period("M")
    mm = w.groupby(["mode", "month"])["ridership"].mean().unstack(0)
    idx = mm / mm[mm.index.year == 2019].mean() * 100

    # The notebook printed these 2025 levels (P2 caption); the site's text quotes them.
    lvl = idx[idx.index.year == 2025].mean().round(0)
    check(lvl.to_dict() == {"Chicago bus": 82.0, "Chicago rail": 60.0, "NYC subway": 74.0},
          f"2025 levels match the notebook (NYC 74, bus 82, rail 60): got {lvl.to_dict()}")
    check(idx.index.min() == pd.Period("2017-01", "M") and idx.index.max() == pd.Period("2025-12", "M"),
          "months run 2017-01 to 2025-12")
    check(idx.notna().all().all(), "every system has a value for every month")

    out = (idx.stack().rename("index_2019").round(1).reset_index()
              .rename(columns={"mode": "system"})
              .assign(month=lambda d: d["month"].astype(str))
              [["month", "system", "index_2019"]]
              .sort_values(["system", "month"]))
    out.to_csv(OUT / "trend_monthly.csv", index=False)
    print(f"  wrote {len(out)} rows")


EVENTS = {"extreme_heat": "Extreme heat", "extreme_cold": "Extreme cold",
          "snow_2in": "Snow ≥2 in", "heavy_rain": "Heavy rain ≥1 in"}
PERIODS = {"pre_covid": "2017–19", "post_covid": "2022–25"}


def in_holiday_window(dates):
    """Dec 20 - Jan 2 (notebook Part 6, cell A0)."""
    return ((dates.dt.month == 12) & (dates.dt.day >= 20)) | ((dates.dt.month == 1) & (dates.dt.day <= 2))


def pct_vs_normal(d, keys, value="ridership"):
    """% change vs. a normal weekday: a copy of the notebook's pct_vs_normal (Part 6).

    Baseline = median of non-extreme, non-holiday weekdays with complete weather, same
    unit, month and weekday (month-level median if fewer than 2 such days). Days whose
    baseline is under half the unit's typical level that year, or whose change is beyond
    ±100%, are set to NaN (closures or data gaps).
    """
    d = d[(d.day_type == "W") & d[value].notna()].copy()
    d = d[~in_holiday_window(d["date"])].copy()
    d["ym"] = d["date"].dt.to_period("M")
    normal = d[~d.any_extreme.astype(bool) & ~d.is_holiday.astype(bool) & d.weather_complete.astype(bool)]
    g1 = normal.groupby(keys + ["ym", "dow"])[value].agg(baseline="median", n_base="size")
    g2 = normal.groupby(keys + ["ym"])[value].median().rename("baseline_month")
    d = d.join(g1, on=keys + ["ym", "dow"]).join(g2, on=keys + ["ym"])
    fallback = d["n_base"].fillna(0) < 2
    d["baseline"] = np.where(fallback, d["baseline_month"], d["baseline"])
    d["pct_change"] = (d[value] / d["baseline"] - 1) * 100
    d["year"] = d["date"].dt.year
    typ = normal.assign(year=normal["date"].dt.year).groupby(keys + ["year"])[value].median().rename("typical_year")
    d = d.join(typ, on=keys + ["year"])
    weak = (d["baseline"] < 0.5 * d["typical_year"]) | (d["pct_change"].abs() > 100)
    d.loc[weak, "pct_change"] = np.nan
    return d


# Calendar days, as in the notebook's Round 3 cells (R3-1, R3-2): next to a federal
# holiday (one business day either side), plus two hand-checked school days.
_HOL_NAMES = USFederalHolidayCalendar().holidays("2016-12-01", "2025-12-31", return_name=True)
_HOL = _HOL_NAMES.index
_NEAR_HOL = set(_HOL) | set(_HOL + pd.offsets.BDay(1)) | set(_HOL - pd.offsets.BDay(1))
SHORT_NAME = {"Birthday of Martin Luther King, Jr.": "MLK Day", "Washington's Birthday": "Presidents' Day",
              "Independence Day": "July 4", "Juneteenth National Independence Day": "Juneteenth"}
MANUAL_CAL = {"2025-01-21": "Day after MLK Day; CPS non-attendance day",
              "2018-04-02": "NYC public-school spring recess"}
CLOSURES = {"2019-01-30": "Polar vortex closure day (schools and many offices closed)",
            "2019-01-31": "Polar vortex closure day (schools and many offices closed)"}


def calendar_flag(row):
    ds = f"{row.date:%Y-%m-%d}"
    if row.city == "CHI" and ds in CLOSURES:
        return CLOSURES[ds]
    if ds in MANUAL_CAL:
        return MANUAL_CAL[ds]
    if row.date in _NEAR_HOL:
        gaps = pd.Series((row.date - _HOL).days, index=_HOL)
        h = gaps.abs().idxmin()                        # nearest federal holiday (one business day away)
        name = SHORT_NAME.get(_HOL_NAMES[h], _HOL_NAMES[h])
        if gaps[h] == 0:
            return f"Federal holiday ({name})"
        return f"Day {'after' if gaps[h] > 0 else 'before'} {name}"
    return ""


def weather_note(row, event):
    deg = lambda v: f"{v:.0f}".replace("-", "−")      # typographic minus, as on the rest of the site
    if event == "extreme_heat":
        return f"High of {deg(row.TMAX)}°F"
    if event == "extreme_cold":
        return f"Low of {deg(row.TMIN)}°F"
    if event == "snow_2in":
        return f"{row.SNOW:.1f} in of snow"
    return f"{row.PRCP:.2f} in of rain"


def export_extreme_days(mode_day):
    """Every extreme weekday behind each system x hazard x period result."""
    print("extreme_days.csv")
    res = pct_vs_normal(mode_day[mode_day["valid"]], ["mode"])
    res = res[res["period"].isin(PERIODS) & res["pct_change"].notna()]

    rows = []
    for ev, label in EVENTS.items():
        for r in res[res[ev].astype(bool)].itertuples():
            flag = calendar_flag(r)
            if ev == "heavy_rain" and bool(r.snow_2in):
                # NOAA's precipitation total includes melted snow, so a snowstorm can also count as heavy rain
                storm = f"Snowstorm ({r.SNOW:.1f} in of snow): rain total includes melted snow"
                flag = f"{storm}; {flag}" if flag else storm
            rows.append(dict(system=r.mode, event=label, date=f"{r.date:%Y-%m-%d}", period=PERIODS[r.period],
                             pct_change=round(r.pct_change, 1), ridership=round(r.ridership),
                             baseline=round(r.baseline), weather=weather_note(r, ev), flag=flag))
    out = pd.DataFrame(rows).sort_values(["system", "event", "date"])
    storms = out[out["flag"].str.startswith("Snowstorm")]
    check(len(storms) == 4 and set(storms["system"]) == {"NYC subway"} and set(storms["period"]) == {"2017–19"},
          "4 NYC 2017–19 heavy-rain weekdays flagged as snowstorms (precipitation includes melted snow)")

    # Must reproduce the notebook's results (hazard_results.csv, from R2-2 / R3-2) for every cell
    raw = pd.DataFrame(rows)
    agg = raw.assign(p=raw["pct_change"]).groupby(["system", "event", "period"]).agg(
        n=("p", "size"), med=("p", "median"), mean=("p", "mean"))
    hz = pd.read_csv(OUT / "hazard_results.csv").set_index(["system", "event", "period"])
    j = hz.join(agg, how="outer")
    check(j["n"].notna().all() and j["n_days"].notna().all(), "same 24 system x hazard x period cells as hazard_results.csv")
    check((j["n"] == j["n_days"]).all(), "day counts match hazard_results.csv in every cell")
    # medians from unrounded values; allow rounding slack of 0.06 points
    unr = res.copy()
    med = {}
    for ev, label in EVENTS.items():
        for (m, p), x in unr[unr[ev].astype(bool)].groupby(["mode", "period"]):
            med[(m, label, PERIODS[p])] = (x["pct_change"].median(), x["pct_change"].mean())
    bad = [(k, v, hz.loc[k, ["median_pct", "mean_pct"]].tolist()) for k, v in med.items()
           if abs(v[0] - hz.loc[k, "median_pct"]) > 0.06 or abs(v[1] - hz.loc[k, "mean_pct"]) > 0.06]
    check(not bad, f"medians and means match hazard_results.csv in every cell {bad if bad else ''}")
    # Calendar flags must match the notebook's Round 3 rule (R3a: 36 days; result_sensitivity_views.csv)
    is_cal = raw["flag"].str.startswith(("Day ", "Federal holiday", "NYC public"))
    check(int(is_cal.sum()) == 36, f"36 calendar days flagged, as in the notebook's R3a log entry (got {int(is_cal.sum())})")
    sens = pd.read_csv(CLEAN / "result_sensitivity_views.csv")
    sens = sens[sens["view"] == "no_calendar_days"].assign(period=lambda d: d["period"].map(PERIODS))
    no_cal = raw[~is_cal].groupby(["system", "event", "period"]).size()
    s = sens.set_index(["mode", "event", "period"])["n"]
    s.index.names = ["system", "event", "period"]
    check(no_cal.reindex(s.index, fill_value=0).eq(s).all(), "days left after removing calendar days match the notebook in every cell")

    out.to_csv(OUT / "extreme_days.csv", index=False)
    print(f"  wrote {len(out)} rows")


def refresh_calendar_columns():
    """Refill hazard_results.csv's calendar-day columns from the notebook's final Round 3 rule.

    hazard_results.csv was built when the calendar rule lacked 2018-04-02 (NYC spring recess);
    the notebook's result_sensitivity_views.csv (R3-2) has the final rule. Only n_calendar,
    n_no_cal, median_no_cal and mean_no_cal are touched; every other column is left as is.
    """
    print("hazard_results.csv (calendar-day columns)")
    path = OUT / "hazard_results.csv"
    hz = pd.read_csv(path)
    s = pd.read_csv(CLEAN / "result_sensitivity_views.csv")
    s = s[s["view"] == "no_calendar_days"].assign(period=lambda d: d["period"].map(PERIODS)).rename(columns={"mode": "system"})
    new = hz.merge(s[["system", "event", "period", "n", "median", "mean"]], on=["system", "event", "period"], how="left", validate="one_to_one")
    check(new["n"].notna().all(), "every hazard_results row has a no-calendar-days result in the notebook")
    new["n_no_cal"] = new["n"].astype(int)
    new["n_calendar"] = new["n_days"] - new["n_no_cal"]
    new["median_no_cal"], new["mean_no_cal"] = new["median"], new["mean"]
    new = new[hz.columns]

    cols = ["n_calendar", "n_no_cal", "median_no_cal", "mean_no_cal"]
    changed = new[(new[cols].round(1) != hz[cols].round(1)).any(axis=1)]
    keys = set(zip(changed["system"], changed["event"], changed["period"]))
    expected = {("NYC subway", "Snow ≥2 in", "2017–19")}
    check(keys <= expected, f"only NYC snow 2017–19 needed correcting (changed: {sorted(keys) or 'none'})")
    check(new["n_calendar"].sum() == 36, "calendar days total 36, as in the notebook's R3a log entry")
    new.to_csv(path, index=False)
    print(f"  {len(keys)} row(s) corrected")


AREA_SITE = {"Manhattan": "Manhattan", "Brooklyn": "Brooklyn", "Queens": "Queens", "Bronx": "Bronx",
             "Staten Island": "Staten Is.", "Chicago Central": "Central (Loop)", "Chicago North Side": "North Side",
             "Chicago West Side": "West Side", "Chicago South Side": "South Side"}


def export_area_medians():
    """Add the typical (median) day to area_results.csv.

    Rebuilds the notebook's area table (Part 6, Q6): station-days summed to area-days,
    an area-day counts as heavy rain if most of its stations' nearest weather station had
    >= 1 in, then pct_vs_normal by area. Gate: the rebuilt day counts, means and riders lost
    per day must match area_results.csv in every row before any median is written.
    """
    print("area_results.csv (typical day by area)")
    st = pd.read_csv(CLEAN / "joined_station_day.csv", parse_dates=["date"])
    st = st[st["area"].isin(AREA_SITE)]
    city_cols = ["extreme_heat", "extreme_cold", "heavy_snow", "snow_2in", "weather_complete", "day_type", "dow", "is_holiday", "period"]
    city = st.drop_duplicates(["city", "date"])[["city", "date"] + city_cols]
    check(not city.duplicated(["city", "date"]).any() and
          st.groupby(["city", "date"])[city_cols].nunique().max().max() == 1, "city-level weather and calendar fields are constant within each city-day")
    ad = st.groupby(["city", "area", "date"], as_index=False).agg(
        ridership=("ridership", "sum"), heavy_rain=("heavy_rain", lambda v: v.mean() >= 0.5))
    ad = ad.merge(city, on=["city", "date"], how="left", validate="many_to_one")
    ad["any_extreme"] = ad[["extreme_heat", "extreme_cold", "heavy_snow", "heavy_rain"]].any(axis=1)
    res = pct_vs_normal(ad, ["area"])
    res["lost"] = res["baseline"] - res["ridership"]

    rows = []
    for ev, label in EVENTS.items():
        for a, site_name in AREA_SITE.items():
            for p, per in PERIODS.items():
                x = res[res[ev].astype(bool) & (res["area"] == a) & (res["period"] == p) & res["pct_change"].notna()]
                rows.append(dict(area=site_name, event=label, period=per, n=len(x), mean=x["pct_change"].mean(),
                                 median=x["pct_change"].median(), lost=x["lost"].mean()))
    new = pd.DataFrame(rows)

    path = OUT / "area_results.csv"
    ar = pd.read_csv(path)
    j = ar.merge(new, on=["area", "event", "period"], how="left", validate="one_to_one")
    check(j["n"].notna().all() and len(j) == len(new), f"rebuilt the same {len(ar)} area x hazard x period rows")
    check((j["n"] == j["n_days"]).all(), "day counts match area_results.csv in every row")
    check(((j["mean"] - j["mean_pct"]).abs() <= 0.051).all(), "average (mean) % change matches area_results.csv in every row")
    check(((j["lost"].round() - j["lost_per_day"]).abs() <= 1).all(), "riders lost per day match area_results.csv in every row")
    ar["median_pct"] = j["median"].round(1)
    ar.to_csv(path, index=False)
    print(f"  wrote median_pct for {len(ar)} rows")


if __name__ == "__main__":
    mode_day = load_mode_day()
    export_trend(mode_day)
    refresh_calendar_columns()
    export_extreme_days(mode_day)
    export_area_medians()
