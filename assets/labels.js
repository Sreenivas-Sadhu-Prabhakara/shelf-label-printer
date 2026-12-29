/* shelf-label-printer — the engine. Pure functions: no DOM, no storage, no network.
 *
 * What it computes, and nothing else:
 *   - the per-100 g / per-100 ml unit price of a packed item, in exact integer minor units
 *     (paise / centavos), from the price the customer actually pays — never binary floats;
 *   - whether a label can be printed at all, and REFUSES (loudly, never a blank label) when a
 *     required figure is missing, a selling price is above the MRP, or a barcode is wrong;
 *   - the exact strings a shelf label should carry in India (₹) and the Philippines (₱) mode.
 *
 * Rules this engine will not break:
 *   1. Money is integer minor units parsed by string surgery, so "1,200.07" is exactly 120007
 *      and never 120006.99… . A comma is accepted ONLY as a well-formed thousands separator
 *      (Indian 1,00,000 or international 100,000); anything else is refused with a message.
 *   2. A selling price above the MRP is refused, not printed — in India the MRP is the maximum
 *      retail price and charging above it is an offence under the Legal Metrology Act, 2009.
 *   3. It asserts nothing about WHEN a rule requires a unit price, a country of origin or a
 *      veg/non-veg mark. It names the enactments; the operator confirms what applies to them.
 *      No rule number, sub-rule, schedule, character height, tolerance or penalty appears here.
 *
 * Loaded as a browser global (window.ShelfLabels) and as a CommonJS module for node --test.
 */
