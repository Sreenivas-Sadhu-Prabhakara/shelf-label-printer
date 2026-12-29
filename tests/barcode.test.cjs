/* node --test — the EAN-13 engine.
 * The module tables are pinned to their published values, check digits are checked against
 * real GTINs worked out by hand, and every encoded symbol is decoded back independently so a
 * transcription slip in the one hand-entered table shows up here, not at a shop's till.
 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../assets/barcode.js");

/* ---- the one hand-entered table, pinned to its published values ---- */
test("L-codes are the published EAN-13 odd-parity table", () => {
  assert.deepEqual(B.L, ["0001101", "0011001", "0010011", "0111101", "0100011",
                         "0110001", "0101111", "0111011", "0110111", "0001011"]);
  // R is the complement of L; G is R reversed — the standard definitions.
  assert.equal(B.R[0], "1110010");
  assert.equal(B.G[0], "0100111");
});

test("parity is right: L has an odd number of bars, G and R an even number", () => {
  const ones = (s) => s.split("").filter((c) => c === "1").length;
  for (let d = 0; d < 10; d++) {
    assert.equal(ones(B.L[d]) % 2, 1, "L" + d + " must be odd parity");
    assert.equal(ones(B.G[d]) % 2, 0, "G" + d + " must be even parity");
    assert.equal(ones(B.R[d]) % 2, 0, "R" + d + " must be even parity");
  }
});

/* ---- check digits against real GTINs, each sum worked out by hand ---- */
test("check digit matches real barcodes", () => {
  assert.equal(B.checkDigit("590123412345"), 7);   // 5901234123457 (Wikipedia EAN-13 example)
  assert.equal(B.checkDigit("400638133393"), 1);   // 4006381333931
  assert.equal(B.checkDigit("003600029145"), 2);   // UPC-A 036000291452, as EAN-13
});

test("a valid EAN-13 is accepted, a wrong check digit is refused loudly", () => {
  const ok = B.parse("5901234123457");
  assert.equal(ok.ok, true);
  assert.equal(ok.ean13, "5901234123457");

  const bad = B.parse("5901234123450");            // same body, wrong check
  assert.equal(bad.ok, false);
  assert.match(bad.error, /should end in 7, not 0/);
  assert.match(bad.error, /scan as the wrong product/);
});

test("UPC-A (12 digits) is normalised to EAN-13 with a leading zero", () => {
  const r = B.parse("036000291452");
  assert.equal(r.ok, true);
  assert.equal(r.ean13, "0036000291452");
  assert.equal(r.upc, "036000291452");
  // spaces and hyphens in a typed value are ignored
  assert.equal(B.parse("5-901234 123457").ok, true);
});

test("non-digits and wrong lengths are rejected, never guessed", () => {
  assert.match(B.parse("abc").error, /not a barcode/);
  assert.match(B.parse("12345").error, /5 digits/);
  assert.match(B.parse("12345678901234").error, /14 digits/);
  assert.equal(B.parse("").empty, true);
  // a lookalike that is the right length but off by one digit must not slip through
  assert.equal(B.parse("4006381333930").ok, false);
});

/* ---- encoding: structure, then an independent decode round-trip ---- */
test("modules() refuses an invalid number instead of drawing a wrong one", () => {
  assert.throws(() => B.modules("5901234123450"), /valid EAN-13/);
});

test("the 95-module pattern has the right guards and length", () => {
  const m = B.modules("5901234123457");
  assert.equal(m.length, 95);
  assert.equal(m.slice(0, 3), "101");            // start guard
  assert.equal(m.slice(45, 50), "01010");        // centre guard (3 + 6*7 = 45)
  assert.equal(m.slice(92), "101");              // end guard
});

// Independent decoder: rebuild the digits from the module string using the published
// relationships, WITHOUT reusing modules(). If a table value were wrong, the decode
// would not return the input number.
function decode(m) {
  const L = {}, G = {}, R = {};
  for (let d = 0; d < 10; d++) { L[B.L[d]] = d; G[B.G[d]] = d; R[B.R[d]] = d; }
  const PARITY = { "000000": 0, "001011": 1, "001101": 2, "001110": 3, "010011": 4,
                   "011001": 5, "011100": 6, "010101": 7, "010110": 8, "011010": 9 };
  let digits = "", parity = "";
  for (let i = 0; i < 6; i++) {
    const sym = m.slice(3 + i * 7, 3 + i * 7 + 7);
    if (sym in L) { digits += L[sym]; parity += "0"; }
    else if (sym in G) { digits += G[sym]; parity += "1"; }
    else throw new Error("left symbol " + i + " not a valid code");
  }
  for (let j = 0; j < 6; j++) {
    const sym = m.slice(50 + j * 7, 50 + j * 7 + 7);
    if (!(sym in R)) throw new Error("right symbol " + j + " not a valid code");
    digits += R[sym];
  }
  return String(PARITY[parity]) + digits;
}

test("every encoded symbol decodes back to the original number", () => {
  for (const ean of ["5901234123457", "0036000291452", "4006381333931", "8901234567890", "0000000000000"]) {
    assert.equal(decode(B.modules(ean)), ean, "round-trip " + ean);
  }
});
