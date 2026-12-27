// Data-cleaning rules for Tarangini Packaging filings.
// Every rule is explicit so a reviewer can see exactly what was changed,
// what was only flagged, and what was left alone.

export const UNIT_TO_LAKHS = {
  rupees: 1 / 100000,
  lakhs: 1,
  crores: 100,
};

export function parseFiledDate(value) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const m = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

export function toLakhs(value, unit) {
  const factor = UNIT_TO_LAKHS[unit];
  if (factor === undefined) throw new Error(`Unknown unit: ${unit}`);
  // Round to 2dp: 1840000 rupees must become exactly 18.4 lakhs,
  // not 18.400000000000002 from floating-point multiplication.
  return Math.round(value * factor * 100) / 100;
}

export function cleanFilings(raw) {
  const issues = [];
  const filings = raw.filings.map((f) => ({ ...f, filedISO: parseFiledDate(f.filed) }));

  // 1. Filings arrive out of order -> sort by filed date for the timeline.
  const sorted = [...filings].sort((a, b) => a.filedISO.localeCompare(b.filedISO));
  if (filings.some((f, i) => f.id !== sorted[i].id)) {
    issues.push({
      id: "out-of-order",
      title: "Filings out of chronological order",
      detail: "The JSON is not sorted by filed date (for example, the 2019 loan repayment appears after the 2022 revised accounts).",
      handling: "Sorted by filed date for the timeline. No dates were changed.",
      severity: "info",
    });
  }

  // 2. Duplicate accounts: same id + same figures, different date format.
  const seen = new Map();
  const deduped = [];
  for (const f of sorted) {
    const key = `${f.id}|${f.form}|${f.financial_year}|${f.revenue ?? ""}|${f.profit ?? ""}`;
    if (seen.has(key)) {
      issues.push({
        id: "duplicate-2018-19",
        title: "Duplicate 2018-19 accounts",
        detail: `Filing ${f.id} appears twice with identical figures; one date is written 29/10/2019 and the other 2019-10-29.`,
        handling: "Counted once. Both date formats were parsed to the same day, which is how the duplicate was caught.",
        severity: "fixed",
      });
      continue;
    }
    seen.set(key, f);
    deduped.push(f);
  }

  // 3. Accounts series: normalise units, let "Revised" supersede the original.
  const accountsByYear = new Map();
  for (const f of deduped.filter((x) => x.form === "Accounts")) {
    const row = {
      year: f.financial_year,
      revenueLakhs: toLakhs(f.revenue, f.unit),
      profitLakhs: toLakhs(f.profit, f.unit),
      sourceId: f.id,
      filedISO: f.filedISO,
      revised: /revised/i.test(f.note ?? ""),
      rawUnit: f.unit,
      rawRevenue: f.revenue,
      rawProfit: f.profit,
    };
    const existing = accountsByYear.get(f.financial_year);
    if (existing && row.revised) {
      issues.push({
        id: "revised-2021-22",
        title: "2021-22 accounts were revised",
        detail: `Original (${existing.sourceId}): revenue ₹${existing.revenueLakhs} lakh, profit ₹${existing.profitLakhs} lakh. Revised (${row.sourceId}, filed later): revenue ₹${row.revenueLakhs} lakh, profit ₹${row.profitLakhs} lakh.`,
        handling: "The revised filing replaces the original everywhere on this page. The original is shown here only for transparency.",
        severity: "fixed",
      });
      accountsByYear.set(f.financial_year, row);
    } else if (!existing) {
      accountsByYear.set(f.financial_year, row);
    }
  }

  const years = [...accountsByYear.values()].sort((a, b) => a.year.localeCompare(b.year));

  // 4. Mixed units.
  const units = [...new Set(deduped.filter((f) => f.unit).map((f) => f.unit))];
  if (units.length > 1) {
    issues.push({
      id: "mixed-units",
      title: "Mixed units: rupees, lakhs and crores",
      detail: "2016-17 is in rupees, most years in lakhs, and 2022-23 in crores. Plotted raw, 2022-23 would look like the smallest year instead of one of the largest.",
      handling: "Every figure converted to ₹ lakhs before charting (₹1 lakh = ₹100,000; ₹1 crore = ₹100 lakh).",
      severity: "fixed",
    });
  }

  // 5. Missing financial year between first and last accounts.
  const startYear = Number(years[0].year.slice(0, 4));
  const endYear = Number(years[years.length - 1].year.slice(0, 4));
  const present = new Set(years.map((y) => Number(y.year.slice(0, 4))));
  const missing = [];
  for (let y = startYear; y <= endYear; y++) if (!present.has(y)) missing.push(`${y}-${String(y + 1).slice(2)}`);
  if (missing.length) {
    issues.push({
      id: "missing-year",
      title: `No accounts for ${missing.join(", ")}`,
      detail: "There is a gap between the 2019-20 and 2021-22 accounts. Nothing in the filings explains it.",
      handling: "Shown as a visible gap in the chart and timeline. No value was invented or interpolated.",
      severity: "flagged",
    });
  }

  // 6. Suspected unit error: a year that collapses >90% then rebounds >10x.
  for (let i = 1; i < years.length - 1; i++) {
    const prev = years[i - 1].revenueLakhs;
    const cur = years[i].revenueLakhs;
    const next = years[i + 1].revenueLakhs;
    if (cur < prev * 0.1 && next > cur * 10) {
      years[i].suspectedUnitError = true;
      issues.push({
        id: "suspected-unit-error",
        title: `${years[i].year} looks like a unit error`,
        detail: `Revenue is filed as ${years[i].rawRevenue} ${years[i].rawUnit} (₹${cur} lakh), between ₹${prev} lakh and ₹${next} lakh. Read as crores it would be ₹${cur * 100} lakh, which fits the trend.`,
        handling: "Not silently corrected. The chart defaults to the as-filed figure and offers a clearly labelled toggle to view the likely-crores reading.",
        severity: "flagged",
      });
    }
  }

  // 7. Loan repaid before it was registered.
  const loanReg = deduped.find((f) => f.form === "Loan registered");
  const loanRepaid = deduped.find((f) => f.form === "Loan repaid");
  if (loanReg && loanRepaid && loanRepaid.filedISO < loanReg.filedISO) {
    issues.push({
      id: "loan-dates",
      title: "Loan repaid before it was registered",
      detail: `The ₹${(loanReg.amount_inr / 100000).toFixed(0)} lakh ${loanReg.lender} loan is shown repaid on ${loanRepaid.filedISO} but only registered on ${loanReg.filedISO}.`,
      handling: "Both events are shown on the timeline with their filed dates and flagged. The order was not rearranged to make it look tidy.",
      severity: "flagged",
    });
  }

  return { company: raw.company, note: raw.note, timeline: deduped, years, issues, missing };
}

export function formatLakhs(lakhs) {
  const sign = lakhs < 0 ? "−" : "";
  const abs = Math.abs(lakhs);
  if (abs >= 100) return `${sign}₹${(abs / 100).toFixed(2)} Cr`;
  return `${sign}₹${abs.toFixed(1)} L`;
}
