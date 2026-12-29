/* node --test — the print stylesheet.
 * The tool's whole job is a printable sheet. A @media print rule once hid #sheet-section
 * itself (it is a direct child of .wrap, caught by `.wrap > *`), so Print / Save PDF came
 * out blank — a visibility:visible rule cannot resurrect a display:none ancestor. These are
 * text assertions on the stylesheet, because node has no CSS engine: they pin the regression.
 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "..", "assets", "tool.css"), "utf8");
const printBlock = css.slice(css.indexOf("@media print"));

test("the print sheet section is never display:none'd by the children sweep", () => {
  // the rule that hides the chrome must exclude #sheet-section, or the whole sheet vanishes
  const sweep = /body > main > \.wrap > \*(:not\(#sheet-section\))?/.exec(printBlock);
  assert.ok(sweep, "expected a `body > main > .wrap > *` display:none rule in @media print");
  assert.ok(sweep[1], "the .wrap children sweep must be :not(#sheet-section), or print is blank");
});

test("the calibration bar is kept in the printout so printer scaling can be measured", () => {
  // the ruler the UI tells users to "measure after printing" must not be display:none'd
  const hideRule = /([^{}]*)\{\s*display:none !important;/.exec(printBlock);
  assert.ok(hideRule, "expected a display:none !important rule in @media print");
  assert.ok(!/\.prule\b/.test(hideRule[1]), "the .prule calibration bar must print, not be hidden");
});
