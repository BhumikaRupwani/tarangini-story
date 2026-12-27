import assert from "node:assert";
import { readFileSync } from "node:fs";
import { cleanFilings, parseFiledDate, toLakhs } from "../cleaning.js";

const raw = JSON.parse(readFileSync(new URL("../data/filings.json", import.meta.url)));
const { years, issues, timeline, missing } = cleanFilings(raw);

assert.equal(parseFiledDate("29/10/2019"), "2019-10-29");
assert.equal(toLakhs(1840000, "rupees"), 18.4);
assert.equal(toLakhs(6.38, "crores"), 638);

// Duplicate removed: 19 raw filings -> 18 timeline events
assert.equal(raw.filings.length, 19);
assert.equal(timeline.length, 18);

// 8 account years, 2020-21 missing
assert.equal(years.length, 8);
assert.deepEqual(missing, ["2020-21"]);

// Revised 2021-22 wins
const y2122 = years.find((y) => y.year === "2021-22");
assert.equal(y2122.revenueLakhs, 412.9);
assert.equal(y2122.profitLakhs, 29.8);

// First and last years
assert.equal(years[0].revenueLakhs, 18.4);
assert.equal(years[0].profitLakhs, -3.1);
assert.equal(years.at(-1).revenueLakhs, 1124.6);
assert.equal(years.at(-1).profitLakhs, 102.3);

// 2023-24 flagged, not corrected
const y2324 = years.find((y) => y.year === "2023-24");
assert.equal(y2324.revenueLakhs, 8.91);
assert.equal(y2324.suspectedUnitError, true);

// All seven problems surfaced
const ids = issues.map((i) => i.id).sort();
assert.deepEqual(ids, [
  "duplicate-2018-19",
  "loan-dates",
  "missing-year",
  "mixed-units",
  "out-of-order",
  "revised-2021-22",
  "suspected-unit-error",
]);

console.log("All cleaning tests passed:", years.length, "years,", issues.length, "issues");