(function (root) {
  "use strict";

  var Barcode = (typeof require === "function") ? require("./barcode.js")
    : (root.ShelfBarcode || null);

  function imul(a, b) {
    var r = a * b;
    if (!Number.isSafeInteger(r)) {
      throw new RangeError("That number is too large for this tool to hold exactly. Enter a smaller amount.");
    }
    return r;
  }
  var POW10 = [1, 10, 100, 1000, 10000, 100000, 1000000];

  /* ---- markets ---- */
  var COUNTRIES = {
    IN: { id: "IN", currency: "INR", symbol: "₹", minorName: "paise", group: "indian",
          name: "India", hasMrp: true, priceLabel: "Our price", unitWord: "per" },
    PH: { id: "PH", currency: "PHP", symbol: "₱", minorName: "centavos", group: "western",
          name: "Philippines", hasMrp: false, priceLabel: "Price", unitWord: "per" }
  };
  function country(id) { return Object.prototype.hasOwnProperty.call(COUNTRIES, id) ? COUNTRIES[id] : null; }

  /* ---- units: integer base units so quantity arithmetic is exact (mass mg, volume µl, count) ---- */
  var UNITS = [
    { id: "g",  symbol: "g",   name: "gram",       kind: "mass",   factor: 1000,    dp: 3 },
    { id: "kg", symbol: "kg",  name: "kilogram",   kind: "mass",   factor: 1000000, dp: 3 },
    { id: "ml", symbol: "ml",  name: "millilitre", kind: "volume", factor: 1000,    dp: 3 },
    { id: "l",  symbol: "l",   name: "litre",      kind: "volume", factor: 1000000, dp: 3 },
    { id: "pc", symbol: "pcs", name: "pieces",     kind: "count",  factor: 1,       dp: 0 }
  ];
  function unit(id) { for (var i = 0; i < UNITS.length; i++) if (UNITS[i].id === id) return UNITS[i]; return null; }
  // per-100 basis is stated in display units (g / ml); 100 of them is 100 * 1000 base units.
  var PER100_BASE = 100 * 1000;

  /* ---- the enactments, named, asserted about nothing ----
     This tool does NOT decide whether, or from what date, any of these requires a unit price,
     a country of origin or a veg/non-veg mark for a given commodity. That is for the rules and
     for your Legal Metrology / DTI office. No rule number or penalty appears anywhere. The one
     thing it does assert — that the MRP is the maximum retail price in India, and the tag price
     the maximum in the Philippines — is the long-standing core of both enactments. */
  var LAW = {
    in: ["The Legal Metrology Act, 2009", "The Legal Metrology (Packaged Commodities) Rules, 2011"],
    ph: ["Republic Act No. 7394, the Consumer Act of the Philippines (Articles 81 to 83)"],
    note: "Enactments named only. Confirm the current provisions, the prescribed unit price basis, " +
      "and whether a unit price, country of origin or veg/non-veg mark is required for your commodity."
  };

  /* ---- label layout — THIS TOOL'S OWN, millimetres, in ONE place ----
     These names match the CSS in tool.css, which holds the actual printed millimetres. This is
     a working shelf label, NOT a prescribed declaration or net-quantity statement under any
     enactment. Check it against the form that applies to you before relying on it. */
  var LABEL = {
    note: "This tool's own working shelf-label layout. Not a prescribed form or declaration.",
    sizes: [
      { id: "50x30", name: "50 × 30 mm (thermal)" },
      { id: "38x25", name: "38 × 25 mm (small thermal)" },
      { id: "a4-24", name: "A4 sheet, 24 per page (63 × 34 mm)" }
    ],
    rulerMm: 50
  };

  /* ---- exact money parsing with strict comma grouping (BRIEF trap 25) ----
     Text -> integer minor units at `dp` places. A comma is a thousands separator only when the
     whole integer part is a well-formed Indian (1,00,000) or international (100,000) grouping;
     a stray comma ("1,5", "80,50", "1,00,00") is refused, never silently stripped.
     Returns { minor, empty, error }; exactly one is meaningful. */
  function parseMinor(text, dp) {
    var raw = String(text == null ? "" : text).trim();
    if (raw === "") return { minor: null, empty: true, error: null };
    var s = raw.replace(/^[₹₱]\s*/, "");
    function bad(why) { return { minor: null, empty: false, error: "“" + raw + "” " + why }; }
    if (!/^[0-9.,]+$/.test(s)) return bad("is not an amount. Use digits, one decimal point, and commas only as thousands separators.");
    var dotParts = s.split(".");
    if (dotParts.length > 2) return bad("has more than one decimal point.");
    var intPart = dotParts[0], frac = dotParts.length === 2 ? dotParts[1] : "";
    if (frac.indexOf(",") >= 0) return bad("has a comma after the decimal point.");
    if (!/^\d*$/.test(frac)) return bad("has a stray character after the decimal point.");
    if (frac.length > dp) return bad("has more than " + dp + " decimal place" + (dp === 1 ? "" : "s") + ".");
    if (intPart === "") intPart = "0";
    var intDigits;
    if (intPart.indexOf(",") < 0) {
      if (!/^\d+$/.test(intPart)) return bad("is not an amount.");
      intDigits = intPart;
    } else {
      var intl = /^\d{1,3}(,\d{3})+$/;
      var indian = /^\d{1,2}(,\d{2})*,\d{3}$/;
      if (!intl.test(intPart) && !indian.test(intPart)) {
        return bad("has commas that are not a valid thousands grouping (use 1,00,000 or 100,000).");
      }
      intDigits = intPart.replace(/,/g, "");
    }
    var digits = (intDigits + (frac + "0000000000").slice(0, dp)).replace(/^0+(?=\d)/, "");
    if (digits.length > 14) return bad("is too large to hold exactly.");
    return { minor: parseInt(digits, 10), empty: false, error: null };
  }

  /* Integer minor units -> plain decimal string at dp places (no grouping). Round-trips back
     through parseMinor unchanged — this is what pre-fills every edit form (BRIEF trap 25). */
  function formatMinor(minor, dp) {
    if (minor == null) return "";
    var neg = minor < 0, s = String(Math.abs(minor));
    if (dp === 0) return (neg ? "-" : "") + s;
    while (s.length <= dp) s = "0" + s;
    return (neg ? "-" : "") + s.slice(0, s.length - dp) + "." + s.slice(s.length - dp);
  }

  function groupDigits(intPart, style) {
    var s = String(intPart);
    if (style !== "indian") return s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    if (s.length <= 3) return s;
    var head = s.slice(0, s.length - 3), tail = s.slice(s.length - 3), out = "";
    while (head.length > 2) { out = "," + head.slice(head.length - 2) + out; head = head.slice(0, head.length - 2); }
    return head + out + "," + tail;
  }

  /* Integer minor units -> "₹1,234.50". Always exactly 2 decimals (money is not shown cut). */
  function money(minor, c) {
    if (minor == null) return "";
    var s = formatMinor(minor, 2), neg = s.charAt(0) === "-";
    if (neg) s = s.slice(1);
    var p = s.split(".");
    return (neg ? "-" : "") + c.symbol + groupDigits(p[0], c.group) + "." + p[1];
  }

  /* Quantity text + unit id -> exact integer base units. { base, unit, empty, error }. */
  function parseQuantity(text, unitId) {
    var u = unit(unitId);
    if (!u) return { base: null, unit: null, empty: false, error: "Unknown unit “" + String(unitId) + "”. Pick one from the list." };
    var p = parseMinor(text, u.dp);
    if (p.error) return { base: null, unit: u, empty: false, error: p.error };
    if (p.empty) return { base: null, unit: u, empty: true, error: null };
    return { base: imul(p.minor, u.factor / POW10[u.dp]), unit: u, empty: false, error: null };
  }

  /* Base units -> a readable quantity, trailing zeros trimmed. */
  function formatBase(base, u) {
    if (base == null || !u) return "";
    var scale = u.factor / POW10[u.dp];
    var whole = Math.floor(base / scale), rem = base - whole * scale;
    var txt = formatMinor(whole, u.dp);
    if (rem) txt = formatMinor(Math.round(base * POW10[u.dp] / scale), u.dp);
    txt = txt.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
    return txt + " " + u.symbol;
  }

  /* Per-100 (g or ml) unit price, from a price in minor units and a quantity in base units.
     Rounded HALF UP to the nearest minor unit (paise / centavo). Returns:
       null                               — count items, or no quantity: there is no per-100 price
       { perMinor, basisUnit, tiny }      — tiny=true means the real price rounds below 0.01 and
                                            the UI must say "under <0.01>", never a false "0.00". */
  function unitPricePer100(priceMinor, qtyBase, kind) {
    if (kind === "count") return null;
    if (qtyBase == null || qtyBase <= 0 || priceMinor == null) return null;
    var num = BigInt(priceMinor) * BigInt(PER100_BASE);
    var den = BigInt(qtyBase);
    var per = Number((num * 2n + den) / (den * 2n)); // floor((2n+d)/(2d)) = round half up, positive
    return { perMinor: per, basisUnit: kind === "mass" ? "g" : "ml", tiny: per === 0 && priceMinor > 0 };
  }

  /* ---- build one label, or refuse ----
     input (all strings unless noted):
       country "IN"|"PH", name, qtyText, unitId, priceText,
       mrpText (IN), barcodeText, origin (IN), vegDot "veg"|"nonveg"|"none" (IN),
       combinationPack (bool, IN)
     Returns { ok:false, errors:[...], notices:[...] }  — nothing is drawn until errors clear,
          or { ok:true, label:{...}, notices:[...], rules:[...], raw:input }.
     A failure never looks like a success: a missing or bad figure lands in errors, loudly. */
  function build(input) {
    input = input || {};
    var c = country(input.country);
    var errors = [], notices = [], rules = [];
    if (!c) return { ok: false, errors: ["Unknown country “" + String(input.country) + "”. Pick India or the Philippines."], notices: notices };

    var name = String(input.name == null ? "" : input.name).trim();
    if (name === "") errors.push("Enter the product name.");

    var price = parseMinor(input.priceText, 2);
    if (price.error) errors.push("Selling price: " + price.error);
    else if (price.empty) errors.push("Enter the selling price.");
    else if (price.minor <= 0) errors.push("A selling price of zero cannot go on a label — enter what you charge.");

    // A blank quantity is "no quantity" whatever the unit box says; only a typed quantity is
    // checked against the unit, so a bad unit is still caught (trap 12) but a blank one is not.
    var qtyText = String(input.qtyText == null ? "" : input.qtyText).trim();
    var qty = qtyText === "" ? { base: null, unit: null, empty: true, error: null }
      : parseQuantity(qtyText, input.unitId);
    if (qty.error) errors.push("Net quantity: " + qty.error);
    else if (!qty.empty && qty.base <= 0) errors.push("A net quantity of zero has no unit price — enter the pack size, or leave it blank.");

    var mrp = { empty: true, minor: null };
    if (c.hasMrp) {
      mrp = parseMinor(input.mrpText, 2);
      if (mrp.error) errors.push("MRP: " + mrp.error);
      else if (!mrp.empty && mrp.minor <= 0) errors.push("An MRP of zero is not a maximum retail price — leave it blank if there is none.");
    }

    var bc = null;
    var bcText = String(input.barcodeText == null ? "" : input.barcodeText).trim();
    if (bcText !== "") {
      if (!Barcode) errors.push("Barcode checking is unavailable.");
      else {
        var r = Barcode.parse(bcText);
        if (!r.ok) errors.push("Barcode: " + r.error);
        else bc = r.ean13;
      }
    }

    // The one legal verdict this tool makes, with the enactment it rests on (BRIEF trap 10).
    if (c.hasMrp && !mrp.empty && !mrp.error && !price.empty && !price.error && price.minor > mrp.minor) {
      errors.push("Selling price " + money(price.minor, c) + " is above the MRP " + money(mrp.minor, c) +
        ". In India the MRP is the maximum retail price; charging above it is an offence under the Legal Metrology Act, 2009. " +
        "Lower the selling price, or correct the MRP if it is wrong.");
      rules.push(LAW.in[0]);
    }

    if (errors.length) return { ok: false, errors: errors, notices: notices };

    // --- per-100 unit price, from the SELLING price (what the shopper pays) ---
    var kind = qty.empty ? null : qty.unit.kind;
    var combo = c.hasMrp && !!input.combinationPack;
    var up = null;
    if (!qty.empty && !combo) up = unitPricePer100(price.minor, qty.base, kind);

    if (c.hasMrp) {
      if (qty.empty) {
        notices.push("No net quantity entered, so no per-unit (per 100 g/ml) price is shown. This tool does not decide whether one is required for your commodity — confirm under the Legal Metrology (Packaged Commodities) Rules, 2011.");
      } else if (combo) {
        notices.push("Marked a combination / group pack: no per-unit price is shown, per the Legal Metrology (Packaged Commodities) Rules, 2011. Confirm this applies to your pack.");
      } else if (kind === "count") {
        notices.push("A per-piece item has no per 100 g/ml price; only the pack price is shown.");
      }
    } else {
      notices.push("Philippines: the tag price is the most you may charge for this item (Republic Act No. 7394, Consumer Act of the Philippines). This tool prints no MRP. A per-100 price is optional and shown only when you enter a net quantity.");
      rules.push(LAW.ph[0]);
    }

    var upText = null, upBasis = null;
    if (up) {
      upBasis = "per 100 " + up.basisUnit;
      upText = up.tiny ? "under " + money(1, c) + " " + upBasis : money(up.perMinor, c) + " " + upBasis;
    }

    var label = {
      country: c.id, currencySymbol: c.symbol,
      name: name,
      qtyDisplay: qty.empty ? null : formatBase(qty.base, qty.unit),
      priceLabel: c.priceLabel,
      priceDisplay: money(price.minor, c),
      priceMinor: price.minor,
      mrpDisplay: (c.hasMrp && !mrp.empty) ? money(mrp.minor, c) : null,
      mrpMinor: (c.hasMrp && !mrp.empty) ? mrp.minor : null,
      unitPrice: upText,
      unitPriceMinor: up ? up.perMinor : null,
      barcode: bc,
      origin: (c.hasMrp && input.origin) ? String(input.origin).trim() : null,
      vegDot: c.hasMrp ? (input.vegDot === "veg" || input.vegDot === "nonveg" ? input.vegDot : "none") : "none"
    };

    return { ok: true, label: label, notices: notices, rules: rules, raw: input };
  }

  var api = {
    COUNTRIES: COUNTRIES, UNITS: UNITS, LAW: LAW, LABEL: LABEL, PER100_BASE: PER100_BASE,
    country: country, unit: unit,
    parseMinor: parseMinor, formatMinor: formatMinor, groupDigits: groupDigits, money: money,
    parseQuantity: parseQuantity, formatBase: formatBase, unitPricePer100: unitPricePer100,
    build: build
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ShelfLabels = api;
})(typeof self !== "undefined" ? self : this);
