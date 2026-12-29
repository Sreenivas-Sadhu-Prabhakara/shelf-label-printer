/* shelf-label-printer — DOM wiring only. Every figure shown comes from assets/labels.js and
 * assets/barcode.js; this file computes nothing. No network, no outbound calls. The only thing
 * it stores is the label list, in this browser's localStorage, on this machine.
 */
(function () {
  "use strict";
  var L = window.ShelfLabels, BC = window.ShelfBarcode;
  var $ = function (id) { return document.getElementById(id); };
  var SVGNS = "http://www.w3.org/2000/svg";
  var KEY = "shelf-label-printer:v1";

  var state = { country: "IN", size: "50x30", items: [], editIndex: null };

  /* ---------- storage, with a loud guard against a damaged file (BRIEF trap 23) ---------- */
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { return; }
    if (!raw) return;
    var data;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    if (!data || !Array.isArray(data.items) || typeof data.country !== "string") {
      $("storage-warn").innerHTML =
        '<div class="errbox"><h3>Saved labels could not be read</h3><ul><li>The stored label list in this browser is damaged, so the sheet is starting empty. Your old labels are kept untouched until you add or remove one. If this keeps happening, use “Remove all” to clear it.</li></ul></div>';
      return;
    }
    if (L.country(data.country)) state.country = data.country;
    if (data.size === "50x30" || data.size === "38x25" || data.size === "a4-24") state.size = data.size;
    state.items = data.items.filter(function (it) { return it && typeof it === "object"; });
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ country: state.country, size: state.size, items: state.items })); }
    catch (e) { /* storage full or blocked: the sheet still works for this session */ }
  }

  /* ---------- the form ---------- */
  var F = ["name", "qty", "unit", "mrp", "price", "barcode", "origin", "veg", "combo"];
  function readForm() {
    return {
      country: state.country,
      name: $("name").value, qtyText: $("qty").value, unitId: $("unit").value,
      mrpText: $("mrp").value, priceText: $("price").value, barcodeText: $("barcode").value,
      origin: $("origin").value, vegDot: $("veg").value, combinationPack: $("combo").checked
    };
  }
  // Pre-fill the form from a stored raw item. Every text field is restored verbatim, so it
  // reads back through the same parser unchanged (BRIEF trap 25).
  function writeForm(it) {
    $("name").value = it.name || ""; $("qty").value = it.qtyText || "";
    $("unit").value = L.unit(it.unitId) ? it.unitId : "g";
    $("mrp").value = it.mrpText || ""; $("price").value = it.priceText || "";
    $("barcode").value = it.barcodeText || ""; $("origin").value = it.origin || "";
    $("veg").value = (it.vegDot === "veg" || it.vegDot === "nonveg") ? it.vegDot : "none";
    $("combo").checked = !!it.combinationPack;
  }
  function clearForm() {
    for (var i = 0; i < F.length; i++) {
      var el = $(F[i]);
      if (el.type === "checkbox") el.checked = false;
      else if (el.tagName === "SELECT") el.selectedIndex = 0;
      else el.value = "";
    }
    state.editIndex = null;
    $("add").textContent = "Add to sheet";
  }

  function setCountry(id) {
    if (!L.country(id)) return;
    // Switching to the Philippines drops India-only fields so stale values never leak onto a
    // peso tag (BRIEF trap 21).
    if (id === "PH") { $("mrp").value = ""; $("origin").value = ""; $("veg").selectedIndex = 0; $("combo").checked = false; }
    state.country = id;
    var btns = document.querySelectorAll("[data-country]");
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute("aria-pressed", btns[i].getAttribute("data-country") === id ? "true" : "false");
    var c = L.country(id), syms = document.querySelectorAll(".cursym");
    for (var j = 0; j < syms.length; j++) syms[j].textContent = c.symbol;
    var inOnly = !c.hasMrp;
    $("mrp-field").classList.toggle("hide", inOnly);
    $("in-only").classList.toggle("hide", inOnly);
    $("combo-field").classList.toggle("hide", inOnly);
    render();
  }

  /* ---------- building a label element (DOM only, so no inline styles are injected) ---------- */
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  function barcodeEl(ean13) {
    var mods = BC.modules(ean13), quiet = 9, h = 30, total = mods.length + quiet * 2;
    var svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("class", "l-barcode");
    svg.setAttribute("viewBox", "0 0 " + total + " " + h);
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Barcode " + ean13);
    var bg = document.createElementNS(SVGNS, "rect");
    bg.setAttribute("x", "0"); bg.setAttribute("y", "0"); bg.setAttribute("width", String(total)); bg.setAttribute("height", String(h)); bg.setAttribute("fill", "#fff");
    svg.appendChild(bg);
    var x = quiet, i = 0;
    while (i < mods.length) {
      if (mods.charAt(i) === "1") {
        var run = 0; while (i < mods.length && mods.charAt(i) === "1") { run++; i++; }
        var r = document.createElementNS(SVGNS, "rect");
        r.setAttribute("x", String(x)); r.setAttribute("y", "0"); r.setAttribute("width", String(run)); r.setAttribute("height", String(h)); r.setAttribute("fill", "#000");
        svg.appendChild(r); x += run;
      } else { x++; i++; }
    }
    return svg;
  }

  function labelEl(label) {
    var box = el("div", "label");
    var top = el("div", "l-top");
    var nameWrap = el("div");
    nameWrap.appendChild(el("div", "l-name", label.name));
    if (label.qtyDisplay) nameWrap.appendChild(el("div", "l-qty", label.qtyDisplay));
    top.appendChild(nameWrap);
    if (label.vegDot === "veg" || label.vegDot === "nonveg") {
      var dot = el("span", "l-veg " + label.vegDot);
      dot.setAttribute("role", "img");
      dot.setAttribute("aria-label", label.vegDot === "veg" ? "Vegetarian mark" : "Non-vegetarian mark");
      dot.appendChild(el("i"));
      top.appendChild(dot);
    }
    box.appendChild(top);

    if (label.unitPrice) box.appendChild(el("div", "l-unit", label.unitPrice));
    if (label.origin) box.appendChild(el("div", "l-origin", "Origin: " + label.origin));

    var prices = el("div", "l-prices");
    if (label.mrpDisplay) {
      var mrp = el("div", "l-mrp");
      mrp.appendChild(document.createTextNode("MRP "));
      mrp.appendChild(el("s", null, label.mrpDisplay));
      prices.appendChild(mrp);
    } else {
      prices.appendChild(el("div", "l-mrp")); // spacer keeps the price on the right
    }
    var price = el("div", "l-price");
    price.appendChild(el("span", "cap", label.priceLabel));
    price.appendChild(document.createTextNode(label.priceDisplay));
    prices.appendChild(price);
    box.appendChild(prices);

    if (label.barcode) {
      box.appendChild(barcodeEl(label.barcode));
      box.appendChild(el("div", "l-bcnum", label.barcode));
    }
    return box;
  }

  /* ---------- the live preview of the one product being entered ---------- */
  function render() {
    var r = L.build(readForm());
    window.__shelfResult = r; // read-only, for the browser check script

    if (!r.ok) {
      $("errors").innerHTML = '<div class="errbox"><h3>This label is not ready</h3><ul>' +
        r.errors.map(function (e) { return "<li></li>"; }).join("") + "</ul></div>";
      var lis = $("errors").querySelectorAll("li");
      for (var i = 0; i < r.errors.length; i++) lis[i].textContent = r.errors[i];
      $("preview-sheet").textContent = "";
      $("notices").innerHTML = "";
      $("add").disabled = true;
      return;
    }
    $("errors").innerHTML = "";
    $("add").disabled = false;
    var ps = $("preview-sheet"); ps.textContent = ""; ps.appendChild(labelEl(r.label));
    renderNotices(r.notices);
  }

  function renderNotices(notices) {
    var box = $("notices");
    if (!notices || !notices.length) { box.innerHTML = ""; return; }
    box.innerHTML = '<div class="noticebox"><h3>Worth knowing</h3><ul></ul></div>';
    var ul = box.querySelector("ul");
    notices.forEach(function (n) { var li = document.createElement("li"); li.textContent = n; ul.appendChild(li); });
  }

  /* ---------- the saved sheet ---------- */
  function renderSheet() {
    $("sheet").setAttribute("data-size", state.size);
    $("preview-sheet").setAttribute("data-size", state.size);
    var host = $("sheet"); host.textContent = "";
    $("sheet-count").textContent = state.items.length ? "(" + state.items.length + ")" : "";

    if (!state.items.length) {
      var p = el("div", "empty-sheet", "No labels yet. Fill in a product on the left and press “Add to sheet”.");
      host.appendChild(p);
      return;
    }
    // calibration ruler, then one cell per saved product
    var rule = el("div", "prule"); rule.appendChild(el("i")); rule.appendChild(el("span", null, "50 mm — measure after printing"));
    host.appendChild(rule);

    state.items.forEach(function (it, idx) {
      var cell = el("div", "labelcell");
      var tools = el("div", "tools");
      var edit = el("button", null, "Edit"); edit.type = "button";
      edit.setAttribute("aria-label", "Edit label " + (idx + 1));
      edit.addEventListener("click", function () { startEdit(idx); });
      var rm = el("button", null, "Remove"); rm.type = "button";
      rm.setAttribute("aria-label", "Remove label " + (idx + 1));
      rm.addEventListener("click", function () { remove(idx); });
      tools.appendChild(edit); tools.appendChild(rm);
      cell.appendChild(tools);

      var r = L.build(it);
      if (r.ok) {
        cell.appendChild(labelEl(r.label));
      } else {
        // a stored label that no longer builds is shown as a loud problem, never dropped silently
        cell.classList.add("broken");
        cell.appendChild(el("p", null, "This saved label cannot be printed: " + r.errors.join(" ") + " Edit or remove it."));
      }
      host.appendChild(cell);
    });
  }

  function addOrUpdate() {
    var it = readForm();
    var r = L.build(it);
    if (!r.ok) { render(); return; }            // errors are already on screen; do not add
    if (state.editIndex != null && state.items[state.editIndex]) state.items[state.editIndex] = it;
    else state.items.push(it);
    save();
    clearForm();
    render();
    renderSheet();
    $("sheet-section").scrollIntoView({ block: "nearest" });
  }
  function startEdit(idx) {
    var it = state.items[idx]; if (!it) return;
    if (L.country(it.country) && it.country !== state.country) setCountry(it.country);
    writeForm(it);
    state.editIndex = idx;
    $("add").textContent = "Update label";
    render();
    window.scrollTo({ top: 0 });
  }
  function remove(idx) {
    state.items.splice(idx, 1);
    if (state.editIndex === idx) clearForm();
    else if (state.editIndex != null && idx < state.editIndex) state.editIndex--;
    save(); render(); renderSheet();
  }

  /* ---------- printing ---------- */
  function print() {
    if (!state.items.length) { $("sheet-wrap").focus(); return; }
    document.body.setAttribute("data-print", "sheet");
    window.print();
  }
  window.addEventListener("afterprint", function () { document.body.removeAttribute("data-print"); });

  /* ---------- wire up ---------- */
  function init() {
    load();
    // reflect loaded state in the controls
    $("size").value = state.size;
    for (var i = 0; i < F.length; i++) {
      var ev = ($(F[i]).tagName === "SELECT" || $(F[i]).type === "checkbox") ? "change" : "input";
      $(F[i]).addEventListener(ev, render);
    }
    var cb = document.querySelectorAll("[data-country]");
    for (var j = 0; j < cb.length; j++) cb[j].addEventListener("click", (function (n) { return function () { setCountry(n); }; })(cb[j].getAttribute("data-country")));
    $("add").addEventListener("click", addOrUpdate);
    $("clear").addEventListener("click", function () { clearForm(); render(); });
    $("print").addEventListener("click", print);
    $("clear-sheet").addEventListener("click", function () {
      if (!state.items.length) return;
      state.items = []; clearForm(); save(); render(); renderSheet();
    });
    $("size").addEventListener("change", function () { state.size = $("size").value; save(); renderSheet(); render(); });

    setCountry(state.country); // paints currency symbols, field visibility, and renders
    renderSheet();
  }
  init();
})();
