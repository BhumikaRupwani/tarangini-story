# Tarangini Packaging — A Company's Story

A one-page story of a fictional company, built from its raw filings
(`data/filings.json`, supplied with the project brief; company and figures
are made up).

## What the page does

1. **Summary first** — the nine-year arc in one paragraph, with key stats.
2. **Charts** — revenue and profit by financial year (hand-drawn SVG, no
   chart library), plus a cleaned table with margins and growth.
3. **Timeline** — every filing in date order, in plain language.
4. **Data problems** — seven issues found in the 19 filings and how each
   was handled.

## Architecture

- `data/filings.json` — the raw source data, untouched.
- `cleaning.js` — pure data-cleaning rules: parses both date formats,
  converts rupees/lakhs/crores to ₹ lakhs, removes the duplicate
  2018-19 accounts, lets the revised 2021-22 accounts supersede the
  original, detects the missing 2020-21 year, the suspected 2023-24
  unit error, and the loan repaid before it was registered.
  Nothing is silently corrected: fixable problems are fixed and
  documented; the rest are flagged on the page.
- `app.js` — renders hero, chart, table, timeline and issue cards
  entirely from the cleaned output. No figure is hard-coded in HTML.
- `tests/cleaning.test.mjs` — automated checks of the cleaning rules
  against the real data (`node tests/cleaning.test.mjs`).
- `ai-chats/` — the full AI conversation used to build this, as required
  by the brief.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
node tests/cleaning.test.mjs
```

Built by Bhumika Rupwani for the FileSure AI Builder project round.
