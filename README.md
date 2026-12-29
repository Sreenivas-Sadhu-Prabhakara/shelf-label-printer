# Shelf label printer for grocers

A free, single-page tool that prints tidy shelf price labels — **MRP, your selling price, a
per-100 g / per-100 ml unit price, and a checked EAN-13 barcode** — on thermal or A4 sheets.
Part of the **Open MSME** family of free, open-source tools for micro and small businesses in
**India and the Philippines**. It runs entirely in your browser; nothing is sent anywhere.

## What it does

- Works out the **unit price** of a packed item from your **selling price** and the pack’s net
  quantity, shown **per 100 g** (sold by weight) or **per 100 ml** (by volume). Money is held in
  exact paise / centavos — never a binary-float decimal — and the unit price is rounded to the
  nearest paisa / centavo, half up. A price below a paisa is shown as “under ₹0.01”, never a
  false “₹0.00”.
- Checks a **barcode**: type the EAN-13 (13-digit) or UPC-A (12-digit) number off the pack and the
  tool verifies its check digit and draws the barcode **only if the number is valid** — a barcode
  that would scan as the wrong product is refused, not drawn.
- Builds a **sheet** of labels, saved in your browser between visits, and prints them at their
  exact physical millimetre size (50 × 30 mm, 38 × 25 mm, or 24-up on A4). A 50 mm calibration bar
  prints on the sheet so you can confirm your printer did not scale the page.
- Switches between **India (₹)** and **Philippines (₱)** modes — see the rules below.

## Who it’s for

Kirana shops, sari-sari stores and other small grocers who want neat, consistent shelf tags with
a unit price and a barcode, without a point-of-sale system.

## The named rules it implements

This tool **names** the enactments below and asserts nothing more. It does **not** decide whether,
or from what date, any of them requires a unit price, a country of origin or a veg/non-veg mark for
your particular commodity, and it prints no rule number, character height or penalty. The one legal
verdict it makes is to refuse a selling price **above the MRP** in India, and to remind you in the
Philippines that the tag price is the most you may charge — both long-standing cores of the two
enactments. Confirm the current provisions with your Legal Metrology or DTI office.

| Market | Enactment named | What the tool does with it | Source (checked) |
|--------|-----------------|----------------------------|------------------|
| India | **The Legal Metrology Act, 2009** and **The Legal Metrology (Packaged Commodities) Rules, 2011** | MRP is the maximum retail price → a selling price above the MRP is refused. Country of origin and a veg/non-veg dot are offered as optional label fields; the per-unit price is omitted for a combination / group pack. | [Packaged Commodities Rules, 2011 (full text)](https://www.thc.nic.in/Central%20Governmental%20Rules/Legal%20Metrology%20%28Packaged%20Commodities%29%20Rules%2C2011.pdf) · checked 22 Dec 2026 |
| India | **Jan Vishwas (Amendment of Provisions) Act, 2026** (amends the Legal Metrology Act, 2009) | Noted only, not printed: since 1 May 2026 many first-time lapses bring an improvement notice rather than a fine. This tool prints **no penalty amounts**, because they have changed. | [DoCA enforcement notification](https://lexplosion.in/department-of-consumer-affairs-notifies-enforcement-date-for-provisions-relating-to-legal-metrology-act-2009-under-the-jan-vishwas-amendment-of-provisions-act-2026/) · checked 22 Dec 2026 |
| Philippines | **Republic Act No. 7394, the Consumer Act of the Philippines** (Articles 81 to 83) | Every retail item needs a price tag in pesos and centavos; the shop may not charge more than the tag. In this mode no “MRP” is printed and one clear peso price is shown; a per-100 price is optional. | [RA 7394 (LawPhil)](https://lawphil.net/statutes/repacts/ra1992/ra_7394_1992.html) · checked 22 Dec 2026 |

The **printed label layout is this tool’s own** working layout. It is **not** a prescribed form, a
net-quantity declaration or a statutory label under any enactment. Check it against the form that
applies to you before relying on it. The per-100 g / per-100 ml basis is this tool’s chosen basis;
confirm the prescribed unit sale price basis for your commodity.

## Install and run

It is a static page — no build step, no dependencies, no network calls. Serve the folder and open
it in a browser:

```sh
python3 -m http.server 8447
```

Then visit <http://localhost:8447/>. You can also open `index.html` directly. Run the tests with:

```sh
node --test
```

## Scope and accuracy — what it does NOT do

- It is a **pricing and printing aid, not legal advice**, and it does not make you compliant,
  certified or registered. It does not reproduce any prescribed statutory label or declaration.
- It prints **no penalty amounts, rule numbers, character heights or tolerances** — these change,
  and an authoritative-looking wrong value is worse than none.
- It does **not convert between currencies**, and it does not decide the correct unit sale price
  basis, or whether a unit price / origin / veg mark is required for your commodity.
- It stores the label list **only in this one browser on this one machine** — it does not sync
  across devices and nothing is uploaded. Anyone who can use this browser profile can read the list.
- Barcode correctness is checked by its **check digit**; it cannot tell you whether a valid number
  is the right product. Confirm the printed barcode scans to the right item before using it on a shelf.

MIT licensed.
