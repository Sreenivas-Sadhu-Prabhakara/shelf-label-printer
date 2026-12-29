/* node --test — the label engine.
 * Each case is one of the ways this tool could mislead a shopkeeper, with the figure worked
 * out by hand and asserted as an exact integer in minor units (paise / centavos).
 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../assets/labels.js");

const INR = L.COUNTRIES.IN;   // for money() formatting
const PHP = L.COUNTRIES.PH;

/* ============ WAY 1: a wrong per-100 unit price (bad division / wrong unit base) ========= */

test("per-100 unit price is exact, from grams, millilitres and kilograms alike", () => {
  // 250 g at ₹75.00 -> ₹30.00 / 100 g  (7500 * 100 / 250)
  assert.deepEqual(L.unitPricePer100(7500, L.parseQuantity("250", "g").base, "mass"),
    { perMinor: 3000, basisUnit: "g", tiny: false });
  // 500 ml at ₹120.00 -> ₹24.00 / 100 ml
  assert.equal(L.unitPricePer100(12000, L.parseQuantity("500", "ml").base, "volume").perMinor, 2400);
  // 1 kg at ₹99.00 -> ₹9.90 / 100 g  (entered in kg, still per 100 g)
  assert.equal(L.unitPricePer100(9900, L.parseQuantity("1", "kg").base, "mass").perMinor, 990);
  // count items and blank quantities have no per-100 price (never a misleading 0)
  assert.equal(L.unitPricePer100(5000, 12, "count"), null);
  assert.equal(L.unitPricePer100(5000, null, "mass"), null);
});

test("the unit price rounds half up, and names the rounding when an amount vanishes", () => {
  // 200 g at ₹7.33 -> 3.665 -> ₹3.67 / 100 g, rounded half up
  assert.equal(L.unitPricePer100(733, L.parseQuantity("200", "g").base, "mass").perMinor, 367);
  // 300 kg at ₹1.00 -> ₹0.000033… / 100 g: rounds below a paisa. Must flag "tiny", never "0.00".
  const tiny = L.unitPricePer100(100, L.parseQuantity("300", "kg").base, "mass");
  assert.equal(tiny.perMinor, 0);
  assert.equal(tiny.tiny, true);
});

/* ============ WAY 2: a typed amount silently corrupted by comma handling (trap 25) ======= */

test("commas are a thousands separator only when well-formed; junk is refused", () => {
  assert.equal(L.parseMinor("1,00,000", 2).minor, 10000000);   // Indian grouping, ₹1,00,000.00
  assert.equal(L.parseMinor("100,000", 2).minor, 10000000);    // international grouping
  assert.equal(L.parseMinor("1,234.50", 2).minor, 123450);
  assert.match(L.parseMinor("1,5", 2).error, /thousands grouping/);     // not 15
  assert.match(L.parseMinor("80,50", 2).error, /thousands grouping/);   // decimal comma, not 8050
  assert.match(L.parseMinor("1,00,00", 2).error, /thousands grouping/); // misplaced group
  assert.match(L.parseMinor("1.2.3", 2).error, /more than one decimal/);
  assert.match(L.parseMinor("12.345", 2).error, /more than 2 decimal places/);
  assert.equal(L.parseMinor("", 2).empty, true);
});

test("every value the tool writes back into a form round-trips through the same parser", () => {
  for (const v of [0, 1, 50, 123450, 10000000, 99999]) {
    const s = L.formatMinor(v, 2);
    assert.equal(L.parseMinor(s, 2).minor, v, "round-trip " + v + " via “" + s + "”");
  }
  // 0.1 + 0.2 in paise is exactly 30 — no binary-float creep
  assert.equal(L.parseMinor("0.1", 2).minor + L.parseMinor("0.2", 2).minor, 30);
});

/* ============ WAY 3: a wrong/invalid barcode drawn as if it were real =================== */

test("a build refuses a barcode whose check digit is wrong, and keeps a valid one", () => {
  const good = L.build({ country: "IN", name: "Soap", qtyText: "100", unitId: "g",
    priceText: "40", mrpText: "45", barcodeText: "5901234123457" });
  assert.equal(good.ok, true);
  assert.equal(good.label.barcode, "5901234123457");

  const bad = L.build({ country: "IN", name: "Soap", qtyText: "100", unitId: "g",
    priceText: "40", mrpText: "45", barcodeText: "5901234123450" });
  assert.equal(bad.ok, false);
  assert.match(bad.errors.join(" "), /Barcode:.*scan as the wrong product/);
});

/* ============ WAY 4: a selling price above the MRP printed as if it were allowed ========= */

