# Accugen Order Form: Product Catalogue & Fields

Source of truth: [`lib/products.ts`](lib/products.ts). Form behaviour: [`components/OrderForm.tsx`](components/OrderForm.tsx).
If you change the catalogue in code, update this file to match.

---

## 1. Order-level fields (one per order)

| Section | Field | Required | Options / rules |
|---|---|---|---|
| Clinic Details | Clinic Name | Yes | Free text |
| Clinic Details | Email | Yes | Must be a valid email; receives the confirmation email |
| Clinic Details | Contact Name | No | Free text (shown as "Doctor" in the lab email) |
| Clinic Details | Contact Number | No | Free text |
| Case Details | Patient Name | Yes | Free text |
| Restorations | One or more restoration cards | Yes (at least 1) | See sections 2–4 |
| Case Submission Method | Method | Yes (defaults to Upload Digital Scan) | Upload Digital Scan (Clinic Scanner) · Accugen Digital Scan (Scanned by Accugen) · Request Impression Pickup |
| Case Submission Method | Files | No | Only shown for **Upload Digital Scan**. STL, ZIP, JPG, PNG, PDF. Max 20 files, 64 MB each, 200 MB total |
| Notes | General Instructions | No | Free text |
| Delivery | Required By | Yes | Date, today or later (India time). Defaults to tomorrow |
| Delivery | Rush Order | No | Toggle. Adds "(Rush)" to email subjects |
| Delivery | Require Try-in | No | Toggle |

---

## 2. Restoration card fields

Each card shows only the fields that apply to the selected product.

| # | Field | Shown when | Required | Options |
|---|---|---|---|---|
| 1 | Tooth Selection | Product is per-tooth | Yes | FDI teeth 11–18, 21–28, 31–38, 41–48 (multi-select) |
| 1 | Arch | Product is per-arch | Yes | Upper · Lower · Both (Both counts as qty 2) |
| 2 | Product | Always | Yes | See section 3 |
| 3 | Material | Product has materials | Yes | Depends on product |
| 4 | Sub-type | Product has variants | Yes | Depends on product |
| 4 | Implant Sites | Product has site counts | Yes | 2 · 3 · 4-6 · 7+ Implant Sites |
| 4 | Thickness | Product has thicknesses | Yes | 1 mm · 1.5 mm · 2 mm · 3 mm |
| 5 | Zirconia Tier | Material = Zirconia | Yes | Depends on product (see section 3) |
| 6 | Implant System | Implant product | Yes | Free text |
| 6 | Platform / Size | Implant product | Yes | Free text |
| 7 | Shade | Product has materials | Yes | Free text, e.g. A2, B1 |

**Material names as shown in the form/email:**
Zirconia · Lithium Disilicate (e.max) · PMMA(Temporary) · G-CAM

**Zirconia tiers (all):** Economy · Economy Plus · Premium · Premium Plus

---

## 3. Products

### Restorations (per tooth)

| Product | Materials | Zirconia tiers | Extra fields | Shade | Email category |
|---|---|---|---|---|---|
| Full Crown | Zirconia · e.max · PMMA · G-CAM | All 4 | none | Yes | Crowns and Bridges |
| Bridge | Zirconia · e.max · PMMA · G-CAM | All 4 | none | Yes | Crowns and Bridges |
| Inlay/Onlay | Zirconia · e.max | All 4 | none | Yes | Inlay/Onlay |
| Veneer | e.max · Zirconia | Premium · Premium Plus | none | Yes | Veneers |

### Implant (per tooth)

| Product | Materials | Zirconia tiers | Extra fields | Shade | Email category |
|---|---|---|---|---|---|
| Implant Crown (Ti Base by Dentist) | Zirconia · e.max · PMMA · G-CAM | All 4 | Implant System, Platform / Size | Yes | Implant Crowns and Bridges |
| Implant Bridge | Zirconia · PMMA | All 4 | Implant System, Platform / Size | Yes | Implant Crowns and Bridges |
| Implant Crown + Custom Abutment | Zirconia · PMMA | All 4 | Implant System, Platform / Size | Yes | Implant Crown + Custom Abutment |

### Full Arch (per arch)

| Product | Materials | Zirconia tiers | Extra fields | Shade | Email category |
|---|---|---|---|---|---|
| iBar (Implant Full Arch) | Zirconia | Economy Plus · Premium · Premium Plus | Implant System, Platform / Size | Yes | Full Arch Implant Prosthesis |
| Malo Framework + Crowns (Implant Full Arch) | Zirconia | Economy Plus · Premium · Premium Plus | Implant System, Platform / Size | Yes | Full Arch Implant Prosthesis |
| Immediate Implant Full Arch | PMMA | none | Sub-type: Standard · On Titanium Bar · With Ti Base; Implant System, Platform / Size | Yes | Full Arch Implant Prosthesis |
| Milled Titanium Bar | none | none | Implant Sites: 2 · 3 · 4-6 · 7+; Implant System, Platform / Size | No | Milled Titanium Bars |
| Milled Malo Framework | none | none | Implant Sites: 2 · 3 · 4-6 · 7+; Implant System, Platform / Size | No | Milled Titanium Bars |

### Ortho (per arch)

| Product | Materials | Zirconia tiers | Extra fields | Shade | Email category |
|---|---|---|---|---|---|
| Night Guard | none | none | Thickness: 1 · 1.5 · 2 · 3 mm | No | Ortho |
| Clear Essix Type Retainer | none | none | Thickness: 1 · 1.5 · 2 · 3 mm | No | Ortho |

---

## 4. Resolved product names (internal `product` field)

Built by `resolveProductName()`. Note: the email table shows the product label in the **Product** column and the
tier / sub-type / site count / thickness in the **Tier / Option** column.

| Product | Resolved name pattern |
|---|---|
| Full Crown, Bridge, Inlay/Onlay, Veneer, Implant Crown (Ti Base), Implant Bridge, iBar | `{Product} \| Zirconia {Tier}` · `{Product} \| IPS e.max CAD` · `{Product} \| PMMA(Temporary)` · `{Product} \| G-CAM` |
| Implant Crown + Custom Abutment | `Implant Crown + Custom Abutment \| Zr {Tier}` · `… \| PMMA(Temporary)` |
| Malo Framework + Crowns | `Malo Framework + Zirconia Crowns {Tier}` |
| Immediate Implant Full Arch | `Immediate Implant Full Arch \| PMMA(Temporary)` · `… on Titanium Bar` · `… with Ti Base` |
| Milled Titanium Bar | `Milled Titanium Bar ({Sites})` |
| Milled Malo Framework | `Milled Malo Framework ({Sites})` |
| Night Guard | `Night Guard ({Thickness})` |
| Clear Essix Type Retainer | `Clear Essix Type Retainer ({Thickness})` |

---

## 5. Request Scan form (separate tab)

| Field | Required | Options |
|---|---|---|
| Clinic Name | Yes | Free text |
| Clinic Email | Yes | Valid email |
| Contact Name | No | Free text |
| Contact Number | No | Free text |
| Preferred Date | Yes | Today or later (India time) |
| Preferred Time | Yes | 30-minute slots from 10:00 AM to 8:00 PM |
