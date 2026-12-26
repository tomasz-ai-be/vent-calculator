# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Vent Calculator: sizing of a single round or rectangular sheet-metal HVAC duct. The whole app is one file, `vent-calculator.html`, opened by double click from `file://`. The UI is in English and metric only. The two `screen-*.png` files are the reference app the user supplied as a model.

## Commands

There is no build, package.json, linter or dependency. Edit `vent-calculator.html` directly and reload it in the browser.

```bash
node --test                                              # all calculation tests, run from the project root
node --test --test-name-pattern='friction limit'         # a single test by name
google-chrome vent-calculator.html                       # open the app
```

`node --test tests/` fails on the installed Node 24 (it treats the folder as a module); use plain `node --test`.

The tests cover only the `calc` block. UI and export changes need checking in a real browser (Chrome and Firefox are installed), including an actual saved PDF/XLSX. `pdftotext`, `pdftoppm` and `libreoffice` are available to inspect the output.

## Hard constraints

- One self-contained HTML file: no CDN, network requests, external fonts or libraries.
- Classic scripts only. ES modules do not load from `file://`.
- It must also work in Safari and Edge, which cannot be tested on this machine.
- Do not use `window.print()` for PDF. It was removed because nothing happened on the user's machine; the PDF is generated and downloaded instead.

## Architecture

The script blocks in `vent-calculator.html` run in order, each exposing one global:

| Block id | Global | Role |
|---|---|---|
| `calc` | `Calc` | Pure functions, no DOM: air properties, friction, elbows, sizing, status |
| `export-xlsx` | `Xlsx` | Minimal XLSX writer (uncompressed ZIP + XML); also provides the `esc` HTML escaper used by the UI |
| `pdf-font` | `PdfFonts` | Base64 Noto Sans subset with glyph ids and widths; one very long line, avoid printing it |
| `export-pdf` | `Pdf` | Minimal PDF writer and the report layout |
| `ui` | none | State, rendering, events, report data |

`tests/calc.test.mjs` extracts the `calc` block with a regex on `<script id="calc">` and evaluates it, so that tag must stay exactly as is and the block must stay DOM-free.

**UI flow.** `S` is the persisted state (`localStorage`, key `vent-calculator-v1`), `R` the derived results. Every event changes `S` and calls `render()`, which runs `compute()`, redraws and saves. Text inputs are written only by `fill()`, so typing is not disturbed. Elbow tables are rebuilt only when rows or types change (`redoElbows`). `load()` validates each saved field, so a new state field needs a default in `defaults()` and usually a check in `load()`. Invalid input is collected in `bad`: the last valid value stays in `S`, results are dimmed and export is disabled.

**Auto-size and manual.** With `S.auto`, `compute()` overwrites `S.d`, `S.w`, `S.h` with the best candidate. Any manual size choice turns it off.

**Sizing** (`rank`, `sizeRound`, `sizeRect`). Only sizes ticked in Available sizes are candidates. Max height and aspect ratio are hard filters and are never exceeded by auto-size or recommendations. Then come the friction limit and the velocity tolerance, with fallbacks. The returned `reason` code is turned into text by `why()` in the UI, so a new code needs a message there.

**Status and card colour** (`Calc.status`, `Calc.limit`, `paint` in the UI). Requested by the user: red above target, light green within tolerance, darker green below target, with the shade growing with the deviation. Amber means a limit (friction, ceiling height) is broken while the velocity is not too high.

**Reports.** `report()` in the UI builds one data structure used by both exporters. Numeric cells are `{v, d}` (value, decimals); anything else is text. Add report content there, not in the writers. Characters outside the PDF font subset (Latin, Greek, some punctuation) are printed as `?`.

## Engineering data and its limits

- Friction: Darcy-Weisbach with Colebrook, roughness 0.09 mm. Rectangular ducts use the hydraulic diameter Dh with the actual velocity; the equivalent diameter De is shown only for information.
- Elbows: SMACNA HVAC Systems Duct Design, 4th ed., table A-7. The Reynolds correction applies to round mitered and rectangular smooth elbows, not to rectangular mitered ones. The value for R/W = 1.0, H/W = 6 is deliberately 0.21 instead of the printed 0.27 (assumed misprint).
- In elbow tables W is the side in the plane of the bend, hence the `plane` field.
- Round sizes come from the 2004 draft of EN 1506. Rectangular sides 1400, 1600 and 1800 mm are not confirmed against EN 1505.
- Velocity presets are typical design values, not quoted from ASHRAE or SMACNA. Do not label them as such in the UI.
- Reference values for 2500 m³/h at 20 °C are fixed in the tests (Ø450: 4.37 m/s, 0.464 Pa/m).

Bump the version next to the title in the `<h1>` with each user-visible change.