test("India: a selling price above the MRP is refused, with the enactment named", () => {
  const over = L.build({ country: "IN", name: "Oil", qtyText: "1", unitId: "l",
    priceText: "160", mrpText: "150" });
  assert.equal(over.ok, false);
  assert.match(over.errors.join(" "), /above the MRP/);
  assert.match(over.errors.join(" "), /Legal Metrology Act, 2009/);

  const atMrp = L.build({ country: "IN", name: "Oil", qtyText: "1", unitId: "l",
    priceText: "150", mrpText: "150" });
  assert.equal(atMrp.ok, true);                       // equal to MRP is allowed
  assert.equal(atMrp.label.mrpDisplay, "₹150.00");
  assert.equal(atMrp.label.priceDisplay, "₹150.00");
});

/* ============ WAY 5: the Philippines tag shown with an MRP, or India fields leaking ===== */

test("Philippines mode prints no MRP, one peso price, and names RA 7394", () => {
  const r = L.build({ country: "PH", name: "Bigas", qtyText: "1", unitId: "kg",
    priceText: "55", origin: "Vietnam", vegDot: "veg" });
  assert.equal(r.ok, true);
  assert.equal(r.label.mrpDisplay, null);             // no MRP in PH
  assert.equal(r.label.priceLabel, "Price");
  assert.equal(r.label.priceDisplay, "₱55.00");
  assert.equal(r.label.origin, null);                 // India-only fields do not leak into PH
  assert.equal(r.label.vegDot, "none");
  assert.equal(r.label.unitPrice, "₱5.50 per 100 g");  // optional per-100, still exact
  assert.match(r.notices.join(" "), /most you may charge/);
  assert.match(r.notices.join(" "), /Republic Act No\. 7394/);
});

test("India prints the MRP, selling price and per-100 price, and the veg dot it was given", () => {
  const r = L.build({ country: "IN", name: "Toor Dal", qtyText: "500", unitId: "g",
    priceText: "90", mrpText: "100", vegDot: "nonveg", origin: "India" });
  assert.equal(r.ok, true);
  assert.equal(r.label.mrpDisplay, "₹100.00");
  assert.equal(r.label.priceDisplay, "₹90.00");
  assert.equal(r.label.unitPrice, "₹18.00 per 100 g");  // 9000 * 100 / 500
  assert.equal(r.label.vegDot, "nonveg");
  assert.equal(r.label.origin, "India");
});

/* ============ WAY 6: a missing figure read as "all clear" / an invented requirement ===== */

test("missing name or price is a loud failure, never a blank label", () => {
  const r = L.build({ country: "IN", qtyText: "100", unitId: "g" });
  assert.equal(r.ok, false);
  assert.match(r.errors.join(" "), /Enter the product name/);
  assert.match(r.errors.join(" "), /Enter the selling price/);
});

test("a combination pack and a blank quantity suppress the unit price — and SAY why", () => {
  const combo = L.build({ country: "IN", name: "Gift box", priceText: "250", mrpText: "299",
    qtyText: "1", unitId: "pc", combinationPack: true });
  assert.equal(combo.ok, true);
  assert.equal(combo.label.unitPrice, null);
  assert.match(combo.notices.join(" "), /combination \/ group pack/);

  const noQty = L.build({ country: "IN", name: "Loose item", priceText: "20", mrpText: "25" });
  assert.equal(noQty.ok, true);
  assert.equal(noQty.label.unitPrice, null);
  assert.match(noQty.notices.join(" "), /does not decide whether one is required/);
});

test("an unknown unit or country is refused, never defaulted (trap 12)", () => {
  assert.match(L.build({ country: "IN", name: "x", priceText: "5", qtyText: "1",
    unitId: "— pick a unit —" }).errors.join(" "), /Unknown unit/);
  assert.match(L.build({ country: "ZZ", name: "x", priceText: "5" }).errors.join(" "), /Unknown country/);
});

/* ============ formatting and the law object ============================================= */

test("money uses lakh grouping for India and plain thousands for the Philippines", () => {
  assert.equal(L.money(12345678, INR), "₹1,23,456.78");
  assert.equal(L.money(12345678, PHP), "₱123,456.78");
  assert.equal(L.formatBase(L.parseQuantity("1.5", "kg").base, L.unit("kg")), "1.5 kg");
  assert.equal(L.formatBase(L.parseQuantity("250", "g").base, L.unit("g")), "250 g");
});

test("the law object names enactments and states no rule number, schedule or penalty", () => {
  const all = JSON.stringify(L.LAW) + JSON.stringify(L.LABEL);
  assert.ok(L.LAW.in.includes("The Legal Metrology Act, 2009"));
  assert.ok(L.LAW.ph.join(" ").includes("Republic Act No. 7394"));
  assert.doesNotMatch(all, /[Rr]ule\s*\d/);
  assert.doesNotMatch(all, /[Ss]chedule\s*[IVX0-9]/);
  assert.doesNotMatch(all, /₹\s*\d|₱\s*\d|Rs\.?\s*\d|PHP\s*\d/);  // no penalty amounts
  assert.match(L.LABEL.note, /Not a prescribed form/);
});
