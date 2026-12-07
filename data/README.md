# Site data

Processed tables the website loads. All numbers come from `Group7_Step2.ipynb` (cleaned and joined MTA, CTA and NOAA data).

| File | What it holds | Notebook source |
|---|---|---|
| `hazard_results.csv` | Per system × hazard × period: days, episodes, median and mean % change vs. a normal weekday, episode-based range (blank below 8 episodes), results without holiday-adjacent days, days per year, riders lost per day and per year, share of annual ridership | Part 8 R2-2 (episode ranges, per-year loss); calendar-day columns refilled by `scripts/export_site_data.py` from the notebook's final Round 3 rule (Part 9 R3-2, `result_sensitivity_views.csv`) |
| `area_results.csv` | Per NYC borough / Chicago side × hazard × period: days, average (mean) and typical (median) % change, riders lost per extreme weekday | Part 6 (area results), Part 8 R2-1; `median_pct` added by `scripts/export_site_data.py`, which rebuilds the notebook's area table and checks day counts, means and riders lost against this file before writing it |
| `extreme_days.csv` | Every extreme weekday behind each system × hazard × period result (330 rows): % change vs. a normal weekday, riders and normal-weekday riders, the day's weather (high, low, snow or rain), and a calendar or closure flag | Computed by `scripts/export_site_data.py` from `data/clean/joined_mode_day.csv` with the notebook's `pct_vs_normal` (Part 6) and Round 3 calendar rule (Part 9); the script checks day counts, medians and means against `hazard_results.csv` and the calendar flags against `result_sensitivity_views.csv` |
| `bus_minus_rail.csv` | Chicago bus minus 'L' % change on the same days, per hazard and period | Part 9 R3-2 |
| `trend_monthly.csv` | Monthly weekday ridership relative to 2019 (= 100), one decimal | Computed by `scripts/export_site_data.py` from `data/clean/joined_mode_day.csv` with the method of chart P2 (Part 7); the script checks that the 2025 averages match the notebook's printed values (NYC 74, bus 82, rail 60) |
