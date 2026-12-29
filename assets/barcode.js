/* shelf-label-printer — EAN-13 / UPC-A barcode engine. Pure: no DOM, no network.
 *
 * What it does, and nothing else:
 *   - validates a retail barcode (GTIN-13 / GTIN-12) the operator read off the pack,
 *     including its check digit, and REFUSES anything whose check digit is wrong;
 *   - returns the 95-module black/white pattern for a valid EAN-13 so the UI can draw it.
 *
 * Why it refuses a bad check digit instead of drawing it anyway: a shelf-label barcode that
 * encodes the wrong number scans at the till as the wrong product. A barcode that looks
 * real but is wrong is worse than no barcode — so this tool draws nothing until the number
 * checks out (BRIEF trap 6, trap 11).
 *
 * The module tables: only the ten L-codes (odd parity) are transcribed by hand. The R-codes
 * are the bitwise complement of the L-codes, and the G-codes (even parity) are the R-codes
 * reversed — both are the standard EAN definitions, so the whole encoding stands or falls on
 * the one L table, which the tests pin to its published values.
 */
(function (root) {
  "use strict";

  // L-code (odd parity), digits 0..9. The one hand-entered table; tests pin each value.
  var L = ["0001101", "0011001", "0010011", "0111101", "0100011",
           "0110001", "0101111", "0111011", "0110111", "0001011"];

  function complement(s) { return s.replace(/[01]/g, function (c) { return c === "0" ? "1" : "0"; }); }
  function reverse(s) { return s.split("").reverse().join(""); }

  var R = L.map(complement);          // right-hand codes
  var G = R.map(reverse);             // left-hand even-parity codes

  // First digit -> which of the six left digits use G (1) rather than L (0).
  var PARITY = ["000000", "001011", "001101", "001110", "010011",
                "011001", "011100", "010101", "010110", "011010"];

  // Mod-10 check digit of a GTIN body (digits as a string, without the check digit).
  // From the right: weights 3,1,3,1,... (EAN-13 weights the rightmost body digit by 3).
  function checkDigit(body) {
    var sum = 0, w = 3;
    for (var i = body.length - 1; i >= 0; i--) {
      sum += (body.charCodeAt(i) - 48) * w;
      w = w === 3 ? 1 : 3;
    }
    return (10 - (sum % 10)) % 10;
  }

  /* Validate what the operator typed.
     Accepts a 13-digit EAN-13, or a 12-digit UPC-A (normalised to EAN-13 by a leading 0).
     Spaces and hyphens in the typed value are ignored. Returns:
       { ok:true,  ean13, upc (or null), typedCheck, computedCheck }
       { ok:false, error }                                      */
  function parse(text) {
    var raw = String(text == null ? "" : text).trim();
    if (raw === "") return { ok: false, empty: true, error: "No barcode entered." };
    var s = raw.replace(/[\s-]/g, "");
    if (!/^\d+$/.test(s)) {
      return { ok: false, error: "“" + raw + "” is not a barcode. A retail barcode is 12 or 13 digits." };
    }
    var upc = null;
    if (s.length === 12) { upc = s; s = "0" + s; }      // UPC-A -> EAN-13
    if (s.length !== 13) {
      return { ok: false, error: "“" + raw + "” is " + s.length + " digits. A retail barcode is 12 (UPC-A) or 13 (EAN-13) digits." };
    }
    var body = s.slice(0, 12), typed = s.charCodeAt(12) - 48, computed = checkDigit(body);
    if (typed !== computed) {
      return { ok: false,
        error: "Check digit is wrong: “" + raw + "” should end in " + computed + ", not " + typed +
          ". Re-read the barcode — this number would scan as the wrong product." };
    }
    return { ok: true, ean13: s, upc: upc, typedCheck: typed, computedCheck: computed };
  }

  /* The 95-module pattern for a valid EAN-13, "1"=bar, "0"=space, left to right:
       start 101 · six left digits (L/G per first digit) · centre 01010 · six right digits (R) · end 101.
     Throws if given anything parse() would reject, so a bad number can never reach a drawing. */
  function modules(ean13) {
    var p = parse(ean13);
    if (!p.ok) throw new Error("modules() needs a valid EAN-13: " + p.error);
    var s = p.ean13, first = s.charCodeAt(0) - 48, par = PARITY[first];
    var out = "101";
    for (var i = 1; i <= 6; i++) {
      var d = s.charCodeAt(i) - 48;
      out += par.charAt(i - 1) === "1" ? G[d] : L[d];
    }
    out += "01010";
    for (var j = 7; j <= 12; j++) out += R[s.charCodeAt(j) - 48];
    out += "101";
    return out;
  }

  var api = { L: L, G: G, R: R, PARITY: PARITY, checkDigit: checkDigit, parse: parse, modules: modules };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ShelfBarcode = api;
})(typeof self !== "undefined" ? self : this);
