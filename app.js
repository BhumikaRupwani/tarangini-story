import { cleanFilings, formatLakhs, toLakhs } from "./cleaning.js";

const res = await fetch("data/filings.json");
const data = cleanFilings(await res.json());
const { years, timeline, issues, missing } = data;

let viewAsCrores = false;

// ---------- Hero summary (computed, not hard-coded) ----------
const first = years[0];
const last = years[years.length - 1];
const multiple = (last.revenueLakhs / first.revenueLakhs).toFixed(0);
document.querySelector("#lede").innerHTML =
  `In ${first.year} Tarangini earned <strong>${formatLakhs(first.revenueLakhs)}</strong> and lost money. ` +
  `Nine years later it earned <strong>${formatLakhs(last.revenueLakhs)}</strong> with ` +
  `<strong>${formatLakhs(last.profitLakhs)}</strong> profit — about <strong>${multiple}×</strong> the revenue. ` +
  `In between: a funding round, a ₹1.20 Cr loan, a loss-making dip, a director change, one missing year, and records that don't all agree with each other.`;

const dip = years.reduce((a, b) => (b.profitLakhs < a.profitLakhs ? b : a));
const stats = [
  [formatLakhs(last.revenueLakhs), `Revenue ${last.year}`],
  [formatLakhs(last.profitLakhs), `Profit ${last.year}`],
  [`${multiple}×`, `Revenue growth since ${first.year}`],
  [formatLakhs(dip.profitLakhs), `Worst year (${dip.year})`],
  [`${issues.length}`, "Data problems found"],
];
document.querySelector("#stats").innerHTML = stats
  .map(([v, l]) => `<div class="stat"><span class="value">${v}</span><span class="label">${l}</span></div>`)
  .join("");

// ---------- Chart (hand-drawn SVG, no library) ----------
function chartRows() {
  // Insert the missing year as an empty slot so the gap is visible.
  const rows = [];
  const start = Number(years[0].year.slice(0, 4));
  const end = Number(years[years.length - 1].year.slice(0, 4));
  for (let y = start; y <= end; y++) {
    const label = `${y}-${String(y + 1).slice(2)}`;
    const found = years.find((r) => r.year === label);
    if (!found) { rows.push({ year: label, missing: true }); continue; }
    const factor = viewAsCrores && found.suspectedUnitError ? 100 : 1;
    rows.push({ ...found, revenueLakhs: found.revenueLakhs * factor, profitLakhs: found.profitLakhs * factor });
  }
  return rows;
}

