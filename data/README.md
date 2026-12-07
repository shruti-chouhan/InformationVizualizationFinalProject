# Site data

Processed tables the website loads. All numbers come from `Group7_Step2.ipynb` (cleaned and joined MTA, CTA and NOAA data).

| File | What it holds | Notebook source |
|---|---|---|
| `hazard_results.csv` | Per system × hazard × period: days, episodes, median and mean % change vs. a normal weekday, episode-based range (blank below 8 episodes), results without holiday-adjacent days, days per year, riders lost per day and per year, share of annual ridership | Part 8 R2-2 (episode ranges, per-year loss), Part 9 R3-1 (calendar sensitivity) |
| `area_results.csv` | Per NYC borough / Chicago side × hazard × period: days, mean % change, riders lost per extreme weekday | Part 6 (area results), Part 8 R2-1 |
| `extreme_days.csv` | Day-by-day results for NYC subway snow (with NOAA snowfall) and Chicago 'L' extreme cold | Part 9 R3-1, R3-2 |
| `bus_minus_rail.csv` | Chicago bus minus 'L' % change on the same days, per hazard and period | Part 9 R3-2 |
| `trend_monthly.csv` | Monthly weekday ridership relative to 2019 (= 100) | Read from chart P2 at whole-number precision; 2025 averages match the notebook's printed values (NYC 74, bus 82, rail 60) |
| `result_pct_change_by_area.csv` | Original area results file used to build `area_results.csv` | Part 6 |