function renderChart() {
  const rows = chartRows();
  const W = 820, H = 380, padL = 58, padR = 14, padT = 34, padB = 46;
  const max = Math.max(...rows.filter((r) => !r.missing).map((r) => r.revenueLakhs)) * 1.12;
  const min = Math.min(0, ...rows.filter((r) => !r.missing).map((r) => r.profitLakhs)) * 1.6;
  const x = (i) => padL + (i + 0.5) * ((W - padL - padR) / rows.length);
  const y = (v) => padT + ((max - v) / (max - min)) * (H - padT - padB);
  const slot = (W - padL - padR) / rows.length;
  const barW = Math.min(30, slot * 0.34);

  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart of revenue and profit by financial year">`;
  svg += `<defs><pattern id="hatch" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#f7e8cf"/><rect width="3" height="6" fill="#c47b12"/></pattern></defs>`;

  // Gridlines every ₹200 lakh
  for (let v = 0; v <= max; v += 200) {
    svg += `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="#e6dfcd"/>`;
    svg += `<text x="${padL - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#5b6b62" font-family="system-ui">₹${v}L</text>`;
  }
  svg += `<line x1="${padL}" x2="${W - padR}" y1="${y(0)}" y2="${y(0)}" stroke="#17251f" stroke-width="1.4"/>`;

  rows.forEach((r, i) => {
    const cx = x(i);
    svg += `<text x="${cx}" y="${H - 24}" text-anchor="middle" font-size="12.5" fill="#37463d" font-family="system-ui">${r.year}</text>`;
    if (r.missing) {
      svg += `<rect x="${cx - barW}" y="${y(max * 0.32)}" width="${barW * 2}" height="${y(0) - y(max * 0.32)}" fill="none" stroke="#c9bfa4" stroke-dasharray="5 5" rx="4"/>`;
      svg += `<text x="${cx}" y="${y(max * 0.36)}" text-anchor="middle" font-size="11.5" fill="#8a7d5c" font-family="system-ui">no accounts</text>`;
      svg += `<text x="${cx}" y="${y(max * 0.36) + 15}" text-anchor="middle" font-size="11.5" fill="#8a7d5c" font-family="system-ui">filed</text>`;
      return;
    }
    const flagged = r.suspectedUnitError && !viewAsCrores;
    const revFill = flagged ? "url(#hatch)" : "#0e6b5c";
    svg += `<rect x="${cx - barW - 2}" y="${y(r.revenueLakhs)}" width="${barW}" height="${Math.max(2, y(0) - y(r.revenueLakhs))}" fill="${revFill}" rx="3"><title>${r.year} revenue ${formatLakhs(r.revenueLakhs)}${flagged ? " (as filed; suspected unit error)" : ""}</title></rect>`;
    const pTop = y(Math.max(0, r.profitLakhs));
    const pH = Math.max(2, Math.abs(y(r.profitLakhs) - y(0)));
    const pFill = flagged ? "url(#hatch)" : r.profitLakhs < 0 ? "#b3402a" : "#57a773";
    svg += `<rect x="${cx + 2}" y="${pTop}" width="${barW}" height="${pH}" fill="${pFill}" rx="3"><title>${r.year} profit ${formatLakhs(r.profitLakhs)}</title></rect>`;
    svg += `<text x="${cx - barW / 2 - 2}" y="${y(r.revenueLakhs) - 7}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0e6b5c" font-family="system-ui">${formatLakhs(r.revenueLakhs)}</text>`;
    if (flagged) {
      svg += `<text x="${cx}" y="${y(0) - 34}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#c47b12" font-family="system-ui">⚠ as filed:</text>`;
      svg += `<text x="${cx}" y="${y(0) - 19}" text-anchor="middle" font-size="11.5" fill="#c47b12" font-family="system-ui">8.91 “lakhs”</text>`;
    }
  });

  svg += "</svg>";
  document.querySelector("#chart").innerHTML = svg;
}

// ---------- Table ----------
function renderTable() {
  const rows = chartRows();
  let prevRevenue = null;
  document.querySelector("#years-table tbody").innerHTML = rows.map((r) => {
    if (r.missing) {
      prevRevenue = null;
      return `<tr><td>${r.year}</td><td colspan="4" style="text-align:left;color:#8a7d5c">No accounts in the filings — gap shown, nothing invented</td></tr>`;
    }
    const margin = ((r.profitLakhs / r.revenueLakhs) * 100).toFixed(1) + "%";
    const change = prevRevenue === null ? "—" : `${r.revenueLakhs >= prevRevenue ? "+" : ""}${(((r.revenueLakhs - prevRevenue) / prevRevenue) * 100).toFixed(0)}%`;
    prevRevenue = r.revenueLakhs;
    const flag = r.suspectedUnitError && !viewAsCrores;
    return `<tr>
      <td>${r.year}${r.revised ? " (revised)" : ""}</td>
      <td class="${flag ? "flag" : ""}">${formatLakhs(r.revenueLakhs)}${flag ? " ⚠" : ""}</td>
      <td class="${r.profitLakhs < 0 ? "neg" : ""}">${formatLakhs(r.profitLakhs)}</td>
      <td>${margin}</td><td>${change}</td></tr>`;
  }).join("");
}

// ---------- Timeline ----------
const byYear = Object.fromEntries(years.map((y) => [y.year, y]));
function describe(f) {
  switch (f.form) {
    case "Incorporation":
      return [`Founded with ₹${(f.capital_inr / 100000).toFixed(0)} lakh capital`,
        `Meera Joshi and Arvind Rao start Tarangini Packaging Private Limited.`];
    case "Accounts": {
      const row = byYear[f.financial_year];
      const isCurrent = row && row.sourceId === f.id;
      if (!isCurrent) return [`${f.financial_year} accounts — later revised`,
        `Originally filed as revenue ${formatLakhs(toLakhs(f.revenue, f.unit))}, profit ${formatLakhs(toLakhs(f.profit, f.unit))}; a revised filing replaced these figures (see below).`];
      const story = {
        "2016-17": "First year: small revenue and a loss, as most new companies start.",
        "2017-18": "Revenue jumps more than 5× and the company turns profitable.",
        "2018-19": "Growth continues; profit more than quadruples.",
        "2019-20": "The dip: revenue falls and the company swings to its biggest loss.",
        "2021-22": "Recovery after the missing year — revenue passes ₹4 crore (revised figures).",
        "2022-23": "Steady growth past ₹6 crore, now with five shareholders.",
        "2023-24": "⚠ Filed as 8.91 “lakhs”, which breaks the trend — likely a unit error. Flagged, not corrected.",
        "2024-25": "Best year yet: revenue crosses ₹11 crore with over ₹1 crore profit.",
      }[f.financial_year] ?? "";
      return [`${f.financial_year} accounts${row.revised ? " (revised)" : ""}: ${formatLakhs(row.revenueLakhs)} revenue, ${formatLakhs(row.profitLakhs)} profit`, story];
    }
    case "Annual return":
      return [`${f.financial_year} annual return`, `${f.shareholders} shareholders on record.`];
    case "Share allotment":
      return [`Raised ${formatLakhs(f.raised_inr / 100000)}`,
        `${f.shares.toLocaleString("en-IN")} new shares allotted — fresh money into the company.`];
    case "Loan registered":
      return [`${formatLakhs(f.amount_inr / 100000)} loan registered`,
        `Borrowing from ${f.lender} recorded. ⚠ The repayment below is dated before this registration.`];
    case "Loan repaid":
      return [`⚠ ${formatLakhs(f.amount_inr / 100000)} loan repaid`,
        `Repayment to ${f.lender} — but dated June 2019, before the loan's January 2020 registration. Flagged as inconsistent.`];
    case "Director left":
      return [`${f.name} leaves as director`, `One of the two founders steps down during the loss-making period.`];
    case "Director joined":
      return [`${f.name} joins as director`, `Joins the same day Arvind Rao leaves — a handover, not a gap.`];
    default:
      return [f.form, ""];
  }
}

document.querySelector("#timeline").innerHTML = timeline.map((f) => {
  const [title, body] = describe(f);
  const warn = title.includes("⚠") || body.includes("⚠");
  const when = new Date(f.filedISO + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return `<li class="${warn ? "warn" : ""}"><span class="when">${when} · ${f.id}</span><h3>${title}</h3><p>${body}</p></li>`;
}).join("");

// ---------- Issues ----------
const tagLabel = { fixed: "Fixed safely", flagged: "Flagged, not hidden", info: "Handled" };
document.querySelector("#issues").innerHTML = issues.map((i) => `
  <article class="issue">
    <span class="tag ${i.severity}">${tagLabel[i.severity]}</span>
    <h3>${i.title}</h3>
    <p>${i.detail}</p>
    <p class="handling"><strong>How handled:</strong> ${i.handling}</p>
  </article>`).join("");

// ---------- Toggle ----------
const btn = document.querySelector("#toggle-unit");
btn.addEventListener("click", () => {
  viewAsCrores = !viewAsCrores;
  btn.setAttribute("aria-pressed", String(viewAsCrores));
  btn.textContent = viewAsCrores
    ? "Back to as-filed 2023-24 (8.91 lakhs)"
    : "View 2023-24 as ₹8.91 crore (likely unit error)";
  renderChart();
  renderTable();
});

renderChart();
renderTable();
